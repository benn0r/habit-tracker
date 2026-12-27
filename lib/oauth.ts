import { createHash, randomBytes, timingSafeEqual } from "crypto";
import type { Database } from "better-sqlite3";

/**
 * OAuth 2.1 authorization server for the MCP endpoint. Public PKCE (S256) clients register dynamically and the
 * signed-in user approves each connection. Codes and tokens are opaque and only stored as hashes. Refresh tokens
 * rotate; replaying a used code or refresh token revokes the whole connection.
 */
export const READ_SCOPE = "habits:read";
export const WRITE_SCOPE = "habits:write";
export const SCOPES = [READ_SCOPE, WRITE_SCOPE];

const MINUTE = 60_000;
const DAY = 86_400_000;
export const ACCESS_TTL_MS = 60 * MINUTE;
const REFRESH_TTL_MS = 30 * DAY;
const CODE_TTL_MS = 2 * MINUTE;
const PENDING_TTL_MS = 10 * MINUTE;
// Registrations live a day until a client completes an authorization, then a year from its last token.
const UNUSED_CLIENT_TTL_MS = DAY;
const CLIENT_TTL_MS = 365 * DAY;
const MAX_CLIENTS = 10_000;
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

export class OAuthError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = "OAuthError";
    this.code = code;
    this.status = status;
  }
}

type Client = { id: string; name: string; redirectUris: string[] };
type Pending = { clientId: string; redirectUri: string; challenge: string; scope: string; state: string | null };
type Code = Pending & { userId: string; timezone: string; clientName: string };
type SecretKind = "pending" | "code" | "access" | "refresh";
type SecretRow = { grant_id: string | null; payload: string; used: number };
export type Grant = {
  id: string;
  user_id: string;
  client_id: string;
  client_name: string;
  scope: string;
  timezone: string;
  created_at: string;
  last_used_at: string | null;
};

const newSecret = () => randomBytes(32).toString("base64url");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export const baseUrl = (request: Request) => (process.env.APP_URL || new URL(request.url).origin).replace(/\/+$/, "");

/** The only place a login may return to besides the dashboard. */
export const isConsentPath = (value: string | null | undefined): value is string =>
  /^\/oauth\/consent\?request=[A-Za-z0-9_-]{43}$/.test(value || "");

export function validTimezone(value: unknown) {
  if (typeof value !== "string" || !value) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return value;
  } catch {
    return "UTC";
  }
}

function validRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password || url.hash) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.includes(url.hostname));
}

/** Exact match, except that native clients may use any port on a loopback address (RFC 8252). */
function redirectMatches(registered: string, requested: string) {
  if (registered === requested) return true;
  if (!validRedirectUri(requested)) return false;
  const left = new URL(registered);
  const right = new URL(requested);
  if (left.protocol !== "http:") return false;
  left.port = right.port = "";
  return left.href === right.href;
}

function parseScope(value: string | null) {
  const requested = (value || "").split(" ").filter(Boolean);
  if (!requested.length) return SCOPES.join(" ");
  if (!requested.every((scope) => SCOPES.includes(scope))) {
    throw new OAuthError("invalid_scope", `Supported scopes: ${SCOPES.join(" ")}`);
  }
  return requested.includes(WRITE_SCOPE) ? SCOPES.join(" ") : READ_SCOPE;
}

export function createOAuth(db: Database, base: string, now: () => number = Date.now) {
  const put = (kind: SecretKind, secret: string, payload: unknown, ttl: number, grantId: string | null = null) => {
    db.prepare("DELETE FROM oauth_secrets WHERE expires_at<?").run(now());
    db.prepare("INSERT INTO oauth_secrets(hash,kind,grant_id,payload,expires_at) VALUES(?,?,?,?,?)").run(
      hash(secret),
      kind,
      grantId,
      JSON.stringify(payload),
      now() + ttl,
    );
  };
  const find = (kind: SecretKind, secret: string) =>
    db
      .prepare("SELECT grant_id,payload,used FROM oauth_secrets WHERE hash=? AND kind=? AND expires_at>?")
      .get(hash(secret), kind, now()) as SecretRow | undefined;
  const revoke = db.transaction((grantId: string) => {
    db.prepare("DELETE FROM oauth_secrets WHERE grant_id=?").run(grantId);
    db.prepare("DELETE FROM oauth_grants WHERE id=?").run(grantId);
  });
  const getGrant = (id: string) => db.prepare("SELECT * FROM oauth_grants WHERE id=?").get(id) as Grant | undefined;

  function getClient(id: string): Client | undefined {
    const row = db.prepare("SELECT * FROM oauth_clients WHERE id=? AND expires_at>?").get(id, now()) as
      { id: string; name: string; redirect_uris: string } | undefined;
    return row && { id: row.id, name: row.name, redirectUris: JSON.parse(row.redirect_uris) };
  }

  function checkResource(resource: string | null) {
    const value = resource?.replace(/\/+$/, "");
    if (value && value !== base && value !== `${base}/mcp`) {
      throw new OAuthError("invalid_target", "The resource must identify this server");
    }
  }

  function callback(pending: Pending, values: Record<string, string>) {
    const url = new URL(pending.redirectUri);
    for (const [name, value] of Object.entries(values)) url.searchParams.set(name, value);
    if (pending.state !== null) url.searchParams.set("state", pending.state);
    url.searchParams.set("iss", base);
    return url.href;
  }

  function register(value: unknown) {
    const body = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
    const uris = body.redirect_uris;
    if (!Array.isArray(uris) || uris.length < 1 || uris.length > 10 || !uris.every(validRedirectUri)) {
      throw new OAuthError("invalid_redirect_uri", "Provide one to ten HTTPS or loopback redirect URIs");
    }
    db.prepare("DELETE FROM oauth_clients WHERE expires_at<?").run(now());
    const { count } = db.prepare("SELECT COUNT(*) AS count FROM oauth_clients").get() as { count: number };
    if (count >= MAX_CLIENTS) throw new OAuthError("temporarily_unavailable", "Registration capacity reached", 503);
    const id = newSecret();
    const name = (typeof body.client_name === "string" && body.client_name.trim().slice(0, 100)) || "Unnamed app";
    db.prepare("INSERT INTO oauth_clients(id,name,redirect_uris,expires_at) VALUES(?,?,?,?)").run(
      id,
      name,
      JSON.stringify(uris),
      now() + UNUSED_CLIENT_TTL_MS,
    );
    return {
      client_id: id,
      client_id_issued_at: Math.floor(now() / 1000),
      client_name: name,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: SCOPES.join(" "),
    };
  }

  /** Validates an authorization request and returns where to send the browser next. */
  function authorize(params: URLSearchParams) {
    const client = getClient(params.get("client_id") || "");
    if (!client) throw new OAuthError("invalid_client", "Unknown app. Remove the connection and add it again.");
    const redirectUri = params.get("redirect_uri") || (client.redirectUris.length === 1 ? client.redirectUris[0] : "");
    // Never redirect to an address the client did not register, not even with an error.
    if (!client.redirectUris.some((uri) => redirectMatches(uri, redirectUri))) {
      throw new OAuthError("invalid_request", "Unregistered redirect URI");
    }
    const pending: Pending = {
      clientId: client.id,
      redirectUri,
      challenge: params.get("code_challenge") || "",
      scope: "",
      state: params.get("state"),
    };
    try {
      if (params.get("response_type") !== "code") {
        throw new OAuthError("unsupported_response_type", "Only the code response type is supported");
      }
      if (params.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(pending.challenge)) {
        throw new OAuthError("invalid_request", "An S256 PKCE code challenge is required");
      }
      checkResource(params.get("resource"));
      pending.scope = parseScope(params.get("scope"));
    } catch (error) {
      if (!(error instanceof OAuthError)) throw error;
      return callback(pending, { error: error.code, error_description: error.message });
    }
    const secret = newSecret();
    put("pending", secret, pending, PENDING_TTL_MS);
    return `${base}/oauth/consent?request=${secret}`;
  }

  function consentView(request: string) {
    const row = find("pending", request);
    if (!row) return null;
    const pending = JSON.parse(row.payload) as Pending;
    const client = getClient(pending.clientId);
    if (!client) return null;
    return {
      clientName: client.name,
      redirectHost: new URL(pending.redirectUri).host,
      canWrite: pending.scope.split(" ").includes(WRITE_SCOPE),
    };
  }

  /** Applies the signed-in user's decision; returns the client callback URL, or null when the request expired. */
  function decide(request: string, allow: boolean, userId: string, timezone: string) {
    const view = consentView(request);
    const row = find("pending", request);
    if (!view || !row) return null;
    const pending = JSON.parse(row.payload) as Pending;
    db.prepare("DELETE FROM oauth_secrets WHERE hash=?").run(hash(request));
    if (!allow) return callback(pending, { error: "access_denied" });
    const code = newSecret();
    const payload: Code = { ...pending, userId, timezone, clientName: view.clientName };
    put("code", code, payload, CODE_TTL_MS, newSecret());
    return callback(pending, { code });
  }

  function checkCode(payload: Code, params: URLSearchParams, grantId: string) {
    const verifier = params.get("code_verifier") || "";
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    if (!timingSafeEqual(Buffer.from(challenge), Buffer.from(payload.challenge))) return "PKCE verification failed";
    const redirectUri = params.get("redirect_uri");
    if (redirectUri !== null && redirectUri !== payload.redirectUri) return "redirect_uri does not match";
    if (!db.prepare("SELECT 1 FROM users WHERE id=?").get(payload.userId)) return "The account no longer exists";
    db.prepare(
      "INSERT INTO oauth_grants(id,user_id,client_id,client_name,scope,timezone,created_at) VALUES(?,?,?,?,?,?,?)",
    ).run(
      grantId,
      payload.userId,
      payload.clientId,
      payload.clientName,
      payload.scope,
      payload.timezone,
      new Date(now()).toISOString(),
    );
    return null;
  }

  // Returns failures instead of throwing them, so that revoking a replayed connection is committed.
  const redeem = db.transaction((kind: "code" | "refresh", secret: string, params: URLSearchParams) => {
    const clientId = params.get("client_id");
    const row = find(kind, secret);
    if (!row?.grant_id) return "Invalid or expired grant";
    const payload = JSON.parse(row.payload) as Code;
    if (payload.clientId !== clientId) return "Invalid or expired grant";
    if (row.used) {
      revoke(row.grant_id);
      return "Grant already used; the connection was revoked";
    }
    if (kind === "code") {
      const problem = checkCode(payload, params, row.grant_id);
      if (problem) return problem;
    }
    const grant = getGrant(row.grant_id);
    if (!grant) return "The connection was revoked";
    db.prepare("UPDATE oauth_secrets SET used=1 WHERE hash=?").run(hash(secret));
    db.prepare("UPDATE oauth_clients SET expires_at=? WHERE id=?").run(now() + CLIENT_TTL_MS, clientId);
    const access = newSecret();
    const refresh = newSecret();
    put("access", access, { clientId }, ACCESS_TTL_MS, grant.id);
    put("refresh", refresh, { clientId }, REFRESH_TTL_MS, grant.id);
    return {
      access_token: access,
      token_type: "Bearer",
      expires_in: ACCESS_TTL_MS / 1000,
      refresh_token: refresh,
      scope: grant.scope,
    };
  });

  function token(params: URLSearchParams) {
    const kinds = { authorization_code: "code", refresh_token: "refresh" } as const;
    const grantType = params.get("grant_type") || "";
    if (!Object.hasOwn(kinds, grantType)) throw new OAuthError("unsupported_grant_type", "Unsupported grant type");
    if (!getClient(params.get("client_id") || "")) throw new OAuthError("invalid_client", "Unknown client", 401);
    checkResource(params.get("resource"));
    const kind = kinds[grantType as keyof typeof kinds];
    const result = redeem(kind, params.get(kind === "code" ? "code" : "refresh_token") || "", params);
    if (typeof result === "string") throw new OAuthError("invalid_grant", result);
    return result;
  }

  /** The connection an access token belongs to, or null. */
  function verify(accessToken: string) {
    const row = find("access", accessToken);
    const grant = row?.grant_id ? getGrant(row.grant_id) : undefined;
    if (!grant) return null;
    db.prepare("UPDATE oauth_grants SET last_used_at=? WHERE id=?").run(new Date(now()).toISOString(), grant.id);
    return grant;
  }

  /** RFC 7009: unknown tokens are not an error. */
  function revokeToken(params: URLSearchParams) {
    const secret = params.get("token") || "";
    const row = find("access", secret) || find("refresh", secret);
    if (row?.grant_id && JSON.parse(row.payload).clientId === params.get("client_id")) revoke(row.grant_id);
  }

  // A connection whose refresh token expired can never be used again, so it is not listed.
  const listGrants = (userId: string) =>
    db
      .prepare(
        `SELECT * FROM oauth_grants g WHERE user_id=? AND EXISTS(
           SELECT 1 FROM oauth_secrets s WHERE s.grant_id=g.id AND s.kind='refresh' AND s.used=0 AND s.expires_at>?
         ) ORDER BY created_at DESC`,
      )
      .all(userId, now()) as Grant[];

  function disconnect(grantId: string, userId: string) {
    if (getGrant(grantId)?.user_id !== userId) return false;
    revoke(grantId);
    return true;
  }

  return { register, authorize, consentView, decide, token, verify, revokeToken, listGrants, disconnect };
}

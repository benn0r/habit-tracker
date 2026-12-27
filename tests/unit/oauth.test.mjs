import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

process.env.SQLITE_PATH = ":memory:";
const { getDb } = await import("../../lib/db.ts");
const { createOAuth, isConsentPath, READ_SCOPE, WRITE_SCOPE } = await import("../../lib/oauth.ts");

const BASE = "https://habits.example.com";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(50);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const db = getDb();
db.prepare("INSERT INTO users(id,name,access_token) VALUES('u1','One','x'),('u2','Two','y')").run();

let clock = Date.UTC(2026, 6, 1);
const oauth = createOAuth(db, BASE, () => clock);
const newClient = () => oauth.register({ client_name: "Claude", redirect_uris: [REDIRECT] }).client_id;

function authorizeParams(clientId, extra = {}) {
  return new URLSearchParams({
    client_id: clientId,
    redirect_uri: REDIRECT,
    response_type: "code",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "s1",
    ...extra,
  });
}
const pendingOf = (location) => new URL(location).searchParams.get("request");
function codeFor(clientId, extra) {
  const location = oauth.decide(
    pendingOf(oauth.authorize(authorizeParams(clientId, extra))),
    true,
    "u1",
    "Europe/Zurich",
  );
  return new URL(location).searchParams.get("code");
}
const exchange = (clientId, code, extra = {}) =>
  oauth.token(
    new URLSearchParams({
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT,
      ...extra,
    }),
  );
const refresh = (clientId, token) =>
  oauth.token(new URLSearchParams({ grant_type: "refresh_token", client_id: clientId, refresh_token: token }));

test("issues a token bound to the approving user, scope and time zone", () => {
  const client = newClient();
  const tokens = exchange(client, codeFor(client));
  const grant = oauth.verify(tokens.access_token);
  assert.equal(grant.user_id, "u1");
  assert.equal(grant.timezone, "Europe/Zurich");
  assert.equal(grant.scope, `${READ_SCOPE} ${WRITE_SCOPE}`);
  assert.equal(oauth.verify("nope"), null);
  assert.equal(oauth.verify(tokens.refresh_token), null);
});

test("a read-only request stays read-only", () => {
  const client = newClient();
  const tokens = exchange(client, codeFor(client, { scope: READ_SCOPE }));
  assert.equal(oauth.verify(tokens.access_token).scope, READ_SCOPE);
  assert.equal(refresh(client, tokens.refresh_token).scope, READ_SCOPE);
});

test("rejects a wrong PKCE verifier, redirect URI, client and expired code", () => {
  const client = newClient();
  const code = codeFor(client);
  assert.throws(() => exchange(client, code, { code_verifier: "wrong" }), /PKCE/);
  assert.throws(() => exchange(client, code, { redirect_uri: "https://evil.test/" }), /redirect_uri/);
  assert.throws(() => exchange(newClient(), code), /Invalid or expired/);
  clock += 3 * 60_000;
  assert.throws(() => exchange(client, code), /Invalid or expired/);
});

test("replaying a code or refresh token revokes the connection", () => {
  const client = newClient();
  const code = codeFor(client);
  const first = exchange(client, code);
  assert.throws(() => exchange(client, code), /already used/);
  assert.equal(oauth.verify(first.access_token), null);

  const second = exchange(client, codeFor(client));
  const third = refresh(client, second.refresh_token);
  assert.ok(oauth.verify(third.access_token));
  assert.throws(() => refresh(client, second.refresh_token), /already used/);
  assert.equal(oauth.verify(third.access_token), null);
  assert.throws(() => refresh(client, third.refresh_token), /Invalid or expired/);
});

test("access tokens expire after an hour", () => {
  const client = newClient();
  const tokens = exchange(client, codeFor(client));
  clock += 61 * 60_000;
  assert.equal(oauth.verify(tokens.access_token), null);
  assert.ok(refresh(client, tokens.refresh_token).access_token);
});

test("only redirects to registered addresses", () => {
  const client = newClient();
  assert.throws(
    () => oauth.authorize(authorizeParams(client, { redirect_uri: "https://evil.test/cb" })),
    /Unregistered/,
  );
  assert.throws(() => oauth.authorize(authorizeParams("unknown")), /Unknown app/);
  const plain = new URL(oauth.authorize(authorizeParams(client, { code_challenge_method: "plain" })));
  assert.equal(plain.origin + plain.pathname, REDIRECT);
  assert.equal(plain.searchParams.get("error"), "invalid_request");
  const target = new URL(oauth.authorize(authorizeParams(client, { resource: "https://other.test/mcp" })));
  assert.equal(target.searchParams.get("error"), "invalid_target");

  const native = oauth.register({ redirect_uris: ["http://localhost/callback"] }).client_id;
  const location = oauth.authorize(authorizeParams(native, { redirect_uri: "http://localhost:4321/callback" }));
  assert.ok(isConsentPath(location.slice(BASE.length)));
  for (const uri of ["http://evil.test/", "javascript:alert(1)", "https://a:b@evil.test/", "https://x.test/#f"]) {
    assert.throws(() => oauth.register({ redirect_uris: [uri] }), /redirect URIs/);
  }
});

test("denying returns access_denied and uses up the request", () => {
  const request = pendingOf(oauth.authorize(authorizeParams(newClient())));
  const url = new URL(oauth.decide(request, false, "u1", "UTC"));
  assert.equal(url.searchParams.get("error"), "access_denied");
  assert.equal(url.searchParams.get("state"), "s1");
  assert.equal(oauth.decide(request, true, "u1", "UTC"), null);
});

test("only the owner can disconnect", () => {
  const client = newClient();
  const tokens = exchange(client, codeFor(client));
  const { id } = oauth.verify(tokens.access_token);
  assert.ok(oauth.listGrants("u1").some((grant) => grant.id === id));
  assert.equal(oauth.listGrants("u2").length, 0);
  assert.equal(oauth.disconnect(id, "u2"), false);
  assert.ok(oauth.verify(tokens.access_token));
  assert.equal(oauth.disconnect(id, "u1"), true);
  assert.equal(oauth.verify(tokens.access_token), null);
});

test("login only returns to the consent page", () => {
  assert.ok(isConsentPath(`/oauth/consent?request=${"a".repeat(43)}`));
  for (const path of [null, "/app", "//evil.test", `https://evil.test/oauth/consent?request=${"a".repeat(43)}`]) {
    assert.equal(isConsentPath(path), false);
  }
});

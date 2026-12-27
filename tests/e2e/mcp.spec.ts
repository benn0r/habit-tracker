import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import Database from "better-sqlite3";
import { APP_ORIGIN } from "./support";

const VERIFIER = "e2e-verifier-".repeat(4);
const REDIRECT = `${APP_ORIGIN}/api/health`;

test("an app connects through OAuth, uses its tools and is disconnected", async ({ context, page, request }) => {
  const challenge = await request.post("/mcp", { data: {} });
  expect(challenge.status()).toBe(401);
  const resourceUrl = challenge.headers()["www-authenticate"].match(/resource_metadata="([^"]+)"/)![1];
  const resource = await (await request.get(resourceUrl)).json();
  expect(resource.resource).toBe(`${APP_ORIGIN}/mcp`);
  const metadata = await (await request.get("/.well-known/oauth-authorization-server")).json();
  expect(metadata.issuer).toBe(resource.authorization_servers[0]);

  const registration = await request.post(metadata.registration_endpoint, {
    data: { client_name: "Claude", redirect_uris: [REDIRECT] },
  });
  expect(registration.status()).toBe(201);
  const { client_id } = await registration.json();
  const authorizeUrl = `${metadata.authorization_endpoint}?${new URLSearchParams({
    client_id,
    redirect_uri: REDIRECT,
    response_type: "code",
    code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
    code_challenge_method: "S256",
    state: "e2e",
    scope: resource.scopes_supported.join(" "),
    resource: resource.resource,
  })}`;

  // Signed out, the consent page goes to the Todoist login and remembers where to return.
  const consent = (await request.get(authorizeUrl, { maxRedirects: 0 })).headers().location;
  const toLogin = await request.get(consent, { maxRedirects: 0 });
  expect(toLogin.headers().location).toContain("/api/auth/login?next=%2Foauth%2Fconsent");
  const login = await request.get(new URL(toLogin.headers().location, APP_ORIGIN).href, { maxRedirects: 0 });
  expect(login.headers()["set-cookie"]).toContain("login_next=%2Foauth%2Fconsent");

  // The server created the schema above; sign in a real user, because tokens need one.
  const userId = `mcp-${randomUUID()}`;
  const session = randomUUID();
  const db = new Database(process.env.SQLITE_PATH || "/tmp/habit-tracker-e2e.db");
  db.prepare(
    "INSERT INTO users(id,name,email,access_token) VALUES(?,'Fantasy Athlete','athlete@example.test','x')",
  ).run(userId);
  db.prepare("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,'2999-01-01')").run(
    createHash("sha256").update(session).digest("hex"),
    userId,
  );
  db.prepare(
    "INSERT INTO habits(user_id,task_id,content,todoist_recurrence,project_name) VALUES(?,'sport','Sport','every day','Home')",
  ).run(userId);
  db.close();
  await context.addCookies([{ name: "ritual_session", value: session, url: APP_ORIGIN }]);

  await page.goto(authorizeUrl);
  await expect(page.getByRole("heading", { name: "Connect Claude?" })).toBeVisible();
  // The address holds the request secret, so it must not reach analytics.
  await expect(page.locator('script[src="/p/js/script.js"]')).toHaveCount(0);
  await expect(page.getByText("athlete@example.test")).toBeVisible();
  await page.getByRole("button", { name: "Allow" }).click();
  await page.waitForURL(/\/api\/health\?/);
  const callback = new URL(page.url()).searchParams;
  expect(callback.get("state")).toBe("e2e");

  const tokenResponse = await request.post(metadata.token_endpoint, {
    form: {
      grant_type: "authorization_code",
      client_id,
      code: callback.get("code")!,
      code_verifier: VERIFIER,
      redirect_uri: REDIRECT,
    },
  });
  expect(tokenResponse.status()).toBe(200);
  const { access_token } = await tokenResponse.json();

  const client = new Client({ name: "e2e", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource.resource), {
      requestInit: { headers: { Authorization: `Bearer ${access_token}` } },
    }),
  );
  const call = async (name: string, args = {}) => {
    const result = await client.callTool({ name, arguments: args });
    return { isError: Boolean(result.isError), text: (result.content as { text: string }[])[0].text };
  };
  expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual([
    "list_habits",
    "get_habit_history",
    "list_missed_periods",
    "list_completions",
    "list_vacations",
    "add_missed_checkin",
    "delete_missed_checkin",
    "add_vacation",
    "update_vacation",
    "delete_vacation",
  ]);
  const { habits, today } = JSON.parse((await call("list_habits")).text);
  expect(habits.map((habit: { name: string }) => habit.name)).toEqual(["Sport"]);
  const added = JSON.parse((await call("add_missed_checkin", { habit_id: "sport", date: today })).text);
  expect(added.period.state).toBe("done");
  expect(await call("delete_missed_checkin", { entry_id: 999999 })).toEqual({
    isError: true,
    text: "Manual entry not found",
  });
  await call("add_vacation", { title: "Dragon Cove", start_date: "2026-08-01", end_date: "2026-08-07" });
  await page.goto("/app/vacations");
  await expect(page.getByText("Dragon Cove")).toBeVisible();

  await page.goto("/app/connections");
  await expect(page.getByText("Claude", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Set up Claude", exact: true })).toBeVisible();
  await expect(page.locator("ol code")).toHaveText(resource.resource);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("No apps are connected.")).toBeVisible();
  await expect(client.listTools()).rejects.toThrow();
});

test("consent decisions from other origins are rejected", async ({ request }) => {
  const response = await request.post("/oauth/decision", {
    headers: { Origin: "https://evil.example" },
    form: { request: "x", decision: "allow" },
  });
  expect(response.status()).toBe(403);
});

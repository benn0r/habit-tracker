import assert from "node:assert/strict";
import test from "node:test";
import { trackTool } from "../../lib/analytics.ts";

const request = new Request("https://habits.example.com/mcp", {
  headers: { "User-Agent": "Claude", "CF-Connecting-IP": "203.0.113.7", Authorization: "Bearer secret" },
});

test("sends only the tool's name and outcome", async () => {
  process.env.PLAUSIBLE_DOMAIN = "habits.example.com";
  process.env.PLAUSIBLE_API_URL = "https://habits.example.com/p";
  const calls = [];
  await trackTool("add_vacation", false, request, async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return new Response(null, { status: 202 });
  });
  assert.deepEqual(calls, [
    {
      url: "https://habits.example.com/p/api/event",
      headers: { "Content-Type": "application/json", "User-Agent": "Claude", "X-Plausible-IP": "203.0.113.7" },
      body: {
        name: "MCP Tool",
        url: "https://habits.example.com/mcp",
        domain: "habits.example.com",
        props: { tool: "add_vacation", client: "oauth", result: "error" },
      },
    },
  ]);
});

test("never fails a request and stays off without a domain", async (t) => {
  t.mock.method(console, "warn", () => {});
  await trackTool("list_habits", true, request, async () => {
    throw new Error("offline");
  });
  delete process.env.PLAUSIBLE_DOMAIN;
  await trackTool("list_habits", true, request, () => assert.fail("must not send"));
});

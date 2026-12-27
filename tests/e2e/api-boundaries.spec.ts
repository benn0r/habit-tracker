import { expect, test } from "@playwright/test";
import { APP_ORIGIN, authenticate } from "./support";

test("protected API routes reject anonymous requests", async ({ request }) => {
  const responses = await Promise.all([
    request.get("/api/dashboard"),
    request.get("/api/vacations"),
    request.post("/api/vacations", { data: {} }),
    request.patch("/api/habits/flight", { data: {} }),
    request.post("/api/habits/flight/manual-completions", { data: { date: "2026-08-07" } }),
    request.delete("/api/habits/flight/manual-completions/1"),
    request.delete("/api/vacations/1"),
    request.post("/api/sync"),
    request.get("/api/sync"),
  ]);

  for (const response of responses) {
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  }
});

test("OAuth login uses read-only scope and a protected state cookie", async ({ request }) => {
  const response = await request.get("/api/auth/login", { maxRedirects: 0 });
  expect(response.status()).toBe(307);

  const location = new URL(response.headers().location);
  expect(location.origin).toBe("https://todoist.com");
  expect(location.pathname).toBe("/oauth/authorize");
  expect(location.searchParams.get("scope")).toBe("data:read");
  expect(location.searchParams.get("state")).toMatch(/^[a-f0-9]{48}$/);

  const cookie = response.headers()["set-cookie"];
  expect(cookie).toContain("todoist_state=");
  expect(cookie).toContain("HttpOnly");
  expect(cookie).toContain("SameSite=lax");
});

test("authenticated APIs reject invalid vacation and rhythm payloads", async ({ context }) => {
  await authenticate(context);

  const vacation = await context.request.post("/api/vacations", {
    data: { title: "Impossible trip", startDate: "2026-02-30", endDate: "2026-03-02" },
  });
  expect(vacation.status()).toBe(400);
  expect(await vacation.json()).toEqual({ error: "Valid start date is required" });

  const interval = await context.request.patch("/api/habits/flight", {
    data: { type: "interval", count: -2 },
  });
  expect(interval.status()).toBe(400);
  expect(await interval.json()).toEqual({ error: "Interval must be between 2 and 365 days" });

  const missingHabit = await context.request.patch("/api/habits/not-found", { data: { label: "Training" } });
  expect(missingHabit.status()).toBe(404);
  expect(await missingHabit.json()).toEqual({ error: "Habit not found" });

  const manualEntry = await context.request.post("/api/habits/flight/manual-completions", {
    data: { date: "2026-02-30" },
  });
  expect(manualEntry.status()).toBe(400);
  expect(await manualEntry.json()).toEqual({ error: "Valid completion date is required" });

  const missingManualHabit = await context.request.post("/api/habits/not-found/manual-completions", {
    data: { date: "2026-08-07" },
  });
  expect(missingManualHabit.status()).toBe(404);
  expect(await missingManualHabit.json()).toEqual({ error: "Habit not found" });

  const missingManualEntry = await context.request.delete("/api/habits/not-found/manual-completions/999");
  expect(missingManualEntry.status()).toBe(404);
  expect(await missingManualEntry.json()).toEqual({ error: "Manual entry not found" });
});

test("logging out returns to the public address, not the container's", async ({ request }) => {
  const response = await request.post("/api/auth/logout", {
    headers: { Host: "0.0.0.0:3000" },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toBe(`${APP_ORIGIN}/`);
  expect(response.headers()["set-cookie"]).toContain("ritual_session=;");
});

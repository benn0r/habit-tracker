import { expect, test } from "@playwright/test";
import { LANGUAGES } from "../../lib/i18n/index";
import { authenticate } from "./support";

test("landing pages have an address, language and login per language", async ({ page }) => {
  await page.goto("/hr");
  await expect(page.locator("html")).toHaveAttribute("lang", "hr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Tvoje navike.");
  await expect(page.getByRole("link", { name: "Nastavi s Todoistom" })).toHaveAttribute(
    "href",
    "/api/auth/login?lang=hr",
  );
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/hr$/);
  await expect(page.locator('link[rel="alternate"][hreflang="pt-BR"]')).toHaveAttribute("href", /\/pt-br$/);
  await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
  expect((await page.request.get("/xx")).status()).toBe(404);
});

test("no language overflows the landing page", async ({ page }) => {
  for (const { path } of LANGUAGES) {
    await page.goto(path);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, path).toBeLessThanOrEqual(0);
  }
});

test("the language menu switches the app and is remembered", async ({ context, page }) => {
  await authenticate(context);
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: "Your dashboard" })).toBeVisible();
  await page.getByLabel("Language").selectOption("de");
  await expect(page.getByRole("heading", { name: "Deine Übersicht" })).toBeVisible();
  await page.goto("/app/vacations");
  await expect(page.getByRole("heading", { name: "Ferien", exact: true })).toBeVisible();
  await page.goto("/app/connections");
  await expect(page.getByRole("heading", { name: "Verbundene Apps" })).toBeVisible();
  await expect(page.locator("ol a")).toHaveText("Claudes Connector-Einstellungen");
});

test("the menu changes the address of a landing page", async ({ page }) => {
  // The menu works once the page is hydrated.
  await page.goto("/fr", { waitUntil: "networkidle" });
  await page.getByLabel("Langue").selectOption("uk");
  await expect(page).toHaveURL(/\/uk$/);
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Мова").selectOption("en");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Your habits.");
});

test.describe("without a choice", () => {
  test.use({ locale: "cs-CZ" });
  test("follows the browser's language", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "cs");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Tvoje návyky.");
  });
});

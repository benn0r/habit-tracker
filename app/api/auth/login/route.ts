import { NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { isLocale } from "@/lib/i18n";
import { setLanguageCookie } from "@/lib/i18n/cookie";
import { isConsentPath } from "@/lib/oauth";

export async function GET(request: Request) {
  const state = randomBytes(24).toString("hex");
  const origin = process.env.APP_URL || new URL(request.url).origin;
  const url = new URL("https://todoist.com/oauth/authorize");
  url.searchParams.set("client_id", process.env.TODOIST_CLIENT_ID || "");
  url.searchParams.set("scope", "data:read");
  url.searchParams.set("state", state);
  const response = NextResponse.redirect(url);
  response.cookies.set("todoist_state", state, {
    httpOnly: true,
    secure: origin.startsWith("https"),
    sameSite: "lax",
    maxAge: 600,
  });
  const params = new URL(request.url).searchParams;
  // The localized landing pages pass their language on to the app.
  const language = params.get("lang");
  if (isLocale(language)) setLanguageCookie(response, request, language);
  const next = params.get("next");
  if (isConsentPath(next)) {
    response.cookies.set("login_next", next, {
      httpOnly: true,
      secure: origin.startsWith("https"),
      sameSite: "lax",
      maxAge: 600,
    });
  } else response.cookies.delete("login_next");
  return response;
}

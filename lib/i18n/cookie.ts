import type { NextResponse } from "next/server";
import { LANGUAGE_COOKIE, type Locale } from "@/lib/i18n";
import { baseUrl } from "@/lib/oauth";

export function setLanguageCookie(response: NextResponse, request: Request, locale: Locale) {
  response.cookies.set(LANGUAGE_COOKIE, locale, {
    httpOnly: true,
    secure: baseUrl(request).startsWith("https"),
    sameSite: "lax",
    maxAge: 400 * 86400,
  });
}

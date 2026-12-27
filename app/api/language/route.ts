import { NextResponse } from "next/server";
import { isLocale } from "@/lib/i18n";
import { setLanguageCookie } from "@/lib/i18n/cookie";

export async function POST(request: Request) {
  const { language } = (await request.json().catch(() => ({}))) as { language?: unknown };
  if (!isLocale(language)) return NextResponse.json({ error: "Unknown language" }, { status: 400 });
  const response = NextResponse.json({ ok: true });
  setLanguageCookie(response, request, language);
  return response;
}

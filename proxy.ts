import { NextResponse, type NextRequest } from "next/server";
import { LANGUAGES, LOCALE_HEADER } from "@/lib/i18n";

/** Serves the landing page in the language of its address, such as /de. */
export function proxy(request: NextRequest) {
  const language = LANGUAGES.find(({ path }) => path === request.nextUrl.pathname);
  if (!language || language.path === "/") return NextResponse.next();
  const headers = new Headers(request.headers);
  headers.set(LOCALE_HEADER, language.code);
  const url = request.nextUrl.clone();
  url.pathname = "/";
  return NextResponse.rewrite(url, { request: { headers } });
}

// Next.js needs a literal here; tests/unit/i18n.test.mjs compares it with the languages.
export const config = {
  matcher: "/(de|fr|it|es|nl|pt-pt|pt-br|da|nb|sv|fi|pl|cs|sk|sl|hr|sr-latn|hu|ro|bg|uk|ja)",
};

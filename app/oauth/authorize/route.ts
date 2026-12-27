import { NextResponse } from "next/server";
import { OAuthError } from "@/lib/oauth";
import { oauthFor } from "@/lib/oauth-http";

export function GET(request: Request) {
  try {
    return NextResponse.redirect(oauthFor(request).authorize(new URL(request.url).searchParams), 302);
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error;
    return new NextResponse(error.message, { status: error.status });
  }
}

import { NextResponse } from "next/server";
import { getUserId } from "@/lib/auth";
import { baseUrl } from "@/lib/oauth";
import { isSameOrigin, oauthFor } from "@/lib/oauth-http";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const userId = await getUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  oauthFor(request).disconnect((await context.params).id, userId);
  return NextResponse.redirect(`${baseUrl(request)}/app/connections`, 303);
}

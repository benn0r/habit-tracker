import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { baseUrl, createOAuth, OAuthError } from "@/lib/oauth";

const MAX_BODY_BYTES = 64 * 1024;

export const oauthFor = (request: Request) => createOAuth(getDb(), baseUrl(request));

export async function readBody(request: Request) {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader?.read()) {
    size += part.value.byteLength;
    if (size > MAX_BODY_BYTES) throw new OAuthError("invalid_request", "Request too large", 413);
    chunks.push(part.value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function oauthJson(run: () => Promise<unknown>, status = 200) {
  const headers = { "Cache-Control": "no-store" };
  try {
    return NextResponse.json(await run(), { status, headers });
  } catch (error) {
    if (!(error instanceof OAuthError)) throw error;
    return NextResponse.json(
      { error: error.code, error_description: error.message },
      { status: error.status, headers },
    );
  }
}

/** Session cookies are SameSite=Lax; this also rejects forms posted by sibling subdomains. */
export const isSameOrigin = (request: Request) => request.headers.get("origin") === new URL(baseUrl(request)).origin;

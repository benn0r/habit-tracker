import { OAuthError } from "@/lib/oauth";
import { oauthFor, oauthJson, readBody } from "@/lib/oauth-http";

export function POST(request: Request) {
  return oauthJson(async () => {
    const text = await readBody(request);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      throw new OAuthError("invalid_client_metadata", "Invalid JSON");
    }
    return oauthFor(request).register(body);
  }, 201);
}

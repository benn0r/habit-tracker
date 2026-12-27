import { oauthFor, oauthJson, readBody } from "@/lib/oauth-http";

export function POST(request: Request) {
  return oauthJson(async () => oauthFor(request).token(new URLSearchParams(await readBody(request))));
}

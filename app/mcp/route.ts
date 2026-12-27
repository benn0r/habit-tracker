import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { NextResponse } from "next/server";
import { trackTool } from "@/lib/analytics";
import { getDb } from "@/lib/db";
import { createMcpServer } from "@/lib/mcp";
import { baseUrl, SCOPES } from "@/lib/oauth";
import { oauthFor } from "@/lib/oauth-http";

function authenticate(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  return token ? oauthFor(request).verify(token) : null;
}

function unauthorized(request: Request) {
  const metadata = `${baseUrl(request)}/.well-known/oauth-protected-resource/mcp`;
  const error = request.headers.has("authorization") ? 'error="invalid_token", ' : "";
  return NextResponse.json(
    { error: "Unauthorized" },
    {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer ${error}resource_metadata="${metadata}", scope="${SCOPES.join(" ")}"` },
    },
  );
}

// Stateless Streamable HTTP: a fresh server per request, bound to the token's connection.
export async function POST(request: Request) {
  const grant = authenticate(request);
  if (!grant) return unauthorized(request);
  const server = createMcpServer(getDb(), grant, (tool, ok) => void trackTool(tool, ok, request));
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
    maxRequestBodySize: 256 * 1024,
  });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

function notAllowed(request: Request) {
  if (!authenticate(request)) return unauthorized(request);
  return NextResponse.json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "POST" } });
}

export { notAllowed as GET, notAllowed as DELETE };

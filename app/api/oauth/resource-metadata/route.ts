import { NextResponse } from "next/server";
import { baseUrl, SCOPES } from "@/lib/oauth";

export function GET(request: Request) {
  const base = baseUrl(request);
  return NextResponse.json({
    resource: `${base}/mcp`,
    resource_name: "Habit Tracker",
    authorization_servers: [base],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
  });
}

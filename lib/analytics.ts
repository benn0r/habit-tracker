/**
 * Usage events for Plausible, so MCP use shows up next to the page views. Events carry only the tool's name and
 * outcome: never habit names, IDs, dates or tokens. Sending never delays or fails a request.
 */
export function trackTool(tool: string, ok: boolean, request: Request, send: typeof fetch = fetch) {
  const domain = process.env.PLAUSIBLE_DOMAIN;
  const api = process.env.PLAUSIBLE_API_URL;
  if (!domain || !api) return Promise.resolve();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    // Plausible ignores events without a User-Agent.
    "User-Agent": request.headers.get("user-agent") || "habit-tracker",
  };
  // Plausible hashes the address with a daily salt to count visitors and does not store it.
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0].trim();
  if (ip) headers["X-Plausible-IP"] = ip;
  return send(`${api}/api/event`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      name: "MCP Tool",
      url: `https://${domain}/mcp`,
      domain,
      props: { tool, client: "oauth", result: ok ? "ok" : "error" },
    }),
    signal: AbortSignal.timeout(5000),
  })
    .then((response) => {
      if (!response.ok) console.warn(`Analytics event rejected: ${response.status}`);
    })
    .catch(() => console.warn("Analytics event failed"));
}

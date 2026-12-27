import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createOAuth, WRITE_SCOPE } from "@/lib/oauth";
import { siteUrl } from "@/lib/site";
import Analytics from "@/app/Analytics";
import SiteFooter from "@/app/SiteFooter";

export default async function ConnectionsPage() {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const base = siteUrl();
  const endpoint = `${base}/mcp`;
  const grants = createOAuth(getDb(), base).listGrants(userId);

  return (
    <main className="access-shell">
      <Analytics />
      <a href="/app">← Dashboard</a>
      <section className="access-card">
        <h1>Connected apps</h1>
        {grants.length ? (
          grants.map((grant) => (
            <div className="access-grant" key={grant.id}>
              <span>
                <strong>{grant.client_name}</strong>
                <small>
                  {grant.scope.split(" ").includes(WRITE_SCOPE)
                    ? "Reads habits; writes check-ins and vacations"
                    : "Reads habits"}
                </small>
                <small>
                  Connected {grant.created_at.slice(0, 10)} · last used {grant.last_used_at?.slice(0, 10) || "never"} ·{" "}
                  {grant.timezone}
                </small>
              </span>
              <form action={`/api/connections/${grant.id}/disconnect`} method="post">
                <button className="button ghost compact">Disconnect</button>
              </form>
            </div>
          ))
        ) : (
          <p>No apps are connected.</p>
        )}
      </section>
      <section className="access-card">
        <h2>Set up Claude</h2>
        <ol>
          <li>
            Open{" "}
            <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">
              Claude’s connector settings
            </a>
            , then choose <strong>Add</strong> and <strong>Add custom connector</strong>.
          </li>
          <li>
            Enter this address: <code>{endpoint}</code>
          </li>
          <li>
            If Claude asks how to sign in, choose <strong>OAuth</strong> with <strong>Automatic registration</strong>.
            You need no client ID or secret.
          </li>
          <li>Connect, check what Claude may do and choose Allow.</li>
          <li>
            In a chat, open <strong>+</strong> → <strong>Connectors</strong> and turn on Habit Tracker.
          </li>
        </ol>
        <p>The connection belongs to your Claude account, so it also works in the desktop and mobile apps.</p>
        <h2>Set up Claude Code</h2>
        <p>
          Run <code>{`claude mcp add --transport http habit-tracker ${endpoint}`}</code>, then enter <code>/mcp</code>{" "}
          in Claude Code to sign in.
        </p>
        <h2>Other apps</h2>
        <p>
          Any app that supports remote MCP servers with OAuth and automatic client registration can use the same
          address.
        </p>
        <h2>Things to ask</h2>
        <ul>
          <li>“Which habits did I miss most this month?”</li>
          <li>“I went running yesterday but forgot to tick it off.”</li>
          <li>“Add a vacation from the 3rd to the 10th.”</li>
        </ul>
      </section>
      <SiteFooter />
    </main>
  );
}

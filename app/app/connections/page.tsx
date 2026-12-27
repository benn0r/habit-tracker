import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createOAuth, WRITE_SCOPE } from "@/lib/oauth";
import SiteFooter from "@/app/SiteFooter";

export default async function ConnectionsPage() {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const base = (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
  const grants = createOAuth(getDb(), base).listGrants(userId);

  return (
    <main className="access-shell">
      <a href="/app">← Dashboard</a>
      <section className="access-card">
        <h1>Connected apps</h1>
        <p>
          To connect Claude, open its connector settings, add a custom connector and enter <code>{`${base}/mcp`}</code>.
        </p>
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
      <SiteFooter />
    </main>
  );
}

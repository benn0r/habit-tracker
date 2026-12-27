import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createOAuth } from "@/lib/oauth";
import TimezoneField from "./TimezoneField";

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string | string[] }>;
}) {
  const { request } = await searchParams;
  const secret = typeof request === "string" ? request : "";
  const view = createOAuth(getDb(), process.env.APP_URL || "").consentView(secret);
  if (!view) {
    return (
      <main className="access-shell">
        <section className="access-card">
          <h1>Request expired</h1>
          <p>Start connecting again from the app you came from.</p>
        </section>
      </main>
    );
  }
  const userId = await getUserId();
  if (!userId) redirect(`/api/auth/login?next=${encodeURIComponent(`/oauth/consent?request=${secret}`)}`);
  const user = getDb().prepare("SELECT name,email FROM users WHERE id=?").get(userId) as
    { name: string; email: string | null } | undefined;

  return (
    <main className="access-shell">
      <section className="access-card">
        <h1>Connect {view.clientName}?</h1>
        <p>
          Signed in as <strong>{user?.email || user?.name}</strong>. After you allow it, you return to{" "}
          <strong>{view.redirectHost}</strong>. Only continue if you started this yourself.
        </p>
        <p>It will be able to:</p>
        <ul>
          <li>Read your habits, completions, missed periods and vacations</li>
          {view.canWrite && <li>Add and delete manual check-ins for missed habits</li>}
          {view.canWrite && <li>Add, change and delete vacations</li>}
        </ul>
        <p>It cannot change habit settings or access your Todoist account.</p>
        <form action="/oauth/decision" method="post">
          <input type="hidden" name="request" value={secret} />
          <TimezoneField />
          <div className="access-actions">
            <button className="button primary" name="decision" value="allow">
              Allow
            </button>
            <button className="button ghost" name="decision" value="deny">
              Cancel
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

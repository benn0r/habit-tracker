import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getTranslator } from "@/lib/i18n/server";
import { createOAuth } from "@/lib/oauth";
import { rich } from "@/app/rich";
import TimezoneField from "./TimezoneField";

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string | string[] }>;
}) {
  const { t } = await getTranslator();
  const { request } = await searchParams;
  const secret = typeof request === "string" ? request : "";
  const view = createOAuth(getDb(), process.env.APP_URL || "").consentView(secret);
  if (!view) {
    return (
      <main className="access-shell">
        <section className="access-card">
          <h1>{t("consent.expired")}</h1>
          <p>{t("consent.expiredText")}</p>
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
        <h1>{t("consent.title", { app: view.clientName })}</h1>
        <p>
          {rich(t("consent.text"), {
            b: (content) => <strong>{content === "{user}" ? user?.email || user?.name : view.redirectHost}</strong>,
          })}
        </p>
        <p>{t("consent.can")}</p>
        <ul>
          <li>{t("consent.read")}</li>
          {view.canWrite && <li>{t("consent.checkins")}</li>}
          {view.canWrite && <li>{t("consent.vacations")}</li>}
        </ul>
        <p>{t("consent.cannot")}</p>
        <form action="/oauth/decision" method="post">
          <input type="hidden" name="request" value={secret} />
          <TimezoneField />
          <div className="access-actions">
            <button className="button primary" name="decision" value="allow">
              {t("consent.allow")}
            </button>
            <button className="button ghost" name="decision" value="deny">
              {t("consent.cancel")}
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}

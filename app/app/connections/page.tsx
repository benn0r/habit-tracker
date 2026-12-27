import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { createOAuth, WRITE_SCOPE } from "@/lib/oauth";
import { getTranslator } from "@/lib/i18n/server";
import { siteUrl } from "@/lib/site";
import Analytics from "@/app/Analytics";
import Icon from "@/app/Icon";
import { rich } from "@/app/rich";
import SiteFooter from "@/app/SiteFooter";

export default async function ConnectionsPage() {
  const userId = await getUserId();
  if (!userId) redirect("/");
  const { t, date } = await getTranslator();
  const base = siteUrl();
  const endpoint = `${base}/mcp`;
  const grants = createOAuth(getDb(), base).listGrants(userId);

  return (
    <main className="access-shell">
      <Analytics />
      <a href="/app">
        <Icon name="back" /> {t("apps.back")}
      </a>
      <section className="access-card">
        <h1>{t("nav.apps")}</h1>
        {grants.length ? (
          grants.map((grant) => (
            <div className="access-grant" key={grant.id}>
              <span>
                <strong>{grant.client_name}</strong>
                <small>{grant.scope.split(" ").includes(WRITE_SCOPE) ? t("apps.readWrite") : t("apps.read")}</small>
                <small>
                  {t("apps.connected", { date: date(grant.created_at) })} ·{" "}
                  {grant.last_used_at ? t("apps.lastUsed", { date: date(grant.last_used_at) }) : t("apps.neverUsed")} ·{" "}
                  {grant.timezone}
                </small>
              </span>
              <form action={`/api/connections/${grant.id}/disconnect`} method="post">
                <button className="button ghost compact">{t("apps.disconnect")}</button>
              </form>
            </div>
          ))
        ) : (
          <p>{t("apps.none")}</p>
        )}
      </section>
      <section className="access-card">
        <h2>{t("apps.claude")}</h2>
        <ol>
          <li>
            {rich(t("apps.step1"), {
              a: (content) => (
                <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">
                  {content}
                </a>
              ),
            })}
          </li>
          <li>{rich(t("apps.step2", { url: endpoint }))}</li>
          <li>{rich(t("apps.step3"))}</li>
          <li>{rich(t("apps.step4"))}</li>
          <li>{rich(t("apps.step5"))}</li>
        </ol>
        <p>{t("apps.everywhere")}</p>
        <h2>{t("apps.claudeCode")}</h2>
        <p>
          {rich(t("apps.claudeCodeText", { command: `claude mcp add --transport http habit-tracker ${endpoint}` }))}
        </p>
        <h2>{t("apps.other")}</h2>
        <p>{t("apps.otherText")}</p>
        <h2>{t("apps.prompts")}</h2>
        <ul>
          <li>{t("prompt.missed")}</li>
          <li>{t("prompt.forgot")}</li>
          <li>{t("prompt.vacation")}</li>
        </ul>
      </section>
      <SiteFooter />
    </main>
  );
}

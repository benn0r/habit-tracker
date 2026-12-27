import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getUserId } from "@/lib/auth";
import { LANGUAGES, localePath } from "@/lib/i18n";
import { getPathLocale, getTranslator } from "@/lib/i18n/server";
import { siteUrl } from "@/lib/site";
import Analytics from "./Analytics";
import { rich } from "./rich";
import SiteFooter from "./SiteFooter";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const languages = Object.fromEntries(LANGUAGES.map(({ code, path }) => [code, path]));
  return {
    metadataBase: new URL(siteUrl()),
    alternates: {
      canonical: localePath((await getPathLocale()) ?? "en"),
      languages: { ...languages, "x-default": "/" },
    },
  };
}

const sample = Array.from({ length: 63 }, (_, i) =>
  i % 11 === 0 ? "miss" : i % 5 === 0 ? "soft" : i > 56 ? "none" : "done",
);

export default async function Home() {
  if (await getUserId()) redirect("/app");
  const { t } = await getTranslator();
  const pathLocale = await getPathLocale();
  const destination = `/api/auth/login${pathLocale ? `?lang=${pathLocale}` : ""}`;
  return (
    <main className="landing">
      <Analytics />
      <nav className="nav">
        <Link className="brand" href="/">
          <img className="brand-logo" src="/icons/favicon-rounded-192.png" alt="" width="34" height="34" /> Habit
          Tracker
        </Link>
        <a className="button ghost" href={destination}>
          {t("home.login")}
        </a>
      </nav>
      <div className="landing-top">
        <section className="hero">
          <span className="pill">{t("home.eyebrow")}</span>
          <h1>
            {t("home.title")}
            <br />
            <em>{t("home.titleAccent")}</em>
          </h1>
          <p>{t("home.intro")}</p>
          <a className="button primary" href={destination}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20.5 3.7c-.4-.2-.8-.2-1.2 0L12 8 4.7 3.7a1.2 1.2 0 0 0-1.2 2.1L11.4 10c.4.2.8.2 1.2 0l7.9-4.2c.8-.5.8-1.7 0-2.1ZM4.7 9.3a1.2 1.2 0 1 0-1.2 2.1l7.9 4.2c.4.2.8.2 1.2 0l7.9-4.2a1.2 1.2 0 1 0-1.2-2.1L12 13.2 4.7 9.3Zm0 5.6A1.2 1.2 0 1 0 3.5 17l7.9 4.2c.4.2.8.2 1.2 0l7.9-4.2a1.2 1.2 0 1 0-1.2-2.1L12 18.8l-7.3-3.9Z" />
            </svg>
            {t("home.continue")}
          </a>
          <small>{t("home.access")}</small>
        </section>
        <section className="preview">
          <div className="preview-head">
            <div>
              <span>{t("range.12m")}</span>
              <h2>{t("home.previewTitle")}</h2>
            </div>
            <div className="score">
              <strong>87%</strong>
              <span>{t("home.consistency")}</span>
            </div>
          </div>
          <div className="heatmap">
            {sample.map((v, i) => (
              <i key={i} className={v} />
            ))}
          </div>
          <div className="legend">
            <span>
              <i className="done" /> {t("state.done")}
            </span>
            <span>
              <i className="miss" /> {t("state.missed")}
            </span>
            <span>
              <i className="none" /> {t("home.notScheduled")}
            </span>
          </div>
        </section>
      </div>
      <div className="feature-row">
        <div>
          <h3>{rich(t("home.tagTitle"))}</h3>
          <p>{t("home.tagText")}</p>
        </div>
        <div>
          <h3>{t("home.rhythmTitle")}</h3>
          <p>{t("home.rhythmText")}</p>
        </div>
        <div>
          <h3>{t("home.storyTitle")}</h3>
          <p>{t("home.storyText")}</p>
        </div>
      </div>
      <section className="mcp-promo" id="claude">
        <div>
          <span className="pill">{t("home.claudeEyebrow")}</span>
          <h2>{t("home.claudeTitle")}</h2>
          <p>{t("home.claudeText")}</p>
          <p>{t("home.claudeControl")}</p>
          <a className="button ghost" href={destination}>
            {t("home.claudeLogin")}
          </a>
        </div>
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

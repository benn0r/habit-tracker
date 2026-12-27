"use client";

import { useI18n } from "./I18nProvider";

export default function LanguageMenu() {
  const { t, locale, languages } = useI18n();
  async function choose(code: string) {
    await fetch("/api/language", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ language: code }),
    });
    const next = languages.find((language) => language.code === code);
    // Localized landing pages have an address per language; every other page follows the cookie.
    if (next && languages.some((language) => language.path === window.location.pathname)) {
      window.location.assign(next.path);
    } else window.location.reload();
  }
  return (
    <select
      className="language-menu"
      aria-label={t("language")}
      value={locale}
      onChange={(event) => choose(event.target.value)}
    >
      {languages.map(({ code, name }) => (
        <option key={code} value={code} lang={code}>
          {name}
        </option>
      ))}
    </select>
  );
}

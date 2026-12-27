/**
 * Languages of the web app: those of the Shopping List and Food Tracker apps and more of Eastern Europe. The source is
 * English
 * (locales/en.ts); every locale translates every message, which the type check enforces. The language comes from the
 * page's address (/de), else the language cookie, else Accept-Language. The API and MCP stay English.
 */
import { bg } from "./locales/bg.ts";
import { cs } from "./locales/cs.ts";
import { da } from "./locales/da.ts";
import { de } from "./locales/de.ts";
import { en } from "./locales/en.ts";
import { es } from "./locales/es.ts";
import { fi } from "./locales/fi.ts";
import { fr } from "./locales/fr.ts";
import { hr } from "./locales/hr.ts";
import { hu } from "./locales/hu.ts";
import { it } from "./locales/it.ts";
import { ja } from "./locales/ja.ts";
import { nb } from "./locales/nb.ts";
import { nl } from "./locales/nl.ts";
import { pl } from "./locales/pl.ts";
import { ptBR } from "./locales/pt-br.ts";
import { ptPT } from "./locales/pt-pt.ts";
import { ro } from "./locales/ro.ts";
import { sk } from "./locales/sk.ts";
import { sl } from "./locales/sl.ts";
import { srLatn } from "./locales/sr-latn.ts";
import { sv } from "./locales/sv.ts";
import { uk } from "./locales/uk.ts";
import type { Messages } from "./translator.ts";

export const LOCALES = {
  en: { name: "English", messages: en as Messages },
  de: { name: "Deutsch", messages: de },
  fr: { name: "Français", messages: fr },
  it: { name: "Italiano", messages: it },
  es: { name: "Español", messages: es },
  nl: { name: "Nederlands", messages: nl },
  "pt-PT": { name: "Português (Portugal)", messages: ptPT },
  "pt-BR": { name: "Português (Brasil)", messages: ptBR },
  da: { name: "Dansk", messages: da },
  nb: { name: "Norsk bokmål", messages: nb },
  sv: { name: "Svenska", messages: sv },
  fi: { name: "Suomi", messages: fi },
  pl: { name: "Polski", messages: pl },
  cs: { name: "Čeština", messages: cs },
  sk: { name: "Slovenčina", messages: sk },
  sl: { name: "Slovenščina", messages: sl },
  hr: { name: "Hrvatski", messages: hr },
  "sr-Latn": { name: "Srpski (latinica)", messages: srLatn },
  hu: { name: "Magyar", messages: hu },
  ro: { name: "Română", messages: ro },
  bg: { name: "Български", messages: bg },
  uk: { name: "Українська", messages: uk },
  ja: { name: "日本語", messages: ja },
} satisfies Record<string, { name: string; messages: Messages }>;

export type Locale = keyof typeof LOCALES;
export const LOCALE_CODES = Object.keys(LOCALES) as Locale[];
export const LANGUAGE_COOKIE = "habit_lang";
/** Set by proxy.ts for the localized landing pages. */
export const LOCALE_HEADER = "x-habit-locale";

export const isLocale = (value: unknown): value is Locale => typeof value === "string" && Object.hasOwn(LOCALES, value);
/** The landing page in one language; English lives at the root. */
export const localePath = (locale: Locale) => (locale === "en" ? "/" : `/${locale.toLowerCase()}`);
/** For the language menu, without the messages. */
export const LANGUAGES = LOCALE_CODES.map((code) => ({ code, name: LOCALES[code].name, path: localePath(code) }));
export type Language = (typeof LANGUAGES)[number];

/**
 * A language tag's supported locale: pt-BR stays Brazilian, other Portuguese is pt-PT, Norwegian (no, nn) is Bokmål,
 * Serbian uses the Latin script and region tags fall back to their language (de-CH → de).
 */
export function matchLocale(tag: string): Locale | undefined {
  const lower = tag.trim().toLowerCase();
  const base = lower.split("-")[0];
  if (base === "pt") return lower === "pt-br" ? "pt-BR" : "pt-PT";
  if (base === "nb" || base === "nn" || base === "no") return "nb";
  if (base === "sr") return "sr-Latn";
  return LOCALE_CODES.find((code) => code === base);
}

/** The best supported locale for an Accept-Language header; English when none matches. */
export function negotiateLocale(header: string | null | undefined): Locale {
  const preferences = (header || "")
    .split(",")
    .map((entry) => {
      const [tag, ...params] = entry.split(";");
      const quality = params.map((param) => param.trim()).find((param) => param.startsWith("q="));
      return { tag, quality: quality ? Number(quality.slice(2)) || 0 : 1 };
    })
    .filter((preference) => preference.quality > 0)
    .sort((left, right) => right.quality - left.quality);
  for (const { tag } of preferences) {
    const locale = matchLocale(tag);
    if (locale) return locale;
  }
  return "en";
}

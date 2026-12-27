import { cookies, headers } from "next/headers";
import { isLocale, LANGUAGE_COOKIE, LOCALE_HEADER, LOCALES, negotiateLocale, type Locale } from "@/lib/i18n";
import { createTranslator } from "@/lib/i18n/translator";

/** The language named in the address of a localized landing page. */
export async function getPathLocale(): Promise<Locale | undefined> {
  const locale = (await headers()).get(LOCALE_HEADER);
  return isLocale(locale) ? locale : undefined;
}

export async function getTranslator() {
  const chosen = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  const locale =
    (await getPathLocale()) ?? (isLocale(chosen) ? chosen : negotiateLocale((await headers()).get("accept-language")));
  return createTranslator(locale, LOCALES[locale].messages);
}

import type { en } from "./locales/en.ts";

export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
type Source = typeof en;
export type MessageKey = keyof Source;
export type PluralKey = { [K in MessageKey]: Source[K] extends string ? never : K }[MessageKey];
export type TextKey = Exclude<MessageKey, PluralKey>;
/** A locale's messages: every key of the English source, texts as texts and plurals as plurals. */
export type Messages = { [K in MessageKey]: Source[K] extends string ? string : Plural };
type Params = Record<string, string | number>;

const fill = (text: string, params: Params) =>
  text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match));

/** Works in server and client components; only the current locale's messages reach the browser. */
export function createTranslator(locale: string, messages: Messages) {
  const plurals = new Intl.PluralRules(locale);
  const t = (key: TextKey, params: Params = {}) => fill(messages[key], params);
  return {
    locale,
    messages,
    t,
    /** For the small headings the design sets in capitals. */
    upper: (key: TextKey) => t(key).toLocaleUpperCase(locale),
    plural(key: PluralKey, count: number, params: Params = {}) {
      const forms = messages[key];
      return fill(forms[plurals.select(Math.abs(count))] ?? forms.other, { count, ...params });
    },
    date: (value: Date | string, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) =>
      new Date(value).toLocaleString(locale, options),
  };
}

export type Translator = ReturnType<typeof createTranslator>;

"use client";

import { createContext, useContext, useMemo } from "react";
import type { Language } from "@/lib/i18n";
import { createTranslator, type Messages, type Translator } from "@/lib/i18n/translator";

type Value = Translator & { languages: Language[] };
const I18nContext = createContext<Value | null>(null);

export default function I18nProvider({
  locale,
  messages,
  languages,
  children,
}: {
  locale: string;
  messages: Messages;
  languages: Language[];
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ ...createTranslator(locale, messages), languages }), [locale, messages, languages]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("I18nProvider is missing");
  return value;
}

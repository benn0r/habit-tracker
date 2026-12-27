"use client";

import { useI18n } from "./I18nProvider";
import LanguageMenu from "./LanguageMenu";

const BUILD_NUMBER = (process.env.NEXT_PUBLIC_APP_VERSION || "dev").slice(0, 7);

export default function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="site-footer">
      <span>Habit Tracker · {t("footer.build", { build: BUILD_NUMBER })}</span>
      <LanguageMenu />
    </footer>
  );
}

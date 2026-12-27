import type { Metadata, Viewport } from "next";
import { LANGUAGES } from "@/lib/i18n";
import { getTranslator } from "@/lib/i18n/server";
import I18nProvider from "./I18nProvider";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f5f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0e1412" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getTranslator();
  return {
    title: t("meta.title"),
    description: t("meta.description"),
    manifest: "/manifest.webmanifest",
    icons: {
      icon: [
        { url: "/icons/favicon-rounded-16.png", sizes: "16x16", type: "image/png" },
        { url: "/icons/favicon-rounded-32.png", sizes: "32x32", type: "image/png" },
        { url: "/icons/favicon-rounded-192.png", sizes: "192x192", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
    appleWebApp: {
      capable: true,
      statusBarStyle: "default",
      title: "Habit Tracker",
    },
  };
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { locale, messages } = await getTranslator();
  return (
    <html lang={locale}>
      <body>
        <I18nProvider locale={locale} messages={messages} languages={LANGUAGES}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}

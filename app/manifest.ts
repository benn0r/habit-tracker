import type { MetadataRoute } from "next";
import { getTranslator } from "@/lib/i18n/server";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { t, locale } = await getTranslator();
  return {
    name: "Habit Tracker",
    short_name: "Habits",
    lang: locale,
    description: t("meta.description"),
    start_url: "/",
    display: "standalone",
    background_color: "#f2f5f4",
    theme_color: "#f2f5f4",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

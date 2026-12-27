import type { MetadataRoute } from "next";
import { LANGUAGES } from "@/lib/i18n";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

// Only the landing page is public, once per language; everything else needs a login.
export default function sitemap(): MetadataRoute.Sitemap {
  const languages = Object.fromEntries(LANGUAGES.map(({ code, path }) => [code, `${siteUrl()}${path}`]));
  return LANGUAGES.map(({ path }) => ({ url: `${siteUrl()}${path}`, alternates: { languages } }));
}

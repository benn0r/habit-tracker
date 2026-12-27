import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

// Only the landing page is public; everything else needs a login.
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${siteUrl()}/` }];
}

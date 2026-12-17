import type { MetadataRoute } from "next";
import { getAllAvailableGameIds } from "@/platform/registry";
import { siteOrigin } from "@/platform/seo";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${siteOrigin}/` },
    ...getAllAvailableGameIds().map((id) => ({ url: `${siteOrigin}/games/${id}` })),
  ];
}

import type { MetadataRoute } from "next";
import { getPublicEnv } from "@/config/env";

export default function robots(): MetadataRoute.Robots {
  const baseUrl =
    getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";

  return {
    rules: {
      userAgent: "*",
      allow: [
        "/",
        "/courses",
        "/mushaf",
        "/tracks",
        "/blog",
        "/live-sessions",
        "/quran-sources",
        "/privacy",
        "/terms",
        "/certificates/",
      ],
      disallow: [
        "/admin",
        "/teacher",
        "/dashboard",
        "/orders",
        "/learn",
        "/api/",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}

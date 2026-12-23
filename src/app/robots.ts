import type { MetadataRoute } from "next";
import {
  getPublicEnv,
  isDatabaseEnvReady,
  isPreviewDeployEnv,
} from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function robots(): Promise<MetadataRoute.Robots> {
  const baseUrl =
    getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";

  if (!isDatabaseEnvReady() || isPreviewDeployEnv()) {
    return {
      rules: {
        userAgent: "*",
        disallow: ["/"],
      },
    };
  }

  const siteConfig = await getSiteConfig();
  const allow: string[] = [];
  if (isVisibilityEnabled(siteConfig, "page_home")) allow.push("/");
  if (isVisibilityEnabled(siteConfig, "page_courses")) {
    allow.push("/courses", "/tracks");
  }
  if (isVisibilityEnabled(siteConfig, "page_mushaf")) allow.push("/mushaf");
  if (isVisibilityEnabled(siteConfig, "page_blog")) allow.push("/blog");
  if (isVisibilityEnabled(siteConfig, "page_live_sessions")) {
    allow.push("/live-sessions");
  }
  if (isVisibilityEnabled(siteConfig, "page_quran_sources")) {
    allow.push("/quran-sources");
  }
  if (isVisibilityEnabled(siteConfig, "page_privacy_terms")) {
    allow.push("/privacy", "/terms");
  }
  if (isVisibilityEnabled(siteConfig, "page_certificates")) {
    allow.push("/certificates/");
  }

  return {
    rules: {
      userAgent: "*",
      allow,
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

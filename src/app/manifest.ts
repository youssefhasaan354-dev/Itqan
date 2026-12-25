import type { MetadataRoute } from "next";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { BRAND_HEX } from "@/lib/brand-tokens";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const envReady = isDatabaseEnvReady();
  const siteConfig = envReady ? await getSiteConfig() : DEFAULT_SITE_CONFIG;

  const appName =
    siteConfig.pwaManifestName ||
    siteConfig.platformNameAr ||
    DEFAULT_SITE_CONFIG.platformNameAr;
  const shortName =
    siteConfig.pwaManifestShortName ||
    siteConfig.platformNameAr ||
    DEFAULT_SITE_CONFIG.platformNameAr;

  const shortcuts: MetadataRoute.Manifest["shortcuts"] = [
    {
      name: "المصحف الشريف",
      short_name: "المصحف",
      description: "فتح المصحف الشريف للقراءة والاستماع",
      url: "/mushaf",
      icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }],
    },
  ];

  if (!envReady || isVisibilityEnabled(siteConfig, "page_courses")) {
    shortcuts.push({
      name: "الدورات التعليمية",
      short_name: "الدورات",
      description: "استعراض المسارات والدورات التعليمية",
      url: "/courses",
      icons: [{ src: "/brand/icon-192.png", sizes: "192x192" }],
    });
  }

  return {
    name: appName,
    short_name: shortName,
    description: `${siteConfig.taglineAr} — ${siteConfig.platformNameEn}`,
    dir: "rtl",
    lang: "ar",
    start_url: "/mushaf",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: BRAND_HEX.white,
    theme_color: BRAND_HEX.navy,
    categories: ["education", "books"],
    icons: [
      {
        src: "/brand/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts,
  };
}

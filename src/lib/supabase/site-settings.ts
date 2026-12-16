import { unstable_cache } from "next/cache";
import { getPublicEnv } from "@/config/env";
import {
  DEFAULT_SITE_CONFIG,
  type ColorPreset,
  type SiteConfig,
  type SocialLinks,
} from "@/config/site";
import { createSupabaseAdminClient } from "./admin";

function isSocialLinks(val: unknown): val is SocialLinks {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function isColorPreset(val: string): val is ColorPreset {
  return (
    val === "navy_gold" ||
    val === "emerald_gold" ||
    val === "deep_emerald" ||
    val === "warm_ivory"
  );
}

function buildPublicAssetUrl(
  supabaseUrl: string | undefined,
  storagePath: string | null | undefined
): string | null {
  if (!supabaseUrl || !storagePath) return null;
  const cleanBase = supabaseUrl.replace(/\/+$/, "");
  const cleanPath = storagePath.replace(/^\/+/, "");
  return `${cleanBase}/storage/v1/object/public/public-assets/${cleanPath}`;
}

async function fetchSiteConfigUncached(): Promise<SiteConfig> {
  const pubEnv = getPublicEnv();
  if (
    !pubEnv.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for site_settings"
    );
  }

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("public_site_settings_view")
    .select("*")
    .maybeSingle();

  if (error || !data) {
    throw new Error(
      `Failed loading public_site_settings_view: ${error?.message ?? "empty"}`
    );
  }

  const toggles =
    typeof data.feature_toggles === "object" &&
    data.feature_toggles !== null &&
    !Array.isArray(data.feature_toggles)
      ? (data.feature_toggles as Record<string, unknown>)
      : {};

  return {
    platformNameAr: data.platform_name_ar || DEFAULT_SITE_CONFIG.platformNameAr,
    platformNameEn: data.platform_name_en || DEFAULT_SITE_CONFIG.platformNameEn,
    taglineAr: data.tagline_ar || DEFAULT_SITE_CONFIG.taglineAr,
    logoLightUrl: buildPublicAssetUrl(
      pubEnv.NEXT_PUBLIC_SUPABASE_URL,
      data.logo_light_path
    ),
    logoDarkUrl: buildPublicAssetUrl(
      pubEnv.NEXT_PUBLIC_SUPABASE_URL,
      data.logo_dark_path
    ),
    faviconUrl: buildPublicAssetUrl(
      pubEnv.NEXT_PUBLIC_SUPABASE_URL,
      data.favicon_path
    ),
    colorPreset: isColorPreset(data.color_preset)
      ? data.color_preset
      : DEFAULT_SITE_CONFIG.colorPreset,
    socialLinks: isSocialLinks(data.social_links) ? data.social_links : {},
    contactEmail: data.contact_email?.trim() || null,
    contactPhone: data.contact_phone?.trim() || null,
    defaultLocale: data.default_locale === "en" ? "en" : "ar",
    numeralStyle: data.numeral_style === "western" ? "western" : "arabic_indic",
    googleOAuthEnabled: toggles.google_oauth === true,
    publicMushafEnabled: toggles.public_mushaf !== false,
    maintenanceMode: data.maintenance_mode === true,
  };
}

const getCachedSiteConfig = unstable_cache(
  fetchSiteConfigUncached,
  ["public-site-settings"],
  { tags: ["site-settings"], revalidate: 300 }
);

export async function getSiteConfig(): Promise<SiteConfig> {
  try {
    return await getCachedSiteConfig();
  } catch (err) {
    console.error("[site-settings] Falling back to DEFAULT_SITE_CONFIG:", err);
    return DEFAULT_SITE_CONFIG;
  }
}

import {
  DEFAULT_SITE_CONFIG,
  type ColorPreset,
  type SiteConfig,
  type SocialLinks,
} from "@/config/site";
import { createSupabaseServerClient } from "./server";

function isSocialLinks(val: unknown): val is SocialLinks {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function isColorPreset(val: string): val is ColorPreset {
  return (
    val === "emerald_gold" || val === "deep_emerald" || val === "warm_ivory"
  );
}

export async function getSiteConfig(): Promise<SiteConfig> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return DEFAULT_SITE_CONFIG;

    const { data, error } = await supabase
      .from("public_site_settings_view")
      .select("*")
      .maybeSingle();

    if (error || !data) {
      return DEFAULT_SITE_CONFIG;
    }

    const toggles =
      typeof data.feature_toggles === "object" &&
      data.feature_toggles !== null &&
      !Array.isArray(data.feature_toggles)
        ? (data.feature_toggles as Record<string, unknown>)
        : {};

    return {
      platformNameAr:
        data.platform_name_ar || DEFAULT_SITE_CONFIG.platformNameAr,
      platformNameEn:
        data.platform_name_en || DEFAULT_SITE_CONFIG.platformNameEn,
      taglineAr: data.tagline_ar || DEFAULT_SITE_CONFIG.taglineAr,
      logoLightUrl: null,
      logoDarkUrl: null,
      faviconUrl: null,
      colorPreset: isColorPreset(data.color_preset)
        ? data.color_preset
        : DEFAULT_SITE_CONFIG.colorPreset,
      socialLinks: isSocialLinks(data.social_links) ? data.social_links : {},
      contactEmail: data.contact_email || null,
      contactPhone: data.contact_phone || null,
      defaultLocale: data.default_locale === "en" ? "en" : "ar",
      numeralStyle:
        data.numeral_style === "western" ? "western" : "arabic_indic",
      googleOAuthEnabled: toggles.google_oauth === true,
      maintenanceMode: data.maintenance_mode === true,
    };
  } catch {
    return DEFAULT_SITE_CONFIG;
  }
}

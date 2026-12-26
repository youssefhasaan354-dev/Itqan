import { unstable_cache } from "next/cache";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import {
  DEFAULT_SITE_CONFIG,
  type ColorPreset,
  type SiteConfig,
  type SocialLinks,
} from "@/config/site";
import { mergeVisibilityRegistry } from "@/config/visibility";
import { DEFAULT_WHATSAPP_MESSAGE_TEMPLATE } from "@/lib/whatsapp";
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
    visibilityRegistry: mergeVisibilityRegistry(data.visibility_registry),
    whatsappNumber: (data.whatsapp_number ?? "").trim(),
    whatsappMessageTemplate:
      (data.whatsapp_message_template ?? "").trim() ||
      DEFAULT_WHATSAPP_MESSAGE_TEMPLATE,
    defaultVideoOpenMode:
      data.default_video_open_mode === "external" ? "external" : "embed",
    videoCompletionThresholdPct:
      typeof data.video_completion_threshold_pct === "number" &&
      data.video_completion_threshold_pct >= 50 &&
      data.video_completion_threshold_pct <= 100
        ? data.video_completion_threshold_pct
        : 80,
    motionLevel:
      data.motion_level === "off" || data.motion_level === "reduced"
        ? data.motion_level
        : "full",
    pwaEnabled: data.pwa_enabled !== false,
    pwaOfflinePacksEnabled: data.pwa_offline_packs_enabled !== false,
    pwaAudioOfflineEnabled: data.pwa_audio_offline_enabled !== false,
    pwaInstallPromptEnabled: data.pwa_install_prompt_enabled !== false,
    pwaKillSwitch: data.pwa_kill_switch === true,
    pwaManifestName: (data.pwa_manifest_name ?? "").trim(),
    pwaManifestShortName: (data.pwa_manifest_short_name ?? "").trim(),
    recitationRecordingLegalApproved:
      data.recitation_recording_legal_approved === true,
    recitationRetentionDaysReviewed:
      typeof data.recitation_retention_days_reviewed === "number" &&
      data.recitation_retention_days_reviewed >= 1
        ? data.recitation_retention_days_reviewed
        : 90,
    recitationRetentionDaysUnreviewed:
      typeof data.recitation_retention_days_unreviewed === "number" &&
      data.recitation_retention_days_unreviewed >= 1
        ? data.recitation_retention_days_unreviewed
        : 180,
  };
}

const getCachedSiteConfig = unstable_cache(
  fetchSiteConfigUncached,
  ["public-site-settings"],
  { tags: ["site-settings"], revalidate: 300 }
);

export async function getSiteConfig(): Promise<SiteConfig> {
  if (!isDatabaseEnvReady()) {
    return DEFAULT_SITE_CONFIG;
  }
  try {
    return await getCachedSiteConfig();
  } catch (err) {
    console.error("[site-settings] Falling back to DEFAULT_SITE_CONFIG:", err);
    return DEFAULT_SITE_CONFIG;
  }
}

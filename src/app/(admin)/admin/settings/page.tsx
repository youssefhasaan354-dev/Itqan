import { getPublicEnv } from "@/config/env";
import { DEFAULT_SITE_CONFIG } from "@/config/site";
import { mergeVisibilityRegistry } from "@/config/visibility";
import { SettingsClient } from "@/features/admin/settings-client";
import { SettingsBrandExtras } from "@/features/admin/settings-brand-extras";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { getIntegrationsReadiness } from "@/lib/payments/status";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { DEFAULT_WHATSAPP_MESSAGE_TEMPLATE } from "@/lib/whatsapp";

function asStringRecord(val: unknown): Record<string, unknown> {
  if (typeof val === "object" && val !== null && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

export default async function AdminSettingsPage() {
  await requireAdminPageAccess("settings.write");
  const admin = createSupabaseAdminClient();
  const pubEnv = getPublicEnv();
  const readiness = getIntegrationsReadiness();

  const [{ data: row }, { data: publicView }] = await Promise.all([
    admin.from("site_settings").select("*").eq("id", 1).single(),
    admin.from("public_site_settings_view").select("*").single(),
  ]);

  const socials = asStringRecord(row?.social_links);
  const toggles = asStringRecord(row?.feature_toggles);

  const buildUrl = (p: string | null | undefined) =>
    p && pubEnv.NEXT_PUBLIC_SUPABASE_URL
      ? `${pubEnv.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "")}/storage/v1/object/public/public-assets/${p}`
      : null;

  const rawNav = Array.isArray(row?.nav_config) ? row.nav_config : [];
  const initialNavConfig = rawNav
    .map((item, idx) => {
      if (typeof item !== "object" || item === null) return null;
      const o = item as Record<string, unknown>;
      return {
        id: typeof o.id === "string" ? o.id : `nav-${idx}`,
        href: typeof o.href === "string" ? o.href : "/",
        labelAr: typeof o.labelAr === "string" ? o.labelAr : "",
        labelEn: typeof o.labelEn === "string" ? o.labelEn : "",
        sortOrder: typeof o.sortOrder === "number" ? o.sortOrder : idx,
        hidden: o.hidden === true,
      };
    })
    .filter(
      (x): x is NonNullable<typeof x> => x !== null && Boolean(x.labelAr)
    );
  const rawFooter = asStringRecord(row?.footer_config);
  const rawFooterLinks = Array.isArray(rawFooter.extraLinks)
    ? rawFooter.extraLinks
    : [];
  const initialFooterExtraLinks = rawFooterLinks
    .map((item, idx) => {
      if (typeof item !== "object" || item === null) return null;
      const o = item as Record<string, unknown>;
      return {
        id: typeof o.id === "string" ? o.id : `ft-${idx}`,
        href: typeof o.href === "string" ? o.href : "/",
        labelAr: typeof o.labelAr === "string" ? o.labelAr : "",
        labelEn: typeof o.labelEn === "string" ? o.labelEn : "",
        sortOrder: typeof o.sortOrder === "number" ? o.sortOrder : idx,
        hidden: o.hidden === true,
      };
    })
    .filter(
      (x): x is NonNullable<typeof x> => x !== null && Boolean(x.labelAr)
    );
  const rawImages = asStringRecord(row?.site_images);
  const rawColors = asStringRecord(row?.custom_colors);

  return (
    <>
      <SettingsClient
        initialValues={{
          platformNameAr:
            row?.platform_name_ar ?? DEFAULT_SITE_CONFIG.platformNameAr,
          platformNameEn:
            row?.platform_name_en ?? DEFAULT_SITE_CONFIG.platformNameEn,
          taglineAr: row?.tagline_ar ?? DEFAULT_SITE_CONFIG.taglineAr,
          colorPreset:
            row?.color_preset === "emerald_gold" ||
            row?.color_preset === "deep_emerald" ||
            row?.color_preset === "warm_ivory"
              ? row.color_preset
              : "navy_gold",
          defaultLocale: row?.default_locale === "en" ? "en" : "ar",
          numeralStyle:
            row?.numeral_style === "western" ? "western" : "arabic_indic",
          contactEmail: row?.contact_email ?? "",
          contactPhone: row?.contact_phone ?? "",
          socialLinks: {
            youtube: typeof socials.youtube === "string" ? socials.youtube : "",
            telegram:
              typeof socials.telegram === "string" ? socials.telegram : "",
            whatsapp:
              typeof socials.whatsapp === "string" ? socials.whatsapp : "",
            x: typeof socials.x === "string" ? socials.x : "",
            instagram:
              typeof socials.instagram === "string" ? socials.instagram : "",
            facebook:
              typeof socials.facebook === "string" ? socials.facebook : "",
          },
          paymentProvider: row?.payment_provider ?? "paymob",
          googleOAuthEnabled: toggles.google_oauth === true,
          stripeEnabled: toggles.stripe_enabled === true,
          publicMushaf: toggles.public_mushaf !== false,
          maintenanceMode: row?.maintenance_mode === true,
          logoLightMediaId: row?.logo_light_media_id ?? null,
          logoDarkMediaId: row?.logo_dark_media_id ?? null,
          faviconMediaId: row?.favicon_media_id ?? null,
          visibilityRegistry: mergeVisibilityRegistry(row?.visibility_registry),
          whatsappNumber: row?.whatsapp_number ?? "",
          whatsappMessageTemplate:
            row?.whatsapp_message_template?.trim() ||
            DEFAULT_WHATSAPP_MESSAGE_TEMPLATE,
          defaultVideoOpenMode:
            row?.default_video_open_mode === "external" ? "external" : "embed",
          videoCompletionThresholdPct:
            row?.video_completion_threshold_pct ?? 80,
          motionLevel:
            row?.motion_level === "off" || row?.motion_level === "reduced"
              ? row.motion_level
              : "full",
          pwaEnabled: row?.pwa_enabled !== false,
          pwaOfflinePacksEnabled: row?.pwa_offline_packs_enabled !== false,
          pwaAudioOfflineEnabled: row?.pwa_audio_offline_enabled !== false,
          pwaInstallPromptEnabled: row?.pwa_install_prompt_enabled !== false,
          pwaKillSwitch: row?.pwa_kill_switch === true,
          pwaManifestName: row?.pwa_manifest_name ?? "",
          pwaManifestShortName: row?.pwa_manifest_short_name ?? "",
          recitationRecordingLegalApproved:
            row?.recitation_recording_legal_approved === true,
          recitationRetentionDaysReviewed:
            row?.recitation_retention_days_reviewed ?? 90,
          recitationRetentionDaysUnreviewed:
            row?.recitation_retention_days_unreviewed ?? 180,
        }}
        initialAssetUrls={{
          logoLight: buildUrl(publicView?.logo_light_path),
          logoDark: buildUrl(publicView?.logo_dark_path),
          favicon: buildUrl(publicView?.favicon_path),
        }}
        readiness={readiness}
      />
      <SettingsBrandExtras
        initialTaglineEn={row?.tagline_en ?? DEFAULT_SITE_CONFIG.taglineEn}
        initialNavConfig={initialNavConfig}
        initialFooterShowAttribution={rawFooter.showAttribution !== false}
        initialFooterExtraLinks={initialFooterExtraLinks}
        initialSiteImages={{
          heroImage:
            typeof rawImages.heroImage === "string" ? rawImages.heroImage : "",
          aboutImage:
            typeof rawImages.aboutImage === "string"
              ? rawImages.aboutImage
              : "",
          nonArabImage:
            typeof rawImages.nonArabImage === "string"
              ? rawImages.nonArabImage
              : "",
          domeImage:
            typeof rawImages.domeImage === "string" ? rawImages.domeImage : "",
          ogImage:
            typeof rawImages.ogImage === "string" ? rawImages.ogImage : "",
        }}
        initialCustomColors={{
          primaryNavy:
            typeof rawColors.primaryNavy === "string"
              ? rawColors.primaryNavy
              : "",
          accentGold:
            typeof rawColors.accentGold === "string"
              ? rawColors.accentGold
              : "",
          accentGoldText:
            typeof rawColors.accentGoldText === "string"
              ? rawColors.accentGoldText
              : "",
        }}
      />
    </>
  );
}

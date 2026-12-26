"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { updateSiteSettingsSchema } from "@/features/admin/schemas";
import { mergeVisibilityRegistry } from "@/config/visibility";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_WHATSAPP_MESSAGE_TEMPLATE,
  normalizeWhatsAppNumber,
} from "@/lib/whatsapp";
import type { ActionResult } from "./rbac-actions";

export async function updateSiteSettingsAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("settings.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = updateSiteSettingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الإعدادات غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: beforeRow } = await admin
    .from("site_settings")
    .select(
      "platform_name_ar, platform_name_en, tagline_ar, color_preset, default_locale, numeral_style, contact_email, contact_phone, social_links, payment_provider, feature_toggles, maintenance_mode, logo_light_media_id, logo_dark_media_id, favicon_media_id, visibility_registry, whatsapp_number, whatsapp_message_template, default_video_open_mode, video_completion_threshold_pct, motion_level, pwa_enabled, pwa_offline_packs_enabled, pwa_audio_offline_enabled, pwa_install_prompt_enabled, pwa_kill_switch, pwa_manifest_name, pwa_manifest_short_name, recitation_recording_legal_approved, recitation_retention_days_reviewed, recitation_retention_days_unreviewed"
    )
    .eq("id", 1)
    .single();

  const cleanSocials = {
    youtube: input.socialLinks.youtube || null,
    telegram: input.socialLinks.telegram || null,
    whatsapp: input.socialLinks.whatsapp || null,
    x: input.socialLinks.x || null,
    instagram: input.socialLinks.instagram || null,
    facebook: input.socialLinks.facebook || null,
  };

  const nextPayload = {
    platform_name_ar: input.platformNameAr,
    platform_name_en: input.platformNameEn,
    tagline_ar: input.taglineAr,
    color_preset: input.colorPreset,
    default_locale: input.defaultLocale,
    numeral_style: input.numeralStyle,
    contact_email: input.contactEmail || null,
    contact_phone: input.contactPhone || null,
    social_links: cleanSocials,
    payment_provider: input.paymentProvider,
    feature_toggles: {
      google_oauth: input.googleOAuthEnabled,
      stripe_enabled: input.stripeEnabled,
      public_mushaf: input.publicMushaf,
    },
    maintenance_mode: input.maintenanceMode,
    logo_light_media_id: input.logoLightMediaId,
    logo_dark_media_id: input.logoDarkMediaId,
    favicon_media_id: input.faviconMediaId,
    visibility_registry: mergeVisibilityRegistry(input.visibilityRegistry),
    whatsapp_number: normalizeWhatsAppNumber(input.whatsappNumber),
    whatsapp_message_template:
      input.whatsappMessageTemplate.trim() || DEFAULT_WHATSAPP_MESSAGE_TEMPLATE,
    default_video_open_mode: input.defaultVideoOpenMode,
    video_completion_threshold_pct: input.videoCompletionThresholdPct,
    motion_level: input.motionLevel,
    pwa_enabled: input.pwaEnabled,
    pwa_offline_packs_enabled: input.pwaOfflinePacksEnabled,
    pwa_audio_offline_enabled: input.pwaAudioOfflineEnabled,
    pwa_install_prompt_enabled: input.pwaInstallPromptEnabled,
    pwa_kill_switch: input.pwaKillSwitch,
    pwa_manifest_name: input.pwaManifestName,
    pwa_manifest_short_name: input.pwaManifestShortName,
    recitation_recording_legal_approved: input.recitationRecordingLegalApproved,
    recitation_retention_days_reviewed: input.recitationRetentionDaysReviewed,
    recitation_retention_days_unreviewed:
      input.recitationRetentionDaysUnreviewed,
    updated_by: auth.ctx.effectiveUser.userId,
    updated_at: new Date().toISOString(),
  };

  const { error } = await admin
    .from("site_settings")
    .update(nextPayload)
    .eq("id", 1);

  if (error) {
    return { ok: false, error: "تعذر حفظ إعدادات المنصة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update",
    entityType: "site_settings",
    entityId: "1",
    beforeData: beforeRow ?? null,
    afterData: nextPayload,
  });

  revalidateTag("site-settings");
  revalidatePath("/", "layout");
  revalidatePath("/courses");
  revalidatePath("/mushaf");
  revalidatePath("/dashboard");
  revalidatePath("/sitemap.xml");
  revalidatePath("/api/og");
  revalidatePath("/manifest.webmanifest");
  revalidatePath("/hifz");
  revalidatePath("/teacher");
  revalidatePath("/admin/settings");

  return {
    ok: true,
    data: undefined,
    message: "تم حفظ الإعدادات وتحديث الموقع العام بنجاح.",
  };
}

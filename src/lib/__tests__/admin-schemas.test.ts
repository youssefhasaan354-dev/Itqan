import { describe, expect, it } from "vitest";
import { LAUNCH_MODE_VISIBILITY_DEFAULTS } from "@/config/visibility";
import {
  createRoleSchema,
  updateSiteSettingsSchema,
} from "@/features/admin/schemas";
import { validateBrandImageBytes } from "@/lib/security/file-validation";

describe("Admin Zod schemas", () => {
  it("validates site settings and allows empty optional contact/social strings", () => {
    const parsed = updateSiteSettingsSchema.safeParse({
      platformNameAr: "أثر القرآن",
      platformNameEn: "Athar Al-Quran",
      taglineAr: "أكاديمية تعليم القرآن الكريم",
      colorPreset: "navy_gold",
      defaultLocale: "ar",
      numeralStyle: "arabic_indic",
      contactEmail: "",
      contactPhone: "",
      socialLinks: {
        youtube: "",
        telegram: "https://t.me/atharalquran",
        whatsapp: "",
        x: "",
        instagram: "",
        facebook: "",
      },
      paymentProvider: "paymob",
      googleOAuthEnabled: false,
      stripeEnabled: false,
      publicMushaf: true,
      maintenanceMode: false,
      logoLightMediaId: null,
      logoDarkMediaId: null,
      faviconMediaId: null,
      visibilityRegistry: { ...LAUNCH_MODE_VISIBILITY_DEFAULTS },
      whatsappNumber: "",
      whatsappMessageTemplate:
        "السلام عليكم، أرغب في الاشتراك في دورة: {course_title}",
      defaultVideoOpenMode: "embed",
      videoCompletionThresholdPct: 80,
      motionLevel: "full",
      pwaEnabled: true,
      pwaOfflinePacksEnabled: true,
      pwaAudioOfflineEnabled: true,
      pwaInstallPromptEnabled: true,
      pwaKillSwitch: false,
      pwaManifestName: "",
      pwaManifestShortName: "",
      recitationRecordingLegalApproved: false,
      recitationRetentionDaysReviewed: 90,
      recitationRetentionDaysUnreviewed: 180,
    });

    expect(parsed.success).toBe(true);

    const invalidWa = updateSiteSettingsSchema.safeParse({
      platformNameAr: "أثر القرآن",
      platformNameEn: "Athar Al-Quran",
      taglineAr: "أكاديمية تعليم القرآن الكريم",
      colorPreset: "navy_gold",
      defaultLocale: "ar",
      numeralStyle: "arabic_indic",
      contactEmail: "",
      contactPhone: "",
      socialLinks: {
        youtube: "",
        telegram: "",
        whatsapp: "",
        x: "",
        instagram: "",
        facebook: "",
      },
      paymentProvider: "paymob",
      googleOAuthEnabled: false,
      stripeEnabled: false,
      publicMushaf: true,
      maintenanceMode: false,
      logoLightMediaId: null,
      logoDarkMediaId: null,
      faviconMediaId: null,
      visibilityRegistry: { ...LAUNCH_MODE_VISIBILITY_DEFAULTS },
      whatsappNumber: "invalid-phone",
      whatsappMessageTemplate: "test",
      defaultVideoOpenMode: "embed",
      videoCompletionThresholdPct: 80,
      motionLevel: "full",
      pwaEnabled: true,
      pwaOfflinePacksEnabled: true,
      pwaAudioOfflineEnabled: true,
      pwaInstallPromptEnabled: true,
      pwaKillSwitch: false,
      pwaManifestName: "",
      pwaManifestShortName: "",
      recitationRecordingLegalApproved: false,
      recitationRetentionDaysReviewed: 90,
      recitationRetentionDaysUnreviewed: 180,
    });
    expect(invalidWa.success).toBe(false);
  });

  it("rejects unsafe custom role slugs", () => {
    const res = createRoleSchema.safeParse({
      slug: "Bad Slug!",
      nameAr: "مراجع",
      nameEn: "Reviewer",
      description: "",
      permissionIds: [],
    });
    expect(res.success).toBe(false);
  });
});

describe("Brand image magic-byte validation", () => {
  it("accepts genuine PNG magic bytes and rejects spoofed text/SVG payloads", () => {
    const validPng = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(validateBrandImageBytes(validPng, "image/png")).toEqual({
      valid: true,
      extension: "png",
    });

    const spoofedSvg = new TextEncoder().encode("<svg onload=alert(1)>");
    expect(validateBrandImageBytes(spoofedSvg, "image/png").valid).toBe(false);
    expect(validateBrandImageBytes(spoofedSvg, "image/svg+xml").valid).toBe(
      false
    );
  });
});

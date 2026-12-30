import {
  LAUNCH_MODE_VISIBILITY_DEFAULTS,
  type VisibilityKey,
  type VisibilityRegistry,
} from "./visibility";

export type NumeralStyle = "western" | "arabic_indic";
export type VideoOpenMode = "embed" | "external";
export type MotionLevel = "full" | "reduced" | "off";
export type ColorPreset =
  "navy_gold" | "emerald_gold" | "deep_emerald" | "warm_ivory";

export interface SocialLinks {
  youtube?: string | null;
  telegram?: string | null;
  whatsapp?: string | null;
  x?: string | null;
  instagram?: string | null;
  facebook?: string | null;
}

export interface NavConfigItem {
  id: string;
  href: string;
  labelAr: string;
  labelEn?: string;
  sortOrder: number;
  hidden?: boolean;
}

export interface FooterConfig {
  showAttribution?: boolean;
  customNoteAr?: string;
  customNoteEn?: string;
  extraLinks?: NavConfigItem[];
}

export interface SiteImagesConfig {
  heroImage?: string | null;
  aboutImage?: string | null;
  nonArabImage?: string | null;
  domeImage?: string | null;
  ogImage?: string | null;
}

export interface CustomColorsConfig {
  primaryNavy?: string | null;
  accentGold?: string | null;
  accentGoldText?: string | null;
}

export const DEFAULT_SITE_IMAGES: {
  heroImage: string;
  aboutImage: string;
  nonArabImage: string;
  domeImage: string;
  ogImage: string;
} = {
  heroImage: "/images/hero-mosque.webp",
  aboutImage: "/images/study-desk.webp",
  nonArabImage: "/images/study-desk.webp",
  domeImage: "/images/islamic-dome.webp",
  ogImage: "/brand/og-default.png",
};

export interface SiteConfig {
  platformNameAr: string;
  platformNameEn: string;
  taglineAr: string;
  taglineEn: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  colorPreset: ColorPreset;
  socialLinks: SocialLinks;
  contactEmail: string | null;
  contactPhone: string | null;
  defaultLocale: "ar" | "en";
  supportedLocales: string[];
  navConfig: NavConfigItem[];
  footerConfig: FooterConfig;
  siteImages: SiteImagesConfig;
  customColors: CustomColorsConfig;
  numeralStyle: NumeralStyle;
  googleOAuthEnabled: boolean;
  publicMushafEnabled: boolean;
  maintenanceMode: boolean;
  visibilityRegistry: VisibilityRegistry;
  whatsappNumber: string;
  whatsappMessageTemplate: string;
  defaultVideoOpenMode: VideoOpenMode;
  videoCompletionThresholdPct: number;
  motionLevel: MotionLevel;
  pwaEnabled: boolean;
  pwaOfflinePacksEnabled: boolean;
  pwaAudioOfflineEnabled: boolean;
  pwaInstallPromptEnabled: boolean;
  pwaKillSwitch: boolean;
  pwaManifestName: string;
  pwaManifestShortName: string;
  recitationRecordingLegalApproved: boolean;
  recitationRetentionDaysReviewed: number;
  recitationRetentionDaysUnreviewed: number;
}

/**
 * Fallback site configuration (single source of truth when `site_settings`
 * in Postgres has not been queried or configured yet).
 */
export const DEFAULT_SITE_CONFIG: SiteConfig = {
  platformNameAr: "أثر القرآن",
  platformNameEn: "Athar Al-Quran",
  taglineAr: "أكاديمية تعليم القرآن الكريم",
  taglineEn: "Quran Learning Academy",
  logoLightUrl: "/brand/logo-emblem.png",
  logoDarkUrl: "/brand/logo-emblem-light.png",
  faviconUrl: "/brand/favicon.png",
  colorPreset: "navy_gold",
  socialLinks: {},
  contactEmail: null,
  contactPhone: null,
  defaultLocale: "ar",
  supportedLocales: ["ar", "en"],
  navConfig: [],
  footerConfig: {},
  siteImages: { ...DEFAULT_SITE_IMAGES },
  customColors: {},
  numeralStyle: "arabic_indic",
  googleOAuthEnabled: false,
  publicMushafEnabled: true,
  maintenanceMode: false,
  visibilityRegistry: { ...LAUNCH_MODE_VISIBILITY_DEFAULTS },
  whatsappNumber: "",
  whatsappMessageTemplate:
    "السلام عليكم، أرغب في الاشتراك في دورة: {course_title}\nالرابط: {course_url}",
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
};

export function isVisibilityEnabled(
  config: Pick<SiteConfig, "visibilityRegistry">,
  key: VisibilityKey
): boolean {
  if (key === "page_live_sessions") {
    return (
      config.visibilityRegistry.live_sessions_enabled === true &&
      config.visibilityRegistry.page_live_sessions === true
    );
  }
  if (key === "page_student_sessions") {
    return (
      config.visibilityRegistry.live_sessions_enabled === true &&
      config.visibilityRegistry.page_student_sessions === true
    );
  }
  if (key === "page_orders_checkout") {
    return (
      config.visibilityRegistry.online_payments_enabled === true &&
      config.visibilityRegistry.page_orders_checkout === true
    );
  }
  return config.visibilityRegistry[key] === true;
}

export function isLiveSessionsEnabled(
  config: Pick<SiteConfig, "visibilityRegistry">
): boolean {
  return config.visibilityRegistry.live_sessions_enabled === true;
}

export function isOnlinePaymentsEnabled(
  config: Pick<SiteConfig, "visibilityRegistry">
): boolean {
  return config.visibilityRegistry.online_payments_enabled === true;
}

/**
 * Filters out empty, whitespace-only, or placeholder ("#") social links
 * so visitors never see dead links in the UI.
 */
export function getVisibleSocialLinks(
  links: SocialLinks | null | undefined
): Array<{ key: keyof SocialLinks; url: string }> {
  if (!links) return [];
  const entries = Object.entries(links) as Array<
    [keyof SocialLinks, string | null | undefined]
  >;
  return entries
    .map(([key, value]) => ({
      key,
      url: typeof value === "string" ? value.trim() : "",
    }))
    .filter(
      (item): item is { key: keyof SocialLinks; url: string } =>
        item.url.length > 0 &&
        item.url !== "#" &&
        (item.url.startsWith("https://") || item.url.startsWith("http://"))
    );
}

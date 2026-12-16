export type NumeralStyle = "western" | "arabic_indic";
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

export interface SiteConfig {
  platformNameAr: string;
  platformNameEn: string;
  taglineAr: string;
  logoLightUrl: string | null;
  logoDarkUrl: string | null;
  faviconUrl: string | null;
  colorPreset: ColorPreset;
  socialLinks: SocialLinks;
  contactEmail: string | null;
  contactPhone: string | null;
  defaultLocale: "ar" | "en";
  numeralStyle: NumeralStyle;
  googleOAuthEnabled: boolean;
  publicMushafEnabled: boolean;
  maintenanceMode: boolean;
}

/**
 * Fallback site configuration (single source of truth when `site_settings`
 * in Postgres has not been queried or configured yet).
 */
export const DEFAULT_SITE_CONFIG: SiteConfig = {
  platformNameAr: "أثر القرآن",
  platformNameEn: "Athar Al-Quran",
  taglineAr: "أكاديمية تعليم القرآن الكريم",
  logoLightUrl: "/brand/logo-navbar.png",
  logoDarkUrl: null,
  faviconUrl: "/brand/favicon.png",
  colorPreset: "navy_gold",
  socialLinks: {},
  contactEmail: null,
  contactPhone: null,
  defaultLocale: "ar",
  numeralStyle: "arabic_indic",
  googleOAuthEnabled: false,
  publicMushafEnabled: true,
  maintenanceMode: false,
};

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

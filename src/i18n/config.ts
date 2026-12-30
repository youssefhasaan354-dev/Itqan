export const SUPPORTED_LOCALES = ["ar", "en"] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: AppLocale = "ar";
export const LOCALE_COOKIE_NAME = "athar-locale";

export interface LocaleMeta {
  code: AppLocale;
  dir: "rtl" | "ltr";
  htmlLang: string;
  nativeLabel: string;
  shortLabel: string;
  dateLocale: string;
}

/**
 * Extensible locale registry — adding a new language requires only adding an
 * entry here and creating `messages/<code>.json` with matching keys.
 */
export const LOCALE_META: Record<AppLocale, LocaleMeta> = {
  ar: {
    code: "ar",
    dir: "rtl",
    htmlLang: "ar",
    nativeLabel: "العربية",
    shortLabel: "ع",
    dateLocale: "ar-EG",
  },
  en: {
    code: "en",
    dir: "ltr",
    htmlLang: "en",
    nativeLabel: "English",
    shortLabel: "EN",
    dateLocale: "en-US",
  },
};

export function isSupportedLocale(value: unknown): value is AppLocale {
  return (
    typeof value === "string" &&
    (SUPPORTED_LOCALES as readonly string[]).includes(value)
  );
}

export function resolveLocale(
  value: unknown,
  fallback: AppLocale = DEFAULT_LOCALE
): AppLocale {
  return isSupportedLocale(value) ? value : fallback;
}

/**
 * Bilingual content helper: prefers the active locale field, always falls back
 * gracefully to Arabic when an admin leaves the secondary language field empty.
 */
export function pickLocalized(
  locale: AppLocale | string,
  ar: string | null | undefined,
  en?: string | null | undefined
): string {
  const arVal = typeof ar === "string" ? ar.trim() : "";
  const enVal = typeof en === "string" ? en.trim() : "";
  if (locale === "en") {
    return enVal || arVal;
  }
  return arVal || enVal;
}

/**
 * Picks a localized string from an arbitrary CMS JSON object (`<baseKey>_ar`, `<baseKey>_en`).
 */
export function pickLocalizedField(
  obj: Record<string, unknown> | null | undefined,
  baseKey: string,
  locale: AppLocale | string
): string {
  if (!obj) return "";
  const ar = obj[`${baseKey}_ar`];
  const en = obj[`${baseKey}_en`];
  return pickLocalized(
    locale,
    typeof ar === "string" ? ar : "",
    typeof en === "string" ? en : ""
  );
}

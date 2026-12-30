import Image from "next/image";
import { pickLocalized } from "@/i18n/config";
import type { SiteConfig } from "@/config/site";

interface BrandLogoProps {
  siteConfig: SiteConfig;
  size?: "sm" | "md" | "lg";
  locale?: string;
  showWordmark?: boolean;
  /** Optional override for dark surfaces regardless of theme toggle */
  forceLightOnDark?: boolean;
}

/**
 * Displays the Athar Al-Quran emblem next to the platform name.
 * - Uses admin-uploaded logos (`logoLightUrl` / `logoDarkUrl`) when configured.
 * - Defaults to the transparent navy+gold emblem (`logo-emblem.png`) in light mode
 *   and the luminous ivory+gold variant (`logo-emblem-light.png`) in dark mode.
 * - Shape is strictly preserved (object-contain); site name updates dynamically from admin.
 */
export function BrandLogo({
  siteConfig,
  size = "md",
  locale = "ar",
  showWordmark = true,
  forceLightOnDark = false,
}: BrandLogoProps) {
  const displayName = pickLocalized(
    locale,
    siteConfig.platformNameAr,
    siteConfig.platformNameEn
  );
  const altText =
    locale === "en"
      ? `${displayName} logo`
      : `شعار ${siteConfig.platformNameAr}`;

  const customLight =
    siteConfig.logoLightUrl &&
    siteConfig.logoLightUrl !== "/brand/logo-navbar.png" &&
    siteConfig.logoLightUrl !== "/brand/logo-emblem.png"
      ? siteConfig.logoLightUrl
      : null;
  const customDark =
    siteConfig.logoDarkUrl &&
    siteConfig.logoDarkUrl !== "/brand/logo-emblem-light.png"
      ? siteConfig.logoDarkUrl
      : null;

  const lightSrc = customLight ?? "/brand/logo-emblem.png";
  const darkSrc =
    customDark ?? (customLight ? customLight : "/brand/logo-emblem-light.png");

  const imgClass =
    size === "lg" ? "h-12 w-12" : size === "sm" ? "h-8 w-8" : "h-10 w-10";
  const textClass =
    size === "lg"
      ? "text-2xl"
      : size === "sm"
        ? "text-base"
        : "text-lg sm:text-xl";

  const isOptimizableSrc = (src: string) =>
    src.startsWith("/brand/") || src.includes(".supabase.co/");

  const needsDarkPlate = Boolean(customLight && !customDark);

  return (
    <span className="inline-flex shrink-0 items-center gap-2.5">
      {forceLightOnDark ? (
        <Image
          src={darkSrc}
          alt={altText}
          width={64}
          height={64}
          priority={size !== "sm"}
          unoptimized={!isOptimizableSrc(darkSrc)}
          className={`${imgClass} shrink-0 object-contain`}
        />
      ) : (
        <span
          className={`inline-flex shrink-0 items-center justify-center ${
            needsDarkPlate
              ? "dark:rounded-xl dark:bg-[var(--brand-plate-dark)] dark:p-1 dark:ring-1 dark:ring-[var(--border-gold)]"
              : ""
          }`}
        >
          <Image
            src={lightSrc}
            alt={altText}
            width={64}
            height={64}
            priority={size !== "sm"}
            unoptimized={!isOptimizableSrc(lightSrc)}
            className={`${imgClass} object-contain dark:hidden`}
          />
          <Image
            src={darkSrc}
            alt={altText}
            width={64}
            height={64}
            priority={size !== "sm"}
            unoptimized={!isOptimizableSrc(darkSrc)}
            className={`hidden ${imgClass} object-contain dark:block`}
          />
        </span>
      )}

      {showWordmark && (
        <span className="flex flex-col leading-tight">
          <span
            className={`font-display font-bold tracking-tight whitespace-nowrap ${textClass} ${
              forceLightOnDark ? "text-white" : "text-[var(--text-primary)]"
            }`}
          >
            {displayName}
          </span>
        </span>
      )}
    </span>
  );
}

import type { SiteConfig } from "@/config/site";

interface BrandLogoProps {
  siteConfig: SiteConfig;
  size?: "sm" | "md";
}

/**
 * Renders uploaded light/dark brand logos when configured in `site_settings`.
 * - Light mode: renders the white-background logo cleanly as-is.
 * - Dark mode: places white-background single logo on a rounded ivory plate for legibility.
 * - Text fallback: when no logo is set, renders the platform's Arabic text name cleanly.
 */
export function BrandLogo({ siteConfig, size = "md" }: BrandLogoProps) {
  const lightUrl = siteConfig.logoLightUrl;
  const darkUrl = siteConfig.logoDarkUrl;
  const singleLogoUrl = lightUrl ?? darkUrl;
  const altText = `شعار ${siteConfig.platformNameAr}`;
  const imgHeight = size === "sm" ? "h-14" : "h-12";

  if (lightUrl && darkUrl) {
    return (
      <span className="inline-flex items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={lightUrl}
          alt={altText}
          className={`${imgHeight} w-auto object-contain dark:hidden`}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={darkUrl}
          alt={altText}
          className={`hidden ${imgHeight} w-auto rounded-xl object-contain dark:block`}
        />
      </span>
    );
  }

  if (singleLogoUrl) {
    return (
      <span className="inline-flex items-center transition-colors dark:rounded-xl dark:bg-[var(--ivory)] dark:px-2 dark:py-1 dark:ring-1 dark:ring-[var(--border-gold)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={singleLogoUrl}
          alt={altText}
          className={`${size === "sm" ? "h-14" : "h-11"} w-auto object-contain`}
        />
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-2.5 text-[var(--text-primary)]">
      <span
        className={`inline-flex ${
          size === "sm" ? "h-8 w-8 text-xs" : "h-9 w-9 text-sm"
        } items-center justify-center rounded-lg border border-[var(--border-gold)] bg-[var(--navy)] font-bold text-[var(--gold-light)]`}
        aria-hidden="true"
      >
        ۞
      </span>
      <span
        className={`font-display ${
          size === "sm" ? "text-lg" : "text-xl"
        } font-bold tracking-tight`}
      >
        {siteConfig.platformNameAr}
      </span>
    </span>
  );
}

import type { SiteConfig } from "@/config/site";

interface BrandLogoProps {
  siteConfig: SiteConfig;
  size?: "sm" | "md";
}

/**
 * Renders uploaded light/dark brand logos when available; otherwise displays
 * the ornamental emblem + platform name with zero broken image placeholders.
 */
export function BrandLogo({ siteConfig, size = "md" }: BrandLogoProps) {
  const lightUrl = siteConfig.logoLightUrl;
  const darkUrl = siteConfig.logoDarkUrl;
  const singleLogoUrl = lightUrl ?? darkUrl;
  const imgHeight = size === "sm" ? "h-8" : "h-9";

  return (
    <span className="inline-flex items-center gap-3 text-[var(--text-primary)]">
      {lightUrl && darkUrl ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightUrl}
            alt={siteConfig.platformNameAr}
            className={`${imgHeight} w-auto object-contain dark:hidden`}
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={darkUrl}
            alt={siteConfig.platformNameAr}
            className={`hidden ${imgHeight} w-auto object-contain dark:block`}
          />
        </>
      ) : singleLogoUrl ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={singleLogoUrl}
          alt={siteConfig.platformNameAr}
          className={`${imgHeight} w-auto object-contain`}
        />
      ) : (
        <span
          className={`inline-flex ${
            size === "sm" ? "h-8 w-8 text-xs" : "h-9 w-9 text-sm"
          } items-center justify-center rounded-lg border border-[var(--border-gold)] bg-[var(--emerald)] font-bold text-[var(--gold-light)]`}
          aria-hidden="true"
        >
          ۞
        </span>
      )}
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

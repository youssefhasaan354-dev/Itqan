import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/shared/brand-logo";
import { getVisibleSocialLinks, type SiteConfig } from "@/config/site";
import { formatDigits } from "@/lib/numerals";

interface FooterProps {
  siteConfig: SiteConfig;
}

const SOCIAL_LABELS: Record<string, string> = {
  youtube: "يوتيوب",
  telegram: "تيليجرام",
  whatsapp: "واتساب",
  x: "إكس",
  instagram: "إنستغرام",
  facebook: "فيسبوك",
};

export async function Footer({ siteConfig }: FooterProps) {
  const t = await getTranslations("footer");
  const navT = await getTranslations("nav");
  const socialLinks = getVisibleSocialLinks(siteConfig.socialLinks);
  const currentYear = formatDigits(
    new Date().getFullYear(),
    siteConfig.numeralStyle
  );

  const hasContactInfo =
    Boolean(siteConfig.contactEmail?.trim()) ||
    Boolean(siteConfig.contactPhone?.trim());

  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 md:grid-cols-3">
          <div className="space-y-3">
            <BrandLogo siteConfig={siteConfig} size="sm" />
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              {siteConfig.taglineAr}
            </p>
            {socialLinks.length > 0 && (
              <ul className="flex flex-wrap gap-3 pt-2">
                {socialLinks.map((item) => (
                  <li key={item.key}>
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-medium text-[var(--accent-gold)] underline-offset-4 hover:underline"
                    >
                      {SOCIAL_LABELS[item.key] ?? item.key}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {t("linksTitle")}
            </h2>
            <ul className="space-y-2 text-sm text-[var(--text-muted)]">
              <li>
                <Link
                  href="/"
                  className="transition-colors hover:text-[var(--accent-gold)]"
                >
                  {navT("home")}
                </Link>
              </li>
              <li>
                <Link
                  href="/blog"
                  className="transition-colors hover:text-[var(--accent-gold)]"
                >
                  المدونة والمقالات
                </Link>
              </li>
              <li>
                <Link
                  href="/live-sessions"
                  className="transition-colors hover:text-[var(--accent-gold)]"
                >
                  {navT("liveSessions")}
                </Link>
              </li>
              <li>
                <Link
                  href="/quran-sources"
                  className="transition-colors hover:text-[var(--accent-gold)]"
                >
                  {t("quranSourcesLink")}
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  className="transition-colors hover:text-[var(--accent-gold)]"
                >
                  {t("privacy")}
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  className="transition-colors hover:text-[var(--accent-gold)]"
                >
                  {t("terms")}
                </Link>
              </li>
            </ul>
            {hasContactInfo && (
              <div className="space-y-1 pt-2 text-sm text-[var(--text-muted)]">
                <p className="font-medium text-[var(--text-primary)]">
                  {t("contactTitle")}
                </p>
                {siteConfig.contactEmail && (
                  <p>
                    <a
                      href={`mailto:${siteConfig.contactEmail}`}
                      className="hover:text-[var(--accent-gold)]"
                    >
                      {siteConfig.contactEmail}
                    </a>
                  </p>
                )}
                {siteConfig.contactPhone && (
                  <p dir="ltr" className="text-end">
                    <a
                      href={`tel:${siteConfig.contactPhone}`}
                      className="hover:text-[var(--accent-gold)]"
                    >
                      {siteConfig.contactPhone}
                    </a>
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              {t("quranSourcesTitle")}
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              {t("attributionSummary")}
            </p>
            <Link
              href="/quran-sources"
              className="inline-block text-xs font-semibold text-[var(--accent-gold)] underline-offset-4 hover:underline"
            >
              {t("quranSourcesLink")}
            </Link>
          </div>
        </div>

        <div className="gold-hairline my-8" aria-hidden="true" />

        <div className="flex flex-col items-center justify-between gap-3 text-xs text-[var(--text-muted)] sm:flex-row">
          <p>
            © {currentYear} {siteConfig.platformNameAr} — {t("rights")}
          </p>
          <p className="font-mono text-[11px] opacity-75">
            Quran.com API v4 · AlQuran Cloud · EveryAyah · KFGQPC
          </p>
        </div>
      </div>
    </footer>
  );
}

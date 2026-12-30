import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/shared/brand-logo";
import { LanguageSwitcher } from "./language-switcher";
import {
  getVisibleSocialLinks,
  isVisibilityEnabled,
  type SiteConfig,
} from "@/config/site";
import { pickLocalized } from "@/i18n/config";
import { formatDigits } from "@/lib/numerals";

interface FooterProps {
  siteConfig: SiteConfig;
  envReady?: boolean;
}

const SOCIAL_LABELS: Record<string, string> = {
  youtube: "يوتيوب",
  telegram: "تيليجرام",
  whatsapp: "واتساب",
  x: "إكس",
  instagram: "إنستغرام",
  facebook: "فيسبوك",
};

export async function Footer({ siteConfig, envReady = true }: FooterProps) {
  const locale = await getLocale();
  const t = await getTranslations("footer");
  const navT = await getTranslations("nav");
  const brandT = await getTranslations("brand");
  const displayName = pickLocalized(
    locale,
    siteConfig.platformNameAr,
    siteConfig.platformNameEn
  );
  const displayTagline = pickLocalized(
    locale,
    siteConfig.taglineAr,
    siteConfig.taglineEn
  );
  const extraFooterLinks = (siteConfig.footerConfig?.extraLinks ?? []).filter(
    (l) => !l.hidden
  );
  const showAttribution = siteConfig.footerConfig?.showAttribution !== false;
  const socialLinks = getVisibleSocialLinks(siteConfig.socialLinks);
  const showHome = envReady && isVisibilityEnabled(siteConfig, "page_home");
  const showCourses =
    envReady && isVisibilityEnabled(siteConfig, "page_courses");
  const showMushaf = envReady && isVisibilityEnabled(siteConfig, "page_mushaf");
  const showBlog = envReady && isVisibilityEnabled(siteConfig, "page_blog");
  const showAbout = envReady && isVisibilityEnabled(siteConfig, "page_about");
  const showFaq = envReady && isVisibilityEnabled(siteConfig, "page_faq");
  const showTeachers =
    envReady && isVisibilityEnabled(siteConfig, "page_teachers");
  const showPricing =
    envReady && isVisibilityEnabled(siteConfig, "page_pricing");
  const showContact =
    envReady && isVisibilityEnabled(siteConfig, "page_contact");
  const showLiveSessions =
    envReady && isVisibilityEnabled(siteConfig, "page_live_sessions");
  const showSources =
    envReady && isVisibilityEnabled(siteConfig, "page_quran_sources");
  const showLegal =
    envReady && isVisibilityEnabled(siteConfig, "page_privacy_terms");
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
            <BrandLogo siteConfig={siteConfig} size="md" locale={locale} />
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              {displayTagline}
            </p>
            <p className="text-xs font-medium text-[var(--accent-gold)]">
              {brandT("experienceStatement")} · {brandT("nonArabStatement")}
            </p>
            <div className="pt-1">
              <LanguageSwitcher />
            </div>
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
            {(showHome ||
              showCourses ||
              showMushaf ||
              showAbout ||
              showFaq ||
              showTeachers ||
              showPricing ||
              showContact ||
              showBlog ||
              showLiveSessions ||
              showSources ||
              showLegal) && (
              <nav aria-label="روابط التذييل">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  {t("linksTitle")}
                </h2>
                <ul className="mt-3 space-y-2 text-sm text-[var(--text-muted)]">
                  {showHome && (
                    <li>
                      <Link
                        href="/"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("home")}
                      </Link>
                    </li>
                  )}
                  {showCourses && (
                    <li>
                      <Link
                        href="/courses"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("courses")}
                      </Link>
                    </li>
                  )}
                  {showMushaf && (
                    <li>
                      <Link
                        href="/mushaf"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("mushaf")}
                      </Link>
                    </li>
                  )}
                  {showBlog && (
                    <li>
                      <Link
                        href="/blog"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        المدونة والمقالات
                      </Link>
                    </li>
                  )}
                  {showAbout && (
                    <li>
                      <Link
                        href="/about"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("about")}
                      </Link>
                    </li>
                  )}
                  {showTeachers && (
                    <li>
                      <Link
                        href="/teachers"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("teachers")}
                      </Link>
                    </li>
                  )}
                  {showPricing && (
                    <li>
                      <Link
                        href="/pricing"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("pricing")}
                      </Link>
                    </li>
                  )}
                  {showFaq && (
                    <li>
                      <Link
                        href="/faq"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        الأسئلة الشائعة
                      </Link>
                    </li>
                  )}
                  {showContact && (
                    <li>
                      <Link
                        href="/contact"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("contact")}
                      </Link>
                    </li>
                  )}
                  {showLiveSessions && (
                    <li>
                      <Link
                        href="/live-sessions"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {navT("liveSessions")}
                      </Link>
                    </li>
                  )}
                  {extraFooterLinks.map((link) => (
                    <li key={link.id}>
                      <Link
                        href={link.href}
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {pickLocalized(locale, link.labelAr, link.labelEn)}
                      </Link>
                    </li>
                  ))}
                  {showSources && (
                    <li>
                      <Link
                        href="/quran-sources"
                        className="transition-colors hover:text-[var(--accent-gold)]"
                      >
                        {t("quranSourcesLink")}
                      </Link>
                    </li>
                  )}
                  {showLegal && (
                    <>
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
                    </>
                  )}
                </ul>
              </nav>
            )}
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
            {showSources && (
              <Link
                href="/quran-sources"
                className="inline-block text-xs font-semibold text-[var(--accent-gold)] underline-offset-4 hover:underline"
              >
                {t("quranSourcesLink")}
              </Link>
            )}
          </div>
        </div>

        <div className="gold-hairline my-8" aria-hidden="true" />

        <div className="flex flex-col items-center justify-between gap-3 text-xs text-[var(--text-muted)] sm:flex-row">
          <p>
            © {currentYear} {displayName} — {t("rights")}
          </p>
          {showAttribution && (
            <p className="font-mono text-[11px] text-[var(--text-secondary)]">
              Quranpedia · Tanzil (CC BY 3.0) · KFGQPC · EveryAyah · Quranic
              Corpus (GPL) · Quranic Treebank (MIT)
            </p>
          )}
        </div>
      </div>
    </footer>
  );
}

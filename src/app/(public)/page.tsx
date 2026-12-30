import nextDynamic from "next/dynamic";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  Award,
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  Globe2,
  Sparkles,
} from "lucide-react";
import { pickLocalized, resolveLocale } from "@/i18n/config";
import {
  CountUpStat,
  SacredAccordion,
  SacredReveal,
  StaggeredGrid,
  StaggeredItem,
} from "@/components/motion/sacred-motion";
import { AyahMedallion } from "@/components/shared/ayah-medallion";
import { EmptyState } from "@/components/shared/empty-state";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { getHomeSectionsGridItems } from "@/config/sections-nav";
import { getPublicEnv } from "@/config/public-env";
import { DEFAULT_SITE_IMAGES, isVisibilityEnabled } from "@/config/site";
import { HomeHero } from "@/features/home/home-hero";
import { HomeSectionsGrid } from "@/features/home/home-sections-grid";
import { LiveMushafPreview } from "@/features/home/live-mushaf-preview";
import { getAuthSessionContext } from "@/lib/auth/session";
import { formatDigits } from "@/lib/numerals";
import { formatMinorUnitsEgp } from "@/lib/payments/state-machine";
import {
  getDailyHomeAyahReflection,
  getHomeMushafPreview,
} from "@/lib/quran/mushaf";
import { getPublishedCoursesCatalog } from "@/lib/supabase/courses";
import { getPublicHomeContent } from "@/lib/supabase/home-content";
import { getPublicPlatformMetrics } from "@/lib/supabase/public-stats";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { getPublishedTracks } from "@/lib/supabase/tracks";

const HowItWorksStory = nextDynamic(() =>
  import("@/features/home/how-it-works-story").then((m) => m.HowItWorksStory)
);

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [
    rawLocale,
    t,
    tBrand,
    siteConfig,
    tracks,
    homeContent,
    mushafPreview,
    dailyReflection,
    platformMetrics,
    authCtx,
  ] = await Promise.all([
    getLocale(),
    getTranslations("home"),
    getTranslations("brand"),
    getSiteConfig(),
    getPublishedTracks(),
    getPublicHomeContent(),
    getHomeMushafPreview(),
    getDailyHomeAyahReflection(),
    getPublicPlatformMetrics(),
    getAuthSessionContext(),
  ]);
  const locale = resolveLocale(rawLocale);
  const displayName = pickLocalized(
    locale,
    siteConfig.platformNameAr,
    siteConfig.platformNameEn
  );

  const homeSectionCards = getHomeSectionsGridItems(
    siteConfig,
    Boolean(authCtx)
  );

  if (!isVisibilityEnabled(siteConfig, "page_home")) {
    notFound();
  }

  const { sections, faqs, testimonials } = homeContent;
  const showAbout = isVisibilityEnabled(siteConfig, "home_about");
  const showWhatYouStudy = isVisibilityEnabled(
    siteConfig,
    "home_what_you_study"
  );
  const showHowItWorks = isVisibilityEnabled(siteConfig, "home_how_it_works");
  const showTracks = isVisibilityEnabled(siteConfig, "home_tracks");
  const showFaq = isVisibilityEnabled(siteConfig, "home_faq");
  const showTestimonials = isVisibilityEnabled(siteConfig, "home_testimonials");
  const showFinalCta = isVisibilityEnabled(siteConfig, "home_final_cta");
  const showAuth = isVisibilityEnabled(siteConfig, "page_auth");
  const showMushaf = isVisibilityEnabled(siteConfig, "page_mushaf");
  const showCourses = isVisibilityEnabled(siteConfig, "page_courses");

  let featuredCourses: Awaited<
    ReturnType<typeof getPublishedCoursesCatalog>
  >["courses"] = [];
  if (showCourses) {
    try {
      const cat = await getPublishedCoursesCatalog();
      featuredCourses = cat.courses.slice(0, 3);
    } catch {
      featuredCourses = [];
    }
  }

  const primaryCtaHref = showAuth
    ? "/register"
    : showCourses
      ? "/courses"
      : null;
  const primaryCtaLabel = showAuth ? t("primaryCta") : "تصفّح الدورات";

  return (
    <div className="relative overflow-x-clip">
      <HomeHero
        platformNameAr={displayName}
        eyebrow={t("eyebrow")}
        headline={t("headline")}
        subtitle={t("subtitle")}
        primaryHref={primaryCtaHref}
        primaryLabel={primaryCtaLabel}
        secondaryHref={showMushaf ? "/mushaf" : null}
        secondaryLabel={t("secondaryCta")}
        heroImageUrl={
          siteConfig.siteImages?.heroImage ?? DEFAULT_SITE_IMAGES.heroImage
        }
        experienceBadge={tBrand("experienceStatement")}
        nonArabBadge={tBrand("nonArabStatement")}
      />

      {/* Verified DB-Backed Platform Metrics Strip (hidden when zero or below minimum) */}
      {platformMetrics.length > 0 && (
        <SacredReveal className="mx-auto max-w-5xl px-4 pb-10 sm:px-6 lg:px-8">
          <div
            className={`grid gap-3 rounded-2xl border border-[var(--border-gold)]/55 bg-[var(--bg-elevated)]/90 px-4 py-4 text-center shadow-xs sm:gap-6 sm:px-8 ${
              platformMetrics.length >= 4
                ? "grid-cols-2 sm:grid-cols-4"
                : platformMetrics.length === 3
                  ? "grid-cols-3"
                  : platformMetrics.length === 2
                    ? "grid-cols-2"
                    : "grid-cols-1"
            }`}
          >
            {platformMetrics.map((metric, idx) => (
              <div
                key={metric.key}
                className={
                  idx > 0 ? "border-s border-[var(--border-subtle)] px-2" : ""
                }
              >
                <p className="font-display text-xl font-bold text-[var(--accent-gold)] sm:text-2xl">
                  <CountUpStat
                    value={metric.value}
                    numeralStyle={siteConfig.numeralStyle}
                  />
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--text-muted)] sm:text-xs">
                  {metric.labelAr}
                </p>
              </div>
            ))}
          </div>
        </SacredReveal>
      )}

      <GoldHairline className="mx-auto max-w-5xl" />

      {/* Platform Sections Directory Grid (respects visibility flags & user auth) */}
      <HomeSectionsGrid items={homeSectionCards} />

      {/* About Platform Summary + Non-Arab Students Block (Editable from CMS) */}
      {showAbout && (
        <section className="mx-auto max-w-6xl space-y-6 px-4 py-14 sm:px-6 lg:px-8">
          <SacredReveal>
            <div className="sacred-card grid overflow-hidden rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] md:grid-cols-[1.25fr_1fr]">
              <div className="flex flex-col justify-center space-y-4 p-7 sm:p-10">
                <p className="inline-flex w-fit items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-semibold text-[var(--accent-gold)]">
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{tBrand("experienceStatement")}</span>
                </p>
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                  {sections.about?.titleAr || t("aboutFallbackTitle")}
                </h2>
                <p className="text-sm leading-loose text-[var(--text-secondary)] sm:text-base">
                  {sections.about?.bodyAr || t("aboutFallbackBody")}
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  {isVisibilityEnabled(siteConfig, "page_about") && (
                    <Link
                      href="/about"
                      className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--accent-primary)] px-6 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 sm:text-sm"
                    >
                      {sections.about?.eyebrowAr || t("aboutFallbackEyebrow")}
                    </Link>
                  )}
                  <Link
                    href="/contact"
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-primary)] px-5 text-xs font-semibold text-[var(--text-primary)] sm:text-sm"
                  >
                    <Globe2
                      className="h-4 w-4 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>{tBrand("nonArabCta")}</span>
                  </Link>
                </div>
              </div>
              <div className="relative min-h-[240px]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    siteConfig.siteImages?.aboutImage ||
                    DEFAULT_SITE_IMAGES.aboutImage
                  }
                  alt={displayName}
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </SacredReveal>

          <SacredReveal delay={0.06}>
            <div className="sacred-card flex flex-col items-start justify-between gap-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-7 sm:flex-row sm:items-center sm:p-9">
              <div className="max-w-2xl space-y-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-gold)]">
                  <Globe2 className="h-4 w-4" aria-hidden="true" />
                  <span>{tBrand("nonArabStatement")}</span>
                </p>
                <h3 className="font-display text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
                  {tBrand("nonArabSectionTitle")}
                </h3>
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {tBrand("nonArabSectionBody")}
                </p>
              </div>
              <Link
                href="/contact"
                className="inline-flex min-h-[44px] shrink-0 items-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-6 text-sm font-semibold text-[var(--text-primary)] hover:border-[var(--gold)]"
              >
                {tBrand("nonArabCta")}
              </Link>
            </div>
          </SacredReveal>
        </section>
      )}

      {/* What You Will Study (Editable from CMS) */}
      {showWhatYouStudy &&
        sections.whatYouStudy &&
        sections.whatYouStudy.items.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <SacredReveal className="mb-8 text-center">
              <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                {sections.whatYouStudy.titleAr ||
                  t("whatYouStudyFallbackTitle")}
              </h2>
              {sections.whatYouStudy.subtitleAr && (
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  {sections.whatYouStudy.subtitleAr}
                </p>
              )}
            </SacredReveal>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {sections.whatYouStudy.items.map((item, idx) => (
                <SacredReveal key={`${item.titleAr}-${idx}`} delay={idx * 0.05}>
                  <div className="sacred-card card-light-sweep h-full rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]">
                      <BookOpenCheck className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <h3 className="font-display mt-4 text-base font-bold text-[var(--text-primary)]">
                      {item.titleAr}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                      {item.descriptionAr}
                    </p>
                  </div>
                </SacredReveal>
              ))}
            </div>
          </section>
        )}

      {/* Learning Path Pinned Horizontal Scroll-Story (Lazy-Loaded) */}
      {showHowItWorks &&
        sections.howItWorks &&
        sections.howItWorks.steps.length > 0 && (
          <HowItWorksStory
            titleAr={
              sections.howItWorks.titleAr || t("howItWorksFallbackTitle")
            }
            subtitleAr={sections.howItWorks.subtitleAr}
            steps={sections.howItWorks.steps}
            numeralStyle={siteConfig.numeralStyle}
          />
        )}

      {/* Live DB-Backed Mushaf Preview */}
      {showMushaf && mushafPreview && (
        <LiveMushafPreview
          preview={mushafPreview}
          numeralStyle={siteConfig.numeralStyle}
          heading={t("mushafPreviewHeading")}
          subtitle={t("mushafPreviewSubtitle")}
          ctaLabel={t("finalCtaSecondary")}
        />
      )}

      {/* Daily Rotating Quranic Reflection (DB-backed by UTC date, zero static Quranic text) */}
      {showMushaf && dailyReflection && (
        <section
          aria-label="إشراقة قرآنية متجددة يومياً"
          className="mx-auto max-w-5xl px-4 pb-12 sm:px-6 lg:px-8"
        >
          <SacredReveal>
            <div className="sacred-card flex flex-col gap-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-secondary)]/70 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
              <div className="space-y-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-gold)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>إشراقة قرآنية لليوم</span>
                </p>
                <p
                  dir="rtl"
                  lang="ar"
                  translate="no"
                  className="quran-text text-xl leading-[2.1] text-[var(--text-primary)] sm:text-2xl"
                >
                  {dailyReflection.textUthmani}
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  سورة {dailyReflection.surahNameAr} — آية{" "}
                  {formatDigits(
                    dailyReflection.ayahNumber,
                    siteConfig.numeralStyle
                  )}
                </p>
              </div>
              <Link
                href={`/mushaf?page=${dailyReflection.page}&ayah=${encodeURIComponent(dailyReflection.verseKey)}`}
                className="inline-flex min-h-[44px] shrink-0 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--gold)]"
              >
                قراءة في السياق
              </Link>
            </div>
          </SacredReveal>
        </section>
      )}

      <GoldHairline className="mx-auto max-w-5xl" />

      {/* Core Learning Tracks (Only shown when published; EmptyState otherwise) */}
      {showTracks && (
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <SacredReveal className="mb-10 text-center">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {t("tracksHeading")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {t("tracksSubtitle")}
            </p>
          </SacredReveal>

          {tracks.length === 0 ? (
            <EmptyState
              title={t("emptyTracksTitle")}
              description={t("emptyTracksDescription")}
            />
          ) : (
            <StaggeredGrid className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tracks.map((track, index) => (
                <StaggeredItem key={track.id}>
                  <Link
                    href={`/tracks/${track.slug}`}
                    className="sacred-card card-light-sweep group flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]"
                  >
                    <div>
                      <AyahMedallion
                        number={index + 1}
                        numeralStyle={siteConfig.numeralStyle}
                      />
                      <h3 className="font-display mt-4 text-lg font-bold text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-gold)]">
                        {track.titleAr}
                      </h3>
                      {track.subtitleAr && (
                        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                          {track.subtitleAr}
                        </p>
                      )}
                    </div>
                    <span className="mt-5 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-gold)]">
                      <span>{t("exploreTrack")}</span>
                      <span aria-hidden="true">←</span>
                    </span>
                  </Link>
                </StaggeredItem>
              ))}
            </StaggeredGrid>
          )}
        </section>
      )}

      {/* Featured Published Courses (Hidden automatically if no published courses exist) */}
      {showCourses && featuredCourses.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <SacredReveal className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                {t("featuredCoursesHeading")}
              </h2>
              <p className="mt-2 text-sm text-[var(--text-muted)]">
                {t("featuredCoursesSubtitle")}
              </p>
            </div>
            <Link
              href="/courses"
              className="text-xs font-semibold text-[var(--accent-gold)] underline-offset-4 hover:underline"
            >
              {t("viewAllCourses")} ←
            </Link>
          </SacredReveal>

          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {featuredCourses.map((course, idx) => (
              <SacredReveal key={course.id} delay={idx * 0.05}>
                <Link
                  href={`/courses/${course.slug}`}
                  className="sacred-card card-light-sweep flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--accent-gold)]">
                        {course.trackTitleAr ?? "مسار تعليمي"}
                      </span>
                      <AyahMedallion
                        number={idx + 1}
                        numeralStyle={siteConfig.numeralStyle}
                        size="sm"
                      />
                    </div>
                    <h3 className="font-display mt-3 text-lg font-bold text-[var(--text-primary)]">
                      {course.titleAr}
                    </h3>
                    {course.subtitleAr && (
                      <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                        {course.subtitleAr}
                      </p>
                    )}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{course.teacherName}</span>
                    </span>
                    <span className="font-bold text-[var(--accent-primary)]">
                      {course.isFree || course.priceCents === 0
                        ? "مجانية"
                        : formatMinorUnitsEgp(course.priceCents)}
                    </span>
                  </div>
                </Link>
              </SacredReveal>
            ))}
          </div>
        </section>
      )}

      {/* Published FAQs (shown ONLY when flag on AND published FAQs exist) */}
      {showFaq && faqs.length > 0 && (
        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
          <SacredReveal className="mb-8 text-center">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {t("faqsHeading")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {t("faqsSubtitle")}
            </p>
          </SacredReveal>
          <SacredAccordion items={faqs} />
        </section>
      )}

      {/* Approved & Published Testimonials (shown ONLY when flag on AND real approved items exist) */}
      {showTestimonials && testimonials.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <SacredReveal className="mb-8 text-center">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {t("testimonialsHeading")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {t("testimonialsSubtitle")}
            </p>
          </SacredReveal>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {testimonials.map((item, idx) => (
              <SacredReveal key={item.id} delay={idx * 0.05}>
                <blockquote className="sacred-card card-light-sweep flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    «{item.quoteAr}»
                  </p>
                  <footer className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                    <div>
                      <p className="font-bold text-[var(--text-primary)]">
                        {item.authorNameAr}
                      </p>
                      {item.authorRoleAr && (
                        <p className="text-[var(--text-muted)]">
                          {item.authorRoleAr}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[var(--accent-gold)]">
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>
                        {formatDigits(item.rating, siteConfig.numeralStyle)}/٥
                      </span>
                    </span>
                  </footer>
                </blockquote>
              </SacredReveal>
            ))}
          </div>
        </section>
      )}

      {/* Final CTA (Editable from CMS) */}
      {showFinalCta && (
        <section className="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6 lg:px-8">
          <SacredReveal>
            <div className="sacred-card flex flex-col items-center justify-between gap-6 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] p-8 text-center sm:flex-row sm:p-10 sm:text-start">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)]">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{siteConfig.platformNameAr}</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-[var(--text-primary)]">
                  {sections.finalCta?.titleAr || t("finalCtaFallbackTitle")}
                </h2>
                <p className="max-w-xl text-sm text-[var(--text-secondary)]">
                  {sections.finalCta?.bodyAr || t("finalCtaFallbackBody")}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap gap-3">
                {showAuth && (
                  <Link
                    href={sections.finalCta?.ctaHref || "/register"}
                    className="inline-flex h-11 items-center rounded-full bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
                  >
                    {sections.finalCta?.ctaLabelAr || t("finalCtaPrimary")}
                  </Link>
                )}
                {showMushaf && (
                  <Link
                    href={sections.finalCta?.secondaryHref || "/mushaf"}
                    className="inline-flex h-11 items-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-6 text-sm font-semibold text-[var(--text-primary)]"
                  >
                    {sections.finalCta?.secondaryLabelAr ||
                      t("finalCtaSecondary")}
                  </Link>
                )}
              </div>
            </div>
          </SacredReveal>
        </section>
      )}

      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "EducationalOrganization",
            name: siteConfig.platformNameAr,
            alternateName: siteConfig.platformNameEn,
            description: siteConfig.taglineAr,
            url:
              getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
              "http://localhost:3000",
          }).replace(/</g, "\\u003c"),
        }}
      />
    </div>
  );
}

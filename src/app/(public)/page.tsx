import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BookOpenCheck, CheckCircle2, Sparkles } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { GeometricPattern } from "@/components/shared/geometric-pattern";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { isVisibilityEnabled } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import { getPublicHomeContent } from "@/lib/supabase/home-content";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { getPublishedTracks } from "@/lib/supabase/tracks";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [t, siteConfig, tracks, homeContent] = await Promise.all([
    getTranslations("home"),
    getSiteConfig(),
    getPublishedTracks(),
    getPublicHomeContent(),
  ]);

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

  return (
    <div className="relative overflow-hidden">
      <section className="relative mx-auto flex min-h-[70dvh] max-w-7xl flex-col items-center justify-center px-4 py-20 text-center sm:px-6 lg:px-8">
        <GeometricPattern className="absolute -top-16 h-[520px] w-[520px]" />

        <div className="relative z-10 mx-auto max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)]/85 px-4 py-1.5 text-xs font-medium text-[var(--accent-gold)]">
            <span aria-hidden="true">۞</span>
            <span>
              {siteConfig.platformNameAr} — {t("eyebrow")}
            </span>
          </div>

          <h1 className="font-display text-4xl leading-tight font-bold text-[var(--text-primary)] sm:text-5xl lg:text-6xl">
            {t("headline")}
          </h1>

          <p className="mx-auto max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
            {t("subtitle")}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
            {showAuth ? (
              <Link
                href="/register"
                className="inline-flex h-12 items-center rounded-full bg-[var(--accent-primary)] px-7 text-sm font-semibold text-[var(--accent-primary-fg)] shadow-sm transition-opacity hover:opacity-90"
              >
                {t("primaryCta")}
              </Link>
            ) : showCourses ? (
              <Link
                href="/courses"
                className="inline-flex h-12 items-center rounded-full bg-[var(--accent-primary)] px-7 text-sm font-semibold text-[var(--accent-primary-fg)] shadow-sm transition-opacity hover:opacity-90"
              >
                تصفّح الدورات
              </Link>
            ) : null}
            {showMushaf && (
              <Link
                href="/mushaf"
                className="inline-flex h-12 items-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-7 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
              >
                {t("secondaryCta")}
              </Link>
            )}
          </div>
        </div>
      </section>

      <GoldHairline className="mx-auto max-w-5xl" />

      {/* About Platform (Editable from CMS) */}
      {showAbout && (
        <section className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 text-center shadow-sm sm:p-10">
            <p className="text-xs font-semibold tracking-wide text-[var(--accent-gold)]">
              {sections.about?.eyebrowAr || t("aboutFallbackEyebrow")}
            </p>
            <h2 className="font-display mt-2 text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {sections.about?.titleAr || t("aboutFallbackTitle")}
            </h2>
            <p className="mx-auto mt-4 max-w-3xl text-sm leading-loose text-[var(--text-secondary)] sm:text-base">
              {sections.about?.bodyAr || t("aboutFallbackBody")}
            </p>
          </div>
        </section>
      )}

      {/* What You Will Study (Editable from CMS) */}
      {showWhatYouStudy &&
        sections.whatYouStudy &&
        sections.whatYouStudy.items.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 text-center">
              <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                {sections.whatYouStudy.titleAr ||
                  t("whatYouStudyFallbackTitle")}
              </h2>
              {sections.whatYouStudy.subtitleAr && (
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  {sections.whatYouStudy.subtitleAr}
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {sections.whatYouStudy.items.map((item, idx) => (
                <div
                  key={`${item.titleAr}-${idx}`}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]">
                    <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <h3 className="font-display mt-4 text-base font-bold text-[var(--text-primary)]">
                    {item.titleAr}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {item.descriptionAr}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

      {/* How It Works (Editable from CMS) */}
      {showHowItWorks &&
        sections.howItWorks &&
        sections.howItWorks.steps.length > 0 && (
          <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
            <div className="mb-8 text-center">
              <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
                {sections.howItWorks.titleAr || t("howItWorksFallbackTitle")}
              </h2>
              {sections.howItWorks.subtitleAr && (
                <p className="mt-2 text-sm text-[var(--text-muted)]">
                  {sections.howItWorks.subtitleAr}
                </p>
              )}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {sections.howItWorks.steps.map((step, idx) => (
                <div
                  key={`${step.titleAr}-${idx}`}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
                >
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--accent-primary)] text-xs font-bold text-[var(--accent-primary-fg)]">
                    {formatDigits(idx + 1, siteConfig.numeralStyle)}
                  </span>
                  <h3 className="font-display mt-4 text-base font-bold text-[var(--text-primary)]">
                    {step.titleAr}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-muted)]">
                    {step.descriptionAr}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

      <GoldHairline className="mx-auto max-w-5xl" />

      {/* Core Learning Tracks (Only shown when published; EmptyState otherwise) */}
      {showTracks && (
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
          <div className="mb-10 text-center">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {t("tracksHeading")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {t("tracksSubtitle")}
            </p>
          </div>

          {tracks.length === 0 ? (
            <EmptyState
              title={t("emptyTracksTitle")}
              description={t("emptyTracksDescription")}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {tracks.map((track, index) => (
                <Link
                  key={track.id}
                  href={`/tracks/${track.slug}`}
                  className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 transition-colors hover:border-[var(--border-gold)]"
                >
                  <div>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-gold)] text-xs font-bold text-[var(--accent-gold)]">
                      {formatDigits(index + 1, siteConfig.numeralStyle)}
                    </span>
                    <h3 className="font-display mt-4 text-lg font-bold text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-gold)]">
                      {track.titleAr}
                    </h3>
                    {track.subtitleAr && (
                      <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                        {track.subtitleAr}
                      </p>
                    )}
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-gold)]">
                    <span>{t("exploreTrack")}</span>
                    <span aria-hidden="true">←</span>
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Published FAQs (shown ONLY when flag on AND published FAQs exist) */}
      {showFaq && faqs.length > 0 && (
        <section className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {t("faqsHeading")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {t("faqsSubtitle")}
            </p>
          </div>
          <div className="space-y-3">
            {faqs.map((faq) => (
              <details
                key={faq.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <summary className="cursor-pointer font-semibold text-[var(--text-primary)]">
                  {faq.questionAr}
                </summary>
                <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
                  {faq.answerAr}
                </p>
              </details>
            ))}
          </div>
        </section>
      )}

      {/* Approved & Published Testimonials (shown ONLY when flag on AND real approved items exist) */}
      {showTestimonials && testimonials.length > 0 && (
        <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="mb-8 text-center">
            <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
              {t("testimonialsHeading")}
            </h2>
            <p className="mt-2 text-sm text-[var(--text-muted)]">
              {t("testimonialsSubtitle")}
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {testimonials.map((item) => (
              <blockquote
                key={item.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
              >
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
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {formatDigits(item.rating, siteConfig.numeralStyle)}/٥
                    </span>
                  </span>
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* Final CTA (Editable from CMS) */}
      {showFinalCta && (
        <section className="mx-auto max-w-5xl px-4 pt-6 pb-16 sm:px-6 lg:px-8">
          <div className="flex flex-col items-center justify-between gap-6 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] p-8 text-center sm:flex-row sm:p-10 sm:text-start">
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
        </section>
      )}
    </div>
  );
}

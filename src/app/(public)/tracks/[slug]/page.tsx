import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/shared/empty-state";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { isVisibilityEnabled } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { getPublishedTrackWithCourses } from "@/lib/supabase/tracks";

interface TrackDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: TrackDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const result = await getPublishedTrackWithCourses(slug);
  if (!result) return { title: "مسار تعليمي" };

  return {
    title: result.track.titleAr,
    description:
      result.track.subtitleAr ?? result.track.descriptionAr ?? undefined,
  };
}

export default async function TrackDetailPage({
  params,
}: TrackDetailPageProps) {
  const { slug } = await params;
  const [t, siteConfig, data] = await Promise.all([
    getTranslations("tracks"),
    getSiteConfig(),
    getPublishedTrackWithCourses(slug),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_courses")) {
    notFound();
  }

  if (!data) {
    notFound();
  }

  const levelLabels: Record<
    "all" | "beginner" | "intermediate" | "advanced",
    string
  > = {
    all: t("levelAll"),
    beginner: t("levelBeginner"),
    intermediate: t("levelIntermediate"),
    advanced: t("levelAdvanced"),
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-12 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-gold)] hover:underline"
        >
          <span aria-hidden="true">→</span>
          <span>{t("backHome")}</span>
        </Link>

        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl">
          {data.track.titleAr}
        </h1>

        {data.track.subtitleAr && (
          <p className="max-w-2xl text-base text-[var(--text-secondary)]">
            {data.track.subtitleAr}
          </p>
        )}

        {data.track.descriptionAr && (
          <p className="max-w-3xl text-sm leading-relaxed text-[var(--text-muted)]">
            {data.track.descriptionAr}
          </p>
        )}
      </div>

      <GoldHairline />

      <section className="space-y-6">
        <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
          {t("coursesHeading")}
        </h2>

        {data.courses.length === 0 ? (
          <EmptyState
            title={t("emptyCoursesTitle")}
            description={t("emptyCoursesDescription")}
          />
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {data.courses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.slug}`}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 transition-colors hover:border-[var(--border-gold)]"
              >
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="rounded-full border border-[var(--border-gold)] px-2.5 py-0.5 font-medium text-[var(--accent-gold)]">
                      {levelLabels[course.level]}
                    </span>
                    <span className="rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-success-text)]">
                      {course.isFree
                        ? t("freeCourse")
                        : `${formatDigits(Math.round(course.priceCents / 100), siteConfig.numeralStyle)} ${course.currency}`}
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    {course.titleAr}
                  </h3>

                  {course.subtitleAr && (
                    <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                      {course.subtitleAr}
                    </p>
                  )}
                </div>

                {course.estimatedHours > 0 && (
                  <p className="border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
                    {t("hoursLabel")}:{" "}
                    {formatDigits(
                      course.estimatedHours,
                      siteConfig.numeralStyle
                    )}
                  </p>
                )}
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

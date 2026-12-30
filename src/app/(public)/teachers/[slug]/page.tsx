import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  Clock,
  Globe2,
  GraduationCap,
  UserCheck,
} from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { pickLocalized, resolveLocale } from "@/i18n/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const t = await getTranslations("teachers");
  if (!isDatabaseEnvReady()) return { title: t("title") };
  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("public_teachers_view")
    .select("full_name")
    .eq("teacher_slug", slug)
    .maybeSingle();
  return { title: data?.full_name ?? t("title") };
}

export default async function TeacherProfilePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, rawLocale, t] = await Promise.all([
    getSiteConfig(),
    getLocale(),
    getTranslations("teachers"),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_teachers")) {
    notFound();
  }

  const { slug } = await params;
  const locale = resolveLocale(rawLocale);
  const BackArrow = locale === "ar" ? ArrowRight : ArrowLeft;
  const admin = createSupabaseAdminClient();

  const isUuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      slug
    );
  const query = admin.from("public_teachers_view").select("*");
  const { data: teacher } = await (
    isUuid ? query.eq("id", slug) : query.eq("teacher_slug", slug)
  ).maybeSingle();

  if (!teacher || !teacher.id) {
    notFound();
  }

  const supaUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
  const photoUrl =
    teacher.teacher_photo_path && supaUrl
      ? `${supaUrl}/storage/v1/object/public/public-assets/${teacher.teacher_photo_path.replace(/^\/+/, "")}`
      : null;

  const { data: courses } = await admin
    .from("courses")
    .select("id, slug, title_ar, subtitle_ar")
    .eq("teacher_id", teacher.id)
    .eq("status", "published")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  const title = pickLocalized(
    locale,
    teacher.teacher_title_ar,
    teacher.teacher_title_en
  );
  const bio = pickLocalized(locale, teacher.bio_ar, teacher.bio_en);
  const qualifications = pickLocalized(
    locale,
    teacher.qualifications_ar,
    teacher.qualifications_en
  );
  const ijazah = pickLocalized(locale, teacher.ijazah_ar, teacher.ijazah_en);
  const experience = pickLocalized(
    locale,
    teacher.experience_ar,
    teacher.experience_en
  );

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6 sm:py-14">
      <Link
        href="/teachers"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)] hover:underline"
      >
        <BackArrow className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{t("backToTeachers")}</span>
      </Link>

      <header className="flex flex-col items-center gap-6 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 text-center shadow-[var(--shadow-sacred)] sm:flex-row sm:text-start">
        <div className="flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-[var(--border-gold)] bg-[var(--bg-secondary)]">
          {photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photoUrl}
              alt={teacher.full_name ?? ""}
              className="h-full w-full object-cover"
            />
          ) : (
            <UserCheck
              className="h-12 w-12 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
          )}
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
            {teacher.full_name}
          </h1>
          {title && (
            <p className="text-sm font-semibold text-[var(--accent-gold)]">
              {title}
            </p>
          )}
          <div className="flex flex-wrap justify-center gap-2 pt-1 text-xs sm:justify-start">
            {typeof teacher.experience_years === "number" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1 text-[var(--text-secondary)]">
                <Clock
                  className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <span>
                  {teacher.experience_years} {t("yearsSuffix")}
                </span>
              </span>
            )}
            {(teacher.languages?.length ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1 text-[var(--text-secondary)]">
                <Globe2
                  className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <span>{teacher.languages?.join(" · ")}</span>
              </span>
            )}
          </div>
        </div>
      </header>

      <div className="grid gap-5 md:grid-cols-2">
        {bio && (
          <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 md:col-span-2">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {t("bioTitle")}
            </h2>
            <p className="text-sm leading-loose whitespace-pre-line text-[var(--text-secondary)]">
              {bio}
            </p>
          </section>
        )}

        {qualifications && (
          <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
              <GraduationCap
                className="h-5 w-5 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span>{t("qualifications")}</span>
            </h2>
            <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--text-secondary)]">
              {qualifications}
            </p>
          </section>
        )}

        {ijazah && (
          <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
              <Award
                className="h-5 w-5 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span>{t("ijazah")}</span>
            </h2>
            <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--text-secondary)]">
              {ijazah}
            </p>
          </section>
        )}

        {experience && (
          <section className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {t("experience")}
            </h2>
            <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--text-secondary)]">
              {experience}
            </p>
          </section>
        )}

        {(teacher.riwayat?.length ?? 0) > 0 && (
          <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {t("riwayat")}
            </h2>
            <div className="flex flex-wrap gap-2">
              {teacher.riwayat?.map((rw) => (
                <span
                  key={rw}
                  className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-medium text-[var(--text-primary)]"
                >
                  {rw}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>

      {(courses ?? []).length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display flex items-center gap-2 text-xl font-bold text-[var(--text-primary)]">
            <BookOpen
              className="h-5 w-5 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>{t("publishedCourses")}</span>
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {(courses ?? []).map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.slug}`}
                className="sacred-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 hover:border-[var(--border-gold)]"
              >
                <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                  {course.title_ar}
                </h3>
                {course.subtitle_ar && (
                  <p className="mt-1.5 text-xs text-[var(--text-muted)]">
                    {course.subtitle_ar}
                  </p>
                )}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

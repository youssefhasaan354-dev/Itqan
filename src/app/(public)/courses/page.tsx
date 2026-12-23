import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";

export const metadata: Metadata = {
  title: "الدورات والدليل التعليمي",
  description:
    "تصفح الدورات التعليمية المتاحة في القرآن الكريم والتجويد وعلومه.",
};
import { DataErrorState } from "@/components/shared/data-error-state";
import { EmptyState } from "@/components/shared/empty-state";
import { AyahMedallion } from "@/components/shared/ayah-medallion";
import { GeometricPattern } from "@/components/shared/geometric-pattern";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { SacredReveal } from "@/components/motion/sacred-motion";
import { isVisibilityEnabled } from "@/config/site";
import { CoursesFilterBar } from "@/features/catalog/courses-filter-bar";
import { formatMinorUnitsEgp } from "@/lib/payments/state-machine";
import { getPublishedCoursesCatalog } from "@/lib/supabase/courses";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

const LEVEL_LABELS: Record<string, string> = {
  all: "جميع المستويات",
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export default async function CoursesCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    track?: string;
    level?: string;
    price?: string;
  }>;
}) {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_courses")) {
    notFound();
  }

  const sp = await searchParams;
  const q = (sp.q ?? "").trim();
  const track = (sp.track ?? "").trim();
  const level = (sp.level ?? "").trim();
  const price = (sp.price ?? "").trim();

  let catalogData: Awaited<
    ReturnType<typeof getPublishedCoursesCatalog>
  > | null = null;
  let loadFailed = false;
  try {
    catalogData = await getPublishedCoursesCatalog();
  } catch (err) {
    console.error("[courses] Failed loading catalog:", err);
    loadFailed = true;
  }

  if (loadFailed || !catalogData) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
        <DataErrorState
          title="تعذر تحميل دليل الدورات"
          description="حدث خلل مؤقت أثناء جلب بيانات الدورات. يُرجى إعادة المحاولة."
        />
      </div>
    );
  }

  const { courses, tracks } = catalogData;

  const filtered = courses.filter((c) => {
    if (track && c.trackSlug !== track) return false;
    if (level && c.level !== level) return false;
    if (price === "free" && !c.isFree && c.priceCents > 0) return false;
    if (price === "paid" && (c.isFree || c.priceCents === 0)) return false;
    if (q) {
      const hay =
        `${c.titleAr} ${c.subtitleAr ?? ""} ${c.teacherName}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  return (
    <div className="relative mx-auto max-w-6xl space-y-8 overflow-hidden px-4 py-12 sm:px-6 lg:px-8">
      <GeometricPattern className="pointer-events-none absolute -top-24 -left-24 h-[360px] w-[360px] opacity-60" />

      <SacredReveal
        aboveFold
        className="relative z-10 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)]/90 p-7 sm:p-9"
      >
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
          <span aria-hidden="true">۞</span>
          <span>{siteConfig.platformNameAr}</span>
        </div>
        <h1 className="font-display mt-2 text-3xl font-bold text-[var(--text-primary)]">
          دليل الدورات التعليمية
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--text-muted)]">
          تصفّح الدورات المتاحة في التجويد والقراءات والحفظ والتفسير، والتحق
          مباشرة بالمسار المناسب لك.
        </p>
      </SacredReveal>

      <GoldHairline />

      <CoursesFilterBar
        tracks={tracks}
        initialQuery={q}
        initialTrack={track}
        initialLevel={level}
        initialPrice={price}
      />

      {filtered.length === 0 ? (
        <EmptyState
          title="لا توجد دورات مطابقة لبحثك"
          description="جرّب إزالة بعض الفلاتر أو البحث بكلمة أخرى."
          action={
            <Link
              href="/courses"
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              عرض جميع الدورات
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((course, idx) => (
            <SacredReveal key={course.id} delay={idx * 0.04}>
              <Link
                href={`/courses/${course.slug}`}
                className="sacred-card card-light-sweep flex h-full flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-2 font-medium text-[var(--accent-gold)]">
                      <AyahMedallion
                        number={idx + 1}
                        numeralStyle={siteConfig.numeralStyle}
                        size="sm"
                      />
                      <span>{course.trackTitleAr ?? "مسار عام"}</span>
                    </span>
                    <span className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                      {LEVEL_LABELS[course.level] ?? course.level}
                    </span>
                  </div>

                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    {course.titleAr}
                  </h2>
                  {course.subtitleAr && (
                    <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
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
      )}
    </div>
  );
}

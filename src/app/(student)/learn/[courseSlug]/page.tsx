import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function LearnCourseIndexPage({
  params,
}: {
  params: Promise<{ courseSlug: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (
    !isVisibilityEnabled(siteConfig, "page_student_dashboard") ||
    !isVisibilityEnabled(siteConfig, "page_courses")
  ) {
    notFound();
  }

  const { courseSlug } = await params;
  const ctx = await getAuthSessionContext();
  const admin = createSupabaseAdminClient();

  const { data: course } = await admin
    .from("courses")
    .select("id, slug, title_ar, teacher_id, status, deleted_at")
    .eq("slug", courseSlug)
    .is("deleted_at", null)
    .maybeSingle();

  if (!course || (course.status !== "published" && !ctx)) {
    notFound();
  }

  const [{ data: modules }, { data: lessons }] = await Promise.all([
    admin
      .from("modules")
      .select("id, sort_order")
      .eq("course_id", course.id)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin
      .from("lessons")
      .select("id, module_id, sort_order, is_free_preview, status")
      .eq("course_id", course.id)
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
  ]);

  const modOrder = new Map((modules ?? []).map((m, idx) => [m.id, idx]));
  const sortedLessons = [...(lessons ?? [])].sort((a, b) => {
    const ma = modOrder.get(a.module_id) ?? 999;
    const mb = modOrder.get(b.module_id) ?? 999;
    if (ma !== mb) return ma - mb;
    return a.sort_order - b.sort_order;
  });

  if (sortedLessons.length === 0) {
    return (
      <section
        dir="rtl"
        className="mx-auto max-w-3xl px-4 py-16 text-center sm:px-6"
      >
        <div className="space-y-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8">
          <h1 className="font-display text-2xl font-bold">{course.title_ar}</h1>
          <p className="text-sm text-[var(--text-muted)]">
            لم تُنشر دروس لهذه الدورة بعد.
          </p>
          <Link
            href={`/courses/${course.slug}`}
            className="inline-block rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            العودة لصفحة الدورة
          </Link>
        </div>
      </section>
    );
  }

  const firstLesson = sortedLessons[0];
  if (!firstLesson) notFound();

  let targetLessonId = firstLesson.id;
  if (ctx) {
    const { data: progRows } = await admin
      .from("progress")
      .select("lesson_id, completed, updated_at")
      .eq("user_id", ctx.effectiveUser.userId)
      .eq("course_id", course.id)
      .order("updated_at", { ascending: false });

    const completedSet = new Set(
      (progRows ?? []).filter((p) => p.completed).map((p) => p.lesson_id)
    );
    const firstIncomplete = sortedLessons.find((l) => !completedSet.has(l.id));
    if (firstIncomplete) {
      targetLessonId = firstIncomplete.id;
    } else if (progRows && progRows[0]) {
      targetLessonId = progRows[0].lesson_id;
    }
  } else {
    const freePreview = sortedLessons.find((l) => l.is_free_preview);
    if (freePreview) {
      targetLessonId = freePreview.id;
    } else {
      redirect(`/courses/${course.slug}`);
    }
  }

  redirect(`/learn/${course.slug}/${targetLessonId}`);
}

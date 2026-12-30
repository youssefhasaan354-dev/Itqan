import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const metadata: Metadata = {
  title: "لوحة الطالب",
};
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { TeacherApplicationStatusCard } from "@/components/shared/teacher-application-status-card";
import { isDatabaseEnvReady } from "@/config/public-env";
import {
  DEFAULT_SITE_CONFIG,
  isLiveSessionsEnabled,
  isOnlinePaymentsEnabled,
  isVisibilityEnabled,
} from "@/config/site";
import {
  StudentDashboardClient,
  type DashboardBookmarkItem,
  type DashboardCourseItem,
  type DashboardSessionItem,
} from "@/features/learn/student-dashboard-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function StudentDashboardPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [ctx, siteConfig] = await Promise.all([
    getAuthSessionContext(),
    getSiteConfig(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_student_dashboard")) {
    notFound();
  }

  if (!ctx) {
    redirect("/login?redirect=/dashboard");
  }

  const liveSessionsEnabled = isLiveSessionsEnabled(siteConfig);
  const onlinePaymentsEnabled = isOnlinePaymentsEnabled(siteConfig);

  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();
  const todayKey = new Date().toISOString().slice(0, 10);

  const [
    profileRes,
    dailyStatRes,
    enrollmentsRes,
    progressRes,
    certsRes,
    bookingsRes,
    bookmarksRes,
    teacherAppRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("full_name, streak_count, daily_goal_minutes")
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("learning_daily_stats")
      .select("seconds_studied")
      .eq("user_id", userId)
      .eq("activity_date", todayKey)
      .maybeSingle(),
    admin
      .from("enrollments")
      .select("course_id, expires_at, enrolled_at")
      .eq("user_id", userId)
      .eq("status", "active")
      .is("deleted_at", null),
    admin
      .from("progress")
      .select("course_id, lesson_id, completed, updated_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false }),
    admin
      .from("certificates")
      .select("course_id, verification_code, hide_student_name")
      .eq("user_id", userId)
      .is("revoked_at", null),
    liveSessionsEnabled
      ? admin
          .from("bookings")
          .select("session_id")
          .eq("user_id", userId)
          .eq("status", "confirmed")
      : Promise.resolve({ data: [] }),
    admin
      .from("bookmarks")
      .select("id, lesson_id, course_id, label_ar")
      .eq("user_id", userId)
      .eq("target_type", "lesson")
      .order("created_at", { ascending: false })
      .limit(6),
    admin
      .from("teacher_applications")
      .select("status, rejection_reason, review_notes, created_at")
      .eq("user_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const nowMs = Date.now();
  const activeCourseIds = Array.from(
    new Set(
      (enrollmentsRes.data ?? [])
        .filter(
          (e) => !e.expires_at || new Date(e.expires_at).getTime() > nowMs
        )
        .map((e) => e.course_id)
    )
  );

  const [coursesRes, lessonsRes, modulesRes, sessionsRes] = await Promise.all([
    activeCourseIds.length > 0
      ? admin
          .from("courses")
          .select("id, slug, title_ar, status, deleted_at")
          .in("id", activeCourseIds)
          .eq("status", "published")
          .is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    activeCourseIds.length > 0
      ? admin
          .from("lessons")
          .select("id, course_id, module_id, title_ar, sort_order")
          .in("course_id", activeCourseIds)
          .eq("status", "published")
          .is("deleted_at", null)
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: [] }),
    activeCourseIds.length > 0
      ? admin
          .from("modules")
          .select("id, course_id, sort_order")
          .in("course_id", activeCourseIds)
          .is("deleted_at", null)
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: [] }),
    liveSessionsEnabled
      ? admin
          .from("public_live_sessions_view")
          .select("id, course_id, title_ar, starts_at, status")
          .in("status", ["scheduled", "live"])
          .gte("starts_at", new Date(nowMs - 60 * 60 * 1000).toISOString())
          .order("starts_at", { ascending: true })
          .limit(12)
      : Promise.resolve({ data: [] }),
  ]);

  const modOrderMap = new Map(
    (modulesRes.data ?? []).map((m, idx) => [m.id, idx])
  );
  const certMap = new Map(
    (certsRes.data ?? []).map((c) => [
      c.course_id,
      {
        code: c.verification_code,
        hideStudentName: Boolean(c.hide_student_name),
      },
    ])
  );
  const progRows = progressRes.data ?? [];
  const completedLessonsByCourse = new Map<string, Set<string>>();
  const latestLessonUpdatedByCourse = new Map<
    string,
    { lessonId: string; updatedAt: string }
  >();

  for (const p of progRows) {
    if (p.completed) {
      const set = completedLessonsByCourse.get(p.course_id) ?? new Set();
      set.add(p.lesson_id);
      completedLessonsByCourse.set(p.course_id, set);
    }
    if (!latestLessonUpdatedByCourse.has(p.course_id)) {
      latestLessonUpdatedByCourse.set(p.course_id, {
        lessonId: p.lesson_id,
        updatedAt: p.updated_at,
      });
    }
  }

  const lessonsByCourse = new Map<
    string,
    Array<{
      id: string;
      title_ar: string;
      module_id: string;
      sort_order: number;
    }>
  >();
  for (const l of lessonsRes.data ?? []) {
    const arr = lessonsByCourse.get(l.course_id) ?? [];
    arr.push(l);
    lessonsByCourse.set(l.course_id, arr);
  }

  const dashboardCourses: DashboardCourseItem[] = (coursesRes.data ?? []).map(
    (c) => {
      const cLessons = [...(lessonsByCourse.get(c.id) ?? [])].sort((a, b) => {
        const ma = modOrderMap.get(a.module_id) ?? 999;
        const mb = modOrderMap.get(b.module_id) ?? 999;
        if (ma !== mb) return ma - mb;
        return a.sort_order - b.sort_order;
      });
      const completedSet = completedLessonsByCourse.get(c.id) ?? new Set();
      const firstIncomplete = cLessons.find((l) => !completedSet.has(l.id));
      const resumeLesson = firstIncomplete ?? cLessons[0] ?? null;

      return {
        courseId: c.id,
        slug: c.slug,
        titleAr: c.title_ar,
        totalLessons: cLessons.length,
        completedLessons: completedSet.size,
        resumeLessonId: resumeLesson?.id ?? null,
        resumeLessonTitle: resumeLesson?.title_ar ?? null,
        certificateCode: certMap.get(c.id)?.code ?? null,
        certificateHideName: certMap.get(c.id)?.hideStudentName ?? false,
      };
    }
  );

  // Determine most recently touched course for Continue Learning
  let continueCourse: DashboardCourseItem | null = dashboardCourses[0] ?? null;
  let bestTime = "";
  for (const dc of dashboardCourses) {
    const latest =
      latestLessonUpdatedByCourse.get(dc.courseId)?.updatedAt ?? "";
    if (latest > bestTime && dc.resumeLessonId) {
      bestTime = latest;
      continueCourse = dc;
    }
  }

  const courseTitleMap = new Map(
    (coursesRes.data ?? []).map((c) => [c.id, c.title_ar])
  );
  const courseSlugMap = new Map(
    (coursesRes.data ?? []).map((c) => [c.id, c.slug])
  );
  const bookedSet = new Set((bookingsRes.data ?? []).map((b) => b.session_id));
  const activeCourseSet = new Set(activeCourseIds);

  const upcomingSessions: DashboardSessionItem[] = (sessionsRes.data ?? [])
    .filter(
      (s) =>
        bookedSet.has(s.id) ||
        (s.course_id !== null && activeCourseSet.has(s.course_id))
    )
    .slice(0, 5)
    .map((s) => ({
      id: s.id,
      titleAr: s.title_ar,
      startsAt: s.starts_at,
      status: s.status,
      courseTitle: s.course_id
        ? (courseTitleMap.get(s.course_id) ?? null)
        : null,
    }));

  const bookmarks: DashboardBookmarkItem[] = (bookmarksRes.data ?? [])
    .filter((b): b is typeof b & { lesson_id: string; course_id: string } =>
      Boolean(b.lesson_id && b.course_id && courseSlugMap.has(b.course_id))
    )
    .map((b) => ({
      id: b.id,
      lessonId: b.lesson_id,
      courseSlug: courseSlugMap.get(b.course_id)!,
      labelAr: b.label_ar ?? "درس محفوظ",
    }));

  const studiedMinutesToday = Math.floor(
    (dailyStatRes.data?.seconds_studied ?? 0) / 60
  );

  const teacherApp = teacherAppRes.data;

  return (
    <div className="space-y-6">
      {teacherApp && (
        <div className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 lg:px-8">
          <TeacherApplicationStatusCard
            status={teacherApp.status}
            rejectionReason={teacherApp.rejection_reason}
            reviewNotes={teacherApp.review_notes}
            createdAt={teacherApp.created_at}
          />
        </div>
      )}
      <StudentDashboardClient
        fullName={profileRes.data?.full_name ?? ""}
        streakCount={profileRes.data?.streak_count ?? 0}
        initialDailyGoalMinutes={profileRes.data?.daily_goal_minutes ?? 15}
        studiedMinutesToday={studiedMinutesToday}
        continueCourse={continueCourse}
        courses={dashboardCourses}
        upcomingSessions={upcomingSessions}
        bookmarks={bookmarks}
        liveSessionsEnabled={
          liveSessionsEnabled &&
          isVisibilityEnabled(siteConfig, "page_student_sessions")
        }
        onlinePaymentsEnabled={onlinePaymentsEnabled}
        showProfileLink={isVisibilityEnabled(siteConfig, "page_profile")}
        showNotificationsLink={isVisibilityEnabled(
          siteConfig,
          "page_notifications"
        )}
        showCertificatesLink={isVisibilityEnabled(
          siteConfig,
          "page_student_certificates"
        )}
        hifzTrackerEnabled={isVisibilityEnabled(
          siteConfig,
          "module_hifz_tracker"
        )}
        academyLinks={[
          ...(isVisibilityEnabled(siteConfig, "module_timetable")
            ? [{ href: "/schedule", label: "الجدول الأكاديمي" }]
            : []),
          ...(isVisibilityEnabled(siteConfig, "module_assignments")
            ? [{ href: "/assignments", label: "الواجبات والمتابعة" }]
            : []),
          ...(isVisibilityEnabled(siteConfig, "page_ijazah")
            ? [{ href: "/ijazah", label: "الإجازة" }]
            : []),
          ...(isVisibilityEnabled(siteConfig, "module_support_tickets")
            ? [{ href: "/support", label: "تذاكر الدعم" }]
            : []),
          ...(isVisibilityEnabled(siteConfig, "module_surveys")
            ? [{ href: "/surveys", label: "الاستبيانات" }]
            : []),
        ]}
      />
    </div>
  );
}

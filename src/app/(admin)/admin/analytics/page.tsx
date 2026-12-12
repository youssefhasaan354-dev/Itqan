import {
  AnalyticsClient,
  type AnalyticsSummaryData,
  type LessonFunnelRow,
} from "@/features/admin/analytics-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AdminAnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  await requireAdminPageAccess("analytics.read");
  const sp = await searchParams;
  const parsedDays = Number.parseInt(sp.days ?? "30", 10);
  const days = parsedDays === 7 || parsedDays === 90 ? parsedDays : 30;

  const supabase = await createSupabaseServerClient();
  const [summaryRes, funnelRes] = supabase
    ? await Promise.all([
        supabase.rpc("get_admin_analytics_summary", { p_days: days }),
        supabase.rpc("get_admin_lesson_funnel", { p_limit: 15 }),
      ])
    : [{ data: null }, { data: [] }];

  const raw = (summaryRes.data ?? {}) as Record<string, unknown>;
  const summary: AnalyticsSummaryData = {
    windowDays: Number(raw.window_days ?? days),
    totalUsers: Number(raw.total_users ?? 0),
    newSignupsPeriod: Number(raw.new_signups_period ?? 0),
    activeLearnersPeriod: Number(raw.active_learners_period ?? 0),
    activeEnrollments: Number(raw.active_enrollments ?? 0),
    completedLessons: Number(raw.completed_lessons ?? 0),
    certificatesIssued: Number(raw.certificates_issued ?? 0),
    paidOrders: Number(raw.paid_orders ?? 0),
    refundedOrders: Number(raw.refunded_orders ?? 0),
    revenueByCurrency: Array.isArray(raw.revenue_by_currency)
      ? (raw.revenue_by_currency as AnalyticsSummaryData["revenueByCurrency"])
      : [],
    dailySignups: Array.isArray(raw.daily_signups)
      ? (raw.daily_signups as AnalyticsSummaryData["dailySignups"])
      : [],
  };

  const funnel: LessonFunnelRow[] = (funnelRes.data ?? []).map((row) => ({
    lessonId: row.lesson_id,
    lessonTitleAr: row.lesson_title_ar,
    courseTitleAr: row.course_title_ar,
    startedLearners: Number(row.started_learners ?? 0),
    completedLearners: Number(row.completed_learners ?? 0),
    dropoffLearners: Number(row.dropoff_learners ?? 0),
    completionRatePct: Number(row.completion_rate_pct ?? 0),
  }));

  return <AnalyticsClient summary={summary} funnel={funnel} />;
}

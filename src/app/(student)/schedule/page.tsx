import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, ExternalLink, Users } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  formatCairoDateTime,
  formatDaysOfWeekAr,
} from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الجدول الأكاديمي",
};

export default async function StudentSchedulePage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "module_timetable")) {
    notFound();
  }
  if (!ctx) redirect("/login?redirect=/schedule");

  const admin = createSupabaseAdminClient();
  const userId = ctx.effectiveUser.userId;

  const { data: memberships } = await admin
    .from("halaqa_members")
    .select("halaqa_id")
    .eq("user_id", userId)
    .eq("status", "active");

  const halaqaIds = (memberships ?? []).map((m) => m.halaqa_id);
  const [halaqatRes, dueAssignmentsRes, announcementsRes] = await Promise.all([
    halaqaIds.length > 0
      ? admin
          .from("halaqat")
          .select("*")
          .in("id", halaqaIds)
          .is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    admin
      .from("assignments")
      .select("id, title_ar, due_at, halaqa_id, course_id")
      .eq("status", "published")
      .is("deleted_at", null)
      .not("due_at", "is", null)
      .order("due_at", { ascending: true })
      .limit(20),
    admin
      .from("announcements")
      .select("id, title_ar, body_ar, created_at")
      .eq("status", "published")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  const myHalaqat = halaqatRes.data ?? [];
  const dueAssignments = (dueAssignmentsRes.data ?? []).filter(
    (a) =>
      (!a.halaqa_id || halaqaIds.includes(a.halaqa_id)) &&
      (!a.course_id || ctx.effectiveUser.permissions.includes("courses.read"))
  );

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6"
    >
      <div className="space-y-1">
        <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
          <CalendarDays className="h-6 w-6 text-[var(--accent-gold)]" />
          <span>الجدول الأكاديمي (بتوقيت القاهرة)</span>
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          مواعيد حلقاتك الفعالة وروابطها المحمية ومواعيد تسليم الواجبات القادمة.
        </p>
      </div>

      <div className="space-y-4">
        <h2 className="font-display text-lg font-bold">حلقاتي الفعالة</h2>
        {myHalaqat.length === 0 ? (
          <EmptyState
            title="لست مضافاً لحلقة حالياً"
            description="بعد قبول طلب الالتحاق ستظهر مواعيد وروابط حلقاتك هنا."
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {myHalaqat.map((h) => (
              <div
                key={h.id}
                className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[var(--accent-gold)]" />
                  <h3 className="font-display text-base font-bold">
                    {h.title_ar}
                  </h3>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  الأيام: {formatDaysOfWeekAr(h.days_of_week)}
                  {h.start_time_local ? ` · الساعة ${h.start_time_local}` : ""}
                  {h.schedule_ar ? ` (${h.schedule_ar})` : ""}
                </p>
                <div className="flex flex-wrap gap-2">
                  {h.meeting_url && (
                    <a
                      href={h.meeting_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>رابط اللقاء</span>
                    </a>
                  )}
                  {h.group_url && (
                    <a
                      href={h.group_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-gold)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>مجموعة الحلقة</span>
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {dueAssignments.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold">واجبات قادمة</h2>
            <Link
              href="/assignments"
              className="text-xs font-semibold text-[var(--accent-gold)] underline"
            >
              عرض كل الواجبات
            </Link>
          </div>
          <div className="space-y-2">
            {dueAssignments.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-xs"
              >
                <span className="font-semibold">{a.title_ar}</span>
                <span className="text-[var(--text-muted)]">
                  الموعد النهائي: {formatCairoDateTime(a.due_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {(announcementsRes.data ?? []).length > 0 && (
        <div className="space-y-3">
          <h2 className="font-display text-lg font-bold">إعلانات الأكاديمية</h2>
          <div className="space-y-2">
            {(announcementsRes.data ?? []).map((ann) => (
              <article
                key={ann.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs"
              >
                <p className="font-bold text-[var(--text-primary)]">
                  {ann.title_ar}
                </p>
                <p className="mt-1 text-[var(--text-muted)]">{ann.body_ar}</p>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

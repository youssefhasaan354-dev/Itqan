import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import {
  BookOpen,
  CalendarCheck,
  ClipboardList,
  Megaphone,
  Wallet,
} from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { ParentInviteRedeemForm } from "@/features/parent/parent-portal-client";
import { formatCairoDate } from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { formatMinorUnitsEgp } from "@/lib/payments/state-machine";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "بوابة ولي الأمر",
};

export default async function ParentPortalPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_parent_portal")) {
    notFound();
  }
  if (!ctx) redirect("/login?redirect=/parent");

  const admin = createSupabaseAdminClient();
  const parentId = ctx.effectiveUser.userId;

  const { data: links } = await admin
    .from("parent_child_links")
    .select("child_id, approved_at")
    .eq("parent_id", parentId)
    .eq("status", "approved")
    .is("revoked_at", null);

  const childIds = (links ?? []).map((l) => l.child_id);

  const { data: announcements } = await admin
    .from("announcements")
    .select("id, title_ar, body_ar, created_at")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(5);

  const childReports = await Promise.all(
    childIds.map(async (childId) => {
      const [
        profileRes,
        attendanceRes,
        subsRes,
        hifzRes,
        ordersRes,
        invoicesRes,
      ] = await Promise.all([
        admin
          .from("profiles")
          .select("id, full_name, streak_count")
          .eq("id", childId)
          .maybeSingle(),
        admin
          .from("halaqa_attendance")
          .select("session_date, status")
          .eq("user_id", childId)
          .order("session_date", { ascending: false })
          .limit(10),
        admin
          .from("assignment_submissions")
          .select("id, status, score, submitted_at")
          .eq("user_id", childId)
          .order("submitted_at", { ascending: false })
          .limit(10),
        admin
          .from("hifz_assignments")
          .select("id, assignment_type, from_surah, to_surah, status")
          .eq("student_id", childId)
          .is("deleted_at", null)
          .limit(10),
        admin
          .from("orders")
          .select("id, total_cents, currency, status, created_at")
          .eq("user_id", childId)
          .order("created_at", { ascending: false })
          .limit(10),
        admin
          .from("student_fee_invoices")
          .select("amount_cents, discount_cents, paid_cents, status")
          .eq("user_id", childId)
          .is("deleted_at", null),
      ]);

      const pendingOrdersCents = (ordersRes.data ?? [])
        .filter((o) => o.status === "pending" || o.status === "created")
        .reduce((sum, o) => sum + o.total_cents, 0);
      const pendingFeesCents =
        pendingOrdersCents +
        (invoicesRes.data ?? [])
          .filter((i) => i.status !== "paid" && i.status !== "waived")
          .reduce(
            (sum, i) =>
              sum +
              Math.max(0, i.amount_cents - i.discount_cents - i.paid_cents),
            0
          );

      return {
        childId,
        name: profileRes.data?.full_name || "طالب مرتبط",
        streak: profileRes.data?.streak_count ?? 0,
        attendance: attendanceRes.data ?? [],
        submissions: subsRes.data ?? [],
        hifz: hifzRes.data ?? [],
        orders: ordersRes.data ?? [],
        pendingFeesCents,
      };
    })
  );

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-5xl space-y-8 px-4 py-10 sm:px-6"
    >
      <div className="space-y-1">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          بوابة ولي الأمر (عرض للقراءة فقط)
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          تابع حضور أبنائك وواجباتهم وتقدمهم في الحفظ والإعلانات والرصيد المالي
          بعد الربط المعتمد من الإدارة أو رمز الدعوة أحادي الاستخدام.
        </p>
      </div>

      <ParentInviteRedeemForm />

      {childReports.length === 0 ? (
        <EmptyState
          title="لا يوجد طلاب مرتبطون بحسابك حالياً"
          description="أدخل رمز الدعوة الذي أرسلته الإدارة أعلاه، أو تواصل مع إدارة الأكاديمية لاعتماد الربط."
        />
      ) : (
        <div className="space-y-6">
          {childReports.map((child) => {
            const presentCount = child.attendance.filter(
              (a) => a.status === "present"
            ).length;
            return (
              <article
                key={child.childId}
                className="space-y-5 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                  <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                    {child.name}
                  </h2>
                  <span className="rounded-full bg-[var(--bg-muted)] px-3 py-1 text-xs font-medium">
                    للقراءة فقط · استمرارية: {child.streak} يوم
                  </span>
                </div>

                <div className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <p className="flex items-center gap-1.5 font-bold text-[var(--accent-gold)]">
                      <CalendarCheck className="h-4 w-4" />
                      <span>الحضور الأخير</span>
                    </p>
                    <p className="mt-2 text-lg font-bold">
                      {presentCount} / {child.attendance.length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <p className="flex items-center gap-1.5 font-bold text-[var(--accent-gold)]">
                      <ClipboardList className="h-4 w-4" />
                      <span>الواجبات المسلّمة</span>
                    </p>
                    <p className="mt-2 text-lg font-bold">
                      {child.submissions.length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <p className="flex items-center gap-1.5 font-bold text-[var(--accent-gold)]">
                      <BookOpen className="h-4 w-4" />
                      <span>مقررات الحفظ</span>
                    </p>
                    <p className="mt-2 text-lg font-bold">
                      {child.hifz.length}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <p className="flex items-center gap-1.5 font-bold text-[var(--accent-gold)]">
                      <Wallet className="h-4 w-4" />
                      <span>رصيد مستحق</span>
                    </p>
                    <p className="mt-2 text-lg font-bold">
                      {formatMinorUnitsEgp(child.pendingFeesCents)}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {(announcements ?? []).length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display flex items-center gap-2 text-lg font-bold">
            <Megaphone className="h-5 w-5 text-[var(--accent-gold)]" />
            <span>إعلانات الأكاديمية</span>
          </h2>
          <div className="space-y-2">
            {(announcements ?? []).map((ann) => (
              <div
                key={ann.id}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs"
              >
                <p className="font-bold">{ann.title_ar}</p>
                <p className="mt-1 text-[var(--text-muted)]">{ann.body_ar}</p>
                <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                  {formatCairoDate(ann.created_at)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}

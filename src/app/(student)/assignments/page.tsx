import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ClipboardList, ExternalLink } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { AssignmentSubmitForm } from "@/features/academy/academy-student-clients";
import { formatCairoDateTime } from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الواجبات والمتابعة",
};

export default async function StudentAssignmentsPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "module_assignments")) {
    notFound();
  }
  if (!ctx) redirect("/login?redirect=/assignments");

  const admin = createSupabaseAdminClient();
  const userId = ctx.effectiveUser.userId;

  const [enrRes, memRes, allAssignRes, subsRes] = await Promise.all([
    admin
      .from("enrollments")
      .select("course_id")
      .eq("user_id", userId)
      .eq("status", "active")
      .is("deleted_at", null),
    admin
      .from("halaqa_members")
      .select("halaqa_id")
      .eq("user_id", userId)
      .eq("status", "active"),
    admin
      .from("assignments")
      .select("*")
      .eq("status", "published")
      .is("deleted_at", null)
      .order("due_at", { ascending: true }),
    admin.from("assignment_submissions").select("*").eq("user_id", userId),
  ]);

  const myCourseIds = new Set((enrRes.data ?? []).map((e) => e.course_id));
  const myHalaqaIds = new Set((memRes.data ?? []).map((m) => m.halaqa_id));
  const subMap = new Map((subsRes.data ?? []).map((s) => [s.assignment_id, s]));

  const assignments = (allAssignRes.data ?? []).filter(
    (a) =>
      (!a.course_id && !a.halaqa_id) ||
      (a.course_id && myCourseIds.has(a.course_id)) ||
      (a.halaqa_id && myHalaqaIds.has(a.halaqa_id))
  );

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6"
    >
      <div className="space-y-1">
        <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
          <ClipboardList className="h-6 w-6 text-[var(--accent-gold)]" />
          <span>الواجبات والمتابعة</span>
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          سلّم واجباتك كنص أو رابط خارجي آمن فقط، وتابع درجاتك وملاحظات المعلم
          الخاصة بك.
        </p>
      </div>

      {assignments.length === 0 ? (
        <EmptyState
          title="لا توجد واجبات مطلوبة حالياً"
          description="ستظهر الواجبات المنشورة لدوراتك وحلقاتك هنا."
        />
      ) : (
        <div className="space-y-4">
          {assignments.map((a) => {
            const sub = subMap.get(a.id);
            return (
              <article
                key={a.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold">
                      {a.title_ar}
                    </h2>
                    {a.due_at && (
                      <p className="text-xs text-[var(--text-muted)]">
                        التسليم قبل: {formatCairoDateTime(a.due_at)}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full bg-[var(--bg-muted)] px-3 py-1 text-[11px] font-semibold">
                    {sub?.status === "graded"
                      ? `تم التقييم: ${sub.score ?? "—"}/${a.max_score}`
                      : sub?.status === "submitted"
                        ? "تم التسليم (بانتظار التقييم)"
                        : sub?.status === "resubmit"
                          ? "مطلوب إعادة تسليم"
                          : "قيد الانتظار"}
                  </span>
                </div>

                {a.description_ar && (
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    {a.description_ar}
                  </p>
                )}

                {a.attachment_url && (
                  <a
                    href={a.attachment_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-gold)] underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>مرفق الواجب</span>
                  </a>
                )}

                {sub?.teacher_note && (
                  <div className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-3 text-xs">
                    <span className="font-bold text-[var(--accent-gold)]">
                      ملاحظة المعلم:
                    </span>{" "}
                    {sub.teacher_note}
                  </div>
                )}

                <AssignmentSubmitForm
                  assignmentId={a.id}
                  initialText={sub?.submission_text ?? ""}
                  initialUrl={sub?.submission_url ?? ""}
                />
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

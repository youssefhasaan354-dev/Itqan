import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { BookMarked } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { PlanCheckToggle } from "@/features/extensions/extensions-clients";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "خطة الحفظ والورد اليومي",
};

export default async function MemorisationPlanPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "module_memorisation_plan")) {
    notFound();
  }
  if (!ctx) redirect("/login?redirect=/plan");

  const admin = createSupabaseAdminClient();
  const { data: plans } = await admin
    .from("student_memorisation_plans")
    .select("*")
    .eq("student_id", ctx.effectiveUser.userId)
    .order("plan_date", { ascending: false })
    .limit(14);

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6"
    >
      <div className="space-y-1">
        <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
          <BookMarked className="h-6 w-6 text-[var(--accent-gold)]" />
          <span>خطة الحفظ والورد اليومي</span>
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          تُكمِّل خطط الحفظ والختمة الموجودة: علّم على ما أنجزته يومياً من الجديد
          والمراجعة والورد وتابع ملاحظات معلمك.
        </p>
      </div>

      {!plans || plans.length === 0 ? (
        <EmptyState
          title="لا توجد خطة مسندة لك بعد"
          description="ستظهر خطتك اليومية هنا فور إسنادها من معلمك."
        />
      ) : (
        <div className="space-y-4">
          {plans.map((p) => (
            <article
              key={p.id}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <p className="font-display text-base font-bold text-[var(--accent-gold)]">
                خطة يوم {p.plan_date}
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <PlanCheckToggle
                  planId={p.id}
                  field="new_hifz_done"
                  label={`الجديد: ${p.new_hifz_target || "غير محدد"}`}
                  checked={p.new_hifz_done}
                />
                <PlanCheckToggle
                  planId={p.id}
                  field="review_done"
                  label={`المراجعة: ${p.review_target || "غير محدد"}`}
                  checked={p.review_done}
                />
                <PlanCheckToggle
                  planId={p.id}
                  field="daily_wird_done"
                  label={`الورد اليومي: ${p.daily_wird_target || "غير محدد"}`}
                  checked={p.daily_wird_done}
                />
              </div>
              {p.teacher_note && (
                <p className="rounded-xl bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-muted)]">
                  <strong>ملاحظة المعلم:</strong> {p.teacher_note}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

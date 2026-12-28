import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Compass } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "اختبار تحديد المستوى",
};

export default async function PlacementTestPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_placement_test")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data: myResults } = ctx
    ? await admin
        .from("placement_results")
        .select("*")
        .eq("user_id", ctx.effectiveUser.userId)
        .order("created_at", { ascending: false })
        .limit(5)
    : { data: [] };

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <Compass className="mx-auto h-10 w-10 text-[var(--accent-gold)]" />
        <h1 className="font-display text-3xl font-bold">
          اختبار تحديد المستوى
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          يعتمد تحديد المستوى على نظام الاختبارات القائم لاقتراح المستوى والحلقة
          الأنسب لك، ثم تعتمده إدارة الأكاديمية نهائياً.
        </p>
      </div>

      {!ctx ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center text-sm">
          <p className="text-[var(--text-muted)]">
            سجّل دخولك لبدء أو متابعة نتيجة تحديد المستوى.
          </p>
          <Link
            href="/login?redirect=/placement"
            className="mt-4 inline-block rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            تسجيل الدخول
          </Link>
        </div>
      ) : (myResults ?? []).length === 0 ? (
        <EmptyState
          title="لا توجد نتائج تحديد مستوى مسجلة بعد"
          description="تواصل مع الإدارة لربطك باختبار تحديد المستوى المتاح أو أرسل طلب التحاق عبر /admissions."
        />
      ) : (
        <div className="space-y-3">
          {(myResults ?? []).map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 text-sm"
            >
              <p className="font-bold">
                المستوى المقترح: {r.suggested_level} (
                {Number(r.score_percentage)}%)
              </p>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                الحالة:{" "}
                {r.status === "confirmed"
                  ? `معتمد نهائياً (${r.confirmed_level ?? r.suggested_level})`
                  : "بانتظار مراجعة واعتماد الإدارة"}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Trophy } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { formatCairoDate } from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المسابقات القرآنية",
};

export default async function CompetitionsPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_competitions")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const [compsRes, myResultsRes] = await Promise.all([
    admin
      .from("competitions")
      .select("*")
      .eq("status", "published")
      .is("deleted_at", null)
      .order("starts_at", { ascending: false }),
    ctx
      ? admin
          .from("competition_results")
          .select("*")
          .eq("user_id", ctx.effectiveUser.userId)
      : Promise.resolve({ data: [] }),
  ]);

  const comps = compsRes.data ?? [];
  const myResults = myResultsRes.data ?? [];

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-5xl space-y-8 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <Trophy className="mx-auto h-10 w-10 text-[var(--accent-gold)]" />
        <h1 className="font-display text-3xl font-bold">المسابقات القرآنية</h1>
        <p className="text-sm text-[var(--text-muted)]">
          حفاظاً على خصوصية المتسابقين، تظهر النتيجة لصاحبها والإدارة فقط دون أي
          ترتيب تنافسي عام.
        </p>
      </div>

      {comps.length === 0 ? (
        <EmptyState
          title="لا توجد مسابقات معلنة حالياً"
          description="ستظهر تفاصيل المسابقات القادمة هنا فور نشرها."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {comps.map((c) => (
            <article
              key={c.id}
              className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <h2 className="font-display text-lg font-bold">{c.title_ar}</h2>
              <p className="text-xs text-[var(--accent-gold)]">
                تبدأ في: {formatCairoDate(c.starts_at)}
              </p>
              {c.description_ar && (
                <p className="text-xs text-[var(--text-muted)]">
                  {c.description_ar}
                </p>
              )}
              {c.rules_ar && (
                <p className="rounded-xl bg-[var(--bg-primary)] p-3 text-xs">
                  {c.rules_ar}
                </p>
              )}
            </article>
          ))}
        </div>
      )}

      {myResults.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold">نتائجي الخاصة</h2>
          {myResults.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 text-xs"
            >
              <p className="font-bold">{r.result_label_ar}</p>
              {r.notes_ar && (
                <p className="mt-1 text-[var(--text-muted)]">{r.notes_ar}</p>
              )}
            </div>
          ))}
        </section>
      )}
    </section>
  );
}

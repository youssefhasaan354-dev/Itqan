import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "الأسئلة الشائعة",
  description: "إجابات واضحة حول الدراسة والتسجيل والشهادات.",
};

export const dynamic = "force-dynamic";

export default async function FaqPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_faq")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("faqs")
    .select("id, question_ar, answer_ar, category")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  const faqs = data ?? [];
  const categories = Array.from(new Set(faqs.map((f) => f.category || "عام")));

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          الأسئلة الشائعة
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          إجابات معتمدة على أبرز الاستفسارات حول نظام التعلّم والمنصة.
        </p>
      </header>

      {faqs.length === 0 ? (
        <EmptyState
          title="لا توجد أسئلة منشورة بعد"
          description="ستظهر الأسئلة الشائعة فور اعتمادها ونشرها من إدارة المحتوى."
        />
      ) : (
        <div className="space-y-8">
          {categories.map((cat) => {
            const catItems = faqs.filter((f) => (f.category || "عام") === cat);
            if (catItems.length === 0) return null;
            return (
              <section key={cat} className="space-y-3">
                <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                  {cat}
                </h2>
                <div className="space-y-3">
                  {catItems.map((faq) => (
                    <details
                      key={faq.id}
                      className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                    >
                      <summary className="font-display cursor-pointer text-base font-bold text-[var(--text-primary)]">
                        {faq.question_ar}
                      </summary>
                      <p className="mt-3 text-sm leading-relaxed whitespace-pre-line text-[var(--text-secondary)]">
                        {faq.answer_ar}
                      </p>
                    </details>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

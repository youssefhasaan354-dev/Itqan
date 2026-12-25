import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "الباقات والأسعار",
  description: "باقات الاشتراك المتاحة ومسارات التعلّم.",
};

export const dynamic = "force-dynamic";

const PERIOD_LABELS: Record<string, string> = {
  monthly: "شهرياً",
  yearly: "سنوياً",
  one_time: "دفعة واحدة",
};

export default async function PricingPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_pricing")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin
    .from("pricing_plans")
    .select("*")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  const plans = data ?? [];

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <header className="space-y-2 text-center">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          الباقات والأسعار
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          الباقات المعتمدة حالياً في {siteConfig.platformNameAr}.
        </p>
      </header>

      {plans.length === 0 ? (
        <EmptyState
          title="لا توجد باقات منشورة حالياً"
          description="يمكنك استعراض الدورات المتاحة مباشرة والالتحاق بها."
          action={
            <Link
              href="/courses"
              className="inline-flex rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              تصفح الدورات
            </Link>
          }
        />
      ) : (
        <div className="grid gap-6 md:grid-cols-3">
          {plans.map((plan) => {
            const features = Array.isArray(plan.features)
              ? plan.features.filter((f): f is string => typeof f === "string")
              : [];
            const majorPrice = Math.round(plan.price_cents / 100);

            return (
              <article
                key={plan.id}
                className={`flex flex-col justify-between space-y-6 rounded-3xl border p-6 shadow-sm ${
                  plan.is_highlighted
                    ? "border-2 border-[var(--border-gold)] bg-[var(--bg-secondary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                }`}
              >
                <div className="space-y-4">
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                      {plan.name_ar}
                    </h2>
                    {plan.description_ar && (
                      <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                        {plan.description_ar}
                      </p>
                    )}
                  </div>

                  <p className="font-display text-3xl font-bold text-[var(--accent-gold)]">
                    {majorPrice === 0
                      ? "مجانية"
                      : `${formatDigits(majorPrice, siteConfig.numeralStyle)} ${plan.currency}`}
                    <span className="ms-2 text-xs font-normal text-[var(--text-muted)]">
                      /{" "}
                      {PERIOD_LABELS[plan.billing_period] ??
                        plan.billing_period}
                    </span>
                  </p>

                  {features.length > 0 && (
                    <ul className="space-y-2 text-xs text-[var(--text-secondary)]">
                      {features.map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <Check
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-gold)]"
                            aria-hidden="true"
                          />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <Link
                  href="/courses"
                  className="block rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-center text-xs font-semibold text-[var(--accent-primary-fg)]"
                >
                  استعراض الدورات
                </Link>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

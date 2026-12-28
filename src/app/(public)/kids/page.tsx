import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ExternalLink, Sparkles } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getExternalProviderLabelAr } from "@/lib/links/external-links";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ركن الأطفال",
};

export default async function KidsCornerPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_kids_corner")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data: items } = await admin
    .from("kids_resources")
    .select("*")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <Sparkles className="mx-auto h-10 w-10 text-[var(--accent-gold)]" />
        <h1 className="font-display text-3xl font-bold">ركن الأطفال</h1>
        <p className="text-sm text-[var(--text-muted)]">
          روابط خارجية مختارة ومراجعة من إدارة الأكاديمية — بدون حسابات أطفال،
          وبدون تعليقات، وبدون إعلانات.
        </p>
      </div>

      {!items || items.length === 0 ? (
        <EmptyState
          title="لا توجد روابط منشورة في ركن الأطفال حالياً"
          description="تختار الإدارة المواد المناسبة بعناية وتنشرها هنا تباعاً."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between gap-3 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="space-y-2">
                <span className="inline-block rounded-full bg-[var(--bg-muted)] px-3 py-0.5 text-[11px]">
                  العمر المناسب: {item.age_group}
                </span>
                <h2 className="font-display text-lg font-bold">
                  {item.title_ar}
                </h2>
                {item.description_ar && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {item.description_ar}
                  </p>
                )}
              </div>
              <a
                href={item.external_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>فتح عبر {getExternalProviderLabelAr(item.provider)}</span>
              </a>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

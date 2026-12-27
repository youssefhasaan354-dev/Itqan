import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { AdmissionsForm } from "@/features/academy/admissions-form";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الالتحاق والتقديم",
};

export default async function AdmissionsPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_admissions")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data: tracks } = await admin
    .from("tracks")
    .select("slug, title_ar")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          بوابة الالتحاق والتقديم
        </h1>
        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          أرسل طلبك المبدئي لتحديد موعد اختبار تحديد المستوى (عبر رابط خارجي
          آمن) ثم الانضمام للحلقات المناسبة لك.
        </p>
      </div>
      <AdmissionsForm
        tracks={(tracks ?? []).map((t) => ({
          slug: t.slug,
          titleAr: t.title_ar,
        }))}
      />
    </section>
  );
}

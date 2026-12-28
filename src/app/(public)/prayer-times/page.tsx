import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { PrayerTimesClient } from "@/features/prayer/prayer-times-client";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "مواقيت الصلاة والتاريخ الهجري",
};

export default async function PrayerTimesPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_prayer_times")) {
    notFound();
  }

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-5xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          مواقيت الصلاة والتاريخ الهجري
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          حساب محلي فوري على جهازك وفق طريقة الهيئة المصرية العامة للمساحة
          (يمكنك تغيير المدينة أو طريقة الحساب).
        </p>
      </div>
      <PrayerTimesClient />
    </section>
  );
}

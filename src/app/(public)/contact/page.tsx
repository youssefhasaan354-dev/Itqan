import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { ContactForm } from "@/features/account/contact-form";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "تواصل معنا",
  description: "تواصل مباشرة مع فريق الأكاديمية للاستفسارات والتسجيل.",
};

export const dynamic = "force-dynamic";

export default async function ContactPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_contact")) {
    notFound();
  }

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      <header className="space-y-2 text-center">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          تواصل معنا
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          نرحب باستفساراتكم وملاحظاتكم عبر النموذج التالي.
        </p>
      </header>

      <ContactForm />
    </div>
  );
}

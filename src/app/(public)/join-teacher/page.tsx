import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GraduationCap } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { JoinTeacherForm } from "@/features/extensions/extensions-clients";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "انضم كمعلم",
};

export default async function JoinTeacherPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_join_teacher")) {
    notFound();
  }

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <GraduationCap className="mx-auto h-10 w-10 text-[var(--accent-gold)]" />
        <h1 className="font-display text-3xl font-bold">انضم كمعلم</h1>
        <p className="text-sm text-[var(--text-muted)]">
          تتم مراجعة كل طلب من إدارة الأكاديمية يدوياً، ولا تُمنح أي صلاحية معلم
          إلا بعد القبول والموافقة الرسمية.
        </p>
      </div>
      <JoinTeacherForm />
    </section>
  );
}

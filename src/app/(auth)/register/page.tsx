import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isSupabaseConfigured } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = {
  title: "إنشاء حساب جديد",
};

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_auth")) {
    notFound();
  }

  return (
    <section className="flex min-h-[72dvh] items-center justify-center px-4 py-12">
      <RegisterForm supabaseReady={isSupabaseConfigured()} />
    </section>
  );
}

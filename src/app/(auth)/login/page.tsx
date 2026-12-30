import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { GeometricPattern } from "@/components/shared/geometric-pattern";
import { isSupabaseConfigured } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { LoginForm } from "./login-form";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "تسجيل الدخول",
    description:
      "تسجيل الدخول إلى منصة أثر القرآن لمتابعة الدورات التعليمية المسجلة والمصحف الشريف.",
  };
}

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const params = await searchParams;
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_auth")) {
    notFound();
  }

  return (
    <section className="relative flex min-h-[72dvh] items-center justify-center overflow-hidden px-4 py-12">
      <GeometricPattern className="pointer-events-none absolute h-[460px] w-[460px] opacity-65" />
      <div className="relative z-10 flex w-full flex-col items-center gap-5">
        <BrandLogo siteConfig={siteConfig} size="lg" />
        <LoginForm
          redirectTo={params.redirect}
          supabaseReady={isSupabaseConfigured()}
          googleOAuthEnabled={siteConfig.googleOAuthEnabled}
        />
      </div>
    </section>
  );
}

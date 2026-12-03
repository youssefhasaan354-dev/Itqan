import type { Metadata } from "next";
import { isSupabaseConfigured } from "@/config/env";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { LoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "تسجيل الدخول",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const params = await searchParams;
  const siteConfig = await getSiteConfig();

  return (
    <section className="flex min-h-[72dvh] items-center justify-center px-4 py-12">
      <LoginForm
        redirectTo={params.redirect}
        supabaseReady={isSupabaseConfigured()}
        googleOAuthEnabled={siteConfig.googleOAuthEnabled}
      />
    </section>
  );
}

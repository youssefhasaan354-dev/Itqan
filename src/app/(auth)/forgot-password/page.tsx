import type { Metadata } from "next";
import { isSupabaseConfigured } from "@/config/env";
import { ForgotPasswordForm } from "./forgot-form";

export const metadata: Metadata = {
  title: "استعادة كلمة المرور",
};

export default function ForgotPasswordPage() {
  return (
    <section className="flex min-h-[72dvh] items-center justify-center px-4 py-12">
      <ForgotPasswordForm supabaseReady={isSupabaseConfigured()} />
    </section>
  );
}

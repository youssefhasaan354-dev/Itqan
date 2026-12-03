import type { Metadata } from "next";
import { isSupabaseConfigured } from "@/config/env";
import { ResetPasswordForm } from "./reset-form";

export const metadata: Metadata = {
  title: "تعيين كلمة مرور جديدة",
};

export default function ResetPasswordPage() {
  return (
    <section className="flex min-h-[72dvh] items-center justify-center px-4 py-12">
      <ResetPasswordForm supabaseReady={isSupabaseConfigured()} />
    </section>
  );
}

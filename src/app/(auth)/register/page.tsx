import type { Metadata } from "next";
import { isSupabaseConfigured } from "@/config/env";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = {
  title: "إنشاء حساب جديد",
};

export default function RegisterPage() {
  return (
    <section className="flex min-h-[72dvh] items-center justify-center px-4 py-12">
      <RegisterForm supabaseReady={isSupabaseConfigured()} />
    </section>
  );
}

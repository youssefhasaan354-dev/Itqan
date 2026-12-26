import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, MailX } from "lucide-react";
import { isDatabaseEnvReady } from "@/config/public-env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "إلغاء الاشتراك في رسائل التذكير",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const cleanToken = (token ?? "").trim();
  const validFormat = /^[a-f0-9]{20,128}$/i.test(cleanToken);

  let unsubscribed = false;
  if (validFormat && isDatabaseEnvReady()) {
    const admin = createSupabaseAdminClient();
    const { data } = await admin
      .from("profiles")
      .update({ email_opt_in_reminders: false })
      .eq("email_unsubscribe_token", cleanToken)
      .is("deleted_at", null)
      .select("id")
      .maybeSingle();

    unsubscribed = Boolean(data?.id);
  }

  return (
    <main
      dir="rtl"
      className="mx-auto flex min-h-[65dvh] max-w-xl items-center justify-center px-4 py-16"
    >
      <div className="w-full space-y-5 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]">
          {unsubscribed ? (
            <CheckCircle2
              className="h-7 w-7 text-emerald-600"
              aria-hidden="true"
            />
          ) : (
            <MailX className="h-7 w-7" aria-hidden="true" />
          )}
        </div>

        <h1 className="font-display text-xl font-bold text-[var(--text-primary)]">
          {unsubscribed
            ? "تم إلغاء الاشتراك في رسائل التذكير"
            : "تعذر تأكيد رابط إلغاء الاشتراك"}
        </h1>

        <p className="text-sm leading-relaxed text-[var(--text-muted)]">
          {unsubscribed
            ? "لن تصلك رسائل التذكير اليومية بالورد أو الحلقات على بريدك الإلكتروني، مع بقاء الإشعارات الأساسية المهمة لحسابك. يمكنك إعادة التفعيل متى شئت من صفحة الملف الشخصي."
            : "قد يكون الرابط غير مكتمل أو منتهي الصلاحية. يمكنك تعديل تفضيلات البريد الإلكتروني مباشرة من صفحة ملفك الشخصي."}
        </p>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center rounded-full bg-[var(--accent-primary)] px-6 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            العودة للرئيسية
          </Link>
          <Link
            href="/profile"
            className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--border-gold)] px-6 text-xs font-semibold text-[var(--text-primary)]"
          >
            الملف الشخصي
          </Link>
        </div>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ShieldCheck, ShieldX } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { formatCairoDate } from "@/lib/academy/timezone";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "التحقق من إجازة",
};

export default async function IjazahVerifyPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, { code }, h] = await Promise.all([
    getSiteConfig(),
    params,
    headers(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_ijazah")) {
    notFound();
  }

  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    "unknown";
  const rl = await consumeRateLimit({
    bucketKey: `ijazah-verify:${ip}`,
    limit: 30,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return (
      <section dir="rtl" className="mx-auto max-w-xl px-4 py-16 text-center">
        <p className="text-sm text-amber-700">
          تم تجاوز حد التحقق المؤقت. يُرجى المحاولة بعد دقائق.
        </p>
      </section>
    );
  }

  const cleanCode = code.trim().toUpperCase();
  const admin = createSupabaseAdminClient();
  const { data: rec } = await admin
    .from("ijazah_records")
    .select(
      "verification_code, student_name_snapshot, hide_student_name, riwaya_label_ar, issuer_name_ar, issued_at, revoked_at"
    )
    .eq("verification_code", cleanCode)
    .maybeSingle();

  const valid = Boolean(rec && !rec.revoked_at);

  return (
    <section dir="rtl" className="mx-auto max-w-xl px-4 py-16">
      <div className="space-y-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 text-center">
        {valid ? (
          <ShieldCheck className="mx-auto h-12 w-12 text-[var(--status-success-text)]" />
        ) : (
          <ShieldX className="mx-auto h-12 w-12 text-red-600" />
        )}
        <h1 className="font-display text-2xl font-bold">
          {valid ? "إجازة موثّقة وصالحة" : "رمز التحقق غير صالح أو ملغى"}
        </h1>
        {rec && (
          <dl className="space-y-2 border-t border-[var(--border-subtle)] pt-4 text-sm">
            <div>
              <dt className="text-xs text-[var(--text-muted)]">الاسم</dt>
              <dd className="font-bold">
                {rec.hide_student_name
                  ? "محجوب بناءً على رغبة المجاز"
                  : rec.student_name_snapshot}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">الرواية</dt>
              <dd className="font-semibold">{rec.riwaya_label_ar}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                الجهة المانحة
              </dt>
              <dd>{rec.issuer_name_ar}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--text-muted)]">
                تاريخ الإصدار
              </dt>
              <dd>{formatCairoDate(rec.issued_at)}</dd>
            </div>
          </dl>
        )}
      </div>
    </section>
  );
}

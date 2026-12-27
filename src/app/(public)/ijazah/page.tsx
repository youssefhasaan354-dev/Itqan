import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { IjazahRequestForm } from "@/features/academy/academy-student-clients";
import { formatCairoDate } from "@/lib/academy/timezone";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الإجازة والسند",
};

export default async function IjazahPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_ijazah")) {
    notFound();
  }

  let myRequests: Array<{
    id: string;
    riwaya_label_ar: string;
    status: string;
    created_at: string;
  }> = [];
  let myRecords: Array<{
    id: string;
    verification_code: string;
    riwaya_label_ar: string;
    issued_at: string;
    revoked_at: string | null;
  }> = [];

  if (ctx) {
    const admin = createSupabaseAdminClient();
    const [reqRes, recRes] = await Promise.all([
      admin
        .from("ijazah_requests")
        .select("id, riwaya_label_ar, status, created_at")
        .eq("user_id", ctx.effectiveUser.userId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      admin
        .from("ijazah_records")
        .select("id, verification_code, riwaya_label_ar, issued_at, revoked_at")
        .eq("user_id", ctx.effectiveUser.userId)
        .order("issued_at", { ascending: false }),
    ]);
    myRequests = reqRes.data ?? [];
    myRecords = recRes.data ?? [];
  }

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-[var(--accent-gold)]" />
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          الإجازة والتحقق الرسمي
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          تتم مراجعة طلبات الإجازة وإصدارها من قِبل شيوخ ومعلمين مجازين بعد
          استيفاء شروط العرض البشري الكامل فقط.
        </p>
      </div>

      {ctx ? (
        <div className="space-y-6">
          <IjazahRequestForm />

          {myRecords.length > 0 && (
            <div className="space-y-3">
              <h2 className="font-display text-lg font-bold">
                إجازاتي الصادرة
              </h2>
              {myRecords.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 text-xs"
                >
                  <div>
                    <p className="font-bold">{r.riwaya_label_ar}</p>
                    <p className="text-[var(--text-muted)]">
                      تاريخ الإصدار: {formatCairoDate(r.issued_at)} · رمز
                      التحقق:{" "}
                      <span className="font-mono">{r.verification_code}</span>
                    </p>
                  </div>
                  <Link
                    href={`/ijazah/${r.verification_code}`}
                    className="rounded-xl border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
                  >
                    صفحة التحقق
                  </Link>
                </div>
              ))}
            </div>
          )}

          {myRequests.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-display text-lg font-bold">حالة طلباتي</h2>
              {myRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 text-xs"
                >
                  <span className="font-semibold">{req.riwaya_label_ar}</span>
                  <span className="text-[var(--text-muted)]">
                    {req.status} · {formatCairoDate(req.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center text-sm">
          <p className="text-[var(--text-muted)]">
            سجّل دخولك لتقديم طلب إجازة أو متابعة حالة طلباتك.
          </p>
          <Link
            href="/login?redirect=/ijazah"
            className="mt-4 inline-block rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            تسجيل الدخول
          </Link>
        </div>
      )}
    </section>
  );
}

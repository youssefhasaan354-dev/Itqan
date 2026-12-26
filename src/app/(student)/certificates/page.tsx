import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Award, Download, ExternalLink, ShieldCheck } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { CopyCodeButton } from "@/features/account/copy-code-button";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "شهاداتي",
};

export const dynamic = "force-dynamic";

export default async function StudentCertificatesPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_student_certificates")) {
    notFound();
  }
  if (!ctx) {
    redirect("/login?redirect=/certificates");
  }

  const admin = createSupabaseAdminClient();
  const { data: certs } = await admin
    .from("certificates")
    .select(
      "id, verification_code, course_title_snapshot, student_name_snapshot, hide_student_name, issued_at"
    )
    .eq("user_id", ctx.effectiveUser.userId)
    .is("revoked_at", null)
    .order("issued_at", { ascending: false });

  const list = certs ?? [];

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
            <Award
              className="h-6 w-6 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>شهاداتي المعتمدة ({list.length})</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            تُصدر الشهادات تلقائياً عند إتمام كافة دروس واختبارات الدورة بنجاح.
          </p>
        </div>

        <Link
          href="/dashboard"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium"
        >
          العودة للوحة الطالب
        </Link>
      </header>

      {list.length === 0 ? (
        <EmptyState
          title="لا توجد شهادات صادرة بعد"
          description="أكمل متطلبات إحدى دوراتك لتصدر لك الشهادة الإلكترونية الموثَّقة."
          action={
            <Link
              href="/courses"
              className="inline-flex rounded-full bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              استعراض الدورات
            </Link>
          }
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {list.map((c) => (
            <article
              key={c.id}
              className="space-y-4 rounded-3xl border-2 border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[var(--accent-gold)]">
                    {siteConfig.platformNameAr}
                  </p>
                  <h2 className="font-display mt-1 text-xl font-bold text-[var(--text-primary)]">
                    {c.course_title_snapshot}
                  </h2>
                </div>
                <ShieldCheck
                  className="h-6 w-6 shrink-0 text-emerald-600"
                  aria-hidden="true"
                />
              </div>

              <div className="space-y-1 text-xs text-[var(--text-secondary)]">
                <p>
                  <strong>الاسم المسجَّل:</strong> {c.student_name_snapshot}
                </p>
                <p>
                  <strong>تاريخ الإصدار:</strong>{" "}
                  {new Date(c.issued_at).toLocaleDateString("ar-EG")}
                </p>
                <p>
                  <strong>الخصوصية:</strong>{" "}
                  {c.hide_student_name
                    ? "مخفي في صفحة التحقق العامة"
                    : "ظاهر في صفحة التحقق العامة"}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs">
                <span dir="ltr" className="font-mono font-semibold">
                  {c.verification_code}
                </span>
                <CopyCodeButton
                  code={c.verification_code}
                  verifyPath={`/certificates/${c.verification_code}`}
                />
              </div>

              <div className="flex flex-wrap gap-2 print:hidden">
                <a
                  href={`/api/certificates/${c.verification_code}/pdf`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تحميل PDF المعتمد</span>
                </a>
                <Link
                  href={`/certificates/${c.verification_code}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
                >
                  <span>صفحة التحقق والطباعة</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

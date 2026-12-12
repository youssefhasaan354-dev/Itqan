import type { Metadata } from "next";
import Link from "next/link";
import { Award, CheckCircle2, XCircle } from "lucide-react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "التحقق من الشهادة",
  description: "التحقق الإلكتروني الفوري من شهادات إتمام الدورات.",
};

export const dynamic = "force-dynamic";

interface CertificateVerifyResult {
  found?: boolean;
  verification_code?: string;
  student_name_snapshot?: string;
  course_title_snapshot?: string;
  issued_at?: string;
  revoked_at?: string | null;
  is_revoked?: boolean;
}

export default async function CertificateVerificationPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const admin = createSupabaseAdminClient();
  const [{ data }, siteConfig] = await Promise.all([
    admin.rpc("verify_certificate_by_code", {
      p_code: code,
    }),
    getSiteConfig(),
  ]);

  const cert = (data ?? {}) as CertificateVerifyResult;

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6"
    >
      {!cert.found ? (
        <div className="space-y-4 rounded-3xl border border-red-500/30 bg-[var(--bg-elevated)] p-8">
          <XCircle
            className="mx-auto h-10 w-10 text-red-500"
            aria-hidden="true"
          />
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            تعذر العثور على الشهادة
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            رمز التحقق <span className="font-mono">{code}</span> غير مسجّل في{" "}
            {siteConfig.platformNameAr}.
          </p>
          <Link
            href="/courses"
            className="inline-block rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            استعراض الدورات
          </Link>
        </div>
      ) : (
        <div className="space-y-5 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8 shadow-sm">
          <Award
            className="mx-auto h-12 w-12 text-[var(--accent-gold)]"
            aria-hidden="true"
          />

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-1 text-xs font-semibold text-[var(--status-success-text)]">
            {cert.is_revoked ? (
              <span className="text-red-600">شهادة ملغاة</span>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>شهادة إتمام معتمدة من {siteConfig.platformNameAr}</span>
              </>
            )}
          </div>

          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {cert.student_name_snapshot}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            أتمّ بنجاح جميع متطلبات الدورة:
          </p>
          <p className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {cert.course_title_snapshot}
          </p>

          <div className="mx-auto max-w-md space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-xs text-[var(--text-muted)]">
            <p>
              رمز التحقق:{" "}
              <strong className="font-mono text-[var(--text-primary)]">
                {cert.verification_code}
              </strong>
            </p>
            {cert.issued_at && (
              <p>
                تاريخ الإصدار:{" "}
                <strong className="text-[var(--text-primary)]">
                  {new Date(cert.issued_at).toLocaleDateString("ar-EG", {
                    dateStyle: "long",
                  })}
                </strong>
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

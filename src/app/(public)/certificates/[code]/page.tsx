import crypto from "node:crypto";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Award, CheckCircle2, ShieldAlert, XCircle } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { consumeRateLimit } from "@/lib/security/rate-limit";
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
  hide_student_name?: boolean;
  student_name_snapshot?: string | null;
  course_title_snapshot?: string;
  issued_at?: string;
  is_revoked?: boolean;
}

export default async function CertificateVerificationPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const { code } = await params;
  const hdrs = await headers();
  const forwardedFor = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  const realIp = hdrs.get("x-real-ip")?.trim() ?? "";
  const ua = hdrs.get("user-agent") ?? "";
  const rawIdentity = forwardedFor || realIp || `ua:${ua.slice(0, 80)}`;
  const ipHash = crypto
    .createHash("sha256")
    .update(rawIdentity)
    .digest("hex")
    .slice(0, 24);

  const [rl, siteConfig] = await Promise.all([
    consumeRateLimit({
      bucketKey: `cert-verify:${ipHash}`,
      limit: 30,
      windowSeconds: 600,
    }),
    getSiteConfig(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_certificates")) {
    notFound();
  }

  if (!rl.allowed) {
    return (
      <section
        dir="rtl"
        className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6"
      >
        <div className="space-y-4 rounded-3xl border border-amber-500/40 bg-[var(--bg-elevated)] p-8">
          <ShieldAlert
            className="mx-auto h-10 w-10 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            تم تجاوز الحد المسموح للتحقق مؤقتاً
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            يُرجى الانتظار بضع دقائق ثم إعادة المحاولة.
          </p>
        </div>
      </section>
    );
  }

  const admin = createSupabaseAdminClient();
  const { data } = await admin.rpc("verify_certificate_by_code", {
    p_code: code,
  });

  const cert = (data ?? {}) as CertificateVerifyResult;
  const displayName =
    cert.hide_student_name || !cert.student_name_snapshot
      ? "طالب أتمّ الدورة (فضّل إخفاء الاسم)"
      : cert.student_name_snapshot;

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
            رمز التحقق غير مسجّل أو غير مكتمل في {siteConfig.platformNameAr}.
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
          <div className="flex justify-center">
            <BrandLogo siteConfig={siteConfig} size="lg" />
          </div>
          <Award
            className="mx-auto h-10 w-10 text-[var(--accent-gold)]"
            aria-hidden="true"
          />

          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-1 text-xs font-semibold text-[var(--status-success-text)]">
            {cert.is_revoked ? (
              <span className="text-red-600">شهادة ملغاة (غير صالحة)</span>
            ) : (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>شهادة صالحة ومعتمدة من {siteConfig.platformNameAr}</span>
              </>
            )}
          </div>

          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {displayName}
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            أتمّ بنجاح متطلبات دورة:
          </p>
          <p className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {cert.course_title_snapshot}
          </p>

          {cert.issued_at && (
            <div className="mx-auto max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-xs text-[var(--text-muted)]">
              <p>
                تاريخ الإصدار:{" "}
                <strong className="text-[var(--text-primary)]">
                  {new Date(cert.issued_at).toLocaleDateString("ar-EG", {
                    dateStyle: "long",
                  })}
                </strong>
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

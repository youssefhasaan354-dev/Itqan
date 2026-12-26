import { NextResponse } from "next/server";
import { getPublicEnv, isDatabaseEnvReady } from "@/config/public-env";
import { getAuthSessionContext } from "@/lib/auth/session";
import { generateCertificatePdfBuffer } from "@/lib/certificates/pdf";
import { recordErrorEventSafe } from "@/lib/monitoring/error-reporter";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ code: string }> }
) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "خدمة الشهادات غير متاحة حالياً." },
      { status: 503 }
    );
  }

  const ctx = await getAuthSessionContext();
  if (!ctx) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول لتحميل نسخة PDF الخاصة بشهادتك." },
      { status: 401 }
    );
  }

  const { code } = await params;
  const trimmedCode = code.trim();
  if (trimmedCode.length < 8 || trimmedCode.length > 64) {
    return NextResponse.json({ error: "رمز شهادة غير صالح." }, { status: 400 });
  }

  const rl = await consumeRateLimit({
    bucketKey: `cert-pdf:${ctx.effectiveUser.userId}`,
    limit: 20,
    windowSeconds: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لتحميل الشهادات مؤقتاً." },
      { status: 429 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: cert } = await admin
    .from("certificates")
    .select(
      "id, user_id, verification_code, course_title_snapshot, student_name_snapshot, hide_student_name, issued_at, revoked_at"
    )
    .eq("verification_code", trimmedCode)
    .maybeSingle();

  if (!cert || cert.revoked_at) {
    return NextResponse.json(
      { error: "الشهادة غير موجودة أو ملغاة." },
      { status: 404 }
    );
  }

  const canAdminDownload =
    ctx.effectiveUser.roleSlug === "super_admin" ||
    ctx.effectiveUser.permissions.includes("courses.write") ||
    ctx.effectiveUser.permissions.includes("users.read");

  if (cert.user_id !== ctx.effectiveUser.userId && !canAdminDownload) {
    return NextResponse.json(
      { error: "تحميل ملف PDF متاح لصاحب الشهادة فقط." },
      { status: 403 }
    );
  }

  try {
    const siteConfig = await getSiteConfig();
    const baseUrl =
      getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
      "http://localhost:3000";
    const verifyUrl = `${baseUrl}/certificates/${cert.verification_code}`;

    const pdfBytes = await generateCertificatePdfBuffer({
      platformNameAr: siteConfig.platformNameAr,
      taglineAr: siteConfig.taglineAr,
      studentName: cert.student_name_snapshot,
      hideStudentName: cert.hide_student_name,
      courseTitleAr: cert.course_title_snapshot,
      verificationCode: cert.verification_code,
      issuedAtIso: cert.issued_at,
      verifyUrl,
    });

    const safeFileName = `certificate-${cert.verification_code.replace(/[^A-Za-z0-9_-]/g, "")}.pdf`;
    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${safeFileName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    await recordErrorEventSafe({
      source: "server",
      routePath: "/api/certificates/[code]/pdf",
      errorName: err instanceof Error ? err.name : "PdfGenerationError",
      errorMessage: err instanceof Error ? err.message : "Failed to render PDF",
    });
    return NextResponse.json(
      { error: "تعذر توليد ملف PDF حالياً. يمكنك استخدام زر الطباعة المؤقت." },
      { status: 500 }
    );
  }
}

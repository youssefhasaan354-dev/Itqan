import { NextResponse, type NextRequest } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { getAuthSessionContext, hasPermission } from "@/lib/auth/session";
import { hasActiveTeacherStudentRelationship } from "@/lib/hifz/teacher-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const RECITATION_SIGNED_URL_TTL_SECONDS = 300; // 5 minutes

export async function GET(request: NextRequest) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "module_hifz_tracker")) {
    return NextResponse.json(
      { error: "وحدة متابعة الحفظ غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  if (!ctx || ctx.effectiveUser.isSuspended) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول أولاً." },
      { status: 401 }
    );
  }

  const submissionId =
    request.nextUrl.searchParams.get("submissionId")?.trim() ?? "";
  const requestedMediaId =
    request.nextUrl.searchParams.get("mediaId")?.trim() ?? "";

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      submissionId
    )
  ) {
    return NextResponse.json(
      { error: "معرّف التلاوة غير صالح." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  const { data: sub } = await admin
    .from("recitation_submissions")
    .select(
      "id, student_id, teacher_id, audio_media_id, audio_deleted_at, teacher_feedback_notes, deleted_at"
    )
    .eq("id", submissionId)
    .maybeSingle();

  if (!sub || sub.deleted_at) {
    return NextResponse.json({ error: "التلاوة غير موجودة." }, { status: 404 });
  }

  const uid = ctx.effectiveUser.userId;
  const isAdminReader =
    hasPermission(ctx.effectiveUser, "courses.read") ||
    hasPermission(ctx.effectiveUser, "users.read");
  if (sub.student_id !== uid && !isAdminReader) {
    if (sub.teacher_id !== uid) {
      return NextResponse.json(
        { error: "غير مصرّح لك بالوصول إلى هذا التسجيل الصوتي." },
        { status: 403 }
      );
    }
    const stillRelated = await hasActiveTeacherStudentRelationship(
      admin,
      uid,
      sub.student_id
    );
    if (!stillRelated) {
      return NextResponse.json(
        {
          error:
            "انتهى تسجيل أو إسناد الطالب معك؛ لم يعد الوصول لتلاواته متاحاً.",
        },
        { status: 403 }
      );
    }
  }

  let targetMediaId: string | null = sub.audio_media_id;
  if (requestedMediaId) {
    const notes = Array.isArray(sub.teacher_feedback_notes)
      ? sub.teacher_feedback_notes
      : [];
    const matched = notes.some(
      (n) =>
        n &&
        typeof n === "object" &&
        !Array.isArray(n) &&
        (n as Record<string, unknown>).voiceMediaId === requestedMediaId
    );
    if (!matched && requestedMediaId !== sub.audio_media_id) {
      return NextResponse.json(
        { error: "الملف المطلوب غير مرتبط بهذه التلاوة." },
        { status: 403 }
      );
    }
    targetMediaId = requestedMediaId;
  }

  if (
    !targetMediaId ||
    (sub.audio_deleted_at && targetMediaId === sub.audio_media_id)
  ) {
    return NextResponse.json(
      { error: "تم حذف الملف الصوتي تطبيقاً لسياسة الخصوصية والاحتفاظ." },
      { status: 404 }
    );
  }

  const { data: asset } = await admin
    .from("media_assets")
    .select("bucket, storage_path, deleted_at")
    .eq("id", targetMediaId)
    .maybeSingle();

  if (
    !asset ||
    asset.deleted_at ||
    asset.bucket !== "recitations" ||
    !asset.storage_path
  ) {
    return NextResponse.json(
      { error: "الملف الصوتي غير متوفر في حاوية التخزين." },
      { status: 404 }
    );
  }

  const { data: signed, error: signErr } = await admin.storage
    .from("recitations")
    .createSignedUrl(asset.storage_path, RECITATION_SIGNED_URL_TTL_SECONDS);

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: "تعذر إنشاء رابط الاستماع المؤقت." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      url: signed.signedUrl,
      expiresInSeconds: RECITATION_SIGNED_URL_TTL_SECONDS,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

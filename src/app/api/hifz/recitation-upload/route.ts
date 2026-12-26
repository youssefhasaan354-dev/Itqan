import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext } from "@/lib/auth/session";
import {
  evaluateRecitationRecordingEligibility,
  MAX_RECITATION_AUDIO_BYTES,
  validateRecitationAudioMeta,
} from "@/lib/hifz/child-safety";
import { hasActiveTeacherStudentRelationship } from "@/lib/hifz/teacher-access";
import { validateMediaHeaderBytes } from "@/lib/security/file-validation";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export async function POST(request: NextRequest) {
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

  if (
    !isVisibilityEnabled(siteConfig, "module_hifz_tracker") ||
    !isVisibilityEnabled(siteConfig, "module_recitation_submissions")
  ) {
    return NextResponse.json(
      { error: "خدمة رفع التلاوات الصوتية غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  if (!siteConfig.recitationRecordingLegalApproved) {
    return NextResponse.json(
      {
        error:
          "تسجيل التلاوات الصوتية متوقف مؤقتاً بانتظار اعتماد المراجعة القانونية من إدارة المنصة.",
      },
      { status: 403 }
    );
  }

  if (!ctx || ctx.effectiveUser.isSuspended) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول بحساب نشط أولاً." },
      { status: 401 }
    );
  }

  const userId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `recitation-upload:${userId}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لرفع التلاوات الصوتية مؤقتاً." },
      { status: 429 }
    );
  }

  const admin = createSupabaseAdminClient();
  const [profileRes, consentRes] = await Promise.all([
    admin
      .from("profiles")
      .select("birth_year, full_name")
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("guardian_consents")
      .select(
        "status, consent_text_version, retention_days_reviewed_snapshot, retention_days_unreviewed_snapshot"
      )
      .eq("student_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  const eligibility = evaluateRecitationRecordingEligibility({
    legalApproved: siteConfig.recitationRecordingLegalApproved,
    birthYear: profileRes.data?.birth_year ?? null,
    consentStatus:
      (consentRes.data?.status as
        | "pending"
        | "approved"
        | "rejected"
        | "withdrawn"
        | "superseded"
        | undefined) ?? null,
    configuredRetentionReviewed: siteConfig.recitationRetentionDaysReviewed,
    configuredRetentionUnreviewed: siteConfig.recitationRetentionDaysUnreviewed,
    consentRetentionReviewedSnapshot:
      consentRes.data?.retention_days_reviewed_snapshot ?? null,
    consentRetentionUnreviewedSnapshot:
      consentRes.data?.retention_days_unreviewed_snapshot ?? null,
    consentVersion: consentRes.data?.consent_text_version ?? null,
  });

  if (!eligibility.allowed) {
    const reasonMessages: Record<string, string> = {
      legal_review_disabled:
        "التسجيل الصوتي غير متاح حالياً بانتظار المراجعة القانونية.",
      missing_birth_year:
        "يرجى تسجيل سنة الميلاد أولاً للتحقق من متطلبات حماية القاصرين.",
      guardian_consent_required:
        "الطلاب (١٨ عاماً فأقل) يحتاجون موافقة ولي الأمر واعتمادها من الإدارة قبل التسجيل.",
      guardian_consent_pending:
        "طلب موافقة ولي الأمر قيد مراجعة الإدارة؛ يُرجى الانتظار حتى الاعتماد.",
      guardian_consent_rejected:
        "تم رفض طلب موافقة ولي الأمر السابق؛ يُرجى التواصل مع الإدارة أو تقديم طلب محدّث.",
      guardian_consent_withdrawn:
        "تم سحب موافقة ولي الأمر؛ لا يمكن تسجيل أو رفع تلاوات جديدة.",
      guardian_consent_retention_extended:
        "تم تحديث مدة الاحتفاظ بالتسجيلات لتصبح أطول؛ يلزم تجديد موافقة ولي الأمر قبل التسجيل.",
    };
    return NextResponse.json(
      { error: reasonMessages[eligibility.reason] ?? "غير مسموح بالتسجيل." },
      { status: 403 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const assignmentId = String(formData.get("assignmentId") ?? "").trim();
  const durationRaw = Number(formData.get("durationSeconds") ?? 0);
  const studentNotes = String(formData.get("studentNotes") ?? "")
    .trim()
    .slice(0, 500);

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "لم يتم إرفاق ملف التلاوة الصوتي." },
      { status: 400 }
    );
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      assignmentId
    )
  ) {
    return NextResponse.json(
      { error: "معرّف ورد الحفظ غير صالح." },
      { status: 400 }
    );
  }

  const { data: assignment } = await admin
    .from("hifz_assignments")
    .select(
      "id, student_id, teacher_id, from_surah, from_ayah, to_ayah, status, deleted_at"
    )
    .eq("id", assignmentId)
    .maybeSingle();

  if (
    !assignment ||
    assignment.deleted_at ||
    assignment.student_id !== userId
  ) {
    return NextResponse.json(
      { error: "ورد الحفظ غير موجود أو غير مخصّص لحسابك." },
      { status: 404 }
    );
  }

  const hasActiveRel = await hasActiveTeacherStudentRelationship(
    admin,
    assignment.teacher_id,
    userId
  );
  if (!hasActiveRel) {
    return NextResponse.json(
      {
        error:
          "انتهت علاقة الإشراف أو التسجيل مع المعلم المعيّن لهذا الورد؛ تعذر إرسال التلاوة.",
      },
      { status: 403 }
    );
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const durationSeconds = Math.max(1, Math.round(durationRaw));
  const meta = validateRecitationAudioMeta({
    mimeType: file.type,
    sizeBytes: rawBytes.length,
    durationSeconds,
  });
  if (!meta.valid) {
    return NextResponse.json({ error: meta.error }, { status: 400 });
  }
  if (rawBytes.length > MAX_RECITATION_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "حجم التسجيل يتجاوز ١٠ ميجابايت." },
      { status: 400 }
    );
  }

  const magicCheck = validateMediaHeaderBytes(rawBytes, meta.normalizedMime);
  if (!magicCheck.valid) {
    return NextResponse.json({ error: magicCheck.error }, { status: 400 });
  }

  const storagePath = `${userId}/${crypto.randomUUID()}.${meta.extension}`;
  const { error: uploadErr } = await admin.storage
    .from("recitations")
    .upload(storagePath, rawBytes, {
      contentType: meta.normalizedMime,
      upsert: false,
      cacheControl: "300",
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: "تعذر حفظ الملف الصوتي في الحاوية الآمنة." },
      { status: 500 }
    );
  }

  const { data: mediaRow, error: mediaErr } = await admin
    .from("media_assets")
    .insert({
      bucket: "recitations",
      storage_path: storagePath,
      file_name: `recitation.${meta.extension}`,
      mime_type: meta.normalizedMime,
      size_bytes: rawBytes.length,
      folder_path: `/recitations/${userId}`,
      status: "ready",
      uploaded_by: userId,
    })
    .select("id")
    .single();

  if (mediaErr || !mediaRow) {
    await admin.storage.from("recitations").remove([storagePath]);
    return NextResponse.json(
      { error: "تعذر تسجيل بيانات الوسائط الصوتية." },
      { status: 500 }
    );
  }

  const { data: subRow, error: subErr } = await admin
    .from("recitation_submissions")
    .insert({
      assignment_id: assignment.id,
      student_id: userId,
      teacher_id: assignment.teacher_id,
      surah_number: assignment.from_surah,
      from_ayah: assignment.from_ayah,
      to_ayah: assignment.to_ayah,
      audio_media_id: mediaRow.id,
      student_notes: studentNotes || null,
      duration_seconds: durationSeconds,
      size_bytes: rawBytes.length,
      mime_type: meta.normalizedMime,
      status: "pending",
    })
    .select("id")
    .single();

  if (subErr || !subRow) {
    await admin.storage.from("recitations").remove([storagePath]);
    await admin
      .from("media_assets")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", mediaRow.id);
    return NextResponse.json(
      { error: "تعذر تسجيل التلاوة في سجل المراجعة." },
      { status: 500 }
    );
  }

  await admin
    .from("hifz_assignments")
    .update({ status: "submitted" })
    .eq("id", assignment.id);

  await admin.from("notifications").insert({
    user_id: assignment.teacher_id,
    category: "hifz",
    title_ar: "تلاوة جديدة بانتظار التصحيح",
    body_ar: `أرسل الطالب ${profileRes.data?.full_name ?? "الطالب"} تسجيلاً صوتياً للورد المكلّف به.`,
    action_url: "/teacher#recitations",
  });

  await writeAuditLog({
    actorId: ctx.effectiveUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "recitation_submitted",
    entityType: "recitation_submissions",
    entityId: subRow.id,
    afterData: {
      assignment_id: assignment.id,
      duration_seconds: durationSeconds,
      size_bytes: rawBytes.length,
      mime_type: meta.normalizedMime,
    },
  });

  return NextResponse.json(
    {
      ok: true,
      submissionId: subRow.id,
      mediaId: mediaRow.id,
    },
    { status: 201 }
  );
}

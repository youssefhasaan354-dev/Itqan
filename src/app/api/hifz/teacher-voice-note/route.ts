import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext, hasPermission } from "@/lib/auth/session";
import { validateRecitationAudioMeta } from "@/lib/hifz/child-safety";
import { hasActiveTeacherStudentRelationship } from "@/lib/hifz/teacher-access";
import { validateMediaHeaderBytes } from "@/lib/security/file-validation";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import type { Json } from "@/lib/supabase/types";

const MAX_TEACHER_VOICE_NOTE_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_TEACHER_VOICE_NOTE_SECONDS = 120; // 2 minutes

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

  if (!isVisibilityEnabled(siteConfig, "module_hifz_tracker")) {
    return NextResponse.json(
      { error: "وحدة متابعة الحفظ غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  if (!ctx || ctx.effectiveUser.isSuspended) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول بحساب نشط." },
      { status: 401 }
    );
  }

  const canWriteCourses = hasPermission(ctx.effectiveUser, "courses.write");
  if (!ctx.effectiveUser.isTeacher && !canWriteCourses) {
    return NextResponse.json(
      { error: "إرسال الملاحظات الصوتية مقتصر على المعلم أو الإدارة." },
      { status: 403 }
    );
  }

  const teacherId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `teacher-voice-note:${teacherId}`,
    limit: 60,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لإرسال الملاحظات الصوتية مؤقتاً." },
      { status: 429 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const submissionId = String(formData.get("submissionId") ?? "").trim();
  const timestampSec = Math.max(
    0,
    Math.min(300, Math.round(Number(formData.get("timestampSec") ?? 0)))
  );
  const ayahRaw = formData.get("ayahNumber");
  const ayahNumber =
    ayahRaw && Number(ayahRaw) >= 1 && Number(ayahRaw) <= 286
      ? Math.round(Number(ayahRaw))
      : null;
  const text = String(formData.get("text") ?? "")
    .trim()
    .slice(0, 500);

  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "لم يتم إرفاق ملف الملاحظة الصوتية." },
      { status: 400 }
    );
  }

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
  const { data: submission } = await admin
    .from("recitation_submissions")
    .select("id, teacher_id, student_id, teacher_feedback_notes, deleted_at")
    .eq("id", submissionId)
    .maybeSingle();

  if (!submission || submission.deleted_at) {
    return NextResponse.json(
      { error: "التسليم المطلوب غير موجود." },
      { status: 404 }
    );
  }

  if (!canWriteCourses) {
    if (submission.teacher_id !== teacherId) {
      return NextResponse.json(
        { error: "لا يمكنك إضافة ملاحظة لتسليم يخص معلماً آخر." },
        { status: 403 }
      );
    }
    const stillRelated = await hasActiveTeacherStudentRelationship(
      admin,
      teacherId,
      submission.student_id
    );
    if (!stillRelated) {
      return NextResponse.json(
        { error: "انتهى إسناد أو تسجيل هذا الطالب معك." },
        { status: 403 }
      );
    }
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  if (rawBytes.length > MAX_TEACHER_VOICE_NOTE_BYTES) {
    return NextResponse.json(
      { error: "حجم الملاحظة الصوتية يجب ألا يتجاوز ٥ ميجابايت." },
      { status: 400 }
    );
  }

  const meta = validateRecitationAudioMeta({
    mimeType: file.type,
    sizeBytes: rawBytes.length,
    durationSeconds: Math.min(MAX_TEACHER_VOICE_NOTE_SECONDS, 60),
  });
  if (!meta.valid) {
    return NextResponse.json({ error: meta.error }, { status: 400 });
  }

  const magicCheck = validateMediaHeaderBytes(rawBytes, meta.normalizedMime);
  if (!magicCheck.valid) {
    return NextResponse.json({ error: magicCheck.error }, { status: 400 });
  }

  const storagePath = `teacher-voice-notes/${teacherId}/${crypto.randomUUID()}.${meta.extension}`;
  const { error: uploadErr } = await admin.storage
    .from("recitations")
    .upload(storagePath, rawBytes, {
      contentType: meta.normalizedMime,
      upsert: false,
      cacheControl: "300",
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: "تعذر رفع الملاحظة الصوتية." },
      { status: 500 }
    );
  }

  const { data: mediaRow, error: mediaErr } = await admin
    .from("media_assets")
    .insert({
      bucket: "recitations",
      storage_path: storagePath,
      file_name: `teacher-note.${meta.extension}`,
      mime_type: meta.normalizedMime,
      size_bytes: rawBytes.length,
      folder_path: `/recitations/teacher-voice-notes/${teacherId}`,
      status: "ready",
      uploaded_by: teacherId,
    })
    .select("id")
    .single();

  if (mediaErr || !mediaRow) {
    await admin.storage.from("recitations").remove([storagePath]);
    return NextResponse.json(
      { error: "تعذر حفظ بيانات الملاحظة الصوتية." },
      { status: 500 }
    );
  }

  const existingNotes = Array.isArray(submission.teacher_feedback_notes)
    ? submission.teacher_feedback_notes
    : [];

  const nextNote = {
    id: crypto.randomUUID(),
    type: "voice",
    timestampSec,
    ayahNumber,
    text: text || "ملاحظة صوتية من المعلم",
    voiceMediaId: mediaRow.id,
    createdAt: new Date().toISOString(),
  };

  const nextNotes = [...existingNotes, nextNote] as Json;
  const { error: updErr } = await admin
    .from("recitation_submissions")
    .update({ teacher_feedback_notes: nextNotes })
    .eq("id", submission.id);

  if (updErr) {
    await admin.storage.from("recitations").remove([storagePath]);
    await admin
      .from("media_assets")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", mediaRow.id);
    return NextResponse.json(
      { error: "تعذر ربط الملاحظة الصوتية بالتلاوة." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: ctx.effectiveUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "teacher_voice_note_added",
    entityType: "recitation_submissions",
    entityId: submission.id,
    afterData: nextNote,
  });

  return NextResponse.json({ ok: true, note: nextNote }, { status: 201 });
}

"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  changeQuizStatusSchema,
  questionFormSchema,
  quizFormSchema,
  reorderQuestionsSchema,
} from "@/features/admin/quiz-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

function revalidateQuizzes() {
  revalidatePath("/admin/quizzes");
}

export async function upsertQuizAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("quizzes.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = quizFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الاختبار غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.lessonId) {
    const { data: lessonRow } = await admin
      .from("lessons")
      .select("id, course_id")
      .eq("id", input.lessonId)
      .is("deleted_at", null)
      .maybeSingle();

    if (!lessonRow || lessonRow.course_id !== input.courseId) {
      return { ok: false, error: "الدرس المحدد لا يتبع هذه الدورة." };
    }
  }

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("quizzes")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الاختبار غير موجود." };

    const payload = {
      course_id: input.courseId,
      lesson_id: input.lessonId,
      title_ar: input.titleAr,
      description_ar: input.descriptionAr || null,
      pass_percentage: input.passPercentage,
      max_attempts: input.maxAttempts,
      time_limit_minutes: input.timeLimitMinutes,
      shuffle_questions: input.shuffleQuestions,
      status: input.status,
    };

    const { error } = await admin
      .from("quizzes")
      .update(payload)
      .eq("id", input.id);

    if (error) return { ok: false, error: "تعذر تحديث الاختبار." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "quizzes",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateQuizzes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث الاختبار بنجاح.",
    };
  }

  const payload = {
    course_id: input.courseId,
    lesson_id: input.lessonId,
    title_ar: input.titleAr,
    description_ar: input.descriptionAr || null,
    pass_percentage: input.passPercentage,
    max_attempts: input.maxAttempts,
    time_limit_minutes: input.timeLimitMinutes,
    shuffle_questions: input.shuffleQuestions,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("quizzes")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) return { ok: false, error: "تعذر إنشاء الاختبار." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "quizzes",
    entityId: created.id,
    afterData: created,
  });

  revalidateQuizzes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء الاختبار بنجاح.",
  };
}

export async function changeQuizStatusAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("quizzes.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = changeQuizStatusSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات الحالة غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("quizzes")
    .select("id, status")
    .eq("id", parsed.data.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الاختبار غير موجود." };

  const { error } = await admin
    .from("quizzes")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);

  if (error) return { ok: false, error: "تعذر تغيير حالة الاختبار." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "status_change",
    entityType: "quizzes",
    entityId: parsed.data.id,
    beforeData: { status: beforeRow.status },
    afterData: { status: parsed.data.status },
  });

  revalidateQuizzes();
  return { ok: true, data: undefined, message: "تم تحديث حالة الاختبار." };
}

export async function deleteQuizAction(rawId: unknown): Promise<ActionResult> {
  const auth = await assertActionPermission("quizzes.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف الاختبار غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الاختبار غير موجود." };

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("quizzes")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف الاختبار." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "quizzes",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateQuizzes();
  return { ok: true, data: undefined, message: "تم نقل الاختبار إلى السلة." };
}

export async function upsertQuestionWithOptionsAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("quizzes.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = questionFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "بيانات السؤال والخيارات غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  const optionRowsToInsert = input.options.map((opt, idx) => ({
    label_ar: opt.labelAr,
    is_correct: opt.isCorrect,
    correct_order:
      input.questionType === "ordering" ? (opt.correctOrder ?? idx + 1) : null,
    blank_answer:
      input.questionType === "fill_blank"
        ? (opt.blankAnswer ?? opt.labelAr)
        : null,
    sort_order: idx + 1,
  }));

  if (input.id) {
    const [{ data: beforeQuestion }, { data: beforeOptions }] =
      await Promise.all([
        admin
          .from("questions")
          .select("*")
          .eq("id", input.id)
          .is("deleted_at", null)
          .maybeSingle(),
        admin
          .from("options")
          .select("*")
          .eq("question_id", input.id)
          .order("sort_order", { ascending: true }),
      ]);

    if (!beforeQuestion) return { ok: false, error: "السؤال غير موجود." };

    const qPayload = {
      quiz_id: input.quizId,
      question_type: input.questionType,
      prompt_ar: input.promptAr,
      ayah_ref: (input.ayahRef ?? null) as Json | null,
      audio_media_id: input.audioMediaId,
      explanation_ar: input.explanationAr || null,
      points: input.points,
      sort_order: input.sortOrder,
    };

    const { error: qErr } = await admin
      .from("questions")
      .update(qPayload)
      .eq("id", input.id);

    if (qErr) return { ok: false, error: "تعذر تحديث السؤال." };

    await admin.from("options").delete().eq("question_id", input.id);
    const { data: insertedOpts, error: optErr } = await admin
      .from("options")
      .insert(optionRowsToInsert.map((o) => ({ ...o, question_id: input.id! })))
      .select("*");

    if (optErr) {
      return { ok: false, error: "تم تحديث السؤال ولكن تعذر حفظ الخيارات." };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "questions",
      entityId: input.id,
      beforeData: { question: beforeQuestion, options: beforeOptions ?? [] },
      afterData: { question: qPayload, options: insertedOpts ?? [] },
    });

    revalidateQuizzes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث السؤال وخياراته بنجاح.",
    };
  }

  const qPayload = {
    quiz_id: input.quizId,
    question_type: input.questionType,
    prompt_ar: input.promptAr,
    ayah_ref: (input.ayahRef ?? null) as Json | null,
    audio_media_id: input.audioMediaId,
    explanation_ar: input.explanationAr || null,
    points: input.points,
    sort_order: input.sortOrder,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: createdQ, error: qErr } = await admin
    .from("questions")
    .insert(qPayload)
    .select("*")
    .single();

  if (qErr || !createdQ) return { ok: false, error: "تعذر إنشاء السؤال." };

  const { data: insertedOpts, error: optErr } = await admin
    .from("options")
    .insert(optionRowsToInsert.map((o) => ({ ...o, question_id: createdQ.id })))
    .select("*");

  if (optErr) {
    await admin.from("questions").delete().eq("id", createdQ.id);
    return { ok: false, error: "تعذر حفظ خيارات السؤال." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "questions",
    entityId: createdQ.id,
    afterData: { question: createdQ, options: insertedOpts ?? [] },
  });

  revalidateQuizzes();
  return {
    ok: true,
    data: { id: createdQ.id },
    message: "تم إضافة السؤال وخياراته بنجاح.",
  };
}

export async function deleteQuestionAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("quizzes.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف السؤال غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("questions")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "السؤال غير موجود." };

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("questions")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف السؤال." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "questions",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateQuizzes();
  return { ok: true, data: undefined, message: "تم حذف السؤال بنجاح." };
}

export async function reorderQuestionsAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("quizzes.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reorderQuestionsSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "ترتيب الأسئلة غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRows } = await admin
    .from("questions")
    .select("id, sort_order")
    .eq("quiz_id", parsed.data.quizId)
    .is("deleted_at", null);

  const results = await Promise.all(
    parsed.data.orderedIds.map((id, idx) =>
      admin
        .from("questions")
        .update({ sort_order: idx + 1 })
        .eq("id", id)
        .eq("quiz_id", parsed.data.quizId)
    )
  );

  if (results.some((r) => Boolean(r.error))) {
    return { ok: false, error: "تعذر حفظ ترتيب الأسئلة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "reorder",
    entityType: "questions",
    entityId: parsed.data.quizId,
    beforeData: beforeRows ?? [],
    afterData: parsed.data.orderedIds.map((id, idx) => ({
      id,
      sort_order: idx + 1,
    })),
  });

  revalidateQuizzes();
  return { ok: true, data: undefined, message: "تم حفظ ترتيب الأسئلة." };
}

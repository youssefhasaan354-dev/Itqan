"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/features/admin/rbac-actions";
import {
  maybeIssueCourseCertificate,
  recordLearningActivityAndStreak,
} from "@/features/learn/completion-service";
import {
  lessonNoteSchema,
  saveProgressSchema,
  submitQuizSchema,
  toggleBookmarkSchema,
  updateDailyGoalSchema,
} from "@/features/learn/learn-schemas";
import {
  gradeQuizAttempt,
  type AuthoritativeOption,
  type AuthoritativeQuestion,
  type QuestionType,
  type QuizGradingResult,
} from "@/features/learn/quiz-grading";
import {
  evaluateLessonProgressUpdate,
  type ExistingProgressSnapshot,
} from "@/features/learn/progress-guard";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext, hasPermission } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

async function assertStudentCourseEnrollment(
  userId: string,
  courseId: string
): Promise<
  | { ok: true; courseSlug: string; videoOpenMode: "embed" | "external" }
  | { ok: false; error: string }
> {
  const admin = createSupabaseAdminClient();
  const [{ data: course }, { data: enrollment }] = await Promise.all([
    admin
      .from("courses")
      .select("id, slug, teacher_id, video_open_mode, status, deleted_at")
      .eq("id", courseId)
      .is("deleted_at", null)
      .maybeSingle(),
    admin
      .from("enrollments")
      .select("id, status, expires_at")
      .eq("user_id", userId)
      .eq("course_id", courseId)
      .eq("status", "active")
      .is("deleted_at", null)
      .maybeSingle(),
  ]);

  if (!course || course.status !== "published") {
    return { ok: false, error: "الدورة غير متاحة أو غير منشورة." };
  }

  const enrolledValid =
    Boolean(enrollment) &&
    (!enrollment?.expires_at ||
      new Date(enrollment.expires_at).getTime() > Date.now());

  if (!enrolledValid && course.teacher_id !== userId) {
    return {
      ok: false,
      error:
        "يجب أن تكون مشتركاً في هذه الدورة لحفظ التقدم أو تقديم الاختبارات.",
    };
  }

  return {
    ok: true,
    courseSlug: course.slug,
    videoOpenMode: course.video_open_mode === "external" ? "external" : "embed",
  };
}

export async function saveLessonProgressAction(rawInput: unknown): Promise<
  ActionResult<{
    completed: boolean;
    watchedSeconds: number;
    courseCompleted: boolean;
    certificateCode: string | null;
    newlyIssuedCertificate: boolean;
  }>
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = saveProgressSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات التقدم غير صالحة." };
  }

  const input = parsed.data;
  const userId = ctx.effectiveUser.userId;

  const access = await assertStudentCourseEnrollment(userId, input.courseId);
  if (!access.ok) {
    return { ok: false, error: access.error };
  }

  const admin = createSupabaseAdminClient();
  const [{ data: lesson }, { data: settingsRow }, { data: existing }] =
    await Promise.all([
      admin
        .from("lessons")
        .select("id, course_id, duration_seconds, status, deleted_at")
        .eq("id", input.lessonId)
        .eq("course_id", input.courseId)
        .is("deleted_at", null)
        .maybeSingle(),
      admin
        .from("site_settings")
        .select("video_completion_threshold_pct")
        .eq("id", 1)
        .maybeSingle(),
      admin
        .from("progress")
        .select(
          "id, created_at, updated_at, watched_seconds, completed, completed_at"
        )
        .eq("user_id", userId)
        .eq("lesson_id", input.lessonId)
        .maybeSingle(),
    ]);

  if (!lesson || lesson.status !== "published") {
    return { ok: false, error: "الدرس غير متاح." };
  }

  const existingSnapshot: ExistingProgressSnapshot | null = existing
    ? {
        createdAt: existing.created_at,
        updatedAt: existing.updated_at,
        watchedSeconds: existing.watched_seconds,
        completed: existing.completed,
        completedAt: existing.completed_at,
      }
    : null;

  const evaluation = evaluateLessonProgressUpdate({
    nowMs: Date.now(),
    inputWatchedSeconds: input.watchedSeconds,
    inputDeltaSeconds: input.deltaSeconds,
    inputCompleted: input.completed,
    playbackRate: input.playbackRate,
    lessonDurationSeconds: lesson.duration_seconds,
    completionThresholdPct: settingsRow?.video_completion_threshold_pct ?? 80,
    videoOpenMode: access.videoOpenMode,
    existing: existingSnapshot,
  });

  if (!evaluation.ok) {
    await writeAuditLog({
      actorId: ctx.realUser.userId,
      impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
      action:
        evaluation.suspiciousReason === "single_claim_completion" ||
        evaluation.suspiciousReason === "completion_threshold_not_met"
          ? "suspicious_completion_claim"
          : "suspicious_progress_jump",
      entityType: "progress",
      entityId: input.lessonId,
      beforeData: existing
        ? {
            watched_seconds: existing.watched_seconds,
            completed: existing.completed,
            updated_at: existing.updated_at,
          }
        : null,
      afterData: {
        reason: evaluation.suspiciousReason,
        course_id: input.courseId,
        ...evaluation.auditDetails,
      } as Json,
    });
    return { ok: false, error: evaluation.error };
  }

  const now = new Date().toISOString();

  const { error: upsertErr } = await admin.from("progress").upsert(
    {
      user_id: userId,
      course_id: input.courseId,
      lesson_id: input.lessonId,
      watched_seconds: evaluation.nextWatchedSeconds,
      completed: evaluation.nextCompleted,
      completed_at: evaluation.nextCompleted
        ? (existing?.completed_at ?? now)
        : null,
      updated_at: now,
    },
    { onConflict: "user_id,lesson_id" }
  );

  if (upsertErr) {
    return { ok: false, error: "تعذر حفظ تقدم الدرس." };
  }

  await recordLearningActivityAndStreak({
    userId,
    deltaSeconds: evaluation.effectiveDeltaSeconds,
    completedLesson: evaluation.becameCompleted,
  });

  const cert = evaluation.nextCompleted
    ? await maybeIssueCourseCertificate({
        userId,
        courseId: input.courseId,
        actorId: ctx.realUser.userId,
      })
    : { courseCompleted: false, certificateCode: null, newlyIssued: false };

  revalidatePath(`/learn/${access.courseSlug}/${input.lessonId}`);
  revalidatePath("/dashboard");

  return {
    ok: true,
    data: {
      completed: evaluation.nextCompleted,
      watchedSeconds: evaluation.nextWatchedSeconds,
      courseCompleted: cert.courseCompleted,
      certificateCode: cert.certificateCode,
      newlyIssuedCertificate: cert.newlyIssued,
    },
    message: evaluation.becameCompleted
      ? "أحسنت! تم تسجيل إتمام الدرس."
      : "تم حفظ موضع المتابعة.",
  };
}

export async function upsertLessonNoteAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; bodyText: string; updatedAt: string }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const rl = await consumeRateLimit({
    bucketKey: `lesson-note:${ctx.effectiveUser.userId}`,
    limit: 60,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لحفظ الملاحظات حالياً." };
  }

  const parsed = lessonNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "نص الملاحظة غير صالح.",
    };
  }

  const input = parsed.data;
  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: lesson } = await admin
    .from("lessons")
    .select("id, course_id, is_free_preview, status, deleted_at")
    .eq("id", input.lessonId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!lesson || lesson.status !== "published") {
    return { ok: false, error: "الدرس غير متاح." };
  }

  if (!lesson.is_free_preview) {
    const access = await assertStudentCourseEnrollment(
      userId,
      lesson.course_id
    );
    if (!access.ok) return { ok: false, error: access.error };
  }

  if (input.id) {
    const { data: updated, error } = await admin
      .from("notes")
      .update({ body_text: input.bodyText })
      .eq("id", input.id)
      .eq("user_id", userId)
      .is("deleted_at", null)
      .select("id, body_text, updated_at")
      .maybeSingle();

    if (error || !updated) {
      return { ok: false, error: "تعذر تحديث الملاحظة." };
    }

    return {
      ok: true,
      data: {
        id: updated.id,
        bodyText: updated.body_text,
        updatedAt: updated.updated_at,
      },
      message: "تم تحديث الملاحظة.",
    };
  }

  const { data: inserted, error } = await admin
    .from("notes")
    .insert({
      user_id: userId,
      lesson_id: input.lessonId,
      body_text: input.bodyText,
    })
    .select("id, body_text, updated_at")
    .single();

  if (error || !inserted) {
    return { ok: false, error: "تعذر حفظ الملاحظة." };
  }

  return {
    ok: true,
    data: {
      id: inserted.id,
      bodyText: inserted.body_text,
      updatedAt: inserted.updated_at,
    },
    message: "تمت إضافة الملاحظة.",
  };
}

export async function deleteLessonNoteAction(
  noteId: string
): Promise<ActionResult<null>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const valid = z.string().uuid().safeParse(noteId);
  if (!valid.success) return { ok: false, error: "معرّف الملاحظة غير صالح." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("notes")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", valid.data)
    .eq("user_id", ctx.effectiveUser.userId);

  if (error) return { ok: false, error: "تعذر حذف الملاحظة." };
  return { ok: true, data: null, message: "تم حذف الملاحظة." };
}

export async function toggleLessonBookmarkAction(
  rawInput: unknown
): Promise<ActionResult<{ bookmarked: boolean }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لحفظ العلامة." };

  const parsed = toggleBookmarkSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات العلامة المرجعية غير صالحة." };
  }

  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin
    .from("bookmarks")
    .select("id")
    .eq("user_id", userId)
    .eq("target_type", "lesson")
    .eq("lesson_id", parsed.data.lessonId)
    .maybeSingle();

  if (existing) {
    await admin
      .from("bookmarks")
      .delete()
      .eq("id", existing.id)
      .eq("user_id", userId);
    return {
      ok: true,
      data: { bookmarked: false },
      message: "تمت إزالة العلامة المرجعية.",
    };
  }

  const { error } = await admin.from("bookmarks").insert({
    user_id: userId,
    target_type: "lesson",
    lesson_id: parsed.data.lessonId,
    course_id: parsed.data.courseId,
    label_ar: parsed.data.labelAr || null,
  });

  if (error) return { ok: false, error: "تعذر حفظ العلامة المرجعية." };
  return {
    ok: true,
    data: { bookmarked: true },
    message: "تم حفظ الدرس في علاماتك المرجعية.",
  };
}

export async function submitQuizAttemptAction(rawInput: unknown): Promise<
  ActionResult<
    QuizGradingResult & {
      attemptId: string;
      attemptsUsed: number;
      maxAttempts: number | null;
      courseCompleted: boolean;
      certificateCode: string | null;
      newlyIssuedCertificate: boolean;
    }
  >
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لتقديم الاختبار." };

  const rl = await consumeRateLimit({
    bucketKey: `quiz-submit:${ctx.effectiveUser.userId}`,
    limit: 30,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتقديم الاختبارات حالياً." };
  }

  const parsed = submitQuizSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: "تأكد من استكمال الإجابات بصيغة صحيحة قبل التسليم.",
    };
  }

  const input = parsed.data;
  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: quiz } = await admin
    .from("quizzes")
    .select("*")
    .eq("id", input.quizId)
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();

  if (!quiz) return { ok: false, error: "الاختبار غير متاح." };

  const isPrivileged =
    hasPermission(ctx.effectiveUser, "quizzes.read") ||
    hasPermission(ctx.effectiveUser, "courses.read");

  if (!isPrivileged) {
    const access = await assertStudentCourseEnrollment(userId, quiz.course_id);
    if (!access.ok) return { ok: false, error: access.error };
  }

  const { count: priorCount } = await admin
    .from("attempts")
    .select("id", { count: "exact", head: true })
    .eq("quiz_id", quiz.id)
    .eq("user_id", userId);

  const usedCount = priorCount ?? 0;
  if (quiz.max_attempts !== null && usedCount >= quiz.max_attempts) {
    return {
      ok: false,
      error: `استنفدت الحد الأقصى للمحاولات المسموح به (${quiz.max_attempts}).`,
    };
  }

  const { data: questionRows } = await admin
    .from("questions")
    .select("id, question_type, explanation_ar, points, sort_order")
    .eq("quiz_id", quiz.id)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  const questionsList = questionRows ?? [];
  if (questionsList.length === 0) {
    return { ok: false, error: "لا توجد أسئلة مضافة لهذا الاختبار بعد." };
  }

  const questionIds = questionsList.map((q) => q.id);
  const { data: optionRows } = await admin
    .from("options")
    .select(
      "id, question_id, label_ar, is_correct, correct_order, blank_answer, sort_order"
    )
    .in("question_id", questionIds)
    .order("sort_order", { ascending: true });

  const optionsByQ = new Map<string, AuthoritativeOption[]>();
  for (const opt of optionRows ?? []) {
    const arr = optionsByQ.get(opt.question_id) ?? [];
    arr.push(opt as AuthoritativeOption);
    optionsByQ.set(opt.question_id, arr);
  }

  const authoritativeQuestions: AuthoritativeQuestion[] = questionsList.map(
    (q) => ({
      id: q.id,
      question_type: q.question_type as QuestionType,
      explanation_ar: q.explanation_ar,
      points: q.points,
      options: optionsByQ.get(q.id) ?? [],
    })
  );

  const grading = gradeQuizAttempt({
    questions: authoritativeQuestions,
    answers: input.answers,
    passPercentage: quiz.pass_percentage,
  });

  const now = new Date().toISOString();
  const { data: attemptIns, error: insErr } = await admin
    .from("attempts")
    .insert({
      quiz_id: quiz.id,
      user_id: userId,
      answers: input.answers as unknown as Json,
      score_percentage: grading.scorePercentage,
      passed: grading.passed,
      started_at: now,
      submitted_at: now,
    })
    .select("id")
    .single();

  if (insErr || !attemptIns) {
    return { ok: false, error: "تعذر حفظ نتيجة الاختبار." };
  }

  await recordLearningActivityAndStreak({
    userId,
    deltaSeconds: 60,
    submittedQuiz: true,
  });

  const cert = grading.passed
    ? await maybeIssueCourseCertificate({
        userId,
        courseId: quiz.course_id,
        actorId: ctx.realUser.userId,
      })
    : { courseCompleted: false, certificateCode: null, newlyIssued: false };

  revalidatePath("/dashboard");

  return {
    ok: true,
    data: {
      ...grading,
      attemptId: attemptIns.id,
      attemptsUsed: usedCount + 1,
      maxAttempts: quiz.max_attempts,
      courseCompleted: cert.courseCompleted,
      certificateCode: cert.certificateCode,
      newlyIssuedCertificate: cert.newlyIssued,
    },
    message: grading.passed
      ? `مبارك! اجتزت الاختبار بنسبة ${grading.scorePercentage}%.`
      : `حصلت على ${grading.scorePercentage}% (نسبة النجاح المطلوبة ${quiz.pass_percentage}%).`,
  };
}

export async function updateDailyGoalAction(
  rawInput: unknown
): Promise<ActionResult<{ dailyGoalMinutes: number }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = updateDailyGoalSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "قيمة الهدف اليومي غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ daily_goal_minutes: parsed.data.dailyGoalMinutes })
    .eq("id", ctx.effectiveUser.userId);

  if (error) return { ok: false, error: "تعذر تحديث الهدف اليومي." };

  revalidatePath("/dashboard");
  return {
    ok: true,
    data: { dailyGoalMinutes: parsed.data.dailyGoalMinutes },
    message: "تم تحديث هدفك اليومي بنجاح.",
  };
}

export async function toggleCertificateNameVisibilityAction(rawInput: {
  courseId: string;
  hideName: boolean;
}): Promise<ActionResult<{ hideName: boolean }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = z
    .object({
      courseId: z.string().uuid(),
      hideName: z.boolean(),
    })
    .safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "معرّف الدورة غير صالح." };
  }

  const userId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `cert-privacy:${userId}`,
    limit: 30,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديل الخصوصية حالياً." };
  }

  const admin = createSupabaseAdminClient();
  const { data: cert, error } = await admin
    .from("certificates")
    .update({ hide_student_name: parsed.data.hideName })
    .eq("user_id", userId)
    .eq("course_id", parsed.data.courseId)
    .select("verification_code")
    .maybeSingle();

  if (error || !cert) {
    return { ok: false, error: "تعذر تحديث خصوصية الشهادة." };
  }

  await admin
    .from("profiles")
    .update({ hide_name_on_certificates: parsed.data.hideName })
    .eq("id", userId);

  revalidatePath("/dashboard");
  revalidatePath(`/certificates/${cert.verification_code}`);

  return {
    ok: true,
    data: { hideName: parsed.data.hideName },
    message: parsed.data.hideName
      ? "تم إخفاء اسمك من صفحة التحقق العامة للشهادة."
      : "تم إظهار اسمك في صفحة التحقق العامة للشهادة.",
  };
}

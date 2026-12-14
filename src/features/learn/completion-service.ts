import "server-only";

import { DEFAULT_SITE_CONFIG } from "@/config/site";
import { writeAuditLog } from "@/lib/audit";
import { generateCertificateVerificationCode } from "@/lib/certificates/code";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function formatUtcDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Updates `learning_daily_stats` and maintains `profiles.streak_count` + `last_active_date`.
 */
export async function recordLearningActivityAndStreak(params: {
  userId: string;
  deltaSeconds?: number;
  completedLesson?: boolean;
  submittedQuiz?: boolean;
}): Promise<void> {
  const admin = createSupabaseAdminClient();
  const now = new Date();
  const todayKey = formatUtcDateKey(now);
  const yesterdayKey = formatUtcDateKey(
    new Date(now.getTime() - 24 * 60 * 60 * 1000)
  );

  const deltaSec = Math.max(0, Math.min(1800, params.deltaSeconds ?? 0));
  const lessonInc = params.completedLesson ? 1 : 0;
  const quizInc = params.submittedQuiz ? 1 : 0;

  const [{ data: existingDay }, { data: profile }] = await Promise.all([
    admin
      .from("learning_daily_stats")
      .select("id, seconds_studied, lessons_completed, quizzes_submitted")
      .eq("user_id", params.userId)
      .eq("activity_date", todayKey)
      .maybeSingle(),
    admin
      .from("profiles")
      .select("streak_count, last_active_date")
      .eq("id", params.userId)
      .maybeSingle(),
  ]);

  if (existingDay) {
    await admin
      .from("learning_daily_stats")
      .update({
        seconds_studied: existingDay.seconds_studied + deltaSec,
        lessons_completed: existingDay.lessons_completed + lessonInc,
        quizzes_submitted: existingDay.quizzes_submitted + quizInc,
      })
      .eq("id", existingDay.id);
  } else {
    await admin.from("learning_daily_stats").insert({
      user_id: params.userId,
      activity_date: todayKey,
      seconds_studied: deltaSec,
      lessons_completed: lessonInc,
      quizzes_submitted: quizInc,
    });
  }

  if (profile && profile.last_active_date !== todayKey) {
    const nextStreak =
      profile.last_active_date === yesterdayKey
        ? Math.max(1, profile.streak_count + 1)
        : 1;
    await admin
      .from("profiles")
      .update({
        streak_count: nextStreak,
        last_active_date: todayKey,
      })
      .eq("id", params.userId);
  }
}

/**
 * Checks whether an actively enrolled student has completed 100% of published lessons
 * and passed 100% of published quizzes in `courseId`; if so, idempotently issues a certificate.
 */
export async function maybeIssueCourseCertificate(params: {
  userId: string;
  courseId: string;
  actorId?: string;
}): Promise<{
  courseCompleted: boolean;
  certificateCode: string | null;
  newlyIssued: boolean;
}> {
  const admin = createSupabaseAdminClient();

  const { data: enrollment } = await admin
    .from("enrollments")
    .select("id, status, expires_at")
    .eq("user_id", params.userId)
    .eq("course_id", params.courseId)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();

  if (
    !enrollment ||
    (enrollment.expires_at &&
      new Date(enrollment.expires_at).getTime() <= Date.now())
  ) {
    return {
      courseCompleted: false,
      certificateCode: null,
      newlyIssued: false,
    };
  }

  const [
    { data: existingCert },
    { data: course },
    { data: lessons },
    { data: quizzes },
  ] = await Promise.all([
    admin
      .from("certificates")
      .select("verification_code")
      .eq("user_id", params.userId)
      .eq("course_id", params.courseId)
      .maybeSingle(),
    admin
      .from("courses")
      .select("id, title_ar, status, deleted_at")
      .eq("id", params.courseId)
      .maybeSingle(),
    admin
      .from("lessons")
      .select("id")
      .eq("course_id", params.courseId)
      .eq("status", "published")
      .is("deleted_at", null),
    admin
      .from("quizzes")
      .select("id")
      .eq("course_id", params.courseId)
      .eq("status", "published")
      .is("deleted_at", null),
  ]);

  if (!course || course.deleted_at || course.status !== "published") {
    return {
      courseCompleted: false,
      certificateCode: null,
      newlyIssued: false,
    };
  }

  if (existingCert?.verification_code) {
    return {
      courseCompleted: true,
      certificateCode: existingCert.verification_code,
      newlyIssued: false,
    };
  }

  const lessonIds = (lessons ?? []).map((l) => l.id);
  const quizIds = (quizzes ?? []).map((q) => q.id);
  if (lessonIds.length === 0) {
    return {
      courseCompleted: false,
      certificateCode: null,
      newlyIssued: false,
    };
  }

  const [
    { data: completedProgress },
    { data: passedAttempts },
    { data: profile },
  ] = await Promise.all([
    admin
      .from("progress")
      .select("lesson_id")
      .eq("user_id", params.userId)
      .eq("course_id", params.courseId)
      .eq("completed", true)
      .in("lesson_id", lessonIds),
    quizIds.length > 0
      ? admin
          .from("attempts")
          .select("quiz_id")
          .eq("user_id", params.userId)
          .eq("passed", true)
          .in("quiz_id", quizIds)
      : Promise.resolve({ data: [] as Array<{ quiz_id: string }> }),
    admin
      .from("profiles")
      .select("full_name, hide_name_on_certificates")
      .eq("id", params.userId)
      .maybeSingle(),
  ]);

  const completedSet = new Set(
    (completedProgress ?? []).map((p) => p.lesson_id)
  );
  const passedQuizSet = new Set((passedAttempts ?? []).map((a) => a.quiz_id));

  const allLessonsDone = lessonIds.every((id) => completedSet.has(id));
  const allQuizzesPassed = quizIds.every((id) => passedQuizSet.has(id));

  if (!allLessonsDone || !allQuizzesPassed) {
    return {
      courseCompleted: false,
      certificateCode: null,
      newlyIssued: false,
    };
  }

  const code = generateCertificateVerificationCode();
  const studentName =
    profile?.full_name?.trim() || `طالب ${DEFAULT_SITE_CONFIG.platformNameAr}`;
  const hideName = Boolean(profile?.hide_name_on_certificates);

  const { data: inserted, error: insErr } = await admin
    .from("certificates")
    .insert({
      verification_code: code,
      user_id: params.userId,
      course_id: params.courseId,
      student_name_snapshot: studentName,
      hide_student_name: hideName,
      course_title_snapshot: course.title_ar,
    })
    .select("verification_code")
    .maybeSingle();

  if (insErr) {
    // Handle conflict on (user_id, course_id)
    const { data: raced } = await admin
      .from("certificates")
      .select("verification_code")
      .eq("user_id", params.userId)
      .eq("course_id", params.courseId)
      .maybeSingle();
    return {
      courseCompleted: Boolean(raced),
      certificateCode: raced?.verification_code ?? null,
      newlyIssued: false,
    };
  }

  const finalCode = inserted?.verification_code ?? code;

  await admin.from("notifications").insert({
    user_id: params.userId,
    title_ar: "مبارك إتمامك الدورة وإصدار الشهادة!",
    body_ar: `أتممت جميع متطلبات دورة "${course.title_ar}" بنجاح، وصدر لك رمز التحقق ${finalCode}.`,
    action_url: `/certificates/${finalCode}`,
    category: "certificate",
  });

  await writeAuditLog({
    actorId: params.actorId ?? params.userId,
    action: "certificate_issued",
    entityType: "certificates",
    entityId: null,
    beforeData: null,
    afterData: {
      course_id: params.courseId,
      user_id: params.userId,
      verification_code: finalCode,
    },
  });

  return {
    courseCompleted: true,
    certificateCode: finalCode,
    newlyIssued: true,
  };
}

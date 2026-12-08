import { QuizzesClient } from "@/features/admin/quizzes-client";
import { hasPermission, requireAdminPageAccess } from "@/lib/auth/session";
import { ayahRefSchema, type AyahReference } from "@/lib/quran/refs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

function parseSingleAyahRef(raw: unknown): AyahReference | null {
  const parsed = ayahRefSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export default async function AdminQuizzesPage() {
  const [authCtx, siteConfig] = await Promise.all([
    requireAdminPageAccess("quizzes.read"),
    getSiteConfig(),
  ]);

  const admin = createSupabaseAdminClient();

  const [
    coursesRes,
    lessonsRes,
    quizzesRes,
    questionsRes,
    optionsRes,
    audioRes,
  ] = await Promise.all([
    admin
      .from("courses")
      .select("id, title_ar")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin
      .from("lessons")
      .select("id, course_id, title_ar")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin
      .from("quizzes")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    admin
      .from("questions")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin.from("options").select("*").order("sort_order", { ascending: true }),
    admin
      .from("media_assets")
      .select("id, file_name, mime_type")
      .eq("bucket", "lesson-media")
      .eq("status", "ready")
      .is("deleted_at", null)
      .ilike("mime_type", "audio/%"),
  ]);

  const optionsByQuestion = new Map<
    string,
    Array<{
      id: string;
      labelAr: string;
      isCorrect: boolean;
      correctOrder: number | null;
      blankAnswer: string | null;
      sortOrder: number;
    }>
  >();

  for (const o of optionsRes.data ?? []) {
    const arr = optionsByQuestion.get(o.question_id) ?? [];
    arr.push({
      id: o.id,
      labelAr: o.label_ar,
      isCorrect: o.is_correct,
      correctOrder: o.correct_order,
      blankAnswer: o.blank_answer,
      sortOrder: o.sort_order,
    });
    optionsByQuestion.set(o.question_id, arr);
  }

  return (
    <QuizzesClient
      courses={(coursesRes.data ?? []).map((c) => ({
        id: c.id,
        titleAr: c.title_ar,
      }))}
      lessons={(lessonsRes.data ?? []).map((l) => ({
        id: l.id,
        courseId: l.course_id,
        titleAr: l.title_ar,
      }))}
      initialQuizzes={(quizzesRes.data ?? []).map((q) => ({
        id: q.id,
        courseId: q.course_id,
        lessonId: q.lesson_id,
        titleAr: q.title_ar,
        descriptionAr: q.description_ar ?? "",
        passPercentage: q.pass_percentage,
        maxAttempts: q.max_attempts,
        timeLimitMinutes: q.time_limit_minutes,
        shuffleQuestions: q.shuffle_questions,
        status: q.status,
      }))}
      initialQuestions={(questionsRes.data ?? []).map((qu) => ({
        id: qu.id,
        quizId: qu.quiz_id,
        questionType: qu.question_type,
        promptAr: qu.prompt_ar,
        ayahRef: parseSingleAyahRef(qu.ayah_ref),
        audioMediaId: qu.audio_media_id,
        explanationAr: qu.explanation_ar ?? "",
        points: qu.points,
        sortOrder: qu.sort_order,
        options: optionsByQuestion.get(qu.id) ?? [],
      }))}
      audioAssets={(audioRes.data ?? []).map((a) => ({
        id: a.id,
        fileName: a.file_name,
      }))}
      canWrite={hasPermission(authCtx.effectiveUser, "quizzes.write")}
      numeralStyle={siteConfig.numeralStyle}
    />
  );
}

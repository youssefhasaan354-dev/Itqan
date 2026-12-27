import Link from "next/link";
import { notFound } from "next/navigation";
import { Lock } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  LessonPlayerClient,
  type LessonResourceItem,
  type SyllabusLessonLink,
} from "@/features/learn/lesson-player-client";
import type { StudentQuizPayload } from "@/features/learn/quiz-engine-client";
import type { QuestionType } from "@/features/learn/quiz-grading";
import { getAuthSessionContext, hasPermission } from "@/lib/auth/session";
import { normalizeExternalLink } from "@/lib/links/external-links";
import { resolveLessonVideoPlayback } from "@/lib/media/provider";
import { getAuthorizedLessonMediaUrl } from "@/lib/media/signed-url";
import {
  parseAyahRefsJson,
  resolveLessonAyahGroups,
} from "@/lib/quran/lesson-ayahs";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function LearnLessonPage({
  params,
}: {
  params: Promise<{ courseSlug: string; lessonId: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [{ courseSlug, lessonId }, ctx, siteConfig] = await Promise.all([
    params,
    getAuthSessionContext(),
    getSiteConfig(),
  ]);

  if (
    !isVisibilityEnabled(siteConfig, "page_student_dashboard") ||
    !isVisibilityEnabled(siteConfig, "page_courses")
  ) {
    notFound();
  }

  const effectiveUser = ctx?.effectiveUser ?? null;
  const admin = createSupabaseAdminClient();

  const { data: course } = await admin
    .from("courses")
    .select(
      "id, slug, title_ar, teacher_id, status, video_open_mode, deleted_at"
    )
    .eq("slug", courseSlug)
    .is("deleted_at", null)
    .maybeSingle();

  if (!course) notFound();

  const isPrivileged =
    effectiveUser !== null &&
    (hasPermission(effectiveUser, "courses.read") ||
      course.teacher_id === effectiveUser.userId);

  if (course.status !== "published" && !isPrivileged) {
    notFound();
  }

  const { data: lesson } = await admin
    .from("lessons")
    .select("*")
    .eq("id", lessonId)
    .eq("course_id", course.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!lesson || (lesson.status !== "published" && !isPrivileged)) {
    notFound();
  }

  let isEnrolled = false;
  if (effectiveUser) {
    const { data: enr } = await admin
      .from("enrollments")
      .select("id, status, expires_at")
      .eq("user_id", effectiveUser.userId)
      .eq("course_id", course.id)
      .eq("status", "active")
      .is("deleted_at", null)
      .maybeSingle();

    isEnrolled =
      Boolean(enr) &&
      (!enr?.expires_at || new Date(enr.expires_at).getTime() > Date.now());
  }

  const canAccessLesson =
    isPrivileged || isEnrolled || Boolean(lesson.is_free_preview);

  if (!canAccessLesson) {
    return (
      <section
        dir="rtl"
        className="mx-auto max-w-2xl px-4 py-16 text-center sm:px-6"
      >
        <div className="space-y-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-8">
          <Lock
            className="mx-auto h-10 w-10 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            هذا الدرس متاح للمشتركين فقط
          </h1>
          <p className="text-sm text-[var(--text-muted)]">
            أتمم الاشتراك في دورة «{course.title_ar}» للوصول إلى جميع الدروس
            والملفات والاختبارات.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <Link
              href={`/courses/${course.slug}`}
              className="rounded-xl bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              الانتقال لصفحة الاشتراك
            </Link>
            {!effectiveUser && (
              <Link
                href={`/login?redirect=${encodeURIComponent(`/learn/${course.slug}/${lesson.id}`)}`}
                className="rounded-xl border border-[var(--border-gold)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-gold)]"
              >
                تسجيل الدخول
              </Link>
            )}
          </div>
        </div>
      </section>
    );
  }

  // Load ordered syllabus
  const [{ data: modules }, { data: allLessons }] = await Promise.all([
    admin
      .from("modules")
      .select("id, title_ar, sort_order")
      .eq("course_id", course.id)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin
      .from("lessons")
      .select(
        "id, module_id, title_ar, lesson_type, is_free_preview, duration_seconds, sort_order, status"
      )
      .eq("course_id", course.id)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
  ]);

  const visibleLessons = (allLessons ?? []).filter(
    (l) => isPrivileged || l.status === "published"
  );
  const modMap = new Map(
    (modules ?? []).map((m, idx) => [m.id, { ...m, idx }])
  );
  visibleLessons.sort((a, b) => {
    const ma = modMap.get(a.module_id)?.idx ?? 999;
    const mb = modMap.get(b.module_id)?.idx ?? 999;
    if (ma !== mb) return ma - mb;
    return a.sort_order - b.sort_order;
  });

  const currentIdx = visibleLessons.findIndex((l) => l.id === lesson.id);
  const prevLessonId =
    currentIdx > 0 ? (visibleLessons[currentIdx - 1]?.id ?? null) : null;
  const nextLessonId =
    currentIdx >= 0 && currentIdx < visibleLessons.length - 1
      ? (visibleLessons[currentIdx + 1]?.id ?? null)
      : null;

  // Resolve playback URLs via MediaProvider, Ayah refs strictly from ayahs table, and student progress/notes/bookmarks
  const [
    videoPlaybackRaw,
    audioPlaybackRaw,
    resolvedAyahGroups,
    resourcesRes,
    progressRes,
    bookmarkRes,
    notesRes,
    certRes,
    quizzesRes,
  ] = await Promise.all([
    resolveLessonVideoPlayback({
      lessonId: lesson.id,
      videoMediaId: lesson.video_media_id,
      externalVideoUrl: lesson.external_video_url,
    }),
    lesson.audio_media_id
      ? getAuthorizedLessonMediaUrl({
          lessonId: lesson.id,
          mediaId: lesson.audio_media_id,
          purpose: "audio",
        })
      : Promise.resolve(null),
    resolveLessonAyahGroups(parseAyahRefsJson(lesson.ayah_refs)),
    admin
      .from("lesson_resources")
      .select(
        "id, title_ar, media_id, external_url, provider, resource_kind, sort_order"
      )
      .eq("lesson_id", lesson.id)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    effectiveUser
      ? admin
          .from("progress")
          .select("lesson_id, watched_seconds, completed")
          .eq("user_id", effectiveUser.userId)
          .eq("course_id", course.id)
      : Promise.resolve({ data: [] }),
    effectiveUser
      ? admin
          .from("bookmarks")
          .select("id")
          .eq("user_id", effectiveUser.userId)
          .eq("target_type", "lesson")
          .eq("lesson_id", lesson.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    effectiveUser
      ? admin
          .from("notes")
          .select("id, body_text, updated_at")
          .eq("user_id", effectiveUser.userId)
          .eq("lesson_id", lesson.id)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
          .limit(50)
      : Promise.resolve({ data: [] }),
    effectiveUser
      ? admin
          .from("certificates")
          .select("verification_code")
          .eq("user_id", effectiveUser.userId)
          .eq("course_id", course.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("quizzes")
      .select("id, title_ar, description_ar, pass_percentage, max_attempts")
      .eq("course_id", course.id)
      .eq("lesson_id", lesson.id)
      .eq("status", "published")
      .is("deleted_at", null),
  ]);

  // Resolve resource metadata (supports both external links and legacy private media_assets)
  const resMediaIds = (resourcesRes.data ?? [])
    .map((r) => r.media_id)
    .filter((id): id is string => Boolean(id));
  const resMediaRows =
    resMediaIds.length > 0
      ? await admin
          .from("media_assets")
          .select("id, mime_type, size_bytes")
          .in("id", resMediaIds)
          .eq("status", "ready")
          .is("deleted_at", null)
      : { data: [] };
  const resMediaMap = new Map((resMediaRows.data ?? []).map((m) => [m.id, m]));
  const resources: LessonResourceItem[] = [];
  for (const r of resourcesRes.data ?? []) {
    if (r.external_url) {
      const norm = normalizeExternalLink(r.external_url);
      if (norm.ok) {
        resources.push({
          id: r.id,
          mediaId: null,
          titleAr: r.title_ar,
          mimeType: norm.data.providerLabelAr,
          sizeBytes: 0,
          externalUrl: norm.data.url,
          providerLabelAr: norm.data.providerLabelAr,
          embedUrl: norm.data.embedMode === "embed" ? norm.data.embedUrl : null,
        });
      }
      continue;
    }
    if (r.media_id && resMediaMap.has(r.media_id)) {
      const m = resMediaMap.get(r.media_id)!;
      resources.push({
        id: r.id,
        mediaId: r.media_id,
        titleAr: r.title_ar,
        mimeType: m.mime_type,
        sizeBytes: m.size_bytes,
        externalUrl: null,
        providerLabelAr: null,
        embedUrl: null,
      });
    }
  }

  // Load quizzes cleanly using student_quiz_options_view (NEVER exposing answer keys or pre-submission explanations!)
  const quizzesPayload: StudentQuizPayload[] = [];
  const rawQuizzes = quizzesRes.data ?? [];
  if (rawQuizzes.length > 0) {
    const userClient = await createSupabaseServerClient();
    const quizReader =
      effectiveUser && !ctx?.isImpersonating && userClient ? userClient : admin;

    for (const qz of rawQuizzes) {
      const [{ data: qRows }, { data: attRows }] = await Promise.all([
        admin
          .from("questions")
          .select(
            "id, question_type, prompt_ar, ayah_ref, audio_media_id, points, sort_order"
          )
          .eq("quiz_id", qz.id)
          .is("deleted_at", null)
          .order("sort_order", { ascending: true }),
        effectiveUser
          ? admin
              .from("attempts")
              .select("id, score_percentage, passed, submitted_at")
              .eq("quiz_id", qz.id)
              .eq("user_id", effectiveUser.userId)
              .order("submitted_at", { ascending: false })
              .limit(20)
          : Promise.resolve({ data: [] }),
      ]);

      const questionIds = (qRows ?? []).map((q) => q.id);
      const { data: viewOptions } =
        questionIds.length > 0 && (isEnrolled || isPrivileged)
          ? await quizReader
              .from("student_quiz_options_view")
              .select("id, question_id, label_ar, sort_order")
              .in("question_id", questionIds)
              .order("sort_order", { ascending: true })
          : { data: [] };

      const optMap = new Map<
        string,
        Array<{
          id: string;
          questionId: string;
          labelAr: string;
          sortOrder: number;
        }>
      >();
      for (const opt of viewOptions ?? []) {
        const arr = optMap.get(opt.question_id) ?? [];
        arr.push({
          id: opt.id,
          questionId: opt.question_id,
          labelAr: opt.label_ar,
          sortOrder: opt.sort_order,
        });
        optMap.set(opt.question_id, arr);
      }

      const resolvedQuestions = await Promise.all(
        (qRows ?? []).map(async (q) => ({
          id: q.id,
          questionType: q.question_type as QuestionType,
          promptAr: q.prompt_ar,
          audioMediaId: q.audio_media_id,
          points: q.points,
          sortOrder: q.sort_order,
          resolvedAyahs: q.ayah_ref
            ? await resolveLessonAyahGroups(parseAyahRefsJson(q.ayah_ref))
            : [],
          // Never send fill_blank option labels before submission
          options:
            q.question_type === "fill_blank" ? [] : (optMap.get(q.id) ?? []),
        }))
      );

      quizzesPayload.push({
        id: qz.id,
        titleAr: qz.title_ar,
        descriptionAr: qz.description_ar ?? "",
        passPercentage: qz.pass_percentage,
        maxAttempts: qz.max_attempts,
        attemptsUsed: (attRows ?? []).length,
        pastAttempts: (attRows ?? []).map((a) => ({
          id: a.id,
          scorePercentage: Number(a.score_percentage),
          passed: a.passed,
          submittedAt: a.submitted_at,
        })),
        questions: resolvedQuestions,
      });
    }
  }

  const progMap = new Map(
    (progressRes.data ?? []).map((p) => [p.lesson_id, p])
  );
  const currentProg = progMap.get(lesson.id);

  const syllabus: SyllabusLessonLink[] = visibleLessons.map((l) => ({
    id: l.id,
    titleAr: l.title_ar,
    lessonType: l.lesson_type,
    isFreePreview: l.is_free_preview,
    durationSeconds: l.duration_seconds,
    completed: Boolean(progMap.get(l.id)?.completed),
    moduleTitleAr: modMap.get(l.module_id)?.title_ar ?? "",
  }));

  const effectiveOpenMode =
    course.video_open_mode === "external" || course.video_open_mode === "embed"
      ? course.video_open_mode
      : siteConfig.defaultVideoOpenMode;

  const initialVideoPlayback =
    videoPlaybackRaw && videoPlaybackRaw.ok
      ? videoPlaybackRaw.mode === "storage_signed"
        ? {
            mode: "storage_signed" as const,
            url: videoPlaybackRaw.url,
            expiresInSeconds: videoPlaybackRaw.expiresInSeconds,
          }
        : {
            mode: "external_embed" as const,
            embedUrl: videoPlaybackRaw.embedUrl,
            watchUrl: videoPlaybackRaw.watchUrl,
            providerName: videoPlaybackRaw.providerName,
            openMode: effectiveOpenMode,
          }
      : null;

  return (
    <LessonPlayerClient
      course={{
        id: course.id,
        slug: course.slug,
        titleAr: course.title_ar,
      }}
      lesson={{
        id: lesson.id,
        titleAr: lesson.title_ar,
        descriptionAr: lesson.description_ar ?? "",
        lessonType: lesson.lesson_type,
        sanitizedHtml: sanitizeRichHtml(lesson.content_html ?? ""),
        videoMediaId: lesson.video_media_id,
        audioMediaId: lesson.audio_media_id,
        externalAudioUrl: (() => {
          if (!lesson.external_audio_url) return null;
          const norm = normalizeExternalLink(lesson.external_audio_url);
          return norm.ok
            ? {
                url: norm.data.url,
                providerLabelAr: norm.data.providerLabelAr,
              }
            : null;
        })(),
        durationSeconds: lesson.duration_seconds,
        isFreePreview: lesson.is_free_preview,
      }}
      syllabus={syllabus}
      prevLessonId={prevLessonId}
      nextLessonId={nextLessonId}
      initialVideoPlayback={initialVideoPlayback}
      videoCompletionThresholdPct={siteConfig.videoCompletionThresholdPct}
      initialAudioUrl={
        audioPlaybackRaw && audioPlaybackRaw.ok ? audioPlaybackRaw.url : null
      }
      initialAudioExpiresIn={
        audioPlaybackRaw && audioPlaybackRaw.ok
          ? audioPlaybackRaw.expiresInSeconds
          : null
      }
      resources={resources}
      resolvedAyahGroups={resolvedAyahGroups}
      initialProgress={{
        watchedSeconds: currentProg?.watched_seconds ?? 0,
        completed: Boolean(currentProg?.completed),
      }}
      initialBookmarked={Boolean(bookmarkRes.data)}
      initialNotes={(notesRes.data ?? []).map((n) => ({
        id: n.id,
        bodyText: n.body_text,
        updatedAt: n.updated_at,
      }))}
      quizzes={quizzesPayload}
      isAuthenticated={Boolean(effectiveUser)}
      isEnrolled={isEnrolled || isPrivileged}
      initialCertificateCode={certRes.data?.verification_code ?? null}
    />
  );
}

"use client";

import Link from "next/link";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  PlayCircle,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { SacredCelebrationNotice } from "@/components/motion/sacred-motion";
import { LessonAyahBlock } from "@/components/quran/lesson-ayah-block";
import { saveLessonProgressAction } from "@/features/learn/learn-actions";
import {
  LessonNotesBookmarks,
  type LessonNoteItem,
} from "@/features/learn/lesson-notes-bookmarks";
import {
  QuizEngineClient,
  type StudentQuizPayload,
} from "@/features/learn/quiz-engine-client";
import { YouTubeEmbedPlayer } from "@/features/learn/youtube-embed-player";
import {
  fetchFreshLessonMediaUrl,
  useSignedLessonMedia,
} from "@/lib/media/client-signed-url";
import { formatDigits } from "@/lib/numerals";
import type { ResolvedAyahGroup } from "@/lib/quran/lesson-ayahs";

export interface SyllabusLessonLink {
  id: string;
  titleAr: string;
  lessonType: string;
  isFreePreview: boolean;
  durationSeconds: number;
  completed: boolean;
  moduleTitleAr: string;
}

export interface LessonResourceItem {
  id: string;
  mediaId: string | null;
  titleAr: string;
  mimeType: string;
  sizeBytes: number;
  externalUrl?: string | null;
  providerLabelAr?: string | null;
  embedUrl?: string | null;
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export function LessonPlayerClient({
  course,
  lesson,
  syllabus,
  prevLessonId,
  nextLessonId,
  initialVideoPlayback,
  videoCompletionThresholdPct = 80,
  initialAudioUrl,
  initialAudioExpiresIn,
  resources,
  resolvedAyahGroups,
  initialProgress,
  initialBookmarked,
  initialNotes,
  quizzes,
  isAuthenticated,
  isEnrolled,
  initialCertificateCode,
}: {
  course: { id: string; slug: string; titleAr: string };
  lesson: {
    id: string;
    titleAr: string;
    descriptionAr: string;
    lessonType: string;
    sanitizedHtml: string;
    videoMediaId: string | null;
    audioMediaId: string | null;
    externalAudioUrl?: { url: string; providerLabelAr: string } | null;
    durationSeconds: number;
    isFreePreview: boolean;
  };
  syllabus: SyllabusLessonLink[];
  prevLessonId: string | null;
  nextLessonId: string | null;
  initialVideoPlayback:
    | {
        mode: "storage_signed";
        url: string;
        expiresInSeconds: number;
      }
    | {
        mode: "external_embed";
        embedUrl: string;
        watchUrl: string;
        providerName: string;
        openMode: "embed" | "external";
      }
    | null;
  videoCompletionThresholdPct?: number;
  initialAudioUrl: string | null;
  initialAudioExpiresIn: number | null;
  resources: LessonResourceItem[];
  resolvedAyahGroups: ResolvedAyahGroup[];
  initialProgress: { watchedSeconds: number; completed: boolean };
  initialBookmarked: boolean;
  initialNotes: LessonNoteItem[];
  quizzes: StudentQuizPayload[];
  isAuthenticated: boolean;
  isEnrolled: boolean;
  initialCertificateCode: string | null;
}) {
  const [completed, setCompleted] = useState(initialProgress.completed);
  const [watchedSeconds, setWatchedSeconds] = useState(
    initialProgress.watchedSeconds
  );
  const [playbackRate, setPlaybackRate] = useState(1);
  const [certificateCode, setCertificateCode] = useState(
    initialCertificateCode
  );
  const [progressBanner, setProgressBanner] = useState<string | null>(null);
  const [resourceLoadingId, setResourceLoadingId] = useState<string | null>(
    null
  );
  const [isPending, startTransition] = useTransition();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const lastSavedSecRef = useRef(initialProgress.watchedSeconds);
  const resumeAppliedRef = useRef(false);

  const signedVideo = useSignedLessonMedia(
    lesson.id,
    lesson.videoMediaId,
    initialVideoPlayback?.mode === "storage_signed"
      ? initialVideoPlayback.url
      : null,
    {
      purpose: "video",
      initialExpiresInSeconds:
        initialVideoPlayback?.mode === "storage_signed"
          ? initialVideoPlayback.expiresInSeconds
          : undefined,
    }
  );

  const signedAudio = useSignedLessonMedia(
    lesson.id,
    lesson.audioMediaId,
    initialAudioUrl,
    {
      purpose: "audio",
      initialExpiresInSeconds: initialAudioExpiresIn ?? undefined,
    }
  );

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playbackRate;
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  const persistProgress = useCallback(
    async (nextSec: number, explicitCompleted?: boolean) => {
      if (!isEnrolled) return;
      const safeSec = Math.max(0, Math.floor(nextSec));
      const delta = Math.max(0, safeSec - lastSavedSecRef.current);
      lastSavedSecRef.current = safeSec;
      setWatchedSeconds(safeSec);

      const res = await saveLessonProgressAction({
        courseId: course.id,
        lessonId: lesson.id,
        watchedSeconds: safeSec,
        deltaSeconds: Math.min(delta, 1800),
        playbackRate,
        completed: explicitCompleted,
      });

      if (res.ok) {
        setCompleted(res.data.completed);
        if (res.data.certificateCode) {
          setCertificateCode(res.data.certificateCode);
        }
        if (explicitCompleted !== undefined) {
          setProgressBanner(res.message);
        }
      } else if (explicitCompleted !== undefined) {
        setProgressBanner(res.error);
      }
    },
    [course.id, isEnrolled, lesson.id, playbackRate]
  );

  // Save progress periodically every 15s while media is playing
  useEffect(() => {
    if (!isEnrolled) return;
    const timer = setInterval(() => {
      const mediaEl = videoRef.current ?? audioRef.current;
      if (mediaEl && !mediaEl.paused && Number.isFinite(mediaEl.currentTime)) {
        void persistProgress(mediaEl.currentTime);
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [isEnrolled, persistProgress]);

  function handleLoadedMetadata(el: HTMLMediaElement) {
    el.playbackRate = playbackRate;
    if (!resumeAppliedRef.current && initialProgress.watchedSeconds > 2) {
      const target =
        el.duration && Number.isFinite(el.duration)
          ? Math.min(
              initialProgress.watchedSeconds,
              Math.max(0, el.duration - 2)
            )
          : initialProgress.watchedSeconds;
      if (target > 0) {
        el.currentTime = target;
      }
      resumeAppliedRef.current = true;
    }
  }

  async function openResource(mediaId: string) {
    setResourceLoadingId(mediaId);
    try {
      const fresh = await fetchFreshLessonMediaUrl(lesson.id, mediaId, fetch, {
        purpose: "resource",
      });
      window.open(fresh.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setProgressBanner(
        err instanceof Error ? err.message : "تعذر فتح المرفق."
      );
    } finally {
      setResourceLoadingId(null);
    }
  }

  const completedCount = syllabus.filter((s) =>
    s.id === lesson.id ? completed : s.completed
  ).length;
  const pct =
    syllabus.length > 0
      ? Math.round((completedCount / syllabus.length) * 100)
      : 0;

  return (
    <div
      dir="rtl"
      className="mx-auto grid max-w-7xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_320px] lg:px-8"
    >
      <div className="space-y-6">
        {/* Top Breadcrumb & Completion Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4">
          <div>
            <Link
              href={`/courses/${course.slug}`}
              className="text-xs font-medium text-[var(--accent-gold)] hover:underline"
            >
              ← {course.titleAr}
            </Link>
            <h1 className="font-display mt-1 text-2xl font-bold text-[var(--text-primary)]">
              {lesson.titleAr}
            </h1>
            {lesson.isFreePreview && !isEnrolled && (
              <span className="mt-1 inline-block rounded-lg bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-success-text)]">
                معاينة مجانية مفتوحة
              </span>
            )}
          </div>

          {isEnrolled && (
            <button
              type="button"
              disabled={isPending}
              onClick={() =>
                startTransition(async () => {
                  const currentSec =
                    videoRef.current?.currentTime ??
                    audioRef.current?.currentTime ??
                    watchedSeconds;
                  await persistProgress(currentSec, !completed);
                })
              }
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                completed
                  ? "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
                  : "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              }`}
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {completed ? "مكتمل (اضغط للتراجع)" : "تسجيل إتمام الدرس"}
              </span>
            </button>
          )}
        </div>

        {completed && (
          <SacredCelebrationNotice
            titleAr="أحسنت! أتممت هذا الدرس بنجاح"
            subtitleAr={
              nextLessonId
                ? "يمكنك الانتقال للدرس التالي أو مراجعة التمارين والملاحظات."
                : "أتممت عرض الدرس؛ واصل المراجعة والإتمام للحصول على الشهادة."
            }
          />
        )}

        {certificateCode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4 text-xs text-[var(--status-success-text)]">
            <div className="flex items-center gap-2 font-semibold">
              <Award className="h-5 w-5" aria-hidden="true" />
              <span>أتممت جميع متطلبات هذه الدورة بنجاح وصدرت شهادتك!</span>
            </div>
            <Link
              href={`/certificates/${certificateCode}`}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)]"
            >
              عرض الشهادة والتحقق
            </Link>
          </div>
        )}

        {progressBanner && (
          <p
            role="status"
            className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs"
          >
            {progressBanner}
          </p>
        )}

        {/* Video Player (Storage Signed URL with auto-refresh OR safe External Embed) */}
        {initialVideoPlayback && (
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            {initialVideoPlayback.mode === "storage_signed" ? (
              signedVideo.error ? (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-600">
                  {signedVideo.error}
                </p>
              ) : (
                <video
                  ref={videoRef}
                  controls
                  playsInline
                  src={signedVideo.url ?? undefined}
                  onLoadedMetadata={(e) =>
                    handleLoadedMetadata(e.currentTarget)
                  }
                  onPause={(e) =>
                    void persistProgress(e.currentTarget.currentTime)
                  }
                  onEnded={(e) =>
                    void persistProgress(e.currentTarget.currentTime, true)
                  }
                  onError={() => void signedVideo.handlePlaybackError()}
                  className="aspect-video w-full rounded-xl bg-black"
                />
              )
            ) : initialVideoPlayback.providerName === "youtube" &&
              initialVideoPlayback.openMode === "external" ? (
              <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-[var(--border-gold)] bg-[var(--bg-primary)] p-8 text-center">
                <PlayCircle
                  className="h-10 w-10 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <div className="space-y-1">
                  <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                    مشاهدة الدرس عبر يوتيوب
                  </h2>
                  <p className="text-xs text-[var(--text-muted)]">
                    تُفتح هذه الحلقة مباشرة على منصة يوتيوب، ثم يمكنك تسجيل إتمام
                    الدرس ومراجعة الآيات والملاحظات والاختبار هنا.
                  </p>
                </div>
                <a
                  href={initialVideoPlayback.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-6 py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
                >
                  <span>فتح الدرس في يوتيوب</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            ) : initialVideoPlayback.providerName === "youtube" ? (
              <YouTubeEmbedPlayer
                embedUrl={initialVideoPlayback.embedUrl}
                titleAr={lesson.titleAr}
                initialWatchedSeconds={initialProgress.watchedSeconds}
                initialCompleted={completed}
                completionThresholdPct={videoCompletionThresholdPct}
                isEnrolled={isEnrolled}
                onSaveProgress={(sec, done) => void persistProgress(sec, done)}
              />
            ) : (
              <iframe
                src={initialVideoPlayback.embedUrl}
                title={lesson.titleAr}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="aspect-video w-full rounded-xl border-0"
              />
            )}

            {initialVideoPlayback.mode === "storage_signed" && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                <div className="flex items-center gap-1.5">
                  <Gauge className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>سرعة التشغيل:</span>
                  {SPEED_OPTIONS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setPlaybackRate(sp)}
                      className={`rounded-lg px-2 py-1 text-[11px] font-medium ${
                        playbackRate === sp
                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                          : "border border-[var(--border-subtle)] bg-[var(--bg-primary)]"
                      }`}
                    >
                      {sp}x
                    </button>
                  ))}
                </div>
                <span>
                  آخر موضع محفوظ: {formatDigits(Math.floor(watchedSeconds))}{" "}
                  ثانية
                </span>
              </div>
            )}
          </div>
        )}

        {/* External Audio Link (Links-Only Hub) */}
        {!lesson.audioMediaId && lesson.externalAudioUrl && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs">
            <div>
              <p className="font-semibold text-[var(--accent-gold)]">
                التسجيل الصوتي للدرس
              </p>
              <p className="mt-0.5 text-[var(--text-muted)]">
                مستضاف خارجياً على {lesson.externalAudioUrl.providerLabelAr}
              </p>
            </div>
            <a
              href={lesson.externalAudioUrl.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)]"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              <span>فتح في التطبيق</span>
            </a>
          </div>
        )}

        {/* Audio Player (if lesson has legacy audioMediaId) */}
        {lesson.audioMediaId && (
          <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--accent-gold)]">
                التسجيل الصوتي للدرس
              </span>
              <div className="flex items-center gap-1">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => setPlaybackRate(sp)}
                    className={`rounded-lg px-2 py-0.5 text-[11px] ${
                      playbackRate === sp
                        ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                        : "border border-[var(--border-subtle)]"
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>
            {signedAudio.error ? (
              <p className="text-xs text-red-600">{signedAudio.error}</p>
            ) : (
              signedAudio.url && (
                <audio
                  ref={audioRef}
                  controls
                  src={signedAudio.url}
                  onLoadedMetadata={(e) =>
                    handleLoadedMetadata(e.currentTarget)
                  }
                  onPause={(e) =>
                    void persistProgress(e.currentTarget.currentTime)
                  }
                  onEnded={(e) =>
                    void persistProgress(e.currentTarget.currentTime, true)
                  }
                  onError={() => void signedAudio.handlePlaybackError()}
                  className="w-full"
                />
              )
            )}
          </div>
        )}

        {/* Quranic Ayahs strictly from ayahs table via ayah_refs */}
        <LessonAyahBlock groups={resolvedAyahGroups} />

        {/* Sanitized Lesson Body / Description */}
        {(lesson.descriptionAr || lesson.sanitizedHtml) && (
          <article className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            {lesson.descriptionAr && (
              <p className="text-sm text-[var(--text-secondary)]">
                {lesson.descriptionAr}
              </p>
            )}
            {lesson.sanitizedHtml && (
              <div
                className="prose prose-sm dark:prose-invert max-w-none leading-relaxed text-[var(--text-primary)]"
                dangerouslySetInnerHTML={{ __html: lesson.sanitizedHtml }}
              />
            )}
          </article>
        )}

        {/* Lesson PDF / Downloadable Resources */}
        {resources.length > 0 && (
          <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
              <FileText
                className="h-4 w-4 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span>المرفقات والملفات التعليمية</span>
            </h2>
            <div className="space-y-3">
              {resources.map((res) => (
                <div
                  key={res.id}
                  className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[var(--text-primary)]">
                        {res.titleAr}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {res.externalUrl
                          ? `رابط خارجي (${res.providerLabelAr ?? res.mimeType})`
                          : `${res.mimeType} • ${formatDigits(
                              Math.max(1, Math.round(res.sizeBytes / 1024))
                            )} ك.ب`}
                      </p>
                    </div>
                    {res.externalUrl ? (
                      <a
                        href={res.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
                      >
                        <ExternalLink
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>فتح في التطبيق</span>
                      </a>
                    ) : (
                      res.mediaId && (
                        <button
                          type="button"
                          disabled={resourceLoadingId === res.mediaId}
                          onClick={() => void openResource(res.mediaId!)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
                        >
                          <Download
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>
                            {resourceLoadingId === res.mediaId
                              ? "جارٍ التجهيز..."
                              : "عرض / تحميل"}
                          </span>
                        </button>
                      )
                    )}
                  </div>
                  {res.embedUrl && (
                    <iframe
                      src={res.embedUrl}
                      title={res.titleAr}
                      loading="lazy"
                      sandbox="allow-scripts allow-same-origin allow-presentation"
                      referrerPolicy="no-referrer"
                      className="h-72 w-full rounded-lg border border-[var(--border-subtle)]"
                    />
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Lesson Quizzes */}
        {quizzes.map((quiz) => (
          <QuizEngineClient
            key={quiz.id}
            lessonId={lesson.id}
            quiz={quiz}
            isEnrolled={isEnrolled}
            onQuizPassed={(code) => {
              if (code) setCertificateCode(code);
            }}
          />
        ))}

        {/* Student Notes & Bookmarks */}
        <LessonNotesBookmarks
          lessonId={lesson.id}
          courseId={course.id}
          lessonTitle={lesson.titleAr}
          initialBookmarked={initialBookmarked}
          initialNotes={initialNotes}
          isAuthenticated={isAuthenticated}
        />

        {/* Prev / Next Navigation */}
        <nav
          aria-label="التنقل بين الدروس"
          className="flex flex-wrap items-center justify-between gap-3 pt-2"
        >
          {prevLessonId ? (
            <Link
              href={`/learn/${course.slug}/${prevLessonId}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span>الدرس السابق</span>
            </Link>
          ) : (
            <span />
          )}

          {nextLessonId && (
            <Link
              href={`/learn/${course.slug}/${nextLessonId}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              <span>الدرس التالي</span>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Link>
          )}
        </nav>
      </div>

      {/* Course Syllabus Sidebar */}
      <aside aria-label="منهج الدورة" className="space-y-4">
        <div className="sticky top-6 space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
          <div>
            <p className="text-xs text-[var(--text-muted)]">منهج الدورة</p>
            <h2 className="font-display mt-0.5 text-base font-bold text-[var(--text-primary)]">
              {course.titleAr}
            </h2>
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="نسبة التقدم في الدورة"
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-primary)]"
            >
              <div
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[var(--text-muted)]">
              تم إتمام {formatDigits(completedCount)} من{" "}
              {formatDigits(syllabus.length)} دروس ({formatDigits(pct)}%)
            </p>
          </div>

          <ul className="max-h-[65vh] space-y-1.5 overflow-y-auto text-xs">
            {syllabus.map((item) => {
              const isCurrent = item.id === lesson.id;
              const isDone = isCurrent ? completed : item.completed;
              const canOpen = isEnrolled || item.isFreePreview;

              return (
                <li key={item.id}>
                  {canOpen ? (
                    <Link
                      href={`/learn/${course.slug}/${item.id}`}
                      aria-current={isCurrent ? "page" : undefined}
                      className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 transition-colors ${
                        isCurrent
                          ? "border-[var(--accent-gold)] bg-[var(--bg-primary)] font-semibold text-[var(--text-primary)]"
                          : "border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-primary)]/60"
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success-text)]"
                          aria-hidden="true"
                        />
                      ) : isCurrent ? (
                        <PlayCircle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-gold)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Circle
                          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]"
                          aria-hidden="true"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{item.titleAr}</p>
                        <p className="text-[10px] text-[var(--text-muted)]">
                          {item.moduleTitleAr}
                        </p>
                      </div>
                    </Link>
                  ) : (
                    <div className="flex items-start gap-2 rounded-xl px-3 py-2 text-[var(--text-muted)] opacity-60">
                      <Circle className="mt-0.5 h-4 w-4 shrink-0" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate">{item.titleAr}</p>
                        <p className="text-[10px]">مقفل للمشتركين</p>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </aside>
    </div>
  );
}

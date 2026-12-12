"use client";

import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  Award,
  CheckCircle2,
  HelpCircle,
  Volume2,
  XCircle,
} from "lucide-react";
import { useState, useTransition } from "react";
import { submitQuizAttemptAction } from "@/features/learn/learn-actions";
import type {
  GradedQuestionFeedback,
  QuestionType,
  SubmittedQuestionAnswer,
} from "@/features/learn/quiz-grading";
import { useSignedLessonMedia } from "@/lib/media/client-signed-url";
import { formatDigits } from "@/lib/numerals";
import type { ResolvedAyahGroup } from "@/lib/quran/lesson-ayahs";

export interface StudentQuizOption {
  id: string;
  questionId: string;
  labelAr: string;
  sortOrder: number;
}

export interface StudentQuizQuestion {
  id: string;
  questionType: QuestionType;
  promptAr: string;
  audioMediaId: string | null;
  points: number;
  sortOrder: number;
  resolvedAyahs: ResolvedAyahGroup[];
  options: StudentQuizOption[];
}

export interface StudentQuizPayload {
  id: string;
  titleAr: string;
  descriptionAr: string;
  passPercentage: number;
  maxAttempts: number | null;
  attemptsUsed: number;
  pastAttempts: Array<{
    id: string;
    scorePercentage: number;
    passed: boolean;
    submittedAt: string | null;
  }>;
  questions: StudentQuizQuestion[];
}

function QuestionAudioPlayer({
  lessonId,
  quizId,
  mediaId,
}: {
  lessonId: string;
  quizId: string;
  mediaId: string;
}) {
  const { url, error, refreshing, handlePlaybackError } = useSignedLessonMedia(
    lessonId,
    mediaId,
    null,
    { purpose: "quiz_audio", quizId }
  );

  if (error) {
    return (
      <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-2 text-xs text-red-600">
        {error}
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-[var(--accent-gold)]">
        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>
          {refreshing ? "جارٍ تجهيز المقطع الصوتي..." : "استمع للمقطع الصوتي:"}
        </span>
      </div>
      {url && (
        <audio
          controls
          src={url}
          onError={() => void handlePlaybackError()}
          className="w-full"
        />
      )}
    </div>
  );
}

export function QuizEngineClient({
  lessonId,
  quiz,
  isEnrolled,
  onQuizPassed,
}: {
  lessonId: string;
  quiz: StudentQuizPayload;
  isEnrolled: boolean;
  onQuizPassed?: (certificateCode: string | null) => void;
}) {
  const [selectedChoice, setSelectedChoice] = useState<Record<string, string>>(
    {}
  );
  const [fillBlanks, setFillBlanks] = useState<Record<string, string>>({});
  const [orderingState, setOrderingState] = useState<Record<string, string[]>>(
    () => {
      const init: Record<string, string[]> = {};
      for (const q of quiz.questions) {
        if (q.questionType === "ordering") {
          init[q.id] = q.options.map((o) => o.id);
        }
      }
      return init;
    }
  );

  const [attemptsUsed, setAttemptsUsed] = useState(quiz.attemptsUsed);
  const [pastAttempts, setPastAttempts] = useState(quiz.pastAttempts);
  const [result, setResult] = useState<{
    scorePercentage: number;
    passed: boolean;
    earnedPoints: number;
    totalPoints: number;
    feedbackMap: Map<string, GradedQuestionFeedback>;
    certificateCode: string | null;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const limitReached =
    quiz.maxAttempts !== null && attemptsUsed >= quiz.maxAttempts;

  function moveOrderItem(qId: string, idx: number, dir: -1 | 1) {
    setOrderingState((prev) => {
      const arr = [...(prev[qId] ?? [])];
      const target = idx + dir;
      if (target < 0 || target >= arr.length) return prev;
      const tmp = arr[idx];
      const swp = arr[target];
      if (!tmp || !swp) return prev;
      arr[idx] = swp;
      arr[target] = tmp;
      return { ...prev, [qId]: arr };
    });
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    const answersPayload: Record<string, SubmittedQuestionAnswer> = {};
    for (const q of quiz.questions) {
      if (
        q.questionType === "mcq" ||
        q.questionType === "true_false" ||
        q.questionType === "audio"
      ) {
        const picked = selectedChoice[q.id];
        if (!picked) {
          setErrorMsg("يرجى الإجابة عن جميع الأسئلة قبل التسليم.");
          return;
        }
        answersPayload[q.id] = {
          type: q.questionType,
          selectedOptionId: picked,
        };
      } else if (q.questionType === "ordering") {
        const seq = orderingState[q.id] ?? [];
        if (seq.length === 0) {
          setErrorMsg("يرجى ترتيب عناصر السؤال.");
          return;
        }
        answersPayload[q.id] = {
          type: "ordering",
          orderedOptionIds: seq,
        };
      } else if (q.questionType === "fill_blank") {
        const txt = (fillBlanks[q.id] ?? "").trim();
        if (!txt) {
          setErrorMsg("يرجى كتابة الإجابة في حقل إكمال الفراغ.");
          return;
        }
        answersPayload[q.id] = {
          type: "fill_blank",
          textAnswer: txt,
        };
      }
    }

    startTransition(async () => {
      const res = await submitQuizAttemptAction({
        quizId: quiz.id,
        lessonId,
        answers: answersPayload,
      });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }

      const fMap = new Map<string, GradedQuestionFeedback>(
        res.data.perQuestion.map((f) => [f.questionId, f])
      );

      setAttemptsUsed(res.data.attemptsUsed);
      setPastAttempts((prev) => [
        {
          id: res.data.attemptId,
          scorePercentage: res.data.scorePercentage,
          passed: res.data.passed,
          submittedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      setResult({
        scorePercentage: res.data.scorePercentage,
        passed: res.data.passed,
        earnedPoints: res.data.earnedPoints,
        totalPoints: res.data.totalPoints,
        feedbackMap: fMap,
        certificateCode: res.data.certificateCode,
      });

      if (res.data.passed) {
        onQuizPassed?.(res.data.certificateCode);
      }
    });
  }

  return (
    <section
      dir="rtl"
      className="space-y-5 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-gold)]">
            <HelpCircle className="h-4 w-4" aria-hidden="true" />
            <span>اختبار تفاعلي</span>
          </div>
          <h2 className="font-display mt-1 text-xl font-bold text-[var(--text-primary)]">
            {quiz.titleAr}
          </h2>
          {quiz.descriptionAr && (
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {quiz.descriptionAr}
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5">
            درجة النجاح: {formatDigits(quiz.passPercentage)}%
          </span>
          <span className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5">
            المحاولات:{" "}
            {quiz.maxAttempts !== null
              ? `${formatDigits(attemptsUsed)} / ${formatDigits(quiz.maxAttempts)}`
              : formatDigits(attemptsUsed)}
          </span>
        </div>
      </div>

      {!isEnrolled ? (
        <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
          الاختبارات والتصحيح متاحان للمشتركين في الدورة فقط. اشترك في الدورة
          للتمكن من تسليم إجاباتك وحفظ درجاتك.
        </p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
          {quiz.questions.map((q, qIdx) => {
            const verdict = result?.feedbackMap.get(q.id);
            const optionMap = new Map(q.options.map((o) => [o.id, o]));

            return (
              <div
                key={q.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {formatDigits(qIdx + 1)}. {q.promptAr}
                  </p>
                  <span className="shrink-0 rounded-lg bg-[var(--bg-secondary)] px-2 py-0.5 text-[11px] text-[var(--text-muted)]">
                    {formatDigits(q.points)} نقطة
                  </span>
                </div>

                {q.resolvedAyahs.length > 0 && (
                  <div className="font-quran rounded-xl border border-[var(--border-gold)]/50 bg-[var(--bg-elevated)] p-3 text-xl leading-loose">
                    {q.resolvedAyahs.map((g) =>
                      g.ayahs.map((a) => (
                        <span key={`${a.surahNumber}:${a.ayahNumber}`}>
                          {a.textUthmani} ﴿{formatDigits(a.ayahNumber)}﴾{" "}
                        </span>
                      ))
                    )}
                  </div>
                )}

                {q.questionType === "audio" && q.audioMediaId && (
                  <QuestionAudioPlayer
                    lessonId={lessonId}
                    quizId={quiz.id}
                    mediaId={q.audioMediaId}
                  />
                )}

                {(q.questionType === "mcq" ||
                  q.questionType === "true_false" ||
                  q.questionType === "audio") && (
                  <div className="space-y-2">
                    {q.options.map((opt) => (
                      <label
                        key={opt.id}
                        className={`flex cursor-pointer items-center gap-2.5 rounded-xl border p-3 text-xs transition-colors ${
                          selectedChoice[q.id] === opt.id
                            ? "border-[var(--accent-gold)] bg-[var(--bg-elevated)] font-semibold"
                            : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60"
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          value={opt.id}
                          checked={selectedChoice[q.id] === opt.id}
                          onChange={() =>
                            setSelectedChoice((prev) => ({
                              ...prev,
                              [q.id]: opt.id,
                            }))
                          }
                        />
                        <span>{opt.labelAr}</span>
                      </label>
                    ))}
                  </div>
                )}

                {q.questionType === "ordering" && (
                  <div className="space-y-2">
                    <p className="text-[11px] text-[var(--text-muted)]">
                      رتّب العناصر من الأعلى إلى الأسفل بالترتيب الصحيح:
                    </p>
                    {(orderingState[q.id] ?? []).map((optId, idx, list) => {
                      const opt = optionMap.get(optId);
                      if (!opt) return null;
                      return (
                        <div
                          key={opt.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
                        >
                          <span>
                            {formatDigits(idx + 1)}. {opt.labelAr}
                          </span>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="تحريك للأعلى"
                              disabled={idx === 0}
                              onClick={() => moveOrderItem(q.id, idx, -1)}
                              className="rounded-lg border border-[var(--border-subtle)] p-1 disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              aria-label="تحريك للأسفل"
                              disabled={idx === list.length - 1}
                              onClick={() => moveOrderItem(q.id, idx, 1)}
                              className="rounded-lg border border-[var(--border-subtle)] p-1 disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {q.questionType === "fill_blank" && (
                  <input
                    type="text"
                    value={fillBlanks[q.id] ?? ""}
                    onChange={(e) =>
                      setFillBlanks((prev) => ({
                        ...prev,
                        [q.id]: e.target.value,
                      }))
                    }
                    placeholder="اكتب الإجابة الصحيحة هنا..."
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2.5 text-sm"
                  />
                )}

                {verdict && (
                  <div
                    className={`rounded-xl border p-3 text-xs ${
                      verdict.isCorrect
                        ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
                        : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-semibold">
                      {verdict.isCorrect ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>
                        {verdict.isCorrect ? "إجابة صحيحة" : "إجابة غير صحيحة"}{" "}
                        ({formatDigits(verdict.earnedPoints)} /{" "}
                        {formatDigits(verdict.totalPoints)})
                      </span>
                    </div>
                    {verdict.explanationAr && (
                      <p className="mt-1 leading-relaxed">
                        التوضيح: {verdict.explanationAr}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {errorMsg && (
            <p
              role="alert"
              className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-600"
            >
              {errorMsg}
            </p>
          )}

          {result && (
            <div
              role="status"
              className={`rounded-2xl border p-4 text-xs ${
                result.passed
                  ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200"
              }`}
            >
              <p className="text-sm font-bold">
                النتيجة: {formatDigits(result.scorePercentage)}% (
                {formatDigits(result.earnedPoints)} من{" "}
                {formatDigits(result.totalPoints)} نقطة) —{" "}
                {result.passed ? "ناجح" : "لم تبلغ نسبة النجاح بعد"}
              </p>
              {result.certificateCode && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Award className="h-4 w-4" aria-hidden="true" />
                  <span>مبارك! صدرت شهادتك لإتمام الدورة:</span>
                  <Link
                    href={`/certificates/${result.certificateCode}`}
                    className="font-mono font-bold underline"
                  >
                    {result.certificateCode}
                  </Link>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={isPending || limitReached}
              className="rounded-xl bg-[var(--accent-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              {isPending
                ? "جارٍ التصحيح الخادمي..."
                : limitReached
                  ? "استنفدت المحاولات المسموحة"
                  : "تسليم الإجابات للتصحيح"}
            </button>

            {pastAttempts[0] && (
              <p className="text-xs text-[var(--text-muted)]">
                آخر درجة: {formatDigits(pastAttempts[0].scorePercentage)}% (
                {pastAttempts[0].passed ? "اجتاز" : "لم يجتز"})
              </p>
            )}
          </div>
        </form>
      )}
    </section>
  );
}

"use client";

import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckSquare,
  HelpCircle,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { AdminAyahPicker } from "@/components/admin/admin-ayah-picker";
import { EmptyState } from "@/components/shared/empty-state";
import type { NumeralStyle } from "@/config/site";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import {
  changeQuizStatusAction,
  deleteQuestionAction,
  deleteQuizAction,
  reorderQuestionsAction,
  upsertQuestionWithOptionsAction,
  upsertQuizAction,
} from "@/features/admin/quiz-actions";
import { formatDigits } from "@/lib/numerals";
import {
  detectManualArabicQuranSnippet,
  formatAyahRefBadge,
  type AyahReference,
} from "@/lib/quran/refs";

export interface QuizRowItem {
  id: string;
  courseId: string;
  lessonId: string | null;
  titleAr: string;
  descriptionAr: string;
  passPercentage: number;
  maxAttempts: number | null;
  timeLimitMinutes: number | null;
  shuffleQuestions: boolean;
  status: ContentStatusValue;
}

export interface QuestionRowItem {
  id: string;
  quizId: string;
  questionType: "mcq" | "true_false" | "ordering" | "fill_blank" | "audio";
  promptAr: string;
  ayahRef: AyahReference | null;
  audioMediaId: string | null;
  explanationAr: string;
  points: number;
  sortOrder: number;
  options: Array<{
    id?: string;
    labelAr: string;
    isCorrect: boolean;
    correctOrder: number | null;
    blankAnswer: string | null;
    sortOrder: number;
  }>;
}

interface QuizzesClientProps {
  courses: Array<{ id: string; titleAr: string }>;
  lessons: Array<{ id: string; courseId: string; titleAr: string }>;
  initialQuizzes: QuizRowItem[];
  initialQuestions: QuestionRowItem[];
  audioAssets: Array<{ id: string; fileName: string }>;
  canWrite: boolean;
  numeralStyle: NumeralStyle;
}

const DEFAULT_OPTIONS = () => [
  {
    labelAr: "",
    isCorrect: true,
    correctOrder: 1,
    blankAnswer: "",
    sortOrder: 1,
  },
  {
    labelAr: "",
    isCorrect: false,
    correctOrder: 2,
    blankAnswer: "",
    sortOrder: 2,
  },
];

export function QuizzesClient({
  courses,
  lessons,
  initialQuizzes,
  initialQuestions,
  audioAssets,
  canWrite,
  numeralStyle,
}: QuizzesClientProps) {
  const t = useTranslations("admin.quizzes");
  const tStatus = useTranslations("admin.content");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<"quizzes" | "questions">(
    "quizzes"
  );
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Quiz form state
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [quizCourseId, setQuizCourseId] = useState(courses[0]?.id ?? "");
  const [quizLessonId, setQuizLessonId] = useState("");
  const [quizTitleAr, setQuizTitleAr] = useState("");
  const [quizDescAr, setQuizDescAr] = useState("");
  const [passPct, setPassPct] = useState(70);
  const [maxAttempts, setMaxAttempts] = useState<string>("");
  const [timeLimitMin, setTimeLimitMin] = useState<string>("");
  const [shuffleQ, setShuffleQ] = useState(false);
  const [quizStatus, setQuizStatus] = useState<ContentStatusValue>("draft");

  // Question bank state
  const [selectedQuizId, setSelectedQuizId] = useState(
    initialQuizzes[0]?.id ?? ""
  );
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(
    null
  );
  const [qType, setQType] = useState<QuestionRowItem["questionType"]>("mcq");
  const [promptAr, setPromptAr] = useState("");
  const [ayahRefs, setAyahRefs] = useState<AyahReference[]>([]);
  const [audioMediaId, setAudioMediaId] = useState("");
  const [explanationAr, setExplanationAr] = useState("");
  const [points, setPoints] = useState(1);
  const [qSortOrder, setQSortOrder] = useState(1);
  const [optionsDraft, setOptionsDraft] = useState(DEFAULT_OPTIONS);

  const lessonsForCourse = useMemo(
    () => lessons.filter((l) => l.courseId === quizCourseId),
    [lessons, quizCourseId]
  );

  const courseNameMap = useMemo(
    () => new Map(courses.map((c) => [c.id, c.titleAr])),
    [courses]
  );

  const questionsForQuiz = useMemo(
    () => initialQuestions.filter((q) => q.quizId === selectedQuizId),
    [initialQuestions, selectedQuizId]
  );

  const manualQuranWarning = useMemo(
    () =>
      detectManualArabicQuranSnippet(promptAr) ||
      detectManualArabicQuranSnippet(explanationAr),
    [explanationAr, promptAr]
  );

  const notifyResult = (res: {
    ok: boolean;
    message?: string;
    error?: string;
  }) => {
    setFeedback(
      res.ok
        ? { type: "success", text: res.message ?? "تم الحفظ بنجاح." }
        : { type: "error", text: res.error ?? "تعذر تنفيذ الإجراء." }
    );
    if (res.ok) router.refresh();
  };

  const resetQuizForm = () => {
    setEditingQuizId(null);
    setQuizLessonId("");
    setQuizTitleAr("");
    setQuizDescAr("");
    setPassPct(70);
    setMaxAttempts("");
    setTimeLimitMin("");
    setShuffleQ(false);
    setQuizStatus("draft");
  };

  const resetQuestionForm = () => {
    setEditingQuestionId(null);
    setQType("mcq");
    setPromptAr("");
    setAyahRefs([]);
    setAudioMediaId("");
    setExplanationAr("");
    setPoints(1);
    setQSortOrder(questionsForQuiz.length + 1);
    setOptionsDraft(DEFAULT_OPTIONS());
  };

  const handleQuizSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
      const res = await upsertQuizAction({
        id: editingQuizId ?? undefined,
        courseId: quizCourseId,
        lessonId: quizLessonId || null,
        titleAr: quizTitleAr,
        descriptionAr: quizDescAr,
        passPercentage: passPct,
        maxAttempts: maxAttempts.trim() ? Number(maxAttempts) : null,
        timeLimitMinutes: timeLimitMin.trim() ? Number(timeLimitMin) : null,
        shuffleQuestions: shuffleQ,
        status: quizStatus,
      });
      if (res.ok) {
        if (!selectedQuizId) setSelectedQuizId(res.data.id);
        resetQuizForm();
      }
      notifyResult(res);
    });
  };

  const handleQuestionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
      const res = await upsertQuestionWithOptionsAction({
        id: editingQuestionId ?? undefined,
        quizId: selectedQuizId,
        questionType: qType,
        promptAr,
        ayahRef: ayahRefs[0] ?? null,
        audioMediaId: audioMediaId || null,
        explanationAr,
        points,
        sortOrder: qSortOrder,
        options: optionsDraft.map((o, idx) => ({
          labelAr: o.labelAr,
          isCorrect: o.isCorrect,
          correctOrder: o.correctOrder,
          blankAnswer: o.blankAnswer || null,
          sortOrder: idx + 1,
        })),
      });
      if (res.ok) resetQuestionForm();
      notifyResult(res);
    });
  };

  const handleReorderQuestion = (index: number, dir: -1 | 1) => {
    const targetIdx = index + dir;
    if (targetIdx < 0 || targetIdx >= questionsForQuiz.length) return;
    const copy = [...questionsForQuiz];
    const curr = copy[index];
    const swap = copy[targetIdx];
    if (!curr || !swap) return;
    copy[index] = swap;
    copy[targetIdx] = curr;
    startTransition(async () => {
      const res = await reorderQuestionsAction({
        quizId: selectedQuizId,
        orderedIds: copy.map((q) => q.id),
      });
      notifyResult(res);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {t("heading")}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            {t("subtitle")}
          </p>
        </div>

        <div className="flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("quizzes")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition-colors ${
              activeTab === "quizzes"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>{t("quizzesTab")}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("questions")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition-colors ${
              activeTab === "questions"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" />
            <span>{t("questionsTab")}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl p-4 text-xs font-medium ${
            feedback.type === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeTab === "quizzes" ? (
        <div className="space-y-6">
          {canWrite && (
            <form
              onSubmit={handleQuizSubmit}
              className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                  {editingQuizId ? "تعديل الاختبار" : "إنشاء اختبار جديد"}
                </h2>
                {editingQuizId && (
                  <button
                    type="button"
                    onClick={resetQuizForm}
                    className="text-xs text-[var(--text-muted)] underline"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <select
                  required
                  value={quizCourseId}
                  onChange={(e) => {
                    setQuizCourseId(e.target.value);
                    setQuizLessonId("");
                  }}
                  aria-label="الدورة المرتبطة"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  <option value="">اختر الدورة</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.titleAr}
                    </option>
                  ))}
                </select>
                <select
                  value={quizLessonId}
                  onChange={(e) => setQuizLessonId(e.target.value)}
                  aria-label="الدرس المرتبط"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  <option value="">اختبار عام للدورة (اختياري لدرس)</option>
                  {lessonsForCourse.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.titleAr}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={quizTitleAr}
                  onChange={(e) => setQuizTitleAr(e.target.value)}
                  placeholder="عنوان الاختبار بالعربية"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-4">
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={passPct}
                  onChange={(e) => setPassPct(Number(e.target.value))}
                  placeholder="نسبة النجاح %"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={1}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(e.target.value)}
                  placeholder="أقصى محاولات (اختياري)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={1}
                  value={timeLimitMin}
                  onChange={(e) => setTimeLimitMin(e.target.value)}
                  placeholder="المدة بالدقائق (اختياري)"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <select
                  value={quizStatus}
                  onChange={(e) =>
                    setQuizStatus(e.target.value as ContentStatusValue)
                  }
                  aria-label="حالة الاختبار"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  <option value="draft">{tStatus("statusDraft")}</option>
                  <option value="published">
                    {tStatus("statusPublished")}
                  </option>
                  <option value="scheduled">
                    {tStatus("statusScheduled")}
                  </option>
                  <option value="archived">{tStatus("statusArchived")}</option>
                </select>
              </div>

              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={shuffleQ}
                  onChange={(e) => setShuffleQ(e.target.checked)}
                />
                <span>خلط ترتيب الأسئلة تلقائياً</span>
              </label>

              <div>
                <button
                  type="submit"
                  disabled={isPending || !quizCourseId}
                  className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                >
                  {editingQuizId ? "حفظ الاختبار" : "إنشاء الاختبار"}
                </button>
              </div>
            </form>
          )}

          {initialQuizzes.length === 0 ? (
            <EmptyState title={t("emptyQuizzes")} description="" />
          ) : (
            <div className="space-y-3">
              {initialQuizzes.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        {q.titleAr}
                      </h3>
                      <span className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[11px]">
                        {courseNameMap.get(q.courseId) ?? "دورة"}
                      </span>
                      <span className="rounded-full border border-[var(--border-gold)] px-2.5 py-0.5 text-[11px] text-[var(--accent-gold)]">
                        نجاح: {formatDigits(q.passPercentage, numeralStyle)}%
                      </span>
                    </div>
                  </div>

                  {canWrite && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedQuizId(q.id);
                          setActiveTab("questions");
                        }}
                        className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)]"
                      >
                        بنك الأسئلة
                      </button>
                      <select
                        value={q.status}
                        disabled={isPending}
                        onChange={(e) =>
                          startTransition(async () => {
                            const res = await changeQuizStatusAction({
                              id: q.id,
                              status: e.target.value as ContentStatusValue,
                            });
                            notifyResult(res);
                          })
                        }
                        aria-label="حالة الاختبار"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-xs"
                      >
                        <option value="published">
                          {tStatus("statusPublished")}
                        </option>
                        <option value="draft">{tStatus("statusDraft")}</option>
                        <option value="scheduled">
                          {tStatus("statusScheduled")}
                        </option>
                        <option value="archived">
                          {tStatus("statusArchived")}
                        </option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuizId(q.id);
                          setQuizCourseId(q.courseId);
                          setQuizLessonId(q.lessonId ?? "");
                          setQuizTitleAr(q.titleAr);
                          setQuizDescAr(q.descriptionAr);
                          setPassPct(q.passPercentage);
                          setMaxAttempts(
                            q.maxAttempts !== null ? String(q.maxAttempts) : ""
                          );
                          setTimeLimitMin(
                            q.timeLimitMinutes !== null
                              ? String(q.timeLimitMinutes)
                              : ""
                          );
                          setShuffleQ(q.shuffleQuestions);
                          setQuizStatus(q.status);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await deleteQuizAction(q.id);
                            notifyResult(res);
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-xs text-red-600 dark:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>حذف</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
            <select
              value={selectedQuizId}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              aria-label="اختر الاختبار لإدارة أسئلته"
              className="w-full max-w-md rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">اختر الاختبار</option>
              {initialQuizzes.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.titleAr}
                </option>
              ))}
            </select>
          </div>

          {canWrite && selectedQuizId && (
            <form
              onSubmit={handleQuestionSubmit}
              className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                  {editingQuestionId ? "تعديل السؤال" : "إضافة سؤال جديد"}
                </h2>
                {editingQuestionId && (
                  <button
                    type="button"
                    onClick={resetQuestionForm}
                    className="text-xs text-[var(--text-muted)] underline"
                  >
                    إلغاء التعديل
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <select
                  value={qType}
                  onChange={(e) =>
                    setQType(e.target.value as QuestionRowItem["questionType"])
                  }
                  aria-label="نوع السؤال"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  <option value="mcq">اختيار من متعدد</option>
                  <option value="true_false">صح / خطأ</option>
                  <option value="ordering">ترتيب</option>
                  <option value="fill_blank">إكمال فراغ</option>
                  <option value="audio">سؤال صوتي</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value))}
                  placeholder="الدرجة"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <select
                  value={audioMediaId}
                  onChange={(e) => setAudioMediaId(e.target.value)}
                  aria-label="ملف صوتي للسؤال"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  <option value="">بدون ملف صوتي مرفق</option>
                  {audioAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.fileName}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                required
                rows={2}
                value={promptAr}
                onChange={(e) => setPromptAr(e.target.value)}
                placeholder="نص السؤال..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />

              {manualQuranWarning && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    تنبيه: يبدو أن النص يحتوي على تشكيل أو علامات قرآنية؛ يُنصح
                    باستخدام «منتقي الآيات الموثّق» أدناه لضمان دقة النص العثماني
                    من قاعدة البيانات.
                  </span>
                </div>
              )}

              <AdminAyahPicker
                mode="single"
                selectedRefs={ayahRefs}
                onChange={setAyahRefs}
                buttonLabel="ربط السؤال بآية من المصحف"
              />

              <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--text-primary)]">
                    خيارات الإجابة
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setOptionsDraft((prev) => [
                        ...prev,
                        {
                          labelAr: "",
                          isCorrect: false,
                          correctOrder: prev.length + 1,
                          blankAnswer: "",
                          sortOrder: prev.length + 1,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                  >
                    <Plus className="h-3 w-3" />
                    <span>إضافة خيار</span>
                  </button>
                </div>

                {optionsDraft.map((opt, idx) => (
                  <div
                    key={idx}
                    className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--bg-elevated)] p-2"
                  >
                    <input
                      type="text"
                      required
                      value={opt.labelAr}
                      onChange={(e) =>
                        setOptionsDraft((prev) =>
                          prev.map((item, i) =>
                            i === idx
                              ? { ...item, labelAr: e.target.value }
                              : item
                          )
                        )
                      }
                      placeholder={`الخيار ${idx + 1}`}
                      className="flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-sm"
                    />
                    {qType === "ordering" ? (
                      <input
                        type="number"
                        min={1}
                        value={opt.correctOrder ?? idx + 1}
                        onChange={(e) =>
                          setOptionsDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    correctOrder: Number(e.target.value),
                                  }
                                : item
                            )
                          )
                        }
                        aria-label="الترتيب الصحيح"
                        className="w-20 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1.5 text-xs"
                      />
                    ) : qType === "fill_blank" ? (
                      <input
                        type="text"
                        value={opt.blankAnswer ?? ""}
                        onChange={(e) =>
                          setOptionsDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, blankAnswer: e.target.value }
                                : item
                            )
                          )
                        }
                        placeholder="الإجابة النصية الصحيحة"
                        className="w-48 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                      />
                    ) : (
                      <label className="flex items-center gap-1.5 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={opt.isCorrect}
                          onChange={(e) =>
                            setOptionsDraft((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, isCorrect: e.target.checked }
                                  : item
                              )
                            )
                          }
                        />
                        <span>إجابة صحيحة</span>
                      </label>
                    )}

                    {optionsDraft.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setOptionsDraft((prev) =>
                            prev.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label="حذف الخيار"
                        className="p-1 text-red-600 dark:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <input
                type="text"
                value={explanationAr}
                onChange={(e) => setExplanationAr(e.target.value)}
                placeholder="توضيح الإجابة بعد التسليم (اختياري)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />

              <button
                type="submit"
                disabled={isPending}
                className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                {editingQuestionId ? "حفظ السؤال" : "إضافة السؤال"}
              </button>
            </form>
          )}

          {questionsForQuiz.length === 0 ? (
            <EmptyState title={t("emptyQuestions")} description="" />
          ) : (
            <div className="space-y-3">
              {questionsForQuiz.map((qu, idx) => (
                <div
                  key={qu.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-gold)] text-xs font-bold text-[var(--accent-gold)]">
                        {formatDigits(idx + 1, numeralStyle)}
                      </span>
                      <p className="text-sm font-bold text-[var(--text-primary)]">
                        {qu.promptAr}
                      </p>
                      {qu.ayahRef && (
                        <span className="rounded-full border border-[var(--border-gold)] bg-[var(--status-success-bg)] px-2.5 py-0.5 text-[11px]">
                          {formatAyahRefBadge(qu.ayahRef)}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[var(--text-muted)]">
                      النوع: {qu.questionType} • الدرجة:{" "}
                      {formatDigits(qu.points, numeralStyle)} • الخيارات:{" "}
                      {formatDigits(qu.options.length, numeralStyle)}
                    </p>
                  </div>

                  {canWrite && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending || idx === 0}
                        onClick={() => handleReorderQuestion(idx, -1)}
                        aria-label="أعلى"
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          isPending || idx === questionsForQuiz.length - 1
                        }
                        onClick={() => handleReorderQuestion(idx, 1)}
                        aria-label="أسفل"
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestionId(qu.id);
                          setQType(qu.questionType);
                          setPromptAr(qu.promptAr);
                          setAyahRefs(qu.ayahRef ? [qu.ayahRef] : []);
                          setAudioMediaId(qu.audioMediaId ?? "");
                          setExplanationAr(qu.explanationAr);
                          setPoints(qu.points);
                          setQSortOrder(qu.sortOrder);
                          setOptionsDraft(
                            qu.options.length > 0
                              ? qu.options.map((o, i) => ({
                                  labelAr: o.labelAr,
                                  isCorrect: o.isCorrect,
                                  correctOrder: o.correctOrder ?? i + 1,
                                  blankAnswer: o.blankAnswer ?? "",
                                  sortOrder: i + 1,
                                }))
                              : DEFAULT_OPTIONS()
                          );
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>تعديل</span>
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await deleteQuestionAction(qu.id);
                            notifyResult(res);
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-xs text-red-600 dark:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>حذف</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

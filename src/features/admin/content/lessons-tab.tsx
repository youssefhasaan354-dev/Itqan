"use client";

import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Link2,
  Pencil,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { AdminAyahPicker } from "@/components/admin/admin-ayah-picker";
import { EmptyState } from "@/components/shared/empty-state";
import {
  addLessonExternalResourceAction,
  deleteLessonAction,
  deleteLessonResourceAction,
  upsertLessonAction,
} from "@/features/admin/content-actions";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import { getExternalProviderLabelAr } from "@/lib/links/external-links";
import {
  detectManualArabicQuranSnippet,
  formatAyahRefBadge,
  type AyahReference,
} from "@/lib/quran/refs";
import {
  STATUS_BADGE_MAP,
  swapOrderIds,
  type CourseItem,
  type LessonExternalResourceItem,
  type LessonItem,
  type ModuleItem,
  type NotifyContentResult,
} from "./types";

interface LessonsTabProps {
  courses: CourseItem[];
  modules: ModuleItem[];
  lessons: LessonItem[];
  externalResources: LessonExternalResourceItem[];
  canWriteCourses: boolean;
  onStatusChange: (
    entity: "tracks" | "courses" | "lessons",
    id: string,
    status: ContentStatusValue
  ) => void;
  onReorder: (
    entity: "tracks" | "courses" | "modules" | "lessons",
    orderedIds: string[] | null
  ) => void;
  notifyResult: NotifyContentResult;
  clearFeedback: () => void;
}

export function LessonsTab({
  courses,
  modules,
  lessons,
  externalResources,
  canWriteCourses,
  onStatusChange,
  onReorder,
  notifyResult,
  clearFeedback,
}: LessonsTabProps) {
  const t = useTranslations("admin.content");
  const [isPending, startTransition] = useTransition();

  const [selectedCourseForLessons, setSelectedCourseForLessons] = useState(
    courses[0]?.id ?? ""
  );
  const modulesForLessonCourse = useMemo(
    () => modules.filter((m) => m.courseId === selectedCourseForLessons),
    [modules, selectedCourseForLessons]
  );
  const [selectedModuleForLessons, setSelectedModuleForLessons] = useState(
    modulesForLessonCourse[0]?.id ?? ""
  );
  const [editingLessonId, setEditingLessonId] = useState<string | null>(null);
  const [lessonTitleAr, setLessonTitleAr] = useState("");
  const [lessonSlug, setLessonSlug] = useState("");
  const [lessonDescAr, setLessonDescAr] = useState("");
  const [lessonType, setLessonType] = useState<
    "video" | "audio" | "article" | "quiz"
  >("video");
  const [lessonExternalVideoUrl, setLessonExternalVideoUrl] = useState("");
  const [lessonExternalAudioUrl, setLessonExternalAudioUrl] = useState("");
  const [lessonAudioMediaId, setLessonAudioMediaId] = useState("");
  const [resLessonId, setResLessonId] = useState("");
  const [resTitleAr, setResTitleAr] = useState("");
  const [resExternalUrl, setResExternalUrl] = useState("");
  const [resKind, setResKind] = useState<
    "video" | "audio" | "document" | "meeting" | "group" | "link"
  >("document");
  const [lessonContentHtml, setLessonContentHtml] = useState("");
  const [lessonDurationSec, setLessonDurationSec] = useState(0);
  const [lessonFreePreview, setLessonFreePreview] = useState(false);
  const [lessonAyahRefs, setLessonAyahRefs] = useState<AyahReference[]>([]);
  const [lessonSortOrder, setLessonSortOrder] = useState(1);
  const [lessonStatus, setLessonStatus] = useState<ContentStatusValue>("draft");

  const statusLabels: Record<ContentStatusValue, string> = {
    draft: t("statusDraft"),
    published: t("statusPublished"),
    scheduled: t("statusScheduled"),
    archived: t("statusArchived"),
  };

  const filteredLessons = useMemo(
    () =>
      lessons.filter(
        (l) =>
          (!selectedCourseForLessons ||
            l.courseId === selectedCourseForLessons) &&
          (!selectedModuleForLessons || l.moduleId === selectedModuleForLessons)
      ),
    [lessons, selectedCourseForLessons, selectedModuleForLessons]
  );

  const resetLessonForm = () => {
    setEditingLessonId(null);
    setLessonTitleAr("");
    setLessonSlug("");
    setLessonDescAr("");
    setLessonType("video");
    setLessonExternalVideoUrl("");
    setLessonExternalAudioUrl("");
    setLessonAudioMediaId("");
    setLessonContentHtml("");
    setLessonDurationSec(0);
    setLessonFreePreview(false);
    setLessonAyahRefs([]);
    setLessonSortOrder(filteredLessons.length + 1);
    setLessonStatus("draft");
  };

  const handleLessonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      clearFeedback();
      const res = await upsertLessonAction({
        id: editingLessonId ?? undefined,
        courseId: selectedCourseForLessons,
        moduleId: selectedModuleForLessons,
        slug: lessonSlug,
        titleAr: lessonTitleAr,
        descriptionAr: lessonDescAr,
        lessonType,
        externalVideoUrl: lessonExternalVideoUrl,
        externalAudioUrl: lessonExternalAudioUrl,
        audioMediaId: lessonAudioMediaId || null,
        contentHtml: lessonContentHtml,
        durationSeconds: lessonDurationSec,
        isFreePreview: lessonFreePreview,
        ayahRefs: lessonAyahRefs,
        sortOrder: lessonSortOrder,
        status: lessonStatus,
      });
      if (res.ok) resetLessonForm();
      notifyResult(res);
    });
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-2">
        <select
          value={selectedCourseForLessons}
          onChange={(e) => {
            const nextCourseId = e.target.value;
            setSelectedCourseForLessons(nextCourseId);
            const firstMod = modules.find((m) => m.courseId === nextCourseId);
            setSelectedModuleForLessons(firstMod?.id ?? "");
          }}
          aria-label="تصفية بالدورة"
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
          value={selectedModuleForLessons}
          onChange={(e) => setSelectedModuleForLessons(e.target.value)}
          aria-label="تصفية بالوحدة"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
        >
          <option value="">كل الوحدات / اختر وحدة</option>
          {modulesForLessonCourse.map((m) => (
            <option key={m.id} value={m.id}>
              {m.titleAr}
            </option>
          ))}
        </select>
      </div>

      {canWriteCourses &&
        selectedCourseForLessons &&
        selectedModuleForLessons && (
          <form
            onSubmit={handleLessonSubmit}
            className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                {editingLessonId ? "تعديل الدرس" : "إضافة درس جديد"}
              </h2>
              {editingLessonId && (
                <button
                  type="button"
                  onClick={resetLessonForm}
                  className="text-xs text-[var(--text-muted)] underline"
                >
                  {t("cancelEdit")}
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="text"
                required
                value={lessonTitleAr}
                onChange={(e) => setLessonTitleAr(e.target.value)}
                placeholder="عنوان الدرس بالعربية"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                dir="ltr"
                value={lessonSlug}
                onChange={(e) => setLessonSlug(e.target.value)}
                placeholder="lesson-slug"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
              <select
                value={lessonType}
                onChange={(e) =>
                  setLessonType(
                    e.target.value as "video" | "audio" | "article" | "quiz"
                  )
                }
                aria-label="نوع الدرس"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="video">فيديو (رابط خارجي آمن)</option>
                <option value="audio">صوت (من مكتبة التخزين)</option>
                <option value="article">مقال / ملخص نصي</option>
                <option value="quiz">اختبار تطبيقي</option>
              </select>
              <select
                value={lessonStatus}
                onChange={(e) =>
                  setLessonStatus(e.target.value as ContentStatusValue)
                }
                aria-label="حالة الدرس"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="draft">{t("statusDraft")}</option>
                <option value="published">{t("statusPublished")}</option>
                <option value="scheduled">{t("statusScheduled")}</option>
                <option value="archived">{t("statusArchived")}</option>
              </select>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                dir="ltr"
                value={lessonExternalVideoUrl}
                onChange={(e) => setLessonExternalVideoUrl(e.target.value)}
                placeholder="رابط فيديو خارجي (YouTube أو Google Drive)"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
              <div className="space-y-1">
                <input
                  type="url"
                  dir="ltr"
                  value={lessonExternalAudioUrl}
                  onChange={(e) => setLessonExternalAudioUrl(e.target.value)}
                  placeholder="رابط صوت خارجي (SoundCloud / Google Drive / Telegram)"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                {lessonAudioMediaId && (
                  <p className="text-[11px] text-[var(--text-muted)]">
                    مرتبط بملف صوتي سابق محفوظ (للقراءة فقط دون رفع جديد).
                  </p>
                )}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <input
                type="text"
                value={lessonDescAr}
                onChange={(e) => setLessonDescAr(e.target.value)}
                placeholder="وصف مختصر للدرس"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
              <input
                type="number"
                min={0}
                value={lessonDurationSec}
                onChange={(e) => setLessonDurationSec(Number(e.target.value))}
                placeholder="المدة بالثواني"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
              <div className="flex items-center gap-4">
                <input
                  type="number"
                  min={0}
                  value={lessonSortOrder}
                  onChange={(e) => setLessonSortOrder(Number(e.target.value))}
                  placeholder="الترتيب"
                  className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={lessonFreePreview}
                    onChange={(e) => setLessonFreePreview(e.target.checked)}
                  />
                  <span>معاينة مجانية</span>
                </label>
              </div>
            </div>

            <textarea
              rows={2}
              value={lessonContentHtml}
              onChange={(e) => setLessonContentHtml(e.target.value)}
              placeholder="محتوى أو شرح الدرس..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />

            {detectManualArabicQuranSnippet(lessonContentHtml) && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  تنبيه: تم رصد نص قرآني أو علامات تشكيل مطوّلة داخل الشرح؛ يُنصح
                  بإدراج المرجع عبر «منتقي الآيات الموثّق» أدناه بدلاً من النسخ
                  اليدوي.
                </span>
              </div>
            )}

            <AdminAyahPicker
              mode="multiple"
              selectedRefs={lessonAyahRefs}
              onChange={setLessonAyahRefs}
              buttonLabel="إرفاق آيات من المصحف للدرس"
            />

            <button
              type="submit"
              disabled={isPending}
              className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              {editingLessonId ? t("save") : t("create")}
            </button>
          </form>
        )}

      {filteredLessons.length === 0 ? (
        <EmptyState title={t("emptyLessons")} description="" />
      ) : (
        <div className="space-y-3">
          {filteredLessons.map((l, idx) => (
            <div
              key={l.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    {l.titleAr}
                  </h3>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    /{l.slug}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE_MAP[l.status]}`}
                  >
                    {statusLabels[l.status]}
                  </span>
                  {l.isFreePreview && (
                    <span className="rounded-full bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px] text-[var(--status-success-text)]">
                      معاينة مجانية
                    </span>
                  )}
                  {l.ayahRefs.map((ref) => (
                    <span
                      key={`${ref.surah}:${ref.from_ayah}-${ref.to_ayah}`}
                      className="rounded-full border border-[var(--border-gold)] bg-[var(--status-success-bg)] px-2 py-0.5 text-[11px]"
                    >
                      {formatAyahRefBadge(ref)}
                    </span>
                  ))}
                </div>
                {l.descriptionAr && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {l.descriptionAr}
                  </p>
                )}
              </div>

              {canWriteCourses && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isPending || idx === 0}
                    onClick={() =>
                      onReorder(
                        "lessons",
                        swapOrderIds(filteredLessons, idx, -1)
                      )
                    }
                    aria-label={t("moveUp")}
                    className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isPending || idx === filteredLessons.length - 1}
                    onClick={() =>
                      onReorder(
                        "lessons",
                        swapOrderIds(filteredLessons, idx, 1)
                      )
                    }
                    aria-label={t("moveDown")}
                    className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <select
                    value={l.status}
                    disabled={isPending}
                    onChange={(e) =>
                      onStatusChange(
                        "lessons",
                        l.id,
                        e.target.value as ContentStatusValue
                      )
                    }
                    aria-label="تغيير حالة الدرس"
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-xs"
                  >
                    <option value="published">{t("statusPublished")}</option>
                    <option value="draft">{t("statusDraft")}</option>
                    <option value="scheduled">{t("statusScheduled")}</option>
                    <option value="archived">{t("statusArchived")}</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingLessonId(l.id);
                      setSelectedCourseForLessons(l.courseId);
                      setSelectedModuleForLessons(l.moduleId);
                      setLessonTitleAr(l.titleAr);
                      setLessonSlug(l.slug);
                      setLessonDescAr(l.descriptionAr);
                      setLessonType(l.lessonType);
                      setLessonExternalVideoUrl(l.externalVideoUrl);
                      setLessonExternalAudioUrl(l.externalAudioUrl);
                      setLessonAudioMediaId(l.audioMediaId ?? "");
                      setLessonContentHtml(l.contentHtml);
                      setLessonDurationSec(l.durationSeconds);
                      setLessonFreePreview(l.isFreePreview);
                      setLessonAyahRefs(l.ayahRefs);
                      setLessonSortOrder(l.sortOrder);
                      setLessonStatus(l.status);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{t("edit")}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await deleteLessonAction(l.id);
                        notifyResult(res);
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-xs text-red-600 dark:text-red-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{t("delete")}</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {canWriteCourses && filteredLessons.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[var(--accent-gold)]" />
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              روابط مرفقات الدروس الخارجية (Google Drive / Telegram / SoundCloud
              / Zoom / Meet / YouTube)
            </h2>
          </div>
          <p className="text-xs text-[var(--text-muted)]">
            تُقبَل روابط HTTPS من المنصات المعتمدة فقط، وتُعرَض للطلاب المسجلين فقط
            (أو في المعاينة المجانية) بعد التحقق من الخادم.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const targetLessonId =
                resLessonId || filteredLessons[0]?.id || "";
              if (!targetLessonId) return;
              startTransition(async () => {
                clearFeedback();
                const res = await addLessonExternalResourceAction({
                  lessonId: targetLessonId,
                  titleAr: resTitleAr,
                  externalUrl: resExternalUrl,
                  resourceKind: resKind,
                  sortOrder: externalResources.filter(
                    (r) => r.lessonId === targetLessonId
                  ).length,
                });
                if (res.ok) {
                  setResTitleAr("");
                  setResExternalUrl("");
                }
                notifyResult(res);
              });
            }}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
          >
            <select
              value={resLessonId || filteredLessons[0]?.id || ""}
              onChange={(e) => setResLessonId(e.target.value)}
              aria-label="الدرس المستهدف"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              {filteredLessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.titleAr}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={resTitleAr}
              onChange={(e) => setResTitleAr(e.target.value)}
              placeholder="عنوان المرفق (مثل: مذكرة التجويد)"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="url"
              required
              dir="ltr"
              value={resExternalUrl}
              onChange={(e) => setResExternalUrl(e.target.value)}
              placeholder="https://drive.google.com/..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <select
              value={resKind}
              onChange={(e) =>
                setResKind(
                  e.target.value as
                    | "video"
                    | "audio"
                    | "document"
                    | "meeting"
                    | "group"
                    | "link"
                )
              }
              aria-label="نوع المرفق"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="document">ملف / كتاب / مذكرة</option>
              <option value="audio">تسجيل صوتي</option>
              <option value="video">فيديو إضافي</option>
              <option value="meeting">رابط لقاء</option>
              <option value="group">مجموعة/قناة</option>
              <option value="link">رابط عام</option>
            </select>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
            >
              إضافة الرابط
            </button>
          </form>

          <div className="space-y-2">
            {externalResources
              .filter((r) => filteredLessons.some((l) => l.id === r.lessonId))
              .map((r) => {
                const owner = filteredLessons.find((l) => l.id === r.lessonId);
                return (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--text-primary)]">
                        {r.titleAr}{" "}
                        <span className="font-normal text-[var(--text-muted)]">
                          — {owner?.titleAr} (
                          {getExternalProviderLabelAr(r.provider)})
                        </span>
                      </p>
                      <p
                        dir="ltr"
                        className="truncate font-mono text-[11px] text-[var(--text-muted)]"
                      >
                        {r.externalUrl}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <a
                        href={r.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-gold)]"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>فتح</span>
                      </a>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await deleteLessonResourceAction(r.id);
                            notifyResult(res);
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] text-red-600 dark:text-red-300"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>حذف</span>
                      </button>
                    </div>
                  </div>
                );
              })}
          </div>
        </section>
      )}
    </div>
  );
}

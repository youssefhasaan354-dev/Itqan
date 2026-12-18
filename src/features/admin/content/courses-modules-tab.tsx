"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import type { NumeralStyle } from "@/config/site";
import {
  deleteCourseAction,
  deleteModuleAction,
  upsertCourseAction,
  upsertModuleAction,
} from "@/features/admin/content-actions";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import { formatDigits } from "@/lib/numerals";
import {
  STATUS_BADGE_MAP,
  swapOrderIds,
  type CourseItem,
  type MediaAssetItem,
  type ModuleItem,
  type NotifyContentResult,
  type TrackItem,
} from "./types";

interface CoursesModulesTabProps {
  tracks: TrackItem[];
  courses: CourseItem[];
  modules: ModuleItem[];
  publicImageAssets: MediaAssetItem[];
  teachers: Array<{ id: string; label: string; isTeacher: boolean }>;
  canWriteCourses: boolean;
  numeralStyle: NumeralStyle;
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

export function CoursesModulesTab({
  tracks,
  courses,
  modules,
  publicImageAssets,
  teachers,
  canWriteCourses,
  numeralStyle,
  onStatusChange,
  onReorder,
  notifyResult,
  clearFeedback,
}: CoursesModulesTabProps) {
  const t = useTranslations("admin.content");
  const [isPending, startTransition] = useTransition();

  const defaultTeacherId =
    teachers.find((u) => u.isTeacher)?.id ?? teachers[0]?.id ?? "";

  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseTrackId, setCourseTrackId] = useState(tracks[0]?.id ?? "");
  const [courseTeacherId, setCourseTeacherId] = useState(defaultTeacherId);
  const [courseTitleAr, setCourseTitleAr] = useState("");
  const [courseSlug, setCourseSlug] = useState("");
  const [courseSubtitleAr, setCourseSubtitleAr] = useState("");
  const [courseDescHtml, setCourseDescHtml] = useState("");
  const [courseLevel, setCourseLevel] = useState<
    "beginner" | "intermediate" | "advanced" | "all"
  >("all");
  const [courseIsFree, setCourseIsFree] = useState(true);
  const [coursePriceCents, setCoursePriceCents] = useState(0);
  const [courseThumbId, setCourseThumbId] = useState<string>("");
  const [courseHours, setCourseHours] = useState(4);
  const [courseSortOrder, setCourseSortOrder] = useState(courses.length + 1);
  const [courseStatus, setCourseStatus] = useState<ContentStatusValue>("draft");
  const [courseFeatured, setCourseFeatured] = useState(false);
  const [courseVideoOpenMode, setCourseVideoOpenMode] = useState<
    "" | "embed" | "external"
  >("");

  const [selectedCourseForModules, setSelectedCourseForModules] = useState(
    courses[0]?.id ?? ""
  );
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [moduleTitleAr, setModuleTitleAr] = useState("");
  const [moduleDescAr, setModuleDescAr] = useState("");
  const [moduleSortOrder, setModuleSortOrder] = useState(1);

  const statusLabels: Record<ContentStatusValue, string> = {
    draft: t("statusDraft"),
    published: t("statusPublished"),
    scheduled: t("statusScheduled"),
    archived: t("statusArchived"),
  };

  const trackTitleById = useMemo(
    () => new Map(tracks.map((tr) => [tr.id, tr.titleAr])),
    [tracks]
  );

  const courseModules = useMemo(
    () => modules.filter((m) => m.courseId === selectedCourseForModules),
    [modules, selectedCourseForModules]
  );

  const resetCourseForm = () => {
    setEditingCourseId(null);
    setCourseTitleAr("");
    setCourseSlug("");
    setCourseSubtitleAr("");
    setCourseDescHtml("");
    setCourseLevel("all");
    setCourseIsFree(true);
    setCoursePriceCents(0);
    setCourseThumbId("");
    setCourseHours(4);
    setCourseSortOrder(courses.length + 1);
    setCourseStatus("draft");
    setCourseFeatured(false);
    setCourseVideoOpenMode("");
  };

  const handleCourseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      clearFeedback();
      const res = await upsertCourseAction({
        id: editingCourseId ?? undefined,
        trackId: courseTrackId,
        teacherId: courseTeacherId,
        slug: courseSlug,
        titleAr: courseTitleAr,
        subtitleAr: courseSubtitleAr,
        descriptionHtml: courseDescHtml,
        level: courseLevel,
        isFree: courseIsFree,
        priceCents: courseIsFree ? 0 : coursePriceCents,
        currency: "EGP",
        thumbnailMediaId: courseThumbId || null,
        estimatedHours: courseHours,
        sortOrder: courseSortOrder,
        status: courseStatus,
        isFeatured: courseFeatured,
        videoOpenMode: courseVideoOpenMode || null,
      });
      if (res.ok) resetCourseForm();
      notifyResult(res);
    });
  };

  const handleModuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      clearFeedback();
      const res = await upsertModuleAction({
        id: editingModuleId ?? undefined,
        courseId: selectedCourseForModules,
        titleAr: moduleTitleAr,
        descriptionAr: moduleDescAr,
        sortOrder: moduleSortOrder,
      });
      if (res.ok) {
        setEditingModuleId(null);
        setModuleTitleAr("");
        setModuleDescAr("");
        setModuleSortOrder(courseModules.length + 2);
      }
      notifyResult(res);
    });
  };

  return (
    <div className="space-y-8">
      {canWriteCourses && (
        <form
          onSubmit={handleCourseSubmit}
          className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
              {editingCourseId ? "تعديل الدورة" : "إضافة دورة جديدة"}
            </h2>
            {editingCourseId && (
              <button
                type="button"
                onClick={resetCourseForm}
                className="text-xs text-[var(--text-muted)] underline"
              >
                {t("cancelEdit")}
              </button>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <select
              required
              value={courseTrackId}
              onChange={(e) => setCourseTrackId(e.target.value)}
              aria-label="المسار التعليمي"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">اختر المسار</option>
              {tracks.map((tr) => (
                <option key={tr.id} value={tr.id}>
                  {tr.titleAr}
                </option>
              ))}
            </select>
            <select
              required
              value={courseTeacherId}
              onChange={(e) => setCourseTeacherId(e.target.value)}
              aria-label="المعلم المسؤول"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">اختر المعلم</option>
              {teachers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={courseTitleAr}
              onChange={(e) => setCourseTitleAr(e.target.value)}
              placeholder="عنوان الدورة بالعربية"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
            <input
              type="text"
              required
              dir="ltr"
              value={courseSlug}
              onChange={(e) => setCourseSlug(e.target.value)}
              placeholder="course-slug"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <select
              value={courseLevel}
              onChange={(e) =>
                setCourseLevel(
                  e.target.value as
                    "beginner" | "intermediate" | "advanced" | "all"
                )
              }
              aria-label="المستوى"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="all">جميع المستويات</option>
              <option value="beginner">مبتدئ</option>
              <option value="intermediate">متوسط</option>
              <option value="advanced">متقدم</option>
            </select>
            <select
              value={courseThumbId}
              onChange={(e) => setCourseThumbId(e.target.value)}
              aria-label="صورة الدورة"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">بدون صورة غلاف</option>
              {publicImageAssets.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.fileName}
                </option>
              ))}
            </select>
            <select
              value={courseStatus}
              onChange={(e) =>
                setCourseStatus(e.target.value as ContentStatusValue)
              }
              aria-label="حالة الدورة"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="draft">{t("statusDraft")}</option>
              <option value="published">{t("statusPublished")}</option>
              <option value="scheduled">{t("statusScheduled")}</option>
              <option value="archived">{t("statusArchived")}</option>
            </select>
            <input
              type="number"
              min={0}
              step="0.5"
              value={courseHours}
              onChange={(e) => setCourseHours(Number(e.target.value))}
              placeholder="عدد الساعات"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              value={courseSortOrder}
              onChange={(e) => setCourseSortOrder(Number(e.target.value))}
              placeholder="الترتيب"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
            <select
              value={courseVideoOpenMode}
              onChange={(e) =>
                setCourseVideoOpenMode(
                  e.target.value as "" | "embed" | "external"
                )
              }
              aria-label="وضع فتح فيديو يوتيوب"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">فتح الفيديو: الافتراضي العام</option>
              <option value="embed">تضمين داخل صفحة الدرس (Embed)</option>
              <option value="external">فتح في يوتيوب (تبويب جديد)</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={courseIsFree}
                onChange={(e) => setCourseIsFree(e.target.checked)}
              />
              <span>دورة مجانية</span>
            </label>
            {!courseIsFree && (
              <input
                type="number"
                min={0}
                value={coursePriceCents}
                onChange={(e) => setCoursePriceCents(Number(e.target.value))}
                placeholder="السعر بالقروش (EGP cents)"
                className="w-48 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-sm"
              />
            )}
            <label className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={courseFeatured}
                onChange={(e) => setCourseFeatured(e.target.checked)}
              />
              <span>دورة مميزة</span>
            </label>
          </div>

          <input
            type="text"
            value={courseSubtitleAr}
            onChange={(e) => setCourseSubtitleAr(e.target.value)}
            placeholder="وصف مختصر للدورة"
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
          />

          <button
            type="submit"
            disabled={isPending}
            className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
          >
            {editingCourseId ? t("save") : t("create")}
          </button>
        </form>
      )}

      {courses.length === 0 ? (
        <EmptyState title={t("emptyCourses")} description="" />
      ) : (
        <div className="space-y-3">
          {courses.map((c, idx) => (
            <div
              key={c.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                    {c.titleAr}
                  </h3>
                  <span className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[11px]">
                    {trackTitleById.get(c.trackId) ?? "مسار"}
                  </span>
                  <span className="font-mono text-xs text-[var(--text-muted)]">
                    /{c.slug}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE_MAP[c.status]}`}
                  >
                    {statusLabels[c.status]}
                  </span>
                </div>
                {c.subtitleAr && (
                  <p className="text-xs text-[var(--text-muted)]">
                    {c.subtitleAr}
                  </p>
                )}
              </div>

              {canWriteCourses && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isPending || idx === 0}
                    onClick={() =>
                      onReorder("courses", swapOrderIds(courses, idx, -1))
                    }
                    aria-label={t("moveUp")}
                    className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isPending || idx === courses.length - 1}
                    onClick={() =>
                      onReorder("courses", swapOrderIds(courses, idx, 1))
                    }
                    aria-label={t("moveDown")}
                    className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <select
                    value={c.status}
                    disabled={isPending}
                    onChange={(e) =>
                      onStatusChange(
                        "courses",
                        c.id,
                        e.target.value as ContentStatusValue
                      )
                    }
                    aria-label="تغيير حالة الدورة"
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
                      setEditingCourseId(c.id);
                      setCourseTrackId(c.trackId);
                      setCourseTeacherId(c.teacherId);
                      setCourseTitleAr(c.titleAr);
                      setCourseSlug(c.slug);
                      setCourseSubtitleAr(c.subtitleAr);
                      setCourseDescHtml(c.descriptionHtml);
                      setCourseLevel(c.level);
                      setCourseIsFree(c.isFree);
                      setCoursePriceCents(c.priceCents);
                      setCourseThumbId(c.thumbnailMediaId ?? "");
                      setCourseHours(c.estimatedHours);
                      setCourseSortOrder(c.sortOrder);
                      setCourseStatus(c.status);
                      setCourseFeatured(c.isFeatured);
                      setCourseVideoOpenMode(c.videoOpenMode ?? "");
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
                        const res = await deleteCourseAction(c.id);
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

      {courses.length > 0 && (
        <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              وحدات الدورة
            </h2>
            <select
              value={selectedCourseForModules}
              onChange={(e) => setSelectedCourseForModules(e.target.value)}
              aria-label="اختر الدورة لعرض وحداتها"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.titleAr}
                </option>
              ))}
            </select>
          </div>

          {canWriteCourses && selectedCourseForModules && (
            <form
              onSubmit={handleModuleSubmit}
              className="grid gap-3 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                value={moduleTitleAr}
                onChange={(e) => setModuleTitleAr(e.target.value)}
                placeholder="عنوان الوحدة الجديدة"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm sm:col-span-2"
              />
              <input
                type="number"
                min={0}
                value={moduleSortOrder}
                onChange={(e) => setModuleSortOrder(Number(e.target.value))}
                placeholder="الترتيب"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                {editingModuleId ? "تحديث الوحدة" : "إضافة وحدة"}
              </button>
            </form>
          )}

          {courseModules.length === 0 ? (
            <EmptyState title={t("emptyModules")} description="" />
          ) : (
            <div className="space-y-2">
              {courseModules.map((m, idx) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-primary)] px-4 py-2.5 text-sm"
                >
                  <span className="font-medium">
                    {formatDigits(idx + 1, numeralStyle)}. {m.titleAr}
                  </span>
                  {canWriteCourses && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending || idx === 0}
                        onClick={() =>
                          onReorder(
                            "modules",
                            swapOrderIds(courseModules, idx, -1)
                          )
                        }
                        aria-label={t("moveUp")}
                        className="rounded border border-[var(--border-subtle)] p-1 text-xs disabled:opacity-40"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={isPending || idx === courseModules.length - 1}
                        onClick={() =>
                          onReorder(
                            "modules",
                            swapOrderIds(courseModules, idx, 1)
                          )
                        }
                        aria-label={t("moveDown")}
                        className="rounded border border-[var(--border-subtle)] p-1 text-xs disabled:opacity-40"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingModuleId(m.id);
                          setModuleTitleAr(m.titleAr);
                          setModuleDescAr(m.descriptionAr);
                          setModuleSortOrder(m.sortOrder);
                        }}
                        className="text-xs text-[var(--accent-gold)]"
                      >
                        {t("edit")}
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await deleteModuleAction(m.id);
                            notifyResult(res);
                          })
                        }
                        className="text-xs text-red-600 dark:text-red-300"
                      >
                        {t("delete")}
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

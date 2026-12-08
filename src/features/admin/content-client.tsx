"use client";

import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  BookOpen,
  ExternalLink,
  FileAudio,
  Film,
  Image as ImageIcon,
  Layers,
  Pencil,
  Trash2,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { AdminAyahPicker } from "@/components/admin/admin-ayah-picker";
import { EmptyState } from "@/components/shared/empty-state";
import {
  changeContentStatusAction,
  deleteCourseAction,
  deleteLessonAction,
  deleteModuleAction,
  deleteTrackAction,
  reorderContentItemsAction,
  upsertCourseAction,
  upsertLessonAction,
  upsertModuleAction,
  upsertTrackAction,
} from "@/features/admin/content-actions";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import {
  deleteMediaAssetAction,
  finalizeMediaUploadAction,
  getAdminMediaPreviewUrlAction,
  prepareMediaUploadAction,
} from "@/features/admin/media-actions";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  detectManualArabicQuranSnippet,
  formatAyahRefBadge,
  type AyahReference,
} from "@/lib/quran/refs";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export interface TrackItem {
  id: string;
  slug: string;
  titleAr: string;
  subtitleAr: string;
  descriptionAr: string;
  iconName: string;
  accentToken: "emerald" | "gold";
  sortOrder: number;
  status: ContentStatusValue;
}

export interface CourseItem {
  id: string;
  trackId: string;
  teacherId: string;
  slug: string;
  titleAr: string;
  subtitleAr: string;
  descriptionHtml: string;
  level: "beginner" | "intermediate" | "advanced" | "all";
  priceCents: number;
  currency: string;
  isFree: boolean;
  thumbnailMediaId: string | null;
  estimatedHours: number;
  sortOrder: number;
  status: ContentStatusValue;
  isFeatured: boolean;
}

export interface ModuleItem {
  id: string;
  courseId: string;
  titleAr: string;
  descriptionAr: string;
  sortOrder: number;
}

export interface LessonItem {
  id: string;
  courseId: string;
  moduleId: string;
  slug: string;
  titleAr: string;
  descriptionAr: string;
  lessonType: "video" | "audio" | "article" | "quiz";
  contentHtml: string;
  externalVideoUrl: string;
  audioMediaId: string | null;
  durationSeconds: number;
  isFreePreview: boolean;
  ayahRefs: AyahReference[];
  sortOrder: number;
  status: ContentStatusValue;
}

export interface MediaAssetItem {
  id: string;
  bucket: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  folderPath: string;
  altTextAr: string;
  tags: string[];
  publicUrl: string | null;
  createdAt: string;
}

interface ContentLibraryClientProps {
  initialTracks: TrackItem[];
  initialCourses: CourseItem[];
  initialModules: ModuleItem[];
  initialLessons: LessonItem[];
  initialMedia: MediaAssetItem[];
  teachers: Array<{ id: string; label: string; isTeacher: boolean }>;
  canWriteCourses: boolean;
  canWriteMedia: boolean;
  numeralStyle: NumeralStyle;
}

type ContentTab = "tracks" | "courses" | "lessons" | "media";

const TRACK_ICON_OPTIONS = [
  "BookOpen",
  "AudioLines",
  "Mic",
  "BookmarkCheck",
  "Sparkles",
  "ScrollText",
  "GraduationCap",
  "Layers",
] as const;

const STATUS_BADGE_MAP: Record<ContentStatusValue, string> = {
  published:
    "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  draft:
    "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
  scheduled: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  archived:
    "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300 border-zinc-500/30",
};

function formatFileSize(bytes: number, numeralStyle: NumeralStyle): string {
  if (bytes < 1024) return `${formatDigits(bytes, numeralStyle)} B`;
  if (bytes < 1024 * 1024) {
    return `${formatDigits(Math.round(bytes / 1024), numeralStyle)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function swapOrderIds<T extends { id: string }>(
  items: T[],
  index: number,
  direction: -1 | 1
): string[] | null {
  const targetIdx = index + direction;
  if (targetIdx < 0 || targetIdx >= items.length) return null;
  const copy = [...items];
  const current = copy[index];
  const swap = copy[targetIdx];
  if (!current || !swap) return null;
  copy[index] = swap;
  copy[targetIdx] = current;
  return copy.map((item) => item.id);
}

export function ContentLibraryClient({
  initialTracks,
  initialCourses,
  initialModules,
  initialLessons,
  initialMedia,
  teachers,
  canWriteCourses,
  canWriteMedia,
  numeralStyle,
}: ContentLibraryClientProps) {
  const t = useTranslations("admin.content");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [activeTab, setActiveTab] = useState<ContentTab>("tracks");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Track Form State
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trackTitleAr, setTrackTitleAr] = useState("");
  const [trackSlug, setTrackSlug] = useState("");
  const [trackSubtitleAr, setTrackSubtitleAr] = useState("");
  const [trackDescriptionAr, setTrackDescriptionAr] = useState("");
  const [trackIconName, setTrackIconName] = useState("BookOpen");
  const [trackAccent, setTrackAccent] = useState<"emerald" | "gold">("emerald");
  const [trackSortOrder, setTrackSortOrder] = useState(
    initialTracks.length + 1
  );
  const [trackStatus, setTrackStatus] =
    useState<ContentStatusValue>("published");

  // Course Form State
  const defaultTeacherId =
    teachers.find((u) => u.isTeacher)?.id ?? teachers[0]?.id ?? "";
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [courseTrackId, setCourseTrackId] = useState(
    initialTracks[0]?.id ?? ""
  );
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
  const [courseSortOrder, setCourseSortOrder] = useState(
    initialCourses.length + 1
  );
  const [courseStatus, setCourseStatus] = useState<ContentStatusValue>("draft");
  const [courseFeatured, setCourseFeatured] = useState(false);

  // Module Form State
  const [selectedCourseForModules, setSelectedCourseForModules] = useState(
    initialCourses[0]?.id ?? ""
  );
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null);
  const [moduleTitleAr, setModuleTitleAr] = useState("");
  const [moduleDescAr, setModuleDescAr] = useState("");
  const [moduleSortOrder, setModuleSortOrder] = useState(1);

  // Lesson Form State
  const [selectedCourseForLessons, setSelectedCourseForLessons] = useState(
    initialCourses[0]?.id ?? ""
  );
  const modulesForLessonCourse = useMemo(
    () => initialModules.filter((m) => m.courseId === selectedCourseForLessons),
    [initialModules, selectedCourseForLessons]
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
  const [lessonAudioMediaId, setLessonAudioMediaId] = useState("");
  const [lessonContentHtml, setLessonContentHtml] = useState("");
  const [lessonDurationSec, setLessonDurationSec] = useState(0);
  const [lessonFreePreview, setLessonFreePreview] = useState(false);
  const [lessonAyahRefs, setLessonAyahRefs] = useState<AyahReference[]>([]);
  const [lessonSortOrder, setLessonSortOrder] = useState(1);
  const [lessonStatus, setLessonStatus] = useState<ContentStatusValue>("draft");

  // Media Upload & Filter State
  const [mediaBucket, setMediaBucket] = useState<
    "public-assets" | "lesson-media"
  >("public-assets");
  const [mediaFolder, setMediaFolder] = useState("/courses");
  const [mediaAltAr, setMediaAltAr] = useState("");
  const [mediaTagsText, setMediaTagsText] = useState("");
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaBucketFilter, setMediaBucketFilter] = useState<string>("all");
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const statusLabels: Record<ContentStatusValue, string> = {
    draft: t("statusDraft"),
    published: t("statusPublished"),
    scheduled: t("statusScheduled"),
    archived: t("statusArchived"),
  };

  const publicImageAssets = useMemo(
    () =>
      initialMedia.filter(
        (m) => m.bucket === "public-assets" && m.mimeType.startsWith("image/")
      ),
    [initialMedia]
  );

  const lessonMediaAssets = useMemo(
    () => initialMedia.filter((m) => m.bucket === "lesson-media"),
    [initialMedia]
  );

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return initialMedia.filter((m) => {
      if (mediaBucketFilter !== "all" && m.bucket !== mediaBucketFilter) {
        return false;
      }
      if (!q) return true;
      return (
        m.fileName.toLowerCase().includes(q) ||
        m.storagePath.toLowerCase().includes(q) ||
        m.altTextAr.toLowerCase().includes(q)
      );
    });
  }, [initialMedia, mediaBucketFilter, mediaSearch]);

  const courseModules = useMemo(
    () => initialModules.filter((m) => m.courseId === selectedCourseForModules),
    [initialModules, selectedCourseForModules]
  );

  const filteredLessons = useMemo(
    () =>
      initialLessons.filter(
        (l) =>
          (!selectedCourseForLessons ||
            l.courseId === selectedCourseForLessons) &&
          (!selectedModuleForLessons || l.moduleId === selectedModuleForLessons)
      ),
    [initialLessons, selectedCourseForLessons, selectedModuleForLessons]
  );

  const notifyResult = (res: {
    ok: boolean;
    message?: string;
    error?: string;
  }) => {
    setFeedback(
      res.ok
        ? { type: "success", text: res.message ?? "تم الحفظ بنجاح." }
        : { type: "error", text: res.error ?? "تعذر تنفيذ العملية." }
    );
    if (res.ok) router.refresh();
  };

  const resetTrackForm = () => {
    setEditingTrackId(null);
    setTrackTitleAr("");
    setTrackSlug("");
    setTrackSubtitleAr("");
    setTrackDescriptionAr("");
    setTrackIconName("BookOpen");
    setTrackAccent("emerald");
    setTrackSortOrder(initialTracks.length + 1);
    setTrackStatus("published");
  };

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
    setCourseSortOrder(initialCourses.length + 1);
    setCourseStatus("draft");
    setCourseFeatured(false);
  };

  const resetLessonForm = () => {
    setEditingLessonId(null);
    setLessonTitleAr("");
    setLessonSlug("");
    setLessonDescAr("");
    setLessonType("video");
    setLessonExternalVideoUrl("");
    setLessonAudioMediaId("");
    setLessonContentHtml("");
    setLessonDurationSec(0);
    setLessonFreePreview(false);
    setLessonAyahRefs([]);
    setLessonSortOrder(filteredLessons.length + 1);
    setLessonStatus("draft");
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
      const res = await upsertTrackAction({
        id: editingTrackId ?? undefined,
        slug: trackSlug,
        titleAr: trackTitleAr,
        subtitleAr: trackSubtitleAr,
        descriptionAr: trackDescriptionAr,
        iconName: trackIconName,
        accentToken: trackAccent,
        sortOrder: trackSortOrder,
        status: trackStatus,
      });
      if (res.ok) resetTrackForm();
      notifyResult(res);
    });
  };

  const handleCourseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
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
      });
      if (res.ok) resetCourseForm();
      notifyResult(res);
    });
  };

  const handleModuleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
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

  const handleLessonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
      const res = await upsertLessonAction({
        id: editingLessonId ?? undefined,
        courseId: selectedCourseForLessons,
        moduleId: selectedModuleForLessons,
        slug: lessonSlug,
        titleAr: lessonTitleAr,
        descriptionAr: lessonDescAr,
        lessonType,
        externalVideoUrl: lessonExternalVideoUrl,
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

  const handleStatusChange = (
    entity: "tracks" | "courses" | "lessons",
    id: string,
    status: ContentStatusValue
  ) => {
    startTransition(async () => {
      setFeedback(null);
      const res = await changeContentStatusAction({ entity, id, status });
      notifyResult(res);
    });
  };

  const handleReorder = (
    entity: "tracks" | "courses" | "modules" | "lessons",
    orderedIds: string[] | null
  ) => {
    if (!orderedIds) return;
    startTransition(async () => {
      setFeedback(null);
      const res = await reorderContentItemsAction({ entity, orderedIds });
      notifyResult(res);
    });
  };

  const handleMediaUpload = async (file: File | undefined) => {
    if (!file) return;
    setUploadingMedia(true);
    setFeedback(null);
    try {
      const tags = mediaTagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const prep = await prepareMediaUploadAction({
        bucket: mediaBucket,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        sizeBytes: file.size,
        folderPath: mediaFolder || "/",
        altTextAr: mediaAltAr,
        tags,
      });

      if (!prep.ok) {
        setFeedback({ type: "error", text: prep.error });
        return;
      }

      const supabase = createSupabaseBrowserClient();
      if (!supabase) {
        setFeedback({ type: "error", text: "عميل التخزين غير مهيأ." });
        return;
      }

      const { error: uploadErr } = await supabase.storage
        .from(prep.data.bucket)
        .uploadToSignedUrl(prep.data.storagePath, prep.data.token, file, {
          contentType: file.type || "application/octet-stream",
        });

      if (uploadErr) {
        await finalizeMediaUploadAction({ mediaId: prep.data.mediaId });
        setFeedback({
          type: "error",
          text: `فشل رفع الملف إلى التخزين: ${uploadErr.message}`,
        });
        return;
      }

      const fin = await finalizeMediaUploadAction({
        mediaId: prep.data.mediaId,
      });
      if (fin.ok) {
        setMediaAltAr("");
        setMediaTagsText("");
      }
      notifyResult(fin);
    } finally {
      setUploadingMedia(false);
    }
  };

  const handlePreviewPrivateMedia = (media: MediaAssetItem) => {
    if (media.publicUrl) {
      window.open(media.publicUrl, "_blank", "noopener,noreferrer");
      return;
    }
    startTransition(async () => {
      const res = await getAdminMediaPreviewUrlAction(media.id);
      if (res.ok) {
        window.open(res.data.url, "_blank", "noopener,noreferrer");
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const trackTitleById = useMemo(
    () => new Map(initialTracks.map((tr) => [tr.id, tr.titleAr])),
    [initialTracks]
  );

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

        <div className="flex flex-wrap gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-xs font-medium">
          {(
            [
              { id: "tracks", label: t("tracksTab"), icon: Layers },
              { id: "courses", label: t("coursesTab"), icon: BookOpen },
              { id: "lessons", label: t("lessonsTab"), icon: Film },
              { id: "media", label: t("mediaTab"), icon: ImageIcon },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition-colors ${
                  activeTab === tab.id
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-2xl p-4 text-xs font-medium ${
            feedback.type === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* TAB 1: TRACKS */}
      {activeTab === "tracks" && (
        <div className="space-y-6">
          {canWriteCourses && (
            <form
              onSubmit={handleTrackSubmit}
              className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                  {editingTrackId ? "تعديل المسار" : "إضافة مسار تعليمي جديد"}
                </h2>
                {editingTrackId && (
                  <button
                    type="button"
                    onClick={resetTrackForm}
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
                  value={trackTitleAr}
                  onChange={(e) => setTrackTitleAr(e.target.value)}
                  placeholder="عنوان المسار بالعربية"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  dir="ltr"
                  value={trackSlug}
                  onChange={(e) => setTrackSlug(e.target.value)}
                  placeholder="track-slug"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <select
                  value={trackIconName}
                  onChange={(e) => setTrackIconName(e.target.value)}
                  aria-label="أيقونة المسار"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  {TRACK_ICON_OPTIONS.map((ic) => (
                    <option key={ic} value={ic}>
                      {ic}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={trackAccent}
                    onChange={(e) =>
                      setTrackAccent(e.target.value as "emerald" | "gold")
                    }
                    aria-label="لون التمييز"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-sm"
                  >
                    <option value="emerald">زمردي</option>
                    <option value="gold">ذهبي</option>
                  </select>
                  <select
                    value={trackStatus}
                    onChange={(e) =>
                      setTrackStatus(e.target.value as ContentStatusValue)
                    }
                    aria-label="حالة المسار"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-sm"
                  >
                    <option value="published">{t("statusPublished")}</option>
                    <option value="draft">{t("statusDraft")}</option>
                    <option value="scheduled">{t("statusScheduled")}</option>
                    <option value="archived">{t("statusArchived")}</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  value={trackSubtitleAr}
                  onChange={(e) => setTrackSubtitleAr(e.target.value)}
                  placeholder="عنوان فرعي مختصر"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm sm:col-span-2"
                />
                <input
                  type="number"
                  min={0}
                  value={trackSortOrder}
                  onChange={(e) => setTrackSortOrder(Number(e.target.value))}
                  placeholder="الترتيب"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
              </div>

              <textarea
                rows={2}
                value={trackDescriptionAr}
                onChange={(e) => setTrackDescriptionAr(e.target.value)}
                placeholder="وصف المسار التعليمي..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />

              <button
                type="submit"
                disabled={isPending}
                className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                {editingTrackId ? t("save") : t("create")}
              </button>
            </form>
          )}

          {initialTracks.length === 0 ? (
            <EmptyState title={t("emptyTracks")} description="" />
          ) : (
            <div className="space-y-3">
              {initialTracks.map((tr, idx) => (
                <div
                  key={tr.id}
                  className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--border-gold)] text-xs font-bold text-[var(--accent-gold)]">
                        {formatDigits(idx + 1, numeralStyle)}
                      </span>
                      <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                        {tr.titleAr}
                      </h3>
                      <span className="font-mono text-xs text-[var(--text-muted)]">
                        /{tr.slug}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE_MAP[tr.status]}`}
                      >
                        {statusLabels[tr.status]}
                      </span>
                    </div>
                    {tr.subtitleAr && (
                      <p className="text-xs text-[var(--text-muted)]">
                        {tr.subtitleAr}
                      </p>
                    )}
                  </div>

                  {canWriteCourses && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={isPending || idx === 0}
                        onClick={() =>
                          handleReorder(
                            "tracks",
                            swapOrderIds(initialTracks, idx, -1)
                          )
                        }
                        aria-label={t("moveUp")}
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isPending || idx === initialTracks.length - 1}
                        onClick={() =>
                          handleReorder(
                            "tracks",
                            swapOrderIds(initialTracks, idx, 1)
                          )
                        }
                        aria-label={t("moveDown")}
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <select
                        value={tr.status}
                        disabled={isPending}
                        onChange={(e) =>
                          handleStatusChange(
                            "tracks",
                            tr.id,
                            e.target.value as ContentStatusValue
                          )
                        }
                        aria-label="تغيير الحالة"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-xs"
                      >
                        <option value="published">
                          {t("statusPublished")}
                        </option>
                        <option value="draft">{t("statusDraft")}</option>
                        <option value="scheduled">
                          {t("statusScheduled")}
                        </option>
                        <option value="archived">{t("statusArchived")}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTrackId(tr.id);
                          setTrackTitleAr(tr.titleAr);
                          setTrackSlug(tr.slug);
                          setTrackSubtitleAr(tr.subtitleAr);
                          setTrackDescriptionAr(tr.descriptionAr);
                          setTrackIconName(tr.iconName);
                          setTrackAccent(tr.accentToken);
                          setTrackSortOrder(tr.sortOrder);
                          setTrackStatus(tr.status);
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
                            const res = await deleteTrackAction(tr.id);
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
        </div>
      )}

      {/* TAB 2: COURSES & MODULES */}
      {activeTab === "courses" && (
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
                  {initialTracks.map((tr) => (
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
                    onChange={(e) =>
                      setCoursePriceCents(Number(e.target.value))
                    }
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

          {initialCourses.length === 0 ? (
            <EmptyState title={t("emptyCourses")} description="" />
          ) : (
            <div className="space-y-3">
              {initialCourses.map((c, idx) => (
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
                          handleReorder(
                            "courses",
                            swapOrderIds(initialCourses, idx, -1)
                          )
                        }
                        aria-label={t("moveUp")}
                        className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          isPending || idx === initialCourses.length - 1
                        }
                        onClick={() =>
                          handleReorder(
                            "courses",
                            swapOrderIds(initialCourses, idx, 1)
                          )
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
                          handleStatusChange(
                            "courses",
                            c.id,
                            e.target.value as ContentStatusValue
                          )
                        }
                        aria-label="تغيير حالة الدورة"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-xs"
                      >
                        <option value="published">
                          {t("statusPublished")}
                        </option>
                        <option value="draft">{t("statusDraft")}</option>
                        <option value="scheduled">
                          {t("statusScheduled")}
                        </option>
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

          {/* Modules Manager */}
          {initialCourses.length > 0 && (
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
                  {initialCourses.map((c) => (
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
                              handleReorder(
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
                            disabled={
                              isPending || idx === courseModules.length - 1
                            }
                            onClick={() =>
                              handleReorder(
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
      )}

      {/* TAB 3: LESSONS */}
      {activeTab === "lessons" && (
        <div className="space-y-6">
          <div className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-2">
            <select
              value={selectedCourseForLessons}
              onChange={(e) => {
                const nextCourseId = e.target.value;
                setSelectedCourseForLessons(nextCourseId);
                const firstMod = initialModules.find(
                  (m) => m.courseId === nextCourseId
                );
                setSelectedModuleForLessons(firstMod?.id ?? "");
              }}
              aria-label="تصفية بالدورة"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">اختر الدورة</option>
              {initialCourses.map((c) => (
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
                    type="url"
                    dir="ltr"
                    value={lessonExternalVideoUrl}
                    onChange={(e) => setLessonExternalVideoUrl(e.target.value)}
                    placeholder="رابط الفيديو الطويل الخارجي (https://...)"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                  />
                  <select
                    value={lessonAudioMediaId}
                    onChange={(e) => setLessonAudioMediaId(e.target.value)}
                    aria-label="ملف صوتي أو PDF من مكتبة الوسائط"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                  >
                    <option value="">بدون ملف صوت/PDF مرفق</option>
                    {lessonMediaAssets.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fileName} ({m.mimeType})
                      </option>
                    ))}
                  </select>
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
                    onChange={(e) =>
                      setLessonDurationSec(Number(e.target.value))
                    }
                    placeholder="المدة بالثواني"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                  />
                  <div className="flex items-center gap-4">
                    <input
                      type="number"
                      min={0}
                      value={lessonSortOrder}
                      onChange={(e) =>
                        setLessonSortOrder(Number(e.target.value))
                      }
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
                      تنبيه: تم رصد نص قرآني أو علامات تشكيل مطوّلة داخل الشرح؛
                      يُنصح بإدراج المرجع عبر «منتقي الآيات الموثّق» أدناه بدلاً من
                      النسخ اليدوي.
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
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300">
                          معاينة مجانية
                        </span>
                      )}
                      {l.ayahRefs.map((ref) => (
                        <span
                          key={`${ref.surah}:${ref.from_ayah}-${ref.to_ayah}`}
                          className="rounded-full border border-[var(--border-gold)] bg-emerald-500/10 px-2 py-0.5 text-[11px]"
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
                          handleReorder(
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
                        disabled={
                          isPending || idx === filteredLessons.length - 1
                        }
                        onClick={() =>
                          handleReorder(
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
                          handleStatusChange(
                            "lessons",
                            l.id,
                            e.target.value as ContentStatusValue
                          )
                        }
                        aria-label="تغيير حالة الدرس"
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1 text-xs"
                      >
                        <option value="published">
                          {t("statusPublished")}
                        </option>
                        <option value="draft">{t("statusDraft")}</option>
                        <option value="scheduled">
                          {t("statusScheduled")}
                        </option>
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
        </div>
      )}

      {/* TAB 4: MEDIA LIBRARY */}
      {activeTab === "media" && (
        <div className="space-y-6">
          {canWriteMedia && (
            <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
              <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                رفع ملف موثّق (Signed Upload + Magic Bytes)
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                الصور العامة (JPEG/PNG/WebP/AVIF/ICO حتى 5MB بدون SVG) في{" "}
                <code dir="ltr">public-assets</code>، والصوتيات وملفات PDF (حتى
                50MB) في الحاوية الخاصة <code dir="ltr">lesson-media</code>.
              </p>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <select
                  value={mediaBucket}
                  onChange={(e) =>
                    setMediaBucket(
                      e.target.value as "public-assets" | "lesson-media"
                    )
                  }
                  aria-label="حاوية التخزين"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                >
                  <option value="public-assets">
                    صور عامة (public-assets)
                  </option>
                  <option value="lesson-media">
                    وسائط دروس خاصة (lesson-media)
                  </option>
                </select>
                <input
                  type="text"
                  dir="ltr"
                  value={mediaFolder}
                  onChange={(e) => setMediaFolder(e.target.value)}
                  placeholder="/courses"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={mediaAltAr}
                  onChange={(e) => setMediaAltAr(e.target.value)}
                  placeholder="وصف بديل للملف"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={mediaTagsText}
                  onChange={(e) => setMediaTagsText(e.target.value)}
                  placeholder="وسوم مفصولة بفاصلة"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
              </div>

              <label className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90">
                <Upload className="h-4 w-4" />
                <span>
                  {uploadingMedia ? "جارٍ الرفع والتحقق..." : "اختر ملفاً للرفع"}
                </span>
                <input
                  type="file"
                  disabled={uploadingMedia}
                  accept={
                    mediaBucket === "public-assets"
                      ? "image/jpeg,image/png,image/webp,image/avif,image/x-icon"
                      : "audio/*,application/pdf,image/jpeg,image/png,image/webp"
                  }
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    void handleMediaUpload(file);
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          )}

          <div className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-2">
            <input
              type="search"
              value={mediaSearch}
              onChange={(e) => setMediaSearch(e.target.value)}
              placeholder="ابحث باسم الملف أو المسار..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            />
            <select
              value={mediaBucketFilter}
              onChange={(e) => setMediaBucketFilter(e.target.value)}
              aria-label="تصفية الحاوية"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm"
            >
              <option value="all">كل الحاويات</option>
              <option value="public-assets">صور عامة (public-assets)</option>
              <option value="lesson-media">وسائط خاصة (lesson-media)</option>
            </select>
          </div>

          {filteredMedia.length === 0 ? (
            <EmptyState title={t("emptyMedia")} description="" />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredMedia.map((m) => (
                <div
                  key={m.id}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {m.mimeType.startsWith("audio/") ? (
                          <FileAudio className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                        ) : (
                          <ImageIcon className="h-4 w-4 shrink-0 text-[var(--accent-gold)]" />
                        )}
                        <span className="line-clamp-1 text-sm font-semibold text-[var(--text-primary)]">
                          {m.fileName}
                        </span>
                      </div>
                      <span className="shrink-0 rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-[10px]">
                        {m.bucket === "public-assets" ? "عام" : "خاص"}
                      </span>
                    </div>
                    <p
                      dir="ltr"
                      className="truncate font-mono text-[11px] text-[var(--text-muted)]"
                    >
                      {m.mimeType} • {formatFileSize(m.sizeBytes, numeralStyle)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <button
                      type="button"
                      onClick={() => handlePreviewPrivateMedia(m)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-gold)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>معاينة</span>
                    </button>
                    {canWriteMedia && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            const res = await deleteMediaAssetAction({
                              mediaId: m.id,
                            });
                            notifyResult(res);
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs text-red-600 dark:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t("delete")}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

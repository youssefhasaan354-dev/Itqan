import type { NumeralStyle } from "@/config/site";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import { formatDigits } from "@/lib/numerals";
import type { AyahReference } from "@/lib/quran/refs";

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
  requiresScholarReview: boolean;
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
  videoOpenMode: "embed" | "external" | null;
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
  externalAudioUrl: string;
  audioMediaId: string | null;
  durationSeconds: number;
  isFreePreview: boolean;
  ayahRefs: AyahReference[];
  sortOrder: number;
  status: ContentStatusValue;
}

export interface LessonExternalResourceItem {
  id: string;
  lessonId: string;
  titleAr: string;
  externalUrl: string;
  provider: string;
  resourceKind: string;
  sortOrder: number;
}

export interface BrokenLinkCheckItem {
  id: string;
  sourceTable: string;
  sourceTitleAr: string;
  fieldName: string;
  url: string;
  provider: string | null;
  httpStatus: number | null;
  ok: boolean;
  errorMessage: string | null;
  checkedAt: string;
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

export type ContentFeedback = {
  type: "success" | "error";
  text: string;
};

export type NotifyContentResult = (res: {
  ok: boolean;
  message?: string;
  error?: string;
}) => void;

export const TRACK_ICON_OPTIONS = [
  "BookOpen",
  "AudioLines",
  "Mic",
  "BookmarkCheck",
  "Sparkles",
  "ScrollText",
  "GraduationCap",
  "Layers",
] as const;

export const STATUS_BADGE_MAP: Record<ContentStatusValue, string> = {
  published:
    "bg-[var(--status-success-bg)] text-[var(--status-success-text)] border-[var(--status-success-border)]",
  draft:
    "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30",
  scheduled: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  archived:
    "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300 border-zinc-500/30",
};

export function formatFileSize(
  bytes: number,
  numeralStyle: NumeralStyle
): string {
  if (bytes < 1024) return `${formatDigits(bytes, numeralStyle)} B`;
  if (bytes < 1024 * 1024) {
    return `${formatDigits(Math.round(bytes / 1024), numeralStyle)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function swapOrderIds<T extends { id: string }>(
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

"use client";

import {
  ExternalLink,
  FileAudio,
  Image as ImageIcon,
  Trash2,
  Upload,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import type { NumeralStyle } from "@/config/site";
import {
  deleteMediaAssetAction,
  finalizeMediaUploadAction,
  getAdminMediaPreviewUrlAction,
  prepareMediaUploadAction,
} from "@/features/admin/media-actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  formatFileSize,
  type ContentFeedback,
  type MediaAssetItem,
  type NotifyContentResult,
} from "./types";

interface MediaTabProps {
  mediaAssets: MediaAssetItem[];
  canWriteMedia: boolean;
  numeralStyle: NumeralStyle;
  setFeedback: (next: ContentFeedback | null) => void;
  notifyResult: NotifyContentResult;
}

export function MediaTab({
  mediaAssets,
  canWriteMedia,
  numeralStyle,
  setFeedback,
  notifyResult,
}: MediaTabProps) {
  const t = useTranslations("admin.content");
  const [isPending, startTransition] = useTransition();

  const [mediaBucket, setMediaBucket] = useState<
    "public-assets" | "lesson-media"
  >("public-assets");
  const [mediaFolder, setMediaFolder] = useState("/courses");
  const [mediaAltAr, setMediaAltAr] = useState("");
  const [mediaTagsText, setMediaTagsText] = useState("");
  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaBucketFilter, setMediaBucketFilter] = useState<string>("all");
  const [uploadingMedia, setUploadingMedia] = useState(false);

  const filteredMedia = useMemo(() => {
    const q = mediaSearch.trim().toLowerCase();
    return mediaAssets.filter((m) => {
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
  }, [mediaAssets, mediaBucketFilter, mediaSearch]);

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

  return (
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
              <option value="public-assets">صور عامة (public-assets)</option>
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
  );
}

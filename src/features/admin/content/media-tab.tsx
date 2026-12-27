"use client";

import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileAudio,
  Image as ImageIcon,
  Link2,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import type { NumeralStyle } from "@/config/site";
import { runBrokenLinksCheckAction } from "@/features/admin/content-actions";
import {
  deleteMediaAssetAction,
  getAdminMediaPreviewUrlAction,
} from "@/features/admin/media-actions";
import { getExternalProviderLabelAr } from "@/lib/links/external-links";
import {
  formatFileSize,
  type BrokenLinkCheckItem,
  type ContentFeedback,
  type MediaAssetItem,
  type NotifyContentResult,
} from "./types";

interface MediaTabProps {
  mediaAssets: MediaAssetItem[];
  brokenLinks: BrokenLinkCheckItem[];
  canWriteMedia: boolean;
  canWriteCourses: boolean;
  numeralStyle: NumeralStyle;
  setFeedback: (next: ContentFeedback | null) => void;
  notifyResult: NotifyContentResult;
}

export function MediaTab({
  mediaAssets,
  brokenLinks,
  canWriteMedia,
  canWriteCourses,
  numeralStyle,
  setFeedback,
  notifyResult,
}: MediaTabProps) {
  const t = useTranslations("admin.content");
  const [isPending, startTransition] = useTransition();

  const [mediaSearch, setMediaSearch] = useState("");
  const [mediaBucketFilter, setMediaBucketFilter] = useState<string>("all");
  const [showOnlyBroken, setShowOnlyBroken] = useState(true);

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

  const displayedLinks = useMemo(
    () => (showOnlyBroken ? brokenLinks.filter((b) => !b.ok) : brokenLinks),
    [brokenLinks, showOnlyBroken]
  );

  const brokenCount = useMemo(
    () => brokenLinks.filter((b) => !b.ok).length,
    [brokenLinks]
  );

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
      <div className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
        <div className="flex items-start gap-2.5">
          <Link2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent-gold)]" />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
              سياسة الروابط فقط (تقليل التكلفة والاستضافة)
            </h2>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              تم إيقاف رفع الفيديوهات والصوتيات وملفات PDF من لوحة الإدارة؛ تُدار
              الدروس والمرفقات الآن عبر روابط خارجية آمنة فقط (YouTube، Google
              Drive، Zoom، Google Meet، Telegram، SoundCloud). تُبقي المنصة فقط
              على الرفع الضروري الصغير: الشعارات (إعدادات الموقع)، الصور الشخصية
              (مع نزع EXIF)، وإيصالات الدفع اليدوي. تبقى الملفات القديمة أدناه
              متاحة للقراءة دون أي حذف تلقائي.
            </p>
          </div>
        </div>
      </div>

      {/* Daily Broken Links Check Report */}
      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
              فحص الروابط المعطلة اليومي
            </h3>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              يعمل تلقائياً يومياً ضمن مهمة الصيانة المجدولة؛ المعطل في آخر سجل:{" "}
              <strong>{brokenCount}</strong>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              <input
                type="checkbox"
                checked={showOnlyBroken}
                onChange={(e) => setShowOnlyBroken(e.target.checked)}
              />
              <span>إظهار المعطلة فقط</span>
            </label>
            {canWriteCourses && (
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await runBrokenLinksCheckAction();
                    notifyResult(res);
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`}
                />
                <span>تشغيل الفحص الآن</span>
              </button>
            )}
          </div>
        </div>

        {displayedLinks.length === 0 ? (
          <div className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-xs text-[var(--text-muted)]">
            <CheckCircle2 className="h-4 w-4 text-[var(--status-success-text)]" />
            <span>
              {showOnlyBroken
                ? "لا توجد روابط معطلة مسجلة حالياً."
                : "لم يُسجَّل فحص روابط بعد."}
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {displayedLinks.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {b.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success-text)]" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                    )}
                    <span className="font-semibold text-[var(--text-primary)]">
                      {b.sourceTitleAr}
                    </span>
                    <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 text-[10px]">
                      {getExternalProviderLabelAr(b.provider)}
                    </span>
                    {b.httpStatus !== null && (
                      <span className="font-mono text-[10px] text-[var(--text-muted)]">
                        HTTP {b.httpStatus}
                      </span>
                    )}
                  </div>
                  <p
                    dir="ltr"
                    className="truncate font-mono text-[11px] text-[var(--text-muted)]"
                  >
                    {b.url}
                  </p>
                  {b.errorMessage && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      {b.errorMessage}
                    </p>
                  )}
                </div>
                <a
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-[11px] text-[var(--accent-gold)]"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>فحص</span>
                </a>
              </div>
            ))}
          </div>
        )}
      </section>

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
          <option value="lesson-media">وسائط سابقة (lesson-media)</option>
          <option value="user-avatars">صور شخصية (user-avatars)</option>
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

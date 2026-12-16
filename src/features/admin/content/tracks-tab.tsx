"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import type { NumeralStyle } from "@/config/site";
import {
  deleteTrackAction,
  upsertTrackAction,
} from "@/features/admin/content-actions";
import type { ContentStatusValue } from "@/features/admin/content-schemas";
import { formatDigits } from "@/lib/numerals";
import {
  STATUS_BADGE_MAP,
  swapOrderIds,
  TRACK_ICON_OPTIONS,
  type NotifyContentResult,
  type TrackItem,
} from "./types";

interface TracksTabProps {
  tracks: TrackItem[];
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

export function TracksTab({
  tracks,
  canWriteCourses,
  numeralStyle,
  onStatusChange,
  onReorder,
  notifyResult,
  clearFeedback,
}: TracksTabProps) {
  const t = useTranslations("admin.content");
  const [isPending, startTransition] = useTransition();

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [trackTitleAr, setTrackTitleAr] = useState("");
  const [trackSlug, setTrackSlug] = useState("");
  const [trackSubtitleAr, setTrackSubtitleAr] = useState("");
  const [trackDescriptionAr, setTrackDescriptionAr] = useState("");
  const [trackIconName, setTrackIconName] = useState("BookOpen");
  const [trackAccent, setTrackAccent] = useState<"emerald" | "gold">("emerald");
  const [trackSortOrder, setTrackSortOrder] = useState(tracks.length + 1);
  const [trackStatus, setTrackStatus] = useState<ContentStatusValue>("draft");
  const [trackRequiresReview, setTrackRequiresReview] = useState(false);

  const statusLabels: Record<ContentStatusValue, string> = {
    draft: t("statusDraft"),
    published: t("statusPublished"),
    scheduled: t("statusScheduled"),
    archived: t("statusArchived"),
  };

  const resetTrackForm = () => {
    setEditingTrackId(null);
    setTrackTitleAr("");
    setTrackSlug("");
    setTrackSubtitleAr("");
    setTrackDescriptionAr("");
    setTrackIconName("BookOpen");
    setTrackAccent("emerald");
    setTrackSortOrder(tracks.length + 1);
    setTrackStatus("draft");
    setTrackRequiresReview(false);
  };

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      clearFeedback();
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
        requiresScholarReview: trackRequiresReview,
      });
      if (res.ok) resetTrackForm();
      notifyResult(res);
    });
  };

  return (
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
                <option value="emerald">كحلي</option>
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

          <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={trackRequiresReview}
              onChange={(e) => setTrackRequiresReview(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span>
              يتطلب مراجعة شرعية وعلمية قبل النشر (يمنع النشر حتى اعتماد
              المراجعة)
            </span>
          </label>

          <button
            type="submit"
            disabled={isPending}
            className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
          >
            {editingTrackId ? t("save") : t("create")}
          </button>
        </form>
      )}

      {tracks.length === 0 ? (
        <EmptyState title={t("emptyTracks")} description="" />
      ) : (
        <div className="space-y-3">
          {tracks.map((tr, idx) => (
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
                  {tr.requiresScholarReview && (
                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                      يتطلب مراجعة شرعية وعلمية قبل النشر
                    </span>
                  )}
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
                      onReorder("tracks", swapOrderIds(tracks, idx, -1))
                    }
                    aria-label={t("moveUp")}
                    className="rounded-lg border border-[var(--border-subtle)] p-1.5 text-xs disabled:opacity-40"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={isPending || idx === tracks.length - 1}
                    onClick={() =>
                      onReorder("tracks", swapOrderIds(tracks, idx, 1))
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
                      onStatusChange(
                        "tracks",
                        tr.id,
                        e.target.value as ContentStatusValue
                      )
                    }
                    aria-label="تغيير الحالة"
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
                      setEditingTrackId(tr.id);
                      setTrackTitleAr(tr.titleAr);
                      setTrackSlug(tr.slug);
                      setTrackSubtitleAr(tr.subtitleAr);
                      setTrackDescriptionAr(tr.descriptionAr);
                      setTrackIconName(tr.iconName);
                      setTrackAccent(tr.accentToken);
                      setTrackSortOrder(tr.sortOrder);
                      setTrackStatus(tr.status);
                      setTrackRequiresReview(tr.requiresScholarReview);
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
  );
}

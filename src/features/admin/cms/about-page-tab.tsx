"use client";

import { useState, useTransition } from "react";
import { saveAboutPageAction } from "@/features/admin/cms-actions";
import type { HomeSectionCardInput } from "@/features/admin/cms/home-sections-tab";

export interface EditableAboutPageData {
  titleAr: string;
  bodyAr: string;
  items: HomeSectionCardInput[];
  status: "draft" | "published" | "scheduled" | "archived";
  reviewedConfirmed: boolean;
  reviewedBy: string;
}

export function AboutPageTab({
  initialData,
  onFeedback,
}: {
  initialData: EditableAboutPageData;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [titleAr, setTitleAr] = useState(initialData.titleAr);
  const [bodyAr, setBodyAr] = useState(initialData.bodyAr);
  const [items, setItems] = useState<HomeSectionCardInput[]>(initialData.items);
  const [status, setStatus] = useState<EditableAboutPageData["status"]>(
    initialData.status
  );
  const [reviewedConfirmed, setReviewedConfirmed] = useState(
    initialData.reviewedConfirmed
  );
  const [reviewedBy, setReviewedBy] = useState(initialData.reviewedBy);
  const [isPending, startTransition] = useTransition();

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveAboutPageAction({
        titleAr,
        bodyAr,
        items,
        status,
        reviewedConfirmed,
        reviewedBy,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <form
      onSubmit={handleSave}
      className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
    >
      <div>
        <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
          صفحة «عن المنصة» (/about)
        </h2>
        <p className="text-xs text-[var(--text-muted)]">
          يُعرض هذا المحتوى في صفحة /about المستقلة عند نشره وتفعيل ظهور الصفحة
          من الإعدادات.
        </p>
      </div>

      <div>
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          العنوان الرئيسي
        </label>
        <input
          type="text"
          required
          value={titleAr}
          onChange={(e) => setTitleAr(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-[var(--text-secondary)]">
          النص التعريفي الكامل
        </label>
        <textarea
          rows={5}
          required
          value={bodyAr}
          onChange={(e) => setBodyAr(e.target.value)}
          className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
        />
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            ركائز أو بنود إضافية
          </span>
          {items.length < 8 && (
            <button
              type="button"
              onClick={() =>
                setItems((prev) => [
                  ...prev,
                  { titleAr: "", descriptionAr: "" },
                ])
              }
              className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
            >
              إضافة بند
            </button>
          )}
        </div>
        {items.map((item, idx) => (
          <div
            key={idx}
            className="grid gap-2 rounded-xl border border-[var(--border-subtle)] p-3 sm:grid-cols-[1fr,1.5fr,auto]"
          >
            <input
              type="text"
              placeholder="عنوان البند"
              value={item.titleAr}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((it, i) =>
                    i === idx ? { ...it, titleAr: e.target.value } : it
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
            />
            <input
              type="text"
              placeholder="وصف البند"
              value={item.descriptionAr}
              onChange={(e) =>
                setItems((prev) =>
                  prev.map((it, i) =>
                    i === idx ? { ...it, descriptionAr: e.target.value } : it
                  )
                )
              }
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                setItems((prev) => prev.filter((_, i) => i !== idx))
              }
              className="rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-500/10"
            >
              حذف
            </button>
          </div>
        ))}
      </div>

      <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
        <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
          <input
            type="checkbox"
            checked={reviewedConfirmed}
            onChange={(e) => setReviewedConfirmed(e.target.checked)}
            className="h-4 w-4 accent-[var(--accent-primary)]"
          />
          <span>
            تمت مراجعة نص صفحة عن المنصة واعتماده علمياً ولغوياً قبل النشر
          </span>
        </label>
        <input
          type="text"
          placeholder="تمت المراجعة بواسطة (الاسم أو الجهة المراجعة)"
          value={reviewedBy}
          onChange={(e) => setReviewedBy(e.target.value)}
          required={status === "published"}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <select
          value={status}
          onChange={(e) =>
            setStatus(e.target.value as EditableAboutPageData["status"])
          }
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
        >
          <option value="draft">مسودة (مخفية)</option>
          <option value="published">منشورة</option>
        </select>

        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          {isPending ? "جارٍ الحفظ..." : "حفظ صفحة عن المنصة"}
        </button>
      </div>
    </form>
  );
}

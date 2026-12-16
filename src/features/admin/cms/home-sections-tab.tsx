"use client";

import { useState, useTransition } from "react";
import { saveHomeSectionAction } from "@/features/admin/cms-actions";

export interface HomeSectionCardInput {
  titleAr: string;
  descriptionAr: string;
}

export interface EditableHomeSection {
  sectionKey: "about" | "what_you_study" | "how_it_works" | "final_cta";
  labelAr: string;
  eyebrowAr: string;
  titleAr: string;
  subtitleOrBodyAr: string;
  items: HomeSectionCardInput[];
  ctaLabelAr: string;
  ctaHref: string;
  secondaryLabelAr: string;
  secondaryHref: string;
  status: "draft" | "published" | "scheduled" | "archived";
  reviewedConfirmed: boolean;
  reviewedBy: string;
}

export function HomeSectionsTab({
  initialSections,
  onFeedback,
}: {
  initialSections: EditableHomeSection[];
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [sections, setSections] = useState(initialSections);
  const [selectedKey, setSelectedKey] = useState<
    EditableHomeSection["sectionKey"]
  >(initialSections[0]?.sectionKey ?? "about");
  const current =
    sections.find((s) => s.sectionKey === selectedKey) ?? sections[0]!;

  const [eyebrowAr, setEyebrowAr] = useState(current.eyebrowAr);
  const [titleAr, setTitleAr] = useState(current.titleAr);
  const [subtitleOrBodyAr, setSubtitleOrBodyAr] = useState(
    current.subtitleOrBodyAr
  );
  const [items, setItems] = useState<HomeSectionCardInput[]>(current.items);
  const [ctaLabelAr, setCtaLabelAr] = useState(current.ctaLabelAr);
  const [ctaHref, setCtaHref] = useState(current.ctaHref);
  const [secondaryLabelAr, setSecondaryLabelAr] = useState(
    current.secondaryLabelAr
  );
  const [secondaryHref, setSecondaryHref] = useState(current.secondaryHref);
  const [status, setStatus] = useState<EditableHomeSection["status"]>(
    current.status
  );
  const [reviewedConfirmed, setReviewedConfirmed] = useState(
    current.reviewedConfirmed
  );
  const [reviewedBy, setReviewedBy] = useState(current.reviewedBy);
  const [isPending, startTransition] = useTransition();

  function selectSection(key: EditableHomeSection["sectionKey"]) {
    setSelectedKey(key);
    const next = sections.find((s) => s.sectionKey === key);
    if (!next) return;
    setEyebrowAr(next.eyebrowAr);
    setTitleAr(next.titleAr);
    setSubtitleOrBodyAr(next.subtitleOrBodyAr);
    setItems(next.items);
    setCtaLabelAr(next.ctaLabelAr);
    setCtaHref(next.ctaHref);
    setSecondaryLabelAr(next.secondaryLabelAr);
    setSecondaryHref(next.secondaryHref);
    setStatus(next.status);
    setReviewedConfirmed(next.reviewedConfirmed);
    setReviewedBy(next.reviewedBy);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveHomeSectionAction({
        sectionKey: selectedKey,
        eyebrowAr,
        titleAr,
        subtitleOrBodyAr,
        items,
        ctaLabelAr,
        ctaHref,
        secondaryLabelAr,
        secondaryHref,
        status,
        reviewedConfirmed,
        reviewedBy,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setSections((prev) =>
        prev.map((s) =>
          s.sectionKey === selectedKey
            ? {
                ...s,
                eyebrowAr,
                titleAr,
                subtitleOrBodyAr,
                items,
                ctaLabelAr,
                ctaHref,
                secondaryLabelAr,
                secondaryHref,
                status,
                reviewedConfirmed,
                reviewedBy,
              }
            : s
        )
      );
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {sections.map((s) => (
          <button
            key={s.sectionKey}
            type="button"
            onClick={() => selectSection(s.sectionKey)}
            className={`rounded-xl border px-3.5 py-2 text-xs font-medium ${
              selectedKey === s.sectionKey
                ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            {s.labelAr}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
      >
        {selectedKey === "about" && (
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)]">
              العنوان العلوي الصغير
            </label>
            <input
              type="text"
              value={eyebrowAr}
              onChange={(e) => setEyebrowAr(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)]">
            عنوان القسم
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
            {selectedKey === "about" || selectedKey === "final_cta"
              ? "النص التعريفي"
              : "الوصف المختصر أسفل العنوان"}
          </label>
          <textarea
            rows={3}
            required
            value={subtitleOrBodyAr}
            onChange={(e) => setSubtitleOrBodyAr(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
          />
        </div>

        {(selectedKey === "what_you_study" ||
          selectedKey === "how_it_works") && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                {selectedKey === "what_you_study"
                  ? "بطاقات المحاور الدراسية"
                  : "خطوات سير الدراسة"}
              </span>
              {items.length < 6 && (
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
                  + إضافة عنصر
                </button>
              )}
            </div>

            {items.map((item, idx) => (
              <div
                key={idx}
                className="grid gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 sm:grid-cols-[1fr_2fr_auto]"
              >
                <input
                  type="text"
                  required
                  placeholder="العنوان"
                  value={item.titleAr}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx ? { ...row, titleAr: e.target.value } : row
                      )
                    )
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  required
                  placeholder="الشرح المختصر"
                  value={item.descriptionAr}
                  onChange={(e) =>
                    setItems((prev) =>
                      prev.map((row, i) =>
                        i === idx
                          ? { ...row, descriptionAr: e.target.value }
                          : row
                      )
                    )
                  }
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs"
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
        )}

        {selectedKey === "final_cta" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              type="text"
              placeholder="نص الزر الرئيسي"
              value={ctaLabelAr}
              onChange={(e) => setCtaLabelAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="/register"
              value={ctaHref}
              onChange={(e) => setCtaHref(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="نص الزر الثانوي"
              value={secondaryLabelAr}
              onChange={(e) => setSecondaryLabelAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="/mushaf"
              value={secondaryHref}
              onChange={(e) => setSecondaryHref(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={reviewedConfirmed}
              onChange={(e) => setReviewedConfirmed(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span>
              تمت مراجعة نص القسم واعتماده علمياً ولغوياً قبل النشر (مطلوب عند
              الحالة «منشور»)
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
              setStatus(e.target.value as EditableHomeSection["status"])
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
          >
            <option value="published">منشور</option>
            <option value="draft">مسودة (مخفي)</option>
          </select>

          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPending ? "جارٍ الحفظ..." : "حفظ التغييرات"}
          </button>
        </div>
      </form>
    </div>
  );
}

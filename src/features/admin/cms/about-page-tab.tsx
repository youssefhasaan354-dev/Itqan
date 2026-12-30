"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import {
  saveAboutSectionAction,
  reorderAboutSectionsAction,
  toggleAboutSectionVisibilityAction,
} from "@/features/admin/cms/about-sections-actions";

export interface AboutSectionEditorRow {
  sectionKey: string;
  labelAr: string;
  eyebrowAr: string;
  eyebrowEn: string;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  imageUrl: string;
  videoUrl: string;
  ctaLabelAr: string;
  ctaLabelEn: string;
  ctaHref: string;
  items: Array<{
    title_ar: string;
    title_en: string;
    body_ar: string;
    body_en: string;
    image_url: string;
  }>;
  status: "draft" | "published";
  isHidden: boolean;
  sortOrder: number;
}

const IMAGE_PRESETS = [
  { label: "— بدون صورة —", value: "" },
  {
    label: "فناء المسجد (hero-mosque.webp)",
    value: "/images/hero-mosque.webp",
  },
  { label: "مكتب الدراسة (study-desk.webp)", value: "/images/study-desk.webp" },
  {
    label: "القبة الهندسية (islamic-dome.webp)",
    value: "/images/islamic-dome.webp",
  },
];

export interface EditableAboutPageData {
  titleAr: string;
  bodyAr: string;
  items: Array<{ titleAr: string; descriptionAr: string }>;
  status: "draft" | "published" | "scheduled" | "archived";
  reviewedConfirmed: boolean;
  reviewedBy: string;
}

export function AboutPageTab({
  initialSections,
  onFeedback,
}: {
  initialSections?: AboutSectionEditorRow[];
  initialData?: EditableAboutPageData;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [sections, setSections] = useState<AboutSectionEditorRow[]>(
    initialSections ?? []
  );
  const [selectedKey, setSelectedKey] = useState<string>(
    initialSections?.[0]?.sectionKey ?? "hero"
  );
  const [isPending, startTransition] = useTransition();

  const active = sections.find((s) => s.sectionKey === selectedKey);

  function updateActive(patch: Partial<AboutSectionEditorRow>) {
    setSections((prev) =>
      prev.map((s) => (s.sectionKey === selectedKey ? { ...s, ...patch } : s))
    );
  }

  function handleMove(idx: number, dir: -1 | 1) {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= sections.length) return;
    const next = [...sections];
    const [moved] = next.splice(idx, 1);
    if (!moved) return;
    next.splice(targetIdx, 0, moved);
    const reordered = next.map((s, i) => ({ ...s, sortOrder: i + 1 }));
    setSections(reordered);
    startTransition(async () => {
      const res = await reorderAboutSectionsAction(
        reordered.map((s) => s.sectionKey)
      );
      onFeedback(
        res.ok
          ? { type: "ok", text: res.message }
          : { type: "err", text: res.error }
      );
    });
  }

  function handleToggleHidden(sec: AboutSectionEditorRow) {
    const nextHidden = !sec.isHidden;
    setSections((prev) =>
      prev.map((s) =>
        s.sectionKey === sec.sectionKey ? { ...s, isHidden: nextHidden } : s
      )
    );
    startTransition(async () => {
      const res = await toggleAboutSectionVisibilityAction(
        sec.sectionKey,
        nextHidden
      );
      onFeedback(
        res.ok
          ? { type: "ok", text: res.message }
          : { type: "err", text: res.error }
      );
    });
  }

  function handleSaveActive(e: React.FormEvent) {
    e.preventDefault();
    if (!active) return;
    startTransition(async () => {
      const res = await saveAboutSectionAction({
        sectionKey: active.sectionKey,
        eyebrowAr: active.eyebrowAr,
        eyebrowEn: active.eyebrowEn,
        titleAr: active.titleAr,
        titleEn: active.titleEn,
        bodyAr: active.bodyAr,
        bodyEn: active.bodyEn,
        imageUrl: active.imageUrl,
        videoUrl: active.videoUrl,
        ctaLabelAr: active.ctaLabelAr,
        ctaLabelEn: active.ctaLabelEn,
        ctaHref: active.ctaHref,
        items: active.items,
        status: active.status,
        isHidden: active.isHidden,
        sortOrder: active.sortOrder,
      });
      onFeedback(
        res.ok
          ? { type: "ok", text: res.message }
          : { type: "err", text: res.error }
      );
    });
  }

  if (sections.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
        لم يتم تحميل أقسام صفحة عن الأكاديمية بعد.
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[300px_1fr]">
      <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
        <p className="px-2 py-1 text-xs font-bold text-[var(--text-primary)]">
          أقسام /about (اسحب أو رتّب وأخفِ)
        </p>
        {sections.map((sec, idx) => {
          const isSelected = sec.sectionKey === selectedKey;
          return (
            <div
              key={sec.sectionKey}
              className={`flex items-center justify-between gap-1 rounded-xl border px-2 py-2 text-xs ${
                isSelected
                  ? "border-[var(--border-gold)] bg-[var(--bg-secondary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-primary)]"
              }`}
            >
              <button
                type="button"
                onClick={() => setSelectedKey(sec.sectionKey)}
                className="min-w-0 flex-1 truncate text-start font-medium text-[var(--text-primary)]"
              >
                {idx + 1}. {sec.labelAr}
                {sec.isHidden && (
                  <span className="ms-1 text-[10px] text-[var(--text-muted)]">
                    (مخفي)
                  </span>
                )}
              </button>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  aria-label="تحريك لأعلى"
                  disabled={idx === 0 || isPending}
                  onClick={() => handleMove(idx, -1)}
                  className="rounded p-1 hover:bg-[var(--bg-muted)] disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="تحريك لأسفل"
                  disabled={idx === sections.length - 1 || isPending}
                  onClick={() => handleMove(idx, 1)}
                  className="rounded p-1 hover:bg-[var(--bg-muted)] disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={sec.isHidden ? "إظهار القسم" : "إخفاء القسم"}
                  disabled={isPending}
                  onClick={() => handleToggleHidden(sec)}
                  className="rounded p-1 text-[var(--accent-gold)] hover:bg-[var(--bg-muted)]"
                >
                  {sec.isHidden ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {active && (
        <form
          onSubmit={handleSaveActive}
          className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                {active.labelAr}
              </h2>
              <p className="font-mono text-[11px] text-[var(--text-muted)]">
                about:{active.sectionKey}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={active.status}
                onChange={(e) =>
                  updateActive({
                    status: e.target.value as "draft" | "published",
                  })
                }
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs"
              >
                <option value="published">منشور</option>
                <option value="draft">مسودة</option>
              </select>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
              >
                {isPending ? "جارٍ الحفظ..." : "حفظ القسم"}
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                عنوان علوي (عربي)
              </label>
              <input
                type="text"
                value={active.eyebrowAr}
                onChange={(e) => updateActive({ eyebrowAr: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Eyebrow (English)
              </label>
              <input
                type="text"
                dir="ltr"
                value={active.eyebrowEn}
                onChange={(e) => updateActive({ eyebrowEn: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                العنوان (عربي)
              </label>
              <input
                type="text"
                value={active.titleAr}
                onChange={(e) => updateActive({ titleAr: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Title (English)
              </label>
              <input
                type="text"
                dir="ltr"
                value={active.titleEn}
                onChange={(e) => updateActive({ titleEn: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                النص (عربي)
              </label>
              <textarea
                rows={4}
                value={active.bodyAr}
                onChange={(e) => updateActive({ bodyAr: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Body (English — falls back to Arabic)
              </label>
              <textarea
                rows={4}
                dir="ltr"
                value={active.bodyEn}
                onChange={(e) => updateActive({ bodyEn: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                صورة القسم (جاهزة أو رابط مخصص)
              </label>
              <select
                value={
                  IMAGE_PRESETS.some((p) => p.value === active.imageUrl)
                    ? active.imageUrl
                    : ""
                }
                onChange={(e) => updateActive({ imageUrl: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              >
                {IMAGE_PRESETS.map((p) => (
                  <option key={p.label} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                dir="ltr"
                placeholder="/images/... أو https://..."
                value={active.imageUrl}
                onChange={(e) => updateActive({ imageUrl: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                رابط فيديو (اختياري — https فقط)
              </label>
              <input
                type="url"
                dir="ltr"
                placeholder="https://www.youtube.com/watch?v=..."
                value={active.videoUrl}
                onChange={(e) => updateActive({ videoUrl: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <input
              type="text"
              placeholder="نص الزر (عربي)"
              value={active.ctaLabelAr}
              onChange={(e) => updateActive({ ctaLabelAr: e.target.value })}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              placeholder="Button Label (EN)"
              value={active.ctaLabelEn}
              onChange={(e) => updateActive({ ctaLabelEn: e.target.value })}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              placeholder="/contact"
              value={active.ctaHref}
              onChange={(e) => updateActive({ ctaHref: e.target.value })}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--text-primary)]">
                العناصر / البطاقات / صور المعرض
              </span>
              <button
                type="button"
                onClick={() =>
                  updateActive({
                    items: [
                      ...active.items,
                      {
                        title_ar: "",
                        title_en: "",
                        body_ar: "",
                        body_en: "",
                        image_url: "",
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>إضافة عنصر</span>
              </button>
            </div>
            {active.items.map((it, i) => (
              <div
                key={i}
                className="grid gap-2 rounded-xl border border-[var(--border-subtle)] p-3 sm:grid-cols-2"
              >
                <input
                  type="text"
                  placeholder="العنوان (عربي)"
                  value={it.title_ar}
                  onChange={(e) => {
                    const items = active.items.map((row, idx) =>
                      idx === i ? { ...row, title_ar: e.target.value } : row
                    );
                    updateActive({ items });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Title (EN)"
                  value={it.title_en}
                  onChange={(e) => {
                    const items = active.items.map((row, idx) =>
                      idx === i ? { ...row, title_en: e.target.value } : row
                    );
                    updateActive({ items });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  placeholder="الوصف (عربي)"
                  value={it.body_ar}
                  onChange={(e) => {
                    const items = active.items.map((row, idx) =>
                      idx === i ? { ...row, body_ar: e.target.value } : row
                    );
                    updateActive({ items });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Body (EN)"
                  value={it.body_en}
                  onChange={(e) => {
                    const items = active.items.map((row, idx) =>
                      idx === i ? { ...row, body_en: e.target.value } : row
                    );
                    updateActive({ items });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                />
                <input
                  type="text"
                  dir="ltr"
                  placeholder="Image URL (optional)"
                  value={it.image_url}
                  onChange={(e) => {
                    const items = active.items.map((row, idx) =>
                      idx === i ? { ...row, image_url: e.target.value } : row
                    );
                    updateActive({ items });
                  }}
                  className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateActive({
                      items: active.items.filter((_, idx) => idx !== i),
                    })
                  }
                  className="inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs text-red-600 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            ))}
          </div>
        </form>
      )}
    </div>
  );
}

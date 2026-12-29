"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  deleteKidsResourceAction,
  restoreKidsResourceAction,
  upsertKidsResourceAction,
} from "@/features/extensions/extensions-actions";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminKidsResourceRow {
  id: string;
  title_ar: string;
  category: "stories" | "alphabet" | "recitation" | "games" | "videos";
  age_group: string;
  description_ar: string | null;
  external_url: string;
  provider: string | null;
  source_note: string;
  status: "draft" | "published" | "archived";
  deleted_at: string | null;
}

const CAT_LABELS: Record<AdminKidsResourceRow["category"], string> = {
  stories: "قصص",
  alphabet: "حروف",
  recitation: "تلاوة",
  games: "أنشطة",
  videos: "مرئيات",
};

export function KidsTab({
  items,
  onFeedback,
}: {
  items: AdminKidsResourceRow[];
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");
  const [showDeleted, setShowDeleted] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleAr, setTitleAr] = useState("");
  const [category, setCategory] =
    useState<AdminKidsResourceRow["category"]>("stories");
  const [ageGroup, setAgeGroup] = useState("4-10");
  const [externalUrl, setExternalUrl] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [sourceNote, setSourceNote] = useState("");
  const [status, setStatus] = useState<AdminKidsResourceRow["status"]>("draft");

  const resetForm = () => {
    setEditingId(null);
    setTitleAr("");
    setCategory("stories");
    setAgeGroup("4-10");
    setExternalUrl("");
    setDescriptionAr("");
    setSourceNote("");
    setStatus("draft");
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((k) => {
      const isDel = Boolean(k.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (catFilter !== "all" && k.category !== catFilter) return false;
      if (!q) return true;
      return (
        k.title_ar.toLowerCase().includes(q) ||
        k.external_url.toLowerCase().includes(q)
      );
    });
  }, [items, search, catFilter, showDeleted]);

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await upsertKidsResourceAction({
              id: editingId ?? undefined,
              titleAr,
              category,
              ageGroup,
              descriptionAr,
              externalUrl,
              sourceNote,
              status,
            });
            onFeedback({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم.") : res.error,
            });
            if (res.ok) {
              resetForm();
              router.refresh();
            }
          });
        }}
        className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">
            {editingId
              ? "تعديل رابط ركن الأطفال"
              : "إضافة رابط مختار لركن الأطفال (HTTPS خارجي فقط)"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-[var(--accent-gold)] underline"
            >
              إلغاء التعديل
            </button>
          )}
        </div>
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <input
            required
            aria-label="عنوان رابط الأطفال"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
            placeholder="عنوان المحتوى"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <select
            aria-label="تصنيف رابط الأطفال"
            value={category}
            onChange={(e) =>
              setCategory(e.target.value as AdminKidsResourceRow["category"])
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            {Object.entries(CAT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <input
            aria-label="الفئة العمرية"
            value={ageGroup}
            onChange={(e) => setAgeGroup(e.target.value)}
            placeholder="4-10"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <select
            aria-label="حالة رابط الأطفال"
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as AdminKidsResourceRow["status"])
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            <option value="draft">مسودة</option>
            <option value="published">منشور</option>
            <option value="archived">مؤرشف</option>
          </select>
          <input
            required
            dir="ltr"
            aria-label="الرابط الخارجي لركن الأطفال"
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 sm:col-span-2"
          />
          <input
            aria-label="وصف رابط الأطفال"
            value={descriptionAr}
            onChange={(e) => setDescriptionAr(e.target.value)}
            placeholder="وصف مختصر"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            aria-label="ملاحظة المصدر"
            value={sourceNote}
            onChange={(e) => setSourceNote(e.target.value)}
            placeholder="اسم القناة / المصدر"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          {editingId ? "حفظ تعديل الرابط" : "إضافة الرابط"}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في ركن الأطفال..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3"
            />
          </div>
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
          >
            <option value="all">كل التصنيفات</option>
            {Object.entries(CAT_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5"
          >
            {showDeleted ? "عرض النشطة" : "عرض السلة"}
          </button>
        </div>
        <button
          type="button"
          onClick={() => {
            const csv = buildCsvDocument(
              ["العنوان", "التصنيف", "العمر", "الرابط", "المصدر", "الحالة"],
              filtered.map((k) => [
                k.title_ar,
                k.category,
                k.age_group,
                k.external_url,
                k.source_note,
                k.status,
              ])
            );
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "kids-resources.csv";
            a.click();
            URL.revokeObjectURL(url);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>تصدير CSV</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
          لا توجد روابط أطفال مطابقة حالياً.
        </div>
      ) : (
        <div className="grid gap-3 text-xs">
          {filtered.map((k) => (
            <div
              key={k.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-bold text-[var(--text-primary)]">
                  {k.title_ar}
                </p>
                <p className="text-[var(--text-muted)]">
                  {CAT_LABELS[k.category]} · العمر: {k.age_group} · {k.status}
                </p>
                <a
                  href={k.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block truncate text-[var(--accent-gold)] underline"
                >
                  {k.external_url}
                </a>
              </div>
              <div className="flex gap-2">
                {!k.deleted_at ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(k.id);
                        setTitleAr(k.title_ar);
                        setCategory(k.category);
                        setAgeGroup(k.age_group);
                        setExternalUrl(k.external_url);
                        setDescriptionAr(k.description_ar ?? "");
                        setSourceNote(k.source_note);
                        setStatus(k.status);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await deleteKidsResourceAction(k.id);
                          onFeedback({
                            ok: res.ok,
                            text: res.ok ? (res.message ?? "تم.") : res.error,
                          });
                          if (res.ok) router.refresh();
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await restoreKidsResourceAction(k.id);
                        onFeedback({
                          ok: res.ok,
                          text: res.ok ? (res.message ?? "تم.") : res.error,
                        });
                        if (res.ok) router.refresh();
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1.5 text-[var(--accent-gold)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>استعادة</span>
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

"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  deleteEventAction,
  restoreEventAction,
  upsertEventAction,
} from "@/features/extensions/extensions-actions";
import { formatCairoDate } from "@/lib/academy/timezone";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminEventRow {
  id: string;
  slug: string;
  title_ar: string;
  description_ar: string | null;
  starts_at: string;
  ends_at: string | null;
  capacity: number;
  external_url: string | null;
  provider: string | null;
  status: "draft" | "published" | "archived";
  deleted_at: string | null;
  registeredCount: number;
}

function downloadCsv(filename: string, headers: string[], rows: string[][]) {
  const csv = buildCsvDocument(headers, rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function toLocalDateTimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const STATUS_LABELS: Record<AdminEventRow["status"], string> = {
  draft: "مسودة",
  published: "منشورة",
  archived: "مؤرشفة",
};

export function EventsTab({
  items,
  onFeedback,
}: {
  items: AdminEventRow[];
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showDeleted, setShowDeleted] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [startsAt, setStartsAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 86400000).toISOString())
  );
  const [endsAt, setEndsAt] = useState("");
  const [capacity, setCapacity] = useState("100");
  const [externalUrl, setExternalUrl] = useState("");
  const [status, setStatus] = useState<AdminEventRow["status"]>("draft");

  const resetForm = () => {
    setEditingId(null);
    setSlug("");
    setTitleAr("");
    setDescriptionAr("");
    setStartsAt(
      toLocalDateTimeInput(new Date(Date.now() + 86400000).toISOString())
    );
    setEndsAt("");
    setCapacity("100");
    setExternalUrl("");
    setStatus("draft");
  };

  const loadForEdit = (ev: AdminEventRow) => {
    setEditingId(ev.id);
    setSlug(ev.slug);
    setTitleAr(ev.title_ar);
    setDescriptionAr(ev.description_ar ?? "");
    setStartsAt(toLocalDateTimeInput(ev.starts_at));
    setEndsAt(toLocalDateTimeInput(ev.ends_at));
    setCapacity(String(ev.capacity));
    setExternalUrl(ev.external_url ?? "");
    setStatus(ev.status);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((ev) => {
      const isDel = Boolean(ev.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (statusFilter !== "all" && ev.status !== statusFilter) return false;
      if (!q) return true;
      return (
        ev.title_ar.toLowerCase().includes(q) ||
        ev.slug.toLowerCase().includes(q)
      );
    });
  }, [items, search, showDeleted, statusFilter]);

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await upsertEventAction({
              id: editingId ?? undefined,
              slug,
              titleAr,
              descriptionAr,
              startsAt,
              endsAt,
              capacity: Number(capacity),
              externalUrl,
              status,
            });
            onFeedback({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم الحفظ.") : res.error,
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
            {editingId ? "تعديل فعالية" : "إضافة فعالية جديدة"}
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
            aria-label="عنوان الفعالية"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
            placeholder="عنوان الفعالية"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            required
            dir="ltr"
            aria-label="المعرّف البرمجي للفعالية"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="slug-example"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono"
          />
          <input
            required
            type="datetime-local"
            aria-label="تاريخ بدء الفعالية"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            type="datetime-local"
            aria-label="تاريخ نهاية الفعالية"
            value={endsAt}
            onChange={(e) => setEndsAt(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            type="number"
            min={1}
            max={5000}
            aria-label="سعة الفعالية"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="السعة"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            dir="ltr"
            aria-label="الرابط الخارجي للفعالية"
            value={externalUrl}
            onChange={(e) => setExternalUrl(e.target.value)}
            placeholder="https://zoom.us/..."
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <select
            aria-label="حالة الفعالية"
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as AdminEventRow["status"])
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            <option value="draft">مسودة</option>
            <option value="published">منشورة</option>
            <option value="archived">مؤرشفة</option>
          </select>
          <input
            aria-label="وصف الفعالية"
            value={descriptionAr}
            onChange={(e) => setDescriptionAr(e.target.value)}
            placeholder="وصف مختصر (اختياري)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          {editingId ? "حفظ تعديل الفعالية" : "إنشاء الفعالية"}
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في الفعاليات..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
          >
            <option value="all">كل الحالات</option>
            <option value="draft">مسودة</option>
            <option value="published">منشورة</option>
            <option value="archived">مؤرشفة</option>
          </select>
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className={`rounded-xl border px-3 py-1.5 font-medium ${
              showDeleted
                ? "border-[var(--accent-gold)] bg-[var(--bg-muted)]"
                : "border-[var(--border-subtle)]"
            }`}
          >
            {showDeleted ? "عرض النشطة" : "عرض السلة"}
          </button>
        </div>
        <button
          type="button"
          onClick={() =>
            downloadCsv(
              "academy-events.csv",
              [
                "المعرّف",
                "العنوان",
                "البدء",
                "المسجلون",
                "السعة",
                "الحالة",
                "الرابط",
              ],
              filtered.map((ev) => [
                ev.slug,
                ev.title_ar,
                ev.starts_at,
                String(ev.registeredCount),
                String(ev.capacity),
                ev.status,
                ev.external_url ?? "",
              ])
            )
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>تصدير CSV</span>
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
          لا توجد فعاليات مطابقة للعرض حالياً.
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((ev) => (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-xs"
            >
              <div className="min-w-0 space-y-1">
                <p className="font-bold text-[var(--text-primary)]">
                  {ev.title_ar}{" "}
                  <span className="font-mono text-[11px] font-normal text-[var(--text-muted)]">
                    ({ev.slug})
                  </span>
                </p>
                <p className="text-[var(--text-muted)]">
                  {formatCairoDate(ev.starts_at)} · المسجلون:{" "}
                  {ev.registeredCount} / {ev.capacity} ·{" "}
                  {STATUS_LABELS[ev.status]}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {!ev.deleted_at ? (
                  <>
                    <button
                      type="button"
                      onClick={() => loadForEdit(ev)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 hover:border-[var(--border-gold)]"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await deleteEventAction(ev.id);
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
                        const res = await restoreEventAction(ev.id);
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

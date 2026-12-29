"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  deleteCompetitionAction,
  deleteCompetitionResultAction,
  recordCompetitionResultAction,
  restoreCompetitionAction,
  restoreCompetitionResultAction,
  upsertCompetitionAction,
} from "@/features/extensions/extensions-actions";
import { formatCairoDate } from "@/lib/academy/timezone";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminCompetitionRow {
  id: string;
  slug: string;
  title_ar: string;
  description_ar: string | null;
  rules_ar: string | null;
  starts_at: string;
  ends_at: string | null;
  external_url: string | null;
  status: "draft" | "published" | "archived";
  deleted_at: string | null;
}

export interface AdminCompetitionResultRow {
  id: string;
  competition_id: string;
  user_id: string;
  result_label_ar: string;
  score: number | null;
  notes_ar: string | null;
  published_at: string | null;
  deleted_at: string | null;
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

export function CompetitionsTab({
  competitions,
  results,
  users,
  onFeedback,
}: {
  competitions: AdminCompetitionRow[];
  results: AdminCompetitionResultRow[];
  users: Array<{ id: string; label: string }>;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [slug, setSlug] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [descriptionAr, setDescriptionAr] = useState("");
  const [rulesAr, setRulesAr] = useState("");
  const [startsAt, setStartsAt] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 86400000).toISOString())
  );
  const [endsAt, setEndsAt] = useState("");
  const [externalUrl, setExternalUrl] = useState("");
  const [status, setStatus] = useState<AdminCompetitionRow["status"]>("draft");

  const activeComps = competitions.filter((c) => !c.deleted_at);
  const [resCompId, setResCompId] = useState(activeComps[0]?.id ?? "");
  const [resUserId, setResUserId] = useState(users[0]?.id ?? "");
  const [resLabel, setResLabel] = useState("");
  const [resScore, setResScore] = useState("");
  const [resNotes, setResNotes] = useState("");

  const userName = (id: string) =>
    users.find((u) => u.id === id)?.label ?? id.slice(0, 8);
  const compName = (id: string) =>
    competitions.find((c) => c.id === id)?.title_ar ?? id.slice(0, 8);

  const resetForm = () => {
    setEditingId(null);
    setSlug("");
    setTitleAr("");
    setDescriptionAr("");
    setRulesAr("");
    setStartsAt(
      toLocalDateTimeInput(new Date(Date.now() + 86400000).toISOString())
    );
    setEndsAt("");
    setExternalUrl("");
    setStatus("draft");
  };

  const filteredComps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return competitions.filter((c) => {
      const isDel = Boolean(c.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (!q) return true;
      return (
        c.title_ar.toLowerCase().includes(q) || c.slug.toLowerCase().includes(q)
      );
    });
  }, [competitions, search, showDeleted]);

  const filteredResults = useMemo(() => {
    const q = search.trim().toLowerCase();
    return results.filter((r) => {
      const isDel = Boolean(r.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (!q) return true;
      return (
        userName(r.user_id).toLowerCase().includes(q) ||
        compName(r.competition_id).toLowerCase().includes(q) ||
        r.result_label_ar.toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results, search, showDeleted, users, competitions]);

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await upsertCompetitionAction({
              id: editingId ?? undefined,
              slug,
              titleAr,
              descriptionAr,
              rulesAr,
              startsAt,
              endsAt,
              externalUrl,
              status,
            });
            onFeedback({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم.") : res.error,
            });
            if (res.ok) {
              if (!resCompId) setResCompId(res.data.id);
              resetForm();
              router.refresh();
            }
          });
        }}
        className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-bold">
            {editingId ? "تعديل مسابقة" : "إنشاء مسابقة جديدة"}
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
            aria-label="عنوان المسابقة"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
            placeholder="عنوان المسابقة"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            required
            dir="ltr"
            aria-label="المعرّف البرمجي للمسابقة"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="comp-slug"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono"
          />
          <input
            required
            type="datetime-local"
            aria-label="بداية المسابقة"
            value={startsAt}
            onChange={(e) => setStartsAt(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <select
            aria-label="حالة المسابقة"
            value={status}
            onChange={(e) =>
              setStatus(e.target.value as AdminCompetitionRow["status"])
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            <option value="draft">مسودة</option>
            <option value="published">منشورة</option>
            <option value="archived">مؤرشفة</option>
          </select>
          <input
            aria-label="وصف المسابقة"
            value={descriptionAr}
            onChange={(e) => setDescriptionAr(e.target.value)}
            placeholder="وصف المسابقة (اختياري)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 sm:col-span-2"
          />
          <input
            aria-label="شروط المسابقة"
            value={rulesAr}
            onChange={(e) => setRulesAr(e.target.value)}
            placeholder="شروط المسابقة (اختياري)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 sm:col-span-2"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          {editingId ? "حفظ تعديل المسابقة" : "إضافة المسابقة"}
        </button>
      </form>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await recordCompetitionResultAction({
              competitionId: resCompId,
              userId: resUserId,
              resultLabelAr: resLabel,
              score: resScore ? Number(resScore) : null,
              notesAr: resNotes,
            });
            onFeedback({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم.") : res.error,
            });
            if (res.ok) {
              setResLabel("");
              setResScore("");
              setResNotes("");
              router.refresh();
            }
          });
        }}
        className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:p-5"
      >
        <h2 className="font-display text-base font-bold">
          تسجيل نتيجة متسابق (خاصة — لا يوجد ترتيب تنافسي عام)
        </h2>
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-5">
          <select
            required
            aria-label="اختيار المسابقة للنتيجة"
            value={resCompId}
            onChange={(e) => setResCompId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            {activeComps.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title_ar}
              </option>
            ))}
          </select>
          <select
            required
            aria-label="اختيار المتسابق"
            value={resUserId}
            onChange={(e) => setResUserId(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label}
              </option>
            ))}
          </select>
          <input
            required
            aria-label="تقييم النتيجة"
            value={resLabel}
            onChange={(e) => setResLabel(e.target.value)}
            placeholder="مثال: ممتاز / متأهل"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            type="number"
            min={0}
            max={1000}
            aria-label="الدرجة"
            value={resScore}
            onChange={(e) => setResScore(e.target.value)}
            placeholder="الدرجة (اختياري)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            aria-label="ملاحظات النتيجة"
            value={resNotes}
            onChange={(e) => setResNotes(e.target.value)}
            placeholder="ملاحظة خاصة"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={isPending || activeComps.length === 0 || users.length === 0}
          className="rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)] disabled:opacity-50"
        >
          حفظ النتيجة الخاصة
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث في المسابقات والنتائج..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3"
            />
          </div>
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
          onClick={() =>
            downloadCsv(
              "academy-competitions-results.csv",
              ["المسابقة", "المتسابق", "التقييم", "الدرجة", "ملاحظات"],
              filteredResults.map((r) => [
                compName(r.competition_id),
                userName(r.user_id),
                r.result_label_ar,
                r.score === null ? "" : String(r.score),
                r.notes_ar ?? "",
              ])
            )
          }
          className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 font-semibold text-[var(--accent-gold)]"
        >
          <Download className="h-3.5 w-3.5" />
          <span>تصدير النتائج CSV</span>
        </button>
      </div>

      <div className="space-y-2 text-xs">
        <h3 className="font-bold">المسابقات ({filteredComps.length})</h3>
        {filteredComps.map((c) => (
          <div
            key={c.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div>
              <p className="font-bold">
                {c.title_ar} <span className="font-mono">({c.slug})</span>
              </p>
              <p className="text-[var(--text-muted)]">
                {formatCairoDate(c.starts_at)} · {c.status}
              </p>
            </div>
            <div className="flex gap-2">
              {!c.deleted_at ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(c.id);
                      setSlug(c.slug);
                      setTitleAr(c.title_ar);
                      setDescriptionAr(c.description_ar ?? "");
                      setRulesAr(c.rules_ar ?? "");
                      setStartsAt(toLocalDateTimeInput(c.starts_at));
                      setEndsAt(toLocalDateTimeInput(c.ends_at));
                      setExternalUrl(c.external_url ?? "");
                      setStatus(c.status);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await deleteCompetitionAction(c.id);
                        onFeedback({
                          ok: res.ok,
                          text: res.ok ? (res.message ?? "تم.") : res.error,
                        });
                        if (res.ok) router.refresh();
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600"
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
                      const res = await restoreCompetitionAction(c.id);
                      onFeedback({
                        ok: res.ok,
                        text: res.ok ? (res.message ?? "تم.") : res.error,
                      });
                      if (res.ok) router.refresh();
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-[var(--accent-gold)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>استعادة</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-2 text-xs">
        <h3 className="font-bold">النتائج الخاصة ({filteredResults.length})</h3>
        {filteredResults.map((r) => (
          <div
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5"
          >
            <div>
              <p className="font-bold">
                {userName(r.user_id)} — {r.result_label_ar}
                {r.score !== null ? ` (${r.score})` : ""}
              </p>
              <p className="text-[var(--text-muted)]">
                {compName(r.competition_id)}
                {r.notes_ar ? ` · ${r.notes_ar}` : ""}
              </p>
            </div>
            {!r.deleted_at ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await deleteCompetitionResultAction(r.id);
                    onFeedback({
                      ok: res.ok,
                      text: res.ok ? (res.message ?? "تم.") : res.error,
                    });
                    if (res.ok) router.refresh();
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-red-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>حذف</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await restoreCompetitionResultAction(r.id);
                    onFeedback({
                      ok: res.ok,
                      text: res.ok ? (res.message ?? "تم.") : res.error,
                    });
                    if (res.ok) router.refresh();
                  })
                }
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-[var(--accent-gold)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>استعادة</span>
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

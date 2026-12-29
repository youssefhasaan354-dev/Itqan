"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  confirmPlacementResultAction,
  deletePlacementResultAction,
  restorePlacementResultAction,
} from "@/features/extensions/extensions-actions";
import { formatCairoDate } from "@/lib/academy/timezone";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminPlacementRow {
  id: string;
  user_id: string;
  score_percentage: number;
  suggested_level: "beginner" | "intermediate" | "advanced";
  confirmed_level: "beginner" | "intermediate" | "advanced" | null;
  confirmed_halaqa_id: string | null;
  status: "suggested" | "confirmed";
  created_at: string;
  deleted_at: string | null;
}

const LEVEL_LABELS = {
  beginner: "مبتدئ",
  intermediate: "متوسط",
  advanced: "متقدم",
};

export function PlacementsTab({
  items,
  users,
  halaqat,
  onFeedback,
}: {
  items: AdminPlacementRow[];
  users: Array<{ id: string; label: string }>;
  halaqat: Array<{ id: string; title_ar: string }>;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showDeleted, setShowDeleted] = useState(false);
  const [levelById, setLevelById] = useState<
    Record<string, "beginner" | "intermediate" | "advanced">
  >({});
  const [halaqaById, setHalaqaById] = useState<Record<string, string>>({});

  const userName = (id: string) =>
    users.find((u) => u.id === id)?.label ?? id.slice(0, 8);
  const halaqaName = (id: string | null) =>
    id ? (halaqat.find((h) => h.id === id)?.title_ar ?? id.slice(0, 8)) : "—";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => {
      const isDel = Boolean(p.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      return userName(p.user_id).toLowerCase().includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, statusFilter, showDeleted, users]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الطالب..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
          >
            <option value="all">كل الحالات</option>
            <option value="suggested">مقترح</option>
            <option value="confirmed">معتمد</option>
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
              [
                "الطالب",
                "الدرجة %",
                "المستوى المقترح",
                "المستوى المعتمد",
                "الحلقة",
                "الحالة",
              ],
              filtered.map((p) => [
                userName(p.user_id),
                String(p.score_percentage),
                p.suggested_level,
                p.confirmed_level ?? "",
                halaqaName(p.confirmed_halaqa_id),
                p.status,
              ])
            );
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "placement-results.csv";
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
          لا توجد نتائج تحديد مستوى مطابقة حالياً.
        </div>
      ) : (
        <div className="grid gap-3 text-xs">
          {filtered.map((p) => {
            const lvl =
              levelById[p.id] ?? p.confirmed_level ?? p.suggested_level;
            const hal = halaqaById[p.id] ?? p.confirmed_halaqa_id ?? "";
            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div>
                  <p className="font-bold text-[var(--text-primary)]">
                    {userName(p.user_id)} — {p.score_percentage}%
                  </p>
                  <p className="text-[var(--text-muted)]">
                    مقترح: {LEVEL_LABELS[p.suggested_level]} · معتمد:{" "}
                    {p.confirmed_level
                      ? LEVEL_LABELS[p.confirmed_level]
                      : "قيد الاعتماد"}{" "}
                    · {formatCairoDate(p.created_at)}
                  </p>
                </div>
                {!p.deleted_at ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`المستوى المعتمد للطالب ${userName(p.user_id)}`}
                      value={lvl}
                      onChange={(e) =>
                        setLevelById((prev) => ({
                          ...prev,
                          [p.id]: e.target.value as
                            "beginner" | "intermediate" | "advanced",
                        }))
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
                    >
                      <option value="beginner">مبتدئ</option>
                      <option value="intermediate">متوسط</option>
                      <option value="advanced">متقدم</option>
                    </select>
                    <select
                      aria-label={`الحلقة للطالب ${userName(p.user_id)}`}
                      value={hal}
                      onChange={(e) =>
                        setHalaqaById((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
                    >
                      <option value="">بدون حلقة</option>
                      {halaqat.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.title_ar}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await confirmPlacementResultAction({
                            id: p.id,
                            confirmedLevel: lvl,
                            confirmedHalaqaId: hal || null,
                          });
                          onFeedback({
                            ok: res.ok,
                            text: res.ok ? (res.message ?? "تم.") : res.error,
                          });
                          if (res.ok) router.refresh();
                        })
                      }
                      className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
                    >
                      اعتماد المستوى
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await deletePlacementResultAction(p.id);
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
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await restorePlacementResultAction(p.id);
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
            );
          })}
        </div>
      )}
    </div>
  );
}

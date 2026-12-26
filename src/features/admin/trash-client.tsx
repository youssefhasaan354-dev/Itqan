"use client";

import { RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { restoreTrashItemAction } from "@/features/admin/trash-actions";
import type {
  TrashEntityType,
  TrashItemRecord,
} from "@/features/admin/trash-meta";

export function AdminTrashClient({
  initialItems,
}: {
  initialItems: TrashItemRecord[];
}) {
  const [items, setItems] = useState(initialItems);
  const [filter, setFilter] = useState<TrashEntityType | "all">("all");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const distinctTypes = [...new Set(items.map((i) => i.entityType))];
  const filtered =
    filter === "all" ? items : items.filter((i) => i.entityType === filter);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
            <Trash2
              className="h-6 w-6 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>سلة المحذوفات الموحَّدة ({items.length})</span>
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            جميع العناصر المحذوفة مؤقتاً قابلة للاستعادة الفورية مع توثيق كامل في
            سجل التدقيق.
          </p>
        </div>

        {distinctTypes.length > 0 && (
          <select
            aria-label="تصفية حسب نوع العنصر"
            value={filter}
            onChange={(e) =>
              setFilter(e.target.value as TrashEntityType | "all")
            }
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
          >
            <option value="all">جميع الأنواع</option>
            {distinctTypes.map((type) => {
              const sample = items.find((i) => i.entityType === type);
              return (
                <option key={type} value={type}>
                  {sample?.entityLabelAr ?? type}
                </option>
              );
            })}
          </select>
        )}
      </header>

      {feedback && (
        <p className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)]">
          {feedback}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="سلة المحذوفات فارغة"
          description="لا توجد أي عناصر محذوفة مؤقتاً في الوقت الحالي."
        />
      ) : (
        <div className="divide-y divide-[var(--border-subtle)] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
          {filtered.map((item) => (
            <div
              key={`${item.entityType}:${item.id}`}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-primary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]">
                    {item.entityLabelAr}
                  </span>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">
                    {item.titleAr}
                  </h2>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  تاريخ الحذف المؤقت:{" "}
                  {new Date(item.deletedAt).toLocaleString("ar-EG")}
                </p>
              </div>

              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const res = await restoreTrashItemAction({
                      entityType: item.entityType,
                      id: item.id,
                    });
                    setFeedback(res.ok ? res.message : res.error);
                    if (res.ok) {
                      setItems((prev) =>
                        prev.filter(
                          (x) =>
                            !(
                              x.entityType === item.entityType &&
                              x.id === item.id
                            )
                        )
                      );
                    }
                  })
                }
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>استعادة</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

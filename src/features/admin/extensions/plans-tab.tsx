"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Pencil, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  deleteMemorisationPlanAction,
  restoreMemorisationPlanAction,
  upsertMemorisationPlanAction,
} from "@/features/extensions/extensions-actions";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminMemorisationPlanRow {
  id: string;
  student_id: string;
  teacher_id: string | null;
  plan_date: string;
  new_hifz_target: string;
  review_target: string;
  daily_wird_target: string;
  new_hifz_done: boolean;
  review_done: boolean;
  daily_wird_done: boolean;
  teacher_note: string | null;
  deleted_at: string | null;
}

export function PlansTab({
  items,
  users,
  onFeedback,
}: {
  items: AdminMemorisationPlanRow[];
  users: Array<{ id: string; label: string }>;
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);

  const [studentId, setStudentId] = useState(users[0]?.id ?? "");
  const [planDate, setPlanDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newHifzTarget, setNewHifzTarget] = useState("");
  const [reviewTarget, setReviewTarget] = useState("");
  const [dailyWirdTarget, setDailyWirdTarget] = useState("");
  const [teacherNote, setTeacherNote] = useState("");

  const userName = (id: string) =>
    users.find((u) => u.id === id)?.label ?? id.slice(0, 8);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((pl) => {
      const isDel = Boolean(pl.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (dateFilter && pl.plan_date !== dateFilter) return false;
      if (!q) return true;
      return (
        userName(pl.student_id).toLowerCase().includes(q) ||
        pl.new_hifz_target.toLowerCase().includes(q) ||
        pl.review_target.toLowerCase().includes(q) ||
        pl.daily_wird_target.toLowerCase().includes(q)
      );
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, search, dateFilter, showDeleted, users]);

  return (
    <div className="space-y-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await upsertMemorisationPlanAction({
              studentId,
              planDate,
              newHifzTarget,
              reviewTarget,
              dailyWirdTarget,
              teacherNote,
            });
            onFeedback({
              ok: res.ok,
              text: res.ok ? (res.message ?? "تم.") : res.error,
            });
            if (res.ok) {
              setNewHifzTarget("");
              setReviewTarget("");
              setDailyWirdTarget("");
              setTeacherNote("");
              router.refresh();
            }
          });
        }}
        className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 sm:p-5"
      >
        <h2 className="font-display text-base font-bold">
          إضافة أو تحديث خطة حفظ يومية لطالب
        </h2>
        <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <select
            required
            aria-label="اختيار الطالب للخطة"
            value={studentId}
            onChange={(e) => setStudentId(e.target.value)}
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
            type="date"
            aria-label="تاريخ خطة الحفظ"
            value={planDate}
            onChange={(e) => setPlanDate(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            aria-label="مقدار الحفظ الجديد"
            value={newHifzTarget}
            onChange={(e) => setNewHifzTarget(e.target.value)}
            placeholder="الحفظ الجديد (مثال: وجه واحد)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            aria-label="مقدار المراجعة"
            value={reviewTarget}
            onChange={(e) => setReviewTarget(e.target.value)}
            placeholder="المراجعة (مثال: ربعان)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            aria-label="الورد اليومي"
            value={dailyWirdTarget}
            onChange={(e) => setDailyWirdTarget(e.target.value)}
            placeholder="الورد اليومي"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
          <input
            aria-label="ملاحظة المعلم"
            value={teacherNote}
            onChange={(e) => setTeacherNote(e.target.value)}
            placeholder="ملاحظة المعلم (اختياري)"
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={isPending || users.length === 0}
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          حفظ خطة الحفظ
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث باسم الطالب أو المقدار..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3"
            />
          </div>
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
          />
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
                "التاريخ",
                "الحفظ الجديد",
                "المراجعة",
                "الورد اليومي",
                "ملاحظة المعلم",
              ],
              filtered.map((pl) => [
                userName(pl.student_id),
                pl.plan_date,
                pl.new_hifz_target,
                pl.review_target,
                pl.daily_wird_target,
                pl.teacher_note ?? "",
              ])
            );
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "memorisation-plans.csv";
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
          لا توجد خطط حفظ مطابقة للعرض حالياً.
        </div>
      ) : (
        <div className="grid gap-3 text-xs">
          {filtered.map((pl) => (
            <div
              key={pl.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="space-y-1">
                <p className="font-bold text-[var(--text-primary)]">
                  {userName(pl.student_id)} — {pl.plan_date}
                </p>
                <p className="text-[var(--text-muted)]">
                  حفظ: {pl.new_hifz_target || "—"} · مراجعة:{" "}
                  {pl.review_target || "—"} · ورد: {pl.daily_wird_target || "—"}
                </p>
                {pl.teacher_note && (
                  <p className="text-[var(--text-secondary)]">
                    ملاحظة: {pl.teacher_note}
                  </p>
                )}
              </div>
              <div className="flex gap-2">
                {!pl.deleted_at ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentId(pl.student_id);
                        setPlanDate(pl.plan_date);
                        setNewHifzTarget(pl.new_hifz_target);
                        setReviewTarget(pl.review_target);
                        setDailyWirdTarget(pl.daily_wird_target);
                        setTeacherNote(pl.teacher_note ?? "");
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
                          const res = await deleteMemorisationPlanAction(pl.id);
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
                        const res = await restoreMemorisationPlanAction(pl.id);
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

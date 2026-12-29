"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, RotateCcw, Search, Trash2 } from "lucide-react";
import {
  deleteTeacherApplicationAction,
  restoreTeacherApplicationAction,
  reviewTeacherApplicationAction,
} from "@/features/extensions/extensions-actions";
import { formatCairoDate } from "@/lib/academy/timezone";
import { buildCsvDocument } from "@/lib/security/csv";

export interface AdminTeacherAppRow {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  specialties_ar: string;
  bio_ar: string;
  sample_url: string | null;
  status: "pending" | "reviewing" | "interview" | "approved" | "rejected";
  review_notes: string | null;
  created_at: string;
  deleted_at: string | null;
}

const APP_STATUS_LABELS: Record<AdminTeacherAppRow["status"], string> = {
  pending: "قيد الانتظار",
  reviewing: "قيد المراجعة",
  interview: "مقابلة",
  approved: "مقبول (بانتظار منح الصلاحية يدوياً)",
  rejected: "مرفوض",
};

export function TeachersTab({
  items,
  onFeedback,
}: {
  items: AdminTeacherAppRow[];
  onFeedback: (msg: { ok: boolean; text: string }) => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [showDeleted, setShowDeleted] = useState(false);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [statusById, setStatusById] = useState<
    Record<string, AdminTeacherAppRow["status"]>
  >({});

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((a) => {
      const isDel = Boolean(a.deleted_at);
      if (showDeleted ? !isDel : isDel) return false;
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (!q) return true;
      return (
        a.full_name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.specialties_ar.toLowerCase().includes(q)
      );
    });
  }, [items, search, showDeleted, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-3.5 text-xs text-[var(--text-secondary)]">
        اعتماد الطلب هنا يوثّق نتيجة المراجعة فقط ولا يمنح أي صلاحيات معلم
        تلقائياً؛ يتم تفعيل دور المعلم يدوياً من قسم المستخدمين والأدوار.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute start-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو البريد أو التخصص..."
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 ps-8 pe-3"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5"
          >
            <option value="all">كل الحالات</option>
            <option value="pending">قيد الانتظار</option>
            <option value="reviewing">قيد المراجعة</option>
            <option value="interview">مقابلة</option>
            <option value="approved">مقبول</option>
            <option value="rejected">مرفوض</option>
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
                "الاسم",
                "البريد",
                "الهاتف",
                "التخصص",
                "الحالة",
                "ملاحظات المراجعة",
              ],
              filtered.map((a) => [
                a.full_name,
                a.email,
                a.phone ?? "",
                a.specialties_ar,
                a.status,
                a.review_notes ?? "",
              ])
            );
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const el = document.createElement("a");
            el.href = url;
            el.download = "teacher-applications.csv";
            el.click();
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
          لا توجد طلبات انضمام معلمين مطابقة حالياً.
        </div>
      ) : (
        <div className="grid gap-3 text-xs">
          {filtered.map((app) => {
            const currentStatus = statusById[app.id] ?? app.status;
            const currentNotes = notesById[app.id] ?? app.review_notes ?? "";
            return (
              <div
                key={app.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="font-bold text-[var(--text-primary)]">
                      {app.full_name}{" "}
                      <span className="font-normal text-[var(--text-muted)]">
                        ({app.email})
                      </span>
                    </p>
                    <p className="text-[var(--text-muted)]">
                      {app.specialties_ar} · {formatCairoDate(app.created_at)} ·{" "}
                      {APP_STATUS_LABELS[app.status]}
                    </p>
                    <p className="text-[var(--text-secondary)]">{app.bio_ar}</p>
                    {app.sample_url && (
                      <a
                        href={app.sample_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[var(--accent-gold)] underline"
                      >
                        فتح عيّنة التلاوة الخارجية
                      </a>
                    )}
                  </div>
                </div>
                {!app.deleted_at ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`حالة طلب ${app.full_name}`}
                      value={currentStatus}
                      onChange={(e) =>
                        setStatusById((prev) => ({
                          ...prev,
                          [app.id]: e.target
                            .value as AdminTeacherAppRow["status"],
                        }))
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
                    >
                      <option value="pending">قيد الانتظار</option>
                      <option value="reviewing">قيد المراجعة</option>
                      <option value="interview">مقابلة</option>
                      <option value="approved">مقبول</option>
                      <option value="rejected">مرفوض</option>
                    </select>
                    <input
                      aria-label={`ملاحظات مراجعة ${app.full_name}`}
                      value={currentNotes}
                      onChange={(e) =>
                        setNotesById((prev) => ({
                          ...prev,
                          [app.id]: e.target.value,
                        }))
                      }
                      placeholder="ملاحظات المراجعة..."
                      className="min-w-44 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
                    />
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await reviewTeacherApplicationAction({
                            id: app.id,
                            status: currentStatus,
                            reviewNotes: currentNotes,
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
                      حفظ المراجعة
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await deleteTeacherApplicationAction(
                            app.id
                          );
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
                        const res = await restoreTeacherApplicationAction(
                          app.id
                        );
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

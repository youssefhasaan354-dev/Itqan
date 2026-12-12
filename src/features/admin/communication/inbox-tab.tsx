"use client";

import { Inbox, RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { CsvExportButton } from "@/components/admin/csv-export-button";
import {
  bulkContactStatusAction,
  restoreContactMessageAction,
  softDeleteContactMessageAction,
  updateContactMessageAction,
} from "@/features/admin/communication-actions";

export interface AdminContactMessageRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  status: "new" | "in_progress" | "resolved" | "archived";
  replyStatus: "pending" | "replied" | "closed";
  assignedTo: string | null;
  adminNotes: string;
  createdAt: string;
  deletedAt: string | null;
}

export interface AssigneeOption {
  id: string;
  label: string;
}

const CONTACT_STATUS_LABELS: Record<AdminContactMessageRow["status"], string> =
  {
    new: "غير مقروء / جديد",
    in_progress: "قيد المتابعة",
    resolved: "مقروء / محلول",
    archived: "مؤرشف",
  };

const REPLY_STATUS_LABELS: Record<
  AdminContactMessageRow["replyStatus"],
  string
> = {
  pending: "بانتظار الرد",
  replied: "تم الرد",
  closed: "مغلق",
};

export function ContactInboxTab({
  initialMessages,
  assignees,
  showDeleted,
  onFeedback,
}: {
  initialMessages: AdminContactMessageRow[];
  assignees: AssigneeOption[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [messages, setMessages] = useState(initialMessages);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [activeMsg, setActiveMsg] = useState<AdminContactMessageRow | null>(
    null
  );
  const [status, setStatus] =
    useState<AdminContactMessageRow["status"]>("in_progress");
  const [replyStatus, setReplyStatus] =
    useState<AdminContactMessageRow["replyStatus"]>("pending");
  const [assignedTo, setAssignedTo] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [isPending, startTransition] = useTransition();

  const visible = messages.filter((m) => {
    const matchesTrash = showDeleted ? Boolean(m.deletedAt) : !m.deletedAt;
    const matchesStatus = statusFilter === "all" || m.status === statusFilter;
    return matchesTrash && matchesStatus;
  });

  function selectMessage(msg: AdminContactMessageRow) {
    setActiveMsg(msg);
    setStatus(msg.status === "new" ? "in_progress" : msg.status);
    setReplyStatus(msg.replyStatus);
    setAssignedTo(msg.assignedTo ?? "");
    setAdminNotes(msg.adminNotes);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!activeMsg) return;
    startTransition(async () => {
      const res = await updateContactMessageAction({
        id: activeMsg.id,
        status,
        replyStatus,
        assignedTo: assignedTo || null,
        adminNotes,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeMsg.id
            ? {
                ...m,
                status,
                replyStatus,
                assignedTo: assignedTo || null,
                adminNotes,
              }
            : m
        )
      );
      onFeedback({ type: "ok", text: res.message });
      setActiveMsg(null);
    });
  }

  function handleBulk(nextStatus: "in_progress" | "resolved" | "archived") {
    if (selectedIds.length === 0) return;
    startTransition(async () => {
      const res = await bulkContactStatusAction({
        ids: selectedIds,
        status: nextStatus,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setMessages((prev) =>
        prev.map((m) =>
          selectedIds.includes(m.id) ? { ...m, status: nextStatus } : m
        )
      );
      setSelectedIds([]);
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
          >
            <option value="all">كل الحالات</option>
            {Object.entries(CONTACT_STATUS_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={selectedIds.length === 0 || isPending}
            onClick={() => handleBulk("resolved")}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs disabled:opacity-50"
          >
            تعليم كمقروء/محلول ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0 || isPending}
            onClick={() => handleBulk("archived")}
            className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs disabled:opacity-50"
          >
            أرشفة المحدد
          </button>
        </div>

        <CsvExportButton
          filename="itqan-contact-inbox"
          headers={[
            "الاسم",
            "البريد",
            "الموضوع",
            "الحالة",
            "حالة الرد",
            "التاريخ",
          ]}
          rows={visible.map((m) => [
            m.name,
            m.email,
            m.subject,
            CONTACT_STATUS_LABELS[m.status],
            REPLY_STATUS_LABELS[m.replyStatus],
            m.createdAt,
          ])}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-lg font-bold">
            صندوق رسائل التواصل ({visible.length})
          </h2>
          {visible.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
              <Inbox className="mb-2 h-6 w-6 opacity-60" aria-hidden="true" />
              <p>لا توجد رسائل تواصل مطابقة للتصفية.</p>
            </div>
          ) : (
            <ul className="space-y-2">
              {visible.map((m) => (
                <li
                  key={m.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    {!m.deletedAt && (
                      <input
                        type="checkbox"
                        aria-label={`تحديد رسالة ${m.subject}`}
                        checked={selectedIds.includes(m.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, m.id]
                              : prev.filter((x) => x !== m.id)
                          )
                        }
                      />
                    )}
                    <div>
                      <p className="font-semibold">
                        {m.subject}{" "}
                        {m.status === "new" && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300">
                            جديد
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 text-[var(--text-muted)]">
                        {m.name} ({m.email}) •{" "}
                        {REPLY_STATUS_LABELS[m.replyStatus]}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {m.deletedAt ? (
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            const res = await restoreContactMessageAction(m.id);
                            if (res.ok) {
                              setMessages((p) =>
                                p.map((x) =>
                                  x.id === m.id ? { ...x, deletedAt: null } : x
                                )
                              );
                            }
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2 py-1"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>استعادة</span>
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => selectMessage(m)}
                          className="rounded-lg border border-[var(--border-subtle)] px-2 py-1"
                        >
                          معالجة
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startTransition(async () => {
                              const res = await softDeleteContactMessageAction(
                                m.id
                              );
                              if (res.ok) {
                                setMessages((p) =>
                                  p.map((x) =>
                                    x.id === m.id
                                      ? {
                                          ...x,
                                          deletedAt: new Date().toISOString(),
                                        }
                                      : x
                                  )
                                );
                              }
                            })
                          }
                          aria-label="حذف"
                          className="rounded-lg border border-red-500/30 p-1 text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display mb-3 text-lg font-bold">
            تفاصيل الرسالة والإسناد
          </h2>
          {!activeMsg ? (
            <p className="text-xs text-[var(--text-muted)]">
              اختر رسالة لعرض محتواها وتعيين المسؤول وحالة الرد.
            </p>
          ) : (
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="rounded-xl bg-[var(--bg-primary)] p-3">
                <p className="font-semibold">{activeMsg.subject}</p>
                <p className="mt-1 text-[var(--text-muted)]">
                  من: {activeMsg.name} ({activeMsg.email})
                </p>
                <p className="mt-2 leading-relaxed whitespace-pre-wrap">
                  {activeMsg.message}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block font-medium">حالة القراءة</label>
                  <select
                    value={status}
                    onChange={(e) =>
                      setStatus(
                        e.target.value as AdminContactMessageRow["status"]
                      )
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                  >
                    {Object.entries(CONTACT_STATUS_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block font-medium">حالة الرد</label>
                  <select
                    value={replyStatus}
                    onChange={(e) =>
                      setReplyStatus(
                        e.target.value as AdminContactMessageRow["replyStatus"]
                      )
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                  >
                    {Object.entries(REPLY_STATUS_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="mb-1 block font-medium">إسناد إلى مشرف</label>
                <select
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  <option value="">غير مسند</option>
                  {assignees.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-medium">
                  ملاحظات الإدارة
                </label>
                <textarea
                  rows={3}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                />
              </div>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
              >
                حفظ التحديث
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

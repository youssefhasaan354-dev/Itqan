"use client";

import { ArrowDown, ArrowUp, RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  reorderFaqsAction,
  reorderTestimonialsAction,
  restoreFaqAction,
  restoreTestimonialAction,
  setTestimonialApprovalAction,
  softDeleteFaqAction,
  softDeleteTestimonialAction,
  upsertFaqAction,
  upsertTestimonialAction,
} from "@/features/admin/cms-actions";

export interface AdminFaqRow {
  id: string;
  questionAr: string;
  answerAr: string;
  category: string;
  sortOrder: number;
  status: "draft" | "published" | "scheduled" | "archived";
  deletedAt: string | null;
}

export interface AdminTestimonialRow {
  id: string;
  authorNameAr: string;
  authorRoleAr: string;
  quoteAr: string;
  rating: number;
  avatarMediaId: string | null;
  courseId: string | null;
  sortOrder: number;
  status: "draft" | "published" | "scheduled" | "archived";
  approvalStatus: "pending" | "approved" | "rejected";
  deletedAt: string | null;
}

export interface SimpleCourseOption {
  id: string;
  titleAr: string;
}

const APPROVAL_LABELS: Record<AdminTestimonialRow["approvalStatus"], string> = {
  pending: "بانتظار الاعتماد",
  approved: "معتمد",
  rejected: "مرفوض",
};

export function FaqTab({
  initialFaqs,
  showDeleted,
  onFeedback,
}: {
  initialFaqs: AdminFaqRow[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [faqs, setFaqs] = useState(initialFaqs);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [questionAr, setQuestionAr] = useState("");
  const [answerAr, setAnswerAr] = useState("");
  const [category, setCategory] = useState("general");
  const [status, setStatus] = useState<AdminFaqRow["status"]>("published");
  const [isPending, startTransition] = useTransition();

  function reset() {
    setEditingId(undefined);
    setQuestionAr("");
    setAnswerAr("");
    setCategory("general");
    setStatus("published");
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const sortOrder = editingId
        ? (faqs.find((f) => f.id === editingId)?.sortOrder ?? 0)
        : faqs.length;
      const res = await upsertFaqAction({
        id: editingId,
        questionAr,
        answerAr,
        category,
        sortOrder,
        status,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const next: AdminFaqRow = {
        id: res.data.id,
        questionAr: questionAr.trim(),
        answerAr: answerAr.trim(),
        category,
        sortOrder,
        status,
        deletedAt: null,
      };
      setFaqs((prev) =>
        editingId
          ? prev.map((f) => (f.id === editingId ? next : f))
          : [...prev, next]
      );
      onFeedback({ type: "ok", text: "تم حفظ السؤال الشائع بنجاح." });
      reset();
    });
  }

  function moveFaq(index: number, delta: -1 | 1) {
    const active = faqs.filter((f) => !f.deletedAt);
    const target = index + delta;
    if (target < 0 || target >= active.length) return;
    const reordered = [...active];
    const [item] = reordered.splice(index, 1);
    if (!item) return;
    reordered.splice(target, 0, item);
    const orderedIds = reordered.map((f) => f.id);
    startTransition(async () => {
      const res = await reorderFaqsAction({ orderedIds });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const deleted = faqs.filter((f) => f.deletedAt);
      setFaqs([
        ...reordered.map((f, i) => ({ ...f, sortOrder: i })),
        ...deleted,
      ]);
    });
  }

  const visible = faqs.filter((f) =>
    showDeleted ? Boolean(f.deletedAt) : !f.deletedAt
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            {editingId ? "تعديل السؤال" : "إضافة سؤال شائع"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={reset}
              className="text-xs text-[var(--text-muted)] underline"
            >
              إلغاء
            </button>
          )}
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">السؤال</label>
          <input
            type="text"
            required
            value={questionAr}
            onChange={(e) => setQuestionAr(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">الإجابة</label>
          <textarea
            rows={4}
            required
            value={answerAr}
            onChange={(e) => setAnswerAr(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">التصنيف</label>
            <input
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">الحالة</label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as AdminFaqRow["status"])
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="published">منشور</option>
              <option value="draft">مسودة</option>
              <option value="archived">مؤرشف</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          حفظ السؤال
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <h2 className="font-display text-lg font-bold">
          قائمة الأسئلة ({visible.length})
        </h2>
        {visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            لا توجد عناصر لعرضها.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {visible.map((faq, idx) => (
              <li
                key={faq.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
              >
                <div>
                  <p className="text-sm font-semibold">{faq.questionAr}</p>
                  <p className="mt-1 line-clamp-2 text-xs text-[var(--text-muted)]">
                    {faq.answerAr}
                  </p>
                  <span className="mt-1 inline-block text-[11px] text-[var(--accent-gold)]">
                    {faq.status === "published" ? "منشور" : "غير منشور"}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {faq.deletedAt ? (
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(async () => {
                          const res = await restoreFaqAction(faq.id);
                          if (res.ok) {
                            setFaqs((p) =>
                              p.map((x) =>
                                x.id === faq.id ? { ...x, deletedAt: null } : x
                              )
                            );
                          }
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2 py-1 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>استعادة</span>
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => moveFaq(idx, -1)}
                        aria-label="نقل لأعلى"
                        className="rounded-lg border border-[var(--border-subtle)] p-1"
                      >
                        <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveFaq(idx, 1)}
                        aria-label="نقل لأسفل"
                        className="rounded-lg border border-[var(--border-subtle)] p-1"
                      >
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(faq.id);
                          setQuestionAr(faq.questionAr);
                          setAnswerAr(faq.answerAr);
                          setCategory(faq.category);
                          setStatus(faq.status);
                        }}
                        className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs"
                      >
                        تعديل
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            const res = await softDeleteFaqAction(faq.id);
                            if (res.ok) {
                              setFaqs((p) =>
                                p.map((x) =>
                                  x.id === faq.id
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
    </div>
  );
}

export function TestimonialsTab({
  initialItems,
  courses,
  showDeleted,
  onFeedback,
}: {
  initialItems: AdminTestimonialRow[];
  courses: SimpleCourseOption[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [items, setItems] = useState(initialItems);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [authorNameAr, setAuthorNameAr] = useState("");
  const [authorRoleAr, setAuthorRoleAr] = useState("");
  const [quoteAr, setQuoteAr] = useState("");
  const [rating, setRating] = useState(5);
  const [courseId, setCourseId] = useState("");
  const [status, setStatus] =
    useState<AdminTestimonialRow["status"]>("published");
  const [approvalStatus, setApprovalStatus] =
    useState<AdminTestimonialRow["approvalStatus"]>("pending");
  const [isPending, startTransition] = useTransition();

  function reset() {
    setEditingId(undefined);
    setAuthorNameAr("");
    setAuthorRoleAr("");
    setQuoteAr("");
    setRating(5);
    setCourseId("");
    setStatus("published");
    setApprovalStatus("pending");
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const sortOrder = editingId
        ? (items.find((i) => i.id === editingId)?.sortOrder ?? 0)
        : items.length;
      const res = await upsertTestimonialAction({
        id: editingId,
        authorNameAr,
        authorRoleAr,
        quoteAr,
        rating,
        avatarMediaId: null,
        courseId: courseId || null,
        sortOrder,
        status,
        approvalStatus,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const next: AdminTestimonialRow = {
        id: res.data.id,
        authorNameAr: authorNameAr.trim(),
        authorRoleAr: authorRoleAr.trim(),
        quoteAr: quoteAr.trim(),
        rating,
        avatarMediaId: null,
        courseId: courseId || null,
        sortOrder,
        status,
        approvalStatus,
        deletedAt: null,
      };
      setItems((prev) =>
        editingId
          ? prev.map((x) => (x.id === editingId ? next : x))
          : [...prev, next]
      );
      onFeedback({ type: "ok", text: "تم حفظ الرأي بنجاح." });
      reset();
    });
  }

  function moveItem(index: number, delta: -1 | 1) {
    const active = items.filter((f) => !f.deletedAt);
    const target = index + delta;
    if (target < 0 || target >= active.length) return;
    const reordered = [...active];
    const [row] = reordered.splice(index, 1);
    if (!row) return;
    reordered.splice(target, 0, row);
    startTransition(async () => {
      const res = await reorderTestimonialsAction({
        orderedIds: reordered.map((r) => r.id),
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      const deleted = items.filter((f) => f.deletedAt);
      setItems([
        ...reordered.map((f, i) => ({ ...f, sortOrder: i })),
        ...deleted,
      ]);
    });
  }

  const visible = items.filter((x) =>
    showDeleted ? Boolean(x.deletedAt) : !x.deletedAt
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            {editingId ? "تعديل الرأي" : "إضافة رأي / شهادة طالب"}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={reset}
              className="text-xs text-[var(--text-muted)] underline"
            >
              إلغاء
            </button>
          )}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">الاسم</label>
            <input
              type="text"
              required
              value={authorNameAr}
              onChange={(e) => setAuthorNameAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">الصفة</label>
            <input
              type="text"
              value={authorRoleAr}
              onChange={(e) => setAuthorRoleAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              placeholder="طالب مسار التجويد"
            />
          </div>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">نص الشهادة</label>
          <textarea
            rows={3}
            required
            value={quoteAr}
            onChange={(e) => setQuoteAr(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-medium">التقييم</label>
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">الدورة</label>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="">عام</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.titleAr}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">النشر</label>
            <select
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as AdminTestimonialRow["status"])
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="published">منشور</option>
              <option value="draft">مسودة</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">الاعتماد</label>
            <select
              value={approvalStatus}
              onChange={(e) =>
                setApprovalStatus(
                  e.target.value as AdminTestimonialRow["approvalStatus"]
                )
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
            >
              <option value="pending">بانتظار الاعتماد</option>
              <option value="approved">معتمد</option>
              <option value="rejected">مرفوض</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          حفظ الرأي
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <h2 className="font-display text-lg font-bold">
          الآراء والشهادات ({visible.length})
        </h2>
        <p className="text-[11px] text-[var(--text-muted)]">
          تظهر في الموقع العام فقط الشهادات بحالة &quot;منشور&quot;
          و&quot;معتمد&quot; معاً.
        </p>
        {visible.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
            لا توجد شهادات لعرضها.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {visible.map((item, idx) => (
              <li
                key={item.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">
                      {item.authorNameAr}{" "}
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        ({item.rating}/5)
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-[var(--text-muted)]">
                      {item.quoteAr}
                    </p>
                    <p className="mt-1.5 text-[11px] text-[var(--accent-gold)]">
                      {item.status === "published" ? "منشور" : "مسودة"} •{" "}
                      {APPROVAL_LABELS[item.approvalStatus]}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-1">
                    {item.deletedAt ? (
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            const res = await restoreTestimonialAction(item.id);
                            if (res.ok) {
                              setItems((p) =>
                                p.map((x) =>
                                  x.id === item.id
                                    ? { ...x, deletedAt: null }
                                    : x
                                )
                              );
                            }
                          })
                        }
                        className="rounded-lg border border-[var(--border-gold)] px-2 py-1 text-xs"
                      >
                        استعادة
                      </button>
                    ) : (
                      <>
                        {item.approvalStatus !== "approved" && (
                          <button
                            type="button"
                            onClick={() =>
                              startTransition(async () => {
                                const res = await setTestimonialApprovalAction({
                                  id: item.id,
                                  approvalStatus: "approved",
                                });
                                if (res.ok) {
                                  setItems((p) =>
                                    p.map((x) =>
                                      x.id === item.id
                                        ? { ...x, approvalStatus: "approved" }
                                        : x
                                    )
                                  );
                                }
                              })
                            }
                            className="rounded-lg border border-[var(--status-success-border)] px-2 py-1 text-xs text-[var(--status-success-text)]"
                          >
                            اعتماد
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => moveItem(idx, -1)}
                          aria-label="لأعلى"
                          className="rounded-lg border border-[var(--border-subtle)] p-1"
                        >
                          <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, 1)}
                          aria-label="لأسفل"
                          className="rounded-lg border border-[var(--border-subtle)] p-1"
                        >
                          <ArrowDown
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setAuthorNameAr(item.authorNameAr);
                            setAuthorRoleAr(item.authorRoleAr);
                            setQuoteAr(item.quoteAr);
                            setRating(item.rating);
                            setCourseId(item.courseId ?? "");
                            setStatus(item.status);
                            setApprovalStatus(item.approvalStatus);
                          }}
                          className="rounded-lg border border-[var(--border-subtle)] px-2 py-1 text-xs"
                        >
                          تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            startTransition(async () => {
                              const res = await softDeleteTestimonialAction(
                                item.id
                              );
                              if (res.ok) {
                                setItems((p) =>
                                  p.map((x) =>
                                    x.id === item.id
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
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

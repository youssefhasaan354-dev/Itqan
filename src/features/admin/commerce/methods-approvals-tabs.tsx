"use client";

import { Eye, FileCheck2, RotateCcw, Trash2, Wallet } from "lucide-react";
import { useState, useTransition } from "react";
import {
  getReceiptPreviewUrlAction,
  restorePaymentMethodAction,
  reviewManualReceiptAction,
  softDeletePaymentMethodAction,
  upsertPaymentMethodAction,
} from "@/features/admin/commerce-actions";

export interface AdminManualReceiptRow {
  id: string;
  orderId: string;
  orderNumber: string;
  studentName: string;
  courseTitle: string;
  amountCents: number;
  currency: string;
  methodNameAr: string;
  fileName: string;
  senderReference: string;
  uploadStatus: "pending" | "ready" | "failed";
  reviewStatus: "pending_review" | "approved" | "rejected";
  reviewReason: string;
  createdAt: string;
}

export interface AdminPaymentMethodRow {
  id: string;
  code: string;
  provider: "manual" | "mock" | "paymob" | "stripe" | "free";
  nameAr: string;
  nameEn: string;
  instructionsAr: string;
  accountIdentifier: string;
  currency: string;
  requiresReceipt: boolean;
  isEnabled: boolean;
  sortOrder: number;
  deletedAt: string | null;
}

export function PendingReceiptsTab({
  initialReceipts,
  canWriteCommerce,
  onFeedback,
}: {
  initialReceipts: AdminManualReceiptRow[];
  canWriteCommerce: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [receipts, setReceipts] = useState(initialReceipts);
  const [filter, setFilter] = useState<
    "all" | "pending_review" | "approved" | "rejected"
  >("pending_review");
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({});
  const [previewUrls, setPreviewUrls] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();

  const visible = receipts.filter(
    (r) =>
      r.uploadStatus === "ready" &&
      (filter === "all" || r.reviewStatus === filter)
  );

  function handlePreview(receiptId: string) {
    startTransition(async () => {
      const res = await getReceiptPreviewUrlAction(receiptId);
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setPreviewUrls((prev) => ({ ...prev, [receiptId]: res.data.signedUrl }));
    });
  }

  function handleDecision(
    receiptId: string,
    decision: "approved" | "rejected"
  ) {
    const reason = rejectReason[receiptId] ?? "";
    startTransition(async () => {
      const res = await reviewManualReceiptAction({
        receiptId,
        decision,
        reason,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setReceipts((prev) =>
        prev.map((r) =>
          r.id === receiptId
            ? { ...r, reviewStatus: decision, reviewReason: reason }
            : r
        )
      );
      onFeedback({ type: "ok", text: res.message });
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={filter}
          onChange={(e) =>
            setFilter(
              e.target.value as
                "all" | "pending_review" | "approved" | "rejected"
            )
          }
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
        >
          <option value="pending_review">بانتظار المراجعة</option>
          <option value="approved">معتمدة</option>
          <option value="rejected">مرفوضة</option>
          <option value="all">جميع الإيصالات الجاهزة</option>
        </select>
      </div>

      {visible.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-sm text-[var(--text-muted)]">
          <FileCheck2 className="mb-2 h-6 w-6 opacity-60" aria-hidden="true" />
          <p>لا توجد إيصالات دفع يدوية في هذه القائمة حالياً.</p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {visible.map((r) => (
            <div
              key={r.id}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-sm font-bold text-[var(--text-primary)]">
                    {r.orderNumber}
                  </p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    {r.studentName} • {r.courseTitle}
                  </p>
                  <p className="mt-1 font-semibold text-[var(--accent-gold)]">
                    {(r.amountCents / 100).toFixed(2)} {r.currency} —{" "}
                    {r.methodNameAr}
                  </p>
                  {r.senderReference && (
                    <p className="mt-0.5 text-[var(--text-secondary)]">
                      مرجع التحويل: {r.senderReference}
                    </p>
                  )}
                </div>

                <span className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 text-[11px]">
                  {r.reviewStatus === "pending_review"
                    ? "قيد المراجعة"
                    : r.reviewStatus === "approved"
                      ? "معتمد"
                      : "مرفوض"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handlePreview(r.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-[var(--accent-gold)]"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>عرض الإيصال الخاص ({r.fileName})</span>
                </button>
                {previewUrls[r.id] && (
                  <a
                    href={previewUrls[r.id]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--accent-primary)] underline"
                  >
                    فتح الرابط المؤقت (٥ دقائق) ↗
                  </a>
                )}
              </div>

              {canWriteCommerce && r.reviewStatus === "pending_review" && (
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <input
                    type="text"
                    placeholder="سبب الرفض أو ملاحظة المراجعة (مطلوب عند الرفض)"
                    value={rejectReason[r.id] ?? ""}
                    onChange={(e) =>
                      setRejectReason((prev) => ({
                        ...prev,
                        [r.id]: e.target.value,
                      }))
                    }
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision(r.id, "approved")}
                      className="rounded-xl bg-[var(--accent-primary)] px-4 py-1.5 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
                    >
                      اعتماد وتفعيل الاشتراك تلقائياً
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleDecision(r.id, "rejected")}
                      className="rounded-xl border border-red-500/40 px-4 py-1.5 font-semibold text-red-600 disabled:opacity-60"
                    >
                      رفض الإيصال
                    </button>
                  </div>
                </div>
              )}

              {r.reviewReason && r.reviewStatus !== "pending_review" && (
                <p className="text-[var(--text-muted)]">
                  ملاحظة المراجعة: {r.reviewReason}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function PaymentMethodsTab({
  initialMethods,
  showDeleted,
  onFeedback,
}: {
  initialMethods: AdminPaymentMethodRow[];
  showDeleted: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [methods, setMethods] = useState(initialMethods);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [code, setCode] = useState("");
  const [provider, setProvider] =
    useState<AdminPaymentMethodRow["provider"]>("manual");
  const [nameAr, setNameAr] = useState("");
  const [nameEn, setNameEn] = useState("");
  const [instructionsAr, setInstructionsAr] = useState("");
  const [accountIdentifier, setAccountIdentifier] = useState("");
  const [currency, setCurrency] = useState("EGP");
  const [requiresReceipt, setRequiresReceipt] = useState(true);
  const [isEnabled, setIsEnabled] = useState(true);
  const [sortOrder, setSortOrder] = useState(0);
  const [isPending, startTransition] = useTransition();

  function reset() {
    setEditingId(undefined);
    setCode("");
    setProvider("manual");
    setNameAr("");
    setNameEn("");
    setInstructionsAr("");
    setAccountIdentifier("");
    setCurrency("EGP");
    setRequiresReceipt(true);
    setIsEnabled(true);
    setSortOrder(methods.length + 1);
  }

  function loadMethod(m: AdminPaymentMethodRow) {
    setEditingId(m.id);
    setCode(m.code);
    setProvider(m.provider);
    setNameAr(m.nameAr);
    setNameEn(m.nameEn);
    setInstructionsAr(m.instructionsAr);
    setAccountIdentifier(m.accountIdentifier);
    setCurrency(m.currency);
    setRequiresReceipt(m.requiresReceipt);
    setIsEnabled(m.isEnabled);
    setSortOrder(m.sortOrder);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertPaymentMethodAction({
        id: editingId,
        code,
        provider,
        nameAr,
        nameEn,
        instructionsAr,
        accountIdentifier,
        currency,
        requiresReceipt,
        isEnabled,
        sortOrder,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }

      const next: AdminPaymentMethodRow = {
        id: res.data.id,
        code: code.trim().toLowerCase(),
        provider,
        nameAr: nameAr.trim(),
        nameEn: nameEn.trim(),
        instructionsAr: instructionsAr.trim(),
        accountIdentifier: accountIdentifier.trim(),
        currency: currency.trim().toUpperCase(),
        requiresReceipt,
        isEnabled,
        sortOrder,
        deletedAt: null,
      };
      setMethods((prev) =>
        editingId
          ? prev.map((x) => (x.id === editingId ? next : x))
          : [...prev, next]
      );
      onFeedback({ type: "ok", text: res.message });
      reset();
    });
  }

  const visible = methods
    .filter((m) => (showDeleted ? Boolean(m.deletedAt) : !m.deletedAt))
    .sort((a, b) => a.sortOrder - b.sortOrder);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-bold">
            {editingId ? "تعديل وسيلة الدفع" : "إضافة وسيلة دفع جديدة"}
          </h2>
          {editingId && (
            <button type="button" onClick={reset} className="underline">
              إلغاء
            </button>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium">
              الرمز البرمجي (code)
            </label>
            <input
              type="text"
              required
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="vodafone_cash"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">المزوّد (Provider)</label>
            <select
              value={provider}
              onChange={(e) =>
                setProvider(e.target.value as AdminPaymentMethodRow["provider"])
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            >
              <option value="manual">يدوي بالإيصال (manual)</option>
              <option value="mock">محاكاة تجريبية (mock)</option>
              <option value="paymob">Paymob (معطّل بدون مفاتيح)</option>
              <option value="stripe">Stripe (معطّل بدون مفاتيح)</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium">الاسم بالعربية</label>
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">الاسم بالإنجليزية</label>
            <input
              type="text"
              required
              dir="ltr"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className="mb-1 block font-medium">
              بيانات الحساب / المحفظة
            </label>
            <input
              type="text"
              dir="ltr"
              value={accountIdentifier}
              onChange={(e) => setAccountIdentifier(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">العملة</label>
            <input
              type="text"
              dir="ltr"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium">الترتيب</label>
            <input
              type="number"
              min={0}
              value={sortOrder}
              onChange={(e) => setSortOrder(Number(e.target.value))}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block font-medium">
            تعليمات التحويل للطالب
          </label>
          <textarea
            rows={3}
            value={instructionsAr}
            onChange={(e) => setInstructionsAr(e.target.value)}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
          />
        </div>

        <div className="flex flex-wrap gap-4">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={isEnabled}
              onChange={(e) => setIsEnabled(e.target.checked)}
            />
            <span>مفعّلة للطلاب</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={requiresReceipt}
              onChange={(e) => setRequiresReceipt(e.target.checked)}
            />
            <span>تتطلب رفع إيصال</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          حفظ وسيلة الدفع
        </button>
      </form>

      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <div className="flex items-center gap-2">
          <Wallet
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h2 className="font-display text-lg font-bold">
            طرق الدفع المتاحة ({visible.length})
          </h2>
        </div>

        <ul className="space-y-2.5">
          {visible.map((m) => (
            <li
              key={m.id}
              className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-xs"
            >
              <div>
                <p className="font-semibold">
                  {m.nameAr}{" "}
                  <span className="font-mono text-[11px] text-[var(--text-muted)]">
                    ({m.code})
                  </span>
                </p>
                <p className="mt-0.5 text-[var(--text-muted)]">
                  المزوّد: {m.provider} • {m.currency} •{" "}
                  {m.isEnabled ? "مفعّلة" : "معطّلة"} • ترتيب: {m.sortOrder}
                </p>
                {m.accountIdentifier && (
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--accent-gold)]">
                    {m.accountIdentifier}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                {m.deletedAt ? (
                  <button
                    type="button"
                    onClick={() =>
                      startTransition(async () => {
                        const res = await restorePaymentMethodAction(m.id);
                        if (res.ok) {
                          setMethods((p) =>
                            p.map((x) =>
                              x.id === m.id ? { ...x, deletedAt: null } : x
                            )
                          );
                        }
                      })
                    }
                    className="rounded-lg border border-[var(--border-gold)] px-2 py-1"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => loadMethod(m)}
                      className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1"
                    >
                      تعديل
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        startTransition(async () => {
                          const res = await softDeletePaymentMethodAction(m.id);
                          if (res.ok) {
                            setMethods((p) =>
                              p.map((x) =>
                                x.id === m.id
                                  ? {
                                      ...x,
                                      deletedAt: new Date().toISOString(),
                                      isEnabled: false,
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
      </div>
    </div>
  );
}

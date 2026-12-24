"use client";

import { Receipt } from "lucide-react";
import { useState, useTransition } from "react";
import { CsvExportButton } from "@/components/admin/csv-export-button";
import { updateOrderPaymentAction } from "@/features/admin/commerce-actions";
import type { OrderStatus } from "@/lib/payments/state-machine";

export interface AdminOrderRow {
  id: string;
  orderNumber: string;
  userId: string;
  userLabel: string;
  courseTitle: string;
  totalCents: number;
  refundedCents: number;
  currency: string;
  status: OrderStatus;
  refundReason: string;
  paymentId: string | null;
  paymentProvider: string;
  paymentStatus:
    | "initiated"
    | "pending_review"
    | "succeeded"
    | "failed"
    | "refunded"
    | "partially_refunded"
    | null;
  createdAt: string;
}

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  created: "تم الإنشاء",
  pending: "قيد الانتظار",
  pending_review: "بانتظار المراجعة",
  paid: "مدفوع",
  failed: "فاشل / مرفوض",
  refunded: "مسترد بالكامل",
  partially_refunded: "مسترد جزئياً",
  cancelled: "ملغى",
};

export function OrdersTab({
  initialOrders,
  canWriteCommerce,
  onFeedback,
}: {
  initialOrders: AdminOrderRow[];
  canWriteCommerce: boolean;
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedOrder, setSelectedOrder] = useState<AdminOrderRow | null>(
    null
  );
  const [orderStatus, setOrderStatus] = useState<OrderStatus>("pending");
  const [paymentStatus, setPaymentStatus] = useState<
    | "initiated"
    | "pending_review"
    | "succeeded"
    | "failed"
    | "refunded"
    | "partially_refunded"
    | ""
  >("");
  const [refundAmountCents, setRefundAmountCents] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [isPending, startTransition] = useTransition();

  const filtered = orders.filter(
    (o) => statusFilter === "all" || o.status === statusFilter
  );

  function selectOrder(o: AdminOrderRow) {
    setSelectedOrder(o);
    setOrderStatus(o.status);
    setPaymentStatus(o.paymentStatus ?? "");
    setRefundReason(o.refundReason);
    setRefundAmountCents("");
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedOrder) return;
    startTransition(async () => {
      const res = await updateOrderPaymentAction({
        orderId: selectedOrder.id,
        orderStatus,
        paymentStatus: paymentStatus || undefined,
        refundAmountCents: refundAmountCents
          ? Number(refundAmountCents)
          : undefined,
        refundReason,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setOrders((prev) =>
        prev.map((o) =>
          o.id === selectedOrder.id
            ? {
                ...o,
                status: orderStatus,
                paymentStatus: paymentStatus || o.paymentStatus,
                refundReason,
              }
            : o
        )
      );
      onFeedback({ type: "ok", text: res.message });
      setSelectedOrder(null);
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs"
        >
          <option value="all">جميع حالات الطلبات</option>
          {Object.entries(ORDER_STATUS_LABELS).map(([k, lbl]) => (
            <option key={k} value={k}>
              {lbl}
            </option>
          ))}
        </select>

        <CsvExportButton
          filename="itqan-orders"
          headers={[
            "رقم الطلب",
            "المستخدم",
            "الدورة",
            "المبلغ (بالقروش)",
            "المسترد (بالقروش)",
            "العملة",
            "حالة الطلب",
            "بوابة الدفع",
            "حالة الدفع",
            "التاريخ",
          ]}
          rows={filtered.map((o) => [
            o.orderNumber,
            o.userLabel,
            o.courseTitle,
            o.totalCents,
            o.refundedCents,
            o.currency,
            ORDER_STATUS_LABELS[o.status],
            o.paymentProvider,
            o.paymentStatus ?? "-",
            o.createdAt,
          ])}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display mb-3 text-lg font-bold">
            الطلبات والمدفوعات ({filtered.length})
          </h2>
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
              <Receipt className="mb-2 h-6 w-6 opacity-60" aria-hidden="true" />
              <p>لا توجد طلبات مسجلة مطابقة للتصفية.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="sticky start-0 z-10 bg-[var(--bg-elevated)] py-2 pe-3 text-start">
                      رقم الطلب
                    </th>
                    <th className="py-2 text-start">الطالب</th>
                    <th className="py-2 text-start">المبلغ</th>
                    <th className="py-2 text-start">الحالة</th>
                    <th className="py-2 text-start">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filtered.map((o) => (
                    <tr key={o.id}>
                      <td className="sticky start-0 z-10 bg-[var(--bg-elevated)] py-2.5 pe-3 font-mono">
                        {o.orderNumber}
                      </td>
                      <td className="py-2.5">{o.userLabel}</td>
                      <td className="py-2.5">
                        {(o.totalCents / 100).toFixed(2)} {o.currency}
                      </td>
                      <td className="py-2.5">
                        {ORDER_STATUS_LABELS[o.status]}
                      </td>
                      <td className="py-2.5">
                        <button
                          type="button"
                          onClick={() => selectOrder(o)}
                          className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 hover:border-[var(--border-gold)]"
                        >
                          تفاصيل
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display mb-3 text-lg font-bold">
            تفاصيل الطلب وحالة الاسترداد
          </h2>
          {!selectedOrder ? (
            <p className="text-xs text-[var(--text-muted)]">
              اختر طلباً من الجدول لعرض تفاصيل الدفع أو تطبيق انتقال حالة معتمد.
            </p>
          ) : (
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <p>
                <strong>الطلب:</strong> {selectedOrder.orderNumber}
              </p>
              <p>
                <strong>الدورة:</strong>{" "}
                {selectedOrder.courseTitle || "باقة / عام"}
              </p>
              <p>
                <strong>البوابة:</strong> {selectedOrder.paymentProvider || "-"}
              </p>
              <p>
                <strong>المسترد حالياً:</strong>{" "}
                {(selectedOrder.refundedCents / 100).toFixed(2)}{" "}
                {selectedOrder.currency}
              </p>

              {canWriteCommerce && (
                <>
                  <div>
                    <label className="mb-1 block font-medium">
                      الحالة الجديدة
                    </label>
                    <select
                      value={orderStatus}
                      onChange={(e) =>
                        setOrderStatus(e.target.value as OrderStatus)
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                    >
                      {Object.entries(ORDER_STATUS_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block font-medium">حالة الدفع</label>
                    <select
                      value={paymentStatus}
                      onChange={(e) =>
                        setPaymentStatus(
                          e.target.value as
                            | "initiated"
                            | "pending_review"
                            | "succeeded"
                            | "failed"
                            | "refunded"
                            | "partially_refunded"
                            | ""
                        )
                      }
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                    >
                      <option value="">دون تغيير</option>
                      <option value="initiated">مبتدئ (initiated)</option>
                      <option value="pending_review">بانتظار المراجعة</option>
                      <option value="succeeded">ناجح (succeeded)</option>
                      <option value="failed">فاشل (failed)</option>
                      <option value="partially_refunded">مسترد جزئياً</option>
                      <option value="refunded">مسترد (refunded)</option>
                    </select>
                  </div>
                  {orderStatus === "partially_refunded" && (
                    <div>
                      <label className="mb-1 block font-medium">
                        مبلغ الاسترداد الجزئي (بالقروش / minor units)
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={refundAmountCents}
                        onChange={(e) => setRefundAmountCents(e.target.value)}
                        className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block font-medium">
                      سبب الاسترداد (إلزامي عند الاسترداد)
                    </label>
                    <textarea
                      rows={2}
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
                  >
                    حفظ حالة الطلب
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

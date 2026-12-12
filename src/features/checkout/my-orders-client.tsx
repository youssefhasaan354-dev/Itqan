"use client";

import Link from "next/link";
import { Receipt } from "lucide-react";
import { useState, useTransition } from "react";
import {
  getMyReceiptPreviewUrlAction,
  triggerMockOrderSimulationAction,
} from "@/features/checkout/checkout-actions";
import { ReceiptUploadWidget } from "@/features/checkout/receipt-upload-widget";
import {
  formatMinorUnitsEgp,
  type OrderStatus,
} from "@/lib/payments/state-machine";

export interface StudentOrderRow {
  id: string;
  orderNumber: string;
  courseTitle: string;
  courseSlug: string | null;
  totalCents: number;
  refundedCents: number;
  currency: string;
  status: OrderStatus;
  provider: string;
  methodNameAr: string;
  instructionsAr: string;
  accountIdentifier: string;
  requiresReceipt: boolean;
  latestReceipt: {
    id: string;
    fileName: string;
    uploadStatus: "pending" | "ready" | "failed";
    reviewStatus: "pending_review" | "approved" | "rejected";
    reviewReason: string;
  } | null;
  createdAt: string;
}

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  created: "تم الإنشاء",
  pending: "بانتظار السداد / الإيصال",
  pending_review: "قيد المراجعة المالية",
  paid: "مدفوع ومفعّل",
  failed: "فاشل / مرفوض",
  refunded: "مسترد بالكامل",
  partially_refunded: "مسترد جزئياً",
  cancelled: "ملغى",
};

export function MyOrdersClient({
  initialOrders,
}: {
  initialOrders: StudentOrderRow[];
}) {
  const [orders, setOrders] = useState(initialOrders);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            طلباتي واشتراكاتي
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            تتبّع حالة مدفوعاتك، ارفع إيصالات التحويل اليدوي، وتابع مراجعتها.
          </p>
        </div>

        <Link
          href="/courses"
          className="rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-medium text-[var(--accent-gold)]"
        >
          تصفح الدورات
        </Link>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-12 text-center text-sm text-[var(--text-muted)]">
          <Receipt className="mb-2 h-7 w-7 opacity-60" aria-hidden="true" />
          <p>لم تقم بإنشاء أي طلبات شراء بعد.</p>
          <Link
            href="/courses"
            className="mt-4 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            استكشف الدورات المتاحة
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <div
              key={order.id}
              className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-sm font-bold text-[var(--text-primary)]">
                    {order.orderNumber}
                  </p>
                  <p className="mt-1 text-sm font-semibold">
                    {order.courseTitle}
                  </p>
                  <p className="mt-0.5 text-[var(--text-muted)]">
                    الوسيلة: {order.methodNameAr} •{" "}
                    {formatMinorUnitsEgp(order.totalCents)}
                    {order.refundedCents > 0
                      ? ` (مسترد: ${formatMinorUnitsEgp(order.refundedCents)})`
                      : ""}
                  </p>
                </div>

                <span className="rounded-xl border border-[var(--border-gold)] px-3 py-1 font-semibold text-[var(--accent-gold)]">
                  {ORDER_STATUS_LABELS[order.status]}
                </span>
              </div>

              {order.latestReceipt && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg-primary)] p-3">
                  <div>
                    <p className="font-semibold">
                      آخر إيصال مرفوع: {order.latestReceipt.fileName} —{" "}
                      {order.latestReceipt.reviewStatus === "pending_review"
                        ? "قيد المراجعة المالية"
                        : order.latestReceipt.reviewStatus === "approved"
                          ? "معتمد"
                          : "مرفوض"}
                    </p>
                    {order.latestReceipt.reviewReason && (
                      <p className="mt-1 text-red-600">
                        ملاحظة المراجع: {order.latestReceipt.reviewReason}
                      </p>
                    )}
                  </div>
                  {order.latestReceipt.uploadStatus === "ready" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await getMyReceiptPreviewUrlAction(
                            order.latestReceipt!.id
                          );
                          if (!res.ok) {
                            setFeedback({ type: "err", text: res.error });
                            return;
                          }
                          window.open(
                            res.data.signedUrl,
                            "_blank",
                            "noopener,noreferrer"
                          );
                        })
                      }
                      className="rounded-xl border border-[var(--border-gold)] px-3 py-1.5 text-[11px] font-semibold text-[var(--accent-gold)]"
                    >
                      عرض إيصالي
                    </button>
                  )}
                </div>
              )}

              {order.requiresReceipt &&
                (order.status === "pending" || order.status === "failed") && (
                  <div className="space-y-2 pt-1">
                    {order.instructionsAr && (
                      <p className="text-[var(--text-secondary)]">
                        {order.instructionsAr}{" "}
                        {order.accountIdentifier && (
                          <strong className="font-mono text-[var(--accent-gold)]">
                            ({order.accountIdentifier})
                          </strong>
                        )}
                      </p>
                    )}
                    <ReceiptUploadWidget
                      orderId={order.id}
                      onUploaded={() =>
                        setOrders((prev) =>
                          prev.map((x) =>
                            x.id === order.id
                              ? { ...x, status: "pending_review" }
                              : x
                          )
                        )
                      }
                    />
                  </div>
                )}

              {order.provider === "mock" && order.status === "pending" && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await triggerMockOrderSimulationAction({
                          orderId: order.id,
                          eventType: "payment.succeeded",
                        });
                        if (res.ok) {
                          setOrders((prev) =>
                            prev.map((x) =>
                              x.id === order.id ? { ...x, status: "paid" } : x
                            )
                          );
                          setFeedback({ type: "ok", text: res.message });
                        } else {
                          setFeedback({ type: "err", text: res.error });
                        }
                      })
                    }
                    className="rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
                  >
                    محاكاة نجاح الدفع
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await triggerMockOrderSimulationAction({
                          orderId: order.id,
                          eventType: "payment.failed",
                        });
                        if (res.ok) {
                          setOrders((prev) =>
                            prev.map((x) =>
                              x.id === order.id ? { ...x, status: "failed" } : x
                            )
                          );
                          setFeedback({ type: "ok", text: res.message });
                        } else {
                          setFeedback({ type: "err", text: res.error });
                        }
                      })
                    }
                    className="rounded-xl border border-red-500/40 px-3 py-1.5 font-semibold text-red-600"
                  >
                    محاكاة فشل الدفع
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

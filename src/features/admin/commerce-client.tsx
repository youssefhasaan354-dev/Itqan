"use client";

import { useState } from "react";
import {
  CouponsTab,
  EnrollmentsTab,
  type AdminCouponRow,
  type AdminEnrollmentRow,
  type SimpleOption,
} from "@/features/admin/commerce/coupons-enrollments-tabs";
import {
  PaymentMethodsTab,
  PendingReceiptsTab,
  type AdminManualReceiptRow,
  type AdminPaymentMethodRow,
} from "@/features/admin/commerce/methods-approvals-tabs";
import {
  OrdersTab,
  type AdminOrderRow,
} from "@/features/admin/commerce/orders-tab";
import {
  PricingPlansTab,
  type AdminPricingPlanRow,
} from "@/features/admin/commerce/pricing-plans-tab";

export function CommerceClient({
  initialOrders,
  initialReceipts,
  initialMethods,
  initialCoupons,
  initialPlans,
  initialEnrollments,
  users,
  courses,
  canReadCommerce,
  canWriteCommerce,
  canWriteEnrollments,
}: {
  initialOrders: AdminOrderRow[];
  initialReceipts: AdminManualReceiptRow[];
  initialMethods: AdminPaymentMethodRow[];
  initialCoupons: AdminCouponRow[];
  initialPlans: AdminPricingPlanRow[];
  initialEnrollments: AdminEnrollmentRow[];
  users: SimpleOption[];
  courses: SimpleOption[];
  canReadCommerce: boolean;
  canWriteCommerce: boolean;
  canWriteEnrollments: boolean;
}) {
  const defaultTab = canReadCommerce ? "orders" : "enrollments";
  const [tab, setTab] = useState<
    "orders" | "receipts" | "methods" | "coupons" | "plans" | "enrollments"
  >(defaultTab);
  const [showDeleted, setShowDeleted] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const pendingReceiptsCount = initialReceipts.filter(
    (r) => r.uploadStatus === "ready" && r.reviewStatus === "pending_review"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            التجارة والمدفوعات والتسجيل اليدوي
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            مراجعة الإيصالات اليدوية، إدارة طرق الدفع، الطلبات والاسترداد،
            القسائم، والتسجيل اليدوي الموثّق.
          </p>
        </div>

        {(tab === "coupons" || tab === "methods" || tab === "plans") && (
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
          >
            {showDeleted ? "عرض العناصر النشطة" : "عرض المحذوفات"}
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {canReadCommerce && (
          <button
            type="button"
            onClick={() => {
              setTab("orders");
              setFeedback(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === "orders"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            الطلبات والمدفوعات
          </button>
        )}
        {canReadCommerce && (
          <button
            type="button"
            onClick={() => {
              setTab("receipts");
              setFeedback(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === "receipts"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            مراجعة الإيصالات ({pendingReceiptsCount})
          </button>
        )}
        {canWriteCommerce && (
          <button
            type="button"
            onClick={() => {
              setTab("methods");
              setFeedback(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === "methods"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            طرق الدفع
          </button>
        )}
        {canWriteCommerce && (
          <button
            type="button"
            onClick={() => {
              setTab("coupons");
              setFeedback(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === "coupons"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            قسائم الخصم
          </button>
        )}
        {canWriteCommerce && (
          <button
            type="button"
            onClick={() => {
              setTab("plans");
              setFeedback(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === "plans"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            الباقات والخطط
          </button>
        )}
        {canWriteEnrollments && (
          <button
            type="button"
            onClick={() => {
              setTab("enrollments");
              setFeedback(null);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium ${
              tab === "enrollments"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            التسجيل اليدوي والصلاحيات
          </button>
        )}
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

      {tab === "orders" && canReadCommerce && (
        <OrdersTab
          initialOrders={initialOrders}
          canWriteCommerce={canWriteCommerce}
          onFeedback={setFeedback}
        />
      )}
      {tab === "receipts" && canReadCommerce && (
        <PendingReceiptsTab
          initialReceipts={initialReceipts}
          canWriteCommerce={canWriteCommerce}
          onFeedback={setFeedback}
        />
      )}
      {tab === "methods" && canWriteCommerce && (
        <PaymentMethodsTab
          initialMethods={initialMethods}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "coupons" && canWriteCommerce && (
        <CouponsTab
          initialCoupons={initialCoupons}
          courses={courses}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "plans" && canWriteCommerce && (
        <PricingPlansTab
          initialPlans={initialPlans}
          courses={courses}
          showDeleted={showDeleted}
          onFeedback={setFeedback}
        />
      )}
      {tab === "enrollments" && canWriteEnrollments && (
        <EnrollmentsTab
          initialEnrollments={initialEnrollments}
          users={users}
          courses={courses}
          onFeedback={setFeedback}
        />
      )}
    </div>
  );
}

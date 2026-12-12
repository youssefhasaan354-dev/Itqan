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
  OrdersTab,
  type AdminOrderRow,
} from "@/features/admin/commerce/orders-tab";

export function CommerceClient({
  initialOrders,
  initialCoupons,
  initialEnrollments,
  users,
  courses,
  canReadCommerce,
  canWriteCommerce,
  canWriteEnrollments,
}: {
  initialOrders: AdminOrderRow[];
  initialCoupons: AdminCouponRow[];
  initialEnrollments: AdminEnrollmentRow[];
  users: SimpleOption[];
  courses: SimpleOption[];
  canReadCommerce: boolean;
  canWriteCommerce: boolean;
  canWriteEnrollments: boolean;
}) {
  const defaultTab = canReadCommerce ? "orders" : "enrollments";
  const [tab, setTab] = useState<"orders" | "coupons" | "enrollments">(
    defaultTab
  );
  const [showDeleted, setShowDeleted] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            التجارة والمدفوعات والتسجيل اليدوي
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            متابعة الطلبات والاسترداد، قسائم الخصم، ومنح التسجيل اليدوي الموثّق
            في سجل التدقيق.
          </p>
        </div>

        {tab === "coupons" && (
          <button
            type="button"
            onClick={() => setShowDeleted((v) => !v)}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
          >
            {showDeleted ? "عرض القسائم النشطة" : "عرض المحذوفات"}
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
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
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
      {tab === "coupons" && canWriteCommerce && (
        <CouponsTab
          initialCoupons={initialCoupons}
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

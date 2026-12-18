"use client";

import Link from "next/link";
import { CheckCircle2, ExternalLink, MessageCircle } from "lucide-react";
import { useState, useTransition } from "react";
import {
  createCheckoutOrderAction,
  enrollFreeCourseAction,
  previewCouponForCourseAction,
  triggerMockOrderSimulationAction,
} from "@/features/checkout/checkout-actions";
import { ReceiptUploadWidget } from "@/features/checkout/receipt-upload-widget";
import type { MockSimulationOutcome } from "@/lib/payments/provider";
import { formatMinorUnitsEgp } from "@/lib/payments/state-machine";
import type { EnabledPaymentMethodInfo } from "@/lib/supabase/courses";
import { buildCourseWhatsAppUrl } from "@/lib/whatsapp";

export function CourseCheckoutCard({
  courseId,
  courseSlug,
  courseTitle,
  courseUrl,
  isFree,
  priceCents,
  isAuthenticated,
  isAlreadyEnrolled,
  paymentMethods,
  onlinePaymentsEnabled = false,
  whatsappNumber = "",
  whatsappMessageTemplate = "",
}: {
  courseId: string;
  courseSlug: string;
  courseTitle: string;
  courseUrl: string;
  isFree: boolean;
  priceCents: number;
  isAuthenticated: boolean;
  isAlreadyEnrolled: boolean;
  paymentMethods: EnabledPaymentMethodInfo[];
  onlinePaymentsEnabled?: boolean;
  whatsappNumber?: string;
  whatsappMessageTemplate?: string;
}) {
  const [enrolledNow, setEnrolledNow] = useState(isAlreadyEnrolled);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountCents: number;
    totalCents: number;
  } | null>(null);
  const [selectedMethodId, setSelectedMethodId] = useState(
    paymentMethods[0]?.id ?? ""
  );
  const [simOutcome, setSimOutcome] =
    useState<MockSimulationOutcome>("pending");
  const [idempotencyKey] = useState(() =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `chk_${Date.now()}_${Math.random().toString(36).slice(2)}`
  );
  const [createdOrder, setCreatedOrder] = useState<{
    orderId: string;
    orderNumber: string;
    status: string;
    totalCents: number;
    requiresReceipt: boolean;
    provider: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const selectedMethod = paymentMethods.find((m) => m.id === selectedMethodId);
  const effectiveTotalCents = appliedCoupon
    ? appliedCoupon.totalCents
    : isFree
      ? 0
      : priceCents;

  if (enrolledNow) {
    return (
      <div className="space-y-3 rounded-2xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-6">
        <div className="flex items-center gap-2 text-[var(--status-success-text)]">
          <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          <p className="font-bold">أنت مشترك بالفعل في هذه الدورة</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/learn/${courseSlug}`}
            className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            الدخول لمشغّل الدروس
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-medium text-[var(--accent-gold)]"
          >
            لوحة الطالب
          </Link>
          {onlinePaymentsEnabled && (
            <Link
              href="/orders"
              className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium"
            >
              طلباتي
            </Link>
          )}
        </div>
      </div>
    );
  }

  // Paid course in Launch Mode (online payments OFF) -> WhatsApp subscription CTA (or hidden if number empty)
  if (!isFree && priceCents > 0 && !onlinePaymentsEnabled) {
    const waUrl = buildCourseWhatsAppUrl({
      whatsappNumber,
      messageTemplate: whatsappMessageTemplate,
      courseTitle,
      courseUrl,
    });
    if (!waUrl) {
      return null;
    }

    return (
      <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
        <div>
          <p className="text-xs text-[var(--text-muted)]">رسوم الدورة</p>
          <p className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {formatMinorUnitsEgp(priceCents)}
          </p>
        </div>
        <p className="text-xs leading-relaxed text-[var(--text-muted)]">
          يتم الاشتراك وتفعيل الوصول للدورة بالتواصل المباشر عبر واتساب، ثم تفتح
          لك إدارة المنصة حسابك في الدورة.
        </p>
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-3 text-sm font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          <span>اشترك عبر واتساب</span>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
        <p className="font-display text-xl font-bold">
          {isFree || priceCents === 0
            ? "دورة مجانية"
            : formatMinorUnitsEgp(priceCents)}
        </p>
        <p className="text-xs text-[var(--text-muted)]">
          سجّل الدخول أولاً لإتمام التسجيل أو الدفع الفوري.
        </p>
        <Link
          href={`/login?redirect=${encodeURIComponent(`/courses/${courseSlug}`)}`}
          className="block rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-center text-sm font-semibold text-[var(--accent-primary-fg)]"
        >
          تسجيل الدخول للمتابعة
        </Link>
      </div>
    );
  }

  if (isFree || priceCents === 0) {
    return (
      <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
        <p className="font-display text-2xl font-bold text-[var(--status-success-text)]">
          دورة مجانية
        </p>
        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res = await enrollFreeCourseAction({ courseId });
              if (!res.ok) {
                setFeedback({ type: "err", text: res.error });
                return;
              }
              setEnrolledNow(true);
            })
          }
          className="w-full rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
        >
          {isPending ? "جارٍ التسجيل..." : "سجّل في الدورة مجاناً الآن"}
        </button>
        {feedback && <p className="text-xs text-red-600">{feedback.text}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6">
      <div>
        <p className="text-xs text-[var(--text-muted)]">السعر الإجمالي</p>
        <p className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {effectiveTotalCents === 0
            ? "مجاني (بعد الخصم)"
            : formatMinorUnitsEgp(effectiveTotalCents)}
        </p>
        {appliedCoupon && (
          <p className="mt-1 text-xs text-[var(--status-success-text)]">
            تم تطبيق القسيمة {appliedCoupon.code} (خصم{" "}
            {formatMinorUnitsEgp(appliedCoupon.discountCents)})
          </p>
        )}
      </div>

      {!createdOrder ? (
        <div className="space-y-4 text-xs">
          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              placeholder="كود الخصم (اختياري)"
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
            />
            <button
              type="button"
              disabled={isPending || !couponInput.trim()}
              onClick={() =>
                startTransition(async () => {
                  setFeedback(null);
                  const res = await previewCouponForCourseAction({
                    courseId,
                    couponCode: couponInput,
                  });
                  if (!res.ok) {
                    setFeedback({ type: "err", text: res.error });
                    setAppliedCoupon(null);
                    return;
                  }
                  setAppliedCoupon({
                    code: res.data.couponCode,
                    discountCents: res.data.discountCents,
                    totalCents: res.data.totalCents,
                  });
                  setFeedback({ type: "ok", text: res.message });
                })
              }
              className="rounded-xl border border-[var(--border-gold)] px-3 py-2 font-medium text-[var(--accent-gold)]"
            >
              تطبيق
            </button>
          </div>

          <div className="space-y-2">
            <p className="font-semibold">اختر وسيلة الدفع</p>
            {paymentMethods.length === 0 ? (
              <p className="text-[var(--text-muted)]">
                لا توجد وسائل دفع مفعّلة حالياً.
              </p>
            ) : (
              <div className="space-y-2">
                {paymentMethods.map((m) => (
                  <label
                    key={m.id}
                    className={`block cursor-pointer rounded-xl border p-3 ${
                      selectedMethodId === m.id
                        ? "border-[var(--border-gold)] bg-[var(--bg-primary)]"
                        : "border-[var(--border-subtle)]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="paymentMethod"
                        checked={selectedMethodId === m.id}
                        onChange={() => setSelectedMethodId(m.id)}
                      />
                      <span className="font-semibold">{m.nameAr}</span>
                    </div>
                  </label>
                ))}
              </div>
            )}
          </div>

          {selectedMethod && selectedMethod.provider === "mock" && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
              <label className="mb-1 block font-medium">
                سيناريو المحاكاة للاختبار
              </label>
              <select
                value={simOutcome}
                onChange={(e) =>
                  setSimOutcome(e.target.value as MockSimulationOutcome)
                }
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
              >
                <option value="pending">دفع معلق / Webhook متأخر</option>
                <option value="success">نجاح فوري</option>
                <option value="failure">فشل فوري</option>
              </select>
            </div>
          )}

          <button
            type="button"
            disabled={isPending || !selectedMethodId}
            onClick={() =>
              startTransition(async () => {
                setFeedback(null);
                const res = await createCheckoutOrderAction({
                  courseId,
                  paymentMethodId: selectedMethodId,
                  couponCode: appliedCoupon?.code ?? couponInput,
                  idempotencyKey,
                  simulationOutcome: simOutcome,
                });
                if (!res.ok) {
                  setFeedback({ type: "err", text: res.error });
                  return;
                }
                setCreatedOrder(res.data);
                if (res.data.status === "paid") {
                  setEnrolledNow(true);
                }
                setFeedback({ type: "ok", text: res.message });
              })
            }
            className="w-full rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPending ? "جارٍ إنشاء الطلب..." : "إنشاء الطلب والمتابعة"}
          </button>
        </div>
      ) : (
        <div className="space-y-3 text-xs">
          <div className="rounded-xl bg-[var(--bg-primary)] p-3">
            <p className="font-mono font-bold">
              رقم الطلب: {createdOrder.orderNumber}
            </p>
            <p className="mt-1 text-[var(--text-muted)]">
              الحالة الحالية: {createdOrder.status}
            </p>
          </div>

          {selectedMethod && createdOrder.requiresReceipt && (
            <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3">
              <p className="font-semibold">
                تعليمات التحويل ({selectedMethod.nameAr}):
              </p>
              <p className="leading-relaxed text-[var(--text-secondary)]">
                {selectedMethod.instructionsAr}
              </p>
              {selectedMethod.accountIdentifier && (
                <p className="font-mono font-bold text-[var(--accent-gold)]">
                  {selectedMethod.accountIdentifier}
                </p>
              )}
              <ReceiptUploadWidget
                orderId={createdOrder.orderId}
                onUploaded={() =>
                  setCreatedOrder((prev) =>
                    prev ? { ...prev, status: "pending_review" } : prev
                  )
                }
              />
            </div>
          )}

          {createdOrder.provider === "mock" &&
            createdOrder.status === "pending" && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await triggerMockOrderSimulationAction({
                        orderId: createdOrder.orderId,
                        eventType: "payment.succeeded",
                      });
                      if (res.ok) {
                        setEnrolledNow(true);
                      } else {
                        setFeedback({ type: "err", text: res.error });
                      }
                    })
                  }
                  className="rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
                >
                  محاكاة Webhook نجاح
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await triggerMockOrderSimulationAction({
                        orderId: createdOrder.orderId,
                        eventType: "payment.failed",
                      });
                      if (res.ok) {
                        setCreatedOrder((p) =>
                          p ? { ...p, status: res.data.status } : p
                        );
                      } else {
                        setFeedback({ type: "err", text: res.error });
                      }
                    })
                  }
                  className="rounded-xl border border-red-500/40 px-3 py-1.5 font-semibold text-red-600"
                >
                  محاكاة Webhook فشل
                </button>
              </div>
            )}

          <Link
            href="/orders"
            className="block text-center text-[var(--accent-gold)] underline"
          >
            متابعة كل طلباتي من صفحة طلباتي
          </Link>
        </div>
      )}

      {feedback && (
        <p
          role="status"
          className={`text-xs ${
            feedback.type === "ok"
              ? "text-[var(--status-success-text)]"
              : "text-red-600"
          }`}
        >
          {feedback.text}
        </p>
      )}
    </div>
  );
}

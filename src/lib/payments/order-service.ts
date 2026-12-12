import "server-only";

import { writeAuditLog } from "@/lib/audit";
import {
  assertOrderTransition,
  type OrderStatus,
  type PaymentStatus,
} from "@/lib/payments/state-machine";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

export interface ApplyOrderTransitionParams {
  orderId: string;
  targetOrderStatus: OrderStatus;
  targetPaymentStatus?: PaymentStatus;
  refundedCents?: number;
  reason?: string;
  actorId: string | null;
  impersonatorId?: string | null;
  providerPaymentId?: string | null;
  rawWebhookPayload?: Record<string, unknown> | null;
  receiptId?: string;
  receiptReviewStatus?: "approved" | "rejected";
  auditAction?: string;
}

export async function applyVerifiedOrderTransition(
  params: ApplyOrderTransitionParams
): Promise<
  | {
      ok: true;
      fromStatus: OrderStatus;
      toStatus: OrderStatus;
      enrollmentGranted: boolean;
    }
  | { ok: false; error: string; conflict?: boolean }
> {
  const admin = createSupabaseAdminClient();

  const { data: orderRow, error: fetchErr } = await admin
    .from("orders")
    .select("*")
    .eq("id", params.orderId)
    .is("deleted_at", null)
    .maybeSingle();

  if (fetchErr || !orderRow) {
    return { ok: false, error: "الطلب غير موجود." };
  }

  const fromStatus = orderRow.status as OrderStatus;
  const check = assertOrderTransition(fromStatus, params.targetOrderStatus);
  if (!check.ok) {
    return { ok: false, error: check.error, conflict: true };
  }

  const now = new Date().toISOString();
  const nextRefundedCents =
    params.refundedCents !== undefined
      ? Math.min(
          orderRow.total_cents,
          Math.max(orderRow.refunded_cents, params.refundedCents)
        )
      : params.targetOrderStatus === "refunded"
        ? orderRow.total_cents
        : orderRow.refunded_cents;

  const isRefundTarget =
    params.targetOrderStatus === "refunded" ||
    params.targetOrderStatus === "partially_refunded";

  const orderPatch = {
    status: params.targetOrderStatus,
    refunded_cents: nextRefundedCents,
    refund_reason: isRefundTarget
      ? (params.reason ?? orderRow.refund_reason)
      : orderRow.refund_reason,
    refunded_at:
      params.targetOrderStatus === "refunded"
        ? (orderRow.refunded_at ?? now)
        : orderRow.refunded_at,
    reviewed_by:
      params.receiptReviewStatus && params.actorId
        ? params.actorId
        : orderRow.reviewed_by,
    reviewed_at: params.receiptReviewStatus ? now : orderRow.reviewed_at,
    review_note: params.receiptReviewStatus
      ? (params.reason ?? null)
      : orderRow.review_note,
  };

  const { error: updErr } = await admin
    .from("orders")
    .update(orderPatch)
    .eq("id", orderRow.id);

  if (updErr) {
    return { ok: false, error: "تعذر تحديث حالة الطلب." };
  }

  if (params.targetPaymentStatus || params.rawWebhookPayload) {
    const payPatch: {
      status?: PaymentStatus;
      refunded_cents?: number;
      refunded_at?: string | null;
      provider_payment_id?: string | null;
      raw_webhook_payload?: Json;
    } = {};

    if (params.targetPaymentStatus)
      payPatch.status = params.targetPaymentStatus;
    if (nextRefundedCents !== orderRow.refunded_cents) {
      payPatch.refunded_cents = nextRefundedCents;
    }
    if (params.targetPaymentStatus === "refunded") {
      payPatch.refunded_at = now;
    }
    if (params.providerPaymentId) {
      payPatch.provider_payment_id = params.providerPaymentId;
    }
    if (params.rawWebhookPayload) {
      payPatch.raw_webhook_payload = params.rawWebhookPayload as Json;
    }

    await admin.from("payments").update(payPatch).eq("order_id", orderRow.id);
  }

  if (params.receiptId && params.receiptReviewStatus) {
    await admin
      .from("manual_payment_receipts")
      .update({
        review_status: params.receiptReviewStatus,
        review_reason: params.reason || null,
        reviewed_by: params.actorId,
        reviewed_at: now,
      })
      .eq("id", params.receiptId);
  }

  let enrollmentGranted = false;

  // CRITICAL INVARIANT: Grant course access ONLY from a verified paid state
  if (params.targetOrderStatus === "paid" && orderRow.course_id) {
    const { data: existingEnr } = await admin
      .from("enrollments")
      .select("id")
      .eq("user_id", orderRow.user_id)
      .eq("course_id", orderRow.course_id)
      .maybeSingle();

    if (existingEnr) {
      await admin
        .from("enrollments")
        .update({
          order_id: orderRow.id,
          source: "purchase",
          status: "active",
          deleted_at: null,
        })
        .eq("id", existingEnr.id);
    } else {
      await admin.from("enrollments").insert({
        user_id: orderRow.user_id,
        course_id: orderRow.course_id,
        order_id: orderRow.id,
        source: "purchase",
        status: "active",
      });
    }
    enrollmentGranted = true;

    // Increment coupon usage count once upon confirmed payment
    if (orderRow.coupon_id && fromStatus !== "paid") {
      const { data: cpn } = await admin
        .from("coupons")
        .select("used_count")
        .eq("id", orderRow.coupon_id)
        .maybeSingle();
      if (cpn) {
        await admin
          .from("coupons")
          .update({ used_count: cpn.used_count + 1 })
          .eq("id", orderRow.coupon_id);
      }
    }

    await admin.from("notifications").insert({
      user_id: orderRow.user_id,
      title_ar: "تم تأكيد طلبك وتفعيل الاشتراك",
      body_ar: `تم تأكيد الطلب رقم ${orderRow.order_number} وتفعيل وصولك للدورة بنجاح.`,
      action_url: "/orders",
      category: "commerce",
    });
  } else if (params.targetOrderStatus === "refunded" && orderRow.course_id) {
    await admin
      .from("enrollments")
      .update({ status: "revoked" })
      .eq("order_id", orderRow.id)
      .eq("source", "purchase");
  } else if (params.targetOrderStatus === "failed") {
    await admin.from("notifications").insert({
      user_id: orderRow.user_id,
      title_ar: "تعذر اعتماد الطلب",
      body_ar: params.reason
        ? `تعذر إتمام الطلب رقم ${orderRow.order_number}: ${params.reason}`
        : `تعذر إتمام الدفع للطلب رقم ${orderRow.order_number}. يمكنك إعادة المحاولة من صفحة طلباتي.`,
      action_url: "/orders",
      category: "commerce",
    });
  }

  await writeAuditLog({
    actorId: params.actorId,
    impersonatorId: params.impersonatorId ?? null,
    action:
      params.auditAction ?? `order_transition_${params.targetOrderStatus}`,
    entityType: "orders",
    entityId: orderRow.id,
    beforeData: {
      status: fromStatus,
      refunded_cents: orderRow.refunded_cents,
    },
    afterData: orderPatch,
  });

  return {
    ok: true,
    fromStatus,
    toStatus: params.targetOrderStatus,
    enrollmentGranted,
  };
}

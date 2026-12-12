import "server-only";

import { writeAuditLog } from "@/lib/audit";
import type { OrderStatus, PaymentStatus } from "@/lib/payments/state-machine";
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

interface AtomicRpcResponse {
  ok?: boolean;
  conflict?: boolean;
  error?: string;
  fromStatus?: OrderStatus;
  toStatus?: OrderStatus;
  enrollmentGranted?: boolean;
  beforeData?: Json;
  afterData?: Json;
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

  const { data, error } = await admin.rpc("apply_order_transition_atomic", {
    p_order_id: params.orderId,
    p_target_order_status: params.targetOrderStatus,
    p_target_payment_status: params.targetPaymentStatus ?? null,
    p_refunded_cents: params.refundedCents ?? null,
    p_reason: params.reason ?? null,
    p_actor_id: params.actorId ?? null,
    p_provider_payment_id: params.providerPaymentId ?? null,
    p_raw_webhook_payload: (params.rawWebhookPayload as Json) ?? null,
    p_receipt_id: params.receiptId ?? null,
    p_receipt_review_status: params.receiptReviewStatus ?? null,
  });

  if (error || !data || typeof data !== "object") {
    return {
      ok: false,
      error: "تعذر تنفيذ تحديث حالة الطلب بأمان.",
    };
  }

  const res = data as AtomicRpcResponse;
  if (!res.ok) {
    return {
      ok: false,
      error: res.error ?? "تعذر تحديث حالة الطلب.",
      conflict: Boolean(res.conflict),
    };
  }

  await writeAuditLog({
    actorId: params.actorId,
    impersonatorId: params.impersonatorId ?? null,
    action:
      params.auditAction ?? `order_transition_${params.targetOrderStatus}`,
    entityType: "orders",
    entityId: params.orderId,
    beforeData: res.beforeData ?? { status: res.fromStatus ?? null },
    afterData: res.afterData ?? {
      status: res.toStatus ?? params.targetOrderStatus,
    },
  });

  return {
    ok: true,
    fromStatus: res.fromStatus ?? params.targetOrderStatus,
    toStatus: res.toStatus ?? params.targetOrderStatus,
    enrollmentGranted: Boolean(res.enrollmentGranted),
  };
}

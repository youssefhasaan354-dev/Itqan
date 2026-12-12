export const ORDER_STATUSES = [
  "created",
  "pending",
  "pending_review",
  "paid",
  "failed",
  "cancelled",
  "refunded",
  "partially_refunded",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export type PaymentStatus =
  | "initiated"
  | "pending_review"
  | "succeeded"
  | "failed"
  | "refunded"
  | "partially_refunded";

export const ALLOWED_ORDER_TRANSITIONS: Record<
  OrderStatus,
  readonly OrderStatus[]
> = {
  created: ["pending", "pending_review", "paid", "failed", "cancelled"],
  pending: ["pending_review", "paid", "failed", "cancelled"],
  pending_review: ["paid", "failed", "cancelled"],
  paid: ["refunded", "partially_refunded"],
  partially_refunded: ["partially_refunded", "refunded"],
  failed: ["pending", "pending_review", "cancelled"],
  cancelled: [],
  refunded: [],
};

export function canTransitionOrderStatus(
  from: OrderStatus,
  to: OrderStatus
): boolean {
  if (from === to) return false;
  return ALLOWED_ORDER_TRANSITIONS[from].includes(to);
}

export function assertOrderTransition(
  from: OrderStatus,
  to: OrderStatus
): { ok: true } | { ok: false; error: string } {
  if (from === to) {
    return {
      ok: false,
      error: `الطلب بالفعل في الحالة (${to}).`,
    };
  }
  if (!ALLOWED_ORDER_TRANSITIONS[from].includes(to)) {
    return {
      ok: false,
      error: `لا يُسمح بالانتقال من حالة الطلب (${from}) إلى (${to}).`,
    };
  }
  return { ok: true };
}

export interface CouponCandidate {
  id: string;
  code: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  max_uses: number | null;
  used_count: number;
  valid_from: string | null;
  valid_until: string | null;
  course_id: string | null;
  is_active: boolean;
  deleted_at: string | null;
}

export function validateCouponForCourse(params: {
  coupon: CouponCandidate;
  courseId: string;
  now?: Date;
}): { ok: true } | { ok: false; error: string } {
  const { coupon, courseId } = params;
  const nowMs = (params.now ?? new Date()).getTime();

  if (coupon.deleted_at || !coupon.is_active) {
    return { ok: false, error: "قسيمة الخصم غير مفعّلة." };
  }
  if (coupon.course_id && coupon.course_id !== courseId) {
    return { ok: false, error: "هذه القسيمة مخصصة لدورة أخرى." };
  }
  if (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) {
    return { ok: false, error: "تم استنفاد الحد الأقصى لاستخدام هذه القسيمة." };
  }
  if (coupon.valid_from) {
    const fromMs = Date.parse(coupon.valid_from);
    if (!Number.isNaN(fromMs) && nowMs < fromMs) {
      return { ok: false, error: "لم يبدأ سريان قسيمة الخصم بعد." };
    }
  }
  if (coupon.valid_until) {
    const untilMs = Date.parse(coupon.valid_until);
    if (!Number.isNaN(untilMs) && nowMs > untilMs) {
      return { ok: false, error: "انتهت صلاحية قسيمة الخصم." };
    }
  }

  return { ok: true };
}

/**
 * Pure integer minor-unit (piasters/cents) computation; never uses floats for DB storage.
 */
export function computeServerOrderTotals(params: {
  priceCents: number;
  coupon?: Pick<CouponCandidate, "discount_type" | "discount_value"> | null;
}): { subtotalCents: number; discountCents: number; totalCents: number } {
  const subtotalCents = Math.max(0, Math.trunc(params.priceCents));
  if (!params.coupon || subtotalCents === 0) {
    return { subtotalCents, discountCents: 0, totalCents: subtotalCents };
  }

  let rawDiscount = 0;
  if (params.coupon.discount_type === "percent") {
    const pct = Math.min(
      100,
      Math.max(0, Math.trunc(params.coupon.discount_value))
    );
    rawDiscount = Math.floor((subtotalCents * pct) / 100);
  } else {
    rawDiscount = Math.max(0, Math.trunc(params.coupon.discount_value));
  }

  const discountCents = Math.min(subtotalCents, rawDiscount);
  const totalCents = Math.max(0, subtotalCents - discountCents);

  return { subtotalCents, discountCents, totalCents };
}

export function formatMinorUnitsEgp(minorUnits: number): string {
  const major = minorUnits / 100;
  return `${major.toFixed(minorUnits % 100 === 0 ? 0 : 2)} ج.م`;
}

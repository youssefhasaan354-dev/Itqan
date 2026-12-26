"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  bulkIdsSchema,
  couponFormSchema,
  manualEnrollmentSchema,
  pricingPlanFormSchema,
  updateEnrollmentStatusSchema,
} from "@/features/admin/phase2c3-schemas";
import {
  orderTransitionActionSchema,
  paymentMethodFormSchema,
  reviewManualReceiptSchema,
} from "@/features/admin/phase3a-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { isMockPaymentRuntimeAllowed } from "@/lib/payments/mock-guard";
import { applyVerifiedOrderTransition } from "@/lib/payments/order-service";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

function revalidateCommerce() {
  revalidatePath("/admin/commerce");
  revalidatePath("/orders");
  revalidatePath("/courses");
  revalidatePath("/pricing");
}

export async function upsertCouponAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `commerce-write:${auth.ctx.realUser.userId}`,
    limit: 100,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات التجارة حالياً." };
  }

  const parsed = couponFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات القسيمة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const validFromIso = input.validFrom
    ? new Date(input.validFrom).toISOString()
    : null;
  const validUntilIso = input.validUntil
    ? new Date(input.validUntil).toISOString()
    : null;

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("coupons")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!beforeRow) return { ok: false, error: "القسيمة غير موجودة." };

    const payload = {
      code: input.code,
      discount_type: input.discountType,
      discount_value: input.discountValue,
      max_uses: input.maxUses,
      valid_from: validFromIso,
      valid_until: validUntilIso,
      course_id: input.courseId,
      is_active: input.isActive,
    };

    const { error } = await admin
      .from("coupons")
      .update(payload)
      .eq("id", input.id);
    if (error) {
      return {
        ok: false,
        error:
          error.code === "23505"
            ? "رمز القسيمة مستخدم مسبقاً."
            : "تعذر تحديث القسيمة.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "coupons",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateCommerce();
    return { ok: true, data: { id: input.id }, message: "تم تحديث القسيمة." };
  }

  const insertPayload = {
    code: input.code,
    discount_type: input.discountType,
    discount_value: input.discountValue,
    max_uses: input.maxUses,
    valid_from: validFromIso,
    valid_until: validUntilIso,
    course_id: input.courseId,
    is_active: input.isActive,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("coupons")
    .insert(insertPayload)
    .select("id")
    .single();
  if (error || !created) {
    return {
      ok: false,
      error:
        error?.code === "23505"
          ? "رمز القسيمة مستخدم مسبقاً."
          : "تعذر إنشاء القسيمة.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "coupons",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateCommerce();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء القسيمة." };
}

export async function softDeleteCouponAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("coupons")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "القسيمة غير موجودة." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("coupons")
    .update({ deleted_at: now, is_active: false })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف القسيمة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "coupons",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now, is_active: false },
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تم نقل القسيمة إلى المحذوفات." };
}

export async function restoreCouponAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("coupons")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "القسيمة غير موجودة بالمحذوفات." };

  const { error } = await admin
    .from("coupons")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر استعادة القسيمة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "coupons",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تمت استعادة القسيمة." };
}

export async function bulkCouponsActiveAction(rawInput: {
  ids: string[];
  isActive: boolean;
}): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = bulkIdsSchema
    .extend({ isActive: z.boolean() })
    .safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "بيانات التحديث الجماعي غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("coupons")
    .update({ is_active: parsed.data.isActive })
    .in("id", parsed.data.ids)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "تعذر تنفيذ التحديث الجماعي." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "bulk_update",
    entityType: "coupons",
    entityId: null,
    beforeData: null,
    afterData: { ids: parsed.data.ids, is_active: parsed.data.isActive },
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تم تحديث القسائم المحددة." };
}

export async function updateOrderPaymentAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `commerce-write:${auth.ctx.realUser.userId}`,
    limit: 100,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديل الطلبات حالياً." };
  }

  const parsed = orderTransitionActionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الطلب غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: beforeOrder } = await admin
    .from("orders")
    .select("total_cents, refunded_cents")
    .eq("id", input.orderId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeOrder) return { ok: false, error: "الطلب غير موجود." };

  let nextRefundedCents: number | undefined = undefined;
  if (input.orderStatus === "refunded") {
    nextRefundedCents = beforeOrder.total_cents;
  } else if (input.orderStatus === "partially_refunded") {
    const candidate =
      beforeOrder.refunded_cents + (input.refundAmountCents ?? 0);
    if (candidate > beforeOrder.total_cents) {
      return {
        ok: false,
        error: "مجموع الاسترداد يتجاوز قيمة الطلب المدفوعة.",
      };
    }
    nextRefundedCents = candidate;
  }

  const applied = await applyVerifiedOrderTransition({
    orderId: input.orderId,
    targetOrderStatus: input.orderStatus,
    targetPaymentStatus: input.paymentStatus,
    refundedCents: nextRefundedCents,
    reason: input.refundReason,
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
  });

  if (!applied.ok) return { ok: false, error: applied.error };

  revalidateCommerce();
  return { ok: true, data: null, message: "تم تحديث حالة الطلب والدفع بنجاح." };
}

export async function upsertPaymentMethodAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = paymentMethodFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات وسيلة الدفع غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (
    input.provider === "mock" &&
    input.isEnabled &&
    !(await isMockPaymentRuntimeAllowed(admin))
  ) {
    return {
      ok: false,
      error: "يُمنع تفعيل بوابة الدفع التجريبية (mock) في بيئة الإنتاج.",
    };
  }

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("payment_methods")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!beforeRow) return { ok: false, error: "وسيلة الدفع غير موجودة." };

    const patch = {
      code: input.code,
      provider: input.provider,
      name_ar: input.nameAr,
      name_en: input.nameEn,
      instructions_ar: input.instructionsAr,
      account_identifier: input.accountIdentifier || null,
      currency: input.currency,
      requires_receipt: input.requiresReceipt,
      is_enabled: input.isEnabled,
      sort_order: input.sortOrder,
    };

    const { error } = await admin
      .from("payment_methods")
      .update(patch)
      .eq("id", input.id);
    if (error) {
      return {
        ok: false,
        error:
          error.code === "23505"
            ? "رمز وسيلة الدفع مستخدم مسبقاً."
            : "تعذر تحديث وسيلة الدفع.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "payment_methods",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: patch,
    });

    revalidateCommerce();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث وسيلة الدفع بنجاح.",
    };
  }

  const insertPayload = {
    code: input.code,
    provider: input.provider,
    name_ar: input.nameAr,
    name_en: input.nameEn,
    instructions_ar: input.instructionsAr,
    account_identifier: input.accountIdentifier || null,
    currency: input.currency,
    requires_receipt: input.requiresReceipt,
    is_enabled: input.isEnabled,
    sort_order: input.sortOrder,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("payment_methods")
    .insert(insertPayload)
    .select("id")
    .single();
  if (error || !created) {
    return {
      ok: false,
      error:
        error?.code === "23505"
          ? "رمز وسيلة الدفع مستخدم مسبقاً."
          : "تعذر إضافة وسيلة الدفع.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "payment_methods",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateCommerce();
  return {
    ok: true,
    data: { id: created.id },
    message: "تمت إضافة وسيلة الدفع بنجاح.",
  };
}

export async function softDeletePaymentMethodAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("payment_methods")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "وسيلة الدفع غير موجودة." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("payment_methods")
    .update({ deleted_at: now, is_enabled: false })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف وسيلة الدفع." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "payment_methods",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now, is_enabled: false },
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تم نقل وسيلة الدفع إلى المحذوفات." };
}

export async function restorePaymentMethodAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("payment_methods")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow)
    return { ok: false, error: "وسيلة الدفع غير موجودة بالمحذوفات." };

  const { error } = await admin
    .from("payment_methods")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر استعادة وسيلة الدفع." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "payment_methods",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تمت استعادة وسيلة الدفع." };
}

export async function getReceiptPreviewUrlAction(
  receiptId: string
): Promise<ActionResult<{ signedUrl: string }>> {
  const auth = await assertActionPermission("commerce.read");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(receiptId);
  if (!validId.success) return { ok: false, error: "معرّف الإيصال غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: receipt } = await admin
    .from("manual_payment_receipts")
    .select("bucket, storage_path")
    .eq("id", validId.data)
    .maybeSingle();
  if (!receipt) return { ok: false, error: "الإيصال غير موجود." };

  const { data, error } = await admin.storage
    .from(receipt.bucket)
    .createSignedUrl(receipt.storage_path, 300);
  if (error || !data?.signedUrl) {
    return { ok: false, error: "تعذر توليد رابط معاينة الإيصال." };
  }

  return {
    ok: true,
    data: { signedUrl: data.signedUrl },
    message: "تم إنشاء رابط المعاينة.",
  };
}

export async function reviewManualReceiptAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reviewManualReceiptSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المراجعة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: receipt } = await admin
    .from("manual_payment_receipts")
    .select("*")
    .eq("id", input.receiptId)
    .maybeSingle();

  if (!receipt) return { ok: false, error: "الإيصال غير موجود." };
  if (receipt.upload_status !== "ready") {
    return { ok: false, error: "لم يكتمل رفع ملف الإيصال بعد." };
  }

  const isApprove = input.decision === "approved";
  const applied = await applyVerifiedOrderTransition({
    orderId: receipt.order_id,
    targetOrderStatus: isApprove ? "paid" : "failed",
    targetPaymentStatus: isApprove ? "succeeded" : "failed",
    reason: input.reason,
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    receiptId: receipt.id,
    receiptReviewStatus: input.decision,
    auditAction: isApprove
      ? "manual_payment_approved"
      : "manual_payment_rejected",
  });

  if (!applied.ok) return { ok: false, error: applied.error };

  const { data: ordRow } = await admin
    .from("orders")
    .select("user_id, course_id")
    .eq("id", receipt.order_id)
    .maybeSingle();

  if (ordRow?.user_id) {
    const { data: courseRow } = ordRow.course_id
      ? await admin
          .from("courses")
          .select("title_ar")
          .eq("id", ordRow.course_id)
          .maybeSingle()
      : { data: null };
    void import("@/lib/email/mailer").then((m) =>
      m.notifyUserByEmailSafe({
        userId: ordRow.user_id,
        templateKey: isApprove ? "payment_approved" : "payment_rejected",
        templateVars: {
          courseTitleAr: courseRow?.title_ar ?? undefined,
          reasonAr: input.reason ?? undefined,
        },
      })
    );
  }

  revalidateCommerce();
  return {
    ok: true,
    data: null,
    message: isApprove
      ? "تم اعتماد الإيصال وتفعيل اشتراك الطالب تلقائياً."
      : "تم رفض الإيصال وتسجيل السبب.",
  };
}

export async function grantManualEnrollmentAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("enrollments.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `enrollments-write:${auth.ctx.realUser.userId}`,
    limit: 100,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لمنح التسجيل اليدوي." };
  }

  const parsed = manualEnrollmentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات التسجيل غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const expiresAtIso = input.expiresAt
    ? new Date(input.expiresAt).toISOString()
    : null;

  const { data: existing } = await admin
    .from("enrollments")
    .select("*")
    .eq("user_id", input.userId)
    .eq("course_id", input.courseId)
    .maybeSingle();

  if (existing) {
    const patch = {
      source: "manual_grant" as const,
      status: "active" as const,
      grant_reason: input.grantReason,
      granted_by: auth.ctx.realUser.userId,
      expires_at: expiresAtIso,
      deleted_at: null,
    };

    const { error } = await admin
      .from("enrollments")
      .update(patch)
      .eq("id", existing.id);
    if (error) return { ok: false, error: "تعذر تفعيل التسجيل اليدوي." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "manual_grant_reactivate",
      entityType: "enrollments",
      entityId: existing.id,
      beforeData: existing,
      afterData: patch,
    });

    revalidateCommerce();
    return {
      ok: true,
      data: { id: existing.id },
      message: "تم تفعيل التسجيل اليدوي وتوثيق السبب.",
    };
  }

  const insertPayload = {
    user_id: input.userId,
    course_id: input.courseId,
    source: "manual_grant" as const,
    status: "active" as const,
    grant_reason: input.grantReason,
    granted_by: auth.ctx.realUser.userId,
    expires_at: expiresAtIso,
  };

  const { data: created, error } = await admin
    .from("enrollments")
    .insert(insertPayload)
    .select("id")
    .single();
  if (error || !created) {
    return { ok: false, error: "تعذر إنشاء التسجيل اليدوي." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "manual_grant",
    entityType: "enrollments",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateCommerce();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم منح التسجيل اليدوي بنجاح.",
  };
}

export async function updateEnrollmentStatusAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("enrollments.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = updateEnrollmentStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات تحديث التسجيل غير صالحة." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("enrollments")
    .select("*")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "التسجيل غير موجود." };

  const patch = {
    status: parsed.data.status,
    grant_reason: parsed.data.reason || beforeRow.grant_reason,
    deleted_at: null,
  };

  const { error } = await admin
    .from("enrollments")
    .update(patch)
    .eq("id", parsed.data.id);
  if (error) return { ok: false, error: "تعذر تحديث حالة التسجيل." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "enrollment_status_change",
    entityType: "enrollments",
    entityId: parsed.data.id,
    beforeData: beforeRow,
    afterData: patch,
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تم تحديث حالة التسجيل." };
}

export async function bulkEnrollmentsStatusAction(rawInput: {
  ids: string[];
  status: "active" | "revoked";
}): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("enrollments.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = bulkIdsSchema
    .extend({ status: z.enum(["active", "revoked"]) })
    .safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات التحديث الجماعي غير صالحة." };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("enrollments")
    .update({ status: parsed.data.status })
    .in("id", parsed.data.ids)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "تعذر تحديث التسجيلات المحددة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "bulk_enrollment_status",
    entityType: "enrollments",
    entityId: null,
    beforeData: null,
    afterData: { ids: parsed.data.ids, status: parsed.data.status },
  });

  revalidateCommerce();
  return { ok: true, data: null, message: "تم تحديث التسجيلات المحددة." };
}

export async function upsertPricingPlanAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `commerce-write:${auth.ctx.realUser.userId}`,
    limit: 100,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات التجارة حالياً." };
  }

  const parsed = pricingPlanFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الباقة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  let beforeData: Json | null = null;

  if (input.id) {
    const { data: existing } = await admin
      .from("pricing_plans")
      .select("*")
      .eq("id", input.id)
      .maybeSingle();
    if (!existing) return { ok: false, error: "الباقة غير موجودة." };
    beforeData = existing as Json;
  }

  const payload = {
    slug: input.slug,
    name_ar: input.nameAr,
    description_ar: input.descriptionAr || null,
    price_cents: input.priceCents,
    currency: input.currency,
    billing_period: input.billingPeriod,
    features: input.features,
    included_course_ids: input.includedCourseIds,
    is_highlighted: input.isHighlighted,
    sort_order: input.sortOrder,
    status: input.status,
  };

  if (input.id) {
    const { error } = await admin
      .from("pricing_plans")
      .update(payload)
      .eq("id", input.id);
    if (error) {
      return { ok: false, error: "تعذر تحديث الباقة (تحقق من تفرد المعرّف)." };
    }
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "pricing_plans",
      entityId: input.id,
      beforeData,
      afterData: payload,
    });
    revalidateCommerce();
    return { ok: true, data: { id: input.id }, message: "تم تحديث الباقة." };
  }

  const { data: created, error } = await admin
    .from("pricing_plans")
    .insert(payload)
    .select("id")
    .single();
  if (error || !created) {
    return { ok: false, error: "تعذر إنشاء الباقة (ربما المعرّف مستخدم)." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "pricing_plans",
    entityId: created.id,
    beforeData: null,
    afterData: payload,
  });

  revalidateCommerce();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء الباقة." };
}

export async function toggleDeletePricingPlanAction(rawInput: {
  id: string;
  restore?: boolean;
}): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const valid = z
    .object({ id: z.string().uuid(), restore: z.boolean().default(false) })
    .safeParse(rawInput);
  if (!valid.success) {
    return { ok: false, error: "معرّف الباقة غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("pricing_plans")
    .select("*")
    .eq("id", valid.data.id)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الباقة غير موجودة." };

  const deletedAt = valid.data.restore ? null : new Date().toISOString();
  const { error } = await admin
    .from("pricing_plans")
    .update({ deleted_at: deletedAt })
    .eq("id", valid.data.id);
  if (error) return { ok: false, error: "تعذر تغيير حالة الباقة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: valid.data.restore ? "restore" : "soft_delete",
    entityType: "pricing_plans",
    entityId: valid.data.id,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateCommerce();
  return {
    ok: true,
    data: null,
    message: valid.data.restore ? "تمت استعادة الباقة." : "تم حذف الباقة.",
  };
}

"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isOnlinePaymentsEnabled } from "@/config/site";
import {
  createCheckoutSchema,
  finalizeReceiptUploadSchema,
  prepareReceiptUploadSchema,
} from "@/features/admin/phase3a-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext } from "@/lib/auth/session";
import { isMockPaymentRuntimeAllowed } from "@/lib/payments/mock-guard";
import { isManualMethodReadyForCheckout } from "@/lib/payments/method-validation";
import { applyVerifiedOrderTransition } from "@/lib/payments/order-service";
import { signMockWebhookPayload } from "@/lib/payments/providers/mock-provider";
import { getPaymentProvider } from "@/lib/payments/registry";
import {
  computeServerOrderTotals,
  validateCouponForCourse,
} from "@/lib/payments/state-machine";
import {
  RECEIPT_MAX_BYTES,
  validateMediaHeaderBytes,
  validateReceiptUploadDeclaration,
} from "@/lib/security/file-validation";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

async function assertOnlinePaymentsActionEnabled(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const siteConfig = await getSiteConfig();
  if (!isOnlinePaymentsEnabled(siteConfig)) {
    return {
      ok: false,
      error:
        "بوابة الدفع الإلكتروني والطلبات معطّلة حالياً؛ يُرجى التواصل للاشتراك.",
    };
  }
  return { ok: true };
}

function revalidateStudentCommerce(courseSlug?: string) {
  revalidatePath("/orders");
  revalidatePath("/courses");
  revalidatePath("/dashboard");
  revalidatePath("/admin/commerce");
  if (courseSlug) revalidatePath(`/courses/${courseSlug}`);
}

export async function previewCouponForCourseAction(rawInput: {
  courseId: string;
  couponCode: string;
}): Promise<
  ActionResult<{
    couponCode: string;
    subtotalCents: number;
    discountCents: number;
    totalCents: number;
    currency: string;
  }>
> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const parsed = z
    .object({
      courseId: z.string().uuid(),
      couponCode: z.string().trim().toUpperCase().min(2).max(40),
    })
    .safeParse(rawInput);

  if (!parsed.success) {
    return { ok: false, error: "رمز القسيمة غير صالح." };
  }

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const admin = createSupabaseAdminClient();
  const [{ data: course }, { data: coupon }] = await Promise.all([
    admin
      .from("courses")
      .select("id, price_cents, is_free, currency, status, deleted_at")
      .eq("id", parsed.data.courseId)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle(),
    admin
      .from("coupons")
      .select("*")
      .eq("code", parsed.data.couponCode)
      .maybeSingle(),
  ]);

  if (!course) return { ok: false, error: "الدورة غير متاحة." };
  if (!coupon) return { ok: false, error: "قسيمة الخصم غير موجودة." };

  const check = validateCouponForCourse({ coupon, courseId: course.id });
  if (!check.ok) return { ok: false, error: check.error };

  const totals = computeServerOrderTotals({
    priceCents: course.is_free ? 0 : course.price_cents,
    coupon,
  });

  return {
    ok: true,
    data: {
      couponCode: coupon.code,
      ...totals,
      currency: course.currency,
    },
    message: "تم تطبيق القسيمة بنجاح.",
  };
}

export async function enrollFreeCourseAction(rawInput: {
  courseId: string;
}): Promise<ActionResult<{ enrollmentId: string }>> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const parsed = z
    .object({ courseId: z.string().uuid("معرّف الدورة غير صالح") })
    .safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات الدورة غير صالحة." };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول للتسجيل في الدورة." };

  const rl = await consumeRateLimit({
    bucketKey: `free-enroll:${ctx.effectiveUser.userId}`,
    limit: 30,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح للطلبات حالياً." };
  }

  const admin = createSupabaseAdminClient();
  const { data: course } = await admin
    .from("courses")
    .select("id, slug, title_ar, is_free, price_cents, status, deleted_at")
    .eq("id", parsed.data.courseId)
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();

  if (!course) return { ok: false, error: "الدورة غير متاحة." };
  if (!course.is_free && course.price_cents > 0) {
    return { ok: false, error: "هذه الدورة مدفوعة وتتطلب إتمام الدفع." };
  }

  const { data: existing } = await admin
    .from("enrollments")
    .select("id, status, deleted_at")
    .eq("user_id", ctx.effectiveUser.userId)
    .eq("course_id", course.id)
    .maybeSingle();

  if (existing && existing.status === "active" && !existing.deleted_at) {
    return {
      ok: true,
      data: { enrollmentId: existing.id },
      message: "أنت مشترك بالفعل في هذه الدورة.",
    };
  }

  let enrollmentId = existing?.id;
  if (existing) {
    await admin
      .from("enrollments")
      .update({ source: "free", status: "active", deleted_at: null })
      .eq("id", existing.id);
  } else {
    const { data: ins, error: insErr } = await admin
      .from("enrollments")
      .insert({
        user_id: ctx.effectiveUser.userId,
        course_id: course.id,
        source: "free",
        status: "active",
      })
      .select("id")
      .single();
    if (insErr || !ins) return { ok: false, error: "تعذر إتمام التسجيل." };
    enrollmentId = ins.id;
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "free_enrollment",
    entityType: "enrollments",
    entityId: enrollmentId ?? null,
    beforeData: null,
    afterData: { course_id: course.id, user_id: ctx.effectiveUser.userId },
  });

  revalidateStudentCommerce(course.slug);
  return {
    ok: true,
    data: { enrollmentId: enrollmentId! },
    message: `تم تسجيلك في دورة "${course.title_ar}" مجاناً بنجاح.`,
  };
}

export async function createCheckoutOrderAction(rawInput: unknown): Promise<
  ActionResult<{
    orderId: string;
    orderNumber: string;
    status: string;
    totalCents: number;
    currency: string;
    requiresReceipt: boolean;
    provider: string;
  }>
> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لإتمام الطلب." };

  const rl = await consumeRateLimit({
    bucketKey: `checkout:${ctx.effectiveUser.userId}`,
    limit: 25,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لإنشاء الطلبات حالياً." };
  }

  const parsed = createCheckoutSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الطلب غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: activeEnrollment } = await admin
    .from("enrollments")
    .select("id, expires_at")
    .eq("user_id", ctx.effectiveUser.userId)
    .eq("course_id", input.courseId)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();

  if (
    activeEnrollment &&
    (!activeEnrollment.expires_at ||
      new Date(activeEnrollment.expires_at).getTime() > Date.now())
  ) {
    return { ok: false, error: "أنت مشترك بالفعل في هذه الدورة." };
  }

  // Idempotent lookup: return existing order cleanly if same user + key
  const { data: existingOrder } = await admin
    .from("orders")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    if (existingOrder.user_id !== ctx.effectiveUser.userId) {
      return { ok: false, error: "مفتاح التكرار غير صالح." };
    }
    return {
      ok: true,
      data: {
        orderId: existingOrder.id,
        orderNumber: existingOrder.order_number,
        status: existingOrder.status,
        totalCents: existingOrder.total_cents,
        currency: existingOrder.currency,
        requiresReceipt: existingOrder.payment_provider === "manual",
        provider: existingOrder.payment_provider ?? "manual",
      },
      message: "تم استرجاع الطلب الموجود مسبقاً.",
    };
  }

  // Enforce at most ONE open order per (user_id, course_id) across repeated buy clicks
  const { data: existingOpenOrder } = await admin
    .from("orders")
    .select("*")
    .eq("user_id", ctx.effectiveUser.userId)
    .eq("course_id", input.courseId)
    .in("status", ["created", "pending", "pending_review"])
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingOpenOrder) {
    return {
      ok: true,
      data: {
        orderId: existingOpenOrder.id,
        orderNumber: existingOpenOrder.order_number,
        status: existingOpenOrder.status,
        totalCents: existingOpenOrder.total_cents,
        currency: existingOpenOrder.currency,
        requiresReceipt: existingOpenOrder.payment_provider === "manual",
        provider: existingOpenOrder.payment_provider ?? "manual",
      },
      message: "لديك طلب مفتوح بالفعل لهذه الدورة وتم استرجاعه بأمان.",
    };
  }

  const [{ data: course }, { data: method }] = await Promise.all([
    admin
      .from("courses")
      .select(
        "id, slug, title_ar, price_cents, is_free, currency, status, deleted_at"
      )
      .eq("id", input.courseId)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle(),
    admin
      .from("payment_methods")
      .select("*")
      .eq("id", input.paymentMethodId)
      .eq("is_enabled", true)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);

  if (!course) return { ok: false, error: "الدورة غير متاحة." };
  if (
    !method ||
    !isManualMethodReadyForCheckout({
      provider: method.provider,
      isEnabled: method.is_enabled,
      instructionsAr: method.instructions_ar,
      accountIdentifier: method.account_identifier,
    })
  ) {
    return {
      ok: false,
      error: "وسيلة الدفع المختارة غير متاحة أو لم تكتمل بياناتها بعد.",
    };
  }

  let couponRow = null;
  if (input.couponCode) {
    const { data: foundCoupon } = await admin
      .from("coupons")
      .select("*")
      .eq("code", input.couponCode.trim().toUpperCase())
      .maybeSingle();
    if (!foundCoupon) {
      return { ok: false, error: "قسيمة الخصم غير صالحة." };
    }
    const cpnValid = validateCouponForCourse({
      coupon: foundCoupon,
      courseId: course.id,
    });
    if (!cpnValid.ok) return { ok: false, error: cpnValid.error };
    couponRow = foundCoupon;
  }

  // Authoritative server-side price + coupon calculation (never trusts client amounts)
  const serverPriceCents = course.is_free ? 0 : course.price_cents;
  const totals = computeServerOrderTotals({
    priceCents: serverPriceCents,
    coupon: couponRow,
  });

  const orderNumber = `ITQ-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;

  if (totals.totalCents === 0) {
    const { data: orderIns, error: ordErr } = await admin
      .from("orders")
      .insert({
        order_number: orderNumber,
        user_id: ctx.effectiveUser.userId,
        course_id: course.id,
        coupon_id: couponRow?.id ?? null,
        payment_method_id: method.id,
        payment_provider: "free",
        idempotency_key: input.idempotencyKey,
        subtotal_cents: totals.subtotalCents,
        discount_cents: totals.discountCents,
        total_cents: 0,
        currency: course.currency,
        status: "created",
      })
      .select("id")
      .single();

    if (ordErr || !orderIns) {
      if (ordErr?.code === "23505") {
        const { data: raceOrder } = await admin
          .from("orders")
          .select("*")
          .eq("user_id", ctx.effectiveUser.userId)
          .eq("course_id", course.id)
          .in("status", ["created", "pending", "pending_review"])
          .is("deleted_at", null)
          .maybeSingle();
        if (raceOrder) {
          return {
            ok: true,
            data: {
              orderId: raceOrder.id,
              orderNumber: raceOrder.order_number,
              status: raceOrder.status,
              totalCents: raceOrder.total_cents,
              currency: raceOrder.currency,
              requiresReceipt: raceOrder.payment_provider === "manual",
              provider: raceOrder.payment_provider ?? "manual",
            },
            message: "لديك طلب مفتوح بالفعل لهذه الدورة وتم استرجاعه بأمان.",
          };
        }
      }
      return { ok: false, error: "تعذر إنشاء الطلب." };
    }

    await admin.from("payments").insert({
      order_id: orderIns.id,
      provider: "free",
      provider_payment_id: `free_${orderNumber}`,
      idempotency_key: `pay_${input.idempotencyKey}`,
      amount_cents: 0,
      currency: course.currency,
      status: "initiated",
    });

    const freeTransition = await applyVerifiedOrderTransition({
      orderId: orderIns.id,
      targetOrderStatus: "paid",
      targetPaymentStatus: "succeeded",
      actorId: ctx.realUser.userId,
      impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
      auditAction: "checkout_zero_total_paid",
    });
    if (!freeTransition.ok) {
      return { ok: false, error: freeTransition.error };
    }

    revalidateStudentCommerce(course.slug);
    return {
      ok: true,
      data: {
        orderId: orderIns.id,
        orderNumber,
        status: "paid",
        totalCents: 0,
        currency: course.currency,
        requiresReceipt: false,
        provider: "free",
      },
      message: "تم تأكيد اشتراكك وتفعيل الدورة بنجاح.",
    };
  }

  if (
    method.provider === "mock" &&
    !(await isMockPaymentRuntimeAllowed(admin))
  ) {
    return {
      ok: false,
      error: "بوابة الدفع التجريبية معطّلة نهائياً في بيئة الإنتاج.",
    };
  }

  const provider = getPaymentProvider(method.provider);
  if (!provider.isConfigured()) {
    return {
      ok: false,
      error: `وسيلة الدفع "${method.name_ar}" غير مهيأة حالياً؛ يُرجى اختيار وسيلة دفع يدوية أو تجريبية.`,
    };
  }

  const { data: orderIns, error: ordErr } = await admin
    .from("orders")
    .insert({
      order_number: orderNumber,
      user_id: ctx.effectiveUser.userId,
      course_id: course.id,
      coupon_id: couponRow?.id ?? null,
      payment_method_id: method.id,
      payment_provider: method.provider,
      idempotency_key: input.idempotencyKey,
      subtotal_cents: totals.subtotalCents,
      discount_cents: totals.discountCents,
      total_cents: totals.totalCents,
      currency: method.currency,
      status: "created",
    })
    .select("id")
    .single();

  if (ordErr || !orderIns) {
    if (ordErr?.code === "23505") {
      const { data: raceOrder } = await admin
        .from("orders")
        .select("*")
        .eq("user_id", ctx.effectiveUser.userId)
        .eq("course_id", course.id)
        .in("status", ["created", "pending", "pending_review"])
        .is("deleted_at", null)
        .maybeSingle();
      if (raceOrder) {
        return {
          ok: true,
          data: {
            orderId: raceOrder.id,
            orderNumber: raceOrder.order_number,
            status: raceOrder.status,
            totalCents: raceOrder.total_cents,
            currency: raceOrder.currency,
            requiresReceipt: raceOrder.payment_provider === "manual",
            provider: raceOrder.payment_provider ?? "manual",
          },
          message: "لديك طلب مفتوح بالفعل لهذه الدورة وتم استرجاعه بأمان.",
        };
      }
    }
    return { ok: false, error: "تعذر إنشاء الطلب في قاعدة البيانات." };
  }

  const checkoutRes = await provider.createCheckout({
    orderId: orderIns.id,
    orderNumber,
    amountCents: totals.totalCents,
    currency: method.currency,
    idempotencyKey: input.idempotencyKey,
    methodCode: method.code,
    userId: ctx.effectiveUser.userId,
    simulationOutcome: input.simulationOutcome,
  });

  if (!checkoutRes.ok) {
    await applyVerifiedOrderTransition({
      orderId: orderIns.id,
      targetOrderStatus: "failed",
      actorId: ctx.realUser.userId,
      reason: checkoutRes.error,
    });
    return { ok: false, error: checkoutRes.error };
  }

  await admin.from("payments").insert({
    order_id: orderIns.id,
    provider: method.provider,
    provider_order_id: checkoutRes.providerOrderId ?? null,
    provider_payment_id: checkoutRes.providerPaymentId || null,
    idempotency_key: `pay_${input.idempotencyKey}`,
    amount_cents: totals.totalCents,
    currency: method.currency,
    status: "initiated",
  });

  await applyVerifiedOrderTransition({
    orderId: orderIns.id,
    targetOrderStatus: checkoutRes.initialOrderStatus,
    targetPaymentStatus: checkoutRes.initialPaymentStatus,
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    providerPaymentId: checkoutRes.providerPaymentId,
    auditAction: `checkout_${method.provider}_${checkoutRes.initialOrderStatus}`,
  });

  revalidateStudentCommerce(course.slug);
  return {
    ok: true,
    data: {
      orderId: orderIns.id,
      orderNumber,
      status: checkoutRes.initialOrderStatus,
      totalCents: totals.totalCents,
      currency: method.currency,
      requiresReceipt: checkoutRes.requiresReceipt,
      provider: method.provider,
    },
    message: checkoutRes.requiresReceipt
      ? "تم إنشاء الطلب؛ يُرجى تحويل المبلغ ورفع صورة الإيصال."
      : checkoutRes.initialOrderStatus === "paid"
        ? "تم الدفع بنجاح وتفعيل الدورة!"
        : "تم تسجيل الطلب وبانتظار تأكيد الدفع.",
  };
}

export async function prepareReceiptUploadAction(rawInput: unknown): Promise<
  ActionResult<{
    receiptId: string;
    storagePath: string;
    signedUrl: string;
    token: string;
  }>
> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const rl = await consumeRateLimit({
    bucketKey: `receipt-upload:${ctx.effectiveUser.userId}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لرفع الإيصالات حالياً." };
  }

  const parsed = prepareReceiptUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الإيصال غير صالحة.",
    };
  }

  const decl = validateReceiptUploadDeclaration(
    parsed.data.mimeType,
    parsed.data.sizeBytes
  );
  if (!decl.valid) return { ok: false, error: decl.error };

  const admin = createSupabaseAdminClient();
  const { data: orderRow } = await admin
    .from("orders")
    .select("id, user_id, payment_method_id, status")
    .eq("id", parsed.data.orderId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!orderRow || orderRow.user_id !== ctx.effectiveUser.userId) {
    return { ok: false, error: "الطلب غير موجود." };
  }

  if (
    orderRow.status !== "pending" &&
    orderRow.status !== "failed" &&
    orderRow.status !== "created"
  ) {
    return {
      ok: false,
      error: "لا يمكن رفع إيصال لطلب في هذه الحالة الحالية.",
    };
  }

  // Purely random, non-guessable storage path (no user_id, order_id, or client filename)
  const storagePath = `receipts/${crypto.randomUUID()}-${crypto.randomBytes(8).toString("hex")}.${decl.extension}`;
  const safeDisplayFileName =
    parsed.data.fileName
      .replace(/[/\\]/g, "_")
      .replace(/[^\w.\-\u0600-\u06FF\s]/g, "_")
      .slice(0, 140) || `receipt.${decl.extension}`;

  const { data: receiptRow, error: insErr } = await admin
    .from("manual_payment_receipts")
    .insert({
      order_id: orderRow.id,
      user_id: ctx.effectiveUser.userId,
      payment_method_id: orderRow.payment_method_id,
      bucket: "payment-receipts",
      storage_path: storagePath,
      file_name: safeDisplayFileName,
      mime_type: parsed.data.mimeType.trim().toLowerCase(),
      size_bytes: parsed.data.sizeBytes,
      upload_status: "pending",
      review_status: "pending_review",
    })
    .select("id")
    .single();

  if (insErr || !receiptRow) {
    return { ok: false, error: "تعذر تجهيز سجل الإيصال." };
  }

  const { data: signed, error: signErr } = await admin.storage
    .from("payment-receipts")
    .createSignedUploadUrl(storagePath);

  if (signErr || !signed) {
    await admin
      .from("manual_payment_receipts")
      .delete()
      .eq("id", receiptRow.id);
    return { ok: false, error: "تعذر إنشاء رابط رفع الإيصال الآمن." };
  }

  return {
    ok: true,
    data: {
      receiptId: receiptRow.id,
      storagePath,
      signedUrl: signed.signedUrl,
      token: signed.token,
    },
    message: "رابط رفع الإيصال جاهز.",
  };
}

export async function finalizeReceiptUploadAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = finalizeReceiptUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "معرّف الإيصال غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: receipt } = await admin
    .from("manual_payment_receipts")
    .select("*")
    .eq("id", parsed.data.receiptId)
    .maybeSingle();

  if (!receipt || receipt.user_id !== ctx.effectiveUser.userId) {
    return { ok: false, error: "الإيصال غير موجود." };
  }

  const { data: parentOrder } = await admin
    .from("orders")
    .select("id, status")
    .eq("id", receipt.order_id)
    .is("deleted_at", null)
    .maybeSingle();

  if (
    !parentOrder ||
    (parentOrder.status !== "created" &&
      parentOrder.status !== "pending" &&
      parentOrder.status !== "failed")
  ) {
    await admin.storage.from("payment-receipts").remove([receipt.storage_path]);
    await admin
      .from("manual_payment_receipts")
      .update({ upload_status: "failed" })
      .eq("id", receipt.id);
    return {
      ok: false,
      error: "لا يمكن إرفاق إيصال لطلب مدفوع أو ملغى أو قيد المراجعة بالفعل.",
    };
  }

  const { data: signedRead } = await admin.storage
    .from("payment-receipts")
    .createSignedUrl(receipt.storage_path, 60);

  if (!signedRead?.signedUrl) {
    await admin
      .from("manual_payment_receipts")
      .update({ upload_status: "failed" })
      .eq("id", receipt.id);
    return { ok: false, error: "تعذر التحقق من ملف الإيصال المرفوع." };
  }

  let actualBytes = 0;
  let headerBytes = new Uint8Array(0);
  try {
    const res = await fetch(signedRead.signedUrl, {
      headers: { Range: "bytes=0-63" },
      cache: "no-store",
    });
    if (!res.ok) throw new Error("fetch failed");
    const buf = await res.arrayBuffer();
    headerBytes = new Uint8Array(buf);
    const cr = res.headers.get("content-range");
    const total = cr
      ? Number(cr.slice(cr.lastIndexOf("/") + 1))
      : buf.byteLength;
    actualBytes = Number.isFinite(total) && total > 0 ? total : buf.byteLength;
  } catch {
    await admin.storage.from("payment-receipts").remove([receipt.storage_path]);
    await admin
      .from("manual_payment_receipts")
      .update({ upload_status: "failed" })
      .eq("id", receipt.id);
    return { ok: false, error: "لم يُعثر على ملف الإيصال أو تعذر فحصه." };
  }

  const magicCheck = validateMediaHeaderBytes(headerBytes, receipt.mime_type);
  if (
    !magicCheck.valid ||
    actualBytes <= 0 ||
    actualBytes > RECEIPT_MAX_BYTES
  ) {
    await admin.storage.from("payment-receipts").remove([receipt.storage_path]);
    await admin
      .from("manual_payment_receipts")
      .update({ upload_status: "failed" })
      .eq("id", receipt.id);
    return {
      ok: false,
      error: !magicCheck.valid
        ? magicCheck.error
        : "حجم الإيصال الفعلي يتجاوز الحد المسموح (٥ ميجابايت).",
    };
  }

  await admin
    .from("manual_payment_receipts")
    .update({
      upload_status: "ready",
      review_status: "pending_review",
      sender_reference: parsed.data.senderReference || null,
      size_bytes: actualBytes,
    })
    .eq("id", receipt.id);

  const transitionRes = await applyVerifiedOrderTransition({
    orderId: receipt.order_id,
    targetOrderStatus: "pending_review",
    targetPaymentStatus: "pending_review",
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    auditAction: "receipt_submitted_pending_review",
  });

  if (!transitionRes.ok) {
    return { ok: false, error: transitionRes.error };
  }

  revalidateStudentCommerce();
  return {
    ok: true,
    data: null,
    message:
      "تم رفع الإيصال والتحقق منه بنجاح؛ طلبك الآن قيد المراجعة المالية.",
  };
}

export async function getMyReceiptPreviewUrlAction(
  receiptId: string
): Promise<ActionResult<{ signedUrl: string }>> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const valid = z.string().uuid().safeParse(receiptId);
  if (!valid.success) return { ok: false, error: "معرّف الإيصال غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: receipt } = await admin
    .from("manual_payment_receipts")
    .select("user_id, bucket, storage_path, upload_status")
    .eq("id", valid.data)
    .maybeSingle();

  if (
    !receipt ||
    receipt.user_id !== ctx.effectiveUser.userId ||
    receipt.upload_status !== "ready"
  ) {
    return { ok: false, error: "الإيصال غير موجود أو غير متاح للمعاينة." };
  }

  const { data: signed, error } = await admin.storage
    .from(receipt.bucket)
    .createSignedUrl(receipt.storage_path, 120);

  if (error || !signed?.signedUrl) {
    return { ok: false, error: "تعذر إنشاء رابط معاينة الإيصال." };
  }

  return {
    ok: true,
    data: { signedUrl: signed.signedUrl },
    message: "تم إنشاء رابط المعاينة المؤقت.",
  };
}

/**
 * Simulates a signed webhook callback for Mock orders so the full payment lifecycle
 * (success, failure, delayed webhook) is testable directly in UI & dev without external provider keys.
 */
export async function triggerMockOrderSimulationAction(rawInput: {
  orderId: string;
  eventType: "payment.succeeded" | "payment.failed";
}): Promise<ActionResult<{ status: string }>> {
  const gate = await assertOnlinePaymentsActionEnabled();
  if (!gate.ok) return { ok: false, error: gate.error };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = z
    .object({
      orderId: z.string().uuid(),
      eventType: z.enum(["payment.succeeded", "payment.failed"]),
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "بيانات المحاكاة غير صالحة." };

  const admin = createSupabaseAdminClient();
  if (!(await isMockPaymentRuntimeAllowed(admin))) {
    return { ok: false, error: "محاكاة الدفع معطّلة نهائياً في بيئة الإنتاج." };
  }

  const { data: order } = await admin
    .from("orders")
    .select("*")
    .eq("id", parsed.data.orderId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!order || order.user_id !== ctx.effectiveUser.userId) {
    return { ok: false, error: "الطلب غير موجود." };
  }
  if (order.payment_provider !== "mock") {
    return { ok: false, error: "هذا الطلب لا يستخدم بوابة المحاكاة." };
  }

  const provider = getPaymentProvider("mock");
  const eventId = `mock_evt_${crypto.randomUUID()}`;
  const rawBody = JSON.stringify({
    eventId,
    orderId: order.id,
    eventType: parsed.data.eventType,
    amountCents: order.total_cents,
  });
  const ts = Math.floor(Date.now() / 1000);
  const sig = signMockWebhookPayload(rawBody, ts);

  const verified = await provider.verifyWebhook({
    rawBody,
    headers: {
      "x-itqan-signature": sig,
      "x-itqan-timestamp": String(ts),
    },
  });
  if (!verified.ok) return { ok: false, error: verified.error };

  const payloadHash = crypto.createHash("sha256").update(rawBody).digest("hex");
  await admin.from("webhook_events").insert({
    provider: "mock",
    event_id: eventId,
    payload_hash: payloadHash,
  });

  const transition = provider.handleEvent(verified.event);
  const applied = await applyVerifiedOrderTransition({
    orderId: order.id,
    targetOrderStatus: transition.targetOrderStatus,
    targetPaymentStatus: transition.targetPaymentStatus,
    reason: transition.reason,
    actorId: ctx.realUser.userId,
    rawWebhookPayload: transition.rawPayload,
    auditAction: `mock_simulation_${parsed.data.eventType}`,
  });

  if (!applied.ok) return { ok: false, error: applied.error };

  revalidateStudentCommerce();
  return {
    ok: true,
    data: { status: applied.toStatus },
    message:
      applied.toStatus === "paid"
        ? "تمت محاكاة الدفع بنجاح وتفعيل اشتراكك."
        : "تم تسجيل فشل الدفع بالمحاكاة.",
  };
}

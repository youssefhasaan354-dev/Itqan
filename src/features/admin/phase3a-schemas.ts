import { z } from "zod";
import { validateManualMethodCompleteness } from "@/lib/payments/method-validation";
import { ORDER_STATUSES } from "@/lib/payments/state-machine";

export const paymentMethodFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    code: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, "رمز وسيلة الدفع مطلوب")
      .max(50)
      .regex(
        /^[a-z0-9_-]+$/,
        "يُسمح بالحروف الإنجليزية الصغيرة والأرقام والشرطات فقط"
      ),
    provider: z
      .enum(["manual", "mock", "paymob", "stripe", "free"])
      .default("manual"),
    nameAr: z.string().trim().min(2, "الاسم بالعربية مطلوب").max(120),
    nameEn: z.string().trim().min(2, "الاسم بالإنجليزية مطلوب").max(120),
    instructionsAr: z.string().trim().max(2000).optional().default(""),
    accountIdentifier: z.string().trim().max(200).optional().default(""),
    currency: z.string().trim().toUpperCase().min(3).max(6).default("EGP"),
    requiresReceipt: z.boolean().default(true),
    isEnabled: z.boolean().default(true),
    sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  })
  .superRefine((d, ctx) => {
    const check = validateManualMethodCompleteness({
      provider: d.provider,
      isEnabled: d.isEnabled,
      instructionsAr: d.instructionsAr,
      accountIdentifier: d.accountIdentifier,
    });
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error,
        path: ["isEnabled"],
      });
    }
  });

export const reviewManualReceiptSchema = z
  .object({
    receiptId: z.string().uuid("معرّف الإيصال غير صالح"),
    decision: z.enum(["approved", "rejected"]),
    reason: z.string().trim().max(500).optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (d.decision === "rejected" && d.reason.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "يجب إدخال سبب واضح عند رفض الإيصال.",
        path: ["reason"],
      });
    }
  });

export const orderTransitionActionSchema = z
  .object({
    orderId: z.string().uuid("معرّف الطلب غير صالح"),
    orderStatus: z.enum(ORDER_STATUSES),
    paymentStatus: z
      .enum([
        "initiated",
        "pending_review",
        "succeeded",
        "failed",
        "refunded",
        "partially_refunded",
      ])
      .optional(),
    refundAmountCents: z.coerce.number().int().min(0).optional(),
    refundReason: z.string().trim().max(500).optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (
      (d.orderStatus === "refunded" ||
        d.orderStatus === "partially_refunded") &&
      d.refundReason.trim().length < 3
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "يجب إدخال سبب الاسترداد لتوثيقه.",
        path: ["refundReason"],
      });
    }
    if (
      d.orderStatus === "partially_refunded" &&
      (!d.refundAmountCents || d.refundAmountCents <= 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "أدخل مبلغ الاسترداد الجزئي بالقروش.",
        path: ["refundAmountCents"],
      });
    }
  });

export const createCheckoutSchema = z.object({
  courseId: z.string().uuid("معرّف الدورة غير صالح"),
  paymentMethodId: z.string().uuid("يرجى اختيار وسيلة الدفع"),
  couponCode: z.string().trim().max(40).optional().default(""),
  idempotencyKey: z.string().trim().min(8).max(120),
  simulationOutcome: z
    .enum(["success", "failure", "pending", "delayed_webhook"])
    .optional()
    .default("pending"),
});

export const prepareReceiptUploadSchema = z.object({
  orderId: z.string().uuid("معرّف الطلب غير صالح"),
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(3).max(80),
  sizeBytes: z.coerce.number().int().positive(),
});

export const finalizeReceiptUploadSchema = z.object({
  receiptId: z.string().uuid("معرّف الإيصال غير صالح"),
  senderReference: z.string().trim().max(120).optional().default(""),
});

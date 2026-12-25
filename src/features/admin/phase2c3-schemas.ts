import { z } from "zod";
import { contentStatusSchema } from "@/features/admin/content-schemas";

export const bulkIdsSchema = z.object({
  ids: z
    .array(z.string().uuid())
    .min(1, "يرجى تحديد عنصر واحد على الأقل")
    .max(100),
});

export const couponFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .min(3, "رمز القسيمة يجب أن يكون ٣ أحرف على الأقل")
      .max(40, "رمز القسيمة طويل جداً")
      .regex(
        /^[A-Z0-9_-]+$/,
        "يُسمح بالحروف الإنجليزية الكبيرة والأرقام والشرطات فقط"
      ),
    discountType: z.enum(["percent", "fixed"]).default("percent"),
    discountValue: z.coerce
      .number()
      .int()
      .min(1, "قيمة الخصم يجب أن تكون موجبة"),
    maxUses: z.coerce
      .number()
      .int()
      .min(1)
      .max(1000000)
      .nullable()
      .optional()
      .default(null),
    validFrom: z.string().trim().nullable().optional().default(null),
    validUntil: z.string().trim().nullable().optional().default(null),
    courseId: z.string().uuid().nullable().optional().default(null),
    isActive: z.boolean().default(true),
  })
  .superRefine((d, ctx) => {
    if (d.discountType === "percent" && d.discountValue > 100) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "نسبة الخصم المئوية يجب ألا تتجاوز ١٠٠٪.",
        path: ["discountValue"],
      });
    }
    if (d.validFrom && d.validUntil) {
      const fromMs = Date.parse(d.validFrom);
      const untilMs = Date.parse(d.validUntil);
      if (
        !Number.isNaN(fromMs) &&
        !Number.isNaN(untilMs) &&
        untilMs <= fromMs
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "تاريخ الانتهاء يجب أن يكون بعد تاريخ البدء.",
          path: ["validUntil"],
        });
      }
    }
  });

export const updateOrderPaymentSchema = z
  .object({
    orderId: z.string().uuid("معرّف الطلب غير صالح"),
    orderStatus: z.enum(["pending", "paid", "failed", "refunded", "cancelled"]),
    paymentStatus: z
      .enum(["initiated", "succeeded", "failed", "refunded"])
      .optional(),
    refundReason: z.string().trim().max(500).optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (
      (d.orderStatus === "refunded" || d.paymentStatus === "refunded") &&
      d.refundReason.trim().length < 3
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "يرجى إدخال سبب الاسترداد لتوثيقه في سجل التدقيق.",
        path: ["refundReason"],
      });
    }
  });

export const manualEnrollmentSchema = z.object({
  userId: z.string().uuid("يرجى اختيار الطالب"),
  courseId: z.string().uuid("يرجى اختيار الدورة"),
  expiresAt: z.string().trim().nullable().optional().default(null),
  grantReason: z
    .string()
    .trim()
    .min(3, "سبب المنح اليدوي مطلوب لتوثيق المراجعة")
    .max(400),
});

export const updateEnrollmentStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["active", "revoked", "expired"]),
  reason: z.string().trim().max(400).optional().default(""),
});

export const contactUpdateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["new", "in_progress", "resolved", "archived"]),
  replyStatus: z.enum(["pending", "replied", "closed"]),
  assignedTo: z.string().uuid().nullable().optional().default(null),
  adminNotes: z.string().trim().max(4000).optional().default(""),
});

export const announcementFormSchema = z.object({
  id: z.string().uuid().optional(),
  titleAr: z.string().trim().min(2, "عنوان الإعلان مطلوب").max(180),
  bodyAr: z.string().trim().min(4, "نص الإعلان مطلوب").max(3000),
  targetRoleId: z.string().uuid().nullable().optional().default(null),
  isBanner: z.boolean().default(true),
  startsAt: z.string().trim().nullable().optional().default(null),
  endsAt: z.string().trim().nullable().optional().default(null),
  status: contentStatusSchema.default("draft"),
});

export const sendNotificationSchema = z.object({
  userId: z.string().uuid("يرجى اختيار المستخدم المستهدف"),
  titleAr: z.string().trim().min(2, "عنوان الإشعار مطلوب").max(150),
  bodyAr: z.string().trim().min(2, "نص الإشعار مطلوب").max(1500),
  actionUrl: z.string().trim().max(300).optional().default(""),
  category: z.string().trim().min(2).max(40).default("system"),
});

export const emailTemplateVersionSchema = z.object({
  id: z.string().uuid().optional(),
  templateKey: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "مفتاح القالب مطلوب")
    .max(80)
    .regex(
      /^[a-z0-9_.-]+$/,
      "يُسمح بالحروف الإنجليزية الصغيرة والأرقام والنقاط والشرطة السفلية فقط"
    ),
  subjectAr: z.string().trim().min(2, "عنوان الرسالة مطلوب").max(200),
  bodyHtml: z.string().trim().min(5, "محتوى القالب مطلوب").max(50000),
  variables: z.array(z.string().trim().min(1).max(50)).max(30).default([]),
  descriptionAr: z.string().trim().max(400).optional().default(""),
  noteAr: z.string().trim().max(240).optional().default(""),
});

export const pricingPlanFormSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "المعرّف البرمجي للباقة مطلوب")
    .max(80)
    .regex(
      /^[a-z0-9-]+$/,
      "يُسمح بالحروف الإنجليزية الصغيرة والأرقام والشرطة فقط"
    ),
  nameAr: z.string().trim().min(2, "اسم الباقة بالعربية مطلوب").max(160),
  descriptionAr: z.string().trim().max(1000).optional().default(""),
  priceCents: z.coerce
    .number()
    .int()
    .min(0, "السعر يجب أن يكون صفراً أو موجباً")
    .max(100_000_000),
  currency: z.string().trim().toUpperCase().min(3).max(5).default("EGP"),
  billingPeriod: z.enum(["one_time", "monthly", "yearly"]).default("monthly"),
  features: z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  includedCourseIds: z.array(z.string().uuid()).max(50).default([]),
  isHighlighted: z.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
  status: contentStatusSchema.default("draft"),
});

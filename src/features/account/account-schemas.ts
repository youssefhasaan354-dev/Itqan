import { z } from "zod";

export const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "الاسم الكامل يجب ألا يقل عن حرفين")
    .max(80, "الاسم طويل جداً"),
  dailyGoalMinutes: z.coerce
    .number()
    .int()
    .min(5, "الحد الأدنى للهدف اليومي ٥ دقائق")
    .max(240, "الحد الأقصى للهدف اليومي ٢٤٠ دقيقة"),
  preferredReciterId: z.string().uuid().nullable(),
  hideNameOnCertificates: z.boolean(),
  emailOptInReminders: z.boolean().optional(),
});

export const accountDeletionRequestSchema = z.object({
  reason: z.string().trim().max(600, "السبب طويل جداً").default(""),
  retentionAcknowledged: z.literal(true, {
    errorMap: () => ({
      message:
        "يجب الإقرار بالاطلاع على سياسة الحذف والاحتفاظ بالسجلات المالية.",
    }),
  }),
});

export const contactMessageSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "الاسم مطلوب (حرفان على الأقل)")
    .max(80, "الاسم طويل جداً"),
  email: z.string().trim().email("يُرجى إدخال بريد إلكتروني صحيح").max(120),
  phone: z
    .string()
    .trim()
    .max(25, "رقم الهاتف طويل جداً")
    .optional()
    .default(""),
  subject: z
    .string()
    .trim()
    .min(3, "موضوع الرسالة مطلوب (٣ أحرف فأكثر)")
    .max(120, "الموضوع طويل جداً"),
  message: z
    .string()
    .trim()
    .min(10, "نص الرسالة قصير جداً (١٠ أحرف على الأقل)")
    .max(2000, "نص الرسالة طويل جداً"),
  website: z.string().max(200).optional().default(""), // honeypot
  renderedAtMs: z.coerce.number().optional().default(0),
});

import { z } from "zod";

const currentYear = new Date().getUTCFullYear();

export const birthYearSchema = z.object({
  birthYear: z.coerce
    .number()
    .int("سنة الميلاد يجب أن تكون عدداً صحيحاً")
    .min(1920, "سنة الميلاد غير صالحة")
    .max(currentYear, "سنة الميلاد لا يمكن أن تكون في المستقبل"),
});

export const guardianConsentRequestSchema = z.object({
  guardianName: z
    .string()
    .trim()
    .min(3, "اسم ولي الأمر الكامل مطلوب (٣ أحرف فأكثر)")
    .max(120),
  guardianRelation: z
    .string()
    .trim()
    .min(2, "صلة القرابة مطلوبة (مثل: الأب، الأم، الولي)")
    .max(60),
  guardianContact: z
    .string()
    .trim()
    .min(6, "رقم هاتف أو بريد ولي الأمر مطلوب")
    .max(120),
});

export const reviewGuardianConsentSchema = z.object({
  consentId: z.string().uuid("معرّف الموافقة غير صالح"),
  decision: z.enum(["approved", "rejected"]),
  adminNotes: z.string().trim().max(500).optional().default(""),
});

export const createHifzAssignmentSchema = z
  .object({
    studentId: z.string().uuid("يرجى اختيار الطالب"),
    courseId: z.string().uuid().nullable().optional().default(null),
    assignmentType: z.enum(["hifz", "murajaah"]).default("hifz"),
    fromSurah: z.coerce.number().int().min(1).max(114),
    fromAyah: z.coerce.number().int().min(1).max(286),
    toSurah: z.coerce.number().int().min(1).max(114),
    toAyah: z.coerce.number().int().min(1).max(286),
    dueDate: z
      .string()
      .trim()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        "تاريخ الاستحقاق يجب أن يكون بصيغة YYYY-MM-DD"
      )
      .nullable()
      .optional()
      .default(null),
    nextReviewDate: z
      .string()
      .trim()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        "تاريخ المراجعة يجب أن يكون بصيغة YYYY-MM-DD"
      )
      .nullable()
      .optional()
      .default(null),
    teacherNotes: z.string().trim().max(1500).optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (d.toSurah < d.fromSurah) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toSurah"],
        message: "سورة النهاية يجب أن تكون بعد سورة البداية أو مساوية لها.",
      });
    } else if (d.toSurah === d.fromSurah && d.toAyah < d.fromAyah) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["toAyah"],
        message: "رقم آية النهاية يجب أن يكون أكبر من أو يساوي آية البداية.",
      });
    }
  });

export const reviewRecitationSchema = z.object({
  submissionId: z.string().uuid("معرّف التسليم غير صالح"),
  grade: z.enum(["excellent", "very_good", "needs_review", "repeat"]),
  teacherFeedback: z.string().trim().max(3000).optional().default(""),
  overrideNextReviewDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "صيغة تاريخ المراجعة غير صالحة")
    .nullable()
    .optional()
    .default(null),
});

export const addTimestampNoteSchema = z.object({
  submissionId: z.string().uuid("معرّف التسليم غير صالح"),
  timestampSec: z.coerce
    .number()
    .int()
    .min(0)
    .max(300, "الوقت المحدد يتجاوز الحد الأقصى للتسجيل (٣٠٠ ثانية)"),
  ayahNumber: z.coerce.number().int().min(1).max(286).nullable().default(null),
  text: z.string().trim().min(1, "نص الملاحظة مطلوب").max(1000),
});

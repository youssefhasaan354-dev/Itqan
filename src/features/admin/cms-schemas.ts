import { z } from "zod";
import { contentStatusSchema } from "@/features/admin/content-schemas";
import {
  MEETING_PROVIDER_IDS,
  getMeetingProvider,
} from "@/lib/meetings/provider";
import { ayahRefsArraySchema } from "@/lib/quran/refs";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const BLOG_CATEGORIES = [
  "general",
  "tajweed",
  "hifz",
  "tafsir",
  "announcements",
] as const;

export const postFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, "المعرّف المختصر للمقال مطلوب")
      .max(120, "المعرّف المختصر طويل جداً")
      .regex(SLUG_RE, "يُسمح بالحروف الإنجليزية الصغيرة والأرقام والشرطات فقط"),
    titleAr: z
      .string()
      .trim()
      .min(3, "عنوان المقال مطلوب")
      .max(180, "عنوان المقال طويل جداً"),
    excerptAr: z.string().trim().max(500).optional().default(""),
    bodyHtml: z
      .string()
      .trim()
      .min(10, "محتوى المقال قصير جداً")
      .max(50000, "محتوى المقال تجاوز الحد الأقصى"),
    ayahRefs: ayahRefsArraySchema.default([]),
    coverMediaId: z.string().uuid().nullable().default(null),
    category: z
      .string()
      .trim()
      .min(2, "التصنيف مطلوب")
      .max(50)
      .default("general"),
    tags: z
      .array(z.string().trim().min(1).max(40))
      .max(20, "الحد الأقصى ٢٠ وسماً")
      .default([]),
    seoTitleAr: z.string().trim().max(160).optional().default(""),
    seoDescriptionAr: z.string().trim().max(320).optional().default(""),
    status: contentStatusSchema.default("draft"),
    publishedAt: z.string().trim().nullable().optional().default(null),
  })
  .superRefine((data, ctx) => {
    if (data.status === "scheduled") {
      if (!data.publishedAt || Number.isNaN(Date.parse(data.publishedAt))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "يرجى تحديد تاريخ ووقت النشر للمقال المجدول.",
          path: ["publishedAt"],
        });
      }
    }
  });

export type PostFormInput = z.infer<typeof postFormSchema>;

export const faqFormSchema = z.object({
  id: z.string().uuid().optional(),
  questionAr: z
    .string()
    .trim()
    .min(5, "نص السؤال مطلوب")
    .max(300, "نص السؤال طويل جداً"),
  answerAr: z
    .string()
    .trim()
    .min(5, "نص الإجابة مطلوب")
    .max(5000, "نص الإجابة طويل جداً"),
  category: z.string().trim().min(2).max(60).default("general"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  status: contentStatusSchema.default("draft"),
});

export type FaqFormInput = z.infer<typeof faqFormSchema>;

export const testimonialApprovalSchema = z.enum([
  "pending",
  "approved",
  "rejected",
]);

export const testimonialFormSchema = z.object({
  id: z.string().uuid().optional(),
  authorNameAr: z.string().trim().min(2, "اسم صاحب الشهادة مطلوب").max(120),
  authorRoleAr: z.string().trim().max(120).optional().default(""),
  quoteAr: z
    .string()
    .trim()
    .min(10, "نص الرأي مطلوب")
    .max(1500, "نص الرأي طويل جداً"),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  avatarMediaId: z.string().uuid().nullable().default(null),
  courseId: z.string().uuid().nullable().default(null),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  status: contentStatusSchema.default("draft"),
  approvalStatus: testimonialApprovalSchema.default("pending"),
});

export type TestimonialFormInput = z.infer<typeof testimonialFormSchema>;

export const legalPageKeySchema = z.enum(["privacy", "terms"]);

export const legalPageFormSchema = z.object({
  pageKey: legalPageKeySchema,
  titleAr: z.string().trim().min(2, "عنوان الصفحة مطلوب").max(160),
  bodyHtml: z
    .string()
    .trim()
    .min(10, "محتوى الصفحة القانونية قصير جداً")
    .max(80000),
  seoTitleAr: z.string().trim().max(160).optional().default(""),
  seoDescriptionAr: z.string().trim().max(320).optional().default(""),
  status: contentStatusSchema.default("published"),
  noteAr: z.string().trim().max(240).optional().default(""),
});

export type LegalPageFormInput = z.infer<typeof legalPageFormSchema>;

export const homeSectionKeySchema = z.enum([
  "about",
  "what_you_study",
  "how_it_works",
  "final_cta",
]);

export const homeSectionCardSchema = z.object({
  titleAr: z.string().trim().min(2, "العنوان الفرعي مطلوب").max(160),
  descriptionAr: z.string().trim().min(5, "الوصف مطلوب").max(600),
});

export const homeSectionFormSchema = z
  .object({
    sectionKey: homeSectionKeySchema,
    eyebrowAr: z.string().trim().max(80).optional().default(""),
    titleAr: z.string().trim().min(2, "العنوان مطلوب").max(180),
    subtitleOrBodyAr: z.string().trim().min(5, "النص مطلوب").max(2000),
    items: z.array(homeSectionCardSchema).max(6).optional().default([]),
    ctaLabelAr: z.string().trim().max(80).optional().default(""),
    ctaHref: z.string().trim().max(120).optional().default(""),
    secondaryLabelAr: z.string().trim().max(80).optional().default(""),
    secondaryHref: z.string().trim().max(120).optional().default(""),
    status: contentStatusSchema.default("published"),
    reviewedConfirmed: z.boolean().default(false),
    reviewedBy: z.string().trim().max(120).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.status === "published") {
      if (!data.reviewedConfirmed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reviewedConfirmed"],
          message:
            "يجب تأكيد مراجعة نص القسم قبل النشر على الصفحة الرئيسية (reviewed by).",
        });
      }
      if (data.reviewedBy.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reviewedBy"],
          message: "يرجى كتابة اسم المراجع قبل نشر القسم.",
        });
      }
    }
  });

export type HomeSectionFormInput = z.infer<typeof homeSectionFormSchema>;

export const aboutPageFormSchema = z
  .object({
    titleAr: z.string().trim().min(2, "العنوان مطلوب").max(180),
    bodyAr: z.string().trim().min(5, "المحتوى مطلوب").max(4000),
    items: z.array(homeSectionCardSchema).max(8).optional().default([]),
    status: contentStatusSchema.default("draft"),
    reviewedConfirmed: z.boolean().default(false),
    reviewedBy: z.string().trim().max(120).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (data.status === "published") {
      if (!data.reviewedConfirmed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reviewedConfirmed"],
          message: "يجب تأكيد مراجعة نص الصفحة قبل النشر.",
        });
      }
      if (data.reviewedBy.trim().length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reviewedBy"],
          message: "يرجى كتابة اسم المراجع قبل نشر الصفحة.",
        });
      }
    }
  });

export const sessionStatusSchema = z.enum([
  "scheduled",
  "live",
  "completed",
  "cancelled",
]);

export const liveSessionFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    courseId: z.string().uuid().nullable().default(null),
    teacherId: z.string().uuid("يرجى اختيار المعلم"),
    titleAr: z.string().trim().min(3, "عنوان الحلقة المباشرة مطلوب").max(180),
    descriptionAr: z.string().trim().max(2000).optional().default(""),
    startsAt: z.string().trim().min(1, "وقت البدء مطلوب"),
    endsAt: z.string().trim().min(1, "وقت الانتهاء مطلوب"),
    maxCapacity: z.coerce
      .number()
      .int()
      .min(1, "السعة يجب أن تكون ١ على الأقل")
      .max(10000)
      .nullable()
      .optional()
      .default(null),
    meetingProvider: z.enum(MEETING_PROVIDER_IDS).default("external_link"),
    meetingUrl: z.string().trim().max(1000).optional().default(""),
    recordingMediaId: z.string().uuid().nullable().default(null),
    recordingUrl: z.string().trim().max(1000).optional().default(""),
    isPublicPreview: z.boolean().default(false),
    status: sessionStatusSchema.default("scheduled"),
  })
  .superRefine((data, ctx) => {
    const startMs = Date.parse(data.startsAt);
    const endMs = Date.parse(data.endsAt);
    if (Number.isNaN(startMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "تاريخ البدء غير صالح.",
        path: ["startsAt"],
      });
    }
    if (Number.isNaN(endMs)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "تاريخ الانتهاء غير صالح.",
        path: ["endsAt"],
      });
    }
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs <= startMs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "يجب أن يكون وقت الانتهاء بعد وقت البدء.",
        path: ["endsAt"],
      });
    }

    if (
      data.status !== "cancelled" &&
      (data.meetingUrl || data.status === "scheduled" || data.status === "live")
    ) {
      const provider = getMeetingProvider(data.meetingProvider);
      const check = provider.validateJoinUrl(data.meetingUrl);
      if (!check.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: check.error,
          path: ["meetingUrl"],
        });
      }
    }

    if (data.recordingUrl) {
      try {
        const u = new URL(data.recordingUrl);
        if (u.protocol !== "https:") {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "رابط التسجيل يجب أن يبدأ بـ https://.",
            path: ["recordingUrl"],
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "رابط التسجيل غير صالح.",
          path: ["recordingUrl"],
        });
      }
    }
  });

export type LiveSessionFormInput = z.infer<typeof liveSessionFormSchema>;

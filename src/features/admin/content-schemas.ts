import { z } from "zod";
import { normalizeExternalLink } from "@/lib/links/external-links";
import { normalizeYouTubeSource } from "@/lib/media/youtube";
import { ayahRefsArraySchema } from "@/lib/quran/refs";

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const contentStatusSchema = z.enum([
  "draft",
  "published",
  "scheduled",
  "archived",
]);

export type ContentStatusValue = z.infer<typeof contentStatusSchema>;

export const trackFormSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف (Slug) مطلوب")
    .max(80, "المعرّف طويل جداً")
    .regex(SLUG_REGEX, "المعرّف يقبل حروفاً إنجليزية صغيرة وأرقاماً وشرطة - فقط"),
  titleAr: z
    .string()
    .trim()
    .min(2, "عنوان المسار مطلوب")
    .max(120, "عنوان المسار طويل جداً"),
  subtitleAr: z.string().trim().max(240).optional().default(""),
  descriptionAr: z.string().trim().max(2000).optional().default(""),
  iconName: z
    .enum([
      "BookOpen",
      "AudioLines",
      "Mic",
      "BookmarkCheck",
      "Sparkles",
      "ScrollText",
      "GraduationCap",
      "Layers",
    ])
    .default("BookOpen"),
  accentToken: z.enum(["emerald", "gold"]).default("emerald"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  status: contentStatusSchema.default("draft"),
  requiresScholarReview: z.boolean().default(false),
});

export type TrackFormInput = z.infer<typeof trackFormSchema>;

export const courseFormSchema = z.object({
  id: z.string().uuid().optional(),
  trackId: z.string().uuid("يرجى اختيار المسار"),
  teacherId: z.string().uuid("يرجى اختيار المعلم المسؤول"),
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف (Slug) مطلوب")
    .max(100)
    .regex(SLUG_REGEX, "المعرّف يقبل حروفاً إنجليزية صغيرة وأرقاماً وشرطة - فقط"),
  titleAr: z.string().trim().min(2, "عنوان الدورة مطلوب").max(150),
  subtitleAr: z.string().trim().max(240).optional().default(""),
  descriptionHtml: z.string().trim().max(15000).optional().default(""),
  level: z.enum(["beginner", "intermediate", "advanced", "all"]).default("all"),
  priceCents: z.coerce.number().int().min(0).max(10_000_000).default(0),
  currency: z.string().trim().min(3).max(6).default("EGP"),
  isFree: z.boolean().default(true),
  thumbnailMediaId: z.string().uuid().nullable().default(null),
  estimatedHours: z.coerce.number().min(0).max(1000).default(0),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  status: contentStatusSchema.default("draft"),
  isFeatured: z.boolean().default(false),
  videoOpenMode: z
    .enum(["embed", "external"])
    .nullable()
    .optional()
    .default(null),
});

export type CourseFormInput = z.infer<typeof courseFormSchema>;

export const moduleFormSchema = z.object({
  id: z.string().uuid().optional(),
  courseId: z.string().uuid("معرّف الدورة غير صالح"),
  titleAr: z.string().trim().min(2, "عنوان الوحدة مطلوب").max(150),
  descriptionAr: z.string().trim().max(1000).optional().default(""),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export type ModuleFormInput = z.infer<typeof moduleFormSchema>;

const optionalYouTubeSourceSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    if (!val) return "";
    const parsed = normalizeYouTubeSource(val);
    if (!parsed.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: parsed.error,
      });
      return z.NEVER;
    }
    return parsed.data.canonicalWatchUrl;
  });

const optionalExternalLinkSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    if (!val) return "";
    const parsed = normalizeExternalLink(val);
    if (!parsed.ok) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: parsed.error,
      });
      return z.NEVER;
    }
    return parsed.data.url;
  });

export const lessonResourceFormSchema = z.object({
  lessonId: z.string().uuid("معرّف الدرس غير صالح"),
  titleAr: z.string().trim().min(2, "عنوان المورد مطلوب").max(160),
  externalUrl: z
    .string()
    .trim()
    .min(1, "الرابط الخارجي مطلوب")
    .transform((val, ctx) => {
      const parsed = normalizeExternalLink(val);
      if (!parsed.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: parsed.error,
        });
        return z.NEVER;
      }
      return parsed.data;
    }),
  resourceKind: z
    .enum(["video", "audio", "document", "meeting", "group", "link"])
    .default("link"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const lessonFormSchema = z.object({
  id: z.string().uuid().optional(),
  courseId: z.string().uuid("معرّف الدورة غير صالح"),
  moduleId: z.string().uuid("معرّف الوحدة غير صالح"),
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف (Slug) مطلوب")
    .max(100)
    .regex(SLUG_REGEX, "المعرّف يقبل حروفاً إنجليزية صغيرة وأرقاماً وشرطة - فقط"),
  titleAr: z.string().trim().min(2, "عنوان الدرس مطلوب").max(160),
  descriptionAr: z.string().trim().max(1000).optional().default(""),
  lessonType: z.enum(["video", "audio", "article", "quiz"]).default("video"),
  contentHtml: z.string().trim().max(30000).optional().default(""),
  externalVideoUrl: optionalYouTubeSourceSchema.default(""),
  externalAudioUrl: optionalExternalLinkSchema.default(""),
  audioMediaId: z.string().uuid().nullable().default(null),
  durationSeconds: z.coerce.number().int().min(0).max(86400).default(0),
  isFreePreview: z.boolean().default(false),
  ayahRefs: ayahRefsArraySchema.optional().default([]),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  status: contentStatusSchema.default("draft"),
});

export type LessonFormInput = z.infer<typeof lessonFormSchema>;

export const changeContentStatusSchema = z.object({
  entity: z.enum(["tracks", "courses", "lessons"]),
  id: z.string().uuid(),
  status: contentStatusSchema,
});

export const reorderContentItemsSchema = z.object({
  entity: z.enum(["tracks", "courses", "modules", "lessons"]),
  orderedIds: z.array(z.string().uuid()).min(1).max(200),
});

export const prepareMediaUploadSchema = z.object({
  bucket: z.enum(["public-assets", "lesson-media"]),
  fileName: z.string().trim().min(1, "اسم الملف مطلوب").max(180),
  mimeType: z.string().trim().min(3).max(120),
  sizeBytes: z.number().int().positive("حجم الملف يجب أن يكون أكبر من صفر"),
  folderPath: z
    .string()
    .trim()
    .max(120)
    .regex(/^\/[a-zA-Z0-9/_-]*$/, "مسار المجلد غير صالح")
    .default("/"),
  altTextAr: z.string().trim().max(160).optional().default(""),
  tags: z
    .array(z.string().trim().min(1).max(32))
    .max(12)
    .optional()
    .default([]),
});

export const finalizeMediaUploadSchema = z.object({
  mediaId: z.string().uuid("معرّف الوسيط غير صالح"),
});

export const deleteMediaAssetSchema = z.object({
  mediaId: z.string().uuid("معرّف الوسيط غير صالح"),
});

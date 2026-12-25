import { z } from "zod";
import { SLUG_REGEX, contentStatusSchema } from "./content-schemas";

export const reciterFormSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف مطلوب")
    .max(90)
    .regex(SLUG_REGEX, "حروف إنجليزية صغيرة وأرقام وشرطة - فقط"),
  nameAr: z.string().trim().min(2, "اسم القارئ بالعربية مطلوب").max(120),
  nameEn: z.string().trim().max(120).optional().default(""),
  styleAr: z.string().trim().min(2, "أسلوب التلاوة مطلوب").max(80),
  bioAr: z.string().trim().max(1200).optional().default(""),
  photoPath: z.string().trim().max(300).nullable().optional().default(null),
  sourceProvider: z.string().trim().min(2).max(60).default("platform"),
  sourceId: z.string().trim().min(1).max(120).default("custom"),
  audioBaseUrl: z
    .string()
    .trim()
    .min(8)
    .max(300)
    .default("https://verses.quran.com"),
  supportsWordSync: z.boolean().default(false),
  isActive: z.boolean().default(true),
  status: contentStatusSchema.default("draft"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const recitationSetFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    reciterId: z.string().uuid("يرجى اختيار القارئ"),
    riwayaId: z.string().uuid("يرجى اختيار الرواية"),
    editionId: z.string().uuid().nullable().optional().default(null),
    titleAr: z.string().trim().min(2, "عنوان المصحف المرتل مطلوب").max(160),
    style: z.enum(["murattal", "mujawwad", "muallim"]).default("murattal"),
    granularity: z.enum(["ayah_files", "surah_files"]).default("ayah_files"),
    storageProvider: z
      .enum(["supabase", "r2", "bunny", "external_cdn"])
      .default("supabase"),
    storagePrefix: z
      .string()
      .trim()
      .min(2, "بادئة مسار التخزين مطلوبة")
      .max(160)
      .regex(/^[a-z0-9/_-]+$/i, "بادئة التخزين تقبل حروفاً وأرقاماً و / - _ فقط"),
    rightsSourceText: z.string().trim().max(600).optional().default(""),
    offlineAllowed: z.boolean().optional().default(false),
    displayOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
    status: contentStatusSchema.default("draft"),
  })
  .superRefine((d, ctx) => {
    if (d.status === "published" && d.rightsSourceText.trim().length < 5) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rightsSourceText"],
        message:
          "يجب تعبئة بيان الحقوق والمصدر الصوتي (٥ أحرف فأكثر) قبل نشر مجموعة التلاوة.",
      });
    }
  });

export const prepareAudioUploadSchema = z.object({
  setId: z.string().uuid(),
  fileName: z.string().trim().min(5).max(160),
  mimeType: z
    .string()
    .trim()
    .refine(
      (m) => m.startsWith("audio/"),
      "نوع الملف المسموح هو الملفات الصوتية فقط"
    ),
  sizeBytes: z.coerce
    .number()
    .int()
    .min(64)
    .max(209_715_200, "الحد الأقصى للملف الصوتي ٢٠٠ ميجابايت"),
});

export const finalizeAudioUploadSchema = z.object({
  setId: z.string().uuid(),
  surahNumber: z.coerce.number().int().min(1).max(114),
  ayahNumber: z.coerce.number().int().min(1).max(300).nullable(),
  storagePath: z.string().trim().min(4).max(300),
  durationMs: z.coerce
    .number()
    .int()
    .min(0)
    .max(86_400_000)
    .nullable()
    .optional(),
  sizeBytes: z.coerce.number().int().min(64).max(209_715_200),
  checksumSha256: z.string().trim().max(128).nullable().optional(),
});

export const uploadTimingsSchema = z.object({
  fileId: z.string().uuid(),
  timingsJson: z.string().trim().min(2).max(2_000_000),
});

import { z } from "zod";
import { SLUG_REGEX, contentStatusSchema } from "./content-schemas";

export const riwayaFormSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف مطلوب")
    .max(80)
    .regex(SLUG_REGEX, "حروف إنجليزية صغيرة وأرقام وشرطة - فقط"),
  nameAr: z.string().trim().min(2, "الاسم بالعربية مطلوب").max(120),
  nameEn: z.string().trim().min(2, "الاسم بالإنجليزية مطلوب").max(120),
  imamAr: z.string().trim().min(2, "اسم الإمام مطلوب").max(120),
  rawiAr: z.string().trim().min(2, "اسم الراوي مطلوب").max(120),
  ayahCountSystem: z.string().trim().min(2, "نظام العدّ مطلوب").max(60),
  descriptionAr: z.string().trim().max(1000).optional().default(""),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
  status: contentStatusSchema.default("draft"),
});

export const mushafEditionFormSchema = z.object({
  id: z.string().uuid().optional(),
  riwayaId: z.string().uuid("يرجى اختيار الرواية"),
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف مطلوب")
    .max(90)
    .regex(SLUG_REGEX, "حروف إنجليزية صغيرة وأرقام وشرطة - فقط"),
  nameAr: z.string().trim().min(2, "اسم الطبعة بالعربية مطلوب").max(150),
  nameEn: z.string().trim().max(150).optional().default(""),
  publisherSource: z.string().trim().min(2, "الناشر أو المصدر مطلوب").max(200),
  licenseText: z.string().trim().max(2000).optional().default(""),
  layoutSource: z
    .string()
    .trim()
    .min(3, "توثيق الطبعة الورقية المرجعية (layout_source) مطلوب")
    .max(250),
  pagesCount: z.coerce.number().int().min(1).max(2000),
  linesPerPage: z.coerce.number().int().min(1).max(35).default(15),
  expectedSurahCount: z.coerce.number().int().min(114).max(114).default(114),
  expectedAyahCount: z.coerce.number().int().min(1).max(7000),
  scriptFontAsset: z
    .enum(["uthmanic-hafs", "ibm-arabic", "custom-font"])
    .default("uthmanic-hafs"),
  fontLicenseText: z.string().trim().max(2000).optional().default(""),
  isDefault: z.boolean().optional().default(false),
  displayOrder: z.coerce.number().int().min(0).max(999).optional().default(0),
});

export const verifyEditionStatusSchema = z
  .object({
    editionId: z.string().uuid(),
    targetStatus: z.enum(["draft", "verified", "published"]),
    verifiedBy: z.string().trim().max(120).optional().default(""),
    sampleVerifiedNote: z.string().trim().max(400).optional().default(""),
  })
  .superRefine((d, ctx) => {
    if (d.targetStatus !== "draft" && d.verifiedBy.trim().length < 2) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["verifiedBy"],
        message:
          "يجب تسجيل اسم المراجع البشري المسؤول قبل اعتماد الطبعة أو نشرها.",
      });
    }
    if (d.targetStatus !== "draft" && d.sampleVerifiedNote.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["sampleVerifiedNote"],
        message:
          "يجب تأكيد فحص عينة النص المعروض بالخط الفعلي قبل الاعتماد أو النشر.",
      });
    }
  });

export const importEditionPayloadSchema = z.object({
  editionId: z.string().uuid(),
  format: z.enum(["json", "csv"]),
  content: z.string().min(10, "محتوى الملف غير مكتمل").max(12_000_000),
  notesAr: z.string().trim().max(300).optional().default(""),
});

import { z } from "zod";
import {
  LAUNCH_MODE_VISIBILITY_DEFAULTS,
  type VisibilityKey,
} from "@/config/visibility";
import { isValidWhatsAppNumberInput } from "@/lib/whatsapp";

const visibilityRegistryShape = Object.fromEntries(
  (Object.keys(LAUNCH_MODE_VISIBILITY_DEFAULTS) as VisibilityKey[]).map((k) => [
    k,
    z.boolean(),
  ])
) as Record<VisibilityKey, z.ZodBoolean>;

const optionalUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) =>
      val === "" || val.startsWith("https://") || val.startsWith("http://"),
    "يجب أن يبدأ الرابط بـ https:// أو http://"
  );

const optionalEmailSchema = z
  .string()
  .trim()
  .refine(
    (val) => val === "" || z.string().email().safeParse(val).success,
    "يُرجى إدخال بريد إلكتروني صحيح"
  );

export const updateSiteSettingsSchema = z.object({
  platformNameAr: z
    .string()
    .trim()
    .min(2, "اسم المنصة بالعربية يجب أن لا يقل عن حرفين")
    .max(60, "اسم المنصة طويل جداً"),
  platformNameEn: z
    .string()
    .trim()
    .min(2, "اسم المنصة بالإنجليزية يجب أن لا يقل عن حرفين")
    .max(60, "اسم المنصة طويل جداً"),
  taglineAr: z
    .string()
    .trim()
    .min(2, "الوصف المختصر مطلوب")
    .max(160, "الوصف المختصر طويل جداً"),
  colorPreset: z.enum([
    "navy_gold",
    "emerald_gold",
    "deep_emerald",
    "warm_ivory",
  ]),
  defaultLocale: z.enum(["ar", "en"]),
  numeralStyle: z.enum(["arabic_indic", "western"]),
  contactEmail: optionalEmailSchema,
  contactPhone: z.string().trim().max(30, "رقم الهاتف طويل جداً"),
  socialLinks: z.object({
    youtube: optionalUrlSchema,
    telegram: optionalUrlSchema,
    whatsapp: optionalUrlSchema,
    x: optionalUrlSchema,
    instagram: optionalUrlSchema,
    facebook: optionalUrlSchema,
  }),
  paymentProvider: z.enum(["paymob", "stripe", "free"]),
  googleOAuthEnabled: z.boolean(),
  stripeEnabled: z.boolean(),
  publicMushaf: z.boolean(),
  maintenanceMode: z.boolean(),
  logoLightMediaId: z.string().uuid().nullable(),
  logoDarkMediaId: z.string().uuid().nullable(),
  faviconMediaId: z.string().uuid().nullable(),
  visibilityRegistry: z.object(visibilityRegistryShape),
  whatsappNumber: z
    .string()
    .trim()
    .max(25, "رقم الواتساب طويل جداً")
    .refine(isValidWhatsAppNumberInput, {
      message:
        "أدخل رقم واتساب دولياً صحيحاً مثل 201012345678 (بدون مسافات زائدة)",
    }),
  whatsappMessageTemplate: z
    .string()
    .trim()
    .max(500, "قالب رسالة الواتساب يجب ألا يتجاوز ٥٠٠ حرف"),
  defaultVideoOpenMode: z.enum(["embed", "external"]),
  videoCompletionThresholdPct: z.coerce
    .number()
    .int()
    .min(50, "الحد الأدنى لنسبة الإتمام هو ٥٠٪")
    .max(100, "الحد الأقصى لنسبة الإتمام هو ١٠٠٪"),
  motionLevel: z.enum(["full", "reduced", "off"]),
  pwaEnabled: z.boolean(),
  pwaOfflinePacksEnabled: z.boolean(),
  pwaAudioOfflineEnabled: z.boolean(),
  pwaInstallPromptEnabled: z.boolean(),
  pwaKillSwitch: z.boolean(),
  pwaManifestName: z.string().trim().max(80, "اسم التطبيق طويل جداً"),
  pwaManifestShortName: z
    .string()
    .trim()
    .max(30, "الاسم المختصر للتطبيق طويل جداً"),
  recitationRecordingLegalApproved: z.boolean(),
  recitationRetentionDaysReviewed: z.coerce
    .number()
    .int()
    .min(1, "مدة الاحتفاظ بالتسجيلات المراجَعة لا تقل عن يوم واحد")
    .max(3650, "الحد الأقصى ١٠ سنوات"),
  recitationRetentionDaysUnreviewed: z.coerce
    .number()
    .int()
    .min(1, "مدة الاحتفاظ بالتسجيلات غير المراجَعة لا تقل عن يوم واحد")
    .max(3650, "الحد الأقصى ١٠ سنوات"),
});

export type UpdateSiteSettingsInput = z.infer<typeof updateSiteSettingsSchema>;

export const createRoleSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2, "المعرّف يجب أن لا يقل عن حرفين")
    .max(32)
    .regex(
      /^[a-z][a-z0-9_]*$/,
      "المعرّف يقبل حروفاً إنجليزية صغيرة وأرقاماً و _ فقط"
    ),
  nameAr: z.string().trim().min(2, "الاسم بالعربية مطلوب").max(60),
  nameEn: z.string().trim().min(2, "الاسم بالإنجليزية مطلوب").max(60),
  description: z.string().trim().max(240).optional().default(""),
  permissionIds: z.array(z.string().uuid()),
});

export const updateRolePermissionsSchema = z.object({
  roleId: z.string().uuid(),
  nameAr: z.string().trim().min(2).max(60),
  nameEn: z.string().trim().min(2).max(60),
  description: z.string().trim().max(240).optional().default(""),
  permissionIds: z.array(z.string().uuid()),
});

export const deleteRoleSchema = z.object({
  roleId: z.string().uuid(),
});

export const updateUserProfileAdminSchema = z.object({
  userId: z.string().uuid(),
  roleId: z.string().uuid(),
  isTeacher: z.boolean(),
  teacherTitleAr: z.string().trim().max(80).optional().default(""),
});

export const toggleSuspendUserSchema = z.object({
  userId: z.string().uuid(),
  suspend: z.boolean(),
});

export const impersonateUserSchema = z.object({
  targetUserId: z.string().uuid(),
});

export const reviewDeletionRequestSchema = z.object({
  requestId: z.string().uuid("معرّف طلب الحذف غير صالح"),
  decision: z.enum(["approved", "rejected"]),
  adminNotes: z.string().trim().max(500).optional().default(""),
});

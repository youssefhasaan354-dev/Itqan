import { z } from "zod";

export const loginSchema = z.object({
  email: z.string().trim().email("يُرجى إدخال بريد إلكتروني صحيح"),
  password: z.string().min(8, "كلمة المرور يجب أن لا تقل عن ٨ أحرف"),
  redirectTo: z.string().optional(),
});

export const magicLinkSchema = z.object({
  email: z.string().trim().email("يُرجى إدخال بريد إلكتروني صحيح"),
});

export const registerSchema = z
  .object({
    accountType: z.enum(["student", "teacher"]).default("student"),
    fullName: z.string().trim().min(2, "يُرجى إدخال الاسم الكامل"),
    email: z.string().trim().email("يُرجى إدخال بريد إلكتروني صحيح"),
    password: z.string().min(8, "كلمة المرور يجب أن لا تقل عن ٨ أحرف"),
    confirmPassword: z.string().min(8, "يُرجى تأكيد كلمة المرور"),
    phone: z.string().trim().max(40).optional().default(""),
    qualificationsAr: z.string().trim().max(1000).optional().default(""),
    ijazahAr: z.string().trim().max(1000).optional().default(""),
    experienceYears: z.preprocess(
      (v) => (v === "" || v === null || v === undefined ? undefined : v),
      z.coerce.number().int().min(0).max(80).optional()
    ),
    experienceDetails: z.string().trim().max(2000).optional().default(""),
    riwayatRaw: z.string().trim().max(400).optional().default(""),
    languagesRaw: z.string().trim().max(400).optional().default(""),
    sampleUrl: z.string().trim().max(500).optional().default(""),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "كلمتا المرور غير متطابقتين",
    path: ["confirmPassword"],
  })
  .refine(
    (data) =>
      data.accountType !== "teacher" ||
      data.qualificationsAr.trim().length >= 3,
    {
      message: "يُرجى إدخال المؤهلات العلمية لطلب الانضمام كمعلم",
      path: ["qualificationsAr"],
    }
  );

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("يُرجى إدخال بريد إلكتروني صحيح"),
});

export const resetPasswordSchema = z
  .object({
    password: z.string().min(8, "كلمة المرور يجب أن لا تقل عن ٨ أحرف"),
    confirmPassword: z.string().min(8, "يُرجى تأكيد كلمة المرور"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "كلمتا المرور غير متطابقتين",
    path: ["confirmPassword"],
  });

export function sanitizeRedirectPath(path: string | undefined): string {
  if (!path || !path.startsWith("/") || path.startsWith("//")) {
    return "/dashboard";
  }
  return path;
}

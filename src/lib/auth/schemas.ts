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
    fullName: z.string().trim().min(2, "يُرجى إدخال الاسم الكامل"),
    email: z.string().trim().email("يُرجى إدخال بريد إلكتروني صحيح"),
    password: z.string().min(8, "كلمة المرور يجب أن لا تقل عن ٨ أحرف"),
    confirmPassword: z.string().min(8, "يُرجى تأكيد كلمة المرور"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "كلمتا المرور غير متطابقتين",
    path: ["confirmPassword"],
  });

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

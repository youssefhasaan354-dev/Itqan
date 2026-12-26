"use server";

import { redirect } from "next/navigation";
import { getPublicEnv } from "@/config/env";
import { dispatchPlatformEmail } from "@/lib/email/mailer";
import {
  forgotPasswordSchema,
  loginSchema,
  magicLinkSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
} from "@/lib/auth/schemas";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface AuthActionState {
  status: "idle" | "success" | "error";
  message?: string;
}

export async function signInWithPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    redirectTo: formData.get("redirectTo") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "بيانات غير صالحة",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "خدمة المصادقة غير مهيأة بعد في متغيرات البيئة.",
    };
  }

  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    };
  }

  redirect(sanitizeRedirectPath(parsed.data.redirectTo));
}

export async function signInWithMagicLinkAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = magicLinkSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "بريد إلكتروني غير صالح",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "خدمة المصادقة غير مهيأة بعد في متغيرات البيئة.",
    };
  }

  const env = getPublicEnv();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      emailRedirectTo: `${env.NEXT_PUBLIC_APP_URL}/auth/callback`,
    },
  });

  if (error) {
    return {
      status: "error",
      message: "تعذر إرسال رابط الدخول السريع. يُرجى المحاولة لاحقاً.",
    };
  }

  return {
    status: "success",
    message: "تم إرسال رابط الدخول السريع إلى بريدك الإلكتروني.",
  };
}

export async function registerAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = registerSchema.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "بيانات التسجيل غير صالحة",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "خدمة المصادقة غير مهيأة بعد في متغيرات البيئة.",
    };
  }

  const env = getPublicEnv();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: `${env.NEXT_PUBLIC_APP_URL}/auth/callback`,
      data: {
        full_name: parsed.data.fullName,
      },
    },
  });

  if (error) {
    return {
      status: "error",
      message: "تعذر إنشاء الحساب. يُرجى التحقق من البيانات أو المحاولة لاحقاً.",
    };
  }

  void dispatchPlatformEmail({
    toEmail: parsed.data.email,
    templateKey: "welcome",
    templateVars: { studentNameAr: parsed.data.fullName },
    skipPreferenceCheck: true,
  });

  return {
    status: "success",
    message:
      "تم إنشاء الحساب بنجاح! يُرجى مراجعة بريدك الإلكتروني لتفعيل الحساب.",
  };
}

export async function forgotPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = forgotPasswordSchema.safeParse({
    email: formData.get("email"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "بريد إلكتروني غير صالح",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "خدمة المصادقة غير مهيأة بعد في متغيرات البيئة.",
    };
  }

  const env = getPublicEnv();
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${env.NEXT_PUBLIC_APP_URL}/auth/callback?next=/reset-password`,
  });

  return {
    status: "success",
    message:
      "إن كان البريد مسجلاً لدينا، فقد تم إرسال رابط استعادة كلمة المرور.",
  };
}

export async function resetPasswordAction(
  _prevState: AuthActionState,
  formData: FormData
): Promise<AuthActionState> {
  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "كلمة مرور غير صالحة",
    };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "خدمة المصادقة غير مهيأة بعد في متغيرات البيئة.",
    };
  }

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    return {
      status: "error",
      message: "تعذر تحديث كلمة المرور. يُرجى طلب رابط جديد.",
    };
  }

  redirect("/dashboard");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }
  redirect("/");
}

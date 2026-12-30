"use server";

import { redirect } from "next/navigation";
import { getPublicEnv } from "@/config/env";
import { validateTeacherCvBytes } from "@/lib/auth/cv-validation";
import { dispatchPlatformEmail } from "@/lib/email/mailer";
import {
  forgotPasswordSchema,
  loginSchema,
  magicLinkSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeRedirectPath,
} from "@/lib/auth/schemas";
import { normalizeExternalLink } from "@/lib/links/external-links";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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
  // SECURITY: accountType ONLY controls whether we also queue a PENDING teacher application.
  // Never trust any role claim from the client; every new account starts strictly as a student.
  const rawType = formData.get("accountType");
  const parsed = registerSchema.safeParse({
    accountType: rawType === "teacher" ? "teacher" : "student",
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
    phone: formData.get("phone") ?? "",
    qualificationsAr: formData.get("qualificationsAr") ?? "",
    ijazahAr: formData.get("ijazahAr") ?? "",
    experienceYears: formData.get("experienceYears") ?? undefined,
    experienceDetails: formData.get("experienceDetails") ?? "",
    riwayatRaw: formData.get("riwayatRaw") ?? "",
    languagesRaw: formData.get("languagesRaw") ?? "",
    sampleUrl: formData.get("sampleUrl") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.issues[0]?.message ?? "بيانات التسجيل غير صالحة",
    };
  }

  let sampleUrl: string | null = null;
  if (parsed.data.accountType === "teacher" && parsed.data.sampleUrl) {
    const norm = normalizeExternalLink(parsed.data.sampleUrl);
    if (!norm.ok) {
      return { status: "error", message: norm.error };
    }
    sampleUrl = norm.data.url;
  }

  let cvPayload: {
    bytes: Uint8Array;
    mime: string;
    storagePath: string;
  } | null = null;
  if (parsed.data.accountType === "teacher") {
    const rawFile = formData.get("cvFile");
    if (rawFile instanceof File && rawFile.size > 0) {
      const ab = await rawFile.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const checked = validateTeacherCvBytes(rawFile.name, bytes);
      if (!checked.ok) {
        return { status: "error", message: checked.error };
      }
      cvPayload = {
        bytes,
        mime: checked.mime,
        storagePath: checked.storagePath,
      };
    }
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      status: "error",
      message: "خدمة المصادقة غير مهيأة بعد في متغيرات البيئة.",
    };
  }

  const env = getPublicEnv();
  const { data: signUpData, error } = await supabase.auth.signUp({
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

  if (parsed.data.accountType === "teacher") {
    const admin = createSupabaseAdminClient();
    let uploadedCvPath: string | null = null;

    if (cvPayload) {
      const { error: uploadErr } = await admin.storage
        .from("teacher-cvs")
        .upload(cvPayload.storagePath, cvPayload.bytes, {
          contentType: cvPayload.mime,
          upsert: false,
        });
      if (!uploadErr) {
        uploadedCvPath = cvPayload.storagePath;
      }
    }

    const splitList = (raw: string) =>
      raw
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15);

    const { error: appErr } = await admin.from("teacher_applications").insert({
      user_id: signUpData.user?.id ?? null,
      full_name: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      phone: parsed.data.phone || null,
      specialties_ar: parsed.data.qualificationsAr,
      qualifications_ar: parsed.data.qualificationsAr,
      ijazah_ar: parsed.data.ijazahAr || null,
      experience_years: parsed.data.experienceYears ?? null,
      experience_ar: parsed.data.experienceDetails || null,
      bio_ar:
        parsed.data.experienceDetails ||
        parsed.data.qualificationsAr ||
        "طلب انضمام معلم جديد",
      riwayat: splitList(parsed.data.riwayatRaw),
      languages: splitList(parsed.data.languagesRaw),
      sample_url: sampleUrl,
      cv_storage_path: uploadedCvPath,
      status: "pending",
    });

    if (appErr) {
      console.error("[register] Failed saving teacher_application:", appErr);
      return {
        status: "success",
        message:
          "تم إنشاء الحساب بصلاحية طالب، لكن تعذر حفظ طلب المعلم مؤقتاً. يمكنك إعادة تقديمه من صفحة انضم كمعلم.",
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
        "تم إنشاء حسابك بصلاحية طالب وإرسال طلب الانضمام كمعلم (قيد المراجعة). لن تُمنح صلاحية المعلم إلا بعد موافقة الإدارة.",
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

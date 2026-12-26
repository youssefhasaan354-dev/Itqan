"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import {
  accountDeletionRequestSchema,
  updateProfileSchema,
} from "@/features/account/account-schemas";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

type AccountActionResult<T = null> =
  { ok: true; data: T; message: string } | { ok: false; error: string };

export async function updateProfileAction(
  rawInput: unknown
): Promise<AccountActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    return { ok: false, error: "صفحة الملف الشخصي غير مفعّلة." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = updateProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "البيانات المدخلة غير صالحة.",
    };
  }

  const userId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `profile-update:${userId}`,
    limit: 30,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تم تجاوز الحد المسموح للتحديث مؤقتاً." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("profiles")
    .select(
      "full_name, daily_goal_minutes, preferred_reciter_id, hide_name_on_certificates, email_opt_in_reminders"
    )
    .eq("id", userId)
    .maybeSingle();

  const patch = {
    full_name: parsed.data.fullName,
    daily_goal_minutes: parsed.data.dailyGoalMinutes,
    preferred_reciter_id: parsed.data.preferredReciterId,
    hide_name_on_certificates: parsed.data.hideNameOnCertificates,
    ...(typeof parsed.data.emailOptInReminders === "boolean"
      ? { email_opt_in_reminders: parsed.data.emailOptInReminders }
      : {}),
  };

  // Use user-scoped client when not impersonating so RLS also enforces self-only safe fields
  if (!ctx.isImpersonating) {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };
    const { error } = await supabase
      .from("profiles")
      .update(patch)
      .eq("id", userId);
    if (error) {
      return { ok: false, error: "تعذر تحديث بيانات الملف الشخصي." };
    }
  } else {
    const { error } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", userId);
    if (error) {
      return { ok: false, error: "تعذر تحديث بيانات الملف الشخصي." };
    }
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "update",
    entityType: "profiles",
    entityId: userId,
    beforeData: beforeRow ?? null,
    afterData: patch,
  });

  revalidatePath("/profile");
  revalidatePath("/dashboard");
  return {
    ok: true,
    data: null,
    message: "تم حفظ تعديلات الملف الشخصي بنجاح.",
  };
}

export async function requestAccountDeletionAction(
  rawInput: unknown
): Promise<AccountActionResult<{ id: string }>> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    return { ok: false, error: "هذه الخدمة غير مفعّلة حالياً." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const parsed = accountDeletionRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "البيانات غير مكتملة.",
    };
  }

  const userId = ctx.effectiveUser.userId;
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { data: created, error } = await supabase
    .from("account_deletion_requests")
    .insert({
      user_id: userId,
      reason: parsed.data.reason,
      retention_acknowledged: true,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("uq_account_deletion")
        ? "لديك طلب حذف حساب قيد المراجعة بالفعل."
        : "تعذر إرسال طلب حذف الحساب.",
    };
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "create",
    entityType: "account_deletion_requests",
    entityId: created.id,
    afterData: { status: "pending", retention_acknowledged: true },
  });

  revalidatePath("/profile");
  revalidatePath("/admin/users");
  return {
    ok: true,
    data: { id: created.id },
    message: "تم استلام طلب حذف الحساب وسيراجعه فريق الإدارة قريباً.",
  };
}

export async function cancelAccountDeletionAction(
  requestId: string
): Promise<AccountActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    return { ok: false, error: "هذه الخدمة غير مفعّلة." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  if (!z.string().uuid().safeParse(requestId).success) {
    return { ok: false, error: "معرّف الطلب غير صالح." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { data: updated, error } = await supabase
    .from("account_deletion_requests")
    .update({ status: "cancelled" })
    .eq("id", requestId)
    .eq("user_id", ctx.effectiveUser.userId)
    .eq("status", "pending")
    .select("id");

  if (error || !updated || updated.length === 0) {
    return { ok: false, error: "تعذر إلغاء طلب الحذف." };
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    action: "cancel",
    entityType: "account_deletion_requests",
    entityId: requestId,
    afterData: { status: "cancelled" },
  });

  revalidatePath("/profile");
  return { ok: true, data: null, message: "تم إلغاء طلب حذف الحساب." };
}

export async function markNotificationReadAction(
  notificationId: string
): Promise<AccountActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_notifications")) {
    return { ok: false, error: "خدمة الإشعارات غير مفعّلة." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  if (!z.string().uuid().safeParse(notificationId).success) {
    return { ok: false, error: "معرّف الإشعار غير صالح." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("id", notificationId)
    .eq("user_id", ctx.effectiveUser.userId);

  if (error) return { ok: false, error: "تعذر تحديث حالة الإشعار." };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, data: null, message: "تم تمييز الإشعار كمقروء." };
}

export async function markAllNotificationsReadAction(): Promise<AccountActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_notifications")) {
    return { ok: false, error: "خدمة الإشعارات غير مفعّلة." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { error } = await supabase
    .from("notifications")
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq("user_id", ctx.effectiveUser.userId)
    .eq("is_read", false);

  if (error) return { ok: false, error: "تعذر تحديث الإشعارات." };

  revalidatePath("/notifications");
  revalidatePath("/", "layout");
  return { ok: true, data: null, message: "تم تمييز جميع الإشعارات كمقروءة." };
}

export async function bookLiveSessionAction(
  sessionId: string
): Promise<AccountActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_student_sessions")) {
    return { ok: false, error: "وحدة الحلقات المباشرة غير مفعّلة حالياً." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لحجز حلقة." };
  if (ctx.isImpersonating) {
    return {
      ok: false,
      error: "لا يُسمح بحجز المقاعد أثناء وضع التصفح البديل.",
    };
  }
  if (!z.string().uuid().safeParse(sessionId).success) {
    return { ok: false, error: "معرّف الحلقة غير صالح." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { data: bookingId, error } = await supabase.rpc("book_live_session", {
    p_session_id: sessionId,
  });

  if (error || !bookingId) {
    const msg = error?.message ?? "";
    if (msg.includes("Not enrolled")) {
      return {
        ok: false,
        error: "هذه الحلقة مخصصة للمشتركين في الدورة المرتبطة بها.",
      };
    }
    if (msg.includes("capacity reached")) {
      return { ok: false, error: "اكتمل العدد الأقصى للمقاعد في هذه الحلقة." };
    }
    if (
      msg.includes("not open") ||
      msg.includes("ended") ||
      msg.includes("not found")
    ) {
      return { ok: false, error: "هذه الحلقة غير متاحة للحجز حالياً." };
    }
    if (msg.includes("suspended")) {
      return { ok: false, error: "الحساب معلق أو محذوف ولا يمكنه الحجز." };
    }
    return { ok: false, error: "تعذر إتمام حجز الحلقة." };
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: null,
    action: "book_session",
    entityType: "bookings",
    entityId: bookingId,
    afterData: {
      session_id: sessionId,
      user_id: ctx.effectiveUser.userId,
      status: "confirmed",
    },
  });

  revalidatePath("/sessions");
  revalidatePath("/dashboard");
  return { ok: true, data: null, message: "تم تأكيد حجز مقعدك في الحلقة." };
}

export async function cancelSessionBookingAction(
  sessionId: string
): Promise<AccountActionResult> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_student_sessions")) {
    return { ok: false, error: "وحدة الحلقات المباشرة غير مفعّلة." };
  }
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  if (ctx.isImpersonating) {
    return {
      ok: false,
      error: "لا يُسمح بإلغاء المقاعد أثناء وضع التصفح البديل.",
    };
  }
  if (!z.string().uuid().safeParse(sessionId).success) {
    return { ok: false, error: "معرّف الحلقة غير صالح." };
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) return { ok: false, error: "تعذر الاتصال بقاعدة البيانات." };

  const { data: bookingId, error } = await supabase.rpc(
    "cancel_live_session_booking",
    {
      p_session_id: sessionId,
    }
  );

  if (error || !bookingId) {
    const msg = error?.message ?? "";
    if (msg.includes("ended") || msg.includes("inactive")) {
      return {
        ok: false,
        error: "لا يمكن إلغاء الحجز بعد انتهاء أو إلغاء الحلقة.",
      };
    }
    return { ok: false, error: "تعذر إلغاء الحجز." };
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: null,
    action: "cancel_session_booking",
    entityType: "bookings",
    entityId: bookingId,
    afterData: {
      session_id: sessionId,
      user_id: ctx.effectiveUser.userId,
      status: "cancelled",
    },
  });

  revalidatePath("/sessions");
  revalidatePath("/dashboard");
  return { ok: true, data: null, message: "تم إلغاء حجز الحلقة." };
}

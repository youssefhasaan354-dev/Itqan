"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getServerEnv } from "@/config/env";
import {
  createRoleSchema,
  deleteRoleSchema,
  impersonateUserSchema,
  reviewDeletionRequestSchema,
  toggleSuspendUserSchema,
  updateRolePermissionsSchema,
  updateUserProfileAdminSchema,
} from "@/features/admin/schemas";
import { reviewGuardianConsentSchema } from "@/features/hifz/hifz-schemas";
import { writeAuditLog } from "@/lib/audit";
import {
  IMPERSONATION_COOKIE_NAME,
  IMPERSONATION_TTL_SECONDS,
  signImpersonationToken,
} from "@/lib/auth/impersonation";
import {
  assertActionPermission,
  assertRealSuperAdminAction,
} from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export type ActionResult<T = undefined> =
  { ok: true; data: T; message: string } | { ok: false; error: string };

export async function updateUserProfileAdminAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = updateUserProfileAdminSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المستخدم غير صالحة.",
    };
  }

  const { userId, roleId, isTeacher, teacherTitleAr } = parsed.data;
  const actor = auth.ctx.effectiveUser;

  if (userId === actor.userId && roleId !== actor.roleId) {
    return {
      ok: false,
      error: "لا يمكن تغيير دور حسابك الشخصي من هنا.",
    };
  }

  const admin = createSupabaseAdminClient();

  const { data: targetProfile, error: targetErr } = await admin
    .from("profiles")
    .select("id, full_name, role_id, is_teacher, teacher_title_ar")
    .eq("id", userId)
    .is("deleted_at", null)
    .maybeSingle();

  if (targetErr || !targetProfile) {
    return { ok: false, error: "تعذر العثور على المستخدم المطلوب." };
  }

  const [{ data: targetCurrRole }, { data: nextRole }] = await Promise.all([
    admin
      .from("roles")
      .select("id, slug")
      .eq("id", targetProfile.role_id)
      .single(),
    admin
      .from("roles")
      .select("id, slug")
      .eq("id", roleId)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);

  if (!nextRole) {
    return { ok: false, error: "الدور المختار غير موجود." };
  }

  const touchesSuperAdmin =
    targetCurrRole?.slug === "super_admin" || nextRole.slug === "super_admin";
  if (touchesSuperAdmin && auth.ctx.realUser.roleSlug !== "super_admin") {
    return {
      ok: false,
      error: "تعيين أو تعديل دور المشرف العام مقصور على المشرف العام فقط.",
    };
  }

  const { error: updateErr } = await admin
    .from("profiles")
    .update({
      role_id: roleId,
      is_teacher: isTeacher,
      teacher_title_ar: isTeacher ? teacherTitleAr || null : null,
    })
    .eq("id", userId);

  if (updateErr) {
    return { ok: false, error: "تعذر حفظ تعديلات المستخدم." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: targetProfile.role_id !== roleId ? "role_change" : "update",
    entityType: "profiles",
    entityId: userId,
    beforeData: targetProfile,
    afterData: {
      role_id: roleId,
      role_slug: nextRole.slug,
      is_teacher: isTeacher,
      teacher_title_ar: isTeacher ? teacherTitleAr || null : null,
    },
  });

  revalidatePath("/admin/users");
  return {
    ok: true,
    data: undefined,
    message: "تم تحديث بيانات المستخدم بنجاح.",
  };
}

export async function toggleSuspendUserAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = toggleSuspendUserSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "طلب غير صالح." };
  }

  const { userId, suspend } = parsed.data;
  if (
    userId === auth.ctx.realUser.userId ||
    userId === auth.ctx.effectiveUser.userId
  ) {
    return { ok: false, error: "لا يمكنك تعليق حسابك الحالي." };
  }

  const admin = createSupabaseAdminClient();
  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, role_id, is_suspended")
    .eq("id", userId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!targetProfile) {
    return { ok: false, error: "المستخدم غير موجود." };
  }

  const { data: targetRole } = await admin
    .from("roles")
    .select("slug")
    .eq("id", targetProfile.role_id)
    .single();

  if (
    targetRole?.slug === "super_admin" &&
    auth.ctx.realUser.roleSlug !== "super_admin"
  ) {
    return { ok: false, error: "لا تملك صلاحية تعليق المشرف العام." };
  }

  const { error } = await admin
    .from("profiles")
    .update({ is_suspended: suspend })
    .eq("id", userId);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة التعليق." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: suspend ? "user_suspend" : "user_unsuspend",
    entityType: "profiles",
    entityId: userId,
    beforeData: { is_suspended: targetProfile.is_suspended },
    afterData: { is_suspended: suspend },
  });

  revalidatePath("/admin/users");
  return {
    ok: true,
    data: undefined,
    message: suspend ? "تم تعليق حساب المستخدم." : "تم إلغاء تعليق الحساب.",
  };
}

export async function createRoleAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertRealSuperAdminAction();
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = createRoleSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الدور غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: role, error: insertErr } = await admin
    .from("roles")
    .insert({
      slug: parsed.data.slug,
      name_ar: parsed.data.nameAr,
      name_en: parsed.data.nameEn,
      description: parsed.data.description || null,
      is_system: false,
    })
    .select("id, slug, name_ar, name_en")
    .single();

  if (insertErr || !role) {
    return {
      ok: false,
      error: "تعذر إنشاء الدور (قد يكون المعرّف مستخدماً بالفعل).",
    };
  }

  if (parsed.data.permissionIds.length > 0) {
    const { error: permErr } = await admin.from("role_permissions").insert(
      parsed.data.permissionIds.map((pid) => ({
        role_id: role.id,
        permission_id: pid,
      }))
    );
    if (permErr) {
      return { ok: false, error: "تم إنشاء الدور لكن تعذر ربط الصلاحيات." };
    }
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    action: "create",
    entityType: "roles",
    entityId: role.id,
    afterData: {
      slug: role.slug,
      name_ar: role.name_ar,
      permission_ids: parsed.data.permissionIds,
    },
  });

  revalidatePath("/admin/users");
  return {
    ok: true,
    data: { id: role.id },
    message: "تم إنشاء الدور المخصص بنجاح.",
  };
}

export async function updateRolePermissionsAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertRealSuperAdminAction();
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = updateRolePermissionsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الصلاحيات غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: role } = await admin
    .from("roles")
    .select("id, slug, name_ar, name_en, is_system")
    .eq("id", parsed.data.roleId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!role) {
    return { ok: false, error: "الدور غير موجود." };
  }

  if (role.slug === "super_admin") {
    return {
      ok: false,
      error: "صلاحيات المشرف العام ثابتة وكاملة ولا يمكن تقليصها.",
    };
  }

  const { data: beforePerms } = await admin
    .from("role_permissions")
    .select("permission_id")
    .eq("role_id", role.id);

  await admin
    .from("roles")
    .update({
      name_ar: parsed.data.nameAr,
      name_en: parsed.data.nameEn,
      description: parsed.data.description || null,
    })
    .eq("id", role.id);

  await admin.from("role_permissions").delete().eq("role_id", role.id);

  if (parsed.data.permissionIds.length > 0) {
    const { error: insErr } = await admin.from("role_permissions").insert(
      parsed.data.permissionIds.map((pid) => ({
        role_id: role.id,
        permission_id: pid,
      }))
    );
    if (insErr) {
      return { ok: false, error: "تعذر تحديث مصفوفة الصلاحيات." };
    }
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    action: "update",
    entityType: "roles",
    entityId: role.id,
    beforeData: {
      name_ar: role.name_ar,
      permission_ids: (beforePerms ?? []).map((p) => p.permission_id),
    },
    afterData: {
      name_ar: parsed.data.nameAr,
      permission_ids: parsed.data.permissionIds,
    },
  });

  revalidatePath("/admin/users");
  return {
    ok: true,
    data: undefined,
    message: "تم تحديث صلاحيات الدور بنجاح.",
  };
}

export async function deleteRoleAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertRealSuperAdminAction();
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = deleteRoleSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "معرّف الدور غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: role } = await admin
    .from("roles")
    .select("id, slug, name_ar, is_system")
    .eq("id", parsed.data.roleId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!role) return { ok: false, error: "الدور غير موجود." };
  if (role.is_system) {
    return { ok: false, error: "لا يمكن حذف أدوار النظام الأساسية." };
  }

  const { count } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role_id", role.id)
    .is("deleted_at", null);

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: "لا يمكن حذف دور مرتبط بمستخدمين نشطين. انقلهم لدور آخر أولاً.",
    };
  }

  const { error } = await admin
    .from("roles")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", role.id);

  if (error) {
    return { ok: false, error: "تعذر حذف الدور." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    action: "soft_delete",
    entityType: "roles",
    entityId: role.id,
    beforeData: role,
  });

  revalidatePath("/admin/users");
  return { ok: true, data: undefined, message: "تم حذف الدور المخصص." };
}

export async function startImpersonationAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertRealSuperAdminAction();
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = impersonateUserSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "معرّف المستخدم غير صالح." };
  }

  const { targetUserId } = parsed.data;
  if (targetUserId === auth.ctx.realUser.userId) {
    return { ok: false, error: "أنت تتصفح بحسابك بالفعل." };
  }

  const env = getServerEnv();
  if (!env.SUPABASE_SERVICE_ROLE_KEY) {
    return { ok: false, error: "مفتاح التوقيع الخادمي غير مهيأ." };
  }

  const admin = createSupabaseAdminClient();
  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, full_name, role_id, is_suspended")
    .eq("id", targetUserId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!targetProfile || targetProfile.is_suspended) {
    return { ok: false, error: "لا يمكن انتحال حساب غير موجود أو معلّق." };
  }

  const { data: targetRole } = await admin
    .from("roles")
    .select("slug")
    .eq("id", targetProfile.role_id)
    .single();

  if (targetRole?.slug === "super_admin") {
    return { ok: false, error: "لا يُسمح بانتحال حساب مشرف عام آخر." };
  }

  const token = signImpersonationToken(
    {
      impersonatorId: auth.ctx.realUser.userId,
      targetUserId,
      exp: Math.floor(Date.now() / 1000) + IMPERSONATION_TTL_SECONDS,
    },
    env.SUPABASE_SERVICE_ROLE_KEY
  );

  const cookieStore = await cookies();
  cookieStore.set(IMPERSONATION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: IMPERSONATION_TTL_SECONDS,
  });

  await writeAuditLog({
    actorId: targetUserId,
    impersonatorId: auth.ctx.realUser.userId,
    action: "impersonate_start",
    entityType: "profiles",
    entityId: targetUserId,
    afterData: {
      target_name: targetProfile.full_name,
      target_role: targetRole?.slug ?? "unknown",
    },
  });

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export async function stopImpersonationAction(): Promise<void> {
  const auth = await assertRealSuperAdminAction();
  const cookieStore = await cookies();
  cookieStore.delete(IMPERSONATION_COOKIE_NAME);

  if (auth.ok && auth.ctx.isImpersonating) {
    await writeAuditLog({
      actorId: auth.ctx.effectiveUser.userId,
      impersonatorId: auth.ctx.realUser.userId,
      action: "impersonate_end",
      entityType: "profiles",
      entityId: auth.ctx.effectiveUser.userId,
    });
  }

  revalidatePath("/", "layout");
  redirect("/admin/users");
}

export async function reviewAccountDeletionAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("users.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reviewDeletionRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "بيانات مراجعة الطلب غير صالحة.",
    };
  }

  const { requestId, decision, adminNotes } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: reqRow } = await admin
    .from("account_deletion_requests")
    .select("*")
    .eq("id", requestId)
    .maybeSingle();

  if (!reqRow) {
    return { ok: false, error: "طلب الحذف غير موجود." };
  }
  if (reqRow.status !== "pending") {
    return { ok: false, error: "تم البت في هذا الطلب مسبقاً." };
  }
  if (reqRow.user_id === auth.ctx.realUser.userId) {
    return { ok: false, error: "لا يمكنك اعتماد حذف حسابك بنفسك." };
  }

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, full_name, role_id, avatar_media_id")
    .eq("id", reqRow.user_id)
    .maybeSingle();

  if (targetProfile) {
    const { data: targetRole } = await admin
      .from("roles")
      .select("slug")
      .eq("id", targetProfile.role_id)
      .maybeSingle();
    if (
      targetRole?.slug === "super_admin" &&
      auth.ctx.realUser.roleSlug !== "super_admin"
    ) {
      return {
        ok: false,
        error: "حذف أو تعطيل حساب المشرف العام مقصور على المشرف العام فقط.",
      };
    }
  }

  const nowIso = new Date().toISOString();

  if (decision === "approved") {
    const uid = reqRow.user_id;

    // 1) Remove any private user-avatars objects and soft-delete their media_assets
    const { data: avatarAssets, error: avatarListErr } = await admin
      .from("media_assets")
      .select("id, storage_path")
      .eq("uploaded_by", uid)
      .eq("bucket", "user-avatars")
      .is("deleted_at", null);
    if (avatarListErr) {
      return { ok: false, error: "تعذر قراءة ملفات الصور الشخصية لحذفها." };
    }

    const avatarPaths = (avatarAssets ?? [])
      .map((a) => a.storage_path)
      .filter((p): p is string => Boolean(p));
    if (avatarPaths.length > 0) {
      const { error: storageErr } = await admin.storage
        .from("user-avatars")
        .remove(avatarPaths);
      if (storageErr) {
        return {
          ok: false,
          error: "تعذر إزالة ملف الصورة الشخصية من حاوية التخزين.",
        };
      }

      const { error: mediaErr } = await admin
        .from("media_assets")
        .update({ deleted_at: nowIso })
        .eq("uploaded_by", uid)
        .eq("bucket", "user-avatars");
      if (mediaErr) {
        return { ok: false, error: "تعذر تحديث سجل وسائط الصورة الشخصية." };
      }
    }

    // 1b) Remove any private recitations objects belonging to the student
    const { data: recitationAssets, error: recListErr } = await admin
      .from("media_assets")
      .select("id, storage_path")
      .eq("uploaded_by", uid)
      .eq("bucket", "recitations")
      .is("deleted_at", null);
    if (recListErr) {
      return { ok: false, error: "تعذر قراءة تسجيلات التلاوة لحذفها." };
    }

    const recitationPaths = (recitationAssets ?? [])
      .map((a) => a.storage_path)
      .filter((p): p is string => Boolean(p));
    if (recitationPaths.length > 0) {
      const { error: recStorageErr } = await admin.storage
        .from("recitations")
        .remove(recitationPaths);
      if (recStorageErr) {
        return {
          ok: false,
          error: "تعذر حذف ملفات التلاوات الصوتية من حاوية التخزين.",
        };
      }
      const { error: recMediaErr } = await admin
        .from("media_assets")
        .update({ deleted_at: nowIso })
        .eq("uploaded_by", uid)
        .eq("bucket", "recitations");
      if (recMediaErr) {
        return { ok: false, error: "تعذر تحديث سجل وسائط التلاوات." };
      }
    }

    // 2) Delete personal learning/activity rows & search history cleanly (fail closed on any error)
    const deleteResults = await Promise.all([
      admin.from("bookmarks").delete().eq("user_id", uid),
      admin.from("notes").delete().eq("user_id", uid),
      admin.from("notifications").delete().eq("user_id", uid),
      admin.from("user_search_history").delete().eq("user_id", uid),
      admin.from("progress").delete().eq("user_id", uid),
      admin.from("attempts").delete().eq("user_id", uid),
      admin.from("learning_daily_stats").delete().eq("user_id", uid),
      admin.from("bookings").delete().eq("user_id", uid),
      admin.from("recitation_submissions").delete().eq("student_id", uid),
      admin.from("hifz_assignments").delete().eq("student_id", uid),
      admin.from("guardian_consents").delete().eq("student_id", uid),
    ]);
    if (deleteResults.some((r) => Boolean(r.error))) {
      return {
        ok: false,
        error: "تعذر حذف بعض السجلات الشخصية للمستخدم؛ لم يُعتمد الطلب.",
      };
    }

    // 3) Revoke active enrollments & hide public certificate name snapshot
    const [enrollUpd, certUpd] = await Promise.all([
      admin
        .from("enrollments")
        .update({
          status: "revoked",
          grant_reason: "إلغاء تلقائي عند حذف الحساب",
          deleted_at: nowIso,
        })
        .eq("user_id", uid),
      admin
        .from("certificates")
        .update({ hide_student_name: true })
        .eq("user_id", uid),
    ]);
    if (enrollUpd.error || certUpd.error) {
      return {
        ok: false,
        error: "تعذر إيقاف الاشتراكات أو إخفاء اسم الشهادات؛ لم يُعتمد الطلب.",
      };
    }

    // 4) Anonymize profile while retaining immutable order/payment/certificate UUID linkage
    const { error: profErr } = await admin
      .from("profiles")
      .update({
        full_name: "حساب محذوف",
        bio_ar: null,
        teacher_title_ar: null,
        teacher_specialties: [],
        avatar_media_id: null,
        preferred_reciter_id: null,
        hide_name_on_certificates: true,
        birth_year: null,
        daily_goal_minutes: 15,
        streak_count: 0,
        last_active_date: null,
        is_teacher: false,
        is_suspended: true,
        deleted_at: nowIso,
      })
      .eq("id", uid);
    if (profErr) {
      return { ok: false, error: "تعذر إخفاء بيانات الملف الشخصي." };
    }

    // 5) Anonymize auth email + metadata and ban auth login permanently
    const { error: authUpdErr } = await admin.auth.admin.updateUserById(uid, {
      email: `deleted-${uid}@deleted.invalid`,
      user_metadata: { full_name: "حساب محذوف" },
      ban_duration: "876000h",
    });
    if (authUpdErr) {
      return {
        ok: false,
        error: "تعذر تعطيل وتجهيل حساب المصادقة؛ لم يُعتمد الطلب.",
      };
    }
  }

  const { error: upErr } = await admin
    .from("account_deletion_requests")
    .update({
      status: decision,
      reviewed_by: auth.ctx.realUser.userId,
      reviewed_at: nowIso,
      admin_notes: adminNotes || null,
    })
    .eq("id", reqRow.id)
    .eq("status", "pending");

  if (upErr) {
    return { ok: false, error: "تعذر تحديث حالة طلب الحذف." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action:
      decision === "approved"
        ? "account_deletion_approved"
        : "account_deletion_rejected",
    entityType: "account_deletion_requests",
    entityId: reqRow.id,
    beforeData: reqRow,
    afterData: {
      status: decision,
      user_id: reqRow.user_id,
      admin_notes: adminNotes || null,
    },
  });

  revalidatePath("/admin/users");
  return {
    ok: true,
    data: null,
    message:
      decision === "approved"
        ? "تم اعتماد طلب الحذف وتعطيل الحساب وتجهيز إخفاء البيانات الشخصية."
        : "تم رفض طلب حذف الحساب وتوثيق السبب.",
  };
}

export async function reviewGuardianConsentAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("users.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reviewGuardianConsentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "بيانات مراجعة موافقة ولي الأمر غير صالحة.",
    };
  }

  const { consentId, decision, adminNotes } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: consent } = await admin
    .from("guardian_consents")
    .select("*")
    .eq("id", consentId)
    .maybeSingle();

  if (!consent) {
    return { ok: false, error: "طلب موافقة ولي الأمر غير موجود." };
  }
  if (consent.status !== "pending") {
    return { ok: false, error: "تمت مراجعة هذا الطلب مسبقاً." };
  }

  const nowIso = new Date().toISOString();
  const { error } = await admin
    .from("guardian_consents")
    .update({
      status: decision,
      approved_by: auth.ctx.realUser.userId,
      approved_at: nowIso,
      admin_notes: adminNotes || null,
    })
    .eq("id", consentId)
    .eq("status", "pending");

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة موافقة ولي الأمر." };
  }

  await admin.from("notifications").insert({
    user_id: consent.student_id,
    category: "account",
    title_ar:
      decision === "approved"
        ? "اعتماد موافقة ولي الأمر للتلاوات الصوتية"
        : "ملاحظة حول طلب موافقة ولي الأمر",
    body_ar:
      decision === "approved"
        ? "تم اعتماد موافقة ولي الأمر، ويمكنك الآن تسجيل ورفع التلاوات الصوتية متى فُعلت الوحدة."
        : adminNotes
          ? `تم رفض طلب الموافقة: ${adminNotes}`
          : "لم يتم اعتماد طلب موافقة ولي الأمر؛ يمكنك التقديم ببيانات محدّثة.",
    action_url: "/hifz",
  });

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action:
      decision === "approved"
        ? "guardian_consent_approved"
        : "guardian_consent_rejected",
    entityType: "guardian_consents",
    entityId: consentId,
    beforeData: consent,
    afterData: {
      status: decision,
      approved_by: auth.ctx.realUser.userId,
      approved_at: nowIso,
      admin_notes: adminNotes || null,
    },
  });

  revalidatePath("/admin/users");
  revalidatePath("/hifz");
  return {
    ok: true,
    data: null,
    message:
      decision === "approved"
        ? "تم اعتماد موافقة ولي الأمر للطالب."
        : "تم رفض طلب موافقة ولي الأمر.",
  };
}

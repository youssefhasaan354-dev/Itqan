import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getServerEnv } from "@/config/env";
import {
  IMPERSONATION_COOKIE_NAME,
  verifyImpersonationToken,
} from "@/lib/auth/impersonation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface UserAuthProfile {
  userId: string;
  email: string;
  fullName: string;
  roleId: string;
  roleSlug: string;
  roleNameAr: string;
  isTeacher: boolean;
  isSuspended: boolean;
  permissions: string[];
}

export interface AuthSessionContext {
  realUser: UserAuthProfile;
  effectiveUser: UserAuthProfile;
  isImpersonating: boolean;
}

const ADMIN_ENTRY_PERMISSIONS = [
  "audit.read",
  "settings.write",
  "users.read",
  "users.write",
  "roles.manage",
  "courses.read",
  "courses.write",
  "quizzes.read",
  "quizzes.write",
  "cms.write",
  "blog.write",
  "sessions.write",
  "media.write",
  "enrollments.write",
  "commerce.read",
  "commerce.write",
  "communication.write",
  "analytics.read",
] as const;

async function loadUserAuthProfile(
  userId: string,
  email: string
): Promise<UserAuthProfile | null> {
  const admin = createSupabaseAdminClient();

  const { data: profile, error: profErr } = await admin
    .from("profiles")
    .select("id, full_name, role_id, is_teacher, is_suspended, deleted_at")
    .eq("id", userId)
    .maybeSingle();

  if (profErr || !profile || profile.deleted_at) {
    return null;
  }

  const { data: role, error: roleErr } = await admin
    .from("roles")
    .select("id, slug, name_ar, deleted_at")
    .eq("id", profile.role_id)
    .maybeSingle();

  if (roleErr || !role || role.deleted_at) {
    return null;
  }

  let permissions: string[] = [];
  if (role.slug === "super_admin") {
    const { data: allPerms } = await admin.from("permissions").select("key");
    permissions = (allPerms ?? []).map((p) => p.key);
  } else {
    const { data: rolePerms } = await admin
      .from("role_permissions")
      .select("permission_id")
      .eq("role_id", role.id);

    const permIds = (rolePerms ?? []).map((rp) => rp.permission_id);
    if (permIds.length > 0) {
      const { data: permRows } = await admin
        .from("permissions")
        .select("key")
        .in("id", permIds);
      permissions = (permRows ?? []).map((p) => p.key);
    }
  }

  return {
    userId: profile.id,
    email,
    fullName: profile.full_name,
    roleId: role.id,
    roleSlug: role.slug,
    roleNameAr: role.name_ar,
    isTeacher: profile.is_teacher,
    isSuspended: profile.is_suspended,
    permissions,
  };
}

export async function getAuthSessionContext(): Promise<AuthSessionContext | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return null;

  const realUser = await loadUserAuthProfile(user.id, user.email ?? "");
  if (!realUser || realUser.isSuspended) {
    return null;
  }

  // Only an active super_admin can carry a valid impersonation session
  if (realUser.roleSlug === "super_admin") {
    const env = getServerEnv();
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(IMPERSONATION_COOKIE_NAME)?.value;
    const secret = env.SUPABASE_SERVICE_ROLE_KEY;

    if (rawToken && secret) {
      const payload = verifyImpersonationToken(
        rawToken,
        secret,
        realUser.userId
      );
      if (payload && payload.targetUserId !== realUser.userId) {
        const admin = createSupabaseAdminClient();
        const { data: targetAuth } = await admin.auth.admin.getUserById(
          payload.targetUserId
        );
        if (targetAuth?.user) {
          const targetProfile = await loadUserAuthProfile(
            targetAuth.user.id,
            targetAuth.user.email ?? ""
          );
          if (
            targetProfile &&
            !targetProfile.isSuspended &&
            targetProfile.roleSlug !== "super_admin"
          ) {
            return {
              realUser,
              effectiveUser: targetProfile,
              isImpersonating: true,
            };
          }
        }
      }
    }
  }

  return {
    realUser,
    effectiveUser: realUser,
    isImpersonating: false,
  };
}

export function hasPermission(
  profile: UserAuthProfile,
  permKey: string
): boolean {
  if (profile.isSuspended) return false;
  if (profile.roleSlug === "super_admin") return true;
  return profile.permissions.includes(permKey);
}

export function canAccessAdminArea(profile: UserAuthProfile): boolean {
  if (profile.isSuspended) return false;
  if (profile.roleSlug === "super_admin" || profile.roleSlug === "admin") {
    return true;
  }
  return ADMIN_ENTRY_PERMISSIONS.some((p) => profile.permissions.includes(p));
}

export async function requireAdminPageAccess(
  requiredPermission?: string
): Promise<AuthSessionContext> {
  const ctx = await getAuthSessionContext();
  if (!ctx) {
    redirect("/login?redirect=/admin");
  }

  if (!canAccessAdminArea(ctx.effectiveUser)) {
    redirect("/dashboard");
  }

  if (
    requiredPermission &&
    !hasPermission(ctx.effectiveUser, requiredPermission)
  ) {
    redirect("/admin");
  }

  return ctx;
}

export async function assertActionPermission(
  requiredPermission: string
): Promise<
  { ok: true; ctx: AuthSessionContext } | { ok: false; error: string }
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) {
    return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  }
  if (!hasPermission(ctx.effectiveUser, requiredPermission)) {
    return { ok: false, error: "ليست لديك صلاحية تنفيذ هذا الإجراء." };
  }
  return { ok: true, ctx };
}

export async function assertRealSuperAdminAction(): Promise<
  { ok: true; ctx: AuthSessionContext } | { ok: false; error: string }
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) {
    return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  }
  if (ctx.realUser.roleSlug !== "super_admin") {
    return {
      ok: false,
      error: "هذا الإجراء مقصور على المشرف العام (Super Admin) فقط.",
    };
  }
  return { ok: true, ctx };
}

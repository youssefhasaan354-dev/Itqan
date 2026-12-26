import {
  UsersRolesClient,
  type AdminDeletionRequestRow,
  type AdminGuardianConsentRow,
  type AdminPermissionRow,
  type AdminRoleRow,
  type AdminUserRow,
} from "@/features/admin/users-roles-client";
import { hasPermission, requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminUsersPage() {
  const ctx = await requireAdminPageAccess("users.read");
  const admin = createSupabaseAdminClient();

  const [
    profilesRes,
    authUsersRes,
    rolesRes,
    permsRes,
    rolePermsRes,
    deletionRes,
    consentsRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "id, full_name, role_id, is_teacher, teacher_title_ar, is_suspended, birth_year, created_at"
      )
      .is("deleted_at", null)
      .order("created_at", { ascending: false }),
    admin.auth.admin.listUsers({ page: 1, perPage: 500 }),
    admin
      .from("roles")
      .select("id, slug, name_ar, name_en, description, is_system")
      .is("deleted_at", null)
      .order("is_system", { ascending: false }),
    admin
      .from("permissions")
      .select("id, key, module, label_ar")
      .order("module", { ascending: true }),
    admin.from("role_permissions").select("role_id, permission_id"),
    admin
      .from("account_deletion_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("guardian_consents")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const emailMap = new Map(
    (authUsersRes.data?.users ?? []).map((u) => [u.id, u.email ?? ""])
  );
  const roleSlugMap = new Map((rolesRes.data ?? []).map((r) => [r.id, r.slug]));

  const users: AdminUserRow[] = (profilesRes.data ?? []).map((p) => ({
    id: p.id,
    email: emailMap.get(p.id) ?? "",
    fullName: p.full_name,
    roleId: p.role_id,
    roleSlug: roleSlugMap.get(p.role_id) ?? "student",
    isTeacher: p.is_teacher,
    teacherTitleAr: p.teacher_title_ar ?? "",
    isSuspended: p.is_suspended,
    createdAt: p.created_at,
  }));

  const rolePermMap = new Map<string, string[]>();
  for (const rp of rolePermsRes.data ?? []) {
    const arr = rolePermMap.get(rp.role_id) ?? [];
    arr.push(rp.permission_id);
    rolePermMap.set(rp.role_id, arr);
  }

  const roles: AdminRoleRow[] = (rolesRes.data ?? []).map((r) => ({
    id: r.id,
    slug: r.slug,
    nameAr: r.name_ar,
    nameEn: r.name_en,
    description: r.description ?? "",
    isSystem: r.is_system,
    permissionIds: rolePermMap.get(r.id) ?? [],
  }));

  const permissions: AdminPermissionRow[] = (permsRes.data ?? []).map((p) => ({
    id: p.id,
    key: p.key,
    module: p.module,
    labelAr: p.label_ar,
  }));

  const nameMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p.full_name])
  );
  const birthYearMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p.birth_year ?? null])
  );
  const deletionRequests: AdminDeletionRequestRow[] = (
    deletionRes.data ?? []
  ).map((req) => ({
    id: req.id,
    userId: req.user_id,
    userName: nameMap.get(req.user_id) ?? "حساب محذوف أو معلّق",
    userEmail: emailMap.get(req.user_id) ?? "",
    reason: req.reason,
    status: req.status as AdminDeletionRequestRow["status"],
    adminNotes: req.admin_notes ?? "",
    createdAt: req.created_at,
    reviewedAt: req.reviewed_at,
  }));

  const guardianConsents: AdminGuardianConsentRow[] = (
    consentsRes.data ?? []
  ).map((c) => ({
    id: c.id,
    studentId: c.student_id,
    studentName: nameMap.get(c.student_id) ?? "طالب",
    studentBirthYear: birthYearMap.get(c.student_id) ?? null,
    guardianName: c.guardian_name,
    guardianRelation: c.guardian_relation,
    guardianContact: c.guardian_contact,
    consentTextVersion: c.consent_text_version,
    status: c.status,
    adminNotes: c.admin_notes ?? "",
    recordedAt: c.recorded_at,
    approvedAt: c.approved_at,
  }));

  return (
    <UsersRolesClient
      users={users}
      roles={roles}
      permissions={permissions}
      deletionRequests={deletionRequests}
      guardianConsents={guardianConsents}
      currentRealUserId={ctx.realUser.userId}
      isSuperAdmin={ctx.realUser.roleSlug === "super_admin"}
      canWriteUsers={hasPermission(ctx.effectiveUser, "users.write")}
    />
  );
}

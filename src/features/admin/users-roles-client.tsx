"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/shared/empty-state";
import {
  createRoleAction,
  deleteRoleAction,
  reviewAccountDeletionAction,
  reviewGuardianConsentAction,
  startImpersonationAction,
  toggleSuspendUserAction,
  updateRolePermissionsAction,
  updateUserProfileAdminAction,
} from "./rbac-actions";

export interface AdminUserRow {
  id: string;
  email: string;
  fullName: string;
  roleId: string;
  roleSlug: string;
  isTeacher: boolean;
  teacherTitleAr: string;
  isSuspended: boolean;
  createdAt: string;
}

export interface AdminRoleRow {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  description: string;
  isSystem: boolean;
  permissionIds: string[];
}

export interface AdminPermissionRow {
  id: string;
  key: string;
  module: string;
  labelAr: string;
}

export interface AdminDeletionRequestRow {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  adminNotes: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface AdminGuardianConsentRow {
  id: string;
  studentId: string;
  studentName: string;
  studentBirthYear: number | null;
  guardianName: string;
  guardianRelation: string;
  guardianContact: string;
  consentTextVersion: string;
  status: "pending" | "approved" | "rejected" | "withdrawn" | "superseded";
  adminNotes: string;
  recordedAt: string;
  approvedAt: string | null;
}

interface UsersRolesClientProps {
  users: AdminUserRow[];
  roles: AdminRoleRow[];
  permissions: AdminPermissionRow[];
  deletionRequests: AdminDeletionRequestRow[];
  guardianConsents: AdminGuardianConsentRow[];
  currentRealUserId: string;
  isSuperAdmin: boolean;
  canWriteUsers: boolean;
}

export function UsersRolesClient({
  users,
  roles,
  permissions,
  deletionRequests,
  guardianConsents,
  currentRealUserId,
  isSuperAdmin,
  canWriteUsers,
}: UsersRolesClientProps) {
  const t = useTranslations("admin.users");
  const [activeTab, setActiveTab] = useState<
    "users" | "roles" | "deletions" | "consents"
  >("users");
  const [deletionList, setDeletionList] = useState(deletionRequests);
  const [deletionNotes, setDeletionNotes] = useState<Record<string, string>>(
    {}
  );
  const [consentList, setConsentList] = useState(guardianConsents);
  const [consentNotes, setConsentNotes] = useState<Record<string, string>>({});
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "suspended"
  >("all");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Draft edits per user id
  const [userDrafts, setUserDrafts] = useState<
    Record<string, { roleId: string; isTeacher: boolean }>
  >({});

  // Create custom role state
  const [newSlug, setNewSlug] = useState("");
  const [newNameAr, setNewNameAr] = useState("");
  const [newNameEn, setNewNameEn] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newPermIds, setNewPermIds] = useState<string[]>([]);

  // Draft permission selections per role id
  const [rolePermDrafts, setRolePermDrafts] = useState<
    Record<string, string[]>
  >({});

  const filteredUsers = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (
      q &&
      !u.fullName.toLowerCase().includes(q) &&
      !u.email.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (roleFilter !== "all" && u.roleId !== roleFilter) return false;
    if (statusFilter === "active" && u.isSuspended) return false;
    if (statusFilter === "suspended" && !u.isSuspended) return false;
    return true;
  });

  const permissionsByModule = permissions.reduce<
    Record<string, AdminPermissionRow[]>
  >((acc, perm) => {
    const list = acc[perm.module] ?? [];
    list.push(perm);
    acc[perm.module] = list;
    return acc;
  }, {});

  const handleSaveUser = (user: AdminUserRow) => {
    const draft = userDrafts[user.id];
    const roleId = draft?.roleId ?? user.roleId;
    const isTeacher = draft?.isTeacher ?? user.isTeacher;

    startTransition(async () => {
      setFeedback(null);
      const res = await updateUserProfileAdminAction({
        userId: user.id,
        roleId,
        isTeacher,
        teacherTitleAr: user.teacherTitleAr,
      });
      setFeedback(
        res.ok
          ? { type: "success", text: res.message }
          : { type: "error", text: res.error }
      );
    });
  };

  const handleToggleSuspend = (user: AdminUserRow) => {
    startTransition(async () => {
      setFeedback(null);
      const res = await toggleSuspendUserAction({
        userId: user.id,
        suspend: !user.isSuspended,
      });
      setFeedback(
        res.ok
          ? { type: "success", text: res.message }
          : { type: "error", text: res.error }
      );
    });
  };

  const handleImpersonate = (user: AdminUserRow) => {
    startTransition(async () => {
      setFeedback(null);
      const res = await startImpersonationAction({ targetUserId: user.id });
      if (res && !res.ok) {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleCreateRole = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      setFeedback(null);
      const res = await createRoleAction({
        slug: newSlug,
        nameAr: newNameAr,
        nameEn: newNameEn,
        description: newDesc,
        permissionIds: newPermIds,
      });
      if (res.ok) {
        setNewSlug("");
        setNewNameAr("");
        setNewNameEn("");
        setNewDesc("");
        setNewPermIds([]);
        setFeedback({ type: "success", text: res.message });
      } else {
        setFeedback({ type: "error", text: res.error });
      }
    });
  };

  const handleSaveRolePermissions = (role: AdminRoleRow) => {
    const permIds = rolePermDrafts[role.id] ?? role.permissionIds;
    startTransition(async () => {
      setFeedback(null);
      const res = await updateRolePermissionsAction({
        roleId: role.id,
        nameAr: role.nameAr,
        nameEn: role.nameEn,
        description: role.description,
        permissionIds: permIds,
      });
      setFeedback(
        res.ok
          ? { type: "success", text: res.message }
          : { type: "error", text: res.error }
      );
    });
  };

  const handleDeleteRole = (roleId: string) => {
    startTransition(async () => {
      setFeedback(null);
      const res = await deleteRoleAction({ roleId });
      setFeedback(
        res.ok
          ? { type: "success", text: res.message }
          : { type: "error", text: res.error }
      );
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("heading")}
        </h1>

        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveTab("users")}
            className={`rounded-lg px-4 py-2 transition-colors ${
              activeTab === "users"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {t("usersTab")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("roles")}
            className={`rounded-lg px-4 py-2 transition-colors ${
              activeTab === "roles"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {t("rolesTab")}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("deletions")}
            className={`rounded-lg px-4 py-2 transition-colors ${
              activeTab === "deletions"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            {t("deletionsTab")} (
            {deletionList.filter((r) => r.status === "pending").length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("consents")}
            className={`rounded-lg px-4 py-2 transition-colors ${
              activeTab === "consents"
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)]"
            }`}
          >
            موافقات أولياء الأمور (
            {consentList.filter((c) => c.status === "pending").length})
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="alert"
          className={`rounded-xl p-3 text-xs font-medium ${
            feedback.type === "error"
              ? "border border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              : "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {activeTab === "consents" ? (
        <div className="space-y-4">
          {consentList.length === 0 ? (
            <EmptyState
              title="لا توجد طلبات موافقة ولي أمر حالياً"
              description="تظهر هنا موافقات أولياء الأمور للطلاب دون ١٨ عاماً للمراجعة والاعتماد."
            />
          ) : (
            consentList.map((item) => (
              <div
                key={item.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {item.studentName}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      ولي الأمر: {item.guardianName} ({item.guardianRelation}) •
                      للتواصل: <span dir="ltr">{item.guardianContact}</span> •
                      سنة الميلاد: {item.studentBirthYear ?? "—"} • نسخة
                      الإقرار: {item.consentTextVersion}
                    </p>
                  </div>
                  <span className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold">
                    {item.status === "pending"
                      ? "بانتظار الاعتماد"
                      : item.status === "approved"
                        ? "معتمد للتسجيل"
                        : item.status === "rejected"
                          ? "مرفوض"
                          : "مسحوب من ولي الأمر"}
                  </span>
                </div>

                {item.status === "pending" && canWriteUsers ? (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    <input
                      type="text"
                      value={consentNotes[item.id] ?? ""}
                      onChange={(e) =>
                        setConsentNotes((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="ملاحظة إدارية عند الاعتماد أو الرفض..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            setFeedback(null);
                            const res = await reviewGuardianConsentAction({
                              consentId: item.id,
                              decision: "approved",
                              adminNotes: consentNotes[item.id] ?? "",
                            });
                            if (!res.ok) {
                              setFeedback({ type: "error", text: res.error });
                              return;
                            }
                            setConsentList((prev) =>
                              prev.map((c) =>
                                c.id === item.id
                                  ? { ...c, status: "approved" }
                                  : c
                              )
                            );
                            setFeedback({ type: "success", text: res.message });
                          })
                        }
                        className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                      >
                        اعتماد موافقة ولي الأمر
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            setFeedback(null);
                            const res = await reviewGuardianConsentAction({
                              consentId: item.id,
                              decision: "rejected",
                              adminNotes: consentNotes[item.id] ?? "",
                            });
                            if (!res.ok) {
                              setFeedback({ type: "error", text: res.error });
                              return;
                            }
                            setConsentList((prev) =>
                              prev.map((c) =>
                                c.id === item.id
                                  ? { ...c, status: "rejected" }
                                  : c
                              )
                            );
                            setFeedback({ type: "success", text: res.message });
                          })
                        }
                        className="rounded-xl border border-red-500/40 px-4 py-2 text-xs font-medium text-red-700 disabled:opacity-50 dark:text-red-300"
                      >
                        رفض الطلب
                      </button>
                    </div>
                  </div>
                ) : item.adminNotes ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    ملاحظة الإدارة: {item.adminNotes}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </div>
      ) : activeTab === "deletions" ? (
        <div className="space-y-4">
          {deletionList.length === 0 ? (
            <EmptyState
              title="لا توجد طلبات حذف حساب حالياً"
              description="تظهر هنا طلبات الطلاب لحذف أو إخفاء بيانات حساباتهم للمراجعة اليدوية."
            />
          ) : (
            deletionList.map((req) => (
              <div
                key={req.id}
                className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-[var(--text-primary)]">
                      {req.userName}
                    </h3>
                    {req.userEmail && (
                      <p className="text-xs text-[var(--text-muted)]" dir="ltr">
                        {req.userEmail}
                      </p>
                    )}
                  </div>
                  <span className="rounded-full border border-[var(--border-subtle)] px-3 py-1 text-xs font-semibold">
                    {req.status === "pending"
                      ? "بانتظار المراجعة"
                      : req.status === "approved"
                        ? "معتمد ومُنفّذ"
                        : req.status === "rejected"
                          ? "مرفوض"
                          : "ملغى من المستخدم"}
                  </span>
                </div>

                {req.reason && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    السبب المذكور: {req.reason}
                  </p>
                )}

                {req.status === "pending" && canWriteUsers ? (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    <input
                      type="text"
                      value={deletionNotes[req.id] ?? ""}
                      onChange={(e) =>
                        setDeletionNotes((prev) => ({
                          ...prev,
                          [req.id]: e.target.value,
                        }))
                      }
                      placeholder="ملاحظة إدارية (توثق في سجل التدقيق)..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            setFeedback(null);
                            const res = await reviewAccountDeletionAction({
                              requestId: req.id,
                              decision: "approved",
                              adminNotes: deletionNotes[req.id] ?? "",
                            });
                            if (!res.ok) {
                              setFeedback({ type: "error", text: res.error });
                              return;
                            }
                            setDeletionList((prev) =>
                              prev.map((item) =>
                                item.id === req.id
                                  ? { ...item, status: "approved" }
                                  : item
                              )
                            );
                            setFeedback({ type: "success", text: res.message });
                          })
                        }
                        className="rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        اعتماد الحذف وإخفاء البيانات
                      </button>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() =>
                          startTransition(async () => {
                            setFeedback(null);
                            const res = await reviewAccountDeletionAction({
                              requestId: req.id,
                              decision: "rejected",
                              adminNotes: deletionNotes[req.id] ?? "",
                            });
                            if (!res.ok) {
                              setFeedback({ type: "error", text: res.error });
                              return;
                            }
                            setDeletionList((prev) =>
                              prev.map((item) =>
                                item.id === req.id
                                  ? { ...item, status: "rejected" }
                                  : item
                              )
                            );
                            setFeedback({ type: "success", text: res.message });
                          })
                        }
                        className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] disabled:opacity-50"
                      >
                        رفض الطلب
                      </button>
                    </div>
                  </div>
                ) : req.adminNotes ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    ملاحظة الإدارة: {req.adminNotes}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </div>
      ) : activeTab === "users" ? (
        <div className="space-y-4">
          <div className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-3">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("searchPlaceholder")}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm text-[var(--text-primary)]"
            />
            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label={t("colRole")}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="all">{t("allRoles")}</option>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameAr}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as "all" | "active" | "suspended"
                )
              }
              aria-label={t("colStatus")}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="all">{t("allStatuses")}</option>
              <option value="active">{t("activeStatus")}</option>
              <option value="suspended">{t("suspendedStatus")}</option>
            </select>
          </div>

          {filteredUsers.length === 0 ? (
            <EmptyState title={t("noUsers")} description="" />
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
              <table className="w-full text-start text-sm">
                <thead className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-xs text-[var(--text-muted)]">
                  <tr>
                    <th className="sticky start-0 z-10 bg-[var(--bg-secondary)] px-4 py-3 text-start">
                      {t("colUser")}
                    </th>
                    <th className="px-4 py-3 text-start">{t("colRole")}</th>
                    <th className="px-4 py-3 text-start">{t("colTeacher")}</th>
                    <th className="px-4 py-3 text-start">{t("colStatus")}</th>
                    <th className="px-4 py-3 text-start">{t("colActions")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {filteredUsers.map((user) => {
                    const draft = userDrafts[user.id];
                    const selectedRoleId = draft?.roleId ?? user.roleId;
                    const selectedTeacher = draft?.isTeacher ?? user.isTeacher;
                    const isSelf = user.id === currentRealUserId;
                    const isTargetSuper = user.roleSlug === "super_admin";

                    return (
                      <tr key={user.id} className="align-middle">
                        <td className="sticky start-0 z-10 bg-[var(--bg-elevated)] px-4 py-3">
                          <Link
                            href={`/admin/users/${user.id}`}
                            className="font-semibold text-[var(--text-primary)] underline-offset-2 hover:text-[var(--accent-gold)] hover:underline"
                          >
                            {user.fullName || "—"}
                          </Link>
                          <p
                            dir="ltr"
                            className="text-end text-xs text-[var(--text-muted)] sm:text-start"
                          >
                            {user.email}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            disabled={
                              !canWriteUsers ||
                              isSelf ||
                              (isTargetSuper && !isSuperAdmin)
                            }
                            value={selectedRoleId}
                            onChange={(e) =>
                              setUserDrafts((prev) => ({
                                ...prev,
                                [user.id]: {
                                  roleId: e.target.value,
                                  isTeacher: selectedTeacher,
                                },
                              }))
                            }
                            aria-label={`${t("colRole")} - ${user.email}`}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs disabled:opacity-60"
                          >
                            {roles.map((r) => (
                              <option
                                key={r.id}
                                value={r.id}
                                disabled={
                                  r.slug === "super_admin" && !isSuperAdmin
                                }
                              >
                                {r.nameAr}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <input
                            type="checkbox"
                            disabled={!canWriteUsers}
                            checked={selectedTeacher}
                            onChange={(e) =>
                              setUserDrafts((prev) => ({
                                ...prev,
                                [user.id]: {
                                  roleId: selectedRoleId,
                                  isTeacher: e.target.checked,
                                },
                              }))
                            }
                            aria-label={`${t("colTeacher")} - ${user.email}`}
                            className="h-4 w-4 accent-[var(--navy)] dark:accent-[var(--gold-light)]"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              user.isSuspended
                                ? "bg-red-500/15 text-red-700 dark:text-red-300"
                                : "bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
                            }`}
                          >
                            {user.isSuspended
                              ? t("suspendedStatus")
                              : t("activeStatus")}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-2">
                            {canWriteUsers && (
                              <button
                                type="button"
                                disabled={isPending}
                                onClick={() => handleSaveUser(user)}
                                className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] disabled:opacity-50"
                              >
                                {t("saveUser")}
                              </button>
                            )}
                            {canWriteUsers && !isSelf && (
                              <button
                                type="button"
                                disabled={
                                  isPending || (isTargetSuper && !isSuperAdmin)
                                }
                                onClick={() => handleToggleSuspend(user)}
                                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-gold)] disabled:opacity-50"
                              >
                                {user.isSuspended
                                  ? t("unsuspend")
                                  : t("suspend")}
                              </button>
                            )}
                            {isSuperAdmin &&
                              !isSelf &&
                              !isTargetSuper &&
                              !user.isSuspended && (
                                <button
                                  type="button"
                                  disabled={isPending}
                                  onClick={() => handleImpersonate(user)}
                                  className="rounded-lg border border-amber-500/40 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-500/10 dark:text-amber-300"
                                >
                                  {t("impersonate")}
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {isSuperAdmin && (
            <form
              onSubmit={handleCreateRole}
              className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6"
            >
              <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                {t("createRole")}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  required
                  value={newSlug}
                  onChange={(e) => setNewSlug(e.target.value)}
                  placeholder={t("roleSlug")}
                  dir="ltr"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={newNameAr}
                  onChange={(e) => setNewNameAr(e.target.value)}
                  placeholder={t("roleNameAr")}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  value={newNameEn}
                  onChange={(e) => setNewNameEn(e.target.value)}
                  placeholder={t("roleNameEn")}
                  dir="ltr"
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder={t("roleDesc")}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(permissionsByModule).map(([mod, perms]) => (
                  <div
                    key={mod}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                  >
                    <p className="mb-2 text-xs font-bold text-[var(--accent-gold)] uppercase">
                      {mod}
                    </p>
                    <div className="space-y-1.5">
                      {perms.map((p) => (
                        <label
                          key={p.id}
                          className="flex items-center gap-2 text-xs text-[var(--text-secondary)]"
                        >
                          <input
                            type="checkbox"
                            checked={newPermIds.includes(p.id)}
                            onChange={(e) =>
                              setNewPermIds((prev) =>
                                e.target.checked
                                  ? [...prev, p.id]
                                  : prev.filter((id) => id !== p.id)
                              )
                            }
                          />
                          <span>{p.labelAr}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="rounded-full bg-[var(--accent-primary)] px-6 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                {t("createRole")}
              </button>
            </form>
          )}

          <div className="space-y-4">
            {roles.map((role) => {
              const currentPerms =
                rolePermDrafts[role.id] ?? role.permissionIds;
              const isLockedSuper = role.slug === "super_admin";

              return (
                <div
                  key={role.id}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-lg font-bold text-[var(--text-primary)]">
                          {role.nameAr}
                        </h3>
                        <span className="rounded-md bg-[var(--bg-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                          {role.slug}
                        </span>
                        {role.isSystem && (
                          <span className="rounded-full border border-[var(--border-gold)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-gold)]">
                            {t("systemRole")}
                          </span>
                        )}
                      </div>
                      {role.description && (
                        <p className="mt-1 text-xs text-[var(--text-muted)]">
                          {role.description}
                        </p>
                      )}
                    </div>

                    {isSuperAdmin && !isLockedSuper && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleSaveRolePermissions(role)}
                          className="rounded-lg bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-primary-fg)] disabled:opacity-50"
                        >
                          {t("savePermissions")}
                        </button>
                        {!role.isSystem && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteRole(role.id)}
                            className="rounded-lg border border-red-500/30 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-300"
                          >
                            {t("deleteRole")}
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {permissions.map((perm) => {
                      const checked =
                        isLockedSuper || currentPerms.includes(perm.id);
                      return (
                        <label
                          key={perm.id}
                          className="flex items-center gap-2 rounded-lg bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-secondary)]"
                        >
                          <input
                            type="checkbox"
                            disabled={!isSuperAdmin || isLockedSuper}
                            checked={checked}
                            onChange={(e) =>
                              setRolePermDrafts((prev) => {
                                const base =
                                  prev[role.id] ?? role.permissionIds;
                                return {
                                  ...prev,
                                  [role.id]: e.target.checked
                                    ? [...base, perm.id]
                                    : base.filter((id) => id !== perm.id),
                                };
                              })
                            }
                          />
                          <span>{perm.labelAr}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

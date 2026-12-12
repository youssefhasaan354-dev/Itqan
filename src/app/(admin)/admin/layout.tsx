import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "لوحة التحكم",
};
import { AdminShell } from "@/features/admin/admin-shell";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  const [ctx, siteConfig] = await Promise.all([
    requireAdminPageAccess(),
    getSiteConfig(),
  ]);

  return (
    <AdminShell
      platformNameAr={siteConfig.platformNameAr}
      actorName={ctx.effectiveUser.fullName || ctx.effectiveUser.email}
      actorRoleAr={ctx.effectiveUser.roleNameAr}
      permissions={ctx.effectiveUser.permissions}
      isSuperAdmin={ctx.effectiveUser.roleSlug === "super_admin"}
    >
      {children}
    </AdminShell>
  );
}

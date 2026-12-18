import { ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isLiveSessionsEnabled, isOnlinePaymentsEnabled } from "@/config/site";
import { AdminShell } from "@/features/admin/admin-shell";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "لوحة التحكم",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!isDatabaseEnvReady()) {
    return (
      <section
        dir="rtl"
        className="mx-auto my-16 max-w-lg rounded-3xl border border-red-500/30 bg-[var(--bg-elevated)] p-8 text-center"
      >
        <ShieldAlert
          className="mx-auto h-10 w-10 text-red-500"
          aria-hidden="true"
        />
        <h1 className="font-display mt-3 text-xl font-bold text-[var(--text-primary)]">
          لوحة الإدارة غير متاحة حالياً
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
          النظام في وضع التجهيز لأن إعدادات الاتصال بقاعدة البيانات غير مكتملة
          على الخادم.
        </p>
      </section>
    );
  }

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
      liveSessionsEnabled={isLiveSessionsEnabled(siteConfig)}
      onlinePaymentsEnabled={isOnlinePaymentsEnabled(siteConfig)}
    >
      {children}
    </AdminShell>
  );
}

import type { ReactNode } from "react";
import { MaintenanceScreen } from "@/components/layout/maintenance-screen";
import { canAccessAdminArea, getAuthSessionContext } from "@/lib/auth/session";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export default async function PublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  const siteConfig = await getSiteConfig();

  if (siteConfig.maintenanceMode) {
    const ctx = await getAuthSessionContext();
    const isAdminBypass = Boolean(ctx && canAccessAdminArea(ctx.realUser));
    if (!isAdminBypass) {
      return <MaintenanceScreen siteConfig={siteConfig} />;
    }
  }

  return <>{children}</>;
}

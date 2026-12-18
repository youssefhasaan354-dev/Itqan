import type { ReactNode } from "react";
import { MaintenanceScreen } from "@/components/layout/maintenance-screen";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG } from "@/config/site";
import { canAccessAdminArea, getAuthSessionContext } from "@/lib/auth/session";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function PublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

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

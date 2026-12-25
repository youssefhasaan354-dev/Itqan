import { NextResponse } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG } from "@/config/site";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const siteConfig = isDatabaseEnvReady()
    ? await getSiteConfig()
    : DEFAULT_SITE_CONFIG;

  return NextResponse.json(
    {
      pwaEnabled: siteConfig.pwaEnabled,
      pwaOfflinePacksEnabled: siteConfig.pwaOfflinePacksEnabled,
      pwaAudioOfflineEnabled: siteConfig.pwaAudioOfflineEnabled,
      pwaInstallPromptEnabled: siteConfig.pwaInstallPromptEnabled,
      pwaKillSwitch: siteConfig.pwaKillSwitch,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

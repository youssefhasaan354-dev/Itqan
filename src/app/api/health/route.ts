import { NextResponse } from "next/server";
import {
  getMissingSupabaseEnvVarNames,
  getPublicEnv,
  isSupabaseConfigured,
} from "@/config/public-env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const pubEnv = getPublicEnv();
  const missingEnvVars = getMissingSupabaseEnvVarNames();
  const supabaseConfigured =
    isSupabaseConfigured() &&
    !missingEnvVars.includes("SUPABASE_SERVICE_ROLE_KEY");

  let dbReachable = false;
  let surahsCount = 0;
  let ayahsCount = 0;
  let siteSettingsLoaded = false;

  if (supabaseConfigured && pubEnv.NEXT_PUBLIC_SUPABASE_URL) {
    try {
      const supabase = await createSupabaseServerClient();
      const admin = createSupabaseAdminClient();
      const [surahsRes, ayahsRes, settingsRes] = await Promise.all([
        (supabase ?? admin)
          .from("surahs")
          .select("number", { count: "exact", head: true }),
        (supabase ?? admin)
          .from("ayahs")
          .select("id", { count: "exact", head: true }),
        admin
          .from("public_site_settings_view")
          .select("platform_name_ar")
          .maybeSingle(),
      ]);

      dbReachable = !surahsRes.error && !ayahsRes.error;
      surahsCount = surahsRes.count ?? 0;
      ayahsCount = ayahsRes.count ?? 0;
      siteSettingsLoaded = Boolean(settingsRes.data && !settingsRes.error);
    } catch (err) {
      console.error("[/api/health] Database health check failed:", err);
      dbReachable = false;
    }
  }

  const healthy =
    supabaseConfigured &&
    dbReachable &&
    surahsCount === 114 &&
    ayahsCount === 6236 &&
    siteSettingsLoaded;

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      appEnv: process.env.APP_ENV || process.env.NODE_ENV || "development",
      supabaseConfigured,
      missingEnvVars,
      dbReachable,
      surahsCount,
      ayahsCount,
      siteSettingsLoaded,
      timestamp: new Date().toISOString(),
    },
    { status: healthy ? 200 : 503 }
  );
}

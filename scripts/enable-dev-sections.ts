import { loadLocalEnv } from "./env-loader";
import { createClient } from "@supabase/supabase-js";
import {
  LAUNCH_MODE_VISIBILITY_DEFAULTS,
  type VisibilityKey,
} from "../src/config/visibility";

loadLocalEnv();

const ALLOWED_DEV_REF = "kcyqjtbgzoiyqdgygpdb";

const STAY_DISABLED_KEYS: ReadonlySet<VisibilityKey> = new Set<VisibilityKey>([
  "online_payments_enabled",
  "live_sessions_enabled",
  "page_live_sessions",
  "module_recitation_submissions",
]);

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "";
  const serviceKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    "";

  if (
    process.env.APP_ENV === "production" ||
    process.env.VERCEL_ENV === "production"
  ) {
    throw new Error(
      "REFUSED: enable-dev-sections.ts cannot run in production environments."
    );
  }

  if (!url.includes(ALLOWED_DEV_REF)) {
    throw new Error(
      `REFUSED: target Supabase URL does not match allowed dev project (${ALLOWED_DEV_REF}).`
    );
  }

  if (!serviceKey) {
    throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY / SUPABASE_SECRET_KEY.");
  }

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: settings, error: readErr } = await admin
    .from("site_settings")
    .select("id, project_environment, visibility_registry")
    .limit(1)
    .single();

  if (readErr || !settings) {
    throw new Error(`Failed reading site_settings: ${readErr?.message}`);
  }

  if (settings.project_environment === "production") {
    throw new Error(
      "REFUSED: site_settings.project_environment is marked 'production'."
    );
  }

  const nextRegistry: Record<string, boolean> = {};
  for (const key of Object.keys(
    LAUNCH_MODE_VISIBILITY_DEFAULTS
  ) as VisibilityKey[]) {
    nextRegistry[key] = !STAY_DISABLED_KEYS.has(key);
  }

  const { error: updErr } = await admin
    .from("site_settings")
    .update({ visibility_registry: nextRegistry })
    .eq("id", settings.id);

  if (updErr) {
    throw new Error(`Failed updating visibility_registry: ${updErr.message}`);
  }

  const enabledCount = Object.values(nextRegistry).filter(Boolean).length;
  const disabledKeys = Object.entries(nextRegistry)
    .filter(([, v]) => !v)
    .map(([k]) => k);

  console.log(
    JSON.stringify(
      {
        ok: true,
        projectRef: ALLOWED_DEV_REF,
        enabledCount,
        disabledKeys,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});

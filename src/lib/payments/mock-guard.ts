import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isPreviewDeployEnv } from "@/config/public-env";
import type { Database } from "@/lib/supabase/types";

const PROD_ENV_VALUES = new Set(["production", "prod"]);

function isTruthyProd(val: string | undefined): boolean {
  return Boolean(val && PROD_ENV_VALUES.has(val.trim().toLowerCase()));
}

/**
 * True when ANY explicit production environment marker or project ref matches.
 * Note: `NODE_ENV === "production"` alone also disables mock payments at runtime
 * unless `ENABLE_MOCK_PAYMENTS=true` is explicitly set in a non-production env.
 */
export function isProductionDeployMarker(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (
    isTruthyProd(env.APP_ENV) ||
    isTruthyProd(env.VERCEL_ENV) ||
    isTruthyProd(env.SUPABASE_ENV) ||
    isTruthyProd(env.ITQAN_ENV)
  ) {
    return true;
  }

  const prodRef = env.PRODUCTION_SUPABASE_PROJECT_REF?.trim();
  const targetUrl = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (prodRef && targetUrl && targetUrl.includes(prodRef)) {
    return true;
  }

  return false;
}

/**
 * Synchronous environment gate for MockPaymentProvider & mock webhooks:
 * 1) Always FALSE if APP_ENV / VERCEL_ENV / SUPABASE_ENV / ITQAN_ENV === "production"
 *    or PRODUCTION_SUPABASE_PROJECT_REF matches NEXT_PUBLIC_SUPABASE_URL.
 * 2) When NODE_ENV === "production", requires explicit deploy flag `ENABLE_MOCK_PAYMENTS=true`
 *    (and never allowed if step 1 is true).
 */
export function isMockPaymentEnvAllowed(
  env: Record<string, string | undefined> = process.env
): boolean {
  if (isProductionDeployMarker(env)) {
    return false;
  }

  if (env.NODE_ENV === "production") {
    return env.ENABLE_MOCK_PAYMENTS === "true";
  }

  return true;
}

async function readDbProjectEnvironment(
  admin: SupabaseClient<Database>
): Promise<string | null> {
  try {
    const { data, error } = await admin
      .from("site_settings")
      .select("project_environment")
      .eq("id", 1)
      .maybeSingle();

    if (error || !data) return null;
    return (
      (data as { project_environment?: string }).project_environment ?? null
    );
  } catch {
    return null;
  }
}

function makeServiceClient(
  env: Record<string, string | undefined>
): SupabaseClient<Database> | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return createClient<Database>(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Full runtime guard combining env flags AND `site_settings.project_environment`.
 */
export async function isMockPaymentRuntimeAllowed(
  admin?: SupabaseClient<Database>,
  env: Record<string, string | undefined> = process.env
): Promise<boolean> {
  if (!isMockPaymentEnvAllowed(env)) {
    return false;
  }

  const client = admin ?? makeServiceClient(env);

  if (!client) {
    return true;
  }

  const dbEnv = await readDbProjectEnvironment(client);
  if (isTruthyProd(dbEnv ?? undefined)) {
    return false;
  }

  return true;
}

/**
 * Startup & production-build assertion:
 * Fails immediately if a production deployment (by env marker OR DB marker) has
 * `ENABLE_MOCK_PAYMENTS=true` OR an active `mock_gateway` / `provider = 'mock'`
 * payment method enabled in `public.payment_methods`.
 */
export async function assertProductionBootSafety(
  admin?: SupabaseClient<Database>,
  env: Record<string, string | undefined> = process.env
): Promise<void> {
  const deployProd = isProductionDeployMarker(env);
  const deployPreview = isPreviewDeployEnv(env);

  const client = admin ?? makeServiceClient(env);

  const dbProjectEnv = client ? await readDbProjectEnvironment(client) : null;
  const dbIsProd = isTruthyProd(dbProjectEnv ?? undefined);

  if (deployPreview && dbIsProd) {
    throw new Error(
      "SECURITY FATAL: Preview deployment (VERCEL_ENV=preview) must target the DEV Supabase project, never production."
    );
  }

  if (deployProd && client && !dbIsProd) {
    throw new Error(
      `SECURITY FATAL: Production build/runtime cannot point to a non-production database (site_settings.project_environment=${dbProjectEnv ?? "unknown"}).`
    );
  }

  const isProdTarget = deployProd || dbIsProd;

  if (!isProdTarget) {
    return;
  }

  if (env.ENABLE_MOCK_PAYMENTS === "true") {
    throw new Error(
      "SECURITY FATAL: ENABLE_MOCK_PAYMENTS=true is forbidden in production."
    );
  }

  if (client) {
    const { data: mockMethods, error } = await client
      .from("payment_methods")
      .select("id, code")
      .eq("provider", "mock")
      .eq("is_enabled", true)
      .is("deleted_at", null);

    if (!error && mockMethods && mockMethods.length > 0) {
      const codes = mockMethods.map((m) => m.code).join(", ");
      throw new Error(
        `SECURITY FATAL: Mock payment method (${codes}) is enabled in a production environment. Disable mock_gateway before building/booting production.`
      );
    }
  }
}

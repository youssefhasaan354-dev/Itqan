import { createClient } from "@supabase/supabase-js";

const PROD_ENV_VALUES = new Set(["production", "prod"]);

function isTruthyProd(val: string | undefined): boolean {
  return Boolean(val && PROD_ENV_VALUES.has(val.trim().toLowerCase()));
}

/**
 * Prevents test-user provisioning and demo seeding from ever running against a
 * production database or without explicit opt-in (`ALLOW_TEST_USERS=true`).
 *
 * How a production project is identified:
 * 1. Explicit env markers: `APP_ENV`, `VERCEL_ENV`, `SUPABASE_ENV`, or `ITQAN_ENV` === "production"
 * 2. Matching `PRODUCTION_SUPABASE_PROJECT_REF` inside `NEXT_PUBLIC_SUPABASE_URL`
 * 3. Database-level marker: `site_settings.project_environment === "production"`
 */
export async function assertSafeTestDatabase(): Promise<{
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
}> {
  if (process.env.ALLOW_TEST_USERS !== "true") {
    throw new Error(
      "TEST GUARD BLOCKED: Refusing to create test/demo users because ALLOW_TEST_USERS is not set to 'true'."
    );
  }

  if (
    isTruthyProd(process.env.APP_ENV) ||
    isTruthyProd(process.env.VERCEL_ENV) ||
    isTruthyProd(process.env.SUPABASE_ENV) ||
    isTruthyProd(process.env.ITQAN_ENV)
  ) {
    throw new Error(
      "TEST GUARD BLOCKED: Production environment marker detected (APP_ENV/VERCEL_ENV/SUPABASE_ENV/ITQAN_ENV)."
    );
  }

  const supabaseUrl =
    process.env.TEST_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.TEST_SUPABASE_ANON_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey =
    process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error(
      "TEST GUARD BLOCKED: Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  const prodRef = process.env.PRODUCTION_SUPABASE_PROJECT_REF?.trim();
  if (prodRef && supabaseUrl.includes(prodRef)) {
    throw new Error(
      `TEST GUARD BLOCKED: Target Supabase URL matches PRODUCTION_SUPABASE_PROJECT_REF (${prodRef}).`
    );
  }

  // Database-level production marker check (if project_environment column exists)
  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data, error } = await adminClient
    .from("site_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (!error && data && typeof data === "object") {
    const record = data as Record<string, unknown>;
    if (record.project_environment === "production") {
      throw new Error(
        "TEST GUARD BLOCKED: Target database is marked site_settings.project_environment = 'production'."
      );
    }
  }

  return { supabaseUrl, anonKey, serviceKey };
}

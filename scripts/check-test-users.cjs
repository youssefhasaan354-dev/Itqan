/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Throwaway Test User Audit & Cleanup (`scripts/check-test-users.cjs`)
 *
 * Safety invariants:
 * 1. Refuses to run unless `ALLOW_TEST_USERS=true` is explicitly set.
 * 2. Refuses to run against any production-marked environment (env flags,
 *    `PRODUCTION_SUPABASE_PROJECT_REF`, or `site_settings.project_environment === "production"`).
 * 3. Only deletes users whose email strictly matches THROWAWAY_TEST_EMAIL_RE
 *    (`^(rls|e2e)_[a-z0-9_]+@example\.invalid$`).
 */
const dns = require("node:dns");
const fs = require("node:fs");
const path = require("node:path");
const { createClient } = require("@supabase/supabase-js");

dns.setDefaultResultOrder("ipv4first");

const PROD_ENV_VALUES = new Set(["production", "prod"]);
const THROWAWAY_TEST_EMAIL_RE = /^(?:rls|e2e)_[a-z0-9_]+@example\.invalid$/i;

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (!process.env[k]) process.env[k] = v;
  }
}

function isProdMarker(val) {
  return Boolean(val && PROD_ENV_VALUES.has(String(val).trim().toLowerCase()));
}

async function main() {
  loadEnvLocal();

  if (process.env.ALLOW_TEST_USERS !== "true") {
    throw new Error(
      "GUARD BLOCKED: Refusing to inspect/delete test users unless ALLOW_TEST_USERS=true is explicitly set."
    );
  }

  if (
    isProdMarker(process.env.APP_ENV) ||
    isProdMarker(process.env.VERCEL_ENV) ||
    isProdMarker(process.env.SUPABASE_ENV) ||
    isProdMarker(process.env.ITQAN_ENV)
  ) {
    throw new Error("GUARD BLOCKED: Production environment variable detected.");
  }

  const supabaseUrl =
    process.env.TEST_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey =
    process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "GUARD BLOCKED: Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  const prodRef = process.env.PRODUCTION_SUPABASE_PROJECT_REF?.trim();
  if (prodRef && supabaseUrl.includes(prodRef)) {
    throw new Error(
      `GUARD BLOCKED: Target Supabase URL matches PRODUCTION_SUPABASE_PROJECT_REF (${prodRef}).`
    );
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: settings, error: settingsErr } = await supabase
    .from("site_settings")
    .select("project_environment, updated_by")
    .eq("id", 1)
    .single();

  if (settingsErr) {
    throw new Error(`Failed verifying site_settings: ${settingsErr.message}`);
  }
  if (settings?.project_environment === "production") {
    throw new Error(
      "GUARD BLOCKED: Target database is marked site_settings.project_environment = 'production'."
    );
  }

  const allThrowawayUsers = [];
  let page = 1;
  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage: 100,
    });
    if (error) throw new Error(`Failed listing users: ${error.message}`);
    const users = data?.users ?? [];
    for (const u of users) {
      if (u.email && THROWAWAY_TEST_EMAIL_RE.test(u.email)) {
        allThrowawayUsers.push(u);
      }
    }
    if (users.length < 100) break;
    page += 1;
  }

  process.stdout.write(
    `Found ${allThrowawayUsers.length} throwaway test user(s).\n`
  );
  if (allThrowawayUsers.length === 0) return;

  for (const u of allThrowawayUsers) {
    if (settings?.updated_by === u.id) {
      await supabase
        .from("site_settings")
        .update({ updated_by: null })
        .eq("id", 1);
    }
    // Remove only test-prefixed courses/orders/media owned by throwaway users if any crashed mid-run
    const { error: ordErr } = await supabase
      .from("orders")
      .delete()
      .eq("user_id", u.id)
      .or("order_number.ilike.ORD-rls%,order_number.ilike.ITQ-RLS-%");
    if (ordErr) console.warn("orders cleanup warn:", ordErr.message);

    const { error: crErr1 } = await supabase
      .from("courses")
      .delete()
      .eq("teacher_id", u.id)
      .ilike("slug", "rls_%");
    if (crErr1) console.warn("courses rls cleanup warn:", crErr1.message);

    const { error: crErr2 } = await supabase
      .from("courses")
      .delete()
      .eq("teacher_id", u.id)
      .ilike("slug", "qa-%");
    if (crErr2) console.warn("courses qa cleanup warn:", crErr2.message);

    await supabase
      .from("live_sessions")
      .delete()
      .eq("teacher_id", u.id)
      .ilike("title_ar", "%RLS%");

    await supabase
      .from("media_assets")
      .delete()
      .eq("uploaded_by", u.id)
      .ilike("storage_path", "rls_%");

    await supabase
      .from("recitation_submissions")
      .delete()
      .or(`student_id.eq.${u.id},teacher_id.eq.${u.id}`);

    await supabase
      .from("hifz_assignments")
      .delete()
      .or(`student_id.eq.${u.id},teacher_id.eq.${u.id}`);

    await supabase.from("guardian_consents").delete().eq("student_id", u.id);

    const { error: delErr } = await supabase.auth.admin.deleteUser(u.id);
    if (delErr) {
      console.error(`Failed deleting test user ${u.email}: ${delErr.message}`);
      continue;
    }
    process.stdout.write(`Deleted throwaway test user: ${u.email}\n`);
  }

  // Final count check
  const { data: verifyData } = await supabase.auth.admin.listUsers({
    page: 1,
    perPage: 100,
  });
  const remaining = (verifyData?.users ?? []).filter(
    (u) => u.email && THROWAWAY_TEST_EMAIL_RE.test(u.email)
  );
  process.stdout.write(`Remaining throwaway test users: ${remaining.length}\n`);
  if (remaining.length > 0) {
    throw new Error(
      `Leftover test users remain: ${remaining.map((u) => u.email).join(", ")}`
    );
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

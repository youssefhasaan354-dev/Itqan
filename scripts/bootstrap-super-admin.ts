/**
 * One-Time Super Admin Bootstrap Script (`scripts/bootstrap-super-admin.ts`)
 *
 * Creates the very first `super_admin` user securely via the Supabase Service Role
 * API — NEVER via public signup. Refuses to run if an active `super_admin`
 * already exists in `public.profiles`.
 *
 * Usage:
 *   pnpm bootstrap:admin -- --email admin@example.com --password "..." --name "المشرف العام"
 *   (or via BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD / BOOTSTRAP_ADMIN_NAME env vars)
 */
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { loadLocalEnv } from "./env-loader";

const bootstrapSchema = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z
    .string()
    .min(12, "Bootstrap password must be at least 12 characters"),
  fullName: z.string().trim().min(2, "Full name is required"),
});

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

async function main() {
  loadLocalEnv();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
    );
  }

  const parsed = bootstrapSchema.safeParse({
    email: readArg("--email") ?? process.env.BOOTSTRAP_ADMIN_EMAIL,
    password: readArg("--password") ?? process.env.BOOTSTRAP_ADMIN_PASSWORD,
    fullName:
      readArg("--name") ?? process.env.BOOTSTRAP_ADMIN_NAME ?? "المشرف العام",
  });

  if (!parsed.success) {
    throw new Error(
      `Invalid bootstrap arguments: ${parsed.error.issues.map((i) => i.message).join("; ")}`
    );
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: superRole, error: roleErr } = await admin
    .from("roles")
    .select("id")
    .eq("slug", "super_admin")
    .single();

  if (roleErr || !superRole) {
    throw new Error(
      "super_admin role missing from public.roles. Apply migrations first."
    );
  }

  const { count: existingCount, error: countErr } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("role_id", superRole.id)
    .is("deleted_at", null);

  if (countErr) throw countErr;
  if ((existingCount ?? 0) > 0) {
    throw new Error(
      "BOOTSTRAP REFUSED: An active super_admin already exists. Manage additional admins from /admin/users."
    );
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser(
    {
      email: parsed.data.email,
      password: parsed.data.password,
      email_confirm: true,
      user_metadata: { full_name: parsed.data.fullName },
    }
  );

  if (createErr || !created.user) {
    throw new Error(
      `Failed creating super_admin user: ${createErr?.message ?? "unknown error"}`
    );
  }

  const { error: profErr } = await admin
    .from("profiles")
    .update({
      role_id: superRole.id,
      full_name: parsed.data.fullName,
    })
    .eq("id", created.user.id);

  if (profErr) throw profErr;

  await admin.from("audit_log").insert({
    actor_id: created.user.id,
    action: "bootstrap_super_admin",
    entity_type: "profiles",
    entity_id: created.user.id,
    after_data: { email: parsed.data.email, role: "super_admin" },
  });

  console.log(
    `Super Admin bootstrapped successfully: ${parsed.data.email} (id=${created.user.id}).`
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

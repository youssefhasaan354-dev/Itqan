import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";

function readLocalEnvFallback(): Record<string, string> {
  const out: Record<string, string> = {};
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m?.[1] && m[2] !== undefined) {
      out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
    }
  }
  return out;
}

function getTestSupabaseAdmin() {
  const fileEnv = readLocalEnvFallback();
  const supaUrl =
    process.env.TEST_SUPABASE_URL ??
    process.env.NEXT_PUBLIC_SUPABASE_URL ??
    fileEnv.NEXT_PUBLIC_SUPABASE_URL;
  const svcKey =
    process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    fileEnv.SUPABASE_SERVICE_ROLE_KEY;
  if (!supaUrl || !svcKey) {
    throw new Error("Missing Supabase env vars for Stage 5 E2E.");
  }
  return createClient(supaUrl, svcKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

test.describe("Stage 5 Email Preferences & One-Click Unsubscribe", () => {
  test("verifies one-click /unsubscribe?token=... updates profiles.email_opt_in_reminders=false without requiring login, and rejects invalid tokens cleanly", async ({
    page,
    request,
    isMobile,
  }) => {
    test.skip(isMobile, "Token unsubscribe DB flow checked once on desktop");
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error("ALLOW_TEST_USERS=true is required for Stage 5 E2E.");
    }

    const admin = getTestSupabaseAdmin();
    const { data: stuRole } = await admin
      .from("roles")
      .select("id")
      .eq("slug", "student")
      .single();

    const email = `rls_stage5_mail_${Date.now()}@example.test`;
    const password = `St5Mail!${Date.now()}Aa1`;
    let userId: string | null = null;

    try {
      const { data: created } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "طالب اختبار البريد" },
      });
      userId = created.user?.id ?? null;
      if (!userId || !stuRole) throw new Error("Failed user setup");

      await admin.from("profiles").upsert({
        id: userId,
        full_name: "طالب اختبار البريد",
        role_id: stuRole.id,
        is_teacher: false,
        email_opt_in_reminders: true,
      });

      const { data: prof } = await admin
        .from("profiles")
        .select("email_unsubscribe_token")
        .eq("id", userId)
        .single();
      const token = prof?.email_unsubscribe_token;
      expect(token).toBeTruthy();

      // 1. Invalid token returns clear error UI & 400/404 API
      const badApi = await request.post("/api/email/unsubscribe", {
        data: { token: "invalid" },
      });
      expect(badApi.status()).toBe(400);

      // 2. Valid one-click GET /unsubscribe?token=... updates opt-in -> false
      await page.goto(`/unsubscribe?token=${encodeURIComponent(token!)}`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("heading", {
          name: "تم إلغاء الاشتراك في رسائل التذكير",
        })
      ).toBeVisible();

      const { data: after } = await admin
        .from("profiles")
        .select("email_opt_in_reminders")
        .eq("id", userId)
        .single();
      expect(after?.email_opt_in_reminders).toBe(false);
    } finally {
      if (userId) {
        await admin.auth.admin.deleteUser(userId);
      }
    }
  });
});

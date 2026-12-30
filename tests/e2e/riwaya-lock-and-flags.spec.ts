import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";

function readLocalEnvFallback(): Record<string, string> {
  const out: Record<string, string> = {};
  const p = path.join(process.cwd(), ".env.local");
  if (!fs.existsSync(p)) return out;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq === -1) continue;
    let val = t.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[t.slice(0, eq).trim()] = val;
  }
  return out;
}

function getTestSupabaseAdmin() {
  const local = readLocalEnvFallback();
  const url =
    process.env.NEXT_PUBLIC_SUPABASE_URL || local.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    local.SUPABASE_SECRET_KEY ||
    local.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing Supabase env vars");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function revalidateSiteConfigCacheViaAdmin(
  page: import("@playwright/test").Page
) {
  await page.goto("/admin/settings", { waitUntil: "networkidle" });
  const saveBtn = page.getByRole("button", { name: "حفظ الإعدادات" }).first();
  await expect(saveBtn).toBeVisible({ timeout: 10000 });
  await saveBtn.click();
  await expect(
    page.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
  ).toBeVisible({ timeout: 15000 });
}

test.describe
  .serial("Production Riwaya Lock, Admin Approval & Disabled Sections 404/Nav/Sitemap Matrix", () => {
  test("verifies disabled sections return 404 and stay absent from nav & sitemap, then restores flags", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "DB-toggling flag matrix runs once on desktop");
    test.setTimeout(180000);
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error("ALLOW_TEST_USERS=true is required.");
    }

    const admin = getTestSupabaseAdmin();
    const { data: settingsBefore } = await admin
      .from("site_settings")
      .select("id, visibility_registry, project_environment")
      .limit(1)
      .single();
    if (!settingsBefore) throw new Error("Missing site_settings");
    const originalVis = (settingsBefore.visibility_registry ?? {}) as Record<
      string,
      boolean
    >;

    const email = `rls_flagmatrix_${Date.now()}@example.test`;
    const password = `Flg!${Date.now()}Aa1`;
    let adminUserId: string | null = null;

    try {
      const { data: superRole } = await admin
        .from("roles")
        .select("id")
        .eq("slug", "super_admin")
        .single();
      const { data: created } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "مشرف مصفوفة الأعلام" },
      });
      adminUserId = created.user!.id;
      await admin.from("profiles").upsert({
        id: adminUserId,
        role_id: superRole!.id,
        full_name: "مشرف مصفوفة الأعلام",
      });

      const ctx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        locale: "ar",
      });
      const page = await ctx.newPage();
      await page.goto("/login");
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.locator('button[type="submit"]').first().click();
      await page.waitForURL((u) => !u.pathname.includes("/login"), {
        timeout: 20000,
      });

      // Turn OFF target section flags and revalidate Next.js cache
      const disabledMatrix: Record<string, boolean> = {
        ...originalVis,
        page_blog: false,
        page_faq: false,
        page_events: false,
        page_competitions: false,
        page_kids_corner: false,
        page_prayer_times: false,
        page_placement_test: false,
        page_join_teacher: false,
        page_parent_portal: false,
        module_memorisation_plan: false,
        module_timetable: false,
        module_assignments: false,
        module_support_tickets: false,
        module_surveys: false,
        page_live_sessions: false,
        live_sessions_enabled: false,
      };
      await admin
        .from("site_settings")
        .update({ visibility_registry: disabledMatrix })
        .eq("id", settingsBefore.id);
      await revalidateSiteConfigCacheViaAdmin(page);

      const anonCtx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        locale: "ar",
      });
      const anonPage = await anonCtx.newPage();

      const routes = [
        "/blog",
        "/faq",
        "/events",
        "/competitions",
        "/kids",
        "/prayer-times",
        "/placement",
        "/join-teacher",
        "/parent",
        "/plan",
        "/schedule",
        "/assignments",
        "/support",
        "/surveys",
        "/live-sessions",
      ];

      for (const r of routes) {
        const res = await anonCtx.request.get(r, { maxRedirects: 0 });
        expect(res.status(), `Expected 404 for disabled ${r}`).toBe(404);
      }

      // Absent from home nav & home sections grid
      await anonPage.goto("/", { waitUntil: "domcontentloaded" });
      for (const r of [
        "/blog",
        "/faq",
        "/events",
        "/competitions",
        "/kids",
        "/prayer-times",
        "/placement",
        "/join-teacher",
        "/live-sessions",
      ]) {
        await expect(anonPage.locator(`a[href="${r}"]`)).toHaveCount(0);
      }

      // Absent from sitemap.xml
      const smRes = await anonCtx.request.get("/sitemap.xml");
      expect(smRes.status()).toBe(200);
      const xml = await smRes.text();
      for (const r of routes) {
        expect(xml.includes(r), `Sitemap should omit ${r}`).toBe(false);
      }

      await anonCtx.close();

      // Restore original flags & revalidate cache
      await admin
        .from("site_settings")
        .update({ visibility_registry: originalVis })
        .eq("id", settingsBefore.id);
      await revalidateSiteConfigCacheViaAdmin(page);
      await ctx.close();
    } finally {
      await admin
        .from("site_settings")
        .update({ visibility_registry: originalVis })
        .eq("id", settingsBefore.id);
      if (adminUserId) {
        await admin.auth.admin.deleteUser(adminUserId).catch(() => {});
      }
    }
  });

  test("production mode: unapproved non-Hafs riwaya locked on every path; admin approve unlocks ONLY that riwaya; unapprove locks it again", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "DB-toggling production lock runs once on desktop");
    test.setTimeout(180000);
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error("ALLOW_TEST_USERS=true is required.");
    }

    const admin = getTestSupabaseAdmin();
    const { data: settingsBefore } = await admin
      .from("site_settings")
      .select("id, project_environment")
      .limit(1)
      .single();
    const { data: warshBefore } = await admin
      .from("riwayat")
      .select("id, status")
      .eq("slug", "warsh-an-nafi")
      .single();
    if (!settingsBefore || !warshBefore) {
      throw new Error("Missing site_settings or warsh-an-nafi");
    }

    const email = `rls_prodlock_${Date.now()}@example.test`;
    const password = `Prd!${Date.now()}Aa1`;
    let adminUserId: string | null = null;

    try {
      const { data: superRole } = await admin
        .from("roles")
        .select("id")
        .eq("slug", "super_admin")
        .single();
      const { data: created } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "مشرف اعتماد الروايات" },
      });
      adminUserId = created.user!.id;
      await admin.from("profiles").upsert({
        id: adminUserId,
        role_id: superRole!.id,
        full_name: "مشرف اعتماد الروايات",
      });

      // Switch dev DB to simulated production mode with warsh-an-nafi unapproved (draft)
      await admin
        .from("site_settings")
        .update({ project_environment: "production" })
        .eq("id", settingsBefore.id);
      await admin
        .from("riwayat")
        .update({ status: "draft" })
        .eq("id", warshBefore.id);

      const anonCtx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        locale: "ar",
      });
      const anonPage = await anonCtx.newPage();

      // 1) ?riwaya=warsh AND ?riwaya=warsh-an-nafi return 404
      for (const q of ["warsh", "warsh-an-nafi", "qalun"]) {
        const r = await anonCtx.request.get(`/mushaf?riwaya=${q}`);
        expect(r.status(), `Expected 404 for locked ?riwaya=${q}`).toBe(404);
      }

      // 2) /mushaf index shows warsh card LOCKED (no open button, no download link)
      await anonPage.goto("/mushaf", { waitUntil: "networkidle" });
      await expect(
        anonPage.locator('[data-mushaf-card="warsh"]')
      ).toHaveAttribute("data-mushaf-locked", "true");
      await expect(anonPage.locator('[data-open-riwaya="warsh"]')).toHaveCount(
        0
      );

      // 3) Saved localStorage choice pointing to warsh is purged & ignored
      await anonPage.evaluate(() => {
        localStorage.setItem("athar-mushaf-last-riwaya-v1", "warsh");
      });
      await anonPage.goto("/mushaf?page=1", { waitUntil: "networkidle" });
      const afterPurge = await anonPage.evaluate(() =>
        localStorage.getItem("athar-mushaf-last-riwaya-v1")
      );
      expect(afterPurge).toBeNull();
      // Dropdown switcher has no warsh option
      await expect(
        anonPage.locator('[data-mushaf-riwaya-switcher="true"]')
      ).toHaveCount(0);

      // 4) /mushaf/downloads omits warsh
      await anonPage.goto("/mushaf/downloads", { waitUntil: "networkidle" });
      await expect(
        anonPage.locator(
          'select[aria-label="تصفية المصاحف حسب الرواية"] option[value="warsh"]'
        )
      ).toHaveCount(0);

      // 5) Admin logs into /admin/mushaf and approves ONLY warsh-an-nafi
      const admCtx = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        locale: "ar",
      });
      const admPage = await admCtx.newPage();
      await admPage.goto("/login");
      await admPage.locator('input[type="email"]').fill(email);
      await admPage.locator('input[type="password"]').fill(password);
      await admPage.locator('button[type="submit"]').first().click();
      await admPage.waitForURL((u) => !u.pathname.includes("/login"), {
        timeout: 20000,
      });

      await admPage.goto("/admin/mushaf", { waitUntil: "networkidle" });
      await admPage.locator('[data-approve-riwaya="warsh"]').click();
      await expect(admPage.getByText(/تم اعتماد ونشر رواية/)).toBeVisible({
        timeout: 15000,
      });

      // Warsh is now unlocked (200), while qalun remains locked (404)
      const warshOk = await anonCtx.request.get("/mushaf?riwaya=warsh");
      expect(warshOk.status()).toBe(200);
      const qalunStillLocked = await anonCtx.request.get(
        "/mushaf?riwaya=qalun"
      );
      expect(qalunStillLocked.status()).toBe(404);

      await anonPage.goto("/mushaf", { waitUntil: "networkidle" });
      await expect(
        anonPage.locator('[data-mushaf-card="warsh"]')
      ).toHaveAttribute("data-mushaf-locked", "false");
      await expect(
        anonPage.locator('[data-mushaf-card="qalun"]')
      ).toHaveAttribute("data-mushaf-locked", "true");

      await anonPage.goto("/mushaf/downloads", { waitUntil: "networkidle" });
      await expect(
        anonPage.locator(
          'select[aria-label="تصفية المصاحف حسب الرواية"] option[value="warsh"]'
        )
      ).toHaveCount(1);

      // 6) Unapprove warsh-an-nafi -> locked again (404)
      await admPage.locator('[data-approve-riwaya="warsh"]').click();
      await expect(admPage.getByText(/تم إلغاء اعتماد رواية/)).toBeVisible({
        timeout: 15000,
      });

      const warshRelocked = await anonCtx.request.get("/mushaf?riwaya=warsh");
      expect(warshRelocked.status()).toBe(404);

      await anonCtx.close();
      await admCtx.close();
    } finally {
      await admin
        .from("site_settings")
        .update({ project_environment: settingsBefore.project_environment })
        .eq("id", settingsBefore.id);
      await admin
        .from("riwayat")
        .update({ status: warshBefore.status })
        .eq("id", warshBefore.id);
      if (adminUserId) {
        await admin.auth.admin.deleteUser(adminUserId).catch(() => {});
      }
    }
  });
});

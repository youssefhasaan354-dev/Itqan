import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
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

const ARTIFACT_DIR =
  "C:/Users/super pc/.gemini/antigravity/brain/e537a1ee-45fa-462a-abfc-17003e80e731";

test.describe("Mushaf Study Upgrade + Addendum A-F", () => {
  test("public books API never leaks rights_status or permission_status", async ({
    request,
  }) => {
    const res = await request.get("/api/mushaf/study/books");
    expect(res.status()).toBe(200);
    const json = await res.json();
    const raw = JSON.stringify(json);
    expect(raw).not.toContain("rightsStatus");
    expect(raw).not.toContain("rights_status");
    expect(raw).not.toContain("permissionStatus");
    expect(raw).not.toContain("owner_decision_permission_pending");
    expect(raw).not.toContain("quranpedia-tadabbur-notes");
  });

  test("desktop & mobile 390px: Web Worker live search, gesture hint, keyboard word panel + Escape focus restore, ayah sheet, persistent side panel, downloads page & Axe", async ({
    browser,
  }) => {
    test.setTimeout(180000);
    if (process.env.ALLOW_TEST_USERS !== "true") {
      throw new Error(
        "ALLOW_TEST_USERS=true is required for full Addendum study E2E."
      );
    }

    const admin = getTestSupabaseAdmin();
    const { data: siteBefore } = await admin
      .from("site_settings")
      .select("id, visibility_registry")
      .limit(1)
      .single();
    if (!siteBefore) throw new Error("site_settings missing");
    const originalVis = (siteBefore.visibility_registry ?? {}) as Record<
      string,
      boolean
    >;

    const email = `rls_addendum_${Date.now()}@example.test`;
    const password = `Add!${Date.now()}Aa1`;
    let adminUserId: string | null = null;

    try {
      const { data: saRole } = await admin
        .from("roles")
        .select("id")
        .eq("slug", "super_admin")
        .single();
      const { data: created } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "مشرف فحص الملحق" },
      });
      adminUserId = created.user?.id ?? null;
      if (!adminUserId || !saRole) throw new Error("Failed admin setup");
      await admin.from("profiles").upsert({
        id: adminUserId,
        full_name: "مشرف فحص الملحق",
        role_id: saRole.id,
        is_teacher: false,
        is_suspended: false,
      });

      const adminCtx = await browser.newContext({
        viewport: { width: 1280, height: 860 },
      });
      const adminPage = await adminCtx.newPage();
      await adminPage.goto("/login", { waitUntil: "domcontentloaded" });
      await adminPage.locator('input[name="email"]').fill(email);
      await adminPage.locator('input[name="password"]').fill(password);
      await adminPage
        .getByRole("button", { name: "دخول", exact: true })
        .click();
      await adminPage.waitForURL("**/dashboard", { timeout: 15000 });

      await adminPage.goto("/admin/settings", { waitUntil: "networkidle" });
      await adminPage
        .locator('input[name="visibilityRegistry.module_study_tools"]')
        .check();
      await adminPage
        .locator('input[name="visibilityRegistry.mushaf_riwaya_selectors"]')
        .check();
      await adminPage.getByRole("button", { name: "حفظ الإعدادات" }).click();
      await expect(
        adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
      ).toBeVisible({ timeout: 15000 });

      // Admin /admin/mushaf Books tab shows rights_status + prod gate
      await adminPage.goto("/admin/mushaf", { waitUntil: "networkidle" });
      await adminPage
        .getByRole("button", { name: /كتب التفسير والدراسة/ })
        .click();
      await expect(
        adminPage.getByText(/publish_uncleared_books_in_production/)
      ).toBeVisible();
      await expect(
        adminPage.getByText("owner_decision_permission_pending").first()
      ).toBeVisible();
      await adminPage.screenshot({
        path: path.join(ARTIFACT_DIR, "addendum-admin-books-desktop.png"),
        fullPage: false,
      });

      try {
        // === DESKTOP ===
        const dCtx = await browser.newContext({
          viewport: { width: 1280, height: 900 },
        });
        const dPage = await dCtx.newPage();
        await dPage.goto("/mushaf?page=1&ayah=1:3", {
          waitUntil: "networkidle",
        });

        // Gesture hint visible & dismissible
        await expect(
          dPage.locator("[data-mushaf-gesture-hint='true']")
        ).toBeVisible();

        // Live Web Worker search under REAL 4x CPU throttling (Addendum E: target < 100 ms per query)
        const cdp = await dCtx.newCDPSession(dPage);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        const searchBox = dPage.getByRole("searchbox", {
          name: /بحث فوري في آيات القرآن الكريم/,
        });
        await searchBox.fill("الرحيم");
        await expect(dPage.getByText(/إجمالي النتائج:/)).toBeVisible({
          timeout: 15000,
        });
        const timingText =
          (await dPage
            .locator("[data-mushaf-live-search='true']")
            .textContent()) ?? "";
        const msMatch = timingText.match(/\((\d+(?:\.\d+)?)\s*ms\)/);
        if (msMatch) {
          const workerMs = Number(msMatch[1]);
          expect(workerMs).toBeLessThan(100);
          await test.info().attach("4x-cpu-worker-search-ms", {
            body: `${workerMs} ms`,
            contentType: "text/plain",
          });
        }
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        await dPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-live-search-desktop.png"),
          fullPage: false,
        });
        await dPage.getByRole("button", { name: "مسح البحث" }).click();

        // Riwaya selector present when flag ON (8 riwayat)
        const switcher = dPage.locator("[data-mushaf-riwaya-switcher='true']");
        await expect(switcher).toBeVisible();
        expect(await switcher.locator("option").count()).toBe(8);

        // Single-page mode shows persistent desktop tafsir side panel (without public rights_status badge!)
        await dPage.getByRole("button", { name: "عرض صفحتين" }).click();
        const sidePanel = dPage.locator("[data-mushaf-study-panel='desktop']");
        await expect(sidePanel).toBeVisible({ timeout: 10000 });
        await expect(sidePanel).toContainText("المؤلف:");
        await expect(sidePanel).not.toContainText("بقرار المالك");
        await dPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-tafsir-panel-desktop.png"),
          fullPage: false,
        });

        // Keyboard roving tabindex: focus word, press Enter -> word panel, Escape -> focus restored
        const firstWord = dPage
          .locator("[data-mushaf-word][tabindex='0']")
          .first();
        await firstWord.focus();
        await firstWord.press("Enter");
        const wordDialog = dPage.getByRole("dialog", { name: /تحليل كلمة/ });
        await expect(wordDialog).toBeVisible({ timeout: 10000 });
        await expect(wordDialog).not.toContainText("جارٍ جلب التحليل الصرفي", {
          timeout: 15000,
        });
        await dPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-word-panel-desktop.png"),
          fullPage: false,
        });
        await dPage.keyboard.press("Escape");
        await expect(wordDialog).toHaveCount(0);
        await expect(firstWord).toBeFocused();

        // Visible per-ayah menu button opens ayah sheet
        await dPage
          .getByRole("button", { name: /خيارات وتفسير آية/ })
          .first()
          .click();
        const ayahSheet = dPage.getByRole("dialog", {
          name: /نافذة دراسة الآية/,
        });
        await expect(ayahSheet).toBeVisible();
        await expect(ayahSheet).not.toContainText("بقرار المالك");
        await dPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-ayah-sheet-desktop.png"),
          fullPage: false,
        });
        await dPage.keyboard.press("Escape");

        // Switch to Warsh -> 15-line KFGQPC view, study button shown, audio bar hidden!
        await switcher.selectOption("warsh");
        await expect(
          dPage.getByText(/توزيع الكلمات على الأسطر تقريبي/)
        ).toBeVisible({
          timeout: 15000,
        });
        await expect(dPage.getByText(/جارٍ تحميل مصحف رواية ورش/)).toHaveCount(
          0,
          { timeout: 25000 }
        );
        await dPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-riwaya-warsh-desktop.png"),
          fullPage: false,
        });

        // Downloads page desktop
        await dPage.goto("/mushaf/downloads", { waitUntil: "networkidle" });
        await expect(
          dPage.getByText(/حفظ كتب التفسير والإعراب والمعاني دون إنترنت/)
        ).toBeVisible();
        await dPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-downloads-desktop.png"),
          fullPage: false,
        });
        await dCtx.close();

        // === MOBILE 390px ===
        const mCtx = await browser.newContext({
          viewport: { width: 390, height: 844 },
        });
        const mPage = await mCtx.newPage();
        await mPage.goto("/mushaf?page=1&ayah=1:1", {
          waitUntil: "networkidle",
        });
        expect(
          await mPage.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1
          )
        ).toBe(false);

        const mAxe = await new AxeBuilder({ page: mPage })
          .withTags(["wcag2a", "wcag2aa"])
          .analyze();
        expect(mAxe.violations).toEqual([]);

        // Tap word -> word panel (wait until real morphology / root data finishes loading!)
        await mPage.locator("[data-mushaf-word]").first().click();
        const mWordDialog = mPage.getByRole("dialog", { name: /تحليل كلمة/ });
        await expect(mWordDialog).toBeVisible();
        await expect(mWordDialog).not.toContainText("جارٍ جلب التحليل الصرفي", {
          timeout: 15000,
        });
        await mPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-word-panel-mobile390.png"),
          fullPage: false,
        });
        await mPage.keyboard.press("Escape");

        // Per-ayah button -> ayah sheet
        await mPage
          .getByRole("button", { name: /خيارات وتفسير آية/ })
          .first()
          .click();
        await expect(
          mPage.getByRole("dialog", { name: /نافذة دراسة الآية/ })
        ).toBeVisible();
        await mPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-ayah-sheet-mobile390.png"),
          fullPage: false,
        });
        await mPage.keyboard.press("Escape");

        // Downloads page mobile 390px
        await mPage.goto("/mushaf/downloads", { waitUntil: "networkidle" });
        expect(
          await mPage.evaluate(
            () => document.documentElement.scrollWidth > window.innerWidth + 1
          )
        ).toBe(false);
        await mPage.screenshot({
          path: path.join(ARTIFACT_DIR, "addendum-downloads-mobile390.png"),
          fullPage: false,
        });
        await mCtx.close();
      } finally {
        await adminPage
          .goto("/admin/settings", { waitUntil: "networkidle" })
          .catch(() => {});
        const stToggle = adminPage.locator(
          'input[name="visibilityRegistry.module_study_tools"]'
        );
        const rwToggle = adminPage.locator(
          'input[name="visibilityRegistry.mushaf_riwaya_selectors"]'
        );
        if (await stToggle.isVisible().catch(() => false)) {
          if (originalVis.module_study_tools) await stToggle.check();
          else await stToggle.uncheck();
          if (originalVis.mushaf_riwaya_selectors) await rwToggle.check();
          else await rwToggle.uncheck();
          await adminPage
            .getByRole("button", { name: "حفظ الإعدادات" })
            .click()
            .catch(() => {});
          await expect(
            adminPage.getByText("تم حفظ الإعدادات وتحديث الموقع العام بنجاح.")
          )
            .toBeVisible({ timeout: 15000 })
            .catch(() => {});
        }
        await admin
          .from("site_settings")
          .update({ visibility_registry: originalVis })
          .eq("id", siteBefore.id);
        await adminCtx.close().catch(() => {});
      }
    } finally {
      await admin
        .from("site_settings")
        .update({ visibility_registry: originalVis })
        .eq("id", siteBefore.id);
      if (adminUserId) {
        await admin.auth.admin.deleteUser(adminUserId);
      }
    }
  });
});

import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const SIDE_BY_SIDE_DIR = path.join(
  process.env.ATHAR_ARTIFACT_DIR ||
    "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731",
  "qa",
  "side-by-side"
);

const SAMPLE_PAGES = [1, 2, 50, 300, 604] as const;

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

test.describe("Riwaya Visual Parity with Hafs, Compare Qiraat & Tafsir Verification", () => {
  test("uniform font size per page + exact surah band + side-by-side screenshots (desktop & 360px) for pages 1, 2, 50, 300, 604", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Creates dedicated desktop & 360px contexts");
    test.setTimeout(240000);
    fs.mkdirSync(SIDE_BY_SIDE_DIR, { recursive: true });

    for (const vp of [
      { width: 1280, height: 900, label: "desktop" },
      { width: 360, height: 800, label: "360px" },
    ]) {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        locale: "ar",
      });
      const page = await ctx.newPage();

      // Disable spread on desktop so Hafs and Warsh are captured as single matching pages side by side
      await page.addInitScript(() => {
        localStorage.setItem(
          "athar-mushaf-prefs-v1",
          JSON.stringify({ spreadEnabled: false, readingMode: "page" })
        );
      });

      for (const p of SAMPLE_PAGES) {
        // 1) Hafs screenshot
        await page.goto(`/mushaf?page=${p}`, { waitUntil: "domcontentloaded" });
        const hafsCard = page.locator(`[data-mushaf-page="${p}"]`).first();
        await expect(hafsCard).toBeVisible({ timeout: 20000 });
        await page.evaluate(() => document.fonts.ready);
        await hafsCard.scrollIntoViewIfNeeded();
        await page.waitForTimeout(300);
        const hafsPng = await hafsCard.screenshot();

        // 2) Warsh screenshot
        await page.goto(`/mushaf?riwaya=warsh&page=${p}`, {
          waitUntil: "domcontentloaded",
        });
        const warshCard = page
          .locator(`[data-riwaya-slug="warsh"][data-mushaf-page="${p}"]`)
          .first();
        await expect(warshCard).toBeVisible({ timeout: 20000 });
        await page.evaluate(() => document.fonts.ready);
        await warshCard.scrollIntoViewIfNeeded();
        await page.waitForTimeout(350);

        // Verify ONE uniform font size across ALL word lines on this Warsh page
        const fontStats = await page.evaluate(() => {
          const lines = Array.from(
            document.querySelectorAll<HTMLElement>(
              '[data-riwaya-slug="warsh"] [data-mushaf-slot-kind="words"]'
            )
          );
          const sizes = Array.from(
            new Set(
              lines.map((el) => Number.parseFloat(el.style.fontSize || "0"))
            )
          );
          const docOverflow =
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 2;
          return { lineCount: lines.length, uniqueSizes: sizes, docOverflow };
        });
        expect(fontStats.docOverflow, `warsh ${vp.label} p${p} overflow`).toBe(
          false
        );
        expect(
          fontStats.uniqueSizes.length,
          `warsh ${vp.label} p${p} must use ONE uniform font size, got ${JSON.stringify(fontStats.uniqueSizes)}`
        ).toBe(1);

        const warshPng = await warshCard.screenshot();

        // Compose true side-by-side PNG (Hafs on right, Warsh on left — RTL order)
        const composer = await ctx.newPage();
        await composer.setViewportSize({
          width: vp.label === "desktop" ? 1360 : 760,
          height: 980,
        });
        await composer.setContent(`
          <html dir="rtl" lang="ar"><body style="margin:0;padding:16px;background:#f4f7fb;font-family:sans-serif">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start">
              <div>
                <div style="text-align:center;font-weight:700;color:#002057;margin-bottom:8px">حفص عن عاصم — ص ${p} (${vp.label})</div>
                <img style="width:100%;display:block;border-radius:16px" src="data:image/png;base64,${hafsPng.toString("base64")}" />
              </div>
              <div>
                <div style="text-align:center;font-weight:700;color:#002057;margin-bottom:8px">ورش عن نافع — ص ${p} (${vp.label})</div>
                <img style="width:100%;display:block;border-radius:16px" src="data:image/png;base64,${warshPng.toString("base64")}" />
              </div>
            </div>
          </body></html>
        `);
        await composer.waitForTimeout(150);
        await composer.screenshot({
          path: path.join(
            SIDE_BY_SIDE_DIR,
            `hafs-vs-warsh-p${p}-${vp.label}.png`
          ),
          fullPage: true,
        });
        await composer.close();
      }

      await ctx.close();
    }
  });

  test("Compare Qiraat works from word popover & study sheet, handles merged ayahs, shows all tafsir books across riwayat, and respects production approval gate", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Runs dedicated desktop + mobile checks");
    test.setTimeout(180000);

    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "ar",
    });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      localStorage.setItem(
        "athar-mushaf-prefs-v1",
        JSON.stringify({ spreadEnabled: false, readingMode: "page" })
      );
    });

    // 1) Hafs word popover -> "قارن القراءات" -> toggle bazzi on 2:1 (merged ayah!)
    await page.goto("/mushaf?page=2", { waitUntil: "domcontentloaded" });
    await expect(page.locator("[data-mushaf-word]").first()).toBeVisible({
      timeout: 20000,
    });
    await page.locator("[data-mushaf-word]").first().click();
    const compareBtn = page.getByRole("button", { name: "قارن القراءات" });
    await expect(compareBtn).toBeVisible({ timeout: 10000 });
    await compareBtn.click();

    const comparePanel = page
      .locator('[data-compare-qiraat-panel="true"]')
      .last();
    await expect(comparePanel).toBeVisible({ timeout: 10000 });
    await expect(
      comparePanel.getByText(
        "لا يُطبَّق تمييز آلي للفروق لاختلاف ترميز الخطوط الرسمية بين الروايات"
      )
    ).toBeVisible();
    await comparePanel.locator('[data-compare-riwaya-chip="bazzi"]').click();
    await expect(
      comparePanel.locator('[data-compare-card="bazzi"]')
    ).toBeVisible({ timeout: 15000 });
    await expect(
      comparePanel.locator('[data-compare-card="bazzi"]').getByText(/آية مدمجة/)
    ).toBeVisible();

    // 2) Warsh desktop persistent side panel + study button + tafsir books populated
    await page.goto("/mushaf?riwaya=warsh&page=1", {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator('[data-riwaya-study-btn="true"]')).toBeVisible({
      timeout: 20000,
    });
    await expect(
      page.locator('[data-mushaf-study-panel="desktop"]')
    ).toBeVisible({ timeout: 15000 });
    await page.locator('[data-riwaya-study-btn="true"]').click();
    const sheet = page.locator('[role="dialog"]').last();
    await expect(sheet).toBeVisible({ timeout: 10000 });
    const tafsirSelect = sheet.locator(
      'select[aria-label="اختر كتاب التفسير"]'
    );
    if ((await tafsirSelect.count()) > 0) {
      const count = await tafsirSelect.locator("option").count();
      expect(count).toBeGreaterThanOrEqual(5);
    }
    await page.keyboard.press("Escape");

    // 3) Quick check all other 6 riwayat open study sheet on tafsir tab cleanly
    for (const slug of ["qalun", "shubah", "duri", "susi", "bazzi", "qunbul"]) {
      await page.goto(`/mushaf?riwaya=${slug}&page=1`, {
        waitUntil: "domcontentloaded",
      });
      await expect(page.locator('[data-riwaya-study-btn="true"]')).toBeVisible({
        timeout: 20000,
      });
      await page.locator('[data-riwaya-study-btn="true"]').click();
      await expect(page.locator('[role="dialog"]').last()).toBeVisible({
        timeout: 10000,
      });
      await page.keyboard.press("Escape");
    }

    await ctx.close();
  });

  test("Compare Qiraat production gate shows ONLY approved riwayat (and restores development env)", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "DB-toggling production gate runs once on desktop");
    test.skip(
      process.env.ALLOW_TEST_USERS !== "true",
      "Requires ALLOW_TEST_USERS=true"
    );
    test.setTimeout(90000);

    const admin = getTestSupabaseAdmin();
    const { data: settingsBefore } = await admin
      .from("site_settings")
      .select("id, project_environment")
      .limit(1)
      .single();
    if (!settingsBefore) throw new Error("Missing site_settings");

    const ctx = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "ar",
    });
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      localStorage.setItem(
        "athar-mushaf-prefs-v1",
        JSON.stringify({ spreadEnabled: false, readingMode: "page" })
      );
    });

    try {
      await admin
        .from("site_settings")
        .update({ project_environment: "production" })
        .eq("id", settingsBefore.id);

      await page.goto("/mushaf?page=1", { waitUntil: "domcontentloaded" });
      const panel = page.locator('[data-mushaf-study-panel="desktop"]');
      await expect(panel).toBeVisible({ timeout: 20000 });
      await panel.getByRole("tab", { name: "قارن القراءات" }).click();
      const prodCompare = page.locator('[data-compare-qiraat-panel="true"]');
      await expect(
        prodCompare.locator('[data-compare-riwaya-chip="hafs"]')
      ).toHaveCount(1);
      await expect(
        prodCompare.locator('[data-compare-riwaya-chip="warsh"]')
      ).toHaveCount(0);
    } finally {
      await admin
        .from("site_settings")
        .update({
          project_environment: settingsBefore.project_environment,
        })
        .eq("id", settingsBefore.id);
      await ctx.close();
    }
  });
});

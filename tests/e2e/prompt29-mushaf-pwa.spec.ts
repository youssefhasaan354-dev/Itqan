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

test.describe("Prompt 2.9: Mushaf Reader Polish, Width Overflow 360-1920, & Installable PWA", () => {
  test("validates /manifest.webmanifest and /api/pwa/config cleanly", async ({
    request,
  }) => {
    const res = await request.get("/manifest.webmanifest");
    expect(res.status()).toBe(200);
    const manifest = (await res.json()) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      dir: string;
      lang: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; purpose?: string }>;
      shortcuts: Array<{ url: string }>;
    };

    expect(manifest.name.length).toBeGreaterThan(1);
    expect(manifest.start_url).toBe("/mushaf");
    expect(manifest.display).toBe("standalone");
    expect(manifest.dir).toBe("rtl");
    expect(manifest.lang).toBe("ar");
    expect(manifest.theme_color).toBe("#002057");
    expect(manifest.background_color).toBe("#FFFFFF");
    expect(manifest.icons.some((i) => i.sizes === "192x192")).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === "512x512")).toBe(true);
    expect(manifest.icons.some((i) => i.purpose === "maskable")).toBe(true);
    expect(manifest.shortcuts.some((s) => s.url === "/mushaf")).toBe(true);

    const cfgRes = await request.get("/api/pwa/config");
    expect(cfgRes.status()).toBe(200);
    const cfg = (await cfgRes.json()) as { pwaKillSwitch: boolean };
    expect(typeof cfg.pwaKillSwitch).toBe("boolean");
  });

  test("deep link ?edition=&page=&ayah=, hizb, continuous mode, sepia theme, and overflow check 360..1920", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(90000);
    // Deep link to Al-Baqarah page 2, ayah 3
    await page.goto("/mushaf?edition=hafs-default&page=2&ayah=2:3&mode=page");
    await expect(page.getByText(/سورة البقرة.*آية ٣/).first()).toBeVisible();

    // Switch reading theme to sepia & back
    const themeSelect = page.getByLabel("مظهر صفحة المصحف");
    await themeSelect.selectOption("sepia");
    await expect(page.locator("article.mushaf-theme-sepia")).toBeVisible();
    await themeSelect.selectOption("default");

    // Continuous mode loads next page dynamically via /api/mushaf/page
    await page.getByRole("button", { name: "متواصل" }).click();
    const loadNextBtn = page.getByRole("button", {
      name: /متابعة قراءة الصفحة/,
    });
    await expect(loadNextBtn).toBeVisible();
    await loadNextBtn.click();
    await expect(loadNextBtn).toContainText("٤");

    // Back to page mode and test width & font overflow (desktop vs mobile)
    await page.getByRole("button", { name: "صفحات" }).click();
    const widths = isMobile ? [360, 390] : [768, 1024, 1280, 1920];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/mushaf?page=255");
      await page.getByRole("button", { name: "ك+", exact: true }).click();
      await page.waitForTimeout(200);

      const overflowReport = await page.evaluate(() => {
        const docOverflow =
          document.documentElement.scrollWidth > window.innerWidth + 2;
        const madani = document.querySelector<HTMLElement>(
          '[data-mushaf-frame="madani"]'
        );
        const madaniVisible = madani !== null && madani.offsetParent !== null;
        const madaniOverflow = madaniVisible
          ? madani.scrollWidth > madani.clientWidth + 2
          : false;
        return { docOverflow, madaniOverflow };
      });
      expect(overflowReport.docOverflow).toBe(false);
      expect(overflowReport.madaniOverflow).toBe(false);
    }
  });

  test("offline pack download/delete, offline visited mushaf navigation, and never serving cached /dashboard", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "SW offline lifecycle checked on desktop chromium");
    test.setTimeout(90000);

    const context = await browser.newContext({ serviceWorkers: "allow" });
    const page = await context.newPage();

    // 1) Load /mushaf so SW installs and activates
    await page.goto("/mushaf?page=1");
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    // Reload once so SW controls /mushaf and caches the page + assets
    await page.reload({ waitUntil: "networkidle" });

    // 2) Open Offline Pack Drawer -> Download Mushaf Pack -> Verify -> Delete
    const offlineBtn = page.getByRole("button", {
      name: /تحميل المصحف دون إنترنت|متاح دون إنترنت/,
    });
    if (await offlineBtn.isVisible()) {
      await offlineBtn.click();
      await expect(
        page.getByText("إدارة الحفظ والقراءة دون إنترنت")
      ).toBeVisible();

      const dlBtn = page.getByRole("button", {
        name: /تحميل المصحف للقراءة بدون إنترنت|إعادة التحميل والتحقق/,
      });
      await dlBtn.click();
      await expect(page.getByText("محفوظ وموثَّق")).toBeVisible({
        timeout: 30000,
      });

      // Delete stored pack cleanly
      const deletePackBtn = page
        .locator('[role="dialog"]')
        .getByRole("button", { name: "حذف" })
        .first();
      await deletePackBtn.click();
      await expect(page.getByText("لا توجد حزم محفوظة بعد.")).toBeVisible();

      await page.getByLabel("إغلاق نافذة التخزين دون إنترنت").click();
    }

    // 3) Go offline: visited /mushaf must still render Quran text cleanly; uncached/auth routes never serve stale private HTML
    await context.setOffline(true);
    await page.goto("/mushaf?page=1");
    await expect(
      page.locator('article h2:has-text("سورة الفاتحة"):visible').first()
    ).toBeVisible();

    await page.goto("/dashboard").catch(() => {});
    // Must hit network fail -> offline fallback (/offline shell) or browser error, NEVER stale dashboard HTML
    const hasAdminOrDashboardHeading = await page
      .getByRole("heading", { name: /لوحة الطالب|مقرراتي/ })
      .isVisible()
      .catch(() => false);
    expect(hasAdminOrDashboardHeading).toBe(false);

    // Verify SW Kill Switch message unregisters cleanly
    await context.setOffline(false);
    await page.goto("/mushaf?page=1");
    await page.evaluate(async () => {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const r of regs) {
        r.active?.postMessage({ type: "KILL_SWITCH" });
      }
    });
    await expect
      .poll(
        async () =>
          page.evaluate(
            async () =>
              (await navigator.serviceWorker.getRegistrations()).length
          ),
        { timeout: 6000 }
      )
      .toBe(0);

    await context.close();
  });

  test("Step 0: authenticated /mushaf navigation shows user bookmarks instead of stale anonymous cached copy", async ({
    browser,
    isMobile,
  }) => {
    test.skip(
      isMobile,
      "SW auth cache regression verified on desktop chromium"
    );
    test.setTimeout(90000);

    const fileEnv = readLocalEnvFallback();
    const supaUrl =
      process.env.TEST_SUPABASE_URL ??
      process.env.NEXT_PUBLIC_SUPABASE_URL ??
      fileEnv.NEXT_PUBLIC_SUPABASE_URL;
    const svcKey =
      process.env.TEST_SUPABASE_SERVICE_ROLE_KEY ??
      process.env.SUPABASE_SERVICE_ROLE_KEY ??
      fileEnv.SUPABASE_SERVICE_ROLE_KEY;
    if (process.env.ALLOW_TEST_USERS !== "true" || !supaUrl || !svcKey) {
      throw new Error(
        "ALLOW_TEST_USERS=true and Supabase env vars are required for SW auth regression test."
      );
    }

    const admin = createClient(supaUrl, svcKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: stuRole } = await admin
      .from("roles")
      .select("id")
      .eq("slug", "student")
      .single();

    const email = `rls_sw_repro_${Date.now()}@example.test`;
    const password = `SwRepro!${Date.now()}Aa1`;
    let userId: string | null = null;

    const context = await browser.newContext({ serviceWorkers: "allow" });
    const page = await context.newPage();

    try {
      const { data: created } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: "طالب التحقق من الكاش" },
      });
      userId = created.user?.id ?? null;
      if (!userId || !stuRole)
        throw new Error("Failed creating throwaway user");

      await admin.from("profiles").upsert({
        id: userId,
        full_name: "طالب التحقق من الكاش",
        role_id: stuRole.id,
        is_teacher: false,
        is_suspended: false,
      });

      await admin.from("bookmarks").insert({
        user_id: userId,
        target_type: "ayah",
        surah_number: 1,
        ayah_number: 1,
        mushaf_page: 1,
        label_ar: "علامة الفاتحة ١",
      });

      // 1) Visit /mushaf anonymously -> SW installs & caches anonymous page
      await page.goto("/mushaf?page=1");
      await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
      });
      await page.reload({ waitUntil: "networkidle" });
      await expect(
        page.getByText("سجّل لحفظ العلامات والملاحظات")
      ).toBeVisible();

      // 2) Log in via /login cleanly in the same browser context (with SW active)
      await page.goto("/login", { waitUntil: "networkidle" });
      await page.locator('input[type="email"]').fill(email);
      await page.locator('input[type="password"]').fill(password);
      await page.locator('button[type="submit"]').click();
      await page.waitForURL(/\/dashboard/, { timeout: 15000 });

      // 3) Return to /mushaf?page=1 -> MUST receive fresh authenticated SSR showing bookmarks!
      await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });
      await expect(page.getByText("علاماتك المرجعية")).toBeVisible({
        timeout: 8000,
      });
      await expect(page.getByText("علامة الفاتحة ١")).toBeVisible();
      await expect(page.getByText("سجّل لحفظ العلامات والملاحظات")).toHaveCount(
        0
      );
    } finally {
      if (userId) {
        await admin.auth.admin.deleteUser(userId).catch(() => {});
      }
      await context.close();
    }
  });
});

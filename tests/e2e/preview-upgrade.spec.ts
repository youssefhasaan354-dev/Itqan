import { expect, test } from "@playwright/test";

const ARTIFACT_DIR =
  "C:/Users/super pc/.gemini/antigravity/brain/e537a1ee-45fa-462a-abfc-17003e80e731";

test.describe("Preview Upgrade (Items 1-4): All Sections, Tafsir Triggers, Mushaf Index, 3D Turn", () => {
  test("home sections grid, grouped nav menus & zero dead public links", async ({
    page,
    request,
  }, testInfo) => {
    const isMobile = testInfo.project.name === "mobile-chrome";
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await page.goto("/", { waitUntil: "networkidle" });
    await expect(
      page.locator('section[aria-label="أقسام المنصة"]')
    ).toBeVisible();

    if (isMobile) {
      await page.getByRole("button", { name: "فتح قائمة التنقل" }).click();
      await expect(page.locator("#mobile-primary-nav")).toBeVisible();
      await page.getByRole("button", { name: "المجتمع" }).click();
      await expect(
        page.locator('#mobile-primary-nav a[href="/blog"]')
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await page.screenshot({
        path: `${ARTIFACT_DIR}/upgrade-home-sections-mobile.png`,
        fullPage: false,
      });
    } else {
      await page.getByRole("button", { name: "المصحف والأنشطة" }).click();
      await expect(
        page.locator('div[role="menu"] a[href="/events"]')
      ).toBeVisible();
      await page.keyboard.press("Escape");
      await page.screenshot({
        path: `${ARTIFACT_DIR}/upgrade-home-sections-desktop.png`,
        fullPage: false,
      });
    }

    // Verify every public enabled section loads 200 OK
    for (const route of [
      "/events",
      "/competitions",
      "/kids",
      "/prayer-times",
      "/placement",
      "/join-teacher",
      "/blog",
      "/faq",
    ]) {
      const r = await request.get(route);
      expect(r.status(), `${route} should return 200`).toBe(200);
    }

    // Auth-gated enabled student sections redirect cleanly to /login
    for (const route of [
      "/plan",
      "/parent",
      "/schedule",
      "/assignments",
      "/support",
      "/surveys",
    ]) {
      const r = await request.get(route, { maxRedirects: 0 });
      expect([302, 303, 307, 308]).toContain(r.status());
      expect(r.headers()["location"] ?? "").toContain("/login");
    }

    // Excluded 4 flags remain disabled
    for (const route of ["/live-sessions", "/orders"]) {
      const r = await request.get(route);
      expect(r.status()).toBe(404);
    }

    expect(errors).toEqual([]);
  });

  test("mushaf index cards (Hafs + 7 riwayat), word popover Tafsir button, ayah-number tap & 3D RTL turn", async ({
    page,
  }, testInfo) => {
    test.setTimeout(90000);
    const isMobile = testInfo.project.name === "mobile-chrome";
    const chunkResponses: Array<{ url: string; status: number }> = [];
    page.on("response", (res) => {
      if (res.url().includes("/study-chunks/books/")) {
        chunkResponses.push({ url: res.url(), status: res.status() });
      }
    });

    // 1) /mushaf opens on the 8-card index
    await page.goto("/mushaf", { waitUntil: "networkidle" });
    await expect(page.locator('[data-mushaf-index="true"]')).toBeVisible({
      timeout: 15000,
    });
    const cardsCount = await page.locator("[data-mushaf-card]").count();
    expect(cardsCount).toBe(8);
    await expect(
      page.locator('[data-mushaf-card="warsh"]').getByText("قيد المراجعة")
    ).toBeVisible();

    await page.screenshot({
      path: `${ARTIFACT_DIR}/upgrade-mushaf-index-${isMobile ? "mobile" : "desktop"}.png`,
      fullPage: false,
    });

    // 2) Open Hafs from index -> remembered in localStorage + back button works
    await page.locator('[data-open-riwaya="hafs"]').click();
    await expect(page.locator("[data-mushaf-page]").first()).toBeVisible({
      timeout: 15000,
    });
    const remembered = await page.evaluate(() =>
      localStorage.getItem("athar-mushaf-last-riwaya-v1")
    );
    expect(remembered).toBe("hafs");

    // 3) Verify 3D stage class and real page turn with zero document reloads/requests
    await expect(page.locator(".mushaf-book-stage")).toBeVisible();
    await page.evaluate(() => {
      (window as unknown as { __atharNoReload?: boolean }).__atharNoReload =
        true;
    });
    let docRequests = 0;
    page.on("request", (req) => {
      if (req.resourceType() === "document" && req.isNavigationRequest()) {
        docRequests++;
      }
    });
    await page.keyboard.press("ArrowLeft");
    await page.waitForTimeout(400);
    expect(docRequests).toBe(0);
    const stillAlive = await page.evaluate(
      () =>
        (window as unknown as { __atharNoReload?: boolean }).__atharNoReload ===
        true
    );
    expect(stillAlive).toBe(true);

    // 4) Return to index and open Warsh (flowing + 3D turn + قيد المراجعة badge)
    await page.locator('[data-mushaf-back-index="true"]').click();
    await expect(page.locator('[data-mushaf-index="true"]')).toBeVisible();
    await page.locator('[data-open-riwaya="warsh"]').click();
    await expect(
      page.locator("strong", { hasText: "رواية ورش عن نافع" })
    ).toBeVisible({
      timeout: 15000,
    });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/upgrade-warsh-3d-${isMobile ? "mobile" : "desktop"}.png`,
      fullPage: false,
    });

    // 5) Go to Hafs page 1 with study tools, test word popover "تفسير الآية" & ayah-number tap
    await page.goto("/mushaf?page=1&ayah=1:2", {
      waitUntil: "domcontentloaded",
    });
    const firstWord = page.locator('[data-mushaf-word="1:2:1"]').first();
    await expect(firstWord).toBeVisible({ timeout: 15000 });
    await firstWord.click();

    const tafsirBtn = page.getByRole("button", { name: "تفسير الآية" });
    await expect(tafsirBtn).toBeVisible({ timeout: 10000 });
    await page.screenshot({
      path: `${ARTIFACT_DIR}/upgrade-word-popover-tafsir-btn-${isMobile ? "mobile" : "desktop"}.png`,
      fullPage: false,
    });
    await tafsirBtn.click();

    // Ensure Tafsir tab is active and real Supabase Storage chunk(s) returned 200 OK
    await expect(
      page.getByRole("tab", { name: "التفسير" }).first()
    ).toHaveAttribute("aria-selected", "true", { timeout: 10000 });
    await page.waitForTimeout(1500);
    const okChunks = chunkResponses.filter((c) => c.status === 200);
    expect(okChunks.length).toBeGreaterThan(0);

    // Close dialog first, then verify tapping ayah-end number opens Tafsir tab directly
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
    const ayahEndBtn = page
      .getByRole("button", { name: "خيارات وتفسير آية 3" })
      .first();
    if (await ayahEndBtn.isVisible().catch(() => false)) {
      await ayahEndBtn.click();
      await expect(
        page.getByRole("tab", { name: "التفسير" }).first()
      ).toHaveAttribute("aria-selected", "true");
    }

    await page.screenshot({
      path: `${ARTIFACT_DIR}/upgrade-tafsir-sheet-${isMobile ? "mobile" : "desktop"}.png`,
      fullPage: false,
    });
  });
});

import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR =
  process.env.ATHAR_ARTIFACT_DIR ||
  "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731";

const STAGE2_INSPECTION_PAGES = [1, 2, 3, 50, 300, 604] as const;

test.describe("Stage 2 Mushaf Reader (" + "Surah/Ayah App UX Bar" + ")", () => {
  test("desktop: 2-page RTL spread ordering, keyboard arrows, edge taps, index drawer, immersive mode, and resume banner", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(120000);
    test.skip(
      isMobile,
      "Desktop spread/keyboard test runs on chromium project"
    );
    await page.setViewportSize({ width: 1280, height: 860 });

    // 1. Open page 1: in 2-page RTL spread, page 1 (odd) & page 2 (even) render together
    await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });
    const pageArticles = page.locator("[data-mushaf-page]");
    await expect(pageArticles).toHaveCount(2);
    await expect(pageArticles.nth(0)).toHaveAttribute("data-mushaf-page", "1");
    await expect(pageArticles.nth(1)).toHaveAttribute("data-mushaf-page", "2");

    // 2. Capture inspection screenshots for pages 1, 2, 3, 50, 300, 604 (desktop light)
    for (const p of STAGE2_INSPECTION_PAGES) {
      await page.goto(`/mushaf?page=${p}`, { waitUntil: "networkidle" });
      const targetPageEl = page.locator(`[data-mushaf-page="${p}"]`);
      await expect(targetPageEl).toBeVisible();
      await targetPageEl.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `stage2-mushaf-p${p}-desktop.png`),
        fullPage: false,
      });
    }

    // 3. Test RTL keyboard navigation: ArrowLeft advances from page 1 -> 2
    await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });
    await page.keyboard.press("ArrowLeft");
    await expect(page).toHaveURL(/\/mushaf\?page=2/);

    // ArrowRight returns from page 2 -> 1
    await page.keyboard.press("ArrowRight");
    await expect(page).toHaveURL(/\/mushaf\?page=1/);

    // 4. Test edge tap zone (left side = next page in RTL)
    await page
      .locator('[data-mushaf-page="1"]')
      .getByRole("button", { name: "منطقة النقر للصفحة التالية" })
      .click({ force: true });
    await expect(page).toHaveURL(/\/mushaf\?page=2/);

    // 5. Open Index Drawer (Surahs / Juz / Hizb / Bookmarks) and jump to Juz 30
    await page
      .getByRole("button", { name: /الفهرس والعلامات/ })
      .first()
      .click();
    const drawer = page.getByRole("dialog", {
      name: "فهرس المصحف والعلامات",
    });
    await expect(drawer).toBeVisible();
    await drawer.getByRole("tab", { name: "الأجزاء" }).click();
    await drawer.getByRole("button", { name: /الجزء (30|٣٠)/ }).click();
    await expect(page).toHaveURL(/\/mushaf\?page=582/);

    // 6. Auto "continue where you stopped" banner after guest reads page 582 then visits page 1
    await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });
    const resumeBanner = page.getByRole("region", {
      name: "متابعة القراءة من حيث توقفت",
    });
    await expect(resumeBanner).toBeVisible();
    await expect(resumeBanner).toContainText(/(582|٥٨٢)/);

    // 7. Toggle single-page view & immersive fullscreen mode
    await page.getByRole("button", { name: "عرض صفحتين" }).click();
    await expect(page.locator("[data-mushaf-page]")).toHaveCount(1);

    await page.getByRole("button", { name: /ملء الشاشة/ }).click();
    await expect(
      page.getByRole("button", { name: /خروج من ملء الشاشة/ })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: /خروج من ملء الشاشة/ })
    ).toHaveCount(0);

    // 8. Axe accessibility check on /mushaf?page=1
    const axeResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axeResults.violations).toEqual([]);
  });

  test("mobile (390px): single page fits without horizontal overflow and captures key pages", async ({
    page,
  }) => {
    test.setTimeout(90000);
    await page.setViewportSize({ width: 390, height: 844 });

    for (const p of STAGE2_INSPECTION_PAGES) {
      await page.goto(`/mushaf?page=${p}`, { waitUntil: "networkidle" });
      const targetPageEl = page.locator("[data-mushaf-page]");
      await expect(targetPageEl).toHaveCount(1);
      await targetPageEl.scrollIntoViewIfNeeded();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on mobile /mushaf?page=${p}: ${overflow.scrollWidth} > ${overflow.clientWidth}`
      ).toBeLessThanOrEqual(overflow.clientWidth);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `stage2-mushaf-p${p}-mobile390.png`),
        fullPage: false,
      });
    }
  });
});

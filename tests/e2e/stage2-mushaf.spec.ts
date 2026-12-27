import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR =
  process.env.ATHAR_ARTIFACT_DIR ||
  "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731";

const STAGE2_INSPECTION_PAGES = [1, 2, 3, 50, 300, 604] as const;

async function waitForPageFontIfConfigured(
  page: import("@playwright/test").Page,
  pageNumber: number
) {
  // Give the browser a moment to download/cache the per-page QPC V2 WOFF2 font and switch mode
  await page
    .waitForFunction(
      (p) => {
        const el = document.querySelector(`[data-mushaf-page="${p}"]`);
        return el?.getAttribute("data-mushaf-glyph-mode") === "qpc-v2";
      },
      pageNumber,
      { timeout: 15000 }
    )
    .catch(() => {
      // Allow graceful Unicode fallback if offline/blocked in a test environment
    });
}

async function dispatchHorizontalSwipe(
  page: import("@playwright/test").Page,
  selector: string,
  direction: "right-to-left" | "left-to-right"
) {
  await page.evaluate(
    ({ sel, dir }) => {
      const target = document.querySelector(sel);
      if (!target) throw new Error(`Missing swipe target: ${sel}`);
      const rect = target.getBoundingClientRect();
      const y = rect.top + Math.min(rect.height * 0.5, 220);
      const startX =
        dir === "left-to-right"
          ? rect.left + rect.width * 0.25
          : rect.left + rect.width * 0.75;
      const endX =
        dir === "left-to-right"
          ? rect.left + rect.width * 0.8
          : rect.left + rect.width * 0.2;

      const makeTouch = (x: number) =>
        new Touch({
          identifier: 1,
          target,
          clientX: x,
          clientY: y,
          screenX: x,
          screenY: y,
          pageX: x,
          pageY: y,
        });

      const startT = makeTouch(startX);
      const moveT = makeTouch((startX + endX) / 2);
      const endT = makeTouch(endX);

      target.dispatchEvent(
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [startT],
          targetTouches: [startT],
          changedTouches: [startT],
        })
      );
      target.dispatchEvent(
        new TouchEvent("touchmove", {
          bubbles: true,
          cancelable: true,
          touches: [moveT],
          targetTouches: [moveT],
          changedTouches: [moveT],
        })
      );
      target.dispatchEvent(
        new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [endT],
        })
      );
    },
    { sel: selector, dir: direction }
  );
}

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
    await waitForPageFontIfConfigured(page, 1);
    const pageArticles = page.locator("[data-mushaf-page]");
    await expect(pageArticles).toHaveCount(2);
    await expect(pageArticles.nth(0)).toHaveAttribute("data-mushaf-page", "1");
    await expect(pageArticles.nth(1)).toHaveAttribute("data-mushaf-page", "2");

    // 2. Capture inspection screenshots for pages 1, 2, 3, 50, 300, 604 (desktop light)
    for (const p of STAGE2_INSPECTION_PAGES) {
      await page.goto(`/mushaf?page=${p}`, { waitUntil: "networkidle" });
      await waitForPageFontIfConfigured(page, p);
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

  test("mobile (360px & 390px): 15-line page layout, edge tap zones, swipe turn (1 page), fixed bottom bar, zero overflow, and 390px screenshots", async ({
    page,
  }) => {
    test.setTimeout(180000);

    // Verify both 360px and 390px viewports (NEVER skipped on mobile!)
    for (const width of [360, 390] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/mushaf?page=3", { waitUntil: "networkidle" });
      await waitForPageFontIfConfigured(page, 3);

      // Must render the authentic 15-line Madani page (NOT flowing list fallback)
      const madaniFrame = page.locator('[data-mushaf-frame="madani"]');
      await expect(madaniFrame).toBeVisible();
      const lines = madaniFrame.locator("[data-mushaf-line]");
      await expect(lines).toHaveCount(15);

      // Zero horizontal overflow
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow at ${width}px on page 3: ${overflow.scrollWidth} > ${overflow.clientWidth}`
      ).toBeLessThanOrEqual(overflow.clientWidth);

      // Fixed bottom navigation bar is visible on phone without scrolling
      const bottomNav = page.getByRole("navigation", {
        name: "شريط التنقل السفلي بين صفحات المصحف",
      });
      await expect(bottomNav).toBeVisible();
      const navBox = await bottomNav.boundingBox();
      expect(navBox).not.toBeNull();
      expect(navBox!.y + navBox!.height).toBeLessThanOrEqual(802);

      // Edge tap zones are active & visible in hit-testing on phones
      const rightEdgePrev = page
        .locator('[data-mushaf-page="3"]')
        .locator('[data-mushaf-edge="prev"]');
      const leftEdgeNext = page
        .locator('[data-mushaf-page="3"]')
        .locator('[data-mushaf-edge="next"]');
      await expect(rightEdgePrev).toBeVisible();
      await expect(leftEdgeNext).toBeVisible();

      // Tap RIGHT edge -> previous page (exactly 1 page: 3 -> 2)
      await rightEdgePrev.click();
      await expect(page).toHaveURL(/\/mushaf\?page=2$/);

      // Tap LEFT edge -> next page (exactly 1 page: 2 -> 3)
      await page
        .locator('[data-mushaf-page="2"]')
        .locator('[data-mushaf-edge="next"]')
        .click();
      await expect(page).toHaveURL(/\/mushaf\?page=3$/);

      // Swipe RTL left-to-right (dx > 0) -> next page (exactly 1 page: 3 -> 4)
      await dispatchHorizontalSwipe(
        page,
        '[data-mushaf-page="3"]',
        "left-to-right"
      );
      await expect(page).toHaveURL(/\/mushaf\?page=4$/);

      // Swipe RTL right-to-left (dx < 0) -> previous page (exactly 1 page: 4 -> 3)
      await dispatchHorizontalSwipe(
        page,
        '[data-mushaf-page="4"]',
        "right-to-left"
      );
      await expect(page).toHaveURL(/\/mushaf\?page=3$/);
    }

    // Landscape phone sanity check (844x390): no horizontal overflow, 15 lines still visible
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto("/mushaf?page=3", { waitUntil: "networkidle" });
    await waitForPageFontIfConfigured(page, 3);
    await expect(
      page.locator('[data-mushaf-frame="madani"] [data-mushaf-line]')
    ).toHaveCount(15);
    const lsOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(lsOverflow.scrollWidth).toBeLessThanOrEqual(lsOverflow.clientWidth);

    // Capture crisp 390px inspection screenshots of pages 1, 2, 3, 50, 300, 604
    await page.setViewportSize({ width: 390, height: 844 });
    for (const p of STAGE2_INSPECTION_PAGES) {
      await page.goto(`/mushaf?page=${p}`, { waitUntil: "networkidle" });
      await waitForPageFontIfConfigured(page, p);
      const targetPageEl = page.locator(`[data-mushaf-page="${p}"]`);
      await expect(targetPageEl).toHaveCount(1);
      await targetPageEl.scrollIntoViewIfNeeded();

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        overflow.scrollWidth,
        `Horizontal overflow on mobile 390px /mushaf?page=${p}: ${overflow.scrollWidth} > ${overflow.clientWidth}`
      ).toBeLessThanOrEqual(overflow.clientWidth);

      await page.screenshot({
        path: path.join(ARTIFACT_DIR, `stage2-mushaf-p${p}-mobile390.png`),
        fullPage: false,
      });
    }
  });

  test("Stage 1 book paging: 30 fast consecutive turns cause zero document navigations, no blank page, and no skipped page", async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(120000);
    await page.setViewportSize(
      isMobile ? { width: 390, height: 844 } : { width: 1280, height: 860 }
    );
    await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });
    await expect(page.locator('[data-mushaf-page="1"]')).toBeVisible();

    const docToken = `book-${Date.now()}`;
    await page.evaluate((tok) => {
      (
        window as unknown as { __mushafBookDocToken?: string }
      ).__mushafBookDocToken = tok;
    }, docToken);

    let documentNavigations = 0;
    const onRequest = (req: import("@playwright/test").Request) => {
      if (
        req.isNavigationRequest() &&
        req.frame() === page.mainFrame() &&
        req.resourceType() === "document"
      ) {
        documentNavigations++;
      }
    };
    page.on("request", onRequest);

    try {
      const nextBtn = page
        .getByRole("navigation", {
          name: "شريط التنقل السفلي بين صفحات المصحف",
        })
        .getByRole("button", { name: "التالية" });

      for (let expected = 2; expected <= 31; expected++) {
        await nextBtn.click();
        await expect(
          page.locator(`[data-mushaf-page="${expected}"]`).first()
        ).toBeVisible({ timeout: 10000 });
        await expect(page).toHaveURL(new RegExp(`/mushaf\\?page=${expected}$`));
        const lineCount = await page
          .locator(`[data-mushaf-page="${expected}"] [data-mushaf-line]`)
          .count();
        expect(
          lineCount,
          `Page ${expected} rendered blank without layout lines`
        ).toBeGreaterThan(0);
      }

      // history.replaceState updates URL without triggering any full document navigation!
      const tokenAfter = await page.evaluate(
        () =>
          (window as unknown as { __mushafBookDocToken?: string })
            .__mushafBookDocToken
      );
      expect(tokenAfter).toBe(docToken);
      expect(documentNavigations).toBe(0);
    } finally {
      page.off("request", onRequest);
    }
  });
});

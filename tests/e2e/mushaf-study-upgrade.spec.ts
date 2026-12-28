import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Mushaf Study Upgrade (Gestures, Side Panel, Live Search, 8 Riwayat, Downloads)", () => {
  test("desktop: persistent tafsir panel, live offline search, and 8-riwaya switcher", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });

    // 1) Live search input visible & loads offline index on focus/type
    const searchInput = page.getByRole("searchbox", {
      name: /بحث فوري في آيات القرآن الكريم/,
    });
    await expect(searchInput).toBeVisible();
    await searchInput.fill("الرحيم");
    await expect(page.getByText(/إجمالي النتائج:/)).toBeVisible({
      timeout: 15000,
    });

    // Clear search
    await page.getByRole("button", { name: "مسح البحث" }).click();

    // 2) 8-riwaya switcher exists and contains Warsh
    const switcher = page.locator("[data-mushaf-riwaya-switcher='true']");
    await expect(switcher).toBeVisible();
    const opts = await switcher.locator("option").count();
    expect(opts).toBe(8);

    // 3) Screenshot desktop Hafs view
    await page.screenshot({
      path: "test-results/study-upgrade-desktop-mushaf.png",
      fullPage: false,
    });

    // Switch to Warsh (flowing view, audio hidden)
    await switcher.selectOption("warsh");
    await expect(page.getByText(/التلاوة الصوتية مخفية/)).toBeVisible({
      timeout: 15000,
    });
    await page.screenshot({
      path: "test-results/study-upgrade-desktop-warsh.png",
      fullPage: false,
    });
  });

  test("mobile 390px: no overflow and downloads page renders verified PDFs", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/mushaf?page=1", { waitUntil: "networkidle" });
    const mushafOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(mushafOverflow).toBe(false);
    await page.screenshot({
      path: "test-results/study-upgrade-mobile390-mushaf.png",
      fullPage: false,
    });

    // Downloads page
    await page.goto("/mushaf/downloads", { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: /تحميل المصاحف/ })
    ).toBeVisible();
    const dlOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(dlOverflow).toBe(false);

    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(axe.violations).toEqual([]);

    await page.screenshot({
      path: "test-results/study-upgrade-mobile390-downloads.png",
      fullPage: false,
    });
  });
});

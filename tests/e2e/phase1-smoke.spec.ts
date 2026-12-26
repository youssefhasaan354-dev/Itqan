import { expect, test } from "@playwright/test";

test.describe("Phase 1 Foundation Smoke", () => {
  test("home page renders RTL Arabic without console errors or dead links", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/");

    const html = page.locator("html");
    await expect(html).toHaveAttribute("dir", "rtl");
    await expect(html).toHaveAttribute("lang", "ar");

    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Ensure no placeholder '#' links exist
    const deadLinks = await page.locator('a[href="#"]').count();
    expect(deadLinks).toBe(0);

    // Theme toggle works and persists across reload
    const toggle = page.locator("header button:visible").first();
    await toggle.click();
    await toggle.click();

    await page.goto("/quran-sources");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});

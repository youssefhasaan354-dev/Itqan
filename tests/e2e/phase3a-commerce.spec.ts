import { expect, test } from "@playwright/test";

test.describe("Phase 3a Catalog & Launch Mode Commerce Gate", () => {
  test("public /courses catalog renders cleanly with filters and zero console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/courses");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("input[type='search']")).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test("/orders returns 404 when online_payments_enabled is false", async ({
    page,
  }) => {
    const res = await page.goto("/orders");
    expect(res?.status()).toBe(404);
  });
});

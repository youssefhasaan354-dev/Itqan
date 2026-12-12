import { expect, test } from "@playwright/test";

test.describe("Phase 3a Catalog, Checkout & Student Orders", () => {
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

  test("unauthenticated visitor attempting /orders is redirected to /login", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/orders");
    await expect(page).toHaveURL(/\/login/);
    expect(consoleErrors).toEqual([]);
  });
});

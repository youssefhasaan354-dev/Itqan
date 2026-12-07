import { expect, test } from "@playwright/test";

test.describe("Phase 2b Content & Media", () => {
  test("unauthenticated visitors attempting /admin/content are redirected to /login", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/admin/content");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });

  test("homepage renders tracks section cleanly without console errors", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "مسارات التعلّم الأساسية" })
    ).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

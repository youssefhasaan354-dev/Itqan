import { expect, test } from "@playwright/test";

test.describe("Phase 2c-2 Blog, CMS & Live Sessions", () => {
  for (const adminPath of ["/admin/blog", "/admin/cms", "/admin/sessions"]) {
    test(`unauthenticated visitors attempting ${adminPath} redirect to /login`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(adminPath);
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(consoleErrors).toEqual([]);
    });
  }

  for (const pubPath of ["/privacy", "/terms"]) {
    test(`public legal route ${pubPath} renders without console errors`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(pubPath);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(consoleErrors).toEqual([]);
    });
  }

  test("enabled /blog route renders HTTP 200 cleanly", async ({ page }) => {
    const res = await page.goto("/blog");
    expect(res?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("disabled /live-sessions route returns HTTP 404", async ({ page }) => {
    const res = await page.goto("/live-sessions");
    expect(res?.status()).toBe(404);
  });
});

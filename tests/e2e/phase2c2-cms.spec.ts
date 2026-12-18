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

  for (const disabledPath of ["/blog", "/live-sessions"]) {
    test(`launch-mode disabled route ${disabledPath} returns HTTP 404`, async ({
      page,
    }) => {
      const res = await page.goto(disabledPath);
      expect(res?.status()).toBe(404);
    });
  }
});

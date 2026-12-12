import { expect, test } from "@playwright/test";

test.describe("Phase 2c-3 Commerce, Communication, Analytics & Teacher Guards", () => {
  for (const protectedPath of [
    "/admin/commerce",
    "/admin/communication",
    "/admin/analytics",
    "/teacher",
  ]) {
    test(`unauthenticated visitors attempting ${protectedPath} redirect to /login`, async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(consoleErrors).toEqual([]);
    });
  }
});

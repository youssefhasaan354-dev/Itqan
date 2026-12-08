import { expect, test } from "@playwright/test";

test.describe("Phase 2c-1 Quizzes & Ayah Picker Guard", () => {
  test("unauthenticated visitors attempting /admin/quizzes are redirected to /login", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.goto("/admin/quizzes");
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});

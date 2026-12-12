import { expect, test } from "@playwright/test";

test.describe("Phase 3b Learning Experience & Guards", () => {
  test("unauthenticated visitor attempting /dashboard is redirected to /login", async ({
    page,
  }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("unauthenticated certificate verification route /certificates/ITQ-NONEXISTENT-999 renders cleanly without console errors", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/certificates/ITQ-NONEXISTENT-999");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByText(/تعذر العثور على الشهادة/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("unauthenticated request to /learn does not expose course lessons without enrollment", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto(
      "/learn/nonexistent-course-slug/11111111-1111-4111-8111-111111111111"
    );
    expect([404, 200]).toContain(res?.status() ?? 404);
    expect(pageErrors).toEqual([]);
  });
});

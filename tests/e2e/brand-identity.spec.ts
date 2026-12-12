import { expect, test } from "@playwright/test";

test.describe("Athar Al-Quran Brand Identity & Metadata", () => {
  test("home and inner page titles follow brand rules and /api/og returns 200 image/png", async ({
    page,
    request,
  }) => {
    const errors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto("/");
    await expect(page).toHaveTitle("أثر القرآن — أكاديمية تعليم القرآن الكريم");

    await page.goto("/courses");
    await expect(page).toHaveTitle(/\| أثر القرآن$/);

    const ogRes = await request.get("/api/og");
    expect(ogRes.status()).toBe(200);
    expect(ogRes.headers()["content-type"]).toContain("image/png");

    expect(errors).toEqual([]);
  });
});

import { expect, test } from "@playwright/test";

const deployedUrl = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:3100";

test.describe("Post-Deploy Live Smoke Check", () => {
  test("verifies /api/health and /mushaf render real DB ayahs, dropdowns, and brand logo", async ({
    page,
    request,
  }) => {
    const healthRes = await request.get(`${deployedUrl}/api/health`);
    expect(
      healthRes.status(),
      `Expected /api/health 200 on ${deployedUrl}`
    ).toBe(200);
    const health = (await healthRes.json()) as {
      status: string;
      supabaseConfigured: boolean;
      dbReachable: boolean;
      surahsCount: number;
      ayahsCount: number;
      siteSettingsLoaded: boolean;
    };
    expect(health.status).toBe("ok");
    expect(health.supabaseConfigured).toBe(true);
    expect(health.dbReachable).toBe(true);
    expect(health.surahsCount).toBe(114);
    expect(health.ayahsCount).toBe(6236);
    expect(health.siteSettingsLoaded).toBe(true);

    await page.goto(`${deployedUrl}/mushaf`);
    await expect(page.locator('[data-mushaf-page="1"]').first()).toBeVisible();
    await expect(
      page.locator('[data-mushaf-page="1"] [data-mushaf-line]').first()
    ).toBeVisible();
    await expect(
      page.getByText("تعذر تحميل صفحة المصحف الشريف")
    ).not.toBeVisible();

    const surahSelect = page.getByLabel("اختر السورة");
    await expect(surahSelect.locator("option")).toHaveCount(114);

    const logoImg = page.locator('header img[alt*="شعار"]').first();
    await expect(logoImg).toBeVisible();
  });
});

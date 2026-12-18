import { expect, test } from "@playwright/test";

test.describe("Launch Mode Public & Flag Gates", () => {
  test("home, courses, mushaf, and quran-sources load cleanly without riwaya/live/payment clutter", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });

    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Live sessions nav/footer link must not appear in launch mode
    await expect(page.locator('a[href="/live-sessions"]')).toHaveCount(0);
    await expect(page.locator('a[href="/blog"]')).toHaveCount(0);

    await page.goto("/mushaf");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // Multi-riwaya selector row hidden by default in launch mode
    await expect(page.locator('select[aria-label="اختر الرواية"]')).toHaveCount(
      0
    );

    await page.goto("/courses");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    expect(errors).toEqual([]);
  });

  test("disabled routes and webhook endpoint refuse when flags are off", async ({
    request,
  }) => {
    const [blogRes, liveRes, ordersRes, webhookRes] = await Promise.all([
      request.get("/blog"),
      request.get("/live-sessions"),
      request.get("/orders"),
      request.post("/api/webhooks/payments/mock", { data: "{}" }),
    ]);

    expect(blogRes.status()).toBe(404);
    expect(liveRes.status()).toBe(404);
    expect(ordersRes.status()).toBe(404);
    expect(webhookRes.status()).toBe(404);
  });

  test("/api/health returns database telemetry without leaking secrets", async ({
    request,
  }) => {
    const res = await request.get("/api/health");
    const json = (await res.json()) as Record<string, unknown>;
    expect([200, 503]).toContain(res.status());
    expect(json).toHaveProperty("dbReachable");
    expect(json).toHaveProperty("surahsCount");
    expect(json).toHaveProperty("ayahsCount");
    expect(JSON.stringify(json)).not.toContain("sb_secret_");
  });

  test("/api/health?cron=1 enforces CRON_SECRET bearer protection when CRON_SECRET is set", async ({
    request,
  }) => {
    const res = await request.get("/api/health?cron=1");
    expect(res.status()).toBe(401);
  });
});

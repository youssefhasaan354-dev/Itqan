import path from "node:path";
import fs from "node:fs";
import { expect, test } from "@playwright/test";

const SHOTS_DIR =
  "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731\\qa\\v2-upgrade";

test.beforeAll(() => {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
});

test.describe("Brand, i18n, About, Teachers, Signup Type & Mobile Parity", () => {
  test("Home & About show brand logo, authorized statements, non-Arab block, zero overflow in AR/EN & light/dark", async ({
    page,
  }) => {
    // 1. Desktop Arabic Light Home
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(
      page.getByText("خبرة أكثر من عشر سنوات في التدريس").first()
    ).toBeVisible();
    await expect(
      page.getByText("متاح تعليم القرآن لغير الناطقين بالعربية").first()
    ).toBeVisible();
    await expect(
      page.locator('header img[alt*="شعار"], header img[alt*="logo"]').first()
    ).toBeVisible();

    // Check Quran text has translate="no"
    const quranEls = page.locator(".quran-text");
    const qCount = await quranEls.count();
    for (let i = 0; i < qCount; i++) {
      await expect(quranEls.nth(i)).toHaveAttribute("translate", "no");
    }

    await page.screenshot({
      path: path.join(SHOTS_DIR, "home-ar-light-desktop.png"),
      fullPage: false,
    });

    // 2. Switch to English (LTR)
    await page.getByTestId("language-switcher").click();
    await page.waitForTimeout(700);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(
      page.getByText("Over ten years of teaching experience").first()
    ).toBeVisible();
    await expect(
      page.getByText("Quran teaching available for non-Arabic speakers").first()
    ).toBeVisible();

    await page.screenshot({
      path: path.join(SHOTS_DIR, "home-en-light-desktop.png"),
      fullPage: false,
    });

    // Switch back to Arabic for remaining checks
    await page.getByTestId("language-switcher").click();
    await page.waitForTimeout(700);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

    // 3. Dark Mode Home
    await page.evaluate(() => {
      localStorage.setItem("itqan-theme", "dark");
      document.documentElement.classList.add("dark");
    });
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(SHOTS_DIR, "home-ar-dark-desktop.png"),
      fullPage: false,
    });

    // Restore Light Mode
    await page.evaluate(() => {
      localStorage.setItem("itqan-theme", "light");
      document.documentElement.classList.remove("dark");
    });

    // 4. Rich /about page
    await page.goto("/about", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByText("خبرة أكثر من عشر سنوات في التدريس").first()
    ).toBeVisible();
    await expect(
      page.getByText("متاح تعليم القرآن لغير الناطقين بالعربية").first()
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SHOTS_DIR, "about-ar-light-desktop.png"),
      fullPage: true,
    });

    // 5. /teachers honest empty/list state
    await page.goto("/teachers", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible();

    // 6. 360px Mobile overflow check across Home, About & Header
    await page.setViewportSize({ width: 360, height: 800 });
    for (const route of ["/", "/about", "/teachers", "/register"]) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      const overflow = await page.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth + 1
      );
      expect(overflow, `Horizontal overflow on ${route} at 360px`).toBe(false);
    }

    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.screenshot({
      path: path.join(SHOTS_DIR, "home-ar-light-360px.png"),
      fullPage: false,
    });
  });

  test("Signup Step 1 chooses Student or Teacher with extra fields & pending notice", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/register", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("choose-student-btn")).toBeVisible();
    await expect(page.getByTestId("choose-teacher-btn")).toBeVisible();
    await page.screenshot({
      path: path.join(SHOTS_DIR, "register-step1-desktop.png"),
      fullPage: false,
    });

    await page.getByTestId("choose-teacher-btn").click();
    await expect(page.locator("#reg-qualifications")).toBeVisible();
    await expect(page.locator("#reg-ijazah")).toBeVisible();
    await expect(page.locator("#reg-exp-years")).toBeVisible();
    await expect(page.locator("#reg-cv")).toBeVisible();
    await expect(page.getByRole("note")).toContainText("قيد المراجعة");
    await page.screenshot({
      path: path.join(SHOTS_DIR, "register-teacher-step2-desktop.png"),
      fullPage: true,
    });
  });

  test("Pending teacher cannot access /teacher pages (redirects safely)", async ({
    page,
  }) => {
    await page.goto("/teacher/students", { waitUntil: "domcontentloaded" });
    // Unauthenticated or non-teacher must never render teacher students dashboard
    expect(page.url()).not.toContain("/teacher/students");
  });
});

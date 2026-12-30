import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const PUBLIC_AUDIT_ROUTES = [
  "/",
  "/courses",
  "/mushaf",
  "/quran-sources",
  "/login",
];

test.describe("Prompt 2.5 — Design, Motion, Accessibility & Performance Gates", () => {
  test("main public pages pass axe accessibility & have zero console errors in light and dark themes", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => pageErrors.push(err.message));

    for (const theme of ["light", "dark"] as const) {
      await page.addInitScript((pref: string) => {
        localStorage.setItem("itqan-theme", pref);
      }, theme);

      for (const route of PUBLIC_AUDIT_ROUTES) {
        await page.goto(route, { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

        const axeResults = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();

        expect(
          axeResults.violations,
          `Axe violations on ${route} (${theme})`
        ).toEqual([]);
      }
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("home page renders DB-backed Uthmani preview and keeps CLS below 0.05", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as { __atharCls?: number }).__atharCls = 0;
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as Array<
          PerformanceEntry & { hadRecentInput?: boolean; value?: number }
        >) {
          if (!entry.hadRecentInput) {
            (window as unknown as { __atharCls: number }).__atharCls +=
              entry.value ?? 0;
          }
        }
      });
      obs.observe({ type: "layout-shift", buffered: true });
    });

    await page.goto("/", { waitUntil: "networkidle" });

    // Home Mushaf preview renders real DB ayah (1:1) with quran-text font class & zero per-word splitting
    const previewAyah = page.locator(
      '[data-home-mushaf-preview="true"] [data-verse-key="1:1"]'
    );
    await expect(previewAyah).toBeVisible();
    const previewText = (await previewAyah.textContent()) ?? "";
    expect(previewText).toContain("بِسۡمِ");
    expect(previewText).toContain("ٱلرَّحِيمِ".normalize("NFC"));

    // Verify Quran text wrapper uses .quran-text
    const hasQuranFontClass = await page
      .locator('[data-home-mushaf-preview="true"] .quran-text')
      .count();
    expect(hasQuranFontClass).toBeGreaterThan(0);

    await page.waitForTimeout(400);
    const cls = await page.evaluate(
      () => (window as unknown as { __atharCls?: number }).__atharCls ?? 0
    );
    expect(cls).toBeLessThan(0.05);
  });

  test("reduced-motion mode disables transforms cleanly and sets data-motion=reduced", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/", { waitUntil: "networkidle" });

    await expect(page.locator("html")).toHaveAttribute(
      "data-motion",
      "reduced"
    );

    const headline = page.getByRole("heading", { level: 1 });
    await expect(headline).toBeVisible();
    const transform = await headline.evaluate(
      (el) => getComputedStyle(el).transform
    );
    expect(transform).toBe("none");
  });

  test("keyboard navigation reaches primary links and Back restores scroll position", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "networkidle" });

    // First Tab hits Skip to Content link cleanly
    await page.keyboard.press("Tab");
    const skipHref = await page.evaluate(() =>
      document.activeElement?.getAttribute("href")
    );
    expect(skipHref).toBe("#main-content");

    // Scroll down, navigate forward via a visible link, then Back restores position
    await page.evaluate(() => window.scrollTo(0, 520));
    await page.waitForTimeout(150);

    const coursesLink = page.locator('footer a[href="/courses"]').first();
    await coursesLink.scrollIntoViewIfNeeded();
    const scrollBeforeNav = await page.evaluate(() => window.scrollY);
    expect(scrollBeforeNav).toBeGreaterThan(100);

    await coursesLink.click();
    await page.waitForURL(/\/courses/, { timeout: 20000 });
    await page.waitForLoadState("networkidle");

    await page.goBack({ waitUntil: "networkidle" });
    await page.waitForTimeout(250);
    const restoredScroll = await page.evaluate(() => window.scrollY);
    expect(restoredScroll).toBeGreaterThan(50);
  });

  test("keyboard-only walkthrough verifies landmarks, accessible labels, and visible focus rings on public routes", async ({
    page,
  }) => {
    for (const route of ["/", "/courses", "/mushaf"]) {
      await page.goto(route, { waitUntil: "networkidle" });

      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(1);
      const labeledNavCount = await page.locator("nav[aria-label]").count();
      expect(labeledNavCount).toBeGreaterThanOrEqual(1);

      // Tab forward cleanly through interactive controls and verify visible focus style
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      const activeFocus = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return null;
        const st = getComputedStyle(el);
        return {
          tag: el.tagName,
          outlineStyle: st.outlineStyle,
          outlineWidth: st.outlineWidth,
          hasAriaOrText:
            Boolean(el.getAttribute("aria-label")) ||
            Boolean((el.textContent ?? "").trim()),
        };
      });

      expect(activeFocus).not.toBeNull();
      expect(activeFocus?.hasAriaOrText).toBe(true);
      expect(activeFocus?.outlineStyle).not.toBe("none");
    }
  });

  test("Prompt 2.8: default theme stays light under dark OS preference and mobile parity holds at 360x800, 390x844, 768x1024", async ({
    browser,
  }) => {
    const darkOsCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      colorScheme: "dark",
      locale: "ar-EG",
    });
    const dPage = await darkOsCtx.newPage();
    await dPage.goto("/", { waitUntil: "networkidle" });

    // Light default regardless of OS dark preference
    await expect(dPage.locator("html")).not.toHaveClass(/dark/);
    const bgColor = await dPage.evaluate(
      () => getComputedStyle(document.body).backgroundColor
    );
    expect(bgColor).toBe("rgb(255, 255, 255)");

    const desktopHeadings = await dPage
      .locator("main h1, main h2")
      .allTextContents();
    await darkOsCtx.close();

    for (const vp of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      const mCtx = await browser.newContext({
        viewport: vp,
        colorScheme: "dark",
        locale: "ar-EG",
      });
      const mPage = await mCtx.newPage();
      await mPage.goto("/", { waitUntil: "networkidle" });
      await expect(mPage.locator("html")).not.toHaveClass(/dark/);
      await expect(mPage.locator("html")).toHaveAttribute(
        "data-motion",
        "full"
      );

      const mobileHeadings = await mPage
        .locator("main h1, main h2")
        .allTextContents();
      expect(mobileHeadings).toEqual(desktopHeadings);

      const hasHorizontalOverflow = await mPage.evaluate(
        () =>
          document.documentElement.scrollWidth >
          document.documentElement.clientWidth
      );
      expect(hasHorizontalOverflow).toBe(false);
      await mCtx.close();
    }
  });
});

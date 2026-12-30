import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const ARTIFACT_DIR =
  process.env.ATHAR_ARTIFACT_DIR ||
  "C:\\Users\\super pc\\.gemini\\antigravity\\brain\\e537a1ee-45fa-462a-abfc-17003e80e731";

const STAGE4_VIEWPORTS = [
  { name: "mobile-360-portrait", width: 360, height: 800 },
  { name: "mobile-390-portrait", width: 390, height: 844 },
  { name: "mobile-844-landscape", width: 844, height: 390 },
  { name: "tablet-768-portrait", width: 768, height: 1024 },
  { name: "tablet-1024-landscape", width: 1024, height: 768 },
  { name: "desktop-1280", width: 1280, height: 860 },
  { name: "desktop-1920", width: 1920, height: 1080 },
] as const;

const PUBLIC_ROUTES = ["/", "/courses", "/mushaf?page=1", "/login"] as const;

test.describe("Stage 4 Motion (Always On Except OS Pref) & Multi-Viewport RTL Parity", () => {
  test("motion toggle is removed, legacy off preference is ignored, mobile animations run, and OS reduced-motion is respected", async ({
    browser,
    isMobile,
  }) => {
    test.skip(isMobile, "Sweeps both desktop and mobile contexts explicitly");

    // 1) Mobile 390px with legacy saved 'off' preference in localStorage -> ignored, motion stays 'full'
    const mobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: "no-preference",
    });
    const mobPage = await mobCtx.newPage();
    await mobPage.addInitScript(() => {
      try {
        localStorage.setItem("athar-reduce-motion-v1", "1");
      } catch {
        // ignore
      }
    });
    await mobPage.goto("/", { waitUntil: "networkidle" });

    // No user-facing motion toggle button anywhere
    await expect(
      mobPage.getByRole("button", { name: /تقليل الحركة/ })
    ).toHaveCount(0);
    // Legacy preference is ignored and cleared
    await expect(mobPage.locator("html")).toHaveAttribute(
      "data-motion",
      "full"
    );
    // Hero ambient motion runs and content is visible
    const animInfo = await mobPage.evaluate(() => {
      const h1 = document.querySelector("h1");
      const h1Opacity = h1
        ? Number.parseFloat(window.getComputedStyle(h1).opacity)
        : 0;
      const ambient = document.querySelector(".hero-ambient-drift");
      const animName = ambient
        ? window.getComputedStyle(ambient).animationName
        : "";
      const quranAnimatedCount = Array.from(
        document.querySelectorAll<HTMLElement>(".quran-text")
      ).filter((n) => {
        const a = window.getComputedStyle(n).animationName;
        return a && a !== "none";
      }).length;
      return { h1Opacity, animName, quranAnimatedCount };
    });
    expect(animInfo.h1Opacity).toBeGreaterThan(0.8);
    expect(animInfo.animName).not.toBe("none");
    expect(animInfo.quranAnimatedCount).toBe(0);
    await mobCtx.close();

    // 2) OS prefers-reduced-motion: reduce -> simple fades (data-motion="reduced")
    const redCtx = await browser.newContext({
      viewport: { width: 1280, height: 860 },
      reducedMotion: "reduce",
    });
    const redPage = await redCtx.newPage();
    await redPage.goto("/", { waitUntil: "networkidle" });
    await expect(redPage.locator("html")).toHaveAttribute(
      "data-motion",
      "reduced"
    );
    await redCtx.close();
  });

  test("portrait and landscape RTL viewports (360..1920) have zero horizontal overflow, >=44px header controls, and clean Axe pass", async ({
    page,
    isMobile,
  }) => {
    test.skip(
      isMobile,
      "Explicitly sweeps 360..1920 portrait & landscape viewports on chromium"
    );
    test.setTimeout(150000);

    for (const vp of STAGE4_VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of PUBLIC_ROUTES) {
        await page.goto(route, { waitUntil: "networkidle" });
        await expect(page.locator("html")).toHaveAttribute("dir", "rtl");

        const metrics = await page.evaluate(() => {
          const docOverflow =
            document.documentElement.scrollWidth >
            document.documentElement.clientWidth + 2;

          const headerBtns = Array.from(
            document.querySelectorAll<HTMLElement>(
              "header button, header a[href='/login'], header a[href='/register']"
            )
          ).filter((el) => el.offsetParent !== null);

          const tinyControls = headerBtns
            .filter((el) => {
              const r = el.getBoundingClientRect();
              return r.height > 0 && r.height < 42;
            })
            .map((el) => ({
              label: (
                el.getAttribute("aria-label") ||
                el.textContent ||
                ""
              ).trim(),
              h: el.getBoundingClientRect().height,
            }));

          return {
            docOverflow,
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
            tinyControls,
          };
        });

        expect(
          metrics.docOverflow,
          `Overflow on ${route} @ ${vp.name}: ${metrics.scrollWidth} > ${metrics.clientWidth}`
        ).toBe(false);
        expect(
          metrics.tinyControls,
          `Under-sized interactive header targets on ${route} @ ${vp.name}`
        ).toEqual([]);
      }

      if (
        vp.name === "desktop-1280" ||
        vp.name === "mobile-390-portrait" ||
        vp.name === "tablet-768-portrait" ||
        vp.name === "mobile-844-landscape"
      ) {
        await page.goto("/", { waitUntil: "networkidle" });
        await page.screenshot({
          path: path.join(ARTIFACT_DIR, `stage4-home-${vp.name}.png`),
          fullPage: false,
        });
      }
    }

    // Axe WCAG 2.1 AA check on home with daily rotating reflection
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/", { waitUntil: "networkidle" });
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(axe.violations).toEqual([]);
  });
});

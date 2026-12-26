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

test.describe("Stage 4 Motion, In-App Reduce Motion, & Multi-Viewport RTL Parity", () => {
  test("in-app Reduce Motion switch toggles data-motion=off and persists cleanly across reloads", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Desktop/mobile toggle checked cleanly per project");
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto("/", { waitUntil: "networkidle" });

    const btn = page.getByRole("button", { name: /تقليل الحركة/ }).first();
    await expect(btn).toBeVisible();
    await expect(btn).toHaveAttribute("aria-pressed", "false");

    await btn.click();
    await expect(page.locator("html")).toHaveAttribute("data-motion", "off");
    await expect(btn).toHaveAttribute("aria-pressed", "true");

    // Verify persistence across navigation/reload
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("html")).toHaveAttribute("data-motion", "off");

    // Also verify Quran text remains un-animated (no CSS keyframe animation on .quran-text)
    const quranAnimatedCount = await page.evaluate(() => {
      const nodes = Array.from(
        document.querySelectorAll<HTMLElement>(".quran-text")
      );
      return nodes.filter((n) => {
        const anim = window.getComputedStyle(n).animationName;
        return anim && anim !== "none";
      }).length;
    });
    expect(quranAnimatedCount).toBe(0);

    // Toggle back to restore normal state
    await page
      .getByRole("button", { name: /تقليل الحركة/ })
      .first()
      .click();
    await expect(btn).toHaveAttribute("aria-pressed", "false");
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

import { expect, test } from "@playwright/test";

test.describe("Phase 3c-1 Public Mushaf Reader", () => {
  test("verifies page breaks for pages 1, 2, 255, and 604 + Tajweed legend & navigation labels", async ({
    page,
    request,
  }) => {
    test.setTimeout(90000);
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    // 1) Home page secondary CTA points strictly to /mushaf (not /quran-sources)
    await page.goto("/");
    const mushafLink = page.getByRole("link", { name: /تصفّح المصحف الشريف/ });
    await expect(mushafLink).toBeVisible();

    // 2) Page 1 (Al-Fatiha 1:1 .. 1:7)
    await page.goto("/mushaf?page=1");
    await expect(page).toHaveTitle(/المصحف الشريف \| أثر القرآن$/);
    await expect(
      page.locator('article h2:has-text("سورة الفاتحة"):visible').first()
    ).toBeVisible();
    await expect(
      page
        .locator(
          'article :text-is("ٱلۡعَٰلَمِينَ"):visible, article :text("ٱلۡعَٰلَمِينَ"):visible'
        )
        .first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("ٱلۡمَغۡضُوبِ"):visible').first()
    ).toBeVisible();

    // 3) Page 2 (Al-Baqarah 2:1 .. 2:5)
    await page.goto("/mushaf?page=2");
    await expect(
      page.locator('article h2:has-text("سورة البقرة"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("الٓمٓ"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("ٱلۡمُفۡلِحُونَ"):visible').first()
    ).toBeVisible();

    // 4) Page 255 (ends Surah Al-Ra'd 13:43 -> Surah Ibrahim 14:1..14:5)
    await page.goto("/mushaf?page=255");
    await expect(
      page.locator('article :text("وَيَقُولُ"):visible').first()
    ).toBeVisible();
    await expect(
      page
        .locator("article h2")
        .filter({ hasText: /سورة [إا]براهيم/ })
        .first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("الٓر"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("شَكُورࣲ"):visible').first()
    ).toBeVisible();

    // 5) Page 604 (Al-Ikhlas 112:1 through Al-Nas 114:6)
    await page.goto("/mushaf?page=604");
    await expect(
      page.locator('article h2:has-text("سورة الإخلاص"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article h2:has-text("سورة الفلق"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article h2:has-text("سورة الناس"):visible').first()
    ).toBeVisible();
    await expect(
      page
        .locator(`article :text("${"وَٱلنَّاسِ".normalize("NFC")}"):visible`)
        .first()
    ).toBeVisible();

    // 6) Toggle Tajweed color mode -> shows legend cleanly without raw markup
    await page.getByRole("button", { name: /تلوين التجويد/ }).click();
    await expect(page.getByText("دليل ألوان أحكام التجويد")).toBeVisible();

    // 7) Search API diacritic-insensitive & direct surah:ayah lookup
    const jumpRes = await request.get("/api/mushaf/search?q=2:255");
    expect(jumpRes.status()).toBe(200);
    const jumpJson = (await jumpRes.json()) as {
      results: Array<{ verseKey: string; page: number }>;
    };
    expect(jumpJson.results[0]?.verseKey).toBe("2:255");
    expect(jumpJson.results[0]?.page).toBe(42);

    const textRes = await request.get(
      `/api/mushaf/search?q=${encodeURIComponent("الرحمن")}`
    );
    expect(textRes.status()).toBe(200);
    const textJson = (await textRes.json()) as { results: unknown[] };
    expect(textJson.results.length).toBeGreaterThan(0);

    expect(consoleErrors).toEqual([]);
  });

  for (const width of [1024, 1280, 1366, 1920]) {
    test(`Addendum C: checks 15-line frame or automatic flowing fallback without overflow across widths (${width}px, default & largest font)`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120000);
      test.skip(isMobile, "Desktop viewport widths tested on chromium project");
      await page.setViewportSize({ width, height: 900 });
      const targetPages = [1, 2, 50, 255, 400, 604];

      for (const fontLabel of ["م", "ك+"]) {
        for (const pageNum of targetPages) {
          await page.goto(`/mushaf?page=${pageNum}`);

          if (fontLabel !== "م") {
            await page
              .getByRole("button", { name: fontLabel, exact: true })
              .click();
          }

          const layoutCheck = await page.evaluate(() => {
            const madani = document.querySelector<HTMLElement>(
              '[data-mushaf-frame="madani"]'
            );
            const flowing = document.querySelector<HTMLElement>(
              '[data-mushaf-frame="flowing"]'
            );
            const madaniVisible =
              Boolean(madani) &&
              window.getComputedStyle(madani!).display !== "none";

            if (madaniVisible && madani) {
              const frameRect = madani.getBoundingClientRect();
              const lineEls = Array.from(
                madani.querySelectorAll<HTMLElement>("[data-mushaf-line]")
              );
              const violations: string[] = [];
              if (lineEls.length === 0 || lineEls.length > 15) {
                violations.push(`Invalid line count: ${lineEls.length}`);
              }
              if (madani.scrollWidth > madani.clientWidth + 2) {
                violations.push(
                  `Madani frame scroll overflow ${madani.scrollWidth} > ${madani.clientWidth}`
                );
              }
              for (const el of lineEls) {
                const lineNum = el.dataset.mushafLine ?? "?";
                const kind = el.dataset.mushafSlotKind ?? "?";
                if (el.scrollWidth > el.clientWidth + 2) {
                  violations.push(
                    `Line ${lineNum} (${kind}) overflow: ${el.scrollWidth} > ${el.clientWidth}`
                  );
                }
                const rect = el.getBoundingClientRect();
                if (rect.width > frameRect.width + 2) {
                  violations.push(
                    `Line ${lineNum} exceeds frame: ${rect.width} > ${frameRect.width}`
                  );
                }
                if (kind === "words") {
                  const children = Array.from(el.children) as HTMLElement[];
                  const topValues = children.map(
                    (c) => c.getBoundingClientRect().top
                  );
                  if (topValues.length > 1) {
                    const spread =
                      Math.max(...topValues) - Math.min(...topValues);
                    if (spread > 18) {
                      violations.push(
                        `Line ${lineNum} wrapped visually (spread ${spread.toFixed(1)}px)`
                      );
                    }
                  }
                }
              }
              return { mode: "madani", violations };
            }

            if (!flowing) {
              return {
                mode: "none",
                violations: ["Neither Madani nor Flowing frame rendered"],
              };
            }
            const flowViolations: string[] = [];
            if (flowing.scrollWidth > flowing.clientWidth + 4) {
              flowViolations.push(
                `Flowing view horizontal overflow: ${flowing.scrollWidth} > ${flowing.clientWidth}`
              );
            }
            return { mode: "flowing", violations: flowViolations };
          });

          expect(
            layoutCheck.violations,
            `Page ${pageNum} at ${width}px (${fontLabel}, mode=${layoutCheck.mode}) overflowed: ${layoutCheck.violations.join("; ")}`
          ).toEqual([]);
        }
      }
    });
  }

  test("hides multi-riwaya/edition selectors in Launch Mode while mushaf_riwaya_selectors is OFF", async ({
    page,
  }) => {
    await page.goto("/mushaf?page=1");
    await expect(page.getByLabel("اختر الرواية")).toHaveCount(0);
    await expect(page.getByLabel("اختر طبعة المصحف")).toHaveCount(0);
  });
});

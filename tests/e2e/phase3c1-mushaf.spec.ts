import { expect, test } from "@playwright/test";

test.describe("Phase 3c-1 Public Mushaf Reader", () => {
  test("verifies page breaks for pages 1, 2, 255, and 604 + Tajweed legend & navigation labels", async ({
    page,
    request,
  }) => {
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
          'article :text-is("ٱلْعَـٰلَمِينَ"):visible, article :text("ٱلْعَـٰلَمِينَ"):visible'
        )
        .first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("ٱلْمَغْضُوبِ"):visible').first()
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
      page.locator('article :text("ٱلْمُفْلِحُونَ"):visible').first()
    ).toBeVisible();

    // 4) Page 255 (ends Surah Al-Ra'd 13:43 -> Surah Ibrahim 14:1..14:5)
    await page.goto("/mushaf?page=255");
    await expect(
      page.locator('article :text("وَيَقُولُ"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article h2:has-text("سورة ابراهيم"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("الٓر"):visible').first()
    ).toBeVisible();
    await expect(
      page.locator('article :text("شَكُورٍ"):visible').first()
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
      page.locator('article :text("وَٱلنَّاسِ"):visible').first()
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

  for (const width of [1280, 1920]) {
    test(`checks 15-line Madani desktop frame fit without overflow or wrapping at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      const targetPages = [1, 2, 50, 255, 400, 604];

      for (const pageNum of targetPages) {
        await page.goto(`/mushaf?page=${pageNum}`);
        const frame = page.locator('[data-mushaf-frame="madani"]');
        await expect(frame).toBeVisible();

        const metrics = await frame.evaluate((container) => {
          const lineEls = Array.from(
            container.querySelectorAll<HTMLElement>("[data-mushaf-line]")
          );
          const frameRect = container.getBoundingClientRect();
          const violations: string[] = [];

          if (lineEls.length === 0 || lineEls.length > 15) {
            violations.push(`Invalid line slot count: ${lineEls.length}`);
          }

          for (const el of lineEls) {
            const lineNum = el.dataset.mushafLine ?? "?";
            const kind = el.dataset.mushafSlotKind ?? "?";
            if (el.scrollWidth > el.clientWidth + 2) {
              violations.push(
                `Line ${lineNum} (${kind}) horizontal scroll overflow: ${el.scrollWidth} > ${el.clientWidth}`
              );
            }
            const rect = el.getBoundingClientRect();
            if (rect.width > frameRect.width + 2) {
              violations.push(
                `Line ${lineNum} exceeds frame width: ${rect.width} > ${frameRect.width}`
              );
            }
            if (kind === "words") {
              const children = Array.from(el.children) as HTMLElement[];
              const tops = new Set(
                children.map((c) =>
                  Math.round(c.getBoundingClientRect().top / 8)
                )
              );
              // Allow minor baseline vertical variance (~8-12px between text span and ayah pill),
              // fail if a whole wrapped second row exists (> 18px difference between token tops).
              const topValues = children.map(
                (c) => c.getBoundingClientRect().top
              );
              if (topValues.length > 1) {
                const spread = Math.max(...topValues) - Math.min(...topValues);
                if (spread > 18) {
                  violations.push(
                    `Line ${lineNum} wrapped onto multiple visual rows (vertical spread ${spread.toFixed(1)}px, buckets=${tops.size})`
                  );
                }
              }
            }
          }

          return {
            lineCount: lineEls.length,
            containerOverflowX:
              container.scrollWidth > container.clientWidth + 2,
            violations,
          };
        });

        expect(
          metrics.containerOverflowX,
          `Page ${pageNum} at ${width}px overflowed container horizontally`
        ).toBe(false);
        expect(
          metrics.violations,
          `Page ${pageNum} at ${width}px layout violations: ${metrics.violations.join("; ")}`
        ).toEqual([]);
      }
    });
  }
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  filterHonestPublicMetrics,
  PUBLIC_METRIC_MINIMUMS,
} from "@/lib/supabase/public-stats-helpers";

describe("Honest Public Statistics & Database-Backed Counts", () => {
  it("hides zero and below-minimum metrics and never fakes or rounds counts up", () => {
    expect(
      filterHonestPublicMetrics({
        surahsCount: 0,
        ayahsCount: 0,
        pagesCount: 0,
        publishedCoursesCount: 0,
      })
    ).toEqual([]);

    expect(
      filterHonestPublicMetrics({
        surahsCount: 2,
        ayahsCount: 11,
        pagesCount: 2,
        publishedCoursesCount: PUBLIC_METRIC_MINIMUMS.courses - 1,
      })
    ).toEqual([
      { key: "surahs", value: 2, labelAr: "سورة موثّقة" },
      { key: "ayahs", value: 11, labelAr: "آية بالرسم العثماني" },
      { key: "pages", value: 2, labelAr: "صفحة مصحف المدينة" },
    ]);

    expect(
      filterHonestPublicMetrics({
        surahsCount: 114,
        ayahsCount: 6236,
        pagesCount: 604,
        publishedCoursesCount: 4,
      }).map((m) => [m.key, m.value])
    ).toEqual([
      ["surahs", 114],
      ["ayahs", 6236],
      ["pages", 604],
      ["courses", 4],
    ]);
  });

  it("does not hardcode 114/6236/604 in src/app/(public)/page.tsx", () => {
    const homeSource = readFileSync(
      path.join(process.cwd(), "src/app/(public)/page.tsx"),
      "utf8"
    );
    expect(homeSource).not.toMatch(/CountUpStat\s+value=\{(114|6236|604)\}/);
    expect(homeSource).toContain("getPublicPlatformMetrics");
  });
});

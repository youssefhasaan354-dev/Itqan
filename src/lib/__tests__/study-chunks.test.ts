import { describe, expect, it } from "vitest";
import {
  findEntriesForAyah,
  findRiwayaPageForHafsAyah,
  formatAyahRangeLabelAr,
  resolveHafsAyahNumbersFromRiwayaRow,
  type RiwayaFullBundle,
  type StudySurahChunk,
} from "@/lib/quran/study-chunks";
import {
  normalizeArabicQuranForSearch,
  splitAyahHighlightSegments,
} from "@/lib/quran/search-normalize";
import { VERIFIED_MUSHAF_PDFS } from "@/lib/quran/mushaf-downloads";

describe("study-chunks helpers", () => {
  const sampleChunk: StudySurahChunk = {
    b: "saadi",
    s: 2,
    v: "2026-12-28",
    items: [
      { a: 1, e: 5, r: "1-5", t: "تفسير الآيات ١–٥" },
      { a: 6, t: "تفسير الآية ٦" },
    ],
  };

  it("matches grouped ayah ranges accurately", () => {
    expect(findEntriesForAyah(sampleChunk, 1)).toHaveLength(1);
    expect(findEntriesForAyah(sampleChunk, 3)[0]?.t).toBe("تفسير الآيات ١–٥");
    expect(findEntriesForAyah(sampleChunk, 5)[0]?.r).toBe("1-5");
    expect(findEntriesForAyah(sampleChunk, 6)[0]?.t).toBe("تفسير الآية ٦");
    expect(findEntriesForAyah(sampleChunk, 7)).toHaveLength(0);
  });

  it("formats grouped range label only when spanning multiple ayahs", () => {
    expect(formatAyahRangeLabelAr({ a: 1, e: 5, t: "x" })).toBe("الآيات 1–5");
    expect(formatAyahRangeLabelAr({ a: 6, t: "x" })).toBeNull();
  });

  it("maps non-Hafs riwaya ayah numbers back to Hafs cleanly", () => {
    expect(resolveHafsAyahNumbersFromRiwayaRow({ a: 1, h: [1, 2] })).toEqual([
      1, 2,
    ]);
    expect(resolveHafsAyahNumbersFromRiwayaRow({ a: 7, h: [] })).toEqual([7]);

    const bundle: RiwayaFullBundle = {
      r: "warsh",
      nameAr: "ورش عن نافع",
      v: "2026-12-28",
      pagesCount: 604,
      totalAyahs: 6214,
      pages: [
        {
          p: 1,
          rows: [
            { s: 1, sn: "الفاتحة", a: 1, h: [1, 2], j: 1, hz: 1, t: "..." },
            { s: 1, sn: "الفاتحة", a: 2, h: [3], j: 1, hz: 1, t: "..." },
          ],
        },
      ],
    };
    expect(findRiwayaPageForHafsAyah(bundle, 1, 2)?.row.a).toBe(1);
    expect(findRiwayaPageForHafsAyah(bundle, 1, 3)?.row.a).toBe(2);
    expect(findRiwayaPageForHafsAyah(bundle, 2, 1)).toBeNull();
  });
});

describe("live offline search normalization & highlighting", () => {
  it("ignores diacritics and hamza/alef variants", () => {
    const uthmani = "إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ";
    const norm = normalizeArabicQuranForSearch(uthmani);
    expect(norm).toContain(normalizeArabicQuranForSearch("اياك"));
    const segs = splitAyahHighlightSegments(uthmani, "اياك", "partial");
    expect(segs.some((s) => s.matched)).toBe(true);
  });
});

describe("verified external PDF downloads catalog", () => {
  it("includes only https archive.org links with verified size and date", () => {
    expect(VERIFIED_MUSHAF_PDFS.length).toBeGreaterThanOrEqual(8);
    for (const item of VERIFIED_MUSHAF_PDFS) {
      expect(
        item.directPdfUrl.startsWith("https://archive.org/download/")
      ).toBe(true);
      expect(item.pageUrl.startsWith("https://archive.org/details/")).toBe(
        true
      );
      expect(item.sizeMb).toMatch(/\d+(\.\d+)?\s+MB$/);
      expect(item.verifiedAt).toBeTruthy();
    }
  });
});

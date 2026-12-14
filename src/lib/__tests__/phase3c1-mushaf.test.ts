import { describe, expect, it } from "vitest";
import {
  buildMadaniPageLines,
  clampMushafPage,
  findActiveSegmentRange,
  parseAudioSegments,
  parseWordsMeta,
  stripArabicDiacriticsForSearch,
  type MushafAyahRecord,
  type MushafSurahMeta,
} from "@/lib/quran/mushaf-helpers";
import { parseTajweedMarkup } from "@/lib/quran/tajweed-parser";

function makeSurah(
  number: number,
  nameAr: string,
  bismillahPre: boolean,
  pageStart: number
): MushafSurahMeta {
  return {
    number,
    nameAr,
    nameUthmani: nameAr,
    revelationPlace: "makkah",
    ayahCount: 10,
    bismillahPre,
    pageStart,
    pageEnd: pageStart,
  };
}

describe("Phase 3c-1 Mushaf Layout, Search & Audio Segments", () => {
  it("clamps Mushaf pages strictly within 1..604", () => {
    expect(clampMushafPage(0)).toBe(1);
    expect(clampMushafPage(-5)).toBe(1);
    expect(clampMushafPage(605)).toBe(604);
    expect(clampMushafPage("abc")).toBe(1);
    expect(clampMushafPage("255")).toBe(255);
  });

  it("constructs 15-line Madani headers and Basmalah accurately (e.g. page 255 mid-page surah break)", () => {
    const surah13 = makeSurah(13, "الرعد", true, 249);
    const surah14 = makeSurah(14, "إبراهيم", true, 255);
    const surahsMap = new Map<number, MushafSurahMeta>([
      [13, surah13],
      [14, surah14],
    ]);

    const ayahs: MushafAyahRecord[] = [
      {
        id: 1750,
        surahNumber: 13,
        surahNameAr: "الرعد",
        ayahNumber: 43,
        verseKey: "13:43",
        textUthmani: "وَيَقُولُ",
        textUthmaniTajweed: "وَيَقُولُ",
        juz: 13,
        hizb: 25,
        page: 255,
        sajdah: null,
        words: parseWordsMeta([
          {
            position: 1,
            line_number: 1,
            text_uthmani: "وَيَقُولُ",
            char_type_name: "word",
          },
          {
            position: 2,
            line_number: 2,
            text_uthmani: "٤٣",
            char_type_name: "end",
          },
        ]),
      },
      {
        id: 1751,
        surahNumber: 14,
        surahNameAr: "إبراهيم",
        ayahNumber: 1,
        verseKey: "14:1",
        textUthmani: "الٓر",
        textUthmaniTajweed: "الٓر",
        juz: 13,
        hizb: 25,
        page: 255,
        sajdah: null,
        words: parseWordsMeta([
          {
            position: 1,
            line_number: 5,
            text_uthmani: "الٓر",
            char_type_name: "word",
          },
          {
            position: 2,
            line_number: 5,
            text_uthmani: "١",
            char_type_name: "end",
          },
        ]),
      },
    ];

    const lines = buildMadaniPageLines(
      ayahs,
      surahsMap,
      "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ"
    );
    expect(lines.map((l) => `${l.lineNumber}:${l.kind}`)).toEqual([
      "1:ayah_words",
      "2:ayah_words",
      "3:surah_header",
      "4:bismillah",
      "5:ayah_words",
    ]);
  });

  it("strips Arabic diacritics and normalizes hamza/alef variants for search", () => {
    expect(stripArabicDiacriticsForSearch("ٱلْحَمْدُ لِلَّهِ")).toBe("الحمد لله");
    expect(stripArabicDiacriticsForSearch("إِنَّا أَعْطَيْنَاكَ")).toBe("انا اعطيناك");
    expect(stripArabicDiacriticsForSearch("ٱلصَّلَوٰةَ")).toBe("الصلوه");
  });

  it("parses numeric and string segment tuples and matches active word range by ms", () => {
    const segs = parseAudioSegments([
      ["0", "1", "380", "730"],
      [1, 4, 740, 3082],
    ]);
    expect(segs).toHaveLength(2);
    expect(findActiveSegmentRange(segs, 500)).toEqual({
      startIdx: 0,
      endIdx: 1,
    });
    expect(findActiveSegmentRange(segs, 1500)).toEqual({
      startIdx: 1,
      endIdx: 4,
    });
    expect(findActiveSegmentRange(segs, 100)).toBeNull();
  });

  it("strips unsafe HTML in Tajweed parser while keeping allowlisted rules", () => {
    const nodes = parseTajweedMarkup(
      '<script>alert(1)</script><tajweed class="ghunnah">مّ</tajweed><img src=x onerror=alert(2)>'
    );
    expect(nodes).toEqual([
      { type: "text", content: "alert(1)" },
      { type: "tajweed", rule: "ghunnah", content: "مّ" },
    ]);
  });

  it("reattaches combining marks across Tajweed span boundaries so zero dotted circles render", () => {
    const nodes = parseTajweedMarkup(
      "صِر<tajweed class=madda_normal>\u064E\u0672</tajweed>طَ <tajweed class=ghunnah>نّ</tajweed>\u064Eةِ"
    );
    expect(nodes[0]).toEqual({ type: "text", content: "صِر\u064E" });
    expect(nodes[1]).toEqual({
      type: "tajweed",
      rule: "madda_normal",
      content: "\u0640\u0670",
    });
    expect(nodes[2]).toEqual({ type: "text", content: "طَ " });
    expect(nodes[3]).toEqual({
      type: "tajweed",
      rule: "ghunnah",
      content: "نّ\u064E",
    });
    expect(nodes[4]).toEqual({ type: "text", content: "ةِ" });
  });
});

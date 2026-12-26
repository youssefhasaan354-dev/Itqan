import { describe, expect, it } from "vitest";
import {
  buildMadaniPageLines,
  parseWordsMeta,
  type MushafAyahRecord,
  type MushafSurahMeta,
} from "@/lib/quran/mushaf-helpers";
import {
  alignUnicodeWordsWithQul,
  joinQulLayoutAndWords,
} from "@/lib/quran/qul-v2-import";

describe("QUL V2 1421H importer & strict glyph/Unicode separation", () => {
  it("attaches leading Rub el Hizb marker (۞) to the first real word and keeps Unicode count exact", () => {
    const words = alignUnicodeWordsWithQul("2:26", "۞ إِنَّ ٱللَّهَ لَا", 3);
    expect(words).toHaveLength(3);
    expect(words[0]).toBe("۞ إِنَّ");
    expect(words[1]).toBe("ٱللَّهَ");
    expect(words[2]).toBe("لَا");
  });

  it("handles documented 15:7 and 37:130 word-join differences cleanly and rejects real mismatches", () => {
    const w15_7 = alignUnicodeWordsWithQul(
      "15:7",
      "لَّوۡمَا تَأۡتِينَا بِٱلۡمَلَٰٓئِكَةِ إِن كُنتَ مِنَ ٱلصَّٰدِقِينَ",
      8
    );
    expect(w15_7).toHaveLength(8);
    expect(w15_7[0]).toBe("لَّوۡ");
    expect(w15_7[1]).toBe("مَا");

    const w37_130 = alignUnicodeWordsWithQul("37:130", "سَلَٰمٌ عَلَىٰٓ إِلۡ يَاسِينَ", 3);
    expect(w37_130).toHaveLength(3);
    expect(w37_130[2]).toBe("إِلۡ يَاسِينَ");

    expect(() => alignUnicodeWordsWithQul("1:1", "بِسْمِ اللَّهِ الرَّحْمَٰنِ", 4)).toThrow(
      /Word-count mismatch/
    );
  });

  it("joins layout DB surah_name/basmallah/ayah rows with word entries and rejects gaps", () => {
    const joined = joinQulLayoutAndWords({
      layoutRows: [
        {
          page_number: 1,
          line_number: 1,
          line_type: "surah_name",
          is_centered: 1,
          first_word_id: null,
          last_word_id: null,
          surah_number: 1,
        },
        {
          page_number: 1,
          line_number: 2,
          line_type: "ayah",
          is_centered: 1,
          first_word_id: 1,
          last_word_id: 3,
          surah_number: null,
        },
      ],
      rawWords: {
        "1:1:1": {
          id: 1,
          surah: "1",
          ayah: "1",
          word: "1",
          location: "1:1:1",
          text: "\uFC41",
        },
        "1:1:2": {
          id: 2,
          surah: "1",
          ayah: "1",
          word: "2",
          location: "1:1:2",
          text: "\uFC42",
        },
        "1:1:3": {
          id: 3,
          surah: "1",
          ayah: "1",
          word: "3",
          location: "1:1:3",
          text: "\uFC43",
        },
      },
      dbAyahs: [
        {
          verse_key: "1:1",
          surah_number: 1,
          ayah_number: 1,
          page: 1,
          text_uthmani: "بِسۡمِ ٱللَّهِ",
        },
      ],
    });

    expect(joined.layoutLines).toHaveLength(2);
    expect(joined.layoutLines[0]?.line_type).toBe("surah_name");
    expect(joined.layoutLines[1]?.is_centered).toBe(true);
    const meta = joined.wordsMetaByVerse.get("1:1")!;
    expect(meta.wordsMeta).toHaveLength(3);
    expect(meta.wordsMeta[0]?.text_uthmani).toBe("بِسۡمِ");
    expect(meta.wordsMeta[0]?.code_v2).toBe("\uFC41");
    expect(meta.wordsMeta[2]?.char_type_name).toBe("end");
    expect(meta.wordsMeta[2]?.code_v2).toBe("\uFC43");
  });

  it("parses code_v2 separately from text_uthmani and builds slots from authoritative layoutLines", () => {
    const tokens = parseWordsMeta([
      {
        position: 1,
        text_uthmani: "ٱلۡحَمۡدُ",
        code_v2: "\uFC46",
        line_number: 3,
        page_number: 1,
        char_type_name: "word",
      },
    ]);
    expect(tokens[0]?.textUthmani).toBe("ٱلۡحَمۡدُ");
    expect(tokens[0]?.codeV2).toBe("\uFC46");

    const surahMeta: MushafSurahMeta = {
      number: 1,
      nameAr: "الفاتحة",
      nameUthmani: "الفاتحة",
      revelationPlace: "makkah",
      ayahCount: 7,
      bismillahPre: false,
      pageStart: 1,
      pageEnd: 1,
    };
    const ayah: MushafAyahRecord = {
      id: 1,
      surahNumber: 1,
      surahNameAr: "الفاتحة",
      ayahNumber: 1,
      verseKey: "1:1",
      textUthmani: "ٱلۡحَمۡدُ",
      textUthmaniTajweed: "ٱلۡحَمۡدُ",
      juz: 1,
      hizb: 1,
      page: 1,
      sajdah: null,
      words: tokens,
    };

    const slots = buildMadaniPageLines(
      [ayah],
      new Map([[1, surahMeta]]),
      "بِسۡمِ ٱللَّهِ",
      [
        {
          pageNumber: 1,
          lineNumber: 1,
          lineType: "surah_name",
          isCentered: true,
          surahNumber: 1,
        },
        {
          pageNumber: 1,
          lineNumber: 2,
          lineType: "basmallah",
          isCentered: true,
          surahNumber: 1,
        },
        {
          pageNumber: 1,
          lineNumber: 3,
          lineType: "ayah",
          isCentered: true,
          surahNumber: null,
        },
      ]
    );
    expect(slots).toHaveLength(3);
    expect(slots[0]?.kind).toBe("surah_header");
    expect(slots[1]?.kind).toBe("bismillah");
    expect(slots[2]?.kind).toBe("ayah_words");
    expect(slots[2]?.isCentered).toBe(true);
  });
});

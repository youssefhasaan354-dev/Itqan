import { describe, expect, it } from "vitest";
import {
  CANONICAL_AYAH_COUNT,
  CANONICAL_SURAH_AYAH_COUNTS,
  CANONICAL_SURAH_COUNT,
} from "@/lib/quran/canonical";
import {
  normalizeForCrossSourceComparison,
  normalizeUthmaniForChecksum,
  normalizeWordsForTanzilCheck,
  sha256Hex,
  stripPrependedBasmalah,
} from "@/lib/quran/normalization";
import { parseTajweedMarkup } from "@/lib/quran/tajweed-parser";

describe("Quran canonical constants", () => {
  it("matches 114 surahs and 6,236 total ayahs", () => {
    expect(CANONICAL_SURAH_AYAH_COUNTS).toHaveLength(CANONICAL_SURAH_COUNT);
    const total = CANONICAL_SURAH_AYAH_COUNTS.reduce((acc, n) => acc + n, 0);
    expect(total).toBe(CANONICAL_AYAH_COUNT);
  });
});

describe("Quran normalization and checksums", () => {
  it("preserves Uthmani tashkeel for checksums while stripping zero-width noise", () => {
    const a = normalizeUthmaniForChecksum("  بِسْمِ\u200F   ٱللَّهِ  ");
    const b = normalizeUthmaniForChecksum("بِسْمِ ٱللَّهِ");
    expect(a).toBe(b);
    expect(sha256Hex(a)).toBe(sha256Hex(b));

    // Changing a diacritic must alter the checksum
    const altered = normalizeUthmaniForChecksum("بِسْمُ ٱللَّهِ");
    expect(sha256Hex(altered)).not.toBe(sha256Hex(a));
  });

  it("normalizes consonantal text for cross-source comparison", () => {
    const qcom = normalizeForCrossSourceComparison("ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ");
    const cloud = normalizeForCrossSourceComparison("الْحَمْدُ لِلَّهِ رَبِّ الْعَـٰلَمِينَ");
    expect(qcom).toBe(cloud);

    const maddaQcom = normalizeForCrossSourceComparison("وَبِٱلْـَٔاخِرَةِ");
    const maddaCloud = normalizeForCrossSourceComparison("وَبِٱلْءَاخِرَةِ");
    expect(maddaQcom).toBe(maddaCloud);
    // Hamza must be preserved (not erased to ا)
    expect(maddaQcom).toContain("ءا");
    expect(normalizeForCrossSourceComparison("سَا")).not.toBe(
      normalizeForCrossSourceComparison("سَءَا")
    );

    expect(normalizeForCrossSourceComparison("بَعْدَ مَا سَمِعَهُۥ", "2:181")).toBe(
      normalizeForCrossSourceComparison("بَعْدَمَا سَمِعَهُۥ", "2:181")
    );

    expect(normalizeForCrossSourceComparison("يَـٰصَـٰحِبَىِ", "12:39")).toBe(
      normalizeForCrossSourceComparison("يٰصىحبى", "12:39")
    );
  });

  it("matches Quranpedia mushafs-1 against Tanzil word-by-word tokens", () => {
    expect(normalizeWordsForTanzilCheck("لَّوۡمَا تَأۡتِينَا", "15:7")).toEqual(
      normalizeWordsForTanzilCheck("لَّوْ مَا تَأْتِينَا", "15:7")
    );
    expect(normalizeWordsForTanzilCheck("فَٱدَّٰرَٰءۡتُمۡ فِيهَاۖ", "2:72")).toEqual(
      normalizeWordsForTanzilCheck("فَٱدَّٰرَْٰٔتُمْ فِيهَا", "2:72")
    );
  });

  it("strips prepended Basmalah on ayah 1 for surahs other than 1 and 9", () => {
    const raw = normalizeForCrossSourceComparison("بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ الم");
    expect(stripPrependedBasmalah(raw, 2, 1)).toBe("الم");
    expect(stripPrependedBasmalah(raw, 1, 1)).toBe(raw);
  });
});

describe("Tajweed strict AST parser", () => {
  it("parses allowed tajweed tags and strips arbitrary HTML/scripts", () => {
    const sample =
      '<tajweed class=ghunnah>إِنَّ</tajweed> <script>alert(1)</script>ٱللَّهَ <span class="end">١</span>';
    const nodes = parseTajweedMarkup(sample);

    expect(nodes).toEqual([
      { type: "tajweed", rule: "ghunnah", content: "إِنَّ" },
      { type: "text", content: " alert(1)ٱللَّهَ " },
      { type: "end", content: "١" },
    ]);
  });

  it("downgrades unknown tajweed classes to plain text", () => {
    const nodes = parseTajweedMarkup(
      "<tajweed class=unknown_rule>مِن</tajweed>"
    );
    expect(nodes).toEqual([{ type: "text", content: "مِن" }]);
  });
});

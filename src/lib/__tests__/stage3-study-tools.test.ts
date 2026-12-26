import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  alignMorphologyWordsToDbIndices,
  extractDbDisplayWords,
  htmlToCleanStudyText,
  normalizeStudySearchText,
} from "@/lib/quran/study-normalize";
import { matchesNormalizedSearch } from "@/lib/quran/search-normalize";

describe("Stage 3 Study Tools & Search Normalization", () => {
  it("keeps module_study_tools disabled by default in Launch Mode", () => {
    expect(isVisibilityEnabled(DEFAULT_SITE_CONFIG, "module_study_tools")).toBe(
      false
    );
  });

  it("strips HTML markup safely to plain Arabic paragraphs without XSS surface", () => {
    const raw =
      '<p><span class="book-ayah">﴿بِسْمِ اللَّهِ﴾</span><br />تفسير <script>alert(1)</script> صحيح&nbsp;وموثّق</p>';
    const clean = htmlToCleanStudyText(raw);
    expect(clean).not.toContain("<");
    expect(clean).not.toContain(">");
    expect(clean).toContain("﴿بِسْمِ اللَّهِ﴾\nتفسير");
    expect(clean).toContain("صحيح وموثّق");
    expect(normalizeStudySearchText(raw)).toContain("تفسير");
  });

  it("filters standalone waqf symbols cleanly when indexing display words", () => {
    const words = extractDbDisplayWords("ذَٰلِكَ ٱلۡكِتَٰبُ لَا رَيۡبَۛ فِيهِۛ ۖ هُدٗى");
    expect(words).toEqual(["ذَٰلِكَ", "ٱلۡكِتَٰبُ", "لَا", "رَيۡبَۛ", "فِيهِۛ", "هُدٗى"]);
  });

  it("aligns split-rasm ayahs (e.g. 13:37 بعد ما) 100% accurately to DB word indices", () => {
    const dbWords = ["أَهۡوَآءَهُم", "بَعۡدَ", "مَا", "جَآءَكَ"];
    const morphWords = [
      { number: 1, text: "أَهۡوَآءَهُم" },
      { number: 2, text: "بَعۡدَ مَا" },
      { number: 3, text: "جَآءَكَ" },
    ];
    expect(alignMorphologyWordsToDbIndices(dbWords, morphWords)).toEqual([
      1, 2, 4,
    ]);
  });

  it("distinguishes whole-word vs partial vs phrase search modes accurately", () => {
    const norm = "الحمد لله رب العالمين";
    expect(
      matchesNormalizedSearch({
        normalizedText: norm,
        normalizedQuery: "حمد",
        mode: "partial",
      })
    ).toBe(true);
    expect(
      matchesNormalizedSearch({
        normalizedText: norm,
        normalizedQuery: "حمد",
        mode: "word",
      })
    ).toBe(false);
    expect(
      matchesNormalizedSearch({
        normalizedText: norm,
        normalizedQuery: "رب العالمين",
        mode: "phrase",
      })
    ).toBe(true);
  });
});

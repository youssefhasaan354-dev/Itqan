import { createHash } from "node:crypto";

/**
 * Documented Quranic Normalization Specification (v1):
 *
 * Purpose:
 * 1) Deterministic SHA-256 checksums for `data/quran-manifest.json` (`normalizeUthmaniForChecksum`).
 * 2) Cross-source comparison between Quran.com API v4 and AlQuran Cloud (`normalizeForCrossSourceComparison`).
 *
 * Notice the distinction:
 * - `normalizeUthmaniForChecksum` preserves Uthmani orthography and tashkeel intact
 *   while applying NFC normalization, trimming leading/trailing whitespace,
 *   collapsing internal whitespace runs to a single ASCII space, and stripping
 *   non-printing directional marks (LRM/RLM/ZWJ/ZWNJ). Any change to a diacritic
 *   or letter changes the SHA-256 hash.
 * - `normalizeForCrossSourceComparison` strips tashkeel, tatweel, waqf marks,
 *   sajdah markers, and unifies alef/alef-wasla/alef-maqsura variants so two
 *   distinct Uthmani encoding conventions (Quran.com vs AlQuran Cloud) can be
 *   verified to contain the exact same consonantal Quranic words.
 */

const BIDI_AND_ZERO_WIDTH_RE =
  /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

// Arabic diacritics, Quranic annotation signs (U+0610..U+061A, U+064B..U+065F, U+0670, U+06D6..U+06ED)
const ARABIC_DIACRITICS_AND_WAQF_RE =
  /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;

// End-of-ayah markers & ornamental digits sometimes embedded by external APIs
const AYAH_END_NUMBER_RE = /[\u06DD\u0660-\u0669\u06F0-\u06F90-9]+/g;

export function normalizeUthmaniForChecksum(text: string): string {
  return text
    .normalize("NFC")
    .replace(BIDI_AND_ZERO_WIDTH_RE, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeForCrossSourceComparison(text: string): string {
  return (
    text
      .normalize("NFC")
      .replace(BIDI_AND_ZERO_WIDTH_RE, "")
      .replace(AYAH_END_NUMBER_RE, "")
      .replace(ARABIC_DIACRITICS_AND_WAQF_RE, "")
      // Unify Alef Wasla (ٱ U+0671) and Hamza Alef variants to bare Alef for cross-source consonantal check
      .replace(/[\u0671\u0622\u0623\u0625]/g, "\u0627")
      // Unify standalone Hamza + Alef (ءا) used by AlQuran Cloud with Alef Madda/floating hamza (آ/ا) used by Quran.com
      .replace(/\u0621\u0627/g, "\u0627")
      // Unify Yeh / Farsi Yeh variants when encoded differently across editions
      .replace(/[\u06CC]/g, "\u064A")
      // Explicit Uthmani Rasm encoding equivalences between Quran.com v4 & AlQuran Cloud:
      // 1) "بعد ما" (2:181, 8:6, 13:37) encoded joined as "بعدما" in AlQuran Cloud
      .replace(/بعد ما/g, "بعدما")
      // 2) "يَـٰصَـٰحِبَىِ" (12:39, 12:41) where AlQuran Cloud uses a medial ى seat before dagger alef
      .replace(/يصىحبى/g, "يصحبى")
      .replace(/\s+/g, " ")
      .trim()
  );
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Strips leading "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ" when an external edition
 * (such as AlQuran Cloud) prepends Basmalah onto Ayah 1 of Surahs 2..114 (excluding Surah 1 & 9).
 */
export function stripPrependedBasmalah(
  normalizedConsonantalText: string,
  surahNumber: number,
  ayahNumber: number
): string {
  if (surahNumber === 1 || surahNumber === 9 || ayahNumber !== 1) {
    return normalizedConsonantalText;
  }
  const basmalah = "بسم الله الرحمن الرحيم";
  if (normalizedConsonantalText.startsWith(`${basmalah} `)) {
    return normalizedConsonantalText.slice(basmalah.length + 1).trim();
  }
  return normalizedConsonantalText;
}

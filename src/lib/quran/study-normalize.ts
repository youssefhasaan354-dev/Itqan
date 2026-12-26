import { normalizeArabicQuranForSearch } from "@/lib/quran/search-normalize";

const WAQF_ONLY_RE = /^[\u06D6-\u06ED\u06DD\u06E9\u06DE]+$/;

/**
 * Splits an ayah's Uthmani text into non-waqf display word tokens in exact order.
 */
export function extractDbDisplayWords(textUthmani: string): string[] {
  return textUthmani
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length > 0 && !WAQF_ONLY_RE.test(tok));
}

/**
 * Converts HTML fragments from classical Quranpedia dumps into clean, safe plain Arabic paragraphs
 * with zero HTML tags or script/injection surface.
 */
export function htmlToCleanStudyText(rawHtml: string): string {
  return rawHtml
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function normalizeStudySearchText(input: string): string {
  return normalizeArabicQuranForSearch(htmlToCleanStudyText(input));
}

/**
 * Aligns morphology words (Quranic Arabic Corpus) to 1-based DB display word indices
 * (`ayahs.text_uthmani` non-waqf whitespace tokens), resolving the 5 split-rasm ayahs (e.g. بعد ما / إل ياسين).
 */
export function alignMorphologyWordsToDbIndices(
  dbWords: readonly string[],
  morphWords: ReadonlyArray<{ number: number; text: string }>
): number[] {
  if (morphWords.length === 0) return [];
  if (dbWords.length === morphWords.length) {
    return morphWords.map((_, i) => i + 1);
  }

  const mapped: number[] = [];
  let dbIdx = 0;
  let mIdx = 0;

  while (mIdx < morphWords.length) {
    const clampedDb = Math.min(dbIdx + 1, Math.max(1, dbWords.length));
    const mw = morphWords[mIdx]!;
    const dw = dbWords[dbIdx] ?? "";
    const nextDw = dbWords[dbIdx + 1] ?? "";
    const nextMw = morphWords[mIdx + 1]?.text ?? "";

    // Case A: Morphology combines two DB tokens (e.g. "بَعۡدَ مَا")
    if (
      nextDw &&
      normalizeArabicQuranForSearch(`${dw} ${nextDw}`) ===
        normalizeArabicQuranForSearch(mw.text)
    ) {
      mapped.push(clampedDb);
      dbIdx += 2;
      mIdx += 1;
      continue;
    }

    // Case B: DB combines two morphology tokens
    if (
      nextMw &&
      normalizeArabicQuranForSearch(dw) ===
        normalizeArabicQuranForSearch(`${mw.text} ${nextMw}`)
    ) {
      mapped.push(clampedDb);
      mapped.push(clampedDb);
      dbIdx += 1;
      mIdx += 2;
      continue;
    }

    mapped.push(clampedDb);
    dbIdx += 1;
    mIdx += 1;
  }

  return mapped;
}

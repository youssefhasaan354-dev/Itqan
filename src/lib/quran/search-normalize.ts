export type SearchMatchMode = "partial" | "word" | "phrase" | "root";

const ARABIC_DIACRITICS_AND_TATWEEL =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/**
 * Canonical Arabic Quran search normalization shared symmetrically with
 * Postgres `public.normalize_arabic_quran(text)`:
 * - strips tashkeel, tatweel, and waqf marks
 * - unifies أ / إ / آ / ٱ -> ا
 * - unifies ى -> ي, ة -> ه, ؤ -> و, ئ -> ي
 * - normalizes whitespace
 */
export function normalizeArabicQuranForSearch(raw: string): string {
  return raw
    .replace(ARABIC_DIACRITICS_AND_TATWEEL, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function matchesNormalizedSearch(params: {
  normalizedText: string;
  normalizedQuery: string;
  mode: SearchMatchMode;
}): boolean {
  const { normalizedText, normalizedQuery, mode } = params;
  if (!normalizedQuery) return false;

  if (mode === "partial") {
    return normalizedText.includes(normalizedQuery);
  }

  if (mode === "phrase") {
    const paddedText = ` ${normalizedText} `;
    const paddedQuery = ` ${normalizedQuery} `;
    return paddedText.includes(paddedQuery);
  }

  // Whole-word match (every query token must match a whole word token in order or presence)
  const textTokens = normalizedText.split(" ");
  const queryTokens = normalizedQuery.split(" ").filter(Boolean);
  if (queryTokens.length === 0) return false;
  if (queryTokens.length === 1) {
    return textTokens.includes(queryTokens[0]!);
  }
  return queryTokens.every((qt) => textTokens.includes(qt));
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

/**
 * Splits display Uthmani text into highlighted vs plain runs without
 * ever emitting raw HTML. Matches each display word against the normalized query.
 */
export function splitAyahHighlightSegments(
  displayText: string,
  rawQuery: string,
  mode: SearchMatchMode
): HighlightSegment[] {
  const normalizedQuery = normalizeArabicQuranForSearch(rawQuery);
  if (!normalizedQuery) return [{ text: displayText, matched: false }];

  const queryWords = normalizedQuery.split(" ").filter(Boolean);
  const tokens = displayText.split(/(\s+)/);

  return tokens.map((tok) => {
    if (!tok.trim()) return { text: tok, matched: false };
    const normTok = normalizeArabicQuranForSearch(tok);
    if (!normTok) return { text: tok, matched: false };

    const isMatch =
      mode === "partial"
        ? queryWords.some((q) => normTok.includes(q))
        : queryWords.some((q) => normTok === q);

    return { text: tok, matched: isMatch };
  });
}

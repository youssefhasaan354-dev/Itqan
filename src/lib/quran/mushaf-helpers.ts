import { CANONICAL_PAGE_COUNT } from "./canonical";

export interface MushafWordToken {
  position: number;
  wordIndex: number; // 0-based index among charTypeName === "word"; -1 for "end"
  lineNumber: number;
  textUthmani: string;
  codeV2?: string | null;
  charTypeName: "word" | "end";
}

export interface LayoutLineRecord {
  pageNumber: number;
  lineNumber: number;
  lineType: "surah_name" | "basmallah" | "ayah";
  isCentered: boolean;
  surahNumber: number | null;
}

export interface MushafAyahRecord {
  id: number;
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  verseKey: string;
  textUthmani: string;
  textUthmaniTajweed: string;
  juz: number;
  hizb: number;
  page: number;
  sajdah: string | null;
  words: MushafWordToken[];
}

export interface MushafSurahMeta {
  number: number;
  nameAr: string;
  nameUthmani: string;
  revelationPlace: string;
  ayahCount: number;
  bismillahPre: boolean;
  pageStart: number;
  pageEnd: number;
}

export interface MushafJuzStart {
  juz: number;
  page: number;
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
}

export interface MushafHizbStart {
  hizb: number;
  page: number;
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
}

export interface MushafReciterInfo {
  id: string;
  slug: string;
  nameAr: string;
  styleAr: string;
  supportsWordSync: boolean;
  setId?: string | null;
  granularity?: "ayah_files" | "surah_files";
  coveredSurahsCount?: number;
  offlineAllowed?: boolean;
  displayOrder?: number;
  cacheVersion?: number;
}

export interface PublishedRiwayaOption {
  id: string;
  slug: string;
  nameAr: string;
  imamAr: string;
  rawiAr: string;
  isBuiltInDefault: boolean;
}

export interface PublishedEditionOption {
  id: string;
  riwayaId: string;
  riwayaSlug: string;
  slug: string;
  nameAr: string;
  layoutSource: string;
  pagesCount: number;
  linesPerPage: number;
  scriptFontAsset: string;
  fontUrl: string | null;
  fontLicenseText: string;
  isDefault: boolean;
  displayOrder: number;
  cacheVersion: number;
  verifiedBy: string | null;
  verifiedAt: string | null;
  manifestChecksum: string | null;
  isBuiltInDefault: boolean;
}

export type MadaniLineSlot =
  | {
      lineNumber: number;
      kind: "surah_header";
      surah: MushafSurahMeta;
      isCentered?: boolean;
    }
  | {
      lineNumber: number;
      kind: "bismillah";
      text: string;
      surahNumber: number;
      isCentered?: boolean;
    }
  | {
      lineNumber: number;
      kind: "ayah_words";
      isCentered?: boolean;
      tokens: Array<{
        ayahId: number;
        surahNumber: number;
        ayahNumber: number;
        verseKey: string;
        token: MushafWordToken;
      }>;
    };

export interface AudioSegmentEntry {
  wordStartIdx: number;
  wordEndIdx: number;
  startMs: number;
  endMs: number;
}

export type BookmarkColor = "gold" | "emerald" | "ruby" | "sapphire" | "amber";

export interface KhatmaPlanSummary {
  id: string;
  titleAr: string;
  targetDays: number;
  startPage: number;
  currentPage: number;
  status: "active" | "paused" | "completed";
  startedAt: string;
  completedAt: string | null;
}

export interface MushafUserState {
  bookmarks: Array<{
    id: string;
    surahNumber: number;
    ayahNumber: number;
    mushafPage: number;
    labelAr: string;
    color: BookmarkColor;
  }>;
  lastReadPage: number | null;
  notesByAyahId: Record<
    number,
    Array<{ id: string; bodyText: string; updatedAt: string }>
  >;
  preferredReciterId: string | null;
  khatmaPlans: KhatmaPlanSummary[];
}

export function clampMushafPage(raw: unknown): number {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number.parseInt(raw, 10)
        : 1;
  if (!Number.isFinite(num) || Number.isNaN(num)) return 1;
  return Math.max(1, Math.min(CANONICAL_PAGE_COUNT, Math.trunc(num)));
}

/**
 * Strips Arabic diacritics, waqf annotations, tatweel, and normalizes alef/ya variants
 * for diacritic-insensitive Arabic search across `ayahs.text_imlaei_simple`.
 */
export function stripArabicDiacriticsForSearch(input: string): string {
  return input
    .normalize("NFC")
    .replace(/[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[\u0671\u0622\u0623\u0625]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseWordsMeta(raw: unknown): MushafWordToken[] {
  if (!Array.isArray(raw)) return [];
  const out: MushafWordToken[] = [];
  let wordCounter = 0;

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const charTypeName = obj.char_type_name === "end" ? "end" : "word";
    const position = Number(obj.position ?? out.length + 1);
    const lineNumber = Number(obj.line_number ?? 1);
    const textUthmani =
      typeof obj.text_uthmani === "string" ? obj.text_uthmani : "";
    const codeV2 =
      typeof obj.code_v2 === "string" && obj.code_v2.length > 0
        ? obj.code_v2
        : null;
    if (!textUthmani) continue;

    out.push({
      position: Number.isFinite(position) ? position : out.length + 1,
      wordIndex: charTypeName === "word" ? wordCounter++ : -1,
      lineNumber:
        Number.isFinite(lineNumber) && lineNumber >= 1 && lineNumber <= 15
          ? lineNumber
          : 1,
      textUthmani,
      codeV2,
      charTypeName,
    });
  }

  return out;
}

export function parseAudioSegments(raw: unknown): AudioSegmentEntry[] {
  if (!Array.isArray(raw)) return [];
  const list: AudioSegmentEntry[] = [];

  for (const entry of raw) {
    if (!Array.isArray(entry) || entry.length < 4) continue;
    const wordStartIdx = Number(entry[0]);
    const wordEndIdx = Number(entry[1]);
    const startMs = Number(entry[2]);
    const endMs = Number(entry[3]);
    if (
      Number.isFinite(wordStartIdx) &&
      Number.isFinite(wordEndIdx) &&
      Number.isFinite(startMs) &&
      Number.isFinite(endMs)
    ) {
      list.push({ wordStartIdx, wordEndIdx, startMs, endMs });
    }
  }

  return list.sort((a, b) => a.startMs - b.startMs);
}

/**
 * Finds the active 0-based `[wordStartIdx, wordEndIdx)` half-open word range at `currentMs`.
 */
export function findActiveSegmentRange(
  segments: readonly AudioSegmentEntry[],
  currentMs: number
): { startIdx: number; endIdx: number } | null {
  for (const seg of segments) {
    if (currentMs >= seg.startMs && currentMs <= seg.endMs) {
      return { startIdx: seg.wordStartIdx, endIdx: seg.wordEndIdx };
    }
  }
  return null;
}

/**
 * Constructs the 15-line Madani Mushaf layout slots for a single page (`1..604`).
 * When authoritative rows from `mushaf_layout_lines` (`qpc-v2-15-lines.db`) are supplied,
 * uses them verbatim for `surah_name`, `basmallah`, `ayah`, and `is_centered`.
 * Falls back to `words_meta` heuristic only when `layoutLines` is empty (e.g. unit tests / custom editions).
 */
export function buildMadaniPageLines(
  ayahs: readonly MushafAyahRecord[],
  surahsMap: ReadonlyMap<number, MushafSurahMeta>,
  bismillahText: string,
  layoutLines?: readonly LayoutLineRecord[]
): MadaniLineSlot[] {
  if (ayahs.length === 0) return [];

  const lineTokens = new Map<
    number,
    Array<{
      ayahId: number;
      surahNumber: number;
      ayahNumber: number;
      verseKey: string;
      token: MushafWordToken;
    }>
  >();

  for (const ayah of ayahs) {
    for (const token of ayah.words) {
      const bucket = lineTokens.get(token.lineNumber) ?? [];
      bucket.push({
        ayahId: ayah.id,
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
        verseKey: ayah.verseKey,
        token,
      });
      lineTokens.set(token.lineNumber, bucket);
    }
  }

  if (layoutLines && layoutLines.length > 0) {
    const sortedLayout = [...layoutLines].sort(
      (a, b) => a.lineNumber - b.lineNumber
    );
    const result: MadaniLineSlot[] = [];
    for (const row of sortedLayout) {
      if (row.lineType === "surah_name") {
        const surah = row.surahNumber
          ? surahsMap.get(row.surahNumber)
          : undefined;
        if (surah) {
          result.push({
            lineNumber: row.lineNumber,
            kind: "surah_header",
            surah,
            isCentered: row.isCentered,
          });
        }
        continue;
      }
      if (row.lineType === "basmallah") {
        if (bismillahText) {
          result.push({
            lineNumber: row.lineNumber,
            kind: "bismillah",
            text: bismillahText,
            surahNumber: row.surahNumber ?? ayahs[0]?.surahNumber ?? 1,
            isCentered: row.isCentered,
          });
        }
        continue;
      }
      const tokens = lineTokens.get(row.lineNumber);
      if (tokens && tokens.length > 0) {
        result.push({
          lineNumber: row.lineNumber,
          kind: "ayah_words",
          isCentered: row.isCentered,
          tokens,
        });
      }
    }
    return result;
  }

  const headerSlots = new Map<number, MadaniLineSlot>();
  for (const ayah of ayahs) {
    const surahMeta = surahsMap.get(ayah.surahNumber);
    if (ayah.ayahNumber === 1 && surahMeta && ayah.words.length > 0) {
      const firstLine = ayah.words[0]!.lineNumber;
      const headerLine = surahMeta.bismillahPre ? firstLine - 2 : firstLine - 1;
      if (headerLine >= 1) {
        headerSlots.set(headerLine, {
          lineNumber: headerLine,
          kind: "surah_header",
          surah: surahMeta,
          isCentered: true,
        });
      }
      if (surahMeta.bismillahPre && firstLine - 1 >= 1 && bismillahText) {
        headerSlots.set(firstLine - 1, {
          lineNumber: firstLine - 1,
          kind: "bismillah",
          text: bismillahText,
          surahNumber: surahMeta.number,
          isCentered: true,
        });
      }
    }
  }

  const allLineNums = Array.from(
    new Set([...headerSlots.keys(), ...lineTokens.keys()])
  ).sort((a, b) => a - b);

  const result: MadaniLineSlot[] = [];
  for (const lineNum of allLineNums) {
    const hdr = headerSlots.get(lineNum);
    if (hdr) {
      result.push(hdr);
    }
    const tokens = lineTokens.get(lineNum);
    if (tokens && tokens.length > 0) {
      result.push({
        lineNumber: lineNum,
        kind: "ayah_words",
        tokens,
      });
    }
  }

  return result;
}

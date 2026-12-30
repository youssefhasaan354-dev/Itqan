/**
 * Original 15-line layout solver for KFGQPC riwaya datasets (`page`, `line_start`, `line_end`).
 *
 * Word-level line breaks inside multi-line ayahs are NOT present in KFGQPC's official JSON,
 * so this module computes balanced breaks constrained STRICTLY to `[line_start..line_end]`
 * using real Canvas font measurement (falling back cleanly to base-letter width estimates
 * during SSR or before the font loads).
 *
 * Written from scratch for Athar Al-Quran (zero third-party/AGPL code copied).
 */

export interface KfgqpcLayoutAyah {
  s: number;
  a: number;
  j: number;
  ls: number;
  le: number;
  p1: number;
  p2?: number;
  h?: number[];
  t: string;
  m: string;
}

export interface KfgqpcLayoutBundle {
  slug: string;
  source: string;
  version: string;
  fontFile: string;
  fontFamily: string;
  jsonSha256: string;
  fontSha256: string;
  pagesCount: number;
  totalAyahs: number;
  surahs: Record<string, { ar: string; en: string }>;
  pages: Record<string, number[]>;
  ayahs: KfgqpcLayoutAyah[];
}

export interface RiwayaLineToken {
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  hafsAyahs: number[];
  juz: number;
  wordIndex: number;
  text: string;
  isEndMarker: boolean;
  markerText?: string;
}

export type RiwayaPageLineSlot =
  | {
      kind: "surah_header";
      lineNumber: number;
      surahNumber: number;
      surahNameAr: string;
    }
  | {
      kind: "bismillah";
      lineNumber: number;
      surahNumber: number;
      text: string;
    }
  | {
      kind: "words";
      lineNumber: number;
      isCentered: boolean;
      tokens: RiwayaLineToken[];
    };

export type TextWidthMeasurer = (text: string) => number;

const DIACRITICS_RE =
  /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0816-\u08FF\u0640]/gu;

/**
 * Deterministic fallback width estimator when Canvas 2D is unavailable (SSR / tests).
 */
export function estimateArabicTokenWidth(token: string): number {
  const base = token.replace(DIACRITICS_RE, "");
  return Math.max(1.2, base.length) + 0.9;
}

/**
 * Creates a browser Canvas 2D measurer bound to the loaded KFGQPC riwaya font.
 */
export function createCanvasFontMeasurer(
  fontFamily: string,
  fontSizePx = 24
): TextWidthMeasurer {
  if (typeof document === "undefined") return estimateArabicTokenWidth;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return estimateArabicTokenWidth;
    ctx.font = `${fontSizePx}px '${fontFamily}', serif`;
    return (text: string) => {
      const m = ctx.measureText(text).width;
      return m > 0 ? m : estimateArabicTokenWidth(text) * 8;
    };
  } catch {
    return estimateArabicTokenWidth;
  }
}

/**
 * Splits a sequence of items into `lineCount` contiguous non-empty slices
 * minimizing the sum of squared deviations from the ideal weighted line width
 * (accounting for optional already-used width on the first line and reserved
 * width on the last line).
 */
export function partitionTokensIntoLines<T>(
  items: T[],
  widths: number[],
  lineCount: number,
  leadingUsedWidth = 0,
  trailingReservedWidth = 0
): T[][] {
  if (lineCount <= 1 || items.length === 0) {
    return [items];
  }
  const n = items.length;
  if (n <= lineCount) {
    // At most one token per line; place sequentially, pad trailing empty arrays
    const out: T[][] = [];
    for (let i = 0; i < lineCount; i += 1) {
      out.push(i < n ? [items[i]!] : []);
    }
    return out;
  }

  const prefix: number[] = new Array(n + 1).fill(0);
  for (let i = 0; i < n; i += 1) {
    prefix[i + 1] = prefix[i]! + (widths[i] ?? 1);
  }
  const totalW = prefix[n]! + leadingUsedWidth + trailingReservedWidth;
  const target = totalW / lineCount;

  // dp[l][i] = min cost to place first i tokens onto l lines
  const INF = Number.POSITIVE_INFINITY;
  const dp: number[][] = Array.from({ length: lineCount + 1 }, () =>
    new Array<number>(n + 1).fill(INF)
  );
  const prev: number[][] = Array.from({ length: lineCount + 1 }, () =>
    new Array<number>(n + 1).fill(-1)
  );
  dp[0]![0] = 0;

  for (let l = 1; l <= lineCount; l += 1) {
    const minI = l;
    const maxI = n - (lineCount - l);
    for (let i = minI; i <= maxI; i += 1) {
      const minJ = l - 1;
      const maxJ = i - 1;
      for (let j = minJ; j <= maxJ; j += 1) {
        const baseCost = dp[l - 1]![j]!;
        if (baseCost === INF) continue;
        let lineW = prefix[i]! - prefix[j]!;
        if (l === 1) lineW += leadingUsedWidth;
        if (l === lineCount) lineW += trailingReservedWidth;
        const diff = lineW - target;
        const cost = baseCost + diff * diff;
        if (cost < dp[l]![i]!) {
          dp[l]![i] = cost;
          prev[l]![i] = j;
        }
      }
    }
  }

  const result: T[][] = new Array(lineCount);
  let cursor = n;
  for (let l = lineCount; l >= 1; l -= 1) {
    const start = prev[l]![cursor]!;
    if (start < 0) {
      result[l - 1] = items.slice(0, cursor);
      cursor = 0;
    } else {
      result[l - 1] = items.slice(start, cursor);
      cursor = start;
    }
  }
  return result;
}

function tokenizeAyahWords(ayah: KfgqpcLayoutAyah): RiwayaLineToken[] {
  const words = ayah.t
    .split(/\s+/u)
    .map((w) => w.trim())
    .filter(Boolean);
  const key = `${ayah.s}:${ayah.a}`;
  const tokens: RiwayaLineToken[] = words.map((word, idx) => ({
    ayahKey: key,
    surahNumber: ayah.s,
    ayahNumber: ayah.a,
    hafsAyahs: ayah.h ?? [ayah.a],
    juz: ayah.j,
    wordIndex: idx,
    text: word,
    isEndMarker: false,
  }));
  // Attach ayah-end marker as a dedicated clickable token directly after the last word
  tokens.push({
    ayahKey: key,
    surahNumber: ayah.s,
    ayahNumber: ayah.a,
    hafsAyahs: ayah.h ?? [ayah.a],
    juz: ayah.j,
    wordIndex: words.length,
    text: ayah.m,
    isEndMarker: true,
    markerText: ayah.m,
  });
  return tokens;
}

interface PlacedAyahSegment {
  ayah: KfgqpcLayoutAyah;
  startLine: number;
  endLine: number;
  /** Tokens assigned to THIS page */
  tokens: RiwayaLineToken[];
}

const DEFAULT_BASMALAH = "بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ";

/**
 * Builds the exact 1..15 line slots for a single page of a KFGQPC riwaya.
 */
export function buildKfgqpcPageLines(
  bundle: KfgqpcLayoutBundle,
  pageNumber: number,
  measure: TextWidthMeasurer = estimateArabicTokenWidth
): RiwayaPageLineSlot[] {
  const indices = bundle.pages[String(pageNumber)] ?? [];
  const lineBuckets: Map<number, RiwayaLineToken[]> = new Map();
  const specialSlots: Map<number, RiwayaPageLineSlot> = new Map();

  // Standardize bismillah string from Surah 1:1 if it is Kufi/Makki, else standard
  const surah1Ayah1 = bundle.ayahs.find((x) => x.s === 1 && x.a === 1);
  const bismillahText =
    surah1Ayah1 && surah1Ayah1.ls === 2 ? surah1Ayah1.t : DEFAULT_BASMALAH;

  const segments: PlacedAyahSegment[] = [];

  for (const idx of indices) {
    const ayah = bundle.ayahs[idx];
    if (!ayah) continue;
    const p1 = ayah.p1;
    const p2 = ayah.p2 ?? p1;
    const allTokens = tokenizeAyahWords(ayah);

    if (p1 === p2) {
      const startLine = Math.max(1, Math.min(15, ayah.ls));
      const endLine = Math.max(startLine, Math.min(15, ayah.le));
      segments.push({ ayah, startLine, endLine, tokens: allTokens });
    } else {
      // Multi-page ayah: partition across ALL lines spanning both pages so
      // every single word appears exactly once without dropping or duplicating!
      const linesOnP1 = Math.max(1, 15 - ayah.ls + 1);
      const linesOnP2 = Math.max(1, ayah.le);
      const totalSpanLines = linesOnP1 + linesOnP2;
      const widths = allTokens.map((tok) => measure(tok.text));
      const splitAll = partitionTokensIntoLines(
        allTokens,
        widths,
        totalSpanLines
      );
      if (pageNumber === p1) {
        const p1Tokens = splitAll.slice(0, linesOnP1).flat();
        segments.push({
          ayah,
          startLine: Math.max(1, Math.min(15, ayah.ls)),
          endLine: 15,
          tokens: p1Tokens,
        });
      } else if (pageNumber === p2) {
        const p2Tokens = splitAll.slice(linesOnP1).flat();
        segments.push({
          ayah,
          startLine: 1,
          endLine: Math.max(1, Math.min(15, ayah.le)),
          tokens: p2Tokens,
        });
      }
    }

    // Place surah header & basmalah on the exact empty lines directly above `ls`
    if (ayah.a === 1 && ayah.p1 === pageNumber) {
      const sName = bundle.surahs[String(ayah.s)]?.ar ?? "";
      const hasBasmalahLine =
        ayah.s !== 9 && !(ayah.s === 1 && ayah.ls === 2) && ayah.ls >= 3;
      if (hasBasmalahLine) {
        specialSlots.set(ayah.ls - 2, {
          kind: "surah_header",
          lineNumber: ayah.ls - 2,
          surahNumber: ayah.s,
          surahNameAr: sName,
        });
        specialSlots.set(ayah.ls - 1, {
          kind: "bismillah",
          lineNumber: ayah.ls - 1,
          surahNumber: ayah.s,
          text: bismillahText,
        });
      } else if (ayah.ls >= 2) {
        specialSlots.set(ayah.ls - 1, {
          kind: "surah_header",
          lineNumber: ayah.ls - 1,
          surahNumber: ayah.s,
          surahNameAr: sName,
        });
      }
    }
  }

  // First pass: place single-line segments so we know exact leading/trailing occupied widths
  const lineWidthSoFar = new Map<number, number>();
  const addToLine = (line: number, tokens: RiwayaLineToken[]) => {
    if (tokens.length === 0) return;
    let bucket = lineBuckets.get(line);
    if (!bucket) {
      bucket = [];
      lineBuckets.set(line, bucket);
    }
    for (const tok of tokens) {
      bucket.push(tok);
      lineWidthSoFar.set(
        line,
        (lineWidthSoFar.get(line) ?? 0) + measure(tok.text)
      );
    }
  };

  // Precompute trailing reserved width for any line shared with the next single-line ayah
  const nextLineHeadWidth = new Map<number, number>();
  for (const seg of segments) {
    if (seg.startLine === seg.endLine) {
      const w = seg.tokens.reduce((acc, t) => acc + measure(t.text), 0);
      nextLineHeadWidth.set(
        seg.startLine,
        (nextLineHeadWidth.get(seg.startLine) ?? 0) + w
      );
    }
  }

  for (const seg of segments) {
    const lineCount = seg.endLine - seg.startLine + 1;
    if (lineCount <= 1 || seg.tokens.length <= 1) {
      addToLine(seg.startLine, seg.tokens);
      continue;
    }

    // Measure leading width already on `startLine`
    const leadingW = lineWidthSoFar.get(seg.startLine) ?? 0;
    // Measure trailing width that single-line ayahs on `endLine` will occupy
    const trailingW = nextLineHeadWidth.get(seg.endLine) ?? 0;

    // Keep the ayah-end marker attached to the last word so a marker is never orphaned!
    const lastIdx = seg.tokens.length - 1;
    const hasMarker = lastIdx >= 1 && seg.tokens[lastIdx]!.isEndMarker === true;
    const workTokens: Array<RiwayaLineToken[]> = hasMarker
      ? [
          ...seg.tokens.slice(0, lastIdx - 1).map((t) => [t]),
          [seg.tokens[lastIdx - 1]!, seg.tokens[lastIdx]!],
        ]
      : seg.tokens.map((t) => [t]);
    const workWidths = workTokens.map((group) =>
      group.reduce((acc, t) => acc + measure(t.text), 0)
    );

    const partitioned = partitionTokensIntoLines(
      workTokens,
      workWidths,
      lineCount,
      leadingW,
      trailingW
    );
    for (let offset = 0; offset < lineCount; offset += 1) {
      const lineNum = seg.startLine + offset;
      const flat = (partitioned[offset] ?? []).flat();
      addToLine(lineNum, flat);
    }
  }

  // Emit ordered slots across all occupied lines (preserving surah headers & basmalah)
  const slots: RiwayaPageLineSlot[] = [];
  for (let l = 1; l <= 15; l += 1) {
    const sp = specialSlots.get(l);
    if (sp) {
      slots.push(sp);
      continue;
    }
    const toks = lineBuckets.get(l);
    if (toks && toks.length > 0) {
      slots.push({
        kind: "words",
        lineNumber: l,
        isCentered: pageNumber <= 2,
        tokens: toks,
      });
    }
  }

  return slots;
}

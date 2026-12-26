export interface QulRawWordEntry {
  id: number;
  surah: number | string;
  ayah: number | string;
  word: number | string;
  location: string;
  text: string;
}

export interface QulLayoutPageRow {
  page_number: number;
  line_number: number;
  line_type: string;
  is_centered: number | boolean;
  first_word_id: number | string | null;
  last_word_id: number | string | null;
  surah_number: number | string | null;
}

export interface MappedWordMetaEntry {
  position: number;
  text_uthmani: string;
  code_v2: string;
  line_number: number;
  page_number: number;
  char_type_name: "word" | "end";
}

export interface MappedLayoutLineRow {
  edition_slug: string;
  page_number: number;
  line_number: number;
  line_type: "surah_name" | "basmallah" | "ayah";
  is_centered: boolean;
  surah_number: number | null;
  first_word_id: number | null;
  last_word_id: number | null;
}

const STANDALONE_WAQF_RE = /^[\u06D6-\u06ED\u06DD\u06E9\u06DE]+$/;

/**
 * Aligns verified DB `text_uthmani` words against QPC V2 word entries for an ayah.
 * Never mutates the DB `text_uthmani` column; only supplies readable Arabic fallback tokens
 * for word metadata (`words_meta`) with explicit documented orthographic equivalence for
 * the 2 compound words differing between Quranpedia and 1421H Madinah script (`15:7`, `37:130`).
 */
export function alignUnicodeWordsWithQul(
  verseKey: string,
  textUthmani: string,
  expectedWordCount: number
): string[] {
  const rawTokens = textUthmani.trim().split(/\s+/).filter(Boolean);
  const mergedWaqf: string[] = [];
  let pendingPrefix = "";

  for (const tok of rawTokens) {
    if (STANDALONE_WAQF_RE.test(tok)) {
      if (mergedWaqf.length > 0) {
        mergedWaqf[mergedWaqf.length - 1] =
          `${mergedWaqf[mergedWaqf.length - 1]} ${tok}`;
      } else {
        // Leading marker such as Rub el Hizb (۞, U+06DE) attaches to the following word
        pendingPrefix = pendingPrefix ? `${pendingPrefix} ${tok}` : tok;
      }
    } else if (pendingPrefix) {
      mergedWaqf.push(`${pendingPrefix} ${tok}`);
      pendingPrefix = "";
    } else {
      mergedWaqf.push(tok);
    }
  }
  if (pendingPrefix) {
    if (mergedWaqf.length > 0) {
      mergedWaqf[mergedWaqf.length - 1] =
        `${mergedWaqf[mergedWaqf.length - 1]} ${pendingPrefix}`;
    } else {
      mergedWaqf.push(pendingPrefix);
    }
  }

  let normalized = mergedWaqf;

  // Documented orthographic word-join equivalence between Quranpedia and QPC V2 1421H:
  // - 15:7: Quranpedia combines "لَّوۡمَا" while 1421H splits "لَّوۡ" + "مَا"
  // - 37:130: Quranpedia separates "إِلۡ" + "يَاسِينَ" while 1421H renders "إِلۡ يَاسِينَ" as 1 glyph
  if (verseKey === "15:7" && normalized.length !== expectedWordCount) {
    const out: string[] = [];
    for (const w of normalized) {
      if (w.startsWith("لَّوۡمَا")) {
        out.push("لَّوۡ", "مَا" + w.slice("لَّوۡمَا".length));
      } else {
        out.push(w);
      }
    }
    normalized = out;
  } else if (verseKey === "37:130" && normalized.length !== expectedWordCount) {
    const out: string[] = [];
    for (let i = 0; i < normalized.length; i++) {
      if (normalized[i] === "إِلۡ" && normalized[i + 1]?.startsWith("يَاسِينَ")) {
        out.push(`${normalized[i]} ${normalized[i + 1]}`);
        i++;
      } else {
        out.push(normalized[i]!);
      }
    }
    normalized = out;
  }

  if (normalized.length !== expectedWordCount) {
    throw new Error(
      `Word-count mismatch at ${verseKey}: DB aligned ${normalized.length} Unicode word(s) vs QPC V2 ${expectedWordCount} word glyph(s).`
    );
  }

  return normalized;
}

export interface JoinQulResult {
  layoutLines: MappedLayoutLineRow[];
  wordsMetaByVerse: Map<
    string,
    { pageNumber: number; wordsMeta: MappedWordMetaEntry[] }
  >;
}

/**
 * Joins `qpc-v2-15-lines.db` (`pages` table) with `qpc-v2.json` (`surah:ayah:word` entries)
 * and verified DB `ayahs`, failing hard on any gap, overlap, line/page anomaly, or mismatch.
 */
export function joinQulLayoutAndWords(params: {
  layoutRows: readonly QulLayoutPageRow[];
  rawWords: Record<string, QulRawWordEntry>;
  dbAyahs: ReadonlyArray<{
    verse_key: string;
    surah_number: number;
    ayah_number: number;
    page: number;
    text_uthmani: string;
  }>;
  editionSlug?: string;
}): JoinQulResult {
  const editionSlug = params.editionSlug ?? "hafs-default";
  const wordById = new Map<
    number,
    {
      id: number;
      surah: number;
      ayah: number;
      word: number;
      verseKey: string;
      text: string;
    }
  >();

  for (const [locKey, entry] of Object.entries(params.rawWords)) {
    const id = Number(entry.id);
    const surah = Number(entry.surah);
    const ayah = Number(entry.ayah);
    const word = Number(entry.word);
    const expectedKey = `${surah}:${ayah}:${word}`;
    if (
      !Number.isInteger(id) ||
      id < 1 ||
      !Number.isInteger(surah) ||
      !Number.isInteger(ayah) ||
      !Number.isInteger(word) ||
      locKey !== expectedKey ||
      !entry.text
    ) {
      throw new Error(`Malformed QPC V2 entry at key "${locKey}".`);
    }
    if (wordById.has(id)) {
      throw new Error(`Duplicate QPC V2 word id ${id} at "${locKey}".`);
    }
    wordById.set(id, {
      id,
      surah,
      ayah,
      word,
      verseKey: `${surah}:${ayah}`,
      text: entry.text,
    });
  }

  const linePlacementById = new Map<
    number,
    { pageNumber: number; lineNumber: number }
  >();
  const layoutLines: MappedLayoutLineRow[] = [];

  for (const row of params.layoutRows) {
    const pageNumber = Number(row.page_number);
    const lineNumber = Number(row.line_number);
    const lineType = row.line_type;
    if (
      lineType !== "surah_name" &&
      lineType !== "basmallah" &&
      lineType !== "ayah"
    ) {
      throw new Error(
        `Unexpected QUL line_type "${String(lineType)}" at page ${pageNumber} line ${lineNumber}.`
      );
    }

    const surahNumber =
      row.surah_number !== null &&
      row.surah_number !== "" &&
      Number.isFinite(Number(row.surah_number))
        ? Number(row.surah_number)
        : null;
    const firstWordId =
      row.first_word_id !== null &&
      row.first_word_id !== "" &&
      Number.isFinite(Number(row.first_word_id))
        ? Number(row.first_word_id)
        : null;
    const lastWordId =
      row.last_word_id !== null &&
      row.last_word_id !== "" &&
      Number.isFinite(Number(row.last_word_id))
        ? Number(row.last_word_id)
        : null;

    if (lineType === "surah_name" && (!surahNumber || surahNumber < 1)) {
      throw new Error(
        `surah_name line missing surah_number at page ${pageNumber} line ${lineNumber}.`
      );
    }

    if (lineType === "ayah") {
      if (!firstWordId || !lastWordId || lastWordId < firstWordId) {
        throw new Error(
          `Invalid word range [${firstWordId}..${lastWordId}] at page ${pageNumber} line ${lineNumber}.`
        );
      }
      for (let id = firstWordId; id <= lastWordId; id++) {
        if (!wordById.has(id)) {
          throw new Error(
            `Layout DB references missing QPC word id ${id} at page ${pageNumber} line ${lineNumber}.`
          );
        }
        if (linePlacementById.has(id)) {
          throw new Error(
            `Overlapping QPC word id ${id} at page ${pageNumber} line ${lineNumber}.`
          );
        }
        linePlacementById.set(id, { pageNumber, lineNumber });
      }
    }

    layoutLines.push({
      edition_slug: editionSlug,
      page_number: pageNumber,
      line_number: lineNumber,
      line_type: lineType,
      is_centered: Boolean(row.is_centered),
      surah_number: surahNumber,
      first_word_id: firstWordId,
      last_word_id: lastWordId,
    });
  }

  if (linePlacementById.size !== wordById.size) {
    throw new Error(
      `Layout DB word coverage mismatch: placed ${linePlacementById.size} vs ${wordById.size} QPC word entries.`
    );
  }

  // Group QPC entries by `surah:ayah` and verify `word` sequence 1..N
  const entriesByVerse = new Map<
    string,
    Array<NonNullable<ReturnType<typeof wordById.get>>>
  >();
  for (const entry of wordById.values()) {
    const list = entriesByVerse.get(entry.verseKey) ?? [];
    list.push(entry);
    entriesByVerse.set(entry.verseKey, list);
  }

  if (entriesByVerse.size !== params.dbAyahs.length) {
    throw new Error(
      `Ayah count mismatch: QPC V2 has ${entriesByVerse.size} ayahs vs DB ${params.dbAyahs.length} ayahs.`
    );
  }

  const wordsMetaByVerse = new Map<
    string,
    { pageNumber: number; wordsMeta: MappedWordMetaEntry[] }
  >();

  for (const dbAyah of params.dbAyahs) {
    const verseEntries = entriesByVerse.get(dbAyah.verse_key);
    if (!verseEntries || verseEntries.length < 2) {
      throw new Error(
        `Missing or incomplete QPC V2 entries for ayah ${dbAyah.verse_key}.`
      );
    }

    verseEntries.sort((a, b) => a.word - b.word);
    for (let i = 0; i < verseEntries.length; i++) {
      if (verseEntries[i]!.word !== i + 1) {
        throw new Error(
          `Non-contiguous QPC word numbering at ${dbAyah.verse_key}: expected ${i + 1}, got ${verseEntries[i]!.word}.`
        );
      }
      const expectedLocKey = `${dbAyah.surah_number}:${dbAyah.ayah_number}:${i + 1}`;
      const rawLookup = params.rawWords[expectedLocKey];
      if (!rawLookup || Number(rawLookup.id) !== verseEntries[i]!.id) {
        throw new Error(
          `Strict surah:ayah:word key mismatch at ${expectedLocKey}.`
        );
      }
    }

    const qpcWordsCount = verseEntries.length - 1;
    const unicodeWords = alignUnicodeWordsWithQul(
      dbAyah.verse_key,
      dbAyah.text_uthmani,
      qpcWordsCount
    );

    const wordsMeta: MappedWordMetaEntry[] = [];
    let ayahPageNumber: number | null = null;

    for (let i = 0; i < verseEntries.length; i++) {
      const q = verseEntries[i]!;
      const placement = linePlacementById.get(q.id);
      if (!placement) {
        throw new Error(`Missing line placement for word id ${q.id}.`);
      }
      if (ayahPageNumber === null) {
        ayahPageNumber = placement.pageNumber;
      } else if (placement.pageNumber !== ayahPageNumber) {
        throw new Error(
          `Ayah ${dbAyah.verse_key} unexpectedly split across pages ${ayahPageNumber} and ${placement.pageNumber}.`
        );
      }

      const isEnd = i === verseEntries.length - 1;
      wordsMeta.push({
        position: q.word,
        text_uthmani: isEnd ? String(dbAyah.ayah_number) : unicodeWords[i]!,
        code_v2: q.text,
        line_number: placement.lineNumber,
        page_number: placement.pageNumber,
        char_type_name: isEnd ? "end" : "word",
      });
    }

    if (ayahPageNumber !== dbAyah.page) {
      throw new Error(
        `Page boundary mismatch at ${dbAyah.verse_key}: QPC page=${ayahPageNumber} vs DB page=${dbAyah.page}.`
      );
    }

    wordsMetaByVerse.set(dbAyah.verse_key, {
      pageNumber: ayahPageNumber,
      wordsMeta,
    });
  }

  return { layoutLines, wordsMetaByVerse };
}

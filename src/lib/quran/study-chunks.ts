/**
 * Static compressed JSON study-chunk & 8-riwaya client loader.
 *
 * Loads per-book per-surah study chunks (`books/<bookId>/<surah>.json`) and
 * per-riwaya bundles (`riwayat/<slug>/full.json`) on demand from the public
 * Supabase Storage bucket `study-chunks` (immutable 1-year CDN cache + SW offline cache).
 *
 * Zero tafsir text is stored in Postgres; only metadata & per-book `is_published`
 * toggles live in `public.tafsir_sources`.
 */

export type StudyBookKind =
  "tafsir" | "irab" | "asbab" | "gharib" | "meanings" | "benefits";

export type StudyPermissionStatus =
  "cleared" | "published_owner_decision_pending" | "pending_review";

export interface StudyCatalogBook {
  id: string;
  kind: StudyBookKind;
  titleAr: string;
  authorAr: string;
  eraAr: string | null;
  publisherAr: string;
  editionText: string;
  versionText: string;
  sourceUrl: string;
  attributionAr: string;
  sortOrder: number;
  ayahCoverageCount: number;
  surahCount: number;
  /** Present only for partial-coverage books (<114 surahs) to prevent HTTP 400 missing-chunk fetches */
  availableSurahs?: number[];
  totalBytes: number;
  totalGzipBytes: number;
  sha256: string;
  chunksBasePath: string;
}

export interface StudyChunkEntry {
  a: number; // start ayah
  e?: number; // end ayah if grouped
  r?: string; // range label e.g. "1-5"
  t: string; // clean verbatim plain text
  au?: string; // note author
  cat?: string; // note category
  w?: Array<{ word: string; meaning: string }>;
}

export interface StudySurahChunk {
  b: string;
  s: number;
  v: string;
  items: StudyChunkEntry[];
}

export interface RiwayaCatalogMeta {
  slug: string;
  qpMushafId: number;
  nameAr: string;
  shortAr: string;
  fontFile: string;
  fontFamily: string;
  layoutMode: "page-15-line" | "flowing";
  layoutNoteAr: string;
  sourceLabelAr: string;
  ayahCountSystem: string;
  pagesCount: number;
  totalAyahs: number;
  mappedAyahs: number;
  unmappedAyahs: number;
  fullBytes: number;
  fullGzipBytes: number;
  hasVerifiedAudio: boolean;
}

export interface RiwayaAyahRow {
  s: number; // surah number
  sn: string; // surah name
  a: number; // ayah number in this riwaya
  h: number[]; // mapped Hafs ayah number(s) in same surah
  j: number; // juz
  hz: number; // hizb
  t: string; // verbatim riwaya text
}

export interface RiwayaFullBundle {
  r: string;
  nameAr: string;
  v: string;
  pagesCount: number;
  totalAyahs: number;
  pages: Array<{ p: number; rows: RiwayaAyahRow[] }>;
}

export interface OfflineSearchIndex {
  v: string;
  riwaya: string;
  count: number;
  surahs: Array<{ n: number; name: string; ayahs: number }>;
  // Tuple: [surah, ayah, page, textUthmani, normalizedSearchText]
  rows: Array<[number, number, number, string, string]>;
}

export function getStudyChunksBaseUrl(): string | null {
  const supaUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "") ?? "";
  if (!supaUrl) return null;
  return `${supaUrl}/storage/v1/object/public/study-chunks`;
}

// In-memory LRU caches to avoid redundant fetches during study sessions
const chunkMemCache = new Map<string, StudySurahChunk>();
const riwayaMemCache = new Map<string, RiwayaFullBundle>();
let catalogMemCache: {
  books: StudyCatalogBook[];
  riwayat: RiwayaCatalogMeta[];
  version: string;
} | null = null;
let searchIndexPromise: Promise<OfflineSearchIndex | null> | null = null;

export async function loadStudyCatalog(): Promise<{
  books: StudyCatalogBook[];
  riwayat: RiwayaCatalogMeta[];
  version: string;
} | null> {
  if (catalogMemCache) return catalogMemCache;
  try {
    const res = await fetch("/data/study/catalog.json", {
      cache: "force-cache",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      books?: StudyCatalogBook[];
      riwayat?: RiwayaCatalogMeta[];
      version?: string;
    };
    catalogMemCache = {
      books: Array.isArray(json.books) ? json.books : [],
      riwayat: Array.isArray(json.riwayat) ? json.riwayat : [],
      version: json.version ?? "1",
    };
    return catalogMemCache;
  } catch {
    return null;
  }
}

export async function loadStudySurahChunk(
  bookId: string,
  surahNumber: number,
  chunksBasePath?: string,
  cacheVersion?: number
): Promise<StudySurahChunk | null> {
  if (surahNumber < 1 || surahNumber > 114) return null;
  const v = cacheVersion ?? 1;
  const key = `${bookId}:${surahNumber}:v${v}`;
  const hit = chunkMemCache.get(key);
  if (hit) return hit;

  const base = getStudyChunksBaseUrl();
  if (!base) return null;
  const rel = `${chunksBasePath ?? `books/${bookId}`}/${surahNumber}.json`;
  const url = v > 1 ? `${base}/${rel}?v=${v}` : `${base}/${rel}`;

  try {
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) return null;
    const json = (await res.json()) as StudySurahChunk;
    if (!json || !Array.isArray(json.items)) return null;
    chunkMemCache.set(key, json);
    if (chunkMemCache.size > 160) {
      const oldest = chunkMemCache.keys().next().value;
      if (oldest) chunkMemCache.delete(oldest);
    }
    return json;
  } catch {
    return null;
  }
}

/**
 * Matches all entries in a surah chunk covering a target Hafs ayah number,
 * including grouped ranges (`a <= ayah <= e`).
 */
export function findEntriesForAyah(
  chunk: StudySurahChunk | null,
  ayahNumber: number
): StudyChunkEntry[] {
  if (!chunk) return [];
  return chunk.items.filter((item) => {
    const end = item.e ?? item.a;
    return ayahNumber >= item.a && ayahNumber <= end;
  });
}

export function formatAyahRangeLabelAr(entry: StudyChunkEntry): string | null {
  const end = entry.e ?? entry.a;
  if (end <= entry.a) return null;
  return `الآيات ${entry.a}–${end}`;
}

export async function loadRiwayaBundle(
  slug: string
): Promise<RiwayaFullBundle | null> {
  const hit = riwayaMemCache.get(slug);
  if (hit) return hit;

  const base = getStudyChunksBaseUrl();
  if (!base) return null;
  const url = `${base}/riwayat/${encodeURIComponent(slug)}/full.json`;
  try {
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) return null;
    const json = (await res.json()) as RiwayaFullBundle;
    if (!json || !Array.isArray(json.pages)) return null;
    riwayaMemCache.set(slug, json);
    return json;
  } catch {
    return null;
  }
}

/**
 * Maps a riwaya ayah row to its canonical Hafs ayah number(s) so tafsir,
 * search, asbab, i'rab, and notes stay accurately aligned across numbering systems.
 */
export function resolveHafsAyahNumbersFromRiwayaRow(
  row: Pick<RiwayaAyahRow, "a" | "h">
): number[] {
  if (Array.isArray(row.h) && row.h.length > 0) {
    return row.h.filter((n) => Number.isFinite(n) && n >= 1);
  }
  return [row.a];
}

/**
 * Maps a canonical Hafs ayah number to the matching page in a given riwaya bundle.
 */
export function findRiwayaPageForHafsAyah(
  bundle: RiwayaFullBundle,
  surahNumber: number,
  hafsAyahNumber: number
): { page: number; row: RiwayaAyahRow } | null {
  for (const pageObj of bundle.pages) {
    for (const row of pageObj.rows) {
      if (row.s !== surahNumber) continue;
      if (
        row.h.includes(hafsAyahNumber) ||
        (row.h.length === 0 && row.a === hafsAyahNumber)
      ) {
        return { page: pageObj.p, row };
      }
    }
  }
  return null;
}

export async function loadOfflineHafsSearchIndex(): Promise<OfflineSearchIndex | null> {
  if (searchIndexPromise) return searchIndexPromise;
  searchIndexPromise = (async () => {
    try {
      const res = await fetch("/data/search/hafs-index.json", {
        cache: "force-cache",
      });
      if (!res.ok) {
        searchIndexPromise = null;
        return null;
      }
      const json = (await res.json()) as OfflineSearchIndex;
      if (!json || !Array.isArray(json.rows)) {
        searchIndexPromise = null;
        return null;
      }
      return json;
    } catch {
      searchIndexPromise = null;
      return null;
    }
  })();
  return searchIndexPromise;
}

export function clearStudyChunkCachesForTests(): void {
  chunkMemCache.clear();
  riwayaMemCache.clear();
  catalogMemCache = null;
  searchIndexPromise = null;
}

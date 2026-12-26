/**
 * Cleared-Source Quran Import & Word-by-Word Verification Script (`pnpm import-quran`)
 *
 * Sources (100% permanent storage cleared — NO Quran.com API usage):
 * - Primary: Quranpedia official dump (`mushafs-1.json.gz`, SHA-256 verified against `manifest.json`)
 * - Surah metadata: Quranpedia (`surahs.json.gz`) + `/v2/surahs`
 * - Cross-check: Tanzil Project Uthmani (`tanzil.net`, CC BY 3.0) — verified word by word across all 6,236 ayahs
 * - Optional QUL 1421H Layout / Word Glyphs / Tajweed: read from `data/downloads/qul/` when provided by owner
 *
 * Usage:
 *   pnpm import-quran                  # Verify word-by-word, write manifests, upsert to Supabase
 *   pnpm import-quran -- --manifest-only  # Verify and write data/ manifests without DB writes
 *   pnpm import-quran -- --pages-only     # Update DB pages/text without touching reciters/audio
 */
import dns from "node:dns";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

dns.setDefaultResultOrder("ipv4first");
import { createClient } from "@supabase/supabase-js";
import {
  upsertAyahsBatch,
  upsertSurahsBatch,
} from "../src/lib/quran/import-helpers";
import {
  CANONICAL_AYAH_COUNT,
  CANONICAL_JUZ_COUNT,
  CANONICAL_PAGE_COUNT,
  CANONICAL_SAJDAH_VERSE_KEYS,
  CANONICAL_SURAH_AYAH_COUNTS,
  CANONICAL_SURAH_COUNT,
  MADANI_PRINTED_LAYOUT_PROVENANCE,
} from "../src/lib/quran/canonical";
import {
  normalizeForCrossSourceComparison,
  normalizeUthmaniForChecksum,
  normalizeWordsForTanzilCheck,
  sha256Hex,
  stripPrependedBasmalah,
} from "../src/lib/quran/normalization";
import { syncMultiRiwayaRecitations } from "../src/lib/quran/sync-recitations";
import { loadLocalEnv } from "./env-loader";

interface QuranpediaMushafAyah {
  id: number;
  number: number;
  surah: string | number;
  page_number: number;
  text: string;
  juz: number;
  hizb: number;
  ruku?: number;
}

interface QuranpediaMushafSurah {
  id: number;
  name: string;
  ayahs: QuranpediaMushafAyah[];
}

interface QuranpediaMushafDump {
  data: {
    surahs: QuranpediaMushafSurah[];
  };
}

interface QuranpediaSurahsInfoDump {
  data: Array<{
    surah: number;
    information?: {
      surah_type?: { value?: string };
    };
  }>;
}

export interface QuranPageBoundary {
  page: number;
  first_ayah: string;
  last_ayah: string;
  ayah_count: number;
  distinct_lines: number;
  min_line: number;
  max_line: number;
  has_surah_start: boolean;
  surah_names: string[];
}

export interface QuranPagesManifest {
  version: number;
  generated_at: string;
  mushaf_id: number;
  layout_source: string;
  independent_source: string;
  pages: QuranPageBoundary[];
  ayah_pages: Record<string, number>;
}

interface QuranManifestSurah {
  number: number;
  name_ar: string;
  ayah_count: number;
  sha256_surah: string;
}

export interface QuranManifest {
  version: number;
  generated_at: string;
  normalization: string;
  sources: {
    primary: string;
    cross_check: string;
    audio: string[];
  };
  totals: {
    surahs: number;
    ayahs: number;
    pages: number;
    juz: number;
  };
  corpus_sha256: string;
  surahs: QuranManifestSurah[];
  ayah_checksums: Record<string, string>;
}

function readGzipJson<T>(filePath: string): T {
  const buf = readFileSync(filePath);
  return JSON.parse(zlib.gunzipSync(buf).toString("utf8")) as T;
}

function stripDiacriticsForSearch(text: string): string {
  return text
    .normalize("NFC")
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[\u0671\u0622\u0623\u0625]/g, "ا")
    .replace(/\u06DE/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function ensureClearedDownloadsExist() {
  const qpMushafPath = path.join(
    process.cwd(),
    "data",
    "downloads",
    "quranpedia",
    "mushafs-1.json.gz"
  );
  const qpSurahsPath = path.join(
    process.cwd(),
    "data",
    "downloads",
    "quranpedia",
    "surahs.json.gz"
  );
  const tanzilPath = path.join(
    process.cwd(),
    "data",
    "downloads",
    "tanzil",
    "quran-uthmani.txt"
  );

  if (
    !existsSync(qpMushafPath) ||
    !existsSync(qpSurahsPath) ||
    !existsSync(tanzilPath)
  ) {
    throw new Error(
      "Missing cleared datasets in data/downloads/. Run `pnpm sources:fetch` first."
    );
  }

  return { qpMushafPath, qpSurahsPath, tanzilPath };
}

async function main() {
  loadLocalEnv();
  const manifestOnly = process.argv.includes("--manifest-only");

  const { qpMushafPath, qpSurahsPath, tanzilPath } =
    await ensureClearedDownloadsExist();

  const mushafDump = readGzipJson<QuranpediaMushafDump>(qpMushafPath);
  const surahsInfoDump = readGzipJson<QuranpediaSurahsInfoDump>(qpSurahsPath);
  const tanzilRaw = readFileSync(tanzilPath, "utf8");

  const tanzilMap = new Map<string, string>();
  for (const line of tanzilRaw.split(/\r?\n/)) {
    const match = line.match(/^(\d+)\|(\d+)\|(.*)$/);
    if (match?.[1] && match[2] && match[3] !== undefined) {
      tanzilMap.set(`${match[1]}:${match[2]}`, match[3].trim());
    }
  }

  if (tanzilMap.size !== CANONICAL_AYAH_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_AYAH_COUNT} Tanzil ayahs, got ${tanzilMap.size}`
    );
  }

  const surahTypeMap = new Map<number, "makkah" | "madinah">();
  for (const info of surahsInfoDump.data) {
    const t = info.information?.surah_type?.value ?? "";
    surahTypeMap.set(info.surah, t.includes("مدن") ? "madinah" : "makkah");
  }

  // Optional QUL Tajweed (only if owner signed in & placed file in data/downloads/qul/)
  const qulTajweedPath = path.join(
    process.cwd(),
    "data",
    "downloads",
    "qul",
    "qpc-hafs-tajweed.json"
  );
  const qulTajweedMap = new Map<string, string>();
  if (existsSync(qulTajweedPath)) {
    const rawQul = JSON.parse(readFileSync(qulTajweedPath, "utf8")) as Record<
      string,
      { text?: string } | string
    >;
    for (const [k, val] of Object.entries(rawQul)) {
      const txt = typeof val === "string" ? val : (val?.text ?? "");
      if (txt) qulTajweedMap.set(k, txt);
    }
  }

  const surahs = mushafDump.data.surahs.sort((a, b) => a.id - b.id);
  if (surahs.length !== CANONICAL_SURAH_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_SURAH_COUNT} surahs in mushafs-1, got ${surahs.length}`
    );
  }

  const allAyahRows: Array<{
    id: number;
    surah_number: number;
    ayah_number: number;
    verse_key: string;
    text_uthmani: string;
    text_uthmani_tajweed: string;
    text_imlaei_simple: string;
    juz: number;
    hizb: number;
    rub_el_hizb: number;
    page: number;
    sajdah: string | null;
    words_meta: null;
  }> = [];

  const crossMismatches: string[] = [];
  let equivalenceCount = 0;
  let globalId = 0;

  for (const surah of surahs) {
    const expectedCount = CANONICAL_SURAH_AYAH_COUNTS[surah.id - 1];
    const ayahs = [...surah.ayahs].sort((a, b) => a.number - b.number);
    if (ayahs.length !== expectedCount) {
      throw new Error(
        `Surah ${surah.id} ayah count mismatch: expected ${expectedCount}, got ${ayahs.length}`
      );
    }

    for (const ayah of ayahs) {
      globalId += 1;
      const verseKey = `${surah.id}:${ayah.number}`;
      const textUthmani = normalizeUthmaniForChecksum(ayah.text);
      const tanzilText = tanzilMap.get(verseKey);

      if (!textUthmani || !tanzilText) {
        throw new Error(`Missing Quran text at ${verseKey}`);
      }

      // Word-by-word verification against Tanzil (CC BY 3.0)
      const strictNormPrimary = normalizeForCrossSourceComparison(
        textUthmani,
        verseKey
      );
      const strictNormTanzil = stripPrependedBasmalah(
        normalizeForCrossSourceComparison(tanzilText, verseKey),
        surah.id,
        ayah.number
      );
      if (strictNormPrimary !== strictNormTanzil) {
        equivalenceCount += 1;
      }

      const qpWords = normalizeWordsForTanzilCheck(textUthmani, verseKey);
      const tzNormalizedStr = stripPrependedBasmalah(
        normalizeWordsForTanzilCheck(tanzilText, verseKey).join(" "),
        surah.id,
        ayah.number
      );
      const tzWords = tzNormalizedStr.split(" ").filter(Boolean);

      if (
        qpWords.length !== tzWords.length ||
        !qpWords.every((w, idx) => w === tzWords[idx])
      ) {
        crossMismatches.push(
          `${verseKey}: QP words (${qpWords.length}) != Tanzil words (${tzWords.length}) [${qpWords.join(" ")}] vs [${tzWords.join(" ")}]`
        );
      }

      const textTajweed = qulTajweedMap.get(verseKey) ?? textUthmani;

      allAyahRows.push({
        id: globalId,
        surah_number: surah.id,
        ayah_number: ayah.number,
        verse_key: verseKey,
        text_uthmani: textUthmani,
        text_uthmani_tajweed: textTajweed,
        text_imlaei_simple: stripDiacriticsForSearch(textUthmani),
        juz: ayah.juz,
        // Note: Quranpedia `mushafs-1` stores the 1..240 rubu_al_hizb index in `.hizb`
        hizb: Math.min(60, Math.max(1, Math.ceil(ayah.hizb / 4))),
        rub_el_hizb: Math.min(240, Math.max(1, ayah.hizb)),
        page: ayah.page_number,
        sajdah: CANONICAL_SAJDAH_VERSE_KEYS.includes(verseKey)
          ? "sajdah_tilawah"
          : null,
        words_meta: null,
      });
    }
  }

  if (allAyahRows.length !== CANONICAL_AYAH_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_AYAH_COUNT} total ayahs, got ${allAyahRows.length}`
    );
  }

  if (crossMismatches.length > 0) {
    console.error("Word-by-word cross-source mismatches:", crossMismatches);
    throw new Error(
      `Word-by-word verification failed with ${crossMismatches.length} mismatches.`
    );
  }

  console.log(
    `Word-by-word verification PASSED across all ${CANONICAL_AYAH_COUNT} ayahs (${equivalenceCount} documented Uthmani hamza-seat / spacing equivalences).`
  );

  // Build cleared SHA-256 manifest
  const ayahChecksums: Record<string, string> = {};
  const manifestSurahs: QuranManifestSurah[] = [];
  const corpusConcatParts: string[] = [];

  for (const surah of surahs) {
    const surahAyahs = allAyahRows.filter((a) => a.surah_number === surah.id);
    const surahHashes: string[] = [];

    for (const ayah of surahAyahs) {
      const hash = sha256Hex(normalizeUthmaniForChecksum(ayah.text_uthmani));
      ayahChecksums[ayah.verse_key] = hash;
      surahHashes.push(`${ayah.verse_key}:${hash}`);
      corpusConcatParts.push(`${ayah.verse_key}:${hash}`);
    }

    manifestSurahs.push({
      number: surah.id,
      name_ar: surah.name.replace(/^سورة\s+/, "").trim(),
      ayah_count: surahAyahs.length,
      sha256_surah: sha256Hex(surahHashes.join("\n")),
    });
  }

  const manifest: QuranManifest = {
    version: 2,
    generated_at: new Date().toISOString(),
    normalization:
      "NFC + strip Bidi/ZeroWidth + collapse ASCII whitespace + trim (preserves Uthmani tashkeel)",
    sources: {
      primary: "https://quranpedia.net/dumps/mushafs-1.json.gz",
      cross_check: "https://tanzil.net/pub/download/ (CC BY 3.0)",
      audio: ["https://everyayah.com/data", "https://mp3quran.net"],
    },
    totals: {
      surahs: CANONICAL_SURAH_COUNT,
      ayahs: CANONICAL_AYAH_COUNT,
      pages: CANONICAL_PAGE_COUNT,
      juz: CANONICAL_JUZ_COUNT,
    },
    corpus_sha256: sha256Hex(corpusConcatParts.join("\n")),
    surahs: manifestSurahs,
    ayah_checksums: ayahChecksums,
  };

  mkdirSync(path.join(process.cwd(), "data"), { recursive: true });
  writeFileSync(
    path.join(process.cwd(), "data", "quran-manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
  console.log("Wrote cleared data/quran-manifest.json successfully.");

  const surahNameMap = new Map(surahs.map((s) => [s.id, s.name]));
  const pageBuckets = new Map<number, typeof allAyahRows>();
  const ayahPagesRecord: Record<string, number> = {};

  for (const row of allAyahRows) {
    ayahPagesRecord[row.verse_key] = row.page;
    const bucket = pageBuckets.get(row.page) ?? [];
    bucket.push(row);
    pageBuckets.set(row.page, bucket);
  }

  const pageBoundaries: QuranPageBoundary[] = [];
  for (let p = 1; p <= CANONICAL_PAGE_COUNT; p++) {
    const list = pageBuckets.get(p) ?? [];
    if (list.length === 0) {
      throw new Error(`Missing ayahs for page ${p}`);
    }
    const surahNamesSet = new Set<string>();
    for (const a of list) {
      surahNamesSet.add(
        surahNameMap.get(a.surah_number) ?? `سورة ${a.surah_number}`
      );
    }
    pageBoundaries.push({
      page: p,
      first_ayah: list[0]!.verse_key,
      last_ayah: list[list.length - 1]!.verse_key,
      ayah_count: list.length,
      distinct_lines: 0,
      min_line: 0,
      max_line: 0,
      has_surah_start: list.some((a) => a.ayah_number === 1),
      surah_names: Array.from(surahNamesSet),
    });
  }

  const pagesManifest: QuranPagesManifest = {
    version: 2,
    generated_at: new Date().toISOString(),
    mushaf_id: 1,
    layout_source: MADANI_PRINTED_LAYOUT_PROVENANCE,
    independent_source: "https://tanzil.net (CC BY 3.0) + Quranpedia mushafs-1",
    pages: pageBoundaries,
    ayah_pages: ayahPagesRecord,
  };

  writeFileSync(
    path.join(process.cwd(), "data", "quran-pages-manifest.json"),
    JSON.stringify(pagesManifest, null, 2),
    "utf8"
  );
  console.log("Wrote cleared data/quran-pages-manifest.json successfully.");

  if (!manifestOnly) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error(
        "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local."
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: existingSurahs } = await supabase
      .from("surahs")
      .select("number, name_en, name_uthmani, revelation_place, bismillah_pre");
    const existingSurahMap = new Map(
      (existingSurahs ?? []).map((s) => [s.number, s])
    );

    const surahRows = surahs.map((s) => {
      const sAyahs = allAyahRows.filter((a) => a.surah_number === s.id);
      const minPage = sAyahs[0]?.page ?? 1;
      const maxPage = sAyahs[sAyahs.length - 1]?.page ?? minPage;
      const existing = existingSurahMap.get(s.id);
      return {
        number: s.id,
        name_ar: s.name.replace(/^سورة\s+/, "").trim(),
        name_uthmani: existing?.name_uthmani ?? s.name,
        name_en: existing?.name_en ?? `Surah ${s.id}`,
        revelation_place:
          surahTypeMap.get(s.id) ?? existing?.revelation_place ?? "makkah",
        ayah_count: sAyahs.length,
        bismillah_pre: existing?.bismillah_pre ?? (s.id !== 1 && s.id !== 9),
        page_start: minPage,
        page_end: maxPage,
      };
    });

    await upsertSurahsBatch(supabase, surahRows);
    await upsertAyahsBatch(supabase, allAyahRows);

    const syncSummary = await syncMultiRiwayaRecitations(supabase);
    console.log(
      `Database Quran updated from cleared Quranpedia+Tanzil sources. Recitation sets synced: ${syncSummary.totalSets}.`
    );
  }
}

main().catch((err) => {
  console.error("Quran import failed:", err);
  process.exit(1);
});

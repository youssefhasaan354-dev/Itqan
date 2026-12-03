/**
 * Quran Integrity Verification Gate (`scripts/verify-quran.ts`)
 *
 * Fails loudly unless:
 * 1. `data/quran-manifest.json` exists and satisfies canonical counts:
 *    114 surahs, 6,236 ayahs, 604 pages, 30 juz, exact per-surah counts.
 * 2. Live Supabase DB (unless `--offline` is explicitly passed in CI without DB secrets)
 *    contains 114 surahs, 6,236 ayahs, 604 Madani pages, 30 juz, zero empty text,
 *    exact canonical per-surah counts, and SHA-256 normalized match with the manifest.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
  CANONICAL_AYAH_COUNT,
  CANONICAL_JUZ_COUNT,
  CANONICAL_PAGE_COUNT,
  CANONICAL_SURAH_AYAH_COUNTS,
  CANONICAL_SURAH_COUNT,
} from "../src/lib/quran/canonical";
import {
  normalizeUthmaniForChecksum,
  sha256Hex,
} from "../src/lib/quran/normalization";
import { loadLocalEnv } from "./env-loader";
import type { QuranManifest } from "./import-quran";

function assertCondition(condition: boolean, message: string): void {
  if (!condition) {
    throw new Error(`VERIFY-QURAN FAILURE: ${message}`);
  }
}

async function main() {
  loadLocalEnv();
  const offlineMode = process.argv.includes("--offline");

  const manifestPath = path.join(process.cwd(), "data", "quran-manifest.json");
  assertCondition(
    existsSync(manifestPath),
    "data/quran-manifest.json is missing. Run `pnpm import-quran` first."
  );

  const manifest = JSON.parse(
    readFileSync(manifestPath, "utf8")
  ) as QuranManifest;

  assertCondition(
    manifest.totals.surahs === CANONICAL_SURAH_COUNT,
    `Manifest surahs count expected ${CANONICAL_SURAH_COUNT}, got ${manifest.totals.surahs}`
  );
  assertCondition(
    manifest.totals.ayahs === CANONICAL_AYAH_COUNT,
    `Manifest ayahs count expected ${CANONICAL_AYAH_COUNT}, got ${manifest.totals.ayahs}`
  );
  assertCondition(
    manifest.totals.pages === CANONICAL_PAGE_COUNT,
    `Manifest pages count expected ${CANONICAL_PAGE_COUNT}, got ${manifest.totals.pages}`
  );
  assertCondition(
    manifest.totals.juz === CANONICAL_JUZ_COUNT,
    `Manifest juz count expected ${CANONICAL_JUZ_COUNT}, got ${manifest.totals.juz}`
  );
  assertCondition(
    manifest.surahs.length === CANONICAL_SURAH_COUNT,
    `Manifest surahs array length expected ${CANONICAL_SURAH_COUNT}, got ${manifest.surahs.length}`
  );

  const manifestAyahKeys = Object.keys(manifest.ayah_checksums);
  assertCondition(
    manifestAyahKeys.length === CANONICAL_AYAH_COUNT,
    `Manifest checksum entries expected ${CANONICAL_AYAH_COUNT}, got ${manifestAyahKeys.length}`
  );

  for (let i = 0; i < CANONICAL_SURAH_COUNT; i++) {
    const surahMeta = manifest.surahs[i];
    const expectedCount = CANONICAL_SURAH_AYAH_COUNTS[i];
    assertCondition(
      Boolean(surahMeta && surahMeta.number === i + 1),
      `Manifest missing surah ${i + 1}`
    );
    assertCondition(
      surahMeta?.ayah_count === expectedCount,
      `Manifest surah ${i + 1} ayah count expected ${expectedCount}, got ${surahMeta?.ayah_count}`
    );
  }

  console.log("Offline manifest integrity passed (114 / 6,236 / 604 / 30).");

  if (offlineMode) {
    console.log("Offline verification completed (--offline).");
    return;
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  assertCondition(
    Boolean(supabaseUrl && supabaseKey),
    "Supabase credentials missing in .env.local (NEXT_PUBLIC_SUPABASE_URL + key). Cannot verify live Quran database."
  );

  const supabase = createClient(supabaseUrl!, supabaseKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: dbSurahs, error: surahErr } = await supabase
    .from("surahs")
    .select("number, ayah_count")
    .order("number", { ascending: true });

  if (surahErr) throw surahErr;
  assertCondition(
    Boolean(dbSurahs && dbSurahs.length === CANONICAL_SURAH_COUNT),
    `DB surahs count expected ${CANONICAL_SURAH_COUNT}, got ${dbSurahs?.length ?? 0}`
  );

  for (let i = 0; i < CANONICAL_SURAH_COUNT; i++) {
    const row = dbSurahs![i];
    const expected = CANONICAL_SURAH_AYAH_COUNTS[i];
    assertCondition(
      row?.number === i + 1 && row?.ayah_count === expected,
      `DB surah ${i + 1} expected ${expected} ayahs, got ${row?.ayah_count}`
    );
  }

  // Paginate through all 6,236 ayahs in chunks of 1000
  const allDbAyahs: Array<{
    surah_number: number;
    ayah_number: number;
    verse_key: string;
    text_uthmani: string;
    text_uthmani_tajweed: string;
    page: number;
    juz: number;
  }> = [];

  for (let offset = 0; offset < CANONICAL_AYAH_COUNT + 1000; offset += 1000) {
    const { data, error } = await supabase
      .from("ayahs")
      .select(
        "surah_number, ayah_number, verse_key, text_uthmani, text_uthmani_tajweed, page, juz"
      )
      .order("id", { ascending: true })
      .range(offset, offset + 999);

    if (error) throw error;
    if (!data || data.length === 0) break;
    allDbAyahs.push(...data);
  }

  assertCondition(
    allDbAyahs.length === CANONICAL_AYAH_COUNT,
    `DB ayahs count expected ${CANONICAL_AYAH_COUNT}, got ${allDbAyahs.length}`
  );

  const pagesSet = new Set<number>();
  const juzSet = new Set<number>();
  const dbCountsBySurah = new Map<number, number>();
  const corpusParts: string[] = [];

  for (const ayah of allDbAyahs) {
    assertCondition(
      ayah.text_uthmani.trim().length > 0 &&
        ayah.text_uthmani_tajweed.trim().length > 0,
      `Empty Quranic text at ${ayah.verse_key}`
    );

    const hash = sha256Hex(normalizeUthmaniForChecksum(ayah.text_uthmani));
    const expectedHash = manifest.ayah_checksums[ayah.verse_key];
    assertCondition(
      hash === expectedHash,
      `Checksum drift at ${ayah.verse_key}: DB=${hash} vs manifest=${expectedHash}`
    );

    pagesSet.add(ayah.page);
    juzSet.add(ayah.juz);
    dbCountsBySurah.set(
      ayah.surah_number,
      (dbCountsBySurah.get(ayah.surah_number) ?? 0) + 1
    );
    corpusParts.push(`${ayah.verse_key}:${hash}`);
  }

  assertCondition(
    pagesSet.size === CANONICAL_PAGE_COUNT,
    `DB distinct pages expected ${CANONICAL_PAGE_COUNT}, got ${pagesSet.size}`
  );
  assertCondition(
    juzSet.size === CANONICAL_JUZ_COUNT,
    `DB distinct juz expected ${CANONICAL_JUZ_COUNT}, got ${juzSet.size}`
  );

  for (let i = 0; i < CANONICAL_SURAH_COUNT; i++) {
    const count = dbCountsBySurah.get(i + 1) ?? 0;
    const expected = CANONICAL_SURAH_AYAH_COUNTS[i];
    assertCondition(
      count === expected,
      `DB ayahs count for surah ${i + 1} expected ${expected}, got ${count}`
    );
  }

  const dbCorpusSha = sha256Hex(corpusParts.join("\n"));
  assertCondition(
    dbCorpusSha === manifest.corpus_sha256,
    `Corpus SHA-256 mismatch: DB=${dbCorpusSha} vs manifest=${manifest.corpus_sha256}`
  );

  console.log(
    "LIVE DB VERIFY-QURAN PASSED: 114 surahs, 6,236 ayahs, 604 pages, 30 juz, checksums verified."
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

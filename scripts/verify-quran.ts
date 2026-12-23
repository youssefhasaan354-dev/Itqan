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
import { verifyMultiRiwayaSyncCoverage } from "../src/lib/quran/sync-recitations";
import { loadLocalEnv } from "./env-loader";
import type { QuranManifest, QuranPagesManifest } from "./import-quran";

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

  const pagesManifestPath = path.join(
    process.cwd(),
    "data",
    "quran-pages-manifest.json"
  );
  assertCondition(
    existsSync(pagesManifestPath),
    "data/quran-pages-manifest.json is missing. Run `pnpm import-quran -- --pages-only` first."
  );

  const pagesManifest = JSON.parse(
    readFileSync(pagesManifestPath, "utf8")
  ) as QuranPagesManifest;

  assertCondition(
    pagesManifest.pages.length === CANONICAL_PAGE_COUNT,
    `Pages manifest expected ${CANONICAL_PAGE_COUNT} entries, got ${pagesManifest.pages.length}`
  );
  assertCondition(
    Object.keys(pagesManifest.ayah_pages).length === CANONICAL_AYAH_COUNT,
    `Pages manifest ayah_pages expected ${CANONICAL_AYAH_COUNT} entries, got ${Object.keys(pagesManifest.ayah_pages).length}`
  );

  for (let p = 1; p <= CANONICAL_PAGE_COUNT; p++) {
    const pb = pagesManifest.pages[p - 1];
    assertCondition(
      Boolean(pb && pb.page === p),
      `Pages manifest out of sequence at page ${p}`
    );
    assertCondition(
      pagesManifest.ayah_pages[pb!.first_ayah] === p &&
        pagesManifest.ayah_pages[pb!.last_ayah] === p,
      `Independent page boundary mismatch in manifest at page ${p}: ${pb!.first_ayah}..${pb!.last_ayah}`
    );
    assertCondition(
      pb!.min_line >= 1 && pb!.max_line <= 15 && pb!.distinct_lines >= 1,
      `Invalid line bounds in manifest at page ${p}: ${pb!.min_line}..${pb!.max_line}`
    );
  }

  const offlineSparse = pagesManifest.pages.filter(
    (p) => p.distinct_lines < 15
  );
  console.log(
    `Offline 604-page independent boundary & line-bounds manifest passed (0 mismatches, ${offlineSparse.length} pages < 15 lines).`
  );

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
    words_meta: Array<{
      line_number?: number;
      page_number?: number;
    }> | null;
  }> = [];

  for (let offset = 0; offset < CANONICAL_AYAH_COUNT + 1000; offset += 1000) {
    const { data, error } = await supabase
      .from("ayahs")
      .select(
        "surah_number, ayah_number, verse_key, text_uthmani, text_uthmani_tajweed, page, juz, words_meta"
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

  // Check optional live AlQuran Cloud endpoint if --check-external is passed, AND always check committed independent AlQuran Cloud map
  let externalPageMap: Map<string, number> | null = null;
  if (process.argv.includes("--check-external")) {
    const aqRes = await fetch(
      "https://api.alquran.cloud/v1/quran/quran-uthmani",
      { headers: { Accept: "application/json" } }
    );
    assertCondition(
      aqRes.ok,
      `Failed fetching live AlQuran Cloud API: HTTP ${aqRes.status}`
    );
    const aqJson = (await aqRes.json()) as {
      data: {
        surahs: Array<{
          number: number;
          ayahs: Array<{ numberInSurah: number; page: number }>;
        }>;
      };
    };
    externalPageMap = new Map<string, number>();
    for (const s of aqJson.data.surahs) {
      for (const a of s.ayahs) {
        externalPageMap.set(`${s.number}:${a.numberInSurah}`, a.page);
      }
    }
  }

  // Group DB ayahs by page & verify page boundaries + word line monotonicity
  const dbPageBuckets = new Map<number, typeof allDbAyahs>();
  for (const ayah of allDbAyahs) {
    const expectedIndepPage = pagesManifest.ayah_pages[ayah.verse_key];
    assertCondition(
      expectedIndepPage === ayah.page,
      `Page mismatch vs AlQuran Cloud manifest at ${ayah.verse_key}: DB=${ayah.page} vs AlQuranCloud=${expectedIndepPage}`
    );
    if (externalPageMap) {
      assertCondition(
        externalPageMap.get(ayah.verse_key) === ayah.page,
        `Page mismatch vs live AlQuran Cloud API at ${ayah.verse_key}: DB=${ayah.page} vs live=${externalPageMap.get(ayah.verse_key)}`
      );
    }
    const list = dbPageBuckets.get(ayah.page) ?? [];
    list.push(ayah);
    dbPageBuckets.set(ayah.page, list);
  }

  const sparsePagesReport: Array<{
    page: number;
    distinctLines: number;
    firstAyah: string;
    lastAyah: string;
    hasSurahStart: boolean;
  }> = [];

  for (let p = 1; p <= CANONICAL_PAGE_COUNT; p++) {
    const list = dbPageBuckets.get(p) ?? [];
    assertCondition(list.length > 0, `DB missing ayahs for page ${p}`);

    const pb = pagesManifest.pages[p - 1]!;
    const dbFirst = list[0]!.verse_key;
    const dbLast = list[list.length - 1]!.verse_key;

    assertCondition(
      dbFirst === pb.first_ayah && dbLast === pb.last_ayah,
      `Page ${p} first/last ayah mismatch: DB=(${dbFirst}..${dbLast}) vs independent manifest=(${pb.first_ayah}..${pb.last_ayah})`
    );

    let prevLine = 0;
    const distinctLines = new Set<number>();
    for (const ayah of list) {
      assertCondition(
        Array.isArray(ayah.words_meta) && ayah.words_meta.length > 0,
        `Missing words_meta at ${ayah.verse_key}`
      );
      for (const w of ayah.words_meta!) {
        const ln = Number(w.line_number);
        const wp = Number(w.page_number);
        assertCondition(
          Number.isInteger(ln) && ln >= 1 && ln <= 15,
          `Invalid line_number ${ln} on page ${p} at ${ayah.verse_key}`
        );
        assertCondition(
          ln >= prevLine,
          `Non-monotonic line_number on page ${p} at ${ayah.verse_key}: ${ln} < ${prevLine}`
        );
        assertCondition(
          wp === p,
          `Word page_number (${wp}) != ayah.page (${p}) at ${ayah.verse_key}`
        );
        prevLine = ln;
        distinctLines.add(ln);
      }
    }

    if (distinctLines.size < 15) {
      sparsePagesReport.push({
        page: p,
        distinctLines: distinctLines.size,
        firstAyah: dbFirst,
        lastAyah: dbLast,
        hasSurahStart: list.some((a) => a.ayah_number === 1),
      });
    }
  }

  console.log(
    `\n=== MUSHAF PAGES WITH < 15 DISTINCT WORD LINES (${sparsePagesReport.length} pages) ===`
  );
  for (const row of sparsePagesReport) {
    console.log(
      `p.${row.page} | lines=${row.distinctLines} | ${row.firstAyah}..${row.lastAyah} | surahStart=${row.hasSurahStart}`
    );
  }

  const syncReport = await verifyMultiRiwayaSyncCoverage(supabase);
  console.log(
    `\n=== MULTI-RIWAYA RECITATION COVERAGE (${syncReport.length} sets) ===`
  );
  for (const row of syncReport) {
    console.log(
      `set=${row.setId} | ${row.reciterNameAr} (${row.style}) | files=${row.filesCount} | complete_surahs=${row.completeSurahsCount}/114 | timings=${row.timingsCount}`
    );
  }

  console.log(
    "LIVE DB VERIFY-QURAN PASSED: 114 surahs, 6,236 ayahs, 604 pages, 30 juz, checksums, independent page boundaries, monotonic lines & recitation sync coverage verified."
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

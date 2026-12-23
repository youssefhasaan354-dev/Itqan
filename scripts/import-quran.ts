/**
 * One-time Quran Import & Cross-Check Script
 *
 * Sources:
 * - Primary: Quran.com API v4 (Uthmani, Tajweed, Imlaei, word line/page layout, audio segments)
 * - Cross-check: AlQuran Cloud (quran-uthmani)
 * - Fallback audio: EveryAyah (ayah-level reciters without word timing segments)
 *
 * Usage:
 *   pnpm import-quran                  # Cross-check, write data/quran-manifest.json, upsert to Supabase
 *   pnpm import-quran -- --manifest-only  # Cross-check and generate manifest without DB writes
 */
import dns from "node:dns";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

dns.setDefaultResultOrder("ipv4first");
import { createClient } from "@supabase/supabase-js";
import {
  CANONICAL_AYAH_COUNT,
  CANONICAL_JUZ_COUNT,
  CANONICAL_PAGE_COUNT,
  CANONICAL_SAJDAH_VERSE_KEYS,
  CANONICAL_SURAH_AYAH_COUNTS,
  CANONICAL_SURAH_COUNT,
} from "../src/lib/quran/canonical";
import {
  normalizeForCrossSourceComparison,
  normalizeUthmaniForChecksum,
  sha256Hex,
  stripPrependedBasmalah,
} from "../src/lib/quran/normalization";
import { syncMultiRiwayaRecitations } from "../src/lib/quran/sync-recitations";
import { loadLocalEnv } from "./env-loader";

interface QuranComChapter {
  id: number;
  name_simple: string;
  name_arabic: string;
  revelation_place: "makkah" | "madinah";
  verses_count: number;
  bismillah_pre: boolean;
  pages: [number, number];
}

interface QuranComVerse {
  id: number;
  verse_key: string;
  verse_number: number;
  juz_number: number;
  hizb_number: number;
  rub_el_hizb_number: number;
  page_number: number;
  sajdah_type: string | null;
  text_uthmani: string;
  text_uthmani_tajweed: string;
  text_imlaei_simple: string;
  words?: Array<{
    position: number;
    text_uthmani?: string;
    line_number?: number;
    page_number?: number;
    char_type_name?: string;
  }>;
}

interface AlQuranCloudResponse {
  data: {
    surahs: Array<{
      number: number;
      ayahs: Array<{
        numberInSurah: number;
        text: string;
        page: number;
      }>;
    }>;
  };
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

export const MADANI_PRINTED_LAYOUT_PROVENANCE =
  "مصحف المدينة النبوية (طبعة مجمع الملك فهد لطباعة المصحف الشريف، ١٤٢١هـ / ٢٠٠٠م — ١٥ سطراً، برواية حفص عن عاصم)، مُصدَّر عبر Quran.com API v4 (mushaf=2) ومُتحقَّق منه عبر AlQuran Cloud (quran-uthmani).";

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

interface QuranComRecitation {
  id: number;
  reciter_name: string;
  style: string | null;
  translated_name?: {
    name: string;
    language_name: string;
  };
}

interface QuranComAudioFile {
  verse_key: string;
  url: string;
  segments?: number[][];
}

function normalizeAudioUrl(rawUrl: string): string {
  if (rawUrl.startsWith("//")) return `https:${rawUrl}`;
  if (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")) {
    return rawUrl;
  }
  return `https://verses.quran.com/${rawUrl.replace(/^\/+/, "")}`;
}

function styleToArabic(style: string | null): string {
  if (!style) return "مرتل";
  const lower = style.toLowerCase();
  if (lower === "mujawwad") return "مجود";
  if (lower === "muallim") return "معلم";
  return "مرتل";
}

async function fetchWithRetry<T>(url: string, retries = 3): Promise<T> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fetchJson<T>(url);
    } catch (err) {
      if (attempt === retries) throw err;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  throw new Error(`Unreachable retry error for ${url}`);
}

async function runPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;

  async function next() {
    while (cursor < items.length) {
      const idx = cursor++;
      const item = items[idx];
      if (item !== undefined) {
        results[idx] = await worker(item);
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => next())
  );
  return results;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return (await res.json()) as T;
}

async function main() {
  loadLocalEnv();
  const manifestOnly = process.argv.includes("--manifest-only");
  const pagesOnly = process.argv.includes("--pages-only");

  console.log("Fetching Surah chapters from Quran.com API v4...");
  const chaptersRes = await fetchJson<{ chapters: QuranComChapter[] }>(
    "https://api.quran.com/api/v4/chapters?language=ar"
  );
  const chapters = chaptersRes.chapters;

  if (chapters.length !== CANONICAL_SURAH_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_SURAH_COUNT} chapters, got ${chapters.length}`
    );
  }

  console.log(
    "Fetching Uthmani, Tajweed, and Imlaei editions from Quran.com API v4..."
  );
  const [uthmaniBulk, tajweedBulk, imlaeiBulk] = await Promise.all([
    fetchJson<{ verses: Array<{ verse_key: string; text_uthmani: string }> }>(
      "https://api.quran.com/api/v4/quran/verses/uthmani"
    ),
    fetchJson<{
      verses: Array<{ verse_key: string; text_uthmani_tajweed: string }>;
    }>("https://api.quran.com/api/v4/quran/verses/uthmani_tajweed"),
    fetchJson<{ verses: Array<{ verse_key: string; text_imlaei: string }> }>(
      "https://api.quran.com/api/v4/quran/verses/imlaei"
    ),
  ]);

  const uthmaniMap = new Map(
    uthmaniBulk.verses.map((v) => [v.verse_key, v.text_uthmani])
  );
  const tajweedMap = new Map(
    tajweedBulk.verses.map((v) => [v.verse_key, v.text_uthmani_tajweed])
  );
  const imlaeiMap = new Map(
    imlaeiBulk.verses.map((v) => [v.verse_key, v.text_imlaei])
  );

  console.log(
    "Fetching AlQuran Cloud (quran-uthmani) for cross-source verification..."
  );
  const alquranRes = await fetchJson<AlQuranCloudResponse>(
    "https://api.alquran.cloud/v1/quran/quran-uthmani"
  );

  const crossCheckMap = new Map<string, string>();
  const crossPageMap = new Map<string, number>();
  for (const surah of alquranRes.data.surahs) {
    for (const ayah of surah.ayahs) {
      const key = `${surah.number}:${ayah.numberInSurah}`;
      crossCheckMap.set(key, ayah.text);
      crossPageMap.set(key, ayah.page);
    }
  }

  console.log(
    "Fetching per-chapter verse metadata & word line layout from Quran.com API v4..."
  );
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
    words_meta: Array<{
      position: number;
      text_uthmani: string;
      line_number: number;
      page_number: number;
      char_type_name: string;
    }> | null;
  }> = [];

  const crossMismatches: string[] = [];

  for (const chapter of chapters) {
    const expectedCount = CANONICAL_SURAH_AYAH_COUNTS[chapter.id - 1];
    if (chapter.verses_count !== expectedCount) {
      throw new Error(
        `Surah ${chapter.id} canonical count mismatch: expected ${expectedCount}, got ${chapter.verses_count}`
      );
    }

    const [res, wordTextRes] = await Promise.all([
      fetchWithRetry<{ verses: QuranComVerse[] }>(
        `https://api.quran.com/api/v4/verses/by_chapter/${chapter.id}?mushaf=2&words=true&word_fields=line_number,page_number&per_page=300`
      ),
      fetchWithRetry<{ verses: QuranComVerse[] }>(
        `https://api.quran.com/api/v4/verses/by_chapter/${chapter.id}?words=true&word_fields=text_uthmani&per_page=300`
      ),
    ]);

    if (res.verses.length !== expectedCount) {
      throw new Error(
        `Surah ${chapter.id} verses length mismatch: expected ${expectedCount}, got ${res.verses.length}`
      );
    }

    const wordTextByVerse = new Map(
      wordTextRes.verses.map((v) => [v.verse_key, v.words ?? []])
    );

    for (const verse of res.verses) {
      const textUthmani = uthmaniMap.get(verse.verse_key);
      const textTajweed = tajweedMap.get(verse.verse_key);
      const textImlaei = imlaeiMap.get(verse.verse_key);
      const crossText = crossCheckMap.get(verse.verse_key);

      if (!textUthmani || !textTajweed || !textImlaei || !crossText) {
        throw new Error(`Missing text data for verse ${verse.verse_key}`);
      }

      const normPrimary = normalizeForCrossSourceComparison(
        textUthmani,
        verse.verse_key
      );
      const normCross = stripPrependedBasmalah(
        normalizeForCrossSourceComparison(crossText, verse.verse_key),
        chapter.id,
        verse.verse_number
      );

      const expectedAqPage = crossPageMap.get(verse.verse_key);
      if (expectedAqPage !== verse.page_number) {
        crossMismatches.push(
          `Page boundary mismatch at ${verse.verse_key}: Quran.com mushaf=2 (${verse.page_number}) vs AlQuran Cloud (${expectedAqPage})`
        );
      }

      if (normPrimary !== normCross) {
        crossMismatches.push(
          `${verse.verse_key}: primary="${normPrimary}" vs cross="${normCross}"`
        );
      }

      allAyahRows.push({
        id: verse.id,
        surah_number: chapter.id,
        ayah_number: verse.verse_number,
        verse_key: verse.verse_key,
        text_uthmani: textUthmani,
        text_uthmani_tajweed: textTajweed,
        text_imlaei_simple: textImlaei,
        juz: verse.juz_number,
        hizb: verse.hizb_number,
        rub_el_hizb: verse.rub_el_hizb_number,
        page: verse.page_number,
        sajdah:
          verse.sajdah_type ??
          (CANONICAL_SAJDAH_VERSE_KEYS.includes(verse.verse_key)
            ? "sajdah_tilawah"
            : null),
        words_meta: verse.words
          ? verse.words.map((w, wordIdx) => {
              const textWords = wordTextByVerse.get(verse.verse_key) ?? [];
              const matchingTextWord =
                textWords[wordIdx]?.position === w.position
                  ? textWords[wordIdx]
                  : textWords.find((tw) => tw.position === w.position);
              return {
                position: w.position,
                text_uthmani:
                  matchingTextWord?.text_uthmani ?? w.text_uthmani ?? "",
                line_number: w.line_number ?? 0,
                page_number: w.page_number ?? verse.page_number,
                char_type_name: w.char_type_name ?? "word",
              };
            })
          : null,
      });
    }
  }

  if (allAyahRows.length !== CANONICAL_AYAH_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_AYAH_COUNT} total ayahs, got ${allAyahRows.length}`
    );
  }

  if (crossMismatches.length > 0) {
    console.warn(
      `Cross-source differences noted (${crossMismatches.length}). Sample:`,
      crossMismatches.slice(0, 5)
    );
    throw new Error(
      `Cross-source verification failed with ${crossMismatches.length} mismatches.`
    );
  }

  // Compute deterministic SHA-256 checksum manifest
  const ayahChecksums: Record<string, string> = {};
  const manifestSurahs: QuranManifestSurah[] = [];
  const corpusConcatParts: string[] = [];

  for (const chapter of chapters) {
    const surahAyahs = allAyahRows.filter((a) => a.surah_number === chapter.id);
    const surahHashes: string[] = [];

    for (const ayah of surahAyahs) {
      const canonicalNorm = normalizeUthmaniForChecksum(ayah.text_uthmani);
      const hash = sha256Hex(canonicalNorm);
      ayahChecksums[ayah.verse_key] = hash;
      surahHashes.push(`${ayah.verse_key}:${hash}`);
      corpusConcatParts.push(`${ayah.verse_key}:${hash}`);
    }

    manifestSurahs.push({
      number: chapter.id,
      name_ar: chapter.name_arabic,
      ayah_count: surahAyahs.length,
      sha256_surah: sha256Hex(surahHashes.join("\n")),
    });
  }

  const manifest: QuranManifest = {
    version: 1,
    generated_at: new Date().toISOString(),
    normalization:
      "NFC + strip Bidi/ZeroWidth + collapse ASCII whitespace + trim (preserves Uthmani tashkeel)",
    sources: {
      primary: "https://api.quran.com/api/v4",
      cross_check: "https://api.alquran.cloud/v1/quran/quran-uthmani",
      audio: ["https://api.quran.com/api/v4", "https://everyayah.com/data"],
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
  console.log("Wrote data/quran-manifest.json successfully.");

  // Build 604-page integrity manifest + human review sheets (CSV + Markdown)
  const chapterNameMap = new Map(chapters.map((c) => [c.id, c.name_arabic]));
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
    let prevLine = 0;
    const distinctLines = new Set<number>();
    const surahNamesSet = new Set<string>();

    for (const row of list) {
      surahNamesSet.add(
        chapterNameMap.get(row.surah_number) ?? `سورة ${row.surah_number}`
      );
      for (const w of row.words_meta ?? []) {
        if (w.line_number < 1 || w.line_number > 15) {
          throw new Error(
            `Out-of-range line_number ${w.line_number} on page ${p} at ${row.verse_key}`
          );
        }
        if (w.line_number < prevLine) {
          throw new Error(
            `Non-monotonic line_number on page ${p} at ${row.verse_key}: ${w.line_number} < ${prevLine}`
          );
        }
        if (w.page_number !== p) {
          throw new Error(
            `Word page_number (${w.page_number}) != ayah.page (${p}) at ${row.verse_key}`
          );
        }
        prevLine = w.line_number;
        distinctLines.add(w.line_number);
      }
    }

    const lineNums = Array.from(distinctLines).sort((a, b) => a - b);
    pageBoundaries.push({
      page: p,
      first_ayah: list[0]!.verse_key,
      last_ayah: list[list.length - 1]!.verse_key,
      ayah_count: list.length,
      distinct_lines: lineNums.length,
      min_line: lineNums[0] ?? 0,
      max_line: lineNums[lineNums.length - 1] ?? 0,
      has_surah_start: list.some((a) => a.ayah_number === 1),
      surah_names: Array.from(surahNamesSet),
    });
  }

  const pagesManifest: QuranPagesManifest = {
    version: 1,
    generated_at: new Date().toISOString(),
    mushaf_id: 2,
    layout_source: MADANI_PRINTED_LAYOUT_PROVENANCE,
    independent_source: "https://api.alquran.cloud/v1/quran/quran-uthmani",
    pages: pageBoundaries,
    ayah_pages: ayahPagesRecord,
  };

  writeFileSync(
    path.join(process.cwd(), "data", "quran-pages-manifest.json"),
    JSON.stringify(pagesManifest, null, 2),
    "utf8"
  );

  // Printable review sheets (CSV & Markdown) with explicit printed-edition provenance header
  const csvLines = [
    `# layout_source: ${MADANI_PRINTED_LAYOUT_PROVENANCE}`,
    "page,first_ayah,last_ayah,distinct_lines,min_line,max_line,surah_names",
    ...pageBoundaries.map((pb) => {
      const surahJoined = pb.surah_names.join(" | ").replace(/"/g, '""');
      return `${pb.page},${pb.first_ayah},${pb.last_ayah},${pb.distinct_lines},${pb.min_line},${pb.max_line},"${surahJoined}"`;
    }),
  ];
  writeFileSync(
    path.join(process.cwd(), "data", "mushaf-pages-review.csv"),
    `\uFEFF${csvLines.join("\n")}\n`,
    "utf8"
  );

  const mdLines = [
    "# جدول المراجعة البصرية لصفحات المصحف الشريف (٦٠٤ صفحات)",
    "",
    `- **الطبعة المرجعية (\`layout_source\`):** ${MADANI_PRINTED_LAYOUT_PROVENANCE}`,
    "- **المصدر المستقل لمطابقة الفواصل:** `https://api.alquran.cloud/v1/quran/quran-uthmani`",
    "- **ملاحظة:** تختلف مواضع نهايات الصفحات وعدد الأسطر بين طبعات المصاحف المختلفة؛ يوثق هذا الجدول التخطيط المدني ذي ١٥ سطراً المذكور أعلاه.",
    "",
    "| الصفحة | أول آية | آخر آية | عدد السطور | نطاق السطور | السور |",
    "| :---: | :---: | :---: | :---: | :---: | :--- |",
    ...pageBoundaries.map(
      (pb) =>
        `| ${pb.page} | ${pb.first_ayah} | ${pb.last_ayah} | ${pb.distinct_lines} | ${pb.min_line}–${pb.max_line} | ${pb.surah_names.join("، ")} |`
    ),
    "",
  ];
  writeFileSync(
    path.join(process.cwd(), "data", "mushaf-pages-review.md"),
    mdLines.join("\n"),
    "utf8"
  );
  console.log(
    "Wrote data/quran-pages-manifest.json, data/mushaf-pages-review.csv, and data/mushaf-pages-review.md."
  );

  if (!manifestOnly) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      throw new Error(
        "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local. Pass --manifest-only to generate manifest without DB writes."
      );
    }

    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    console.log("Upserting 114 surahs into Supabase...");
    const surahPayload = chapters.map((c) => {
      const sRows = allAyahRows.filter((a) => a.surah_number === c.id);
      const minPage = Math.min(...sRows.map((a) => a.page));
      const maxPage = Math.max(...sRows.map((a) => a.page));
      return {
        number: c.id,
        name_ar: c.name_arabic,
        name_uthmani: c.name_arabic,
        name_en: c.name_simple,
        revelation_place: c.revelation_place,
        ayah_count: c.verses_count,
        bismillah_pre: c.bismillah_pre,
        page_start: Number.isFinite(minPage) ? minPage : c.pages[0],
        page_end: Number.isFinite(maxPage) ? maxPage : c.pages[1],
      };
    });
    const { error: surahErr } = await supabase
      .from("surahs")
      .upsert(surahPayload, { onConflict: "number" });
    if (surahErr) throw surahErr;

    console.log("Upserting 6,236 ayahs in batches of 500...");
    for (let i = 0; i < allAyahRows.length; i += 500) {
      const batch = allAyahRows.slice(i, i + 500);
      const { error } = await supabase
        .from("ayahs")
        .upsert(batch, { onConflict: "id" });
      if (error) throw error;
    }

    if (!pagesOnly) {
      console.log(
        "Fetching reciters catalog dynamically from Quran.com API v4..."
      );
      const recCatalog = await fetchWithRetry<{
        recitations: QuranComRecitation[];
      }>("https://api.quran.com/api/v4/resources/recitations?language=ar");

      const surahNumbers = Array.from(
        { length: CANONICAL_SURAH_COUNT },
        (_, idx) => idx + 1
      );

      const reciterSummaryReport: Array<{
        id: number;
        slug: string;
        name_ar: string;
        style_ar: string;
        segment_ayahs: number;
        supports_word_sync: boolean;
      }> = [];

      for (let idx = 0; idx < recCatalog.recitations.length; idx++) {
        const rec = recCatalog.recitations[idx];
        if (!rec) continue;

        const segmentMap = new Map<
          string,
          { audioUrl: string; segments: number[][] | null }
        >();

        const chapterBatches = await runPool(
          surahNumbers,
          6,
          async (surahNum) =>
            fetchWithRetry<{ audio_files: QuranComAudioFile[] }>(
              `https://api.quran.com/api/v4/recitations/${rec.id}/by_chapter/${surahNum}?fields=segments&per_page=300`
            )
        );

        let validSegmentAyahs = 0;
        let sampleBaseUrl = "https://verses.quran.com";

        for (const res of chapterBatches) {
          for (const af of res.audio_files) {
            const fullUrl = normalizeAudioUrl(af.url);
            if (sampleBaseUrl === "https://verses.quran.com") {
              const lastSlash = fullUrl.lastIndexOf("/");
              if (lastSlash > 8) sampleBaseUrl = fullUrl.slice(0, lastSlash);
            }

            const hasValidSegments =
              Array.isArray(af.segments) &&
              af.segments.length > 0 &&
              af.segments.some((seg) => Array.isArray(seg) && seg.length >= 3);

            if (hasValidSegments) validSegmentAyahs++;

            segmentMap.set(af.verse_key, {
              audioUrl: fullUrl,
              segments: hasValidSegments ? (af.segments ?? null) : null,
            });
          }
        }

        // Derive supports_word_sync strictly from real API segment availability
        const supportsWordSync = validSegmentAyahs === CANONICAL_AYAH_COUNT;
        const slug = `qurancom-${rec.id}`;
        const nameAr = rec.translated_name?.name || rec.reciter_name;
        const styleAr = styleToArabic(rec.style);

        const { data: upsertedReciter, error: recErr } = await supabase
          .from("reciters")
          .upsert(
            {
              slug,
              name_ar: nameAr,
              style_ar: styleAr,
              source_provider: "quran_com",
              source_id: String(rec.id),
              audio_base_url: sampleBaseUrl,
              supports_word_sync: supportsWordSync,
              is_active: true,
              sort_order: idx + 1,
            },
            { onConflict: "slug" }
          )
          .select("id")
          .single();

        if (recErr || !upsertedReciter) {
          throw recErr ?? new Error(`Reciter upsert failed for ${slug}`);
        }

        const audioRows = allAyahRows
          .map((a) => {
            const qcom = segmentMap.get(a.verse_key);
            if (!qcom) return null;
            return {
              reciter_id: upsertedReciter.id,
              ayah_id: a.id,
              audio_url: qcom.audioUrl,
              duration_ms: null,
              segments: supportsWordSync ? qcom.segments : null,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);

        for (let i = 0; i < audioRows.length; i += 500) {
          const batch = audioRows.slice(i, i + 500);
          const { error } = await supabase
            .from("ayah_audio")
            .upsert(batch, { onConflict: "reciter_id,ayah_id" });
          if (error) throw error;
        }

        reciterSummaryReport.push({
          id: rec.id,
          slug,
          name_ar: nameAr,
          style_ar: styleAr,
          segment_ayahs: validSegmentAyahs,
          supports_word_sync: supportsWordSync,
        });
      }

      const activeSlugs = reciterSummaryReport.map((r) => r.slug);
      if (activeSlugs.length > 0) {
        await supabase
          .from("reciters")
          .delete()
          .not("slug", "in", `(${activeSlugs.join(",")})`);
      }

      console.log("\n=== DERIVED RECITERS WORD-SYNC REPORT ===");
      for (const r of reciterSummaryReport) {
        console.log(
          `${r.slug} | ${r.name_ar} (${r.style_ar}) | segments: ${r.segment_ayahs}/${CANONICAL_AYAH_COUNT} | supports_word_sync=${r.supports_word_sync}`
        );
      }

      const syncSummary = await syncMultiRiwayaRecitations(supabase);
      console.log("\n=== MULTI-RIWAYA RECITATION SYNC REPORT ===");
      console.log(
        `Totals: sets=${syncSummary.totalSets}, files=${syncSummary.totalFiles}, timings=${syncSummary.totalTimings}`
      );
      for (const row of syncSummary.perSetReport) {
        console.log(
          `${row.reciterNameAr} (${row.style}) | files=${row.filesCount}/${CANONICAL_AYAH_COUNT} | complete_surahs=${row.completeSurahsCount}/114 | timings=${row.timingsCount}`
        );
      }
      console.log("Database Quran import completed.");
    } else {
      console.log(
        "Database surah/ayah pages & word layout updated (--pages-only)."
      );
    }
  }

  // Print mandatory Human-Review Sample Report
  console.log("\n================ HUMAN REVIEW SAMPLE REPORT ================");
  console.log("Corpus SHA-256:", manifest.corpus_sha256);

  console.log("\n--- 1) Surah Al-Fatihah (1:1 - 1:7) ---");
  for (const a of allAyahRows.filter((x) => x.surah_number === 1)) {
    console.log(`[${a.verse_key}] (p.${a.page}) ${a.text_uthmani}`);
  }

  console.log("\n--- 2) Ayat al-Kursi (2:255) ---");
  const kursi = allAyahRows.find((x) => x.verse_key === "2:255");
  if (kursi) {
    console.log(`[${kursi.verse_key}] (p.${kursi.page}) ${kursi.text_uthmani}`);
  }

  console.log("\n--- 3) Last Madani Page (Page 604) ---");
  for (const a of allAyahRows.filter((x) => x.page === 604)) {
    console.log(`[${a.verse_key}] ${a.text_uthmani}`);
  }

  console.log("\n--- 4) Sajdah Ayahs ---");
  for (const key of CANONICAL_SAJDAH_VERSE_KEYS) {
    const s = allAyahRows.find((x) => x.verse_key === key);
    console.log(
      `[${key}] sajdah=${s?.sajdah ?? "MISSING"} | ${s?.text_uthmani ?? "MISSING"}`
    );
  }
  console.log("============================================================\n");
}

main().catch((err) => {
  console.error("Quran import failed:", err);
  process.exit(1);
});

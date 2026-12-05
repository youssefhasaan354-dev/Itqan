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
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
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
      }>;
    }>;
  };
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

interface ReciterSeed {
  slug: string;
  name_ar: string;
  style_ar: string;
  source_provider: "quran_com" | "everyayah";
  source_id: string;
  audio_base_url: string;
  supports_word_sync: boolean;
  sort_order: number;
}

const RECITERS_SEED: ReciterSeed[] = [
  {
    slug: "alafasy-murattal",
    name_ar: "مشاري بن راشد العفاسي",
    style_ar: "مرتل",
    source_provider: "quran_com",
    source_id: "7",
    audio_base_url: "https://verses.quran.com/Alafasy/mp3",
    supports_word_sync: true,
    sort_order: 1,
  },
  {
    slug: "husary-murattal",
    name_ar: "محمود خليل الحصري",
    style_ar: "مرتل",
    source_provider: "quran_com",
    source_id: "6",
    audio_base_url: "https://verses.quran.com/Husary/mp3",
    supports_word_sync: true,
    sort_order: 2,
  },
  {
    slug: "abdulbasit-murattal",
    name_ar: "عبد الباسط عبد الصمد",
    style_ar: "مرتل",
    source_provider: "quran_com",
    source_id: "2",
    audio_base_url: "https://verses.quran.com/AbdulBaset/Murattal/mp3",
    supports_word_sync: true,
    sort_order: 3,
  },
  {
    slug: "minshawi-mujawwad",
    name_ar: "محمد صديق المنشاوي",
    style_ar: "مجود",
    source_provider: "everyayah",
    source_id: "Minshawy_Mujawwad_192kbps",
    audio_base_url: "https://everyayah.com/data/Minshawy_Mujawwad_192kbps",
    supports_word_sync: false,
    sort_order: 4,
  },
  {
    slug: "ghamdi-murattal",
    name_ar: "سعد الغامدي",
    style_ar: "مرتل",
    source_provider: "everyayah",
    source_id: "Ghamadi_40kbps",
    audio_base_url: "https://everyayah.com/data/Ghamadi_40kbps",
    supports_word_sync: false,
    sort_order: 5,
  },
];

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return (await res.json()) as T;
}

function pad3(n: number): string {
  return String(n).padStart(3, "0");
}

async function main() {
  loadLocalEnv();
  const manifestOnly = process.argv.includes("--manifest-only");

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
  for (const surah of alquranRes.data.surahs) {
    for (const ayah of surah.ayahs) {
      crossCheckMap.set(`${surah.number}:${ayah.numberInSurah}`, ayah.text);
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

    const res = await fetchJson<{ verses: QuranComVerse[] }>(
      `https://api.quran.com/api/v4/verses/by_chapter/${chapter.id}?words=true&word_fields=line_number,page_number,text_uthmani&per_page=300`
    );

    if (res.verses.length !== expectedCount) {
      throw new Error(
        `Surah ${chapter.id} verses length mismatch: expected ${expectedCount}, got ${res.verses.length}`
      );
    }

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
          ? verse.words.map((w) => ({
              position: w.position,
              text_uthmani: w.text_uthmani ?? "",
              line_number: w.line_number ?? 0,
              page_number: w.page_number ?? verse.page_number,
              char_type_name: w.char_type_name ?? "word",
            }))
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
    const surahPayload = chapters.map((c) => ({
      number: c.id,
      name_ar: c.name_arabic,
      name_uthmani: c.name_arabic,
      name_en: c.name_simple,
      revelation_place: c.revelation_place,
      ayah_count: c.verses_count,
      bismillah_pre: c.bismillah_pre,
      page_start: c.pages[0],
      page_end: c.pages[1],
    }));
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

    console.log("Upserting reciters & ayah audio references...");
    const { data: reciterRows, error: recErr } = await supabase
      .from("reciters")
      .upsert(RECITERS_SEED, { onConflict: "slug" })
      .select(
        "id, slug, source_provider, source_id, audio_base_url, supports_word_sync"
      );
    if (recErr || !reciterRows)
      throw recErr ?? new Error("Reciter upsert failed");

    for (const reciter of reciterRows) {
      const segmentMap = new Map<
        string,
        { audioUrl: string; segments: number[][] | null }
      >();

      if (reciter.source_provider === "quran_com") {
        for (let surahNum = 1; surahNum <= CANONICAL_SURAH_COUNT; surahNum++) {
          const recRes = await fetchJson<{
            audio_files: Array<{
              verse_key: string;
              url: string;
              segments?: number[][];
            }>;
          }>(
            `https://api.quran.com/api/v4/recitations/${reciter.source_id}/by_chapter/${surahNum}?per_page=300`
          );

          for (const af of recRes.audio_files) {
            const fullUrl = af.url.startsWith("http")
              ? af.url
              : `https://verses.quran.com/${af.url}`;
            segmentMap.set(af.verse_key, {
              audioUrl: fullUrl,
              segments: af.segments ?? null,
            });
          }
        }
      }

      const audioRows = allAyahRows.map((a) => {
        const qcom = segmentMap.get(a.verse_key);
        const fallbackUrl = `${reciter.audio_base_url}/${pad3(a.surah_number)}${pad3(a.ayah_number)}.mp3`;
        return {
          reciter_id: reciter.id,
          ayah_id: a.id,
          audio_url: qcom?.audioUrl ?? fallbackUrl,
          duration_ms: null,
          segments: reciter.supports_word_sync
            ? (qcom?.segments ?? null)
            : null,
        };
      });

      for (let i = 0; i < audioRows.length; i += 500) {
        const batch = audioRows.slice(i, i + 500);
        const { error } = await supabase
          .from("ayah_audio")
          .upsert(batch, { onConflict: "reciter_id,ayah_id" });
        if (error) throw error;
      }
    }
    console.log("Database Quran import completed.");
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

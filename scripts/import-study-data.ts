/**
 * Stage 3 Cleared Study Data Importer (`pnpm study:import`)
 *
 * Imports ONLY licence-cleared classical/open datasets verified in `docs/DATA-SOURCES.md`:
 * - Classical Tafsir (Quranpedia dumps): Al-Jalalayn (272), Ibn Kathir (136), Al-Baghawi (2)
 * - Classical I'rab (Quranpedia dump): Al-Tibyān by Al-Ukbari d. 616H (309)
 * - Classical Gharib (Quranpedia dump): Nuzhat al-Qulub by Al-Sijistani d. 330H (27760)
 * - Classical Asbab al-Nuzul (Quranpedia dump): Al-Wahidi d. 468H (2919)
 * - Morphology & Roots: Quranic Arabic Corpus v0.4 (GNU GPL — unaltered segments + attribution)
 * - Ten Qira'at Differences: Quranpedia `qiraat.json.gz`
 * - Surah Info: Quranpedia `surahs.json.gz`
 *
 * STRICTLY EXCLUDES contemporary unconfirmed books (السراج، الميسر، المختصر، المحرر، إلخ).
 */
import dns from "node:dns";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";
import {
  alignMorphologyWordsToDbIndices,
  extractDbDisplayWords,
  htmlToCleanStudyText,
  normalizeStudySearchText,
} from "../src/lib/quran/study-normalize";
import { normalizeArabicQuranForSearch } from "../src/lib/quran/search-normalize";

dns.setDefaultResultOrder("ipv4first");

interface ClearedBookSpec {
  id: string;
  bookId: number;
  file: string;
  kind: "tafsir" | "irab" | "asbab" | "gharib";
  titleAr: string;
  authorAr: string;
  eraAr: string;
  licenseText: string;
  attributionAr: string;
  sourceUrl: string;
  sortOrder: number;
}

const CLEARED_CLASSICAL_BOOKS: ClearedBookSpec[] = [
  {
    id: "jalalayn",
    bookId: 272,
    file: "tafsir-book-272.json.gz",
    kind: "tafsir",
    titleAr: "تفسير الجلالين",
    authorAr: "جلال الدين المحلي وجلال الدين السيوطي",
    eraAr: "ت ٨٦٤هـ / ٩١١هـ",
    licenseText:
      "نص تراثي عام عبر الموسوعة القرآنية (quranpedia.net/dumps/LICENSE.md)",
    attributionAr: "تفسير الجلالين — الموسوعة القرآنية (quranpedia.net)",
    sourceUrl: "https://quranpedia.net/dumps/tafsir-book-272.json.gz",
    sortOrder: 10,
  },
  {
    id: "ibn-kathir",
    bookId: 136,
    file: "tafsir-book-136.json.gz",
    kind: "tafsir",
    titleAr: "تفسير القرآن العظيم (ابن كثير)",
    authorAr: "الحافظ عماد الدين إسماعيل بن كثير",
    eraAr: "ت ٧٧٤هـ",
    licenseText:
      "نص تراثي عام عبر الموسوعة القرآنية (quranpedia.net/dumps/LICENSE.md)",
    attributionAr: "تفسير ابن كثير — الموسوعة القرآنية (quranpedia.net)",
    sourceUrl: "https://quranpedia.net/dumps/tafsir-book-136.json.gz",
    sortOrder: 20,
  },
  {
    id: "baghawi",
    bookId: 2,
    file: "tafsir-book-2.json.gz",
    kind: "tafsir",
    titleAr: "معالم التنزيل (البغوي)",
    authorAr: "الإمام الحسين بن مسعود البغوي",
    eraAr: "ت ٥١٦هـ",
    licenseText:
      "نص تراثي عام عبر الموسوعة القرآنية (quranpedia.net/dumps/LICENSE.md)",
    attributionAr: "تفسير البغوي — الموسوعة القرآنية (quranpedia.net)",
    sourceUrl: "https://quranpedia.net/dumps/tafsir-book-2.json.gz",
    sortOrder: 30,
  },
  {
    id: "ukbari-irab",
    bookId: 309,
    file: "e3rab-book-309.json.gz",
    kind: "irab",
    titleAr: "التبيان في إعراب القرآن",
    authorAr: "أبو البقاء عبد الله بن الحسين العكبري",
    eraAr: "ت ٦١٦هـ",
    licenseText:
      "نص تراثي عام عبر الموسوعة القرآنية (quranpedia.net/dumps/LICENSE.md)",
    attributionAr:
      "التبيان في إعراب القرآن (العكبري) — الموسوعة القرآنية (quranpedia.net)",
    sourceUrl: "https://quranpedia.net/dumps/e3rab-book-309.json.gz",
    sortOrder: 40,
  },
  {
    id: "sijistani-gharib",
    bookId: 27760,
    file: "tafsir-book-27760.json.gz",
    kind: "gharib",
    titleAr: "نزهة القلوب في غريب القرآن",
    authorAr: "أبو بكر محمد بن عزيز السجستاني",
    eraAr: "ت ٣٣٠هـ",
    licenseText:
      "نص تراثي عام دون تحقيق معاصر عبر الموسوعة القرآنية (quranpedia.net/dumps/LICENSE.md)",
    attributionAr:
      "نزهة القلوب في غريب القرآن (السجستاني) — الموسوعة القرآنية (quranpedia.net)",
    sourceUrl: "https://quranpedia.net/dumps/tafsir-book-27760.json.gz",
    sortOrder: 50,
  },
  {
    id: "wahidi-asbab",
    bookId: 2919,
    file: "asbab-book-2919.json.gz",
    kind: "asbab",
    titleAr: "أسباب نزول القرآن (الواحدي)",
    authorAr: "أبو الحسن علي بن أحمد الواحدي النيسابوري",
    eraAr: "ت ٤٦٨هـ",
    licenseText:
      "نص تراثي عام عبر الموسوعة القرآنية (quranpedia.net/dumps/LICENSE.md)",
    attributionAr:
      "أسباب نزول القرآن للواحدي — الموسوعة القرآنية (quranpedia.net)",
    sourceUrl: "https://quranpedia.net/dumps/asbab-book-2919.json.gz",
    sortOrder: 60,
  },
];

function readGzipJson<T>(filePath: string): T {
  if (!existsSync(filePath)) {
    throw new Error(
      `Missing dataset file: ${filePath}. Run "pnpm sources:fetch" first.`
    );
  }
  return JSON.parse(
    zlib.gunzipSync(readFileSync(filePath)).toString("utf8")
  ) as T;
}

async function runBatchUpsert<T extends Record<string, unknown>>(
  tableName: string,
  rows: T[],
  onConflict: string,
  batchSize: number,
  upsertFn: (chunk: T[]) => Promise<{ error: { message: string } | null }>
) {
  for (let i = 0; i < rows.length; i += batchSize) {
    const chunk = rows.slice(i, i + batchSize);
    const { error } = await upsertFn(chunk);
    if (error) {
      throw new Error(
        `Upsert failed on ${tableName} at offset ${i} (conflict ${onConflict}): ${error.message}`
      );
    }
    if ((i / batchSize) % 10 === 0 || i + batchSize >= rows.length) {
      console.log(
        `[${tableName}] ${Math.min(i + batchSize, rows.length)} / ${rows.length}`
      );
    }
  }
}

async function main() {
  loadLocalEnv();
  const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supaUrl || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  const supabase = createClient(supaUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const quranpediaDir = path.resolve(
    process.cwd(),
    "data/downloads/quranpedia"
  );

  // 1) Upsert cleared classical source definitions
  console.log("=== Step 1: Upserting 6 cleared classical study sources ===");
  const { error: srcErr } = await supabase.from("tafsir_sources").upsert(
    CLEARED_CLASSICAL_BOOKS.map((b) => ({
      id: b.id,
      book_id: b.bookId,
      kind: b.kind,
      title_ar: b.titleAr,
      author_ar: b.authorAr,
      era_ar: b.eraAr,
      license_text: b.licenseText,
      attribution_ar: b.attributionAr,
      source_url: b.sourceUrl,
      sort_order: b.sortOrder,
      is_published: true,
    })),
    { onConflict: "id" }
  );
  if (srcErr)
    throw new Error(`tafsir_sources upsert failed: ${srcErr.message}`);

  // 2) Upsert study entries (Tafsir, I'rab, Gharib, Asbab)
  console.log("=== Step 2: Importing ayah_study_entries ===");
  const studyCounts: Record<string, number> = {};
  for (const book of CLEARED_CLASSICAL_BOOKS) {
    const dump = readGzipJson<{
      ayahs: Array<{
        surah: number;
        ayah: number;
        content: Array<{ text?: string }>;
      }>;
    }>(path.join(quranpediaDir, book.file));

    const dedup = new Map<
      string,
      {
        source_id: string;
        surah_number: number;
        ayah_number: number;
        verse_key: string;
        body_text: string;
        search_text: string;
      }
    >();

    for (const item of dump.ayahs ?? []) {
      const joined = (item.content ?? [])
        .map((c) => htmlToCleanStudyText(c.text ?? ""))
        .filter(Boolean)
        .join("\n\n")
        .trim();
      if (!joined) continue;
      const key = `${book.id}:${item.surah}:${item.ayah}`;
      const existing = dedup.get(key);
      const mergedText = existing
        ? `${existing.body_text}\n\n${joined}`
        : joined;
      dedup.set(key, {
        source_id: book.id,
        surah_number: item.surah,
        ayah_number: item.ayah,
        verse_key: `${item.surah}:${item.ayah}`,
        body_text: mergedText,
        search_text: normalizeStudySearchText(mergedText),
      });
    }

    const rows = Array.from(dedup.values());
    await runBatchUpsert(
      `ayah_study_entries[${book.id}]`,
      rows,
      "source_id,surah_number,ayah_number",
      400,
      async (chunk) =>
        supabase.from("ayah_study_entries").upsert(chunk, {
          onConflict: "source_id,surah_number,ayah_number",
        })
    );
    studyCounts[book.id] = rows.length;
  }

  // 3) Upsert morphology + align all 6,236 ayahs to DB display words
  console.log(
    "=== Step 3: Importing Quranic Arabic Corpus morphology (v0.4 GNU GPL) ==="
  );
  const dbAyahTextMap = new Map<string, string>();
  for (let offset = 0; offset < 6236; offset += 1000) {
    const { data: ayahBatch, error: aErr } = await supabase
      .from("ayahs")
      .select("surah_number, ayah_number, text_uthmani")
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (aErr) throw new Error(`Failed reading ayahs: ${aErr.message}`);
    for (const r of ayahBatch ?? []) {
      dbAyahTextMap.set(`${r.surah_number}:${r.ayah_number}`, r.text_uthmani);
    }
  }
  if (dbAyahTextMap.size !== 6236) {
    throw new Error(`Expected 6236 DB ayahs, found ${dbAyahTextMap.size}`);
  }

  interface MorphSegment {
    form: string;
    role: string;
    pos: string | null;
    inflection: string | null;
    qualifiers: string[];
    description: string | null;
    root: string | null;
    lemma: string | null;
    pattern: string | null;
  }
  interface MorphDump {
    data: Array<{
      surah: number;
      ayah: number;
      morphology: {
        words: Array<{
          number: number;
          text: string;
          translation?: string | null;
          phonetic?: string | null;
          segments: MorphSegment[];
        }>;
      };
    }>;
  }

  const morphDump = readGzipJson<MorphDump>(
    path.join(quranpediaDir, "morphology.json.gz")
  );
  const morphRows: Array<{
    surah_number: number;
    ayah_number: number;
    verse_key: string;
    word_number: number;
    db_word_index: number;
    word_text: string;
    normalized_word: string;
    translation_en: string | null;
    phonetic: string | null;
    root_ar: string | null;
    root_normalized: string | null;
    lemma_ar: string | null;
    pos_summary_ar: string | null;
    segments_json: MorphSegment[];
  }> = [];

  for (const entry of morphDump.data) {
    const verseKey = `${entry.surah}:${entry.ayah}`;
    const dbText = dbAyahTextMap.get(verseKey);
    if (!dbText) {
      throw new Error(`Missing ayah in DB for ${verseKey}`);
    }
    const dbWords = extractDbDisplayWords(dbText);
    const words = entry.morphology.words ?? [];
    const alignedIndices = alignMorphologyWordsToDbIndices(dbWords, words);

    for (let idx = 0; idx < words.length; idx++) {
      const w = words[idx]!;
      const stemSeg =
        w.segments.find((s) => s.role === "stem" && (s.root || s.lemma)) ??
        w.segments.find((s) => Boolean(s.root || s.lemma)) ??
        w.segments[0];
      const roots = Array.from(
        new Set(w.segments.map((s) => s.root).filter(Boolean) as string[])
      );
      const primaryRoot = roots[0] ?? null;
      const posList = Array.from(
        new Set(w.segments.map((s) => s.pos).filter(Boolean) as string[])
      );

      morphRows.push({
        surah_number: entry.surah,
        ayah_number: entry.ayah,
        verse_key: verseKey,
        word_number: w.number,
        db_word_index: alignedIndices[idx] ?? idx + 1,
        word_text: w.text,
        normalized_word: normalizeArabicQuranForSearch(w.text),
        translation_en: w.translation ?? null,
        phonetic: w.phonetic ?? null,
        root_ar: primaryRoot,
        root_normalized: primaryRoot
          ? normalizeArabicQuranForSearch(primaryRoot)
          : null,
        lemma_ar: stemSeg?.lemma ?? null,
        pos_summary_ar: posList.join(" · ") || null,
        segments_json: w.segments,
      });
    }
  }

  await runBatchUpsert(
    "ayah_morphology_words",
    morphRows,
    "surah_number,ayah_number,word_number",
    800,
    async (chunk) =>
      supabase.from("ayah_morphology_words").upsert(chunk, {
        onConflict: "surah_number,ayah_number,word_number",
      })
  );

  // 4) Replace & insert ayah_qiraat_differences deterministically
  console.log("=== Step 4: Importing Ten Qira'at differences ===");
  interface QiraatDump {
    data: Array<{
      surah: number;
      ayah: number;
      qiraat: Array<{
        ayah_word: string;
        qiraat: Array<{
          qiraa_text: string;
          rewayat: Array<{
            rawi?: {
              id?: number;
              name?: string;
              full_name?: string;
              qiraa?: {
                id?: number;
                short_name?: string;
                full_name?: string;
              };
            };
          }>;
        }>;
      }>;
    }>;
  }

  const qiraatDump = readGzipJson<QiraatDump>(
    path.join(quranpediaDir, "qiraat.json.gz")
  );

  const qiraatRows: Array<{
    surah_number: number;
    ayah_number: number;
    verse_key: string;
    ayah_word: string;
    qiraa_text: string;
    readers_json: Array<{
      qiraaId: number | null;
      qiraaShortAr: string;
      qiraaFullAr: string;
      rawiId: number | null;
      rawiNameAr: string;
      rawiFullAr: string;
    }>;
    sort_order: number;
  }> = [];

  for (const entry of qiraatDump.data) {
    let sortCounter = 0;
    for (const wordBlock of entry.qiraat ?? []) {
      for (const variant of wordBlock.qiraat ?? []) {
        sortCounter++;
        qiraatRows.push({
          surah_number: entry.surah,
          ayah_number: entry.ayah,
          verse_key: `${entry.surah}:${entry.ayah}`,
          ayah_word: htmlToCleanStudyText(wordBlock.ayah_word ?? ""),
          qiraa_text: htmlToCleanStudyText(variant.qiraa_text ?? ""),
          readers_json: (variant.rewayat ?? [])
            .filter((r) => Boolean(r.rawi))
            .map((r) => ({
              qiraaId: r.rawi?.qiraa?.id ?? null,
              qiraaShortAr: r.rawi?.qiraa?.short_name ?? "",
              qiraaFullAr: r.rawi?.qiraa?.full_name ?? "",
              rawiId: r.rawi?.id ?? null,
              rawiNameAr: r.rawi?.name ?? "",
              rawiFullAr: r.rawi?.full_name ?? "",
            })),
          sort_order: sortCounter,
        });
      }
    }
  }

  const { error: delQErr } = await supabase
    .from("ayah_qiraat_differences")
    .delete()
    .gte("id", 0);
  if (delQErr) throw new Error(`Failed clearing qiraat: ${delQErr.message}`);

  for (let i = 0; i < qiraatRows.length; i += 600) {
    const chunk = qiraatRows.slice(i, i + 600);
    const { error } = await supabase
      .from("ayah_qiraat_differences")
      .insert(chunk);
    if (error) {
      throw new Error(`Qiraat insert failed at ${i}: ${error.message}`);
    }
  }
  console.log(`[ayah_qiraat_differences] inserted ${qiraatRows.length} rows`);

  // 5) Upsert surah_info (114 surahs)
  console.log("=== Step 5: Importing surah_info (114 surahs) ===");
  interface SurahsInfoDump {
    data: Array<{
      surah: number;
      information?: {
        surah_type?: { value?: string };
        words_count?: { value?: string | number };
        descent?: { value?: string | number };
        introduction?: { value?: string };
        topics?: { value?: string };
        purposes?: { value?: string };
        grace?: { value?: string };
      };
    }>;
  }

  const surahsDump = readGzipJson<SurahsInfoDump>(
    path.join(quranpediaDir, "surahs.json.gz")
  );
  const surahInfoRows = surahsDump.data.map((s) => {
    const info = s.information ?? {};
    const revOrderRaw = Number.parseInt(String(info.descent?.value ?? ""), 10);
    const wordsCountRaw = Number.parseInt(
      String(info.words_count?.value ?? ""),
      10
    );
    const topicsText = htmlToCleanStudyText(String(info.topics?.value ?? ""));
    const purposesText = htmlToCleanStudyText(
      String(info.purposes?.value ?? "")
    );
    const combinedThemes = [topicsText, purposesText]
      .filter(Boolean)
      .join("\n\n");

    return {
      surah_number: s.surah,
      revelation_order: Number.isFinite(revOrderRaw) ? revOrderRaw : null,
      revelation_place_ar:
        String(info.surah_type?.value ?? "").trim() || "مكية",
      words_count: Number.isFinite(wordsCountRaw) ? wordsCountRaw : null,
      introduction_ar: htmlToCleanStudyText(
        String(info.introduction?.value ?? "")
      ),
      themes_ar: combinedThemes,
      grace_ar: htmlToCleanStudyText(String(info.grace?.value ?? "")),
      attribution_ar: "الموسوعة القرآنية — quranpedia.net",
      updated_at: new Date().toISOString(),
    };
  });

  const { error: siErr } = await supabase
    .from("surah_info")
    .upsert(surahInfoRows, { onConflict: "surah_number" });
  if (siErr) throw new Error(`surah_info upsert failed: ${siErr.message}`);

  console.log("=== Stage 3 Study Import Summary ===");
  console.log({
    studyCounts,
    morphologyWordsCount: morphRows.length,
    qiraatRowsCount: qiraatRows.length,
    surahInfoCount: surahInfoRows.length,
  });
}

main().catch((err) => {
  console.error("[study:import] Fatal error:", err);
  process.exit(1);
});

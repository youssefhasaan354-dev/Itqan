/**
 * QUL KFGQPC V2 (1421H Print) Importer (`pnpm qul:import`)
 *
 * Joins:
 *  - `data/downloads/qul/qpc-v2-15-lines.db` (`pages` table: 9,046 rows across 604 pages)
 *  - `data/downloads/qul/qpc-v2.json` (`83,668` entries keyed strictly by `surah:ayah:word`)
 *  - `data/downloads/qul/qpc-v2-font/p1.woff2..p604.woff2` (uploaded unmodified to public
 *    Supabase Storage bucket `mushaf-fonts/qpc-v2-1421h/`)
 *
 * Rules enforced:
 *  - Preserves `ayahs.text_uthmani` and `ayahs.text_imlaei_simple` unmodified.
 *  - Stores V2 PUA glyph codes separately in `ayahs.words_meta[].code_v2`.
 *  - Stores `surah_name`, `basmallah`, and `ayah` layout slots in `public.mushaf_layout_lines`.
 *  - Fails hard on any missing word/line/page mismatch across all 6,236 ayahs.
 */
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { unzipSync } from "fflate";
import { createClient } from "@supabase/supabase-js";
import {
  CANONICAL_AYAH_COUNT,
  CANONICAL_PAGE_COUNT,
} from "../src/lib/quran/canonical";
import {
  joinQulLayoutAndWords,
  type QulLayoutPageRow,
  type QulRawWordEntry,
} from "../src/lib/quran/qul-v2-import";
import { loadLocalEnv } from "./env-loader";

const STORAGE_PREFIX = "qpc-v2-1421h";

function ensureExtracted(qulDir: string): {
  dbPath: string;
  wordsJsonPath: string;
  fontsDir: string;
} {
  const dbPath = existsSync(path.join(qulDir, "qpc-v2-15-lines.db"))
    ? path.join(qulDir, "qpc-v2-15-lines.db")
    : path.join(qulDir, "extracted-layout", "qpc-v2-15-lines.db");

  const wordsJsonPath = existsSync(path.join(qulDir, "qpc-v2.json"))
    ? path.join(qulDir, "qpc-v2.json")
    : path.join(qulDir, "extracted-words", "qpc-v2.json");

  const fontsDir = path.join(qulDir, "qpc-v2-font");

  // Auto-extract .zip archives if extracted artifacts are absent
  if (!existsSync(dbPath)) {
    const dbZip = path.join(qulDir, "qpc-v2-15-lines.db.zip");
    if (existsSync(dbZip)) {
      const files = unzipSync(new Uint8Array(readFileSync(dbZip)));
      mkdirSync(path.dirname(dbPath), { recursive: true });
      for (const [name, bytes] of Object.entries(files)) {
        if (name.endsWith(".db")) {
          writeFileSync(dbPath, bytes);
        }
      }
    }
  }

  if (!existsSync(wordsJsonPath)) {
    const wordsZip = path.join(qulDir, "qpc-v2.json.zip");
    if (existsSync(wordsZip)) {
      const files = unzipSync(new Uint8Array(readFileSync(wordsZip)));
      mkdirSync(path.dirname(wordsJsonPath), { recursive: true });
      for (const [name, bytes] of Object.entries(files)) {
        if (name.endsWith(".json")) {
          writeFileSync(wordsJsonPath, bytes);
        }
      }
    }
  }

  if (!existsSync(fontsDir)) {
    const fontArchive = path.join(qulDir, "QPC V2 Font.woff2.bz2");
    if (existsSync(fontArchive)) {
      const raw = new Uint8Array(readFileSync(fontArchive));
      if (raw[0] === 0x50 && raw[1] === 0x4b) {
        const files = unzipSync(raw);
        mkdirSync(fontsDir, { recursive: true });
        for (const [name, bytes] of Object.entries(files)) {
          const base = path.basename(name);
          if (/^p\d+\.woff2$/i.test(base)) {
            writeFileSync(path.join(fontsDir, base), bytes);
          }
        }
      }
    }
  }

  return { dbPath, wordsJsonPath, fontsDir };
}

async function main() {
  loadLocalEnv();

  const qulDir = path.join(process.cwd(), "data", "downloads", "qul");
  const { dbPath, wordsJsonPath, fontsDir } = ensureExtracted(qulDir);

  if (
    !existsSync(dbPath) ||
    !existsSync(wordsJsonPath) ||
    !existsSync(fontsDir)
  ) {
    console.log(
      [
        "QUL V2 assets not found in data/downloads/qul/.",
        "Sign in at https://qul.tarteel.ai and place:",
        "1. qpc-v2-15-lines.db.zip",
        "2. qpc-v2.json.zip",
        "3. QPC V2 Font.woff2.bz2",
        "inside data/downloads/qul/, then re-run `pnpm qul:import`.",
      ].join("\n")
    );
    return;
  }

  const fontFiles = readdirSync(fontsDir).filter((f) =>
    /^p\d+\.woff2$/i.test(f)
  );
  if (fontFiles.length !== CANONICAL_PAGE_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_PAGE_COUNT} WOFF2 fonts (p1..p604.woff2) in ${fontsDir}, found ${fontFiles.length}.`
    );
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY"
    );
  }
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Read real SQLite 15-line layout DB & verify metadata
  const sqlite = new DatabaseSync(dbPath, { readOnly: true });
  const info = sqlite
    .prepare("SELECT name, number_of_pages, lines_per_page FROM info LIMIT 1")
    .get() as
    | { name: string; number_of_pages: number; lines_per_page: number }
    | undefined;
  if (
    !info ||
    info.number_of_pages !== CANONICAL_PAGE_COUNT ||
    info.lines_per_page !== 15
  ) {
    throw new Error(
      `Unexpected QUL layout DB info: ${JSON.stringify(info ?? null)}`
    );
  }

  const layoutRows = sqlite
    .prepare(
      "SELECT page_number, line_number, line_type, is_centered, first_word_id, last_word_id, surah_number FROM pages ORDER BY page_number, line_number"
    )
    .all() as unknown as QulLayoutPageRow[];
  sqlite.close();

  // 2. Read qpc-v2.json (`surah:ayah:word` map)
  const rawWords = JSON.parse(readFileSync(wordsJsonPath, "utf8")) as Record<
    string,
    QulRawWordEntry
  >;

  // 3. Load all 6,236 verified ayahs from `itqan-dev` (NEVER mutate text_uthmani!)
  const dbAyahs: Array<{
    verse_key: string;
    surah_number: number;
    ayah_number: number;
    page: number;
    text_uthmani: string;
  }> = [];

  for (let off = 0; off < CANONICAL_AYAH_COUNT + 500; off += 1000) {
    const { data, error } = await supabase
      .from("ayahs")
      .select("verse_key, surah_number, ayah_number, page, text_uthmani")
      .order("id", { ascending: true })
      .range(off, off + 999);
    if (error) throw error;
    if (!data || data.length === 0) break;
    dbAyahs.push(...data);
  }

  if (dbAyahs.length !== CANONICAL_AYAH_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_AYAH_COUNT} rows in DB ayahs table, got ${dbAyahs.length}.`
    );
  }

  // 4. Strict join + validation across all 6,236 ayahs & 83,668 QPC tokens
  const joined = joinQulLayoutAndWords({
    layoutRows,
    rawWords,
    dbAyahs,
    editionSlug: "hafs-default",
  });

  console.log(
    `[qul:import] Verified strict join (${info.name}): ${joined.layoutLines.length} layout lines, ${joined.wordsMetaByVerse.size} ayahs.`
  );

  // 5. Upsert all 9,046 exact 15-line layout rows into `mushaf_layout_lines`
  const BATCH_LINES = 500;
  for (let i = 0; i < joined.layoutLines.length; i += BATCH_LINES) {
    const chunk = joined.layoutLines.slice(i, i + BATCH_LINES);
    const { error } = await supabase
      .from("mushaf_layout_lines")
      .upsert(chunk, { onConflict: "edition_slug,page_number,line_number" });
    if (error) throw error;
  }
  console.log(
    `[qul:import] Upserted ${joined.layoutLines.length} rows into mushaf_layout_lines.`
  );

  // 6. Update ONLY `words_meta` on all 6,236 ayahs (NEVER touching `text_uthmani`)
  const entries = Array.from(joined.wordsMetaByVerse.entries());
  const UPDATE_CONCURRENCY = 25;
  for (let i = 0; i < entries.length; i += UPDATE_CONCURRENCY) {
    const batch = entries.slice(i, i + UPDATE_CONCURRENCY);
    await Promise.all(
      batch.map(async ([verseKey, payload]) => {
        const { error } = await supabase
          .from("ayahs")
          .update({ words_meta: payload.wordsMeta })
          .eq("verse_key", verseKey);
        if (error) {
          throw new Error(
            `Failed updating words_meta for ${verseKey}: ${error.message}`
          );
        }
      })
    );
    if (
      (i + batch.length) % 1500 === 0 ||
      i + batch.length === entries.length
    ) {
      console.log(
        `[qul:import] Updated words_meta for ${i + batch.length}/${entries.length} ayahs...`
      );
    }
  }

  // 7. Upload all 604 unmodified WOFF2 files to public Supabase Storage bucket `mushaf-fonts`
  const existingSizes = new Map<string, number>();
  const { data: listed } = await supabase.storage
    .from("mushaf-fonts")
    .list(STORAGE_PREFIX, { limit: 1000 });
  for (const obj of listed ?? []) {
    const size = Number(
      (obj.metadata as Record<string, unknown> | null)?.size ?? 0
    );
    existingSizes.set(obj.name, size);
  }

  let uploadedCount = 0;
  let reusedCount = 0;
  const UPLOAD_CONCURRENCY = 12;
  const pagesList = Array.from(
    { length: CANONICAL_PAGE_COUNT },
    (_, idx) => idx + 1
  );

  for (let i = 0; i < pagesList.length; i += UPLOAD_CONCURRENCY) {
    const batch = pagesList.slice(i, i + UPLOAD_CONCURRENCY);
    await Promise.all(
      batch.map(async (p) => {
        const fileName = `p${p}.woff2`;
        const localFile = path.join(fontsDir, fileName);
        const localSize = statSync(localFile).size;
        if (existingSizes.get(fileName) === localSize) {
          reusedCount++;
          return;
        }
        const buf = readFileSync(localFile);
        const objectPath = `${STORAGE_PREFIX}/${fileName}`;
        const { error } = await supabase.storage
          .from("mushaf-fonts")
          .upload(objectPath, buf, {
            contentType: "font/woff2",
            cacheControl: "31536000",
            upsert: true,
          });
        if (error) {
          throw new Error(
            `Storage upload failed for ${objectPath}: ${error.message}`
          );
        }
        uploadedCount++;
      })
    );
    if (
      (i + batch.length) % 120 === 0 ||
      i + batch.length === pagesList.length
    ) {
      console.log(
        `[qul:import] Fonts synced: ${i + batch.length}/${CANONICAL_PAGE_COUNT} (uploaded=${uploadedCount}, verified=${reusedCount})`
      );
    }
  }

  console.log(
    `[qul:import] COMPLETE: 9,046 layout lines, 6,236 ayahs words_meta (text_uthmani untouched), and 604 WOFF2 fonts in mushaf-fonts/${STORAGE_PREFIX}/.`
  );
}

main().catch((err) => {
  console.error("QUL V2 import failed:", err);
  process.exit(1);
});

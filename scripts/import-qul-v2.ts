/**
 * Optional QUL KFGQPC V2 (1421H) Importer (`pnpm qul:import`)
 *
 * Reads manually downloaded QUL assets from `data/downloads/qul/` (requires QUL login):
 *   - `data/downloads/qul/qpc-v2-font/p1.woff2` .. `p604.woff2`
 *   - `data/downloads/qul/qpc-v2-word-by-word.json` (JSON array/map with page/line/glyph_v2)
 *   - `data/downloads/qul/qpc-v2-15-lines.db` (or exported layout JSON)
 *
 * If QUL files are not present yet, exits cleanly with exact download instructions
 * (see `docs/DATA-SOURCES.md`) without failing or touching verified DB text.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { CANONICAL_PAGE_COUNT } from "../src/lib/quran/canonical";
import { loadLocalEnv } from "./env-loader";

interface QulWordEntry {
  surah: number;
  ayah: number;
  position: number;
  page_number: number;
  line_number: number;
  code_v2?: string;
  text_uthmani?: string;
  char_type_name?: string;
}

async function main() {
  loadLocalEnv();
  const qulDir = path.join(process.cwd(), "data", "downloads", "qul");
  const fontsSrcDir = path.join(qulDir, "qpc-v2-font");
  const wbwJsonPath = path.join(qulDir, "qpc-v2-word-by-word.json");

  if (!existsSync(fontsSrcDir) || !existsSync(wbwJsonPath)) {
    console.log(
      [
        "QUL V2 assets not found in data/downloads/qul/.",
        "Because qul.tarteel.ai requires sign-in (downloadMode: sign_in), please:",
        "1. Sign in at https://qul.tarteel.ai and download `QPC V2 Font.woff2.bz2` + `QPC V2 Glyph - Word by Word` (JSON).",
        "2. Extract p1.woff2..p604.woff2 into data/downloads/qul/qpc-v2-font/",
        "3. Save the word-by-word JSON at data/downloads/qul/qpc-v2-word-by-word.json",
        "4. Re-run `pnpm qul:import`.",
        "Until then, /mushaf safely uses verified Unicode KFGQPC Uthmanic Script HAFS.",
      ].join("\n")
    );
    return;
  }

  const fontFiles = readdirSync(fontsSrcDir).filter((f) =>
    /^p\d+\.woff2$/i.test(f)
  );
  if (fontFiles.length !== CANONICAL_PAGE_COUNT) {
    throw new Error(
      `Expected ${CANONICAL_PAGE_COUNT} WOFF2 page fonts (p1..p604.woff2) in ${fontsSrcDir}, found ${fontFiles.length}`
    );
  }

  const fontsDestDir = path.join(process.cwd(), "public", "fonts", "qpc-v2");
  mkdirSync(fontsDestDir, { recursive: true });
  for (let p = 1; p <= CANONICAL_PAGE_COUNT; p++) {
    const src = path.join(fontsSrcDir, `p${p}.woff2`);
    if (!existsSync(src)) {
      throw new Error(`Missing page font file: ${src}`);
    }
    copyFileSync(src, path.join(fontsDestDir, `p${p}.woff2`));
  }
  console.log(`Copied 604 QPC V2 WOFF2 page fonts to public/fonts/qpc-v2/.`);

  const rawWbw = JSON.parse(readFileSync(wbwJsonPath, "utf8")) as
    QulWordEntry[] | Record<string, QulWordEntry[]>;
  const wordsByVerse = new Map<string, QulWordEntry[]>();

  if (Array.isArray(rawWbw)) {
    for (const w of rawWbw) {
      const k = `${w.surah}:${w.ayah}`;
      const list = wordsByVerse.get(k) ?? [];
      list.push(w);
      wordsByVerse.set(k, list);
    }
  } else {
    for (const [k, list] of Object.entries(rawWbw)) {
      wordsByVerse.set(k, list);
    }
  }

  if (wordsByVerse.size !== 6236) {
    throw new Error(
      `Expected 6,236 verses in qpc-v2-word-by-word.json, got ${wordsByVerse.size}`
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

  for (const [verseKey, words] of wordsByVerse.entries()) {
    const sorted = [...words].sort((a, b) => a.position - b.position);
    const meta = sorted.map((w) => ({
      position: w.position,
      text_uthmani: w.text_uthmani ?? w.code_v2 ?? "",
      code_v2: w.code_v2 ?? null,
      line_number: w.line_number,
      page_number: w.page_number,
      char_type_name: w.char_type_name ?? "word",
    }));
    const pageNum = sorted[0]?.page_number;
    const { error } = await supabase
      .from("ayahs")
      .update({ words_meta: meta, ...(pageNum ? { page: pageNum } : {}) })
      .eq("verse_key", verseKey);
    if (error) throw error;
  }

  console.log(
    "Updated 6,236 ayahs with QUL V2 1421H word-by-word lines & glyphs."
  );
}

main().catch((err) => {
  console.error("QUL V2 import failed:", err);
  process.exit(1);
});

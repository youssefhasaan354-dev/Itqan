/**
 * Addendum E: Build content-hashed, integrity-verified Web Worker search index
 * chunks from the verified Hafs index (`public/data/search/hafs-index.json`).
 * Also removes unpublished `quranpedia-tadabbur-notes` from `public/data/study/catalog.json`
 * so the offline fallback strictly matches Addendum F (Source Hygiene).
 */
import crypto from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const SEARCH_DIR = path.join(ROOT, "public", "data", "search");
const CHUNKS_DIR = path.join(SEARCH_DIR, "chunks");

const RANGES: Array<[number, number]> = [
  [1, 2],
  [3, 6],
  [7, 14],
  [15, 26],
  [27, 45],
  [46, 114],
];

const source = JSON.parse(
  readFileSync(path.join(SEARCH_DIR, "hafs-index.json"), "utf8")
) as {
  v: string;
  riwaya: string;
  count: number;
  surahs: Array<{ n: number; name: string; ayahs: number }>;
  rows: Array<[number, number, number, string, string]>;
};

rmSync(CHUNKS_DIR, { recursive: true, force: true });
mkdirSync(CHUNKS_DIR, { recursive: true });

const chunksMeta = [];
let totalRaw = 0;
let totalGz = 0;
let totalRows = 0;

for (const [fromS, toS] of RANGES) {
  const rows = source.rows.filter((r) => r[0] >= fromS && r[0] <= toS);
  const json = JSON.stringify({ fromS, toS, rows });
  const buf = Buffer.from(json, "utf8");
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  const fileName = `hafs-${fromS}-${toS}-${sha.slice(0, 8)}.json`;
  const gz = zlib.gzipSync(buf, { level: 9 });
  writeFileSync(path.join(CHUNKS_DIR, fileName), buf);
  totalRaw += buf.length;
  totalGz += gz.length;
  totalRows += rows.length;
  chunksMeta.push({
    file: `/data/search/chunks/${fileName}`,
    fromSurah: fromS,
    toSurah: toS,
    ayahCount: rows.length,
    bytes: buf.length,
    gzipBytes: gz.length,
    sha256: sha,
  });
}

if (totalRows !== source.count) {
  throw new Error(`Row mismatch: ${totalRows} !== ${source.count}`);
}

const manifest = {
  version: source.v,
  riwaya: "hafs",
  totalAyahs: totalRows,
  totalBytes: totalRaw,
  totalGzipBytes: totalGz,
  surahs: source.surahs,
  chunks: chunksMeta,
};

writeFileSync(
  path.join(SEARCH_DIR, "manifest.json"),
  JSON.stringify(manifest, null, 2),
  "utf8"
);

// Remove unpublished `quranpedia-tadabbur-notes` from offline catalog.json (Addendum F)
const catPath = path.join(ROOT, "public", "data", "study", "catalog.json");
const cat = JSON.parse(readFileSync(catPath, "utf8")) as {
  books: Array<{ id: string; defaultPublished?: boolean }>;
  [k: string]: unknown;
};
cat.books = cat.books.filter((b) => b.id !== "quranpedia-tadabbur-notes");
writeFileSync(catPath, JSON.stringify(cat, null, 2), "utf8");

console.log(
  `DONE: wrote ${chunksMeta.length} hashed search chunks (${totalRows} ayahs, raw=${(totalRaw / 1024).toFixed(0)} KB, gz=${(totalGz / 1024).toFixed(0)} KB) + removed notes from offline catalog.json`
);

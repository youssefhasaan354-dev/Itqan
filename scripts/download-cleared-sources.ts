/**
 * Cleared Sources Downloader (`pnpm sources:fetch`)
 *
 * Downloads raw open-access datasets into `data/downloads/` (gitignored) and
 * verifies SHA-256 checksums against `https://quranpedia.net/dumps/manifest.json`.
 * Never commits raw downloads or downloads copyright-unconfirmed books.
 */
import crypto from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

interface ManifestFile {
  name: string;
  sha256: string;
  bytes: number;
}

const CLEARED_QURANPEDIA_FILES = [
  "mushafs-1.json.gz",
  "mushafs-index.json.gz",
  "surahs.json.gz",
  "tafsir-book-272.json.gz", // Al-Jalalayn
  "tafsir-book-136.json.gz", // Ibn Kathir
  "tafsir-book-2.json.gz", // Al-Baghawi
  "e3rab-book-309.json.gz", // Al-Tibyan (Al-Ukbari)
  "asbab-book-2919.json.gz", // Al-Wahidi
  "tafsir-book-27760.json.gz", // Nuzhat al-Qulub (Al-Sijistani - Gharib)
  "morphology.json.gz", // Quranic Arabic Corpus v0.4 (GNU GPL)
  "qiraat.json.gz",
  "qiraat-index.json.gz",
] as const;

async function main() {
  const root = path.join(process.cwd(), "data", "downloads");
  const qpDir = path.join(root, "quranpedia");
  const tanzilDir = path.join(root, "tanzil");
  const tbDir = path.join(root, "quranic-treebank");

  mkdirSync(qpDir, { recursive: true });
  mkdirSync(tanzilDir, { recursive: true });
  mkdirSync(tbDir, { recursive: true });

  console.log("1/3 Fetching Quranpedia manifest & LICENSE.md...");
  const [manifestRes, licenseRes] = await Promise.all([
    fetch("https://quranpedia.net/dumps/manifest.json"),
    fetch("https://quranpedia.net/dumps/LICENSE.md"),
  ]);
  if (!manifestRes.ok || !licenseRes.ok) {
    throw new Error("Failed fetching Quranpedia manifest or LICENSE.md");
  }
  const manifest = (await manifestRes.json()) as {
    version: string;
    files: ManifestFile[];
  };
  writeFileSync(
    path.join(qpDir, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    "utf8"
  );
  writeFileSync(
    path.join(qpDir, "LICENSE.md"),
    await licenseRes.text(),
    "utf8"
  );

  for (const name of CLEARED_QURANPEDIA_FILES) {
    const meta = manifest.files.find((f) => f.name === name);
    if (!meta) {
      throw new Error(`Missing ${name} in Quranpedia manifest`);
    }
    const target = path.join(qpDir, name);
    if (existsSync(target)) {
      const existingSha = crypto
        .createHash("sha256")
        .update(readFileSync(target))
        .digest("hex");
      if (existingSha === meta.sha256) {
        console.log(`  [cached ok] ${name}`);
        continue;
      }
    }

    const res = await fetch(`https://quranpedia.net/dumps/${name}`);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} downloading ${name}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const sha = crypto.createHash("sha256").update(buf).digest("hex");
    if (sha !== meta.sha256) {
      throw new Error(
        `SHA-256 mismatch on ${name}: expected ${meta.sha256}, got ${sha}`
      );
    }
    writeFileSync(target, buf);
    console.log(`  [downloaded & verified] ${name} (${buf.length} bytes)`);
  }

  console.log("2/3 Fetching Tanzil Project Uthmani text (CC-BY 3.0)...");
  const tanzilUrl =
    "https://tanzil.net/pub/download/index.php?quranType=uthmani&outType=txt-2&agree=true";
  const tanzilRes = await fetch(tanzilUrl);
  if (!tanzilRes.ok) {
    throw new Error(`Tanzil download failed: HTTP ${tanzilRes.status}`);
  }
  const tanzilText = await tanzilRes.text();
  const ayahLines = tanzilText
    .split(/\r?\n/)
    .filter((l) => /^\d+\|\d+\|/.test(l));
  if (ayahLines.length !== 6236) {
    throw new Error(`Expected 6236 Tanzil lines, got ${ayahLines.length}`);
  }
  writeFileSync(path.join(tanzilDir, "quran-uthmani.txt"), tanzilText, "utf8");
  console.log(`  [verified] quran-uthmani.txt (${ayahLines.length} ayahs)`);

  console.log("3/3 Fetching The Quranic Treebank (NoorBayan/Quranic, MIT)...");
  for (const [fileName, url] of [
    [
      "LICENSE",
      "https://raw.githubusercontent.com/NoorBayan/Quranic/main/LICENSE",
    ],
    [
      "README.md",
      "https://raw.githubusercontent.com/NoorBayan/Quranic/main/README.md",
    ],
    [
      "Quran.csv",
      "https://raw.githubusercontent.com/NoorBayan/Quranic/main/corpus/Quran.csv",
    ],
    [
      "RelLabels.csv",
      "https://raw.githubusercontent.com/NoorBayan/Quranic/main/corpus/RelLabels.csv",
    ],
    [
      "pos.csv",
      "https://raw.githubusercontent.com/NoorBayan/Quranic/main/corpus/pos.csv",
    ],
  ] as const) {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed downloading treebank/${fileName}: ${res.status}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    writeFileSync(path.join(tbDir, fileName), buf);
    console.log(`  [downloaded] treebank/${fileName} (${buf.length} bytes)`);
  }

  console.log(
    "\nAll cleared open-access datasets fetched into data/downloads/."
  );
}

main().catch((err) => {
  console.error("Failed downloading cleared sources:", err);
  process.exit(1);
});

/**
 * Imports official KFGQPC 15-line riwaya data (`page`, `line_start`, `line_end`)
 * from local verified downloads in `data/downloads/kfgqpc/`, cross-checks ayah
 * counts and text against our existing Quranpedia bundles (reporting every
 * mismatch honestly without modifying Quran text), and writes compact per-riwaya
 * layout JSON files under `public/data/riwayat-layout/<slug>.json`.
 *
 * Usage: tsx scripts/import-kfgqpc-riwayat.ts
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

interface KfgqpcRawRow {
  id: number;
  jozz: number;
  page: number | string;
  sura_no: number;
  sura_name_en: string;
  sura_name_ar: string;
  aya_no: number;
  line_start: number;
  line_end: number;
  aya_text: string;
}

interface QpBundle {
  r: string;
  totalAyahs: number;
  pages: Array<{
    p: number;
    rows: Array<{
      s: number;
      sn: string;
      a: number;
      h: number[];
      j: number;
      hz: number;
      t: string;
    }>;
  }>;
}

export interface KfgqpcLayoutAyah {
  /** surah number */
  s: number;
  /** ayah number in this riwaya */
  a: number;
  /** juz */
  j: number;
  /** line start (1..15) on p1 */
  ls: number;
  /** line end (1..15) on p2 (or p1 if single-page) */
  le: number;
  /** start page */
  p1: number;
  /** end page (only present when spanning two pages) */
  p2?: number;
  /** mapped Hafs ayah numbers from Quranpedia (for Tafsir lookup) */
  h?: number[];
  /** verbatim KFGQPC aya_text without trailing ayah-end number */
  t: string;
  /** exact trailing ayah marker string (e.g. "١") from KFGQPC */
  m: string;
}

export interface KfgqpcLayoutBundle {
  slug: string;
  source: string;
  version: string;
  fontFile: string;
  fontFamily: string;
  jsonSha256: string;
  fontSha256: string;
  pagesCount: number;
  totalAyahs: number;
  /** surah number -> { ar, en } */
  surahs: Record<string, { ar: string; en: string }>;
  /** page number string -> array of ayah indices in `ayahs` (preserves multi-page ayahs on both pages) */
  pages: Record<string, number[]>;
  ayahs: KfgqpcLayoutAyah[];
}

const RIWAYA_SOURCES = [
  {
    slug: "warsh",
    qpSlug: "warsh",
    version: "v10 (2021-08-05)",
    jsonFile: "warshData_v10.json",
    fontFile: "warsh.10.woff2",
    fontFamily: "KfgqpcWarsh10",
    nameAr: "ورش عن نافع",
  },
  {
    slug: "qalun",
    qpSlug: "qalun",
    version: "v10",
    jsonFile: "QaloonData_v10.json",
    fontFile: "qaloon.10.woff2",
    fontFamily: "KfgqpcQaloon10",
    nameAr: "قالون عن نافع",
  },
  {
    slug: "shubah",
    qpSlug: "shubah",
    version: "v08",
    jsonFile: "ShoubaData08.json",
    fontFile: "shouba.8.woff2",
    fontFamily: "KfgqpcShouba8",
    nameAr: "شعبة عن عاصم",
  },
  {
    slug: "duri",
    qpSlug: "duri",
    version: "v09",
    jsonFile: "DooriData_v09.json",
    fontFile: "doori.9.woff2",
    fontFamily: "KfgqpcDoori9",
    nameAr: "الدوري عن أبي عمرو",
  },
  {
    slug: "susi",
    qpSlug: "susi",
    version: "v09",
    jsonFile: "SoosiData09.json",
    fontFile: "soosi.9.woff2",
    fontFamily: "KfgqpcSoosi9",
    nameAr: "السوسي عن أبي عمرو",
  },
  {
    slug: "bazzi",
    qpSlug: "bazzi",
    version: "v07",
    jsonFile: "BazziData_v07.json",
    fontFile: "bazzi.7.woff2",
    fontFamily: "KfgqpcBazzi7",
    nameAr: "البزي عن ابن كثير",
  },
  {
    slug: "qunbul",
    qpSlug: "qunbul",
    version: "v07",
    jsonFile: "QumbulData_v07.json",
    fontFile: "qumbul.7.woff2",
    fontFamily: "KfgqpcQumbul7",
    nameAr: "قنبل عن ابن كثير",
  },
] as const;

function sha256(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex");
}

function parsePageRange(raw: number | string): [number, number] {
  if (typeof raw === "number") return [raw, raw];
  const nums = raw.match(/\d+/g)?.map(Number) ?? [];
  if (nums.length === 0) throw new Error(`Invalid page value: ${raw}`);
  const p1 = nums[0]!;
  const p2 = nums[1] ?? p1;
  return [p1, p2];
}

/**
 * Separates the trailing ayah number/marker (e.g. `\u00A0١`) from `aya_text`
 * without altering any Quranic letter or diacritic inside the text.
 */
function splitAyahMarker(rawText: string): { text: string; marker: string } {
  const cleaned = rawText.replace(/\s+$/u, "");
  const m = cleaned.match(/[\u00A0\s]*([\u0660-\u06690-9]+)$/u);
  if (!m) return { text: cleaned, marker: "" };
  const idx = cleaned.length - m[0].length;
  return {
    text: cleaned.slice(0, idx).replace(/^\s+/u, ""),
    marker: m[1]!,
  };
}

/**
 * Aggressive skeleton normalization strictly for cross-source diff REPORTING
 * (never stored or rendered). Strips diacritics, waqf marks, tatweel, and spaces.
 */
function skeletonForComparison(s: string): string {
  return s
    .replace(/[\u0660-\u06690-9]/gu, "")
    .replace(
      /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0816-\u08FF\u0640]/gu,
      ""
    )
    .replace(/[\u0622\u0623\u0625\u0671]/gu, "\u0627")
    .replace(/\s+/gu, "");
}

function main() {
  const root = process.cwd();
  const dlDir = path.join(root, "data", "downloads", "kfgqpc");
  const fontDir = path.join(root, "public", "fonts", "riwayat", "kfgqpc");
  const qpDir = path.join(root, "data", "generated", "study-chunks", "riwayat");
  const outDir = path.join(root, "public", "data", "riwayat-layout");
  fs.mkdirSync(outDir, { recursive: true });

  const reportLines: string[] = [
    "# تقرير التحقق من بيانات KFGQPC للروايات السبع غير حفص",
    "",
    "- **المصدر:** `github.com/thetruetruth/quran-data-kfgqpc` (بيانات وخطوط مجمع الملك فهد لطباعة المصحف الشريف — `qurancomplex.gov.sa`).",
    "- **الشروط:** استخدام مجاني في المواقع والتطبيقات دون بيع أو تعديل للنص مع نسب المصدر. لا يُستبدل أي نص قرآني تلقائياً؛ تُسجَّل الفروق أدناه للمراجعة البشرية فقط.",
    "",
    "| الرواية | الإصدار | عدد آيات KFGQPC | عدد آيات Quranpedia | آيات متعددة الصفحات | آيات مفقودة في أحد المصدرين | فروق هيكلية (بدون تشكيل) | حجم الملف (raw / gzip) |",
    "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];

  const detailSections: string[] = [];

  for (const src of RIWAYA_SOURCES) {
    const jsonPath = path.join(dlDir, src.jsonFile);
    const fontPath = path.join(fontDir, src.fontFile);
    if (!fs.existsSync(jsonPath) || !fs.existsSync(fontPath)) {
      throw new Error(`Missing KFGQPC download for ${src.slug}: ${jsonPath}`);
    }

    const jsonBuf = fs.readFileSync(jsonPath);
    const fontBuf = fs.readFileSync(fontPath);
    const jsonSha = sha256(jsonBuf);
    const fontSha = sha256(fontBuf);

    const rawRows = JSON.parse(
      jsonBuf.toString("utf8").replace(/^\uFEFF/, "")
    ) as KfgqpcRawRow[];

    // Load existing Quranpedia bundle strictly for Hafs mapping & cross-check report
    const qpPath = path.join(qpDir, src.qpSlug, "full.json");
    const qpMap = new Map<string, { h: number[]; t: string }>();
    let qpCount = 0;
    if (fs.existsSync(qpPath)) {
      const qp = JSON.parse(fs.readFileSync(qpPath, "utf8")) as QpBundle;
      qpCount = qp.totalAyahs;
      for (const p of qp.pages) {
        for (const r of p.rows) {
          qpMap.set(`${r.s}:${r.a}`, { h: r.h, t: r.t });
        }
      }
    }

    const surahs: Record<string, { ar: string; en: string }> = {};
    const pages: Record<string, number[]> = {};
    const ayahs: KfgqpcLayoutAyah[] = [];
    const seenKeys = new Set<string>();

    let maxPage = 0;
    let multiPageCount = 0;
    const textDiffs: Array<{ key: string; kfgqpc: string; qp: string }> = [];
    const missingInQp: string[] = [];

    for (const row of rawRows) {
      const [p1, p2] = parsePageRange(row.page);
      if (p2 > maxPage) maxPage = p2;
      if (p2 !== p1) multiPageCount += 1;

      const sKey = String(row.sura_no);
      if (!surahs[sKey]) {
        surahs[sKey] = {
          ar: row.sura_name_ar.trim(),
          en: row.sura_name_en.trim(),
        };
      }

      const { text, marker } = splitAyahMarker(row.aya_text);
      const key = `${row.sura_no}:${row.aya_no}`;
      seenKeys.add(key);

      const qpEntry = qpMap.get(key);
      if (qpMap.size > 0 && !qpEntry) {
        missingInQp.push(key);
      } else if (qpEntry) {
        const sK = skeletonForComparison(text);
        const sQ = skeletonForComparison(qpEntry.t);
        if (sK !== sQ && textDiffs.length < 25) {
          textDiffs.push({ key, kfgqpc: text, qp: qpEntry.t });
        }
      }

      const ayahObj: KfgqpcLayoutAyah = {
        s: row.sura_no,
        a: row.aya_no,
        j: row.jozz,
        ls: row.line_start,
        le: row.line_end,
        p1,
        t: text,
        m: marker || String(row.aya_no),
      };
      if (p2 !== p1) ayahObj.p2 = p2;
      if (qpEntry?.h?.length) ayahObj.h = qpEntry.h;

      const idx = ayahs.length;
      ayahs.push(ayahObj);

      for (let p = p1; p <= p2; p += 1) {
        const pKey = String(p);
        if (!pages[pKey]) pages[pKey] = [];
        pages[pKey]!.push(idx);
      }
    }

    const missingInKfgqpc: string[] = [];
    for (const k of qpMap.keys()) {
      if (!seenKeys.has(k)) missingInKfgqpc.push(k);
    }

    const outObj: KfgqpcLayoutBundle = {
      slug: src.slug,
      source: "github.com/thetruetruth/quran-data-kfgqpc",
      version: src.version,
      fontFile: `/fonts/riwayat/kfgqpc/${src.fontFile}`,
      fontFamily: src.fontFamily,
      jsonSha256: jsonSha,
      fontSha256: fontSha,
      pagesCount: maxPage,
      totalAyahs: ayahs.length,
      surahs,
      pages,
      ayahs,
    };

    const outStr = JSON.stringify(outObj);
    const outPath = path.join(outDir, `${src.slug}.json`);
    fs.writeFileSync(outPath, outStr, "utf8");
    const rawKb = Math.round(Buffer.byteLength(outStr, "utf8") / 1024);
    const gzKb = Math.round(zlib.gzipSync(outStr).length / 1024);

    const totalMissing = missingInQp.length + missingInKfgqpc.length;
    reportLines.push(
      `| ${src.nameAr} (\`${src.slug}\`) | ${src.version} | ${ayahs.length} | ${qpCount} | ${multiPageCount} | ${totalMissing} | ${textDiffs.length >= 25 ? "≥25" : textDiffs.length} | ${rawKb} KB / ${gzKb} KB |`
    );

    const notes: string[] = [
      `## ${src.nameAr} (\`${src.slug}\`)`,
      `- JSON SHA-256: \`${jsonSha}\``,
      `- Font SHA-256: \`${fontSha}\``,
      `- الصفحات: \`${maxPage}\` · آيات متعددة الصفحات: \`${multiPageCount}\``,
      `- عدّ KFGQPC: \`${ayahs.length}\` · عدّ Quranpedia: \`${qpCount}\``,
    ];
    if (missingInQp.length > 0) {
      notes.push(
        `- آيات موجودة في KFGQPC وغير موجودة في Quranpedia (${missingInQp.length}): ${missingInQp.slice(0, 15).join(", ")}`
      );
    }
    if (missingInKfgqpc.length > 0) {
      notes.push(
        `- آيات موجودة في Quranpedia وغير موجودة في KFGQPC (${missingInKfgqpc.length}): ${missingInKfgqpc.slice(0, 15).join(", ")}`
      );
    }
    if (textDiffs.length > 0) {
      notes.push(
        `- عينة من الفروق الهيكلية (اختلافات الترميز الخاص بخط مجمع الملك فهد أو رسم الكلمات — لم يُعدَّل أي نص):`
      );
      for (const d of textDiffs.slice(0, 5)) {
        notes.push(
          `  - \`${d.key}\` — KFGQPC: \`${d.kfgqpc}\` | Quranpedia: \`${d.qp}\``
        );
      }
    }
    detailSections.push(notes.join("\n"));

    console.log(
      `[kfgqpc] ${src.slug}: ayahs=${ayahs.length} (qp=${qpCount}) pages=${maxPage} multi=${multiPageCount} missing=${totalMissing} raw=${rawKb}KB gz=${gzKb}KB`
    );
  }

  reportLines.push("", ...detailSections, "");
  const reportPath = path.join(root, "docs", "RIWAYAT-KFGQPC-REPORT.md");
  fs.writeFileSync(reportPath, reportLines.join("\n"), "utf8");
  console.log(`[kfgqpc] Wrote report: ${reportPath}`);
}

main();

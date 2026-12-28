/**
 * Addendum D: Riwayat Integrity Manifest & 30-Sample-Page Printable Review Sheets
 *
 * Reads verified local Quranpedia mushaf dumps (`mushafs-1,4,5,6,7,8,9,10.json.gz`),
 * computes per-riwaya SHA-256 checksums, verifies ayah counts per numbering system,
 * enumerates EVERY mismatch range against Hafs (`number_in_hafs`), and writes:
 * - `data/riwayat-integrity-manifest.json` (committed manifest)
 * - `docs/riwayat-review/<slug>.md` (30-sample-page printable review sheet per riwaya)
 */
import crypto from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

interface RawAyah {
  number: number;
  page_number: number;
  text: string;
  number_in_hafs?: number[];
}

interface RawSurah {
  id: number;
  name: string;
  ayahs: RawAyah[];
}

const RIWAYAT: Array<{
  id: number;
  slug: string;
  nameAr: string;
  expectedAyahs: number;
  system: string;
  pdfCompareNote: string;
}> = [
  {
    id: 1,
    slug: "hafs",
    nameAr: "حفص عن عاصم",
    expectedAyahs: 6236,
    system: "كوفي",
    pdfCompareNote: "مصحف المدينة النبوية 1441هـ / 1421هـ",
  },
  {
    id: 9,
    slug: "shubah",
    nameAr: "شعبة عن عاصم",
    expectedAyahs: 6236,
    system: "كوفي",
    pdfCompareNote:
      "مصحف شعبة (مجمع الملك فهد — archive.org/details/quran-shuba)",
  },
  {
    id: 4,
    slug: "warsh",
    nameAr: "ورش عن نافع",
    expectedAyahs: 6214,
    system: "مدني أخير",
    pdfCompareNote:
      "مصحف المدينة برواية ورش (archive.org/details/WARSHMADINAHE)",
  },
  {
    id: 7,
    slug: "qalun",
    nameAr: "قالون عن نافع",
    expectedAyahs: 6214,
    system: "مدني أخير",
    pdfCompareNote:
      "مصحف قالون (مجمع الملك فهد — archive.org/details/quran-qalon)",
  },
  {
    id: 6,
    slug: "duri",
    nameAr: "الدوري عن أبي عمرو",
    expectedAyahs: 6218,
    system: "بصري",
    pdfCompareNote:
      "مصحف الدوري (مجمع الملك فهد — archive.org/details/quran-dury)",
  },
  {
    id: 10,
    slug: "susi",
    nameAr: "السوسي عن أبي عمرو",
    expectedAyahs: 6218,
    system: "بصري",
    pdfCompareNote:
      "مصحف السوسي (مجمع الملك فهد — archive.org/details/quran-mushaf-alsusy)",
  },
  {
    id: 5,
    slug: "bazzi",
    nameAr: "البزي عن ابن كثير",
    expectedAyahs: 6220,
    system: "مكي",
    pdfCompareNote: "مصحف البزي (archive.org/details/20210609_1881)",
  },
  {
    id: 8,
    slug: "qunbul",
    nameAr: "قنبل عن ابن كثير",
    expectedAyahs: 6220,
    system: "مكي",
    pdfCompareNote:
      "مصحف البزي وبالهامش قنبل (archive.org/details/20230202_20230202_1128)",
  },
];

const QP_DIR = path.join(process.cwd(), "data", "downloads", "quranpedia");
const OUT_REVIEW_DIR = path.join(process.cwd(), "docs", "riwayat-review");
mkdirSync(OUT_REVIEW_DIR, { recursive: true });

// 30 evenly spaced sample pages covering the entire 604-page Mushaf (plus 1, 2, 255, 604)
const SAMPLE_PAGES = [
  1, 2, 3, 21, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 255, 282,
  302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 542, 604,
];

const manifestEntries = [];

for (const r of RIWAYAT) {
  const rawGz = readFileSync(path.join(QP_DIR, `mushafs-${r.id}.json.gz`));
  const dumpSha = crypto.createHash("sha256").update(rawGz).digest("hex");
  const parsed = JSON.parse(zlib.gunzipSync(rawGz).toString("utf8")) as {
    data: { surahs: RawSurah[] };
  };
  const surahs = parsed.data.surahs;
  const pageMap = new Map<
    number,
    Array<{ s: number; sn: string; a: number; h: number[]; t: string }>
  >();
  let totalAyahs = 0;
  let unmapped = 0;
  let multiHafs = 0;
  let diffCount = 0;
  const mismatchRangesBySurah: Array<{
    surah: number;
    surahName: string;
    firstDiffAyah: number;
    lastDiffAyah: number;
    count: number;
    multiCount: number;
  }> = [];

  for (const s of surahs) {
    let firstDiff = -1;
    let lastDiff = -1;
    let sDiffCount = 0;
    let sMultiCount = 0;

    for (const a of s.ayahs) {
      totalAyahs++;
      const h =
        Array.isArray(a.number_in_hafs) && a.number_in_hafs.length > 0
          ? a.number_in_hafs.map(Number)
          : r.slug === "hafs"
            ? [a.number]
            : [];
      if (h.length === 0) unmapped++;
      if (h.length > 1) {
        multiHafs++;
        sMultiCount++;
      }
      const isDiff = h.length !== 1 || h[0] !== a.number;
      if (isDiff) {
        diffCount++;
        sDiffCount++;
        if (firstDiff === -1) firstDiff = a.number;
        lastDiff = a.number;
      }
      const p = a.page_number || 1;
      const arr = pageMap.get(p) ?? [];
      arr.push({ s: s.id, sn: s.name, a: a.number, h, t: a.text });
      pageMap.set(p, arr);
    }

    if (sDiffCount > 0) {
      mismatchRangesBySurah.push({
        surah: s.id,
        surahName: s.name,
        firstDiffAyah: firstDiff,
        lastDiffAyah: lastDiff,
        count: sDiffCount,
        multiCount: sMultiCount,
      });
    }
  }

  if (totalAyahs !== r.expectedAyahs) {
    throw new Error(
      `Ayah count mismatch for ${r.slug}: expected ${r.expectedAyahs}, got ${totalAyahs}`
    );
  }
  if (unmapped > 0) {
    throw new Error(`Unmapped ayahs in ${r.slug}: ${unmapped}`);
  }

  // Write printable 30-sample-page review sheet for human reviewer vs official PDF
  const lines = [
    `# ورقة المراجعة البشرية — رواية ${r.nameAr}`,
    "",
    `- **نظام العد:** ${r.system} (\`${totalAyahs}\` آية متوقعة ومطابقة)`,
    `- **المرجع الورقي للمقارنة:** ${r.pdfCompareNote}`,
    `- **بصمة المصدر SHA-256:** \`${dumpSha}\``,
    `- **الاختلافات في الترقيم عن حفص:** \`${diffCount}\` آية (${mismatchRangesBySurah.length} سورة)، منها \`${multiHafs}\` موضع دمج آيتين أو أكثر`,
    `- **حالة النشر الحالية:** \`${r.slug === "hafs" ? "معتمد (الافتراضي)" : "بانتظار اعتماد المراجع البشري — مخفي من المحدد العام"}\``,
    "",
    "| الصفحة | أول آية | آخر آية | عدد الآيات | تقابل حفص (أول آية) | مطابقة للطبعة؟ |",
    "| :---: | :--- | :--- | :---: | :---: | :---: |",
  ];

  for (const p of SAMPLE_PAGES) {
    const rows = pageMap.get(p) ?? [];
    if (rows.length === 0) continue;
    const first = rows[0]!;
    const last = rows[rows.length - 1]!;
    lines.push(
      `| ${p} | ${first.sn} (${first.s}:${first.a}) | ${last.sn} (${last.s}:${last.a}) | ${rows.length} | ${first.h.join("، ")} | [ ] |`
    );
  }
  lines.push("");
  lines.push(
    "**توقيع المراجع البشري:** ____________________  **التاريخ:** ____/____/202__"
  );
  lines.push("");
  writeFileSync(
    path.join(OUT_REVIEW_DIR, `${r.slug}.md`),
    lines.join("\n"),
    "utf8"
  );

  manifestEntries.push({
    slug: r.slug,
    qpMushafId: r.id,
    nameAr: r.nameAr,
    ayahCountSystem: r.system,
    expectedAyahCount: r.expectedAyahs,
    actualAyahCount: totalAyahs,
    pagesCount: pageMap.size,
    sourceSha256: dumpSha,
    unmappedCount: unmapped,
    diffCountVsHafs: diffCount,
    multiAyahMergeCount: multiHafs,
    surahsWithMismatchCount: mismatchRangesBySurah.length,
    mismatchRangesBySurah,
    independentCrossCheck:
      r.slug === "hafs"
        ? "verified_against_tanzil_and_alquran_cloud"
        : "pending_second_independent_source",
    humanReviewSheet: `docs/riwayat-review/${r.slug}.md`,
    publicStatus: r.slug === "hafs" ? "published" : "awaiting_human_review",
  });
}

const manifestPath = path.join(
  process.cwd(),
  "data",
  "riwayat-integrity-manifest.json"
);
writeFileSync(
  manifestPath,
  JSON.stringify(
    {
      version: "2026-12-28",
      source: "https://quranpedia.net/dumps",
      samplePagesChecked: SAMPLE_PAGES,
      riwayat: manifestEntries,
    },
    null,
    2
  ),
  "utf8"
);
console.log(
  `DONE: wrote ${manifestPath} and ${RIWAYAT.length} 30-page review sheets under docs/riwayat-review/`
);

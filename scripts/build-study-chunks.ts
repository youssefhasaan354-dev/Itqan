/**
 * Build Static Study Chunks, Offline Hafs Search Index & 8-Riwaya Bundles
 *
 * Reads ONLY verified local dumps under `data/downloads/`:
 * - `quranpedia/` (version 2026-12-28, SHA-256 verified against live manifest)
 * - `quranenc/arabic_mokhtasar.json` (version 1.0.0, 6,236 ayahs)
 *
 * Outputs:
 * - `public/data/study/catalog.json` (lightweight metadata catalog)
 * - `public/data/search/hafs-index.json` (client-side offline live search index)
 * - `data/generated/study-chunks/books/<bookId>/<surah>.json` (for Supabase Storage `study-chunks` bucket)
 * - `data/generated/study-chunks/riwayat/<slug>/meta.json` + `<surah>.json` + `page-<p>.json`
 * - `data/generated/study-chunks/build-report.json` (exact sizes, coverage, alignment verification)
 *
 * Never edits or generates Quranic or book text. Only strips presentational HTML tags
 * (e.g. <p>, <br>) into clean newline-delimited plain text so no raw HTML ever hits the UI.
 */
import crypto from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { normalizeArabicQuranForSearch } from "../src/lib/quran/search-normalize";

type BookKind =
  "tafsir" | "irab" | "asbab" | "gharib" | "meanings" | "benefits";
type PermissionStatus = "cleared" | "published_owner_decision_pending";

interface BookSpec {
  id: string;
  kind: BookKind;
  sourceFile: string;
  sourceType: "qp-book" | "qp-meanings" | "qp-notes" | "quranenc";
  qpMeaningsBookId?: number;
  titleAr: string;
  authorAr: string;
  eraAr: string | null;
  publisherAr: string;
  editionText: string;
  versionText: string;
  sourceUrl: string;
  attributionAr: string;
  permissionStatus: PermissionStatus;
  sortOrder: number;
}

interface ChunkEntry {
  a: number; // start ayah
  e?: number; // end ayah if grouped range differs from start ayah
  r?: string; // original range label (e.g. "1-3") when present
  t: string; // clean verbatim plain text (HTML markup converted to newlines)
  au?: string; // note author (for tadabbur notes)
  cat?: string; // category label (for tadabbur notes)
  w?: Array<{ word: string; meaning: string }>; // structured word meanings
}

interface CatalogBook {
  id: string;
  kind: BookKind;
  titleAr: string;
  authorAr: string;
  eraAr: string | null;
  publisherAr: string;
  editionText: string;
  versionText: string;
  sourceUrl: string;
  attributionAr: string;
  permissionStatus: PermissionStatus;
  defaultPublished: boolean;
  sortOrder: number;
  ayahCoverageCount: number;
  surahCount: number;
  totalBytes: number;
  totalGzipBytes: number;
  sha256: string;
  chunksBasePath: string;
}

const QP_VERSION = "2026-12-28";
const ROOT = process.cwd();
const QP_DIR = path.join(ROOT, "data", "downloads", "quranpedia");
const QENC_FILE = path.join(
  ROOT,
  "data",
  "downloads",
  "quranenc",
  "arabic_mokhtasar.json"
);
const GEN_DIR = path.join(ROOT, "data", "generated", "study-chunks");
const PUB_STUDY_DIR = path.join(ROOT, "public", "data", "study");
const PUB_SEARCH_DIR = path.join(ROOT, "public", "data", "search");

const BOOK_SPECS: BookSpec[] = [
  // === Tafsir (Classical cleared + Contemporary owner-decision) ===
  {
    id: "al-mokhtasar-quranenc",
    kind: "tafsir",
    sourceFile: QENC_FILE,
    sourceType: "quranenc",
    titleAr: "المختصر في تفسير القرآن الكريم",
    authorAr: "مركز تفسير للدراسات القرآنية",
    eraAr: "معاصر",
    publisherAr: "مركز تفسير للدراسات القرآنية (عبر QuranEnc)",
    editionText: "النسخة المعتمدة على QuranEnc",
    versionText: "1.0.0",
    sourceUrl: "https://quranenc.com/en/browse/arabic_mokhtasar",
    attributionAr:
      "المختصر في تفسير القرآن الكريم — إعداد مركز تفسير للدراسات القرآنية، المصدر: quranenc.com (الإصدار 1.0.0)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 10,
  },
  {
    id: "al-muyassar",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-2012.json.gz"),
    sourceType: "qp-book",
    titleAr: "التفسير الميسر",
    authorAr: "نخبة من العلماء — إشراف مجمع الملك فهد",
    eraAr: "معاصر",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف",
    editionText: "عبر الموسوعة القرآنية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "التفسير الميسر — مجمع الملك فهد لطباعة المصحف الشريف (عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 20,
  },
  {
    id: "saadi",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-3.json.gz"),
    sourceType: "qp-book",
    titleAr: "تيسير الكريم الرحمن",
    authorAr: "عبد الرحمن بن ناصر السعدي",
    eraAr: "ت ١٣٧٦هـ",
    publisherAr: "مؤسسة الرسالة",
    editionText: "الأولى، ١٤٢٠هـ / ٢٠٠٠م",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "تيسير الكريم الرحمن — الشيخ عبد الرحمن السعدي (مؤسسة الرسالة، عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 30,
  },
  {
    id: "jalalayn",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-272.json.gz"),
    sourceType: "qp-book",
    titleAr: "تفسير الجلالين",
    authorAr: "جلال الدين المحلي وجلال الدين السيوطي",
    eraAr: "ت ٨٦٤هـ / ٩١١هـ",
    publisherAr: "دار الحديث — القاهرة",
    editionText: "الأولى",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr: "تفسير الجلالين — تراث إسلامي (عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 40,
  },
  {
    id: "ibn-kathir",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-136.json.gz"),
    sourceType: "qp-book",
    titleAr: "تفسير القرآن العظيم (ابن كثير)",
    authorAr: "الحافظ إسماعيل بن عمر بن كثير",
    eraAr: "ت ٧٧٤هـ",
    publisherAr: "دار طيبة للنشر والتوزيع",
    editionText: "الثانية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "تفسير القرآن العظيم — الحافظ ابن كثير (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 50,
  },
  {
    id: "baghawi",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-2.json.gz"),
    sourceType: "qp-book",
    titleAr: "معالم التنزيل (البغوي)",
    authorAr: "أبو محمد الحسين بن مسعود البغوي",
    eraAr: "ت ٥١٦هـ",
    publisherAr: "دار طيبة للنشر والتوزيع",
    editionText: "الرابعة",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "معالم التنزيل — الإمام البغوي (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 60,
  },
  {
    id: "qurtubi",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-366.json.gz"),
    sourceType: "qp-book",
    titleAr: "الجامع لأحكام القرآن (القرطبي)",
    authorAr: "أبو عبد الله محمد بن أحمد القرطبي",
    eraAr: "ت ٦٧١هـ",
    publisherAr: "دار الكتب المصرية — القاهرة",
    editionText: "الثانية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "الجامع لأحكام القرآن — الإمام القرطبي (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 70,
  },
  {
    id: "ibn-juzayy",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-345.json.gz"),
    sourceType: "qp-book",
    titleAr: "التسهيل لعلوم التنزيل (ابن جزي)",
    authorAr: "محمد بن أحمد بن جزي الكلبي الغرناطي",
    eraAr: "ت ٧٤١هـ",
    publisherAr: "شركة دار الأرقم بن أبي الأرقم — بيروت",
    editionText: "الأولى",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "التسهيل لعلوم التنزيل — ابن جزي الكلبي (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 80,
  },
  {
    id: "aysar-al-tafasir",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-201.json.gz"),
    sourceType: "qp-book",
    titleAr: "أيسر التفاسير لكلام العلي الكبير",
    authorAr: "أبو بكر جابر الجزائري",
    eraAr: "ت ١٤٣٩هـ",
    publisherAr: "مكتبة العلوم والحكم — المدينة المنورة",
    editionText: "الخامسة",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "أيسر التفاسير — الشيخ أبو بكر الجزائري (مكتبة العلوم والحكم، عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 90,
  },
  {
    id: "sharawi",
    kind: "tafsir",
    sourceFile: path.join(QP_DIR, "tafsir-book-18.json.gz"),
    sourceType: "qp-book",
    titleAr: "خواطر الشعراوي (تفسير الشعراوي)",
    authorAr: "محمد متولي الشعراوي",
    eraAr: "ت ١٤١٩هـ",
    publisherAr: "مطابع أخبار اليوم",
    editionText: "عبر الموسوعة القرآنية (تغطية جزئية: ٣٥٩٣ آية)",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "خواطر الشعراوي — الشيخ محمد متولي الشعراوي (مطابع أخبار اليوم، عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 100,
  },

  // === Asbab al-Nuzul ===
  {
    id: "wahidi-asbab",
    kind: "asbab",
    sourceFile: path.join(QP_DIR, "asbab-book-2919.json.gz"),
    sourceType: "qp-book",
    titleAr: "أسباب نزول القرآن",
    authorAr: "أبو الحسن علي بن أحمد الواحدي",
    eraAr: "ت ٤٦٨هـ",
    publisherAr: "تراث إسلامي — عبر الموسوعة القرآنية",
    editionText: "عبر الموسوعة القرآنية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "أسباب نزول القرآن — الإمام الواحدي (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 110,
  },
  {
    id: "al-muharrar-asbab",
    kind: "asbab",
    sourceFile: path.join(QP_DIR, "asbab-book-460.json.gz"),
    sourceType: "qp-book",
    titleAr: "المحرر في أسباب نزول القرآن من خلال الكتب التسعة",
    authorAr: "د. خالد بن سليمان المزيني",
    eraAr: "معاصر",
    publisherAr: "دار ابن الجوزي — الدمام",
    editionText: "الأولى، ١٤٢٧هـ / ٢٠٠٦م",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "المحرر في أسباب نزول القرآن — د. خالد المزيني (دار ابن الجوزي، عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 120,
  },

  // === I'rab ===
  {
    id: "ukbari-irab",
    kind: "irab",
    sourceFile: path.join(QP_DIR, "e3rab-book-309.json.gz"),
    sourceType: "qp-book",
    titleAr: "التبيان في إعراب القرآن",
    authorAr: "أبو البقاء عبد الله بن الحسين العكبري",
    eraAr: "ت ٦١٦هـ",
    publisherAr: "عيسى البابي الحلبي وشركاه",
    editionText: "عبر الموسوعة القرآنية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "التبيان في إعراب القرآن — أبو البقاء العكبري (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 130,
  },
  {
    id: "al-jadwal-irab",
    kind: "irab",
    sourceFile: path.join(QP_DIR, "e3rab-book-1772.json.gz"),
    sourceType: "qp-book",
    titleAr: "الجدول في إعراب القرآن الكريم",
    authorAr: "محمود بن عبد الرحيم صافي",
    eraAr: "معاصر",
    publisherAr: "دار الرشيد (دمشق) — مؤسسة الإيمان (بيروت)",
    editionText: "الثالثة",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "الجدول في إعراب القرآن — محمود صافي (دار الرشيد / مؤسسة الإيمان، عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 140,
  },

  // === Word Meanings / Gharib ===
  {
    id: "al-siraj-meanings",
    kind: "meanings",
    sourceFile: path.join(QP_DIR, "meanings.json.gz"),
    sourceType: "qp-meanings",
    qpMeaningsBookId: 491,
    titleAr: "السراج في بيان غريب القرآن",
    authorAr: "محمد بن عبد العزيز الخضيري",
    eraAr: "معاصر",
    publisherAr: "مكتبة الملك فهد الوطنية — المملكة العربية السعودية",
    editionText: "الأولى، ١٤٢٩هـ / ٢٠٠٨م",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "السراج في بيان غريب القرآن — محمد بن عبد العزيز الخضيري (عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 150,
  },
  {
    id: "kalimat-al-quran",
    kind: "meanings",
    sourceFile: path.join(QP_DIR, "meanings.json.gz"),
    sourceType: "qp-meanings",
    qpMeaningsBookId: 1424,
    titleAr: "كلمات القرآن تفسير وبيان",
    authorAr: "حسنين محمد مخلوف",
    eraAr: "ت ١٤١٠هـ",
    publisherAr: "غير محدد في المصدر — عبر الموسوعة القرآنية",
    editionText: "عبر الموسوعة القرآنية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "كلمات القرآن تفسير وبيان — الشيخ حسنين محمد مخلوف (عبر quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 160,
  },
  {
    id: "sijistani-gharib",
    kind: "gharib",
    sourceFile: path.join(QP_DIR, "tafsir-book-27760.json.gz"),
    sourceType: "qp-book",
    titleAr: "نزهة القلوب في تفسير غريب القرآن",
    authorAr: "أبو بكر محمد بن عزيز السجستاني",
    eraAr: "ت ٣٣٠هـ",
    publisherAr: "تراث إسلامي — عبر الموسوعة القرآنية",
    editionText: "عبر الموسوعة القرآنية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "نزهة القلوب — أبو بكر السجستاني (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 170,
  },
  {
    id: "ibn-al-jawzi-gharib",
    kind: "meanings",
    sourceFile: path.join(QP_DIR, "meanings.json.gz"),
    sourceType: "qp-meanings",
    qpMeaningsBookId: 208,
    titleAr: "تذكرة الأريب في تفسير الغريب",
    authorAr: "أبو الفرج عبد الرحمن بن الجوزي",
    eraAr: "ت ٥٩٧هـ",
    publisherAr: "دار الكتب العلمية — بيروت",
    editionText: "الأولى",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "تذكرة الأريب — ابن الجوزي (تراث إسلامي، عبر quranpedia.net)",
    permissionStatus: "cleared",
    sortOrder: 180,
  },

  // === Tadabbur / Benefits ===
  {
    id: "quranpedia-tadabbur-notes",
    kind: "benefits",
    sourceFile: path.join(QP_DIR, "notes.json.gz"),
    sourceType: "qp-notes",
    titleAr: "الوقفات التدبرية والفوائد",
    authorAr: "مؤلفون متعددون (مجمع عبر الموسوعة القرآنية)",
    eraAr: "متنوع",
    publisherAr: "الموسوعة القرآنية — quranpedia.net",
    editionText: "تجميعة الوقفات التدبرية",
    versionText: QP_VERSION,
    sourceUrl: "https://quranpedia.net/dumps",
    attributionAr:
      "الوقفات التدبرية والفوائد — منسوبة لمؤلفيها عبر الموسوعة القرآنية (quranpedia.net)",
    permissionStatus: "published_owner_decision_pending",
    sortOrder: 190,
  },
];

const RIWAYAT_SPECS = [
  {
    id: 1,
    slug: "hafs",
    nameAr: "حفص عن عاصم",
    shortAr: "حفص",
    fontFile: "/fonts/uthmanic-hafs.woff2",
    fontFamily: "UthmanicHafs",
    layoutMode: "page-15-line" as const,
    layoutNoteAr: "عرض الصفحة ١٥ سطراً (مجمع الملك فهد — V2 1421H)",
    sourceLabelAr: "الموسوعة القرآنية — مطابق لمجمع الملك فهد",
    ayahCountSystem: "كوفي (٦٢٣٦)",
  },
  {
    id: 9,
    slug: "shubah",
    nameAr: "شعبة عن عاصم",
    shortAr: "شعبة",
    fontFile: "/fonts/riwayat/UthmanicShubah-v-3.0.woff2",
    fontFamily: "UthmanicShubahQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — مجمع الملك فهد",
    ayahCountSystem: "كوفي (٦٢٣٦)",
  },
  {
    id: 4,
    slug: "warsh",
    nameAr: "ورش عن نافع",
    shortAr: "ورش",
    fontFile: "/fonts/riwayat/UthmanicWarsh-v-3.0.woff2",
    fontFamily: "UthmanicWarshQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — مجمع الملك فهد",
    ayahCountSystem: "مدني أخير (٦٢١٤)",
  },
  {
    id: 7,
    slug: "qalun",
    nameAr: "قالون عن نافع",
    shortAr: "قالون",
    fontFile: "/fonts/riwayat/UthmanicQaloun-v-3.0.woff2",
    fontFamily: "UthmanicQalounQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — مجمع الملك فهد",
    ayahCountSystem: "مدني أخير (٦٢١٤)",
  },
  {
    id: 6,
    slug: "duri",
    nameAr: "الدوري عن أبي عمرو",
    shortAr: "الدوري",
    fontFile: "/fonts/riwayat/UthmanicDouri_V20.woff2",
    fontFamily: "UthmanicDouriQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — مجمع الملك فهد",
    ayahCountSystem: "بصري (٦٢١٨)",
  },
  {
    id: 10,
    slug: "susi",
    nameAr: "السوسي عن أبي عمرو",
    shortAr: "السوسي",
    fontFile: "/fonts/riwayat/UthmanicSousi-v-3.0.woff2",
    fontFamily: "UthmanicSousiQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — quranpedia.net",
    ayahCountSystem: "بصري (٦٢١٨)",
  },
  {
    id: 5,
    slug: "bazzi",
    nameAr: "البزي عن ابن كثير",
    shortAr: "البزي",
    fontFile: "/fonts/riwayat/UthmanicBazzi-v-3.0.woff2",
    fontFamily: "UthmanicBazziQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — quranpedia.net",
    ayahCountSystem: "مكي (٦٢٢٠)",
  },
  {
    id: 8,
    slug: "qunbul",
    nameAr: "قنبل عن ابن كثير",
    shortAr: "قنبل",
    fontFile: "/fonts/riwayat/UthmanicQumbul1Ver05.otf",
    fontFamily: "UthmanicQumbulQP",
    layoutMode: "flowing" as const,
    layoutNoteAr:
      "عرض نصي انسيابي بالخط العثماني للرواية (لا يتوفر تخطيط ١٥ سطراً موثّق)",
    sourceLabelAr: "الموسوعة القرآنية — quranpedia.net",
    ayahCountSystem: "مكي (٦٢٢٠)",
  },
];

function stripHtmlToPlainText(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function parseAyahRange(
  label: unknown,
  fallbackAyah: number
): {
  from: number;
  to: number;
  raw?: string;
} {
  if (typeof label !== "string" || !label.trim()) {
    return { from: fallbackAyah, to: fallbackAyah };
  }
  const s = label.trim();
  const match = s.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
  if (match) {
    const a = Number(match[1]);
    const b = Number(match[2]);
    if (a >= 1 && b >= a) return { from: a, to: b, raw: `${a}-${b}` };
  }
  const single = s.match(/^(\d+)$/);
  if (single) {
    const a = Number(single[1]);
    if (a >= 1) return { from: a, to: a, raw: `${a}` };
  }
  return { from: fallbackAyah, to: fallbackAyah, raw: s };
}

function readJsonGz<T>(filePath: string): T {
  const buf = readFileSync(filePath);
  return JSON.parse(zlib.gunzipSync(buf).toString("utf8")) as T;
}

function ensureDir(dir: string) {
  mkdirSync(dir, { recursive: true });
}

function main() {
  rmSync(GEN_DIR, { recursive: true, force: true });
  ensureDir(GEN_DIR);
  ensureDir(PUB_STUDY_DIR);
  ensureDir(PUB_SEARCH_DIR);

  // Load canonical Hafs ayah counts per surah from mushafs-1.json.gz
  const hafsDump = readJsonGz<{
    data: {
      surahs: Array<{
        id: number;
        name: string;
        ayahs: Array<{
          number: number;
          page_number: number;
          juz: number;
          hizb: number;
          text: string;
        }>;
      }>;
    };
  }>(path.join(QP_DIR, "mushafs-1.json.gz"));

  const surahNames = new Map<number, string>();
  const canonicalAyahCounts = new Map<number, number>();
  const hafsSearchRows: Array<[number, number, number, string, string]> = [];
  // Tuple: [surah, ayah, page, textUthmani, normalizedSearchText]
  let totalHafsAyahs = 0;

  for (const s of hafsDump.data.surahs) {
    surahNames.set(s.id, s.name);
    canonicalAyahCounts.set(s.id, s.ayahs.length);
    for (const a of s.ayahs) {
      totalHafsAyahs++;
      const norm = normalizeArabicQuranForSearch(a.text);
      hafsSearchRows.push([s.id, a.number, a.page_number, a.text, norm]);
    }
  }
  if (totalHafsAyahs !== 6236) {
    throw new Error(
      `Expected 6236 canonical Hafs ayahs, got ${totalHafsAyahs}`
    );
  }

  // Write offline Hafs live search index (compact JSON array)
  const searchPayload = {
    v: QP_VERSION,
    riwaya: "hafs",
    count: hafsSearchRows.length,
    surahs: hafsDump.data.surahs.map((s) => ({
      n: s.id,
      name: s.name,
      ayahs: s.ayahs.length,
    })),
    rows: hafsSearchRows,
  };
  const searchRaw = JSON.stringify(searchPayload);
  const searchGzip = zlib.gzipSync(searchRaw, { level: 9 });
  writeFileSync(
    path.join(PUB_SEARCH_DIR, "hafs-index.json"),
    searchRaw,
    "utf8"
  );
  console.log(
    `[search-index] hafs-index.json: ${hafsSearchRows.length} ayahs, raw=${(searchRaw.length / 1024).toFixed(0)} KB, gzip=${(searchGzip.length / 1024).toFixed(0)} KB`
  );

  // Cache meanings.json.gz once
  const meaningsCache = readJsonGz<{
    data: Array<{
      surah: number;
      ayah: number;
      meanings: Array<{
        book_info: { id: number };
        words: Array<{ text: string; meaning: string }>;
      }>;
    }>;
  }>(path.join(QP_DIR, "meanings.json.gz"));

  const catalogBooks: CatalogBook[] = [];
  const skippedBooks: Array<{ id: string; reason: string }> = [];

  let grandTotalBytes = 0;
  let grandTotalGzipBytes = 0;

  for (const spec of BOOK_SPECS) {
    if (!existsSync(spec.sourceFile)) {
      skippedBooks.push({
        id: spec.id,
        reason: `Missing file: ${spec.sourceFile}`,
      });
      continue;
    }

    const bySurah = new Map<number, ChunkEntry[]>();
    const coveredAyahs = new Set<string>();

    if (spec.sourceType === "quranenc") {
      const qenc = JSON.parse(readFileSync(spec.sourceFile, "utf8")) as {
        surahs: Record<
          string,
          Array<{ ayah: number; text: string; footnotes?: string }>
        >;
      };
      for (let s = 1; s <= 114; s++) {
        const rows = qenc.surahs[String(s)] ?? [];
        const entries: ChunkEntry[] = [];
        for (const r of rows) {
          const cleanText = stripHtmlToPlainText(r.text);
          if (!cleanText) continue;
          const fn = r.footnotes ? stripHtmlToPlainText(r.footnotes) : "";
          entries.push({
            a: r.ayah,
            t: fn ? `${cleanText}\n\n${fn}` : cleanText,
          });
          coveredAyahs.add(`${s}:${r.ayah}`);
        }
        if (entries.length > 0) bySurah.set(s, entries);
      }
    } else if (spec.sourceType === "qp-book") {
      const dump = readJsonGz<{
        ayahs: Array<{
          surah: number;
          ayah: number;
          content: Array<{ text?: string; ayahs?: string }>;
        }>;
      }>(spec.sourceFile);

      for (const item of dump.ayahs ?? []) {
        const s = Number(item.surah);
        const a = Number(item.ayah);
        const maxA = canonicalAyahCounts.get(s) ?? 0;
        if (s < 1 || s > 114 || a < 1 || a > maxA) continue;
        const blocks = Array.isArray(item.content) ? item.content : [];
        const textParts: string[] = [];
        let rangeFrom = a;
        let rangeTo = a;
        let rangeRaw: string | undefined;

        for (const blk of blocks) {
          const clean = stripHtmlToPlainText(blk.text ?? "");
          if (clean) textParts.push(clean);
          if (blk.ayahs && !rangeRaw) {
            const parsed = parseAyahRange(blk.ayahs, a);
            rangeFrom = parsed.from;
            rangeTo = parsed.to;
            if (parsed.raw && parsed.from !== parsed.to) {
              rangeRaw = parsed.raw;
            }
          }
        }
        const combined = textParts.join("\n\n").trim();
        if (!combined) continue;
        const list = bySurah.get(s) ?? [];
        const entry: ChunkEntry = { a, t: combined };
        if (rangeTo > rangeFrom && rangeRaw) {
          entry.e = rangeTo;
          entry.r = rangeRaw;
        }
        list.push(entry);
        bySurah.set(s, list);
        coveredAyahs.add(`${s}:${a}`);
      }
    } else if (spec.sourceType === "qp-meanings" && spec.qpMeaningsBookId) {
      for (const row of meaningsCache.data) {
        const s = Number(row.surah);
        const a = Number(row.ayah);
        const match = (row.meanings ?? []).find(
          (m) => m.book_info?.id === spec.qpMeaningsBookId
        );
        if (!match || !Array.isArray(match.words) || match.words.length === 0) {
          continue;
        }
        const words = match.words
          .map((w) => ({
            word: stripHtmlToPlainText(w.text ?? ""),
            meaning: stripHtmlToPlainText(w.meaning ?? ""),
          }))
          .filter((w) => w.word && w.meaning);
        if (words.length === 0) continue;
        const list = bySurah.get(s) ?? [];
        list.push({
          a,
          t: words.map((w) => `${w.word}: ${w.meaning}`).join("\n"),
          w: words,
        });
        bySurah.set(s, list);
        coveredAyahs.add(`${s}:${a}`);
      }
    } else if (spec.sourceType === "qp-notes") {
      const notesDump = readJsonGz<{
        data: Array<{
          surah: number;
          ayah: number;
          notes: Array<{
            ar_note?: string;
            author?: string;
            category?: { name?: string };
          }>;
        }>;
      }>(spec.sourceFile);
      for (const row of notesDump.data ?? []) {
        const s = Number(row.surah);
        const a = Number(row.ayah);
        const maxA = canonicalAyahCounts.get(s) ?? 0;
        if (s < 1 || s > 114 || a < 1 || a > maxA) continue;
        const list = bySurah.get(s) ?? [];
        // Keep up to 10 verified concise notes per ayah to stay lightweight & mobile-friendly
        const cleanNotes = (row.notes ?? [])
          .map((n) => ({
            text: stripHtmlToPlainText(n.ar_note ?? ""),
            author: stripHtmlToPlainText(n.author ?? ""),
            cat: stripHtmlToPlainText(n.category?.name ?? ""),
          }))
          .filter((n) => n.text.length >= 6)
          .slice(0, 10);
        if (cleanNotes.length === 0) continue;
        for (const n of cleanNotes) {
          const entry: ChunkEntry = { a, t: n.text };
          if (n.author) entry.au = n.author;
          if (n.cat) entry.cat = n.cat;
          list.push(entry);
        }
        bySurah.set(s, list);
        coveredAyahs.add(`${s}:${a}`);
      }
    }

    if (bySurah.size === 0 || coveredAyahs.size === 0) {
      skippedBooks.push({ id: spec.id, reason: "Zero valid entries parsed" });
      continue;
    }

    const bookOutDir = path.join(GEN_DIR, "books", spec.id);
    ensureDir(bookOutDir);
    const hasher = crypto.createHash("sha256");
    let bookRawBytes = 0;
    let bookGzipBytes = 0;

    for (const [surahNum, rawEntries] of [...bySurah.entries()].sort(
      (x, y) => x[0] - y[0]
    )) {
      rawEntries.sort((x, y) => x.a - y.a);

      // Deduplicate consecutive identical tafsir/irab/asbab blocks into grouped ranges
      // so Quranpedia's repeated per-ayah grouped entries are stored ONCE with exact a..e range.
      let entries: ChunkEntry[] = rawEntries;
      if (spec.sourceType === "qp-book") {
        const merged: ChunkEntry[] = [];
        for (const item of rawEntries) {
          const prev = merged[merged.length - 1];
          const prevEnd = prev?.e ?? prev?.a ?? -1;
          if (prev && item.t === prev.t && item.a <= prevEnd + 1) {
            const newEnd = Math.max(prevEnd, item.e ?? item.a);
            prev.e = newEnd;
            prev.r = newEnd > prev.a ? `${prev.a}-${newEnd}` : undefined;
          } else {
            merged.push({ ...item });
          }
        }
        entries = merged;
      }

      const chunkJson = JSON.stringify({
        b: spec.id,
        s: surahNum,
        v: spec.versionText,
        items: entries,
      });
      const buf = Buffer.from(chunkJson, "utf8");
      const gz = zlib.gzipSync(buf, { level: 9 });
      writeFileSync(path.join(bookOutDir, `${surahNum}.json`), buf);
      hasher.update(buf);
      bookRawBytes += buf.length;
      bookGzipBytes += gz.length;
    }

    grandTotalBytes += bookRawBytes;
    grandTotalGzipBytes += bookGzipBytes;

    catalogBooks.push({
      id: spec.id,
      kind: spec.kind,
      titleAr: spec.titleAr,
      authorAr: spec.authorAr,
      eraAr: spec.eraAr,
      publisherAr: spec.publisherAr,
      editionText: spec.editionText,
      versionText: spec.versionText,
      sourceUrl: spec.sourceUrl,
      attributionAr: spec.attributionAr,
      permissionStatus: spec.permissionStatus,
      defaultPublished: true, // OWNER DECISION: all verified books published by default
      sortOrder: spec.sortOrder,
      ayahCoverageCount: coveredAyahs.size,
      surahCount: bySurah.size,
      totalBytes: bookRawBytes,
      totalGzipBytes: bookGzipBytes,
      sha256: hasher.digest("hex"),
      chunksBasePath: `books/${spec.id}`,
    });

    console.log(
      `[book] ${spec.id.padEnd(26)} | ${spec.kind.padEnd(8)} | ayahs=${String(coveredAyahs.size).padStart(4)} | surahs=${String(bySurah.size).padStart(3)} | raw=${(bookRawBytes / 1024).toFixed(0).padStart(6)} KB | gz=${(bookGzipBytes / 1024).toFixed(0).padStart(5)} KB | ${spec.permissionStatus}`
    );
  }

  // Build 8-riwaya per-page JSON bundles + Hafs mapping verification
  const riwayatCatalog = [];
  let totalRiwayatRaw = 0;
  let totalRiwayatGz = 0;

  for (const rSpec of RIWAYAT_SPECS) {
    const file = path.join(QP_DIR, `mushafs-${rSpec.id}.json.gz`);
    if (!existsSync(file)) continue;
    const dump = readJsonGz<{
      data: {
        name: string;
        description?: string;
        bismillah?: string;
        surahs: Array<{
          id: number;
          name: string;
          ayahs: Array<{
            number: number;
            page_number: number;
            juz: number;
            hizb: number;
            text: string;
            number_in_hafs?: number[];
          }>;
        }>;
      };
    }>(file);

    const pages = new Map<
      number,
      Array<{
        s: number;
        sn: string;
        a: number;
        h: number[];
        j: number;
        hz: number;
        t: string;
      }>
    >();
    let totalAyahs = 0;
    let mappedAyahs = 0;
    let unmappedAyahs = 0;
    const diffSamples: Array<{
      surah: number;
      riwayaAyah: number;
      hafsAyahs: number[];
    }> = [];

    for (const s of dump.data.surahs) {
      for (const a of s.ayahs) {
        totalAyahs++;
        const hafsNums =
          Array.isArray(a.number_in_hafs) && a.number_in_hafs.length > 0
            ? a.number_in_hafs
                .map(Number)
                .filter((n) => Number.isFinite(n) && n >= 1)
            : rSpec.slug === "hafs"
              ? [a.number]
              : [];
        if (hafsNums.length > 0) mappedAyahs++;
        else unmappedAyahs++;
        if (
          diffSamples.length < 5 &&
          (hafsNums.length !== 1 || hafsNums[0] !== a.number)
        ) {
          diffSamples.push({
            surah: s.id,
            riwayaAyah: a.number,
            hafsAyahs: hafsNums,
          });
        }
        const p = a.page_number || 1;
        const arr = pages.get(p) ?? [];
        arr.push({
          s: s.id,
          sn: s.name,
          a: a.number,
          h: hafsNums,
          j: a.juz || 1,
          hz: a.hizb || 1,
          t: a.text,
        });
        pages.set(p, arr);
      }
    }

    const rDir = path.join(GEN_DIR, "riwayat", rSpec.slug);
    ensureDir(rDir);
    let rRaw = 0;
    let rGz = 0;
    for (const [p, rows] of [...pages.entries()].sort((x, y) => x[0] - y[0])) {
      const json = JSON.stringify({
        r: rSpec.slug,
        p,
        rows,
      });
      const buf = Buffer.from(json, "utf8");
      const gz = zlib.gzipSync(buf, { level: 9 });
      writeFileSync(path.join(rDir, `p-${p}.json`), buf);
      rRaw += buf.length;
      rGz += gz.length;
    }

    totalRiwayatRaw += rRaw;
    totalRiwayatGz += rGz;

    // Also save compact full-riwaya offline pack file for one-tap offline download
    const allPagesPayload = JSON.stringify({
      r: rSpec.slug,
      nameAr: rSpec.nameAr,
      v: QP_VERSION,
      pagesCount: pages.size,
      totalAyahs,
      pages: [...pages.entries()]
        .sort((x, y) => x[0] - y[0])
        .map(([p, rows]) => ({ p, rows })),
    });
    const fullBuf = Buffer.from(allPagesPayload, "utf8");
    const fullGz = zlib.gzipSync(fullBuf, { level: 9 });
    writeFileSync(path.join(rDir, "full.json"), fullBuf);

    const meta = {
      slug: rSpec.slug,
      qpMushafId: rSpec.id,
      nameAr: rSpec.nameAr,
      shortAr: rSpec.shortAr,
      fontFile: rSpec.fontFile,
      fontFamily: rSpec.fontFamily,
      layoutMode: rSpec.layoutMode,
      layoutNoteAr: rSpec.layoutNoteAr,
      sourceLabelAr: rSpec.sourceLabelAr,
      ayahCountSystem: rSpec.ayahCountSystem,
      pagesCount: pages.size,
      totalAyahs,
      mappedAyahs,
      unmappedAyahs,
      diffSamples,
      fullBytes: fullBuf.length,
      fullGzipBytes: fullGz.length,
      pagesRawBytes: rRaw,
      pagesGzipBytes: rGz,
      hasVerifiedAudio: rSpec.slug === "hafs",
    };
    writeFileSync(path.join(rDir, "meta.json"), JSON.stringify(meta, null, 2));
    riwayatCatalog.push(meta);

    console.log(
      `[riwaya] ${rSpec.slug.padEnd(8)} | ayahs=${totalAyahs} | mapped=${mappedAyahs} | unmapped=${unmappedAyahs} | pages=${pages.size} | fullRaw=${(fullBuf.length / 1024).toFixed(0)} KB | fullGz=${(fullGz.length / 1024).toFixed(0)} KB`
    );
  }

  const catalogPayload = {
    version: QP_VERSION,
    quranencVersion: "1.0.0",
    storageBucket: "study-chunks",
    books: catalogBooks,
    riwayat: riwayatCatalog,
    skippedBooks,
    stats: {
      booksCount: catalogBooks.length,
      booksRawMb: Number((grandTotalBytes / (1024 * 1024)).toFixed(2)),
      booksGzipMb: Number((grandTotalGzipBytes / (1024 * 1024)).toFixed(2)),
      riwayatCount: riwayatCatalog.length,
      riwayatRawMb: Number((totalRiwayatRaw / (1024 * 1024)).toFixed(2)),
      riwayatGzipMb: Number((totalRiwayatGz / (1024 * 1024)).toFixed(2)),
      searchIndexRawKb: Number((searchRaw.length / 1024).toFixed(1)),
      searchIndexGzipKb: Number((searchGzip.length / 1024).toFixed(1)),
    },
  };

  writeFileSync(
    path.join(PUB_STUDY_DIR, "catalog.json"),
    JSON.stringify(catalogPayload, null, 2),
    "utf8"
  );
  writeFileSync(
    path.join(GEN_DIR, "build-report.json"),
    JSON.stringify(catalogPayload, null, 2),
    "utf8"
  );

  console.log("==================================================");
  console.log(
    `TOTAL BOOKS (${catalogBooks.length}): raw=${catalogPayload.stats.booksRawMb} MB, gzip=${catalogPayload.stats.booksGzipMb} MB`
  );
  console.log(
    `TOTAL RIWAYAT (${riwayatCatalog.length}): raw=${catalogPayload.stats.riwayatRawMb} MB, gzip=${catalogPayload.stats.riwayatGzipMb} MB`
  );
  console.log(
    `SEARCH INDEX: raw=${catalogPayload.stats.searchIndexRawKb} KB, gzip=${catalogPayload.stats.searchIndexGzipKb} KB`
  );
  if (skippedBooks.length > 0) {
    console.log("SKIPPED:", skippedBooks);
  }
}

main();

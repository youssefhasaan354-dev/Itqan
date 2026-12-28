/**
 * Verified External Mushaf PDF Downloads Catalog
 *
 * Every single URL and file size below was verified directly via HTTP 200 /
 * Archive.org Metadata API on 2026-12-28. No PDFs are hosted on our servers.
 */

export interface VerifiedPdfDownload {
  id: string;
  riwayaSlug: string;
  riwayaAr: string;
  titleAr: string;
  publisherAr: string;
  editionNoteAr: string;
  fileName: string;
  sizeMb: string;
  pageUrl: string;
  directPdfUrl: string;
  verifiedAt: string;
}

export const OFFICIAL_KFGQPC_PORTAL_URL = "https://qurancomplex.gov.sa/";

export const VERIFIED_MUSHAF_PDFS: VerifiedPdfDownload[] = [
  {
    id: "hafs-madinah-1441-green",
    riwayaSlug: "hafs",
    riwayaAr: "حفص عن عاصم",
    titleAr: "مصحف المدينة النبوية — الحجم العادي الأخضر",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "طبعة ١٤٤١هـ — نسخة خفيفة مناسبة للهواتف",
    fileName: "MushafMadinaHafsGreen1441.pdf",
    sizeMb: "62.0 MB",
    pageUrl: "https://archive.org/details/MushafMadinaHafsGreen1441",
    directPdfUrl:
      "https://archive.org/download/MushafMadinaHafsGreen1441/MushafMadinaHafsGreen1441.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "hafs-madinah-1440-wasat",
    riwayaSlug: "hafs",
    riwayaAr: "حفص عن عاصم",
    titleAr: "مصحف المدينة النبوية — الحجم الوسط (الجودة الأصلية)",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "طبعة ١٤٤٠هـ — جودة طباعية عالية",
    fileName: "مصحف المدينة النبوية 1440- الحجم الوسط- جودة عالية.pdf",
    sizeMb: "521.4 MB",
    pageUrl: "https://archive.org/details/1440_2020HQ",
    directPdfUrl:
      "https://archive.org/download/1440_2020HQ/%D9%85%D8%B5%D8%AD%D9%81%20%D8%A7%D9%84%D9%85%D8%AF%D9%8A%D9%86%D8%A9%20%D8%A7%D9%84%D9%86%D8%A8%D9%88%D9%8A%D8%A9%201440-%20%D8%A7%D9%84%D8%AD%D8%AC%D9%85%20%D8%A7%D9%84%D9%88%D8%B3%D8%B7-%20%D8%AC%D9%88%D8%AF%D8%A9%20%D8%B9%D8%A7%D9%84%D9%8A%D8%A9.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "hafs-madinah-1440-jawami",
    riwayaSlug: "hafs",
    riwayaAr: "حفص عن عاصم",
    titleAr: "مصحف المدينة النبوية — مقاس الجوامعي",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "طبعة ١٤٤٠هـ — مقاس كبير",
    fileName: "مصحف المدينة النبوية 1440- مقاس الجوامعي- الجودة الأصلية.pdf",
    sizeMb: "465.0 MB",
    pageUrl: "https://archive.org/details/1440_20201011",
    directPdfUrl:
      "https://archive.org/download/1440_20201011/%D9%85%D8%B5%D8%AD%D9%81%20%D8%A7%D9%84%D9%85%D8%AF%D9%8A%D9%86%D8%A9%20%D8%A7%D9%84%D9%86%D8%A8%D9%88%D9%8A%D8%A9%201440-%20%D9%85%D9%82%D8%A7%D8%B3%20%D8%A7%D9%84%D8%AC%D9%88%D8%A7%D9%85%D8%B9%D9%8A-%20%D8%A7%D9%84%D8%AC%D9%88%D8%AF%D8%A9%20%D8%A7%D9%84%D8%A3%D8%B5%D9%84%D9%8A%D8%A9.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "hafs-madinah-night",
    riwayaSlug: "hafs",
    riwayaAr: "حفص عن عاصم",
    titleAr: "مصحف المدينة النبوية — النسخة الليلية",
    publisherAr: "Archive.org (مبني على طبعة مجمع الملك فهد)",
    editionNoteAr: "مناسب للقراءة الليلية المريحة للعين",
    fileName: "Quran_Madinah_night_text.pdf",
    sizeMb: "55.1 MB",
    pageUrl: "https://archive.org/details/quran-madinah-night",
    directPdfUrl:
      "https://archive.org/download/quran-madinah-night/Quran_Madinah_night_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "shubah-kfgqpc",
    riwayaSlug: "shubah",
    riwayaAr: "شعبة عن عاصم",
    titleAr: "مصحف شعبة عن عاصم",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "نسخة نصية مدمجة خفيفة (٣١.٦ م.ب) + نسخة عالية الدقة",
    fileName: "مصحف شعبة_text.pdf",
    sizeMb: "31.6 MB",
    pageUrl: "https://archive.org/details/quran-shuba",
    directPdfUrl:
      "https://archive.org/download/quran-shuba/%D9%85%D8%B5%D8%AD%D9%81%20%D8%B4%D8%B9%D8%A8%D8%A9_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "warsh-madinah",
    riwayaSlug: "warsh",
    riwayaAr: "ورش عن نافع",
    titleAr: "مصحف المدينة النبوية برواية ورش عن نافع",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "نسخة مصورة واضحة",
    fileName: "WARSH__MADINAH.pdf",
    sizeMb: "146.0 MB",
    pageUrl: "https://archive.org/details/WARSHMADINAHE",
    directPdfUrl:
      "https://archive.org/download/WARSHMADINAHE/WARSH__MADINAH.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "warsh-azraq",
    riwayaSlug: "warsh",
    riwayaAr: "ورش عن نافع",
    titleAr: "مصحف رواية ورش من طريق الأزرق (نسخة خفيفة)",
    publisherAr: "Archive.org",
    editionNoteAr: "نسخة خفيفة ٤٢ م.ب مناسبة للهواتف",
    fileName: "مصحف رواية ورش عن نافع من طريق الأزرق_text.pdf",
    sizeMb: "42.0 MB",
    pageUrl: "https://archive.org/details/20210609_20210609_0541",
    directPdfUrl:
      "https://archive.org/download/20210609_20210609_0541/%D9%85%D8%B5%D8%AD%D9%81%20%D8%B1%D9%88%D8%A7%D9%8A%D8%A9%20%D9%88%D8%B1%D8%B4%20%D8%B9%D9%86%20%D9%86%D8%A7%D9%81%D8%B9%20%D9%85%D9%86%20%D8%B7%D8%B1%D9%8A%D9%82%20%D8%A7%D9%84%D8%A3%D8%B2%D8%B1%D9%82_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "qalun-kfgqpc",
    riwayaSlug: "qalun",
    riwayaAr: "قالون عن نافع",
    titleAr: "مصحف قالون عن نافع",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "نسخة خفيفة ٣٣.١ م.ب",
    fileName: "مصحف قالون_text.pdf",
    sizeMb: "33.1 MB",
    pageUrl: "https://archive.org/details/quran-qalon",
    directPdfUrl:
      "https://archive.org/download/quran-qalon/%D9%85%D8%B5%D8%AD%D9%81%20%D9%82%D8%A7%D9%84%D9%88%D9%86_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "duri-kfgqpc",
    riwayaSlug: "duri",
    riwayaAr: "الدوري عن أبي عمرو",
    titleAr: "مصحف الدوري عن أبي عمرو البصري",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "نسخة خفيفة ٣١.٢ م.ب",
    fileName: "مصحف الدوري_text.pdf",
    sizeMb: "31.2 MB",
    pageUrl: "https://archive.org/details/quran-dury",
    directPdfUrl:
      "https://archive.org/download/quran-dury/%D9%85%D8%B5%D8%AD%D9%81%20%D8%A7%D9%84%D8%AF%D9%88%D8%B1%D9%8A_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "susi-kfgqpc",
    riwayaSlug: "susi",
    riwayaAr: "السوسي عن أبي عمرو",
    titleAr: "مصحف السوسي عن أبي عمرو البصري",
    publisherAr: "مجمع الملك فهد لطباعة المصحف الشريف (عبر Archive.org)",
    editionNoteAr: "نسخة خفيفة ٣٢.٧ م.ب",
    fileName: "مصحف السوسي_text.pdf",
    sizeMb: "32.7 MB",
    pageUrl: "https://archive.org/details/quran-mushaf-alsusy",
    directPdfUrl:
      "https://archive.org/download/quran-mushaf-alsusy/%D9%85%D8%B5%D8%AD%D9%81%20%D8%A7%D9%84%D8%B3%D9%88%D8%B3%D9%8A_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "bazzi-ibn-kathir",
    riwayaSlug: "bazzi",
    riwayaAr: "البزي عن ابن كثير",
    titleAr: "مصحف البزي عن ابن كثير (منفرد)",
    publisherAr: "Archive.org",
    editionNoteAr: "نسخة خفيفة ٤٣.٥ م.ب",
    fileName: "مصحف البزي عن ابن كثير_text.pdf",
    sizeMb: "43.5 MB",
    pageUrl: "https://archive.org/details/20210609_1881",
    directPdfUrl:
      "https://archive.org/download/20210609_1881/%D9%85%D8%B5%D8%AD%D9%81%20%D8%A7%D9%84%D8%A8%D8%B2%D9%8A%20%D8%B9%D9%86%20%D8%A7%D8%A8%D9%86%20%D9%83%D8%AB%D9%8A%D8%B1_text.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "bazzi-qunbul-hamesh",
    riwayaSlug: "qunbul",
    riwayaAr: "البزي وبالهامش قنبل",
    titleAr: "القرآن الكريم برواية البزي عن ابن كثير وبالهامش قنبل",
    publisherAr: "Archive.org",
    editionNoteAr: "يغطي رواية قنبل في الهامش",
    fileName: "رواية البزي عن ابن كثير وبالهامش رواية قنبل.pdf",
    sizeMb: "95.7 MB",
    pageUrl: "https://archive.org/details/20230202_20230202_1128",
    directPdfUrl:
      "https://archive.org/download/20230202_20230202_1128/%D8%B1%D9%88%D8%A7%D9%8A%D8%A9%20%D8%A7%D9%84%D8%A8%D8%B2%D9%8A%20%D8%B9%D9%86%20%D8%A7%D8%A8%D9%86%20%D9%83%D8%AB%D9%8A%D8%B1%20%D9%88%D8%A8%D8%A7%D9%84%D9%87%D8%A7%D9%85%D8%B4%20%D8%B1%D9%88%D8%A7%D9%8A%D8%A9%20%D9%82%D9%86%D8%A8%D9%84.pdf",
    verifiedAt: "2026-12-28",
  },
  {
    id: "qiraat-four-color-coded",
    riwayaSlug: "multi",
    riwayaAr: "مصحف القراءات (حفص · ورش · قالون · الدوري)",
    titleAr: "مصحف القراءات بالترميز اللوني",
    publisherAr: "Archive.org",
    editionNoteAr: "نسخة نصية ١٥٣.١ م.ب تجمع ٤ روايات بالترميز اللوني",
    fileName: "Quran_Qraat-trm_text.pdf",
    sizeMb: "153.1 MB",
    pageUrl: "https://archive.org/details/Quran_Qraat-Trm",
    directPdfUrl:
      "https://archive.org/download/Quran_Qraat-Trm/Quran_Qraat-trm_text.pdf",
    verifiedAt: "2026-12-28",
  },
];

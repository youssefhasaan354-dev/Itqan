import "server-only";

import { unstable_cache } from "next/cache";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { CANONICAL_JUZ_COUNT } from "./canonical";
import {
  buildMadaniPageLines,
  clampMushafPage,
  findActiveSegmentRange,
  parseAudioSegments,
  parseWordsMeta,
  stripArabicDiacriticsForSearch,
  type AudioSegmentEntry,
  type LayoutLineRecord,
  type MadaniLineSlot,
  type MushafAyahRecord,
  type MushafHizbStart,
  type MushafJuzStart,
  type MushafReciterInfo,
  type MushafSurahMeta,
  type MushafUserState,
  type MushafWordToken,
  type PublishedEditionOption,
  type PublishedRiwayaOption,
} from "./mushaf-helpers";
import { MADANI_PRINTED_LAYOUT_PROVENANCE } from "./canonical";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export {
  buildMadaniPageLines,
  clampMushafPage,
  findActiveSegmentRange,
  parseAudioSegments,
  parseWordsMeta,
  stripArabicDiacriticsForSearch,
  type AudioSegmentEntry,
  type LayoutLineRecord,
  type MadaniLineSlot,
  type MushafAyahRecord,
  type MushafHizbStart,
  type MushafJuzStart,
  type MushafReciterInfo,
  type MushafSurahMeta,
  type MushafUserState,
  type MushafWordToken,
  type PublishedEditionOption,
  type PublishedRiwayaOption,
};

export const BUILTIN_HAFS_RIWAYA: PublishedRiwayaOption = {
  id: "builtin-hafs",
  slug: "hafs-default",
  nameAr: "حفص عن عاصم (المصحف الافتراضي)",
  imamAr: "عاصم بن أبي النجود الكوفي",
  rawiAr: "حفص بن سليمان",
  isBuiltInDefault: true,
};

export const BUILTIN_HAFS_EDITION: PublishedEditionOption = {
  id: "builtin-hafs-edition",
  riwayaId: "builtin-hafs",
  riwayaSlug: "hafs-default",
  slug: "hafs-default",
  nameAr: "مصحف المدينة النبوية (١٤٢١هـ — ١٥ سطراً)",
  layoutSource: MADANI_PRINTED_LAYOUT_PROVENANCE,
  pagesCount: 604,
  linesPerPage: 15,
  scriptFontAsset: "uthmanic-hafs",
  fontUrl: "/fonts/uthmanic-hafs.woff2",
  fontLicenseText: "KFGQPC Uthmanic Hafs (المعتمد لطبعة المدينة ١٤٢١هـ)",
  isDefault: true,
  displayOrder: 0,
  cacheVersion: 1,
  verifiedBy: "فريق التحقق التلقائي (Quranpedia + Tanzil CC BY 3.0)",
  verifiedAt: null,
  manifestChecksum: null,
  isBuiltInDefault: true,
};

export function buildMushafFontUrl(
  storagePath: string | null | undefined
): string | null {
  if (!storagePath) return null;
  const supaUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL;
  if (!supaUrl) return null;
  const cleanBase = supaUrl.replace(/\/+$/, "");
  const cleanPath = storagePath.replace(/^\/+/, "");
  return `${cleanBase}/storage/v1/object/public/mushaf-fonts/${cleanPath}`;
}

/**
 * Resolves the public base URL for KFGQPC V2 (1421H) per-page WOFF2 fonts (`p1..p604.woff2`).
 * Prefers `NEXT_PUBLIC_MUSHAF_PAGE_FONT_BASE_URL` when explicitly configured, otherwise
 * serves unmodified files from the public Supabase Storage bucket `mushaf-fonts/qpc-v2-1421h`.
 * Never uses `fs.existsSync` on `public/` (unreliable on Vercel serverless).
 */
export function getHafsPageFontBaseUrl(): string | null {
  const configured = process.env.NEXT_PUBLIC_MUSHAF_PAGE_FONT_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return buildMushafFontUrl("qpc-v2-1421h");
}

async function fetchAllAyahSearchRows(
  admin: ReturnType<typeof createSupabaseAdminClient>
): Promise<
  Array<{
    id: number;
    surah_number: number;
    ayah_number: number;
    verse_key: string;
    juz: number;
    hizb: number;
    page: number;
    text_uthmani: string;
    text_imlaei_simple: string;
  }>
> {
  const pageRanges: Array<[number, number]> = [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
    [3000, 3999],
    [4000, 4999],
    [5000, 5999],
    [6000, 6999],
  ];
  const batches = await Promise.all(
    pageRanges.map(([from, to]) =>
      admin
        .from("ayahs")
        .select(
          "id, surah_number, ayah_number, verse_key, juz, hizb, page, text_uthmani, text_imlaei_simple"
        )
        .order("id", { ascending: true })
        .range(from, to)
    )
  );

  return batches.flatMap((b) => b.data ?? []);
}

const getCachedMushafCatalogData = unstable_cache(
  async (): Promise<{
    surahs: MushafSurahMeta[];
    juzStarts: MushafJuzStart[];
    hizbStarts: MushafHizbStart[];
    bismillahText: string;
    reciters: MushafReciterInfo[];
  }> => {
    const admin = createSupabaseAdminClient();
    const [surahsRes, allAyahs, basmalahRes, recitersRes] = await Promise.all([
      admin
        .from("surahs")
        .select(
          "number, name_ar, name_uthmani, revelation_place, ayah_count, bismillah_pre, page_start, page_end"
        )
        .order("number", { ascending: true }),
      fetchAllAyahSearchRows(admin),
      admin
        .from("ayahs")
        .select("text_uthmani")
        .eq("verse_key", "1:1")
        .maybeSingle(),
      admin
        .from("reciters")
        .select("id, slug, name_ar, style_ar, supports_word_sync")
        .eq("is_active", true)
        .order("sort_order", { ascending: true }),
    ]);

    if (surahsRes.error || !surahsRes.data || surahsRes.data.length === 0) {
      throw new Error(
        `Failed loading surahs for Mushaf catalog: ${surahsRes.error?.message ?? "0 rows"}`
      );
    }

    const surahs: MushafSurahMeta[] = surahsRes.data.map((s) => ({
      number: s.number,
      nameAr: s.name_ar,
      nameUthmani: s.name_uthmani,
      revelationPlace: s.revelation_place,
      ayahCount: s.ayah_count,
      bismillahPre: s.bismillah_pre,
      pageStart: s.page_start,
      pageEnd: s.page_end,
    }));

    const seenJuz = new Set<number>();
    const juzStarts: MushafJuzStart[] = [];
    const seenHizb = new Set<number>();
    const hizbStarts: MushafHizbStart[] = [];
    for (const row of allAyahs) {
      if (!seenJuz.has(row.juz)) {
        seenJuz.add(row.juz);
        juzStarts.push({
          juz: row.juz,
          page: row.page,
          surahNumber: row.surah_number,
          ayahNumber: row.ayah_number,
          verseKey: row.verse_key,
        });
      }
      if (row.hizb >= 1 && row.hizb <= 60 && !seenHizb.has(row.hizb)) {
        seenHizb.add(row.hizb);
        hizbStarts.push({
          hizb: row.hizb,
          page: row.page,
          surahNumber: row.surah_number,
          ayahNumber: row.ayah_number,
          verseKey: row.verse_key,
        });
      }
      if (seenJuz.size === CANONICAL_JUZ_COUNT && seenHizb.size === 60) {
        break;
      }
    }

    const reciters: MushafReciterInfo[] = (recitersRes.data ?? []).map((r) => ({
      id: r.id,
      slug: r.slug,
      nameAr: r.name_ar,
      styleAr: r.style_ar,
      supportsWordSync: r.supports_word_sync,
      setId: null,
      granularity: "ayah_files",
      coveredSurahsCount: 114,
      offlineAllowed: false,
      displayOrder: 0,
      cacheVersion: 1,
    }));

    return {
      surahs,
      juzStarts,
      hizbStarts,
      bismillahText: basmalahRes.data?.text_uthmani ?? "",
      reciters,
    };
  },
  ["mushaf-catalog-v4"],
  { revalidate: 86400 }
);

export async function getPublishedMultiRiwayaCatalog(): Promise<{
  riwayat: PublishedRiwayaOption[];
  editions: PublishedEditionOption[];
  recitersByRiwayaSlug: Record<string, MushafReciterInfo[]>;
}> {
  const catalog = await getMushafCatalogData();
  const baseRiwayat: PublishedRiwayaOption[] = [BUILTIN_HAFS_RIWAYA];
  const baseEditions: PublishedEditionOption[] = [BUILTIN_HAFS_EDITION];
  const recitersByRiwayaSlug: Record<string, MushafReciterInfo[]> = {
    "hafs-default": [...catalog.reciters],
  };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return {
        riwayat: baseRiwayat,
        editions: baseEditions,
        recitersByRiwayaSlug,
      };
    }

    const [riwRes, edRes, setsRes, recRes, covRes] = await Promise.all([
      supabase
        .from("riwayat")
        .select("id, slug, name_ar, imam_ar, rawi_ar")
        .eq("status", "published")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true }),
      supabase
        .from("mushaf_editions")
        .select(
          "id, riwaya_id, slug, name_ar, layout_source, pages_count, lines_per_page, script_font_asset, font_storage_path, font_license_text, is_default, display_order, cache_version, verified_by, verified_at, manifest_checksum"
        )
        .eq("status", "published")
        .is("deleted_at", null)
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("recitation_sets")
        .select(
          "id, reciter_id, riwaya_id, title_ar, style, granularity, offline_allowed, display_order, cache_version"
        )
        .eq("status", "published")
        .is("deleted_at", null)
        .order("display_order", { ascending: true }),
      supabase
        .from("reciters")
        .select("id, slug, name_ar, style_ar, supports_word_sync")
        .eq("is_active", true)
        .eq("status", "published")
        .is("deleted_at", null),
      supabase
        .from("recitation_set_coverage_view")
        .select("set_id, complete_surahs_count"),
    ]);

    const riwayaSlugById = new Map<string, string>();
    for (const r of riwRes.data ?? []) {
      riwayaSlugById.set(r.id, r.slug);
      baseRiwayat.push({
        id: r.id,
        slug: r.slug,
        nameAr: r.name_ar,
        imamAr: r.imam_ar,
        rawiAr: r.rawi_ar,
        isBuiltInDefault: false,
      });
      if (!recitersByRiwayaSlug[r.slug]) {
        recitersByRiwayaSlug[r.slug] = [];
      }
    }

    for (const e of edRes.data ?? []) {
      const rSlug = riwayaSlugById.get(e.riwaya_id);
      if (!rSlug) continue;
      baseEditions.push({
        id: e.id,
        riwayaId: e.riwaya_id,
        riwayaSlug: rSlug,
        slug: e.slug,
        nameAr: e.name_ar,
        layoutSource: e.layout_source,
        pagesCount: e.pages_count,
        linesPerPage: e.lines_per_page,
        scriptFontAsset: e.script_font_asset,
        fontUrl:
          e.script_font_asset === "custom-font"
            ? buildMushafFontUrl(e.font_storage_path)
            : e.script_font_asset === "uthmanic-hafs"
              ? "/fonts/uthmanic-hafs.woff2"
              : null,
        fontLicenseText: e.font_license_text ?? "",
        isDefault: e.is_default === true,
        displayOrder: e.display_order ?? 0,
        cacheVersion: e.cache_version ?? 1,
        verifiedBy: e.verified_by ?? null,
        verifiedAt: e.verified_at ?? null,
        manifestChecksum: e.manifest_checksum ?? null,
        isBuiltInDefault: false,
      });
    }

    const recMap = new Map((recRes.data ?? []).map((r) => [r.id, r]));
    const coverageCountBySetId = new Map<string, number>();
    for (const cov of covRes.data ?? []) {
      coverageCountBySetId.set(cov.set_id, cov.complete_surahs_count);
    }

    for (const s of setsRes.data ?? []) {
      const rSlug = riwayaSlugById.get(s.riwaya_id);
      const rec = recMap.get(s.reciter_id);
      if (!rSlug || !rec) continue;
      const list = recitersByRiwayaSlug[rSlug] ?? [];
      list.push({
        id: rec.id,
        slug: rec.slug,
        nameAr: rec.name_ar,
        styleAr: `${rec.style_ar} · ${s.title_ar}`,
        supportsWordSync: rec.supports_word_sync,
        setId: s.id,
        granularity:
          s.granularity === "surah_files" ? "surah_files" : "ayah_files",
        coveredSurahsCount: coverageCountBySetId.get(s.id) ?? 0,
        offlineAllowed: s.offline_allowed === true,
        displayOrder: s.display_order ?? 0,
        cacheVersion: s.cache_version ?? 1,
      });
      recitersByRiwayaSlug[rSlug] = list;
    }
  } catch (err) {
    console.error("[mushaf] getPublishedMultiRiwayaCatalog error:", err);
  }

  return {
    riwayat: baseRiwayat,
    editions: baseEditions,
    recitersByRiwayaSlug,
  };
}

export async function getMushafCatalogData(): Promise<{
  surahs: MushafSurahMeta[];
  juzStarts: MushafJuzStart[];
  hizbStarts: MushafHizbStart[];
  bismillahText: string;
  reciters: MushafReciterInfo[];
  hasPublishedTafsir: boolean;
  loadError: string | null;
}> {
  try {
    const data = await getCachedMushafCatalogData();
    let hasPublishedTafsir = false;
    try {
      const supabase = await createSupabaseServerClient();
      if (supabase) {
        const { data: tafsirTrack } = await supabase
          .from("tracks")
          .select("id")
          .eq("slug", "tafseer-muyassar")
          .eq("status", "published")
          .is("deleted_at", null)
          .maybeSingle();
        hasPublishedTafsir = Boolean(tafsirTrack);
      }
    } catch {
      hasPublishedTafsir = false;
    }
    return { ...data, hasPublishedTafsir, loadError: null };
  } catch (err) {
    console.error("[mushaf] getMushafCatalogData error:", err);
    return {
      surahs: [],
      juzStarts: [],
      hizbStarts: [],
      bismillahText: "",
      reciters: [],
      hasPublishedTafsir: false,
      loadError: "تعذر الاتصال بقاعدة البيانات لتحميل فهرس المصحف الشريف.",
    };
  }
}

export interface MushafSearchIndexItem {
  id: number;
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
  page: number;
  normalizedSearch: string;
}

const getCachedMushafSearchIndex = unstable_cache(
  async (): Promise<MushafSearchIndexItem[]> => {
    const admin = createSupabaseAdminClient();
    const rows = await fetchAllAyahSearchRows(admin);
    if (rows.length === 0) {
      throw new Error("Search index returned 0 ayah rows");
    }
    return rows.map((row) => ({
      id: row.id,
      surahNumber: row.surah_number,
      ayahNumber: row.ayah_number,
      verseKey: row.verse_key,
      page: row.page,
      normalizedSearch: stripArabicDiacriticsForSearch(row.text_imlaei_simple),
    }));
  },
  ["mushaf-search-index-v3"],
  { revalidate: 86400 }
);

export async function getMushafSearchIndex(): Promise<MushafSearchIndexItem[]> {
  try {
    return await getCachedMushafSearchIndex();
  } catch (err) {
    console.error("[mushaf] getMushafSearchIndex error:", err);
    return [];
  }
}

const getCachedHafsPageRows = unstable_cache(
  async (safePage: number) => {
    const admin = createSupabaseAdminClient();
    let lastErrorMessage = "";
    for (let attempt = 0; attempt < 2; attempt++) {
      const [ayahsRes, layoutRes] = await Promise.all([
        admin
          .from("ayahs")
          .select(
            "id, surah_number, ayah_number, verse_key, text_uthmani, text_uthmani_tajweed, juz, hizb, page, sajdah, words_meta"
          )
          .eq("page", safePage)
          .order("id", { ascending: true }),
        admin
          .from("mushaf_layout_lines")
          .select(
            "page_number, line_number, line_type, is_centered, surah_number"
          )
          .eq("edition_slug", "hafs-default")
          .eq("page_number", safePage)
          .order("line_number", { ascending: true }),
      ]);

      if (!ayahsRes.error && ayahsRes.data && ayahsRes.data.length > 0) {
        return {
          ayahs: ayahsRes.data,
          layoutLines: layoutRes.data ?? [],
        };
      }
      lastErrorMessage =
        ayahsRes.error?.message ?? `0 rows on page ${safePage}`;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    throw new Error(lastErrorMessage);
  },
  ["mushaf-hafs-page-v2"],
  { revalidate: 86400 }
);

export async function getMushafPageData(
  pageNumber: number,
  editionSlug = "hafs-default"
): Promise<{
  page: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
  loadError: string | null;
}> {
  const safePage = clampMushafPage(pageNumber);
  if (!isDatabaseEnvReady()) {
    return {
      page: safePage,
      ayahs: [],
      madaniLines: [],
      loadError:
        "خدمة قاعدة البيانات غير مهيأة حالياً لعرض المصحف الشريف. يُرجى المحاولة بعد قليل.",
    };
  }

  const catalog = await getMushafCatalogData();
  const surahsMap = new Map(catalog.surahs.map((s) => [s.number, s]));

  if (editionSlug && editionSlug !== "hafs-default") {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return {
        page: safePage,
        ayahs: [],
        madaniLines: [],
        loadError:
          "خدمة قاعدة البيانات غير مهيأة حالياً لعرض المصحف الشريف. يُرجى المحاولة بعد قليل.",
      };
    }

    const { data: edRow } = await supabase
      .from("mushaf_editions")
      .select("id, pages_count, current_import_version")
      .eq("slug", editionSlug)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle();

    if (!edRow) {
      return {
        page: safePage,
        ayahs: [],
        madaniLines: [],
        loadError: "طبعة المصحف المطلوبة غير منشورة أو غير موجودة.",
      };
    }

    const boundedPage = Math.max(
      1,
      Math.min(edRow.pages_count, Number(pageNumber) || 1)
    );
    const { data: edAyahs, error: edErr } = await supabase
      .from("edition_ayahs")
      .select(
        "id, surah_number, ayah_number, verse_key, text_script, juz, page, words_meta"
      )
      .eq("edition_id", edRow.id)
      .eq("import_version", edRow.current_import_version)
      .eq("page", boundedPage)
      .order("surah_number", { ascending: true })
      .order("ayah_number", { ascending: true });

    if (edErr || !edAyahs) {
      return {
        page: boundedPage,
        ayahs: [],
        madaniLines: [],
        loadError: "تعذر تحميل آيات هذه الطبعة حالياً.",
      };
    }

    const ayahs: MushafAyahRecord[] = edAyahs.map((row) => ({
      id: row.id,
      surahNumber: row.surah_number,
      surahNameAr:
        surahsMap.get(row.surah_number)?.nameAr ?? `سورة ${row.surah_number}`,
      ayahNumber: row.ayah_number,
      verseKey: row.verse_key,
      textUthmani: row.text_script,
      textUthmaniTajweed: row.text_script,
      juz: row.juz,
      hizb: 1,
      page: row.page,
      sajdah: null,
      words: parseWordsMeta(row.words_meta),
    }));

    const madaniLines = ayahs.some((a) => a.words.length > 0)
      ? buildMadaniPageLines(ayahs, surahsMap, catalog.bismillahText)
      : [];

    return {
      page: boundedPage,
      ayahs,
      madaniLines,
      loadError: catalog.loadError,
    };
  }

  let data: Awaited<ReturnType<typeof getCachedHafsPageRows>>;
  try {
    data = await getCachedHafsPageRows(safePage);
  } catch (err) {
    console.error("[mushaf] getMushafPageData failed:", {
      safePage,
      error: err instanceof Error ? err.message : String(err),
      rowCount: 0,
    });
    return {
      page: safePage,
      ayahs: [],
      madaniLines: [],
      loadError:
        "تعذر تحميل آيات هذه الصفحة من المصحف الشريف حالياً. يُرجى المحاولة مجدداً.",
    };
  }

  const ayahs: MushafAyahRecord[] = data.ayahs.map((row) => ({
    id: row.id,
    surahNumber: row.surah_number,
    surahNameAr:
      surahsMap.get(row.surah_number)?.nameAr ?? `سورة ${row.surah_number}`,
    ayahNumber: row.ayah_number,
    verseKey: row.verse_key,
    textUthmani: row.text_uthmani,
    textUthmaniTajweed: row.text_uthmani_tajweed,
    juz: row.juz,
    hizb: row.hizb,
    page: row.page,
    sajdah: row.sajdah,
    words: parseWordsMeta(row.words_meta),
  }));

  const layoutRecords: LayoutLineRecord[] = data.layoutLines.map((row) => ({
    pageNumber: row.page_number,
    lineNumber: row.line_number,
    lineType: row.line_type,
    isCentered: row.is_centered,
    surahNumber: row.surah_number,
  }));

  const madaniLines = buildMadaniPageLines(
    ayahs,
    surahsMap,
    catalog.bismillahText,
    layoutRecords
  );

  return {
    page: safePage,
    ayahs,
    madaniLines,
    loadError: catalog.loadError,
  };
}

export async function resolveSurahAyahPage(
  surahNumber: number,
  ayahNumber = 1,
  editionSlug = "hafs-default"
): Promise<number> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return 1;

  if (editionSlug && editionSlug !== "hafs-default") {
    const { data: ed } = await supabase
      .from("mushaf_editions")
      .select("id, current_import_version")
      .eq("slug", editionSlug)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle();
    if (ed) {
      const { data: edAyah } = await supabase
        .from("edition_ayahs")
        .select("page")
        .eq("edition_id", ed.id)
        .eq("import_version", ed.current_import_version)
        .eq("surah_number", surahNumber)
        .eq("ayah_number", ayahNumber)
        .maybeSingle();
      if (edAyah?.page) return edAyah.page;
    }
  }

  const { data } = await supabase
    .from("ayahs")
    .select("page")
    .eq("surah_number", surahNumber)
    .eq("ayah_number", ayahNumber)
    .maybeSingle();

  if (data?.page) return data.page;

  const { data: surah } = await supabase
    .from("surahs")
    .select("page_start")
    .eq("number", surahNumber)
    .maybeSingle();
  return surah?.page_start ?? 1;
}

export async function getMushafUserState(
  userId: string,
  pageAyahIds: number[]
): Promise<MushafUserState> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return {
      bookmarks: [],
      lastReadPage: null,
      notesByAyahId: {},
      preferredReciterId: null,
      khatmaPlans: [],
    };
  }

  const [bmRes, lastReadRes, notesRes, profileRes, khatmaRes] =
    await Promise.all([
      supabase
        .from("bookmarks")
        .select("id, surah_number, ayah_number, mushaf_page, label_ar, color")
        .eq("user_id", userId)
        .eq("target_type", "ayah")
        .order("created_at", { ascending: false })
        .limit(40),
      supabase
        .from("bookmarks")
        .select("mushaf_page")
        .eq("user_id", userId)
        .eq("target_type", "mushaf_page")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      pageAyahIds.length > 0
        ? supabase
            .from("notes")
            .select("id, ayah_id, body_text, updated_at")
            .eq("user_id", userId)
            .in("ayah_id", pageAyahIds)
            .is("deleted_at", null)
            .order("updated_at", { ascending: false })
        : Promise.resolve({ data: [] }),
      supabase
        .from("profiles")
        .select("preferred_reciter_id")
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("khatma_plans")
        .select(
          "id, title_ar, target_days, start_page, current_page, status, started_at, completed_at"
        )
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(10),
    ]);

  const notesByAyahId: MushafUserState["notesByAyahId"] = {};
  for (const n of notesRes.data ?? []) {
    if (!n.ayah_id) continue;
    const arr = notesByAyahId[n.ayah_id] ?? [];
    arr.push({
      id: n.id,
      bodyText: n.body_text,
      updatedAt: n.updated_at,
    });
    notesByAyahId[n.ayah_id] = arr;
  }

  return {
    bookmarks: (bmRes.data ?? [])
      .filter((b) => Boolean(b.surah_number && b.ayah_number))
      .map((b) => ({
        id: b.id,
        surahNumber: b.surah_number!,
        ayahNumber: b.ayah_number!,
        mushafPage: b.mushaf_page ?? 1,
        labelAr: b.label_ar ?? "",
        color:
          (b.color as "gold" | "emerald" | "ruby" | "sapphire" | "amber") ??
          "gold",
      })),
    lastReadPage: lastReadRes.data?.mushaf_page ?? null,
    notesByAyahId,
    preferredReciterId: profileRes.data?.preferred_reciter_id ?? null,
    khatmaPlans: (khatmaRes.data ?? []).map((k) => ({
      id: k.id,
      titleAr: k.title_ar,
      targetDays: k.target_days,
      startPage: k.start_page,
      currentPage: k.current_page,
      status: k.status,
      startedAt: k.started_at,
      completedAt: k.completed_at,
    })),
  };
}

export interface HomeMushafPreviewData {
  surahNameAr: string;
  page: number;
  ayahs: Array<{
    verseKey: string;
    ayahNumber: number;
    textUthmani: string;
  }>;
}

const getCachedHomeMushafPreview = unstable_cache(
  async (): Promise<HomeMushafPreviewData | null> => {
    if (!isDatabaseEnvReady()) return null;
    const admin = createSupabaseAdminClient();
    const [{ data: surahRow }, { data: ayahRows }] = await Promise.all([
      admin.from("surahs").select("name_ar").eq("number", 1).maybeSingle(),
      admin
        .from("ayahs")
        .select("verse_key, ayah_number, page, text_uthmani")
        .eq("surah_number", 1)
        .order("ayah_number", { ascending: true })
        .limit(7),
    ]);

    if (!surahRow || !ayahRows || ayahRows.length === 0) {
      return null;
    }

    return {
      surahNameAr: surahRow.name_ar,
      page: ayahRows[0]?.page ?? 1,
      ayahs: ayahRows.map((a) => ({
        verseKey: a.verse_key,
        ayahNumber: a.ayah_number,
        textUthmani: a.text_uthmani,
      })),
    };
  },
  ["home-mushaf-preview-v1"],
  { revalidate: 3600 }
);

export async function getHomeMushafPreview(): Promise<HomeMushafPreviewData | null> {
  if (!isDatabaseEnvReady()) return null;
  try {
    return await getCachedHomeMushafPreview();
  } catch (err) {
    console.error("[mushaf] getHomeMushafPreview error:", err);
    return null;
  }
}

export interface DailyHomeReflectionData {
  verseKey: string;
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  page: number;
  textUthmani: string;
}

const DAILY_ROTATING_VERSE_KEYS = [
  "2:186",
  "2:286",
  "3:190",
  "13:28",
  "16:97",
  "20:114",
  "29:69",
  "38:29",
  "39:53",
  "54:17",
  "73:4",
  "94:5",
] as const;

/**
 * Deterministic daily rotating ayah reflection pulled directly from Postgres `ayahs` & `surahs`.
 */
export async function getDailyHomeAyahReflection(): Promise<DailyHomeReflectionData | null> {
  if (!isDatabaseEnvReady()) return null;
  try {
    const now = new Date();
    const utcDay = Math.floor(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) /
        86_400_000
    );
    const chosenKey =
      DAILY_ROTATING_VERSE_KEYS[utcDay % DAILY_ROTATING_VERSE_KEYS.length]!;
    const admin = createSupabaseAdminClient();
    const { data: ayahRow } = await admin
      .from("ayahs")
      .select("surah_number, ayah_number, verse_key, page, text_uthmani")
      .eq("verse_key", chosenKey)
      .maybeSingle();

    if (!ayahRow) return null;
    const { data: surahRow } = await admin
      .from("surahs")
      .select("name_ar")
      .eq("number", ayahRow.surah_number)
      .maybeSingle();

    return {
      verseKey: ayahRow.verse_key,
      surahNumber: ayahRow.surah_number,
      surahNameAr: surahRow?.name_ar ?? `سورة ${ayahRow.surah_number}`,
      ayahNumber: ayahRow.ayah_number,
      page: ayahRow.page,
      textUthmani: ayahRow.text_uthmani,
    };
  } catch (err) {
    console.error("[mushaf] getDailyHomeAyahReflection error:", err);
    return null;
  }
}

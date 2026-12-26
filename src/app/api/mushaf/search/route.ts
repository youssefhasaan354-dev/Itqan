import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { getAuthSessionContext } from "@/lib/auth/session";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import { getMushafCatalogData } from "@/lib/quran/mushaf";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import {
  matchesNormalizedSearch,
  normalizeArabicQuranForSearch,
  splitAyahHighlightSegments,
  type SearchMatchMode,
} from "@/lib/quran/search-normalize";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  scope: z.enum(["quran", "tafsir"]).optional().default("quran"),
  sourceId: z.string().trim().max(60).optional().default(""),
  mode: z
    .enum(["partial", "word", "phrase", "root"])
    .optional()
    .default("partial"),
  editionSlug: z.string().trim().max(90).optional().default("hafs-default"),
  fromSurah: z.coerce.number().int().min(1).max(114).optional(),
  toSurah: z.coerce.number().int().min(1).max(114).optional(),
  juz: z.coerce.number().int().min(1).max(30).optional(),
  page: z.coerce.number().int().min(1).max(200).optional().default(1),
  pageSize: z.coerce.number().int().min(5).max(50).optional().default(20),
  historyOnly: z.enum(["0", "1"]).optional().default("0"),
});

export async function GET(req: Request) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_mushaf")) {
    return NextResponse.json(
      { error: "خدمة البحث في المصحف غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  const ipHash = hashClientIpFromRequest(req);
  const rl = await consumeRateLimit({
    bucketKey: `mushaf-search:${ipHash}`,
    limit: 60,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تجاوزت الحد المسموح لعمليات البحث مؤقتاً، يُرجى الانتظار." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse({
    q: searchParams.get("q") ?? "",
    scope: searchParams.get("scope") ?? "quran",
    sourceId: searchParams.get("sourceId") ?? "",
    mode: searchParams.get("mode") ?? "partial",
    editionSlug: searchParams.get("editionSlug") ?? "hafs-default",
    fromSurah: searchParams.get("fromSurah") || undefined,
    toSurah: searchParams.get("toSurah") || undefined,
    juz: searchParams.get("juz") || undefined,
    page: searchParams.get("page") || 1,
    pageSize: searchParams.get("pageSize") || 20,
    historyOnly: searchParams.get("historyOnly") ?? "0",
  });

  if (!parsed.success) {
    return NextResponse.json({ results: [], totalCount: 0 }, { status: 400 });
  }

  const authCtx = await getAuthSessionContext();
  const supabase = await createSupabaseServerClient();

  if (parsed.data.historyOnly === "1") {
    if (!authCtx || !supabase) {
      return NextResponse.json({ recentSearches: [] });
    }
    const { data: histRows } = await supabase
      .from("user_search_history")
      .select("query_text, edition_slug, created_at")
      .eq("user_id", authCtx.realUser.userId)
      .order("created_at", { ascending: false })
      .limit(10);

    return NextResponse.json({
      recentSearches: (histRows ?? []).map((h) => ({
        queryText: h.query_text,
        editionSlug: h.edition_slug,
      })),
    });
  }

  const raw = parsed.data.q.trim();
  if (!raw) {
    return NextResponse.json({ results: [], totalCount: 0 }, { status: 400 });
  }

  if (!supabase) {
    return NextResponse.json(
      {
        error: "قاعدة البيانات غير متاحة للبحث حالياً.",
        results: [],
        totalCount: 0,
      },
      { status: 503 }
    );
  }

  const catalog = await getMushafCatalogData();
  const surahMap = new Map(catalog.surahs.map((s) => [s.number, s.nameAr]));
  const mode: SearchMatchMode = parsed.data.mode;
  const page = parsed.data.page;
  const pageSize = parsed.data.pageSize;
  const isCustomEdition = parsed.data.editionSlug !== "hafs-default";

  let customEdition: { id: string; current_import_version: number } | null =
    null;
  if (isCustomEdition) {
    const { data: edRow } = await supabase
      .from("mushaf_editions")
      .select("id, current_import_version")
      .eq("slug", parsed.data.editionSlug)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle();

    if (!edRow) {
      return NextResponse.json(
        { error: "الطبعة المطلوبة غير منشورة أو غير موجودة." },
        { status: 404 }
      );
    }
    customEdition = edRow;
  }

  // Record recent search for logged-in users asynchronously
  if (authCtx && raw.length >= 2) {
    const admin = createSupabaseAdminClient();
    void admin.from("user_search_history").insert({
      user_id: authCtx.realUser.userId,
      query_text: raw.slice(0, 120),
      edition_slug: parsed.data.editionSlug,
    });
  }

  // 1) Direct surah:ayah[:word] lookup (e.g. "2:255" or "2:255:3")
  const colonMatch =
    /^(\d{1,3})\s*[:：]\s*(\d{1,3})(?:\s*[:：]\s*(\d{1,3}))?$/.exec(raw);
  if (colonMatch) {
    const surahNum = Number(colonMatch[1]);
    const ayahNum = Number(colonMatch[2]);
    const wordNum = colonMatch[3] ? Number(colonMatch[3]) : undefined;
    if (surahNum >= 1 && surahNum <= 114 && ayahNum >= 1 && ayahNum <= 286) {
      if (customEdition) {
        const { data: row } = await supabase
          .from("edition_ayahs")
          .select("id, surah_number, ayah_number, verse_key, page, text_script")
          .eq("edition_id", customEdition.id)
          .eq("import_version", customEdition.current_import_version)
          .eq("surah_number", surahNum)
          .eq("ayah_number", ayahNum)
          .maybeSingle();

        const results = row
          ? [
              {
                id: row.id,
                surahNumber: row.surah_number,
                surahNameAr:
                  surahMap.get(row.surah_number) ?? `سورة ${row.surah_number}`,
                ayahNumber: row.ayah_number,
                verseKey: row.verse_key,
                wordNumber: wordNum,
                page: row.page,
                textUthmani: row.text_script,
                highlights: [{ text: row.text_script, matched: false }],
              },
            ]
          : [];
        return NextResponse.json({
          results,
          totalCount: results.length,
          page: 1,
          pageSize,
        });
      }

      const { data: row } = await supabase
        .from("ayahs")
        .select("id, surah_number, ayah_number, verse_key, page, text_uthmani")
        .eq("surah_number", surahNum)
        .eq("ayah_number", ayahNum)
        .maybeSingle();

      const results = row
        ? [
            {
              id: row.id,
              surahNumber: row.surah_number,
              surahNameAr:
                surahMap.get(row.surah_number) ?? `سورة ${row.surah_number}`,
              ayahNumber: row.ayah_number,
              verseKey: row.verse_key,
              wordNumber: wordNum,
              page: row.page,
              textUthmani: row.text_uthmani,
              highlights: [{ text: row.text_uthmani, matched: false }],
            },
          ]
        : [];
      return NextResponse.json({
        results,
        totalCount: results.length,
        page: 1,
        pageSize,
      });
    }
  }

  // 2) Normalized query checks
  const normalizedQuery = normalizeArabicQuranForSearch(raw);
  if (normalizedQuery.length < 2) {
    return NextResponse.json({
      results: [],
      totalCount: 0,
      page,
      pageSize,
    });
  }

  const fromS = parsed.data.fromSurah ?? 1;
  const toS = Math.max(fromS, parsed.data.toSurah ?? 114);

  // 2A) Separate Tafsir / Study search (never mixed with Quran verse results)
  if (parsed.data.scope === "tafsir") {
    if (!isVisibilityEnabled(siteConfig, "module_study_tools")) {
      return NextResponse.json(
        { error: "البحث في التفسير غير مفعّل حالياً." },
        { status: 404 }
      );
    }

    const activeSource = parsed.data.sourceId || "jalalayn";
    const { data: sourceRow } = await supabase
      .from("tafsir_sources")
      .select("id, title_ar")
      .eq("id", activeSource)
      .eq("is_published", true)
      .maybeSingle();

    if (!sourceRow) {
      return NextResponse.json({ results: [], totalCount: 0, page, pageSize });
    }

    const { data: studyHits } = await supabase
      .from("ayah_study_entries")
      .select("id, surah_number, ayah_number, verse_key, body_text")
      .eq("source_id", sourceRow.id)
      .gte("surah_number", fromS)
      .lte("surah_number", toS)
      .ilike("search_text", `%${normalizedQuery}%`)
      .order("surah_number", { ascending: true })
      .order("ayah_number", { ascending: true })
      .limit(120);

    const hits = studyHits ?? [];
    const start = (page - 1) * pageSize;
    const slice = hits.slice(start, start + pageSize);

    const vKeys = Array.from(new Set(slice.map((h) => h.verse_key)));
    const { data: ayahPages } =
      vKeys.length > 0
        ? await supabase
            .from("ayahs")
            .select("verse_key, page, text_uthmani")
            .in("verse_key", vKeys)
        : { data: [] };
    const ayahLookup = new Map((ayahPages ?? []).map((a) => [a.verse_key, a]));

    return NextResponse.json({
      scope: "tafsir",
      results: slice.map((entry) => {
        const ayahMeta = ayahLookup.get(entry.verse_key);
        const excerpt =
          entry.body_text.length > 240
            ? `${entry.body_text.slice(0, 240)}...`
            : entry.body_text;
        return {
          id: entry.id,
          surahNumber: entry.surah_number,
          surahNameAr:
            surahMap.get(entry.surah_number) ?? `سورة ${entry.surah_number}`,
          ayahNumber: entry.ayah_number,
          verseKey: entry.verse_key,
          page: ayahMeta?.page ?? 1,
          textUthmani: ayahMeta?.text_uthmani ?? "",
          sourceTitleAr: sourceRow.title_ar,
          excerpt,
        };
      }),
      totalCount: hits.length,
      page,
      pageSize,
    });
  }

  // 2B) Root Search in Quranic Arabic Corpus morphology (returns exact surah:ayah:word matches)
  if (mode === "root") {
    if (!isVisibilityEnabled(siteConfig, "module_study_tools")) {
      return NextResponse.json(
        { error: "البحث بالجذر غير مفعّل حالياً." },
        { status: 404 }
      );
    }

    const compactRoot = normalizedQuery.replace(/\s+/g, "");
    const { data: rootHits } = await supabase
      .from("ayah_morphology_words")
      .select(
        "id, surah_number, ayah_number, verse_key, db_word_index, word_text, root_ar"
      )
      .gte("surah_number", fromS)
      .lte("surah_number", toS)
      .eq("root_normalized", compactRoot)
      .order("surah_number", { ascending: true })
      .order("ayah_number", { ascending: true })
      .order("db_word_index", { ascending: true })
      .limit(200);

    const hits = rootHits ?? [];
    const start = (page - 1) * pageSize;
    const slice = hits.slice(start, start + pageSize);
    const vKeys = Array.from(new Set(slice.map((h) => h.verse_key)));

    const { data: ayahPages } =
      vKeys.length > 0
        ? await supabase
            .from("ayahs")
            .select("id, verse_key, page, text_uthmani")
            .in("verse_key", vKeys)
        : { data: [] };
    const ayahLookup = new Map((ayahPages ?? []).map((a) => [a.verse_key, a]));

    return NextResponse.json({
      scope: "quran",
      mode: "root",
      results: slice.map((hit) => {
        const ayahMeta = ayahLookup.get(hit.verse_key);
        const display = ayahMeta?.text_uthmani ?? hit.word_text;
        return {
          id: ayahMeta?.id ?? hit.id,
          surahNumber: hit.surah_number,
          surahNameAr:
            surahMap.get(hit.surah_number) ?? `سورة ${hit.surah_number}`,
          ayahNumber: hit.ayah_number,
          verseKey: hit.verse_key,
          wordNumber: hit.db_word_index,
          matchedWordText: hit.word_text,
          rootAr: hit.root_ar,
          page: ayahMeta?.page ?? 1,
          textUthmani: display,
          highlights: splitAyahHighlightSegments(
            display,
            hit.word_text,
            "word"
          ),
        };
      }),
      totalCount: hits.length,
      page,
      pageSize,
    });
  }

  if (customEdition) {
    let qBuilder = supabase
      .from("edition_ayahs")
      .select(
        "id, surah_number, ayah_number, verse_key, page, text_script, normalized_search"
      )
      .eq("edition_id", customEdition.id)
      .eq("import_version", customEdition.current_import_version)
      .gte("surah_number", fromS)
      .lte("surah_number", toS)
      .ilike("normalized_search", `%${normalizedQuery}%`)
      .order("id", { ascending: true })
      .limit(500);

    if (parsed.data.juz) {
      qBuilder = qBuilder.eq("juz", parsed.data.juz);
    }

    const { data: candidates } = await qBuilder;
    const matched = (candidates ?? []).filter((row) =>
      matchesNormalizedSearch({
        normalizedText: row.normalized_search,
        normalizedQuery,
        mode,
      })
    );

    const start = (page - 1) * pageSize;
    const slice = matched.slice(start, start + pageSize);
    return NextResponse.json({
      results: slice.map((a) => ({
        id: a.id,
        surahNumber: a.surah_number,
        surahNameAr: surahMap.get(a.surah_number) ?? `سورة ${a.surah_number}`,
        ayahNumber: a.ayah_number,
        verseKey: a.verse_key,
        page: a.page,
        textUthmani: a.text_script,
        highlights: splitAyahHighlightSegments(a.text_script, raw, mode),
      })),
      totalCount: matched.length,
      page,
      pageSize,
    });
  }

  // Default Hafs table using GIN pg_trgm index on text_search_normalized
  const firstToken = normalizedQuery.split(" ")[0] ?? normalizedQuery;
  let hafsBuilder = supabase
    .from("ayahs")
    .select(
      "id, surah_number, ayah_number, verse_key, page, text_uthmani, text_search_normalized"
    )
    .gte("surah_number", fromS)
    .lte("surah_number", toS)
    .ilike(
      "text_search_normalized",
      `%${mode === "word" ? firstToken : normalizedQuery}%`
    )
    .order("id", { ascending: true })
    .limit(600);

  if (parsed.data.juz) {
    hafsBuilder = hafsBuilder.eq("juz", parsed.data.juz);
  }

  const { data: hafsRows } = await hafsBuilder;
  const matched = (hafsRows ?? []).filter((row) =>
    matchesNormalizedSearch({
      normalizedText: row.text_search_normalized ?? "",
      normalizedQuery,
      mode,
    })
  );

  const start = (page - 1) * pageSize;
  const slice = matched.slice(start, start + pageSize);

  return NextResponse.json({
    scope: "quran",
    results: slice.map((a) => {
      const highlights = splitAyahHighlightSegments(a.text_uthmani, raw, mode);
      let wordCounter = 0;
      let firstMatchedWordNumber: number | undefined;
      for (const h of highlights) {
        if (!h.text.trim()) continue;
        if (/^[\u06D6-\u06ED\u06DD\u06E9\u06DE]+$/.test(h.text.trim())) {
          continue;
        }
        wordCounter++;
        if (h.matched && firstMatchedWordNumber === undefined) {
          firstMatchedWordNumber = wordCounter;
        }
      }
      return {
        id: a.id,
        surahNumber: a.surah_number,
        surahNameAr: surahMap.get(a.surah_number) ?? `سورة ${a.surah_number}`,
        ayahNumber: a.ayah_number,
        verseKey: a.verse_key,
        wordNumber: firstMatchedWordNumber,
        page: a.page,
        textUthmani: a.text_uthmani,
        highlights,
      };
    }),
    totalCount: matched.length,
    page,
    pageSize,
  });
}

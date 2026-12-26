import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import { getMushafCatalogData } from "@/lib/quran/mushaf";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const paramsSchema = z.object({
  surah: z.coerce.number().int().min(1).max(114),
  ayah: z.coerce.number().int().min(1).max(286),
  word: z.coerce.number().int().min(1).max(150),
});

export async function GET(req: Request) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const siteConfig = await getSiteConfig();
  if (
    !isVisibilityEnabled(siteConfig, "page_mushaf") ||
    !isVisibilityEnabled(siteConfig, "module_study_tools")
  ) {
    return NextResponse.json(
      { error: "خدمة تحليل الكلمات غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  const ipHash = hashClientIpFromRequest(req);
  const rl = await consumeRateLimit({
    bucketKey: `mushaf-study-word:${ipHash}`,
    limit: 120,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تجاوزت الحد المسموح مؤقتاً." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const parsed = paramsSchema.safeParse({
    surah: searchParams.get("surah"),
    ayah: searchParams.get("ayah"),
    word: searchParams.get("word"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "معاملات الكلمة غير صالحة." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "تعذر الاتصال بقاعدة البيانات." },
      { status: 503 }
    );
  }

  const { surah, ayah, word } = parsed.data;

  const [wordRowsRes, gharibRes, irabRes, catalog] = await Promise.all([
    supabase
      .from("ayah_morphology_words")
      .select(
        "word_number, db_word_index, word_text, translation_en, phonetic, root_ar, root_normalized, lemma_ar, pos_summary_ar, segments_json"
      )
      .eq("surah_number", surah)
      .eq("ayah_number", ayah)
      .eq("db_word_index", word)
      .order("word_number", { ascending: true }),
    supabase
      .from("ayah_study_entries")
      .select("body_text")
      .eq("source_id", "sijistani-gharib")
      .eq("surah_number", surah)
      .eq("ayah_number", ayah)
      .maybeSingle(),
    supabase
      .from("ayah_study_entries")
      .select("body_text")
      .eq("source_id", "ukbari-irab")
      .eq("surah_number", surah)
      .eq("ayah_number", ayah)
      .maybeSingle(),
    getMushafCatalogData(),
  ]);

  const words = wordRowsRes.data ?? [];
  const primary = words[0] ?? null;

  let rootOccurrencesCount = 0;
  let rootOccurrences: Array<{
    surahNumber: number;
    surahNameAr: string;
    ayahNumber: number;
    verseKey: string;
    dbWordIndex: number;
    wordText: string;
    page: number;
  }> = [];

  if (primary?.root_normalized) {
    const occRes = await supabase
      .from("ayah_morphology_words")
      .select(
        "surah_number, ayah_number, verse_key, db_word_index, word_text",
        { count: "exact" }
      )
      .eq("root_normalized", primary.root_normalized)
      .order("surah_number", { ascending: true })
      .order("ayah_number", { ascending: true })
      .limit(24);

    rootOccurrencesCount = occRes.count ?? occRes.data?.length ?? 0;
    const occList = occRes.data ?? [];

    if (occList.length > 0) {
      const verseKeys = Array.from(new Set(occList.map((o) => o.verse_key)));
      const { data: pageRows } = await supabase
        .from("ayahs")
        .select("verse_key, page")
        .in("verse_key", verseKeys);

      const pageByVerse = new Map(
        (pageRows ?? []).map((r) => [r.verse_key, r.page])
      );
      const surahNameMap = new Map(
        catalog.surahs.map((s) => [s.number, s.nameAr])
      );

      rootOccurrences = occList.map((o) => ({
        surahNumber: o.surah_number,
        surahNameAr:
          surahNameMap.get(o.surah_number) ?? `سورة ${o.surah_number}`,
        ayahNumber: o.ayah_number,
        verseKey: o.verse_key,
        dbWordIndex: o.db_word_index,
        wordText: o.word_text,
        page: pageByVerse.get(o.verse_key) ?? 1,
      }));
    }
  }

  return NextResponse.json({
    verseKey: `${surah}:${ayah}`,
    dbWordIndex: word,
    words: words.map((w) => ({
      wordNumber: w.word_number,
      dbWordIndex: w.db_word_index,
      wordText: w.word_text,
      translationEn: w.translation_en,
      phonetic: w.phonetic,
      rootAr: w.root_ar,
      lemmaAr: w.lemma_ar,
      posSummaryAr: w.pos_summary_ar,
      segments: Array.isArray(w.segments_json) ? w.segments_json : [],
    })),
    gharibText: gharibRes.data?.body_text ?? null,
    irabText: irabRes.data?.body_text ?? null,
    rootOccurrencesCount,
    rootOccurrences,
    corpusAttribution: {
      labelAr:
        "بيانات الصرف والجذور من Quranic Arabic Corpus (corpus.quran.com) — GNU GPL",
      url: "https://corpus.quran.com",
    },
  });
}

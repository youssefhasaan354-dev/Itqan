import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const paramsSchema = z.object({
  surah: z.coerce.number().int().min(1).max(114),
  ayah: z.coerce.number().int().min(1).max(286),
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
      { error: "أدوات دراسة الآيات غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  const ipHash = hashClientIpFromRequest(req);
  const rl = await consumeRateLimit({
    bucketKey: `mushaf-study-ayah:${ipHash}`,
    limit: 90,
    windowSeconds: 300,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تجاوزت الحد المسموح للطلبات مؤقتاً." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const parsed = paramsSchema.safeParse({
    surah: searchParams.get("surah"),
    ayah: searchParams.get("ayah"),
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "رقم السورة أو الآية غير صالح." },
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

  const { surah, ayah } = parsed.data;

  const [sourcesRes, entriesRes, morphRes, qiraatRes, hafsRes] =
    await Promise.all([
      supabase
        .from("tafsir_sources")
        .select(
          "id, kind, title_ar, author_ar, era_ar, attribution_ar, source_url, sort_order"
        )
        .eq("is_published", true)
        .order("sort_order", { ascending: true }),
      supabase
        .from("ayah_study_entries")
        .select("source_id, body_text")
        .eq("surah_number", surah)
        .eq("ayah_number", ayah),
      supabase
        .from("ayah_morphology_words")
        .select(
          "word_number, db_word_index, word_text, translation_en, phonetic, root_ar, lemma_ar, pos_summary_ar, segments_json"
        )
        .eq("surah_number", surah)
        .eq("ayah_number", ayah)
        .order("word_number", { ascending: true }),
      supabase
        .from("ayah_qiraat_differences")
        .select("id, ayah_word, qiraa_text, readers_json, sort_order")
        .eq("surah_number", surah)
        .eq("ayah_number", ayah)
        .order("sort_order", { ascending: true }),
      supabase
        .from("ayahs")
        .select("text_uthmani")
        .eq("surah_number", surah)
        .eq("ayah_number", ayah)
        .maybeSingle(),
    ]);

  return NextResponse.json({
    verseKey: `${surah}:${ayah}`,
    hafsText: hafsRes.data?.text_uthmani ?? null,
    sources: (sourcesRes.data ?? []).map((s) => ({
      id: s.id,
      kind: s.kind,
      titleAr: s.title_ar,
      authorAr: s.author_ar,
      eraAr: s.era_ar,
      attributionAr: s.attribution_ar,
      sourceUrl: s.source_url,
    })),
    entries: (entriesRes.data ?? []).map((e) => ({
      sourceId: e.source_id,
      bodyText: e.body_text,
    })),
    morphologyWords: (morphRes.data ?? []).map((m) => ({
      wordNumber: m.word_number,
      dbWordIndex: m.db_word_index,
      wordText: m.word_text,
      translationEn: m.translation_en,
      phonetic: m.phonetic,
      rootAr: m.root_ar,
      lemmaAr: m.lemma_ar,
      posSummaryAr: m.pos_summary_ar,
      segments: Array.isArray(m.segments_json) ? m.segments_json : [],
    })),
    qiraat: (qiraatRes.data ?? []).map((q) => ({
      id: q.id,
      ayahWord: q.ayah_word,
      qiraaText: q.qiraa_text,
      readers: Array.isArray(q.readers_json) ? q.readers_json : [],
    })),
    corpusAttribution: {
      labelAr:
        "بيانات الصرف والجذور من Quranic Arabic Corpus (Dr. Kais Dukes — corpus.quran.com) بترخيص GNU GPL",
      url: "https://corpus.quran.com",
    },
  });
}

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
      { error: "بطاقة السورة التفصيلية غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  const ipHash = hashClientIpFromRequest(req);
  const rl = await consumeRateLimit({
    bucketKey: `mushaf-study-surah:${ipHash}`,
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
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "رقم السورة غير صالح." },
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

  const [{ data: surahRow }, { data: infoRow }] = await Promise.all([
    supabase
      .from("surahs")
      .select(
        "number, name_ar, name_uthmani, revelation_place, ayah_count, page_start, page_end"
      )
      .eq("number", parsed.data.surah)
      .maybeSingle(),
    supabase
      .from("surah_info")
      .select(
        "revelation_order, revelation_place_ar, words_count, introduction_ar, themes_ar, grace_ar, attribution_ar"
      )
      .eq("surah_number", parsed.data.surah)
      .maybeSingle(),
  ]);

  if (!surahRow) {
    return NextResponse.json({ error: "السورة غير موجودة." }, { status: 404 });
  }

  return NextResponse.json({
    surahNumber: surahRow.number,
    nameAr: surahRow.name_ar,
    nameUthmani: surahRow.name_uthmani,
    revelationPlace: surahRow.revelation_place,
    ayahCount: surahRow.ayah_count,
    pageStart: surahRow.page_start,
    pageEnd: surahRow.page_end,
    revelationOrder: infoRow?.revelation_order ?? null,
    revelationPlaceAr:
      infoRow?.revelation_place_ar ??
      (surahRow.revelation_place === "makkah" ? "مكية" : "مدنية"),
    wordsCount: infoRow?.words_count ?? null,
    introductionAr: infoRow?.introduction_ar ?? "",
    themesAr: infoRow?.themes_ar ?? "",
    graceAr: infoRow?.grace_ar ?? "",
    attributionAr:
      infoRow?.attribution_ar ?? "الموسوعة القرآنية — quranpedia.net",
  });
}

import { NextResponse } from "next/server";
import { z } from "zod";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import { getMushafCatalogData, getMushafSearchIndex } from "@/lib/quran/mushaf";
import { stripArabicDiacriticsForSearch } from "@/lib/quran/mushaf-helpers";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  q: z.string().trim().min(1).max(120),
});

export async function GET(req: Request) {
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
  const parsed = querySchema.safeParse({ q: searchParams.get("q") ?? "" });
  if (!parsed.success) {
    return NextResponse.json({ results: [] }, { status: 400 });
  }

  const raw = parsed.data.q;
  const [catalog, searchIndex] = await Promise.all([
    getMushafCatalogData(),
    getMushafSearchIndex(),
  ]);
  const surahMap = new Map(catalog.surahs.map((s) => [s.number, s.nameAr]));

  let matchedIds: number[] = [];

  // Direct surah:ayah lookup (e.g. "2:255")
  const colonMatch = /^(\d{1,3})\s*[:：]\s*(\d{1,3})$/.exec(raw);
  if (colonMatch) {
    const surahNum = Number(colonMatch[1]);
    const ayahNum = Number(colonMatch[2]);
    if (surahNum >= 1 && surahNum <= 114 && ayahNum >= 1 && ayahNum <= 286) {
      const exact = searchIndex.find(
        (a) => a.surahNumber === surahNum && a.ayahNumber === ayahNum
      );
      if (exact) {
        matchedIds = [exact.id];
      }
    }
  } else {
    const normalized = stripArabicDiacriticsForSearch(raw);
    if (normalized.length < 2) {
      return NextResponse.json({ results: [] });
    }
    matchedIds = searchIndex
      .filter((row) => row.normalizedSearch.includes(normalized))
      .slice(0, 25)
      .map((row) => row.id);
  }

  if (matchedIds.length === 0) {
    return NextResponse.json({ results: [] });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ results: [] });
  }

  const { data: rows } = await supabase
    .from("ayahs")
    .select("id, surah_number, ayah_number, verse_key, page, text_uthmani")
    .in("id", matchedIds)
    .order("id", { ascending: true });

  return NextResponse.json({
    results: (rows ?? []).map((a) => ({
      id: a.id,
      surahNumber: a.surah_number,
      surahNameAr: surahMap.get(a.surah_number) ?? `سورة ${a.surah_number}`,
      ayahNumber: a.ayah_number,
      verseKey: a.verse_key,
      page: a.page,
      textUthmani: a.text_uthmani,
    })),
  });
}

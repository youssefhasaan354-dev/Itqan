import { NextResponse } from "next/server";
import { z } from "zod";
import {
  buildSafeReciterAudioUrl,
  hashClientIpFromRequest,
} from "@/lib/quran/audio-security";
import { parseAudioSegments } from "@/lib/quran/mushaf-helpers";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  reciterId: z.string().uuid("معرّف القارئ غير صالح"),
  ayahIds: z
    .string()
    .trim()
    .min(1)
    .max(600)
    .regex(/^\d+(,\d+)*$/, "صيغة أرقام الآيات غير صالحة"),
});

export async function GET(req: Request) {
  const ipHash = hashClientIpFromRequest(req);
  const rl = await consumeRateLimit({
    bucketKey: `mushaf-audio:${ipHash}`,
    limit: 90,
    windowSeconds: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تجاوزت الحد المسموح لطلبات الصوت مؤقتاً، يُرجى الانتظار قليلاً." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(req.url);
  const parsed = querySchema.safeParse({
    reciterId: searchParams.get("reciterId") ?? "",
    ayahIds: searchParams.get("ayahIds") ?? "",
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "معاملات الصوت غير صالحة." },
      { status: 400 }
    );
  }

  const rawParts = parsed.data.ayahIds.split(",");
  if (rawParts.length > 60) {
    return NextResponse.json(
      { error: "الحد الأقصى للطلب الواحد ٦٠ آية." },
      { status: 400 }
    );
  }

  const ids = Array.from(
    new Set(
      rawParts
        .map((s) => Number.parseInt(s, 10))
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6236)
    )
  );

  if (ids.length === 0 || ids.length !== rawParts.length) {
    return NextResponse.json(
      { error: "أرقام الآيات خارج النطاق المسموح (١–٦٢٣٦)." },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ tracks: [] });
  }

  const [{ data: reciter }, { data: ayahRows }, { data: audioRows }] =
    await Promise.all([
      supabase
        .from("reciters")
        .select("id, audio_base_url, supports_word_sync")
        .eq("id", parsed.data.reciterId)
        .eq("is_active", true)
        .maybeSingle(),
      supabase
        .from("ayahs")
        .select("id, surah_number, ayah_number")
        .in("id", ids)
        .order("id", { ascending: true }),
      supabase
        .from("ayah_audio")
        .select("ayah_id, duration_ms, segments")
        .eq("reciter_id", parsed.data.reciterId)
        .in("ayah_id", ids)
        .order("ayah_id", { ascending: true }),
    ]);

  if (!reciter) {
    return NextResponse.json({ error: "القارئ غير متاح." }, { status: 404 });
  }

  const ayahCoordMap = new Map(
    (ayahRows ?? []).map((a) => [
      a.id,
      { surahNumber: a.surah_number, ayahNumber: a.ayah_number },
    ])
  );
  const audioMetaMap = new Map(
    (audioRows ?? []).map((row) => [row.ayah_id, row])
  );

  const tracks = [];
  for (const ayahId of ids) {
    const coords = ayahCoordMap.get(ayahId);
    if (!coords) continue;

    // Always construct audio URL strictly on server from reciter base + surah/ayah
    const safeUrl = buildSafeReciterAudioUrl({
      audioBaseUrl: reciter.audio_base_url,
      surahNumber: coords.surahNumber,
      ayahNumber: coords.ayahNumber,
    });
    if (!safeUrl) {
      return NextResponse.json(
        { error: "مصدر الصوت لهذا القارئ خارج القائمة المعتمدة." },
        { status: 400 }
      );
    }

    const row = audioMetaMap.get(ayahId);
    tracks.push({
      ayahId,
      audioUrl: safeUrl,
      durationMs: row?.duration_ms ?? null,
      segments:
        reciter.supports_word_sync && row
          ? parseAudioSegments(row.segments)
          : [],
    });
  }

  return NextResponse.json({
    supportsWordSync: reciter.supports_word_sync,
    tracks,
  });
}

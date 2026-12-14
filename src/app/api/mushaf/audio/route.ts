import { NextResponse } from "next/server";
import { z } from "zod";
import { parseAudioSegments } from "@/lib/quran/mushaf";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  reciterId: z.string().uuid(),
  ayahIds: z.string().trim().min(1).max(600),
});

export async function GET(req: Request) {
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

  const ids = parsed.data.ayahIds
    .split(",")
    .map((s) => Number.parseInt(s.trim(), 10))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 6236)
    .slice(0, 60);

  if (ids.length === 0) {
    return NextResponse.json({ tracks: [] });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ tracks: [] });
  }

  const [{ data: reciter }, { data: audioRows }] = await Promise.all([
    supabase
      .from("reciters")
      .select("id, supports_word_sync")
      .eq("id", parsed.data.reciterId)
      .eq("is_active", true)
      .maybeSingle(),
    supabase
      .from("ayah_audio")
      .select("ayah_id, audio_url, duration_ms, segments")
      .eq("reciter_id", parsed.data.reciterId)
      .in("ayah_id", ids)
      .order("ayah_id", { ascending: true }),
  ]);

  if (!reciter) {
    return NextResponse.json({ error: "القارئ غير متاح." }, { status: 404 });
  }

  const tracks = (audioRows ?? []).map((row) => ({
    ayahId: row.ayah_id,
    audioUrl: row.audio_url,
    durationMs: row.duration_ms,
    segments: reciter.supports_word_sync
      ? parseAudioSegments(row.segments)
      : [],
  }));

  return NextResponse.json({
    supportsWordSync: reciter.supports_word_sync,
    tracks,
  });
}

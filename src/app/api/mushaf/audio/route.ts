import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import {
  ExternalCdnAudioStorageProvider,
  getAudioStorageProvider,
} from "@/lib/audio/storage-provider";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import {
  buildSafeReciterAudioUrl,
  hashClientIpFromRequest,
  isAllowedSafeAudioUrl,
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
  setId: z.string().uuid("معرّف المجموعة غير صالح").optional(),
  surahNumber: z.coerce.number().int().min(1).max(114).optional(),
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
      { error: "خدمة المصحف غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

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
    setId: searchParams.get("setId") || undefined,
    surahNumber: searchParams.get("surahNumber") || undefined,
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
    return NextResponse.json(
      { error: "خدمة الصوت غير مهيأة لعدم توفر اتصال قاعدة البيانات." },
      { status: 503 }
    );
  }

  // Custom published recitation_set playback path (supports both surah_files & ayah_files)
  if (parsed.data.setId) {
    const { data: setRow } = await supabase
      .from("recitation_sets")
      .select("id, granularity, storage_provider, storage_prefix, reciter_id")
      .eq("id", parsed.data.setId)
      .eq("reciter_id", parsed.data.reciterId)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle();

    if (!setRow) {
      return NextResponse.json(
        { error: "مجموعة التلاوة المحددة غير منشورة أو غير متاحة." },
        { status: 404 }
      );
    }

    const providerKind =
      setRow.storage_provider === "r2" ||
      setRow.storage_provider === "bunny" ||
      setRow.storage_provider === "external_cdn"
        ? setRow.storage_provider
        : "supabase";
    const storageProvider = getAudioStorageProvider(providerKind);

    const { data: ayahRows } = await supabase
      .from("ayahs")
      .select("id, surah_number, ayah_number")
      .in("id", ids)
      .order("id", { ascending: true });

    const surahsInPage = Array.from(
      new Set((ayahRows ?? []).map((a) => a.surah_number))
    );

    const { data: files } = await supabase
      .from("recitation_files")
      .select("id, surah_number, ayah_number, storage_path, duration_ms")
      .eq("set_id", setRow.id)
      .in(
        "surah_number",
        surahsInPage.length > 0 ? surahsInPage : [parsed.data.surahNumber ?? 1]
      );

    if (!files || files.length === 0) {
      return NextResponse.json({
        supportsWordSync: false,
        granularity: setRow.granularity,
        tracks: [],
        missingForSurah: true,
      });
    }

    const fileIds = files.map((f) => f.id);
    const { data: timings } = await supabase
      .from("recitation_timings")
      .select("file_id, ayah_number, start_ms, end_ms, word_segments")
      .in("file_id", fileIds);

    const signedUrlByFileId = new Map<string, string>();
    for (const f of files) {
      const url =
        storageProvider instanceof ExternalCdnAudioStorageProvider
          ? await storageProvider.createPlaybackUrl({
              storagePath: f.storage_path,
              prefix: setRow.storage_prefix,
            })
          : await storageProvider.createPlaybackUrl({
              storagePath: f.storage_path,
              expiresInSeconds: 7200,
            });
      if (!isAllowedSafeAudioUrl(url)) {
        return NextResponse.json(
          { error: "مصدر الملف الصوتي خارج النطاقات المعتمدة." },
          { status: 400 }
        );
      }
      signedUrlByFileId.set(f.id, url);
    }

    const tracks = [];
    for (const a of ayahRows ?? []) {
      const matchedFile =
        setRow.granularity === "surah_files"
          ? files.find(
              (f) => f.surah_number === a.surah_number && f.ayah_number === null
            )
          : files.find(
              (f) =>
                f.surah_number === a.surah_number &&
                f.ayah_number === a.ayah_number
            );
      if (!matchedFile) continue;

      const audioUrl = signedUrlByFileId.get(matchedFile.id);
      if (!audioUrl) continue;

      const cue = (timings ?? []).find(
        (t) => t.file_id === matchedFile.id && t.ayah_number === a.ayah_number
      );
      tracks.push({
        ayahId: a.id,
        audioUrl,
        durationMs: matchedFile.duration_ms ?? null,
        startMs: cue?.start_ms ?? null,
        endMs: cue?.end_ms ?? null,
        segments: cue?.word_segments
          ? parseAudioSegments(cue.word_segments)
          : [],
      });
    }

    return NextResponse.json({
      supportsWordSync: tracks.some((t) => t.segments.length > 0),
      granularity: setRow.granularity,
      tracks,
      missingForSurah: tracks.length === 0,
    });
  }

  // Built-in verified Hafs reciter tracks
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
      startMs: null,
      endMs: null,
      segments:
        reciter.supports_word_sync && row
          ? parseAudioSegments(row.segments)
          : [],
    });
  }

  return NextResponse.json({
    supportsWordSync: reciter.supports_word_sync,
    granularity: "ayah_files",
    tracks,
    missingForSurah: false,
  });
}

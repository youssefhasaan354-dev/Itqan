import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../supabase/types";

export type SurahUpsertRow = Database["public"]["Tables"]["surahs"]["Insert"];
export type AyahUpsertRow = Database["public"]["Tables"]["ayahs"]["Insert"];

export interface LegacyReciterUpsertInput {
  slug: string;
  nameAr: string;
  styleAr: string;
  sourceProvider: string;
  sourceId: string;
  audioBaseUrl: string;
  supportsWordSync: boolean;
  isActive?: boolean;
  sortOrder: number;
}

export interface LegacyAyahAudioInput {
  ayahId: number;
  audioUrl: string;
  durationMs?: number | null;
  segments?: number[][] | null;
}

export async function upsertSurahsBatch(
  supabase: SupabaseClient<Database>,
  surahs: SurahUpsertRow[]
): Promise<void> {
  if (surahs.length === 0) return;
  const { error } = await supabase
    .from("surahs")
    .upsert(surahs, { onConflict: "number" });
  if (error) throw error;
}

export async function upsertAyahsBatch(
  supabase: SupabaseClient<Database>,
  ayahs: AyahUpsertRow[]
): Promise<void> {
  for (let i = 0; i < ayahs.length; i += 500) {
    const batch = ayahs.slice(i, i + 500);
    const { error } = await supabase
      .from("ayahs")
      .upsert(batch, { onConflict: "id" });
    if (error) throw error;
  }
}

export async function upsertLegacyReciterWithAudio(
  supabase: SupabaseClient<Database>,
  reciter: LegacyReciterUpsertInput,
  audioRows: LegacyAyahAudioInput[]
): Promise<string> {
  const { data: upsertedReciter, error: recErr } = await supabase
    .from("reciters")
    .upsert(
      {
        slug: reciter.slug,
        name_ar: reciter.nameAr,
        style_ar: reciter.styleAr,
        source_provider: reciter.sourceProvider,
        source_id: reciter.sourceId,
        audio_base_url: reciter.audioBaseUrl,
        supports_word_sync: reciter.supportsWordSync,
        is_active: reciter.isActive ?? true,
        sort_order: reciter.sortOrder,
      },
      { onConflict: "slug" }
    )
    .select("id")
    .single();

  if (recErr || !upsertedReciter) {
    throw recErr ?? new Error(`Reciter upsert failed for ${reciter.slug}`);
  }

  const mappedRows: Database["public"]["Tables"]["ayah_audio"]["Insert"][] =
    audioRows.map((row) => ({
      reciter_id: upsertedReciter.id,
      ayah_id: row.ayahId,
      audio_url: row.audioUrl,
      duration_ms: row.durationMs ?? null,
      segments: (row.segments ??
        null) as Database["public"]["Tables"]["ayah_audio"]["Insert"]["segments"],
    }));

  for (let i = 0; i < mappedRows.length; i += 500) {
    const batch = mappedRows.slice(i, i + 500);
    const { error } = await supabase
      .from("ayah_audio")
      .upsert(batch, { onConflict: "reciter_id,ayah_id" });
    if (error) throw error;
  }

  return upsertedReciter.id;
}

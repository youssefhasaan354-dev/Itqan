import "server-only";

import {
  ayahRefSchema,
  ayahRefsArraySchema,
  type AyahReference,
} from "@/lib/quran/refs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

export interface ResolvedAyahLine {
  surahNumber: number;
  ayahNumber: number;
  textUthmani: string;
  pageNumber: number;
  juzNumber: number;
}

export interface ResolvedAyahGroup {
  surah: number;
  surahNameAr: string;
  fromAyah: number;
  toAyah: number;
  ayahs: ResolvedAyahLine[];
}

export function parseAyahRefsJson(raw: Json | unknown): AyahReference[] {
  if (Array.isArray(raw)) {
    const parsed = ayahRefsArraySchema.safeParse(raw);
    return parsed.success ? parsed.data : [];
  }
  const single = ayahRefSchema.safeParse(raw);
  return single.success ? [single.data] : [];
}

/**
 * Resolves `ayah_refs` strictly from the immutable `public.ayahs` + `public.surahs`
 * database tables — never using free-typed or hardcoded Quran strings.
 */
export async function resolveLessonAyahGroups(
  refs: AyahReference[]
): Promise<ResolvedAyahGroup[]> {
  if (refs.length === 0) return [];

  const admin = createSupabaseAdminClient();
  const surahNumbers = Array.from(new Set(refs.map((r) => r.surah)));

  const { data: surahRows } = await admin
    .from("surahs")
    .select("number, name_ar")
    .in("number", surahNumbers);

  const surahNameMap = new Map(
    (surahRows ?? []).map((s) => [s.number, s.name_ar])
  );

  const groups: ResolvedAyahGroup[] = [];
  for (const ref of refs) {
    const { data: ayahRows } = await admin
      .from("ayahs")
      .select("surah_number, ayah_number, text_uthmani, page, juz")
      .eq("surah_number", ref.surah)
      .gte("ayah_number", ref.from_ayah)
      .lte("ayah_number", ref.to_ayah)
      .order("ayah_number", { ascending: true });

    if (!ayahRows || ayahRows.length === 0) continue;

    groups.push({
      surah: ref.surah,
      surahNameAr:
        surahNameMap.get(ref.surah) ?? ref.surah_name_ar ?? `سورة ${ref.surah}`,
      fromAyah: ref.from_ayah,
      toAyah: ref.to_ayah,
      ayahs: ayahRows.map((a) => ({
        surahNumber: a.surah_number,
        ayahNumber: a.ayah_number,
        textUthmani: a.text_uthmani,
        pageNumber: a.page,
        juzNumber: a.juz,
      })),
    });
  }

  return groups;
}

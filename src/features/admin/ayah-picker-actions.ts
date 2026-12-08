"use server";

import { z } from "zod";
import { canAccessAdminArea, getAuthSessionContext } from "@/lib/auth/session";
import { formatAyahRefBadge, type AyahReference } from "@/lib/quran/refs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface SurahOption {
  number: number;
  nameAr: string;
  ayahCount: number;
}

export interface VerifiedAyahLine {
  id: number;
  surahNumber: number;
  ayahNumber: number;
  verseKey: string;
  textUthmani: string;
  page: number;
  juz: number;
}

const rangeSchema = z
  .object({
    surah: z.coerce.number().int().min(1).max(114),
    fromAyah: z.coerce.number().int().min(1).max(286),
    toAyah: z.coerce.number().int().min(1).max(286),
  })
  .refine((d) => d.toAyah >= d.fromAyah, "نطاق الآيات غير صحيح.")
  .refine(
    (d) => d.toAyah - d.fromAyah <= 20,
    "يمكن معاينة وإدراج ٢٠ آية كحد أقصى في المرجع الواحد."
  );

const searchSchema = z.object({
  query: z
    .string()
    .trim()
    .min(2, "أدخل كلمتين أو حرفين على الأقل للبحث.")
    .max(80),
  surah: z.coerce.number().int().min(1).max(114).optional(),
});

async function assertAdminOrTeacherPickerAccess(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  if (!canAccessAdminArea(ctx.effectiveUser) && !ctx.effectiveUser.isTeacher) {
    return { ok: false, error: "ليست لديك صلاحية الوصول إلى منتقي الآيات." };
  }
  return { ok: true };
}

export async function listSurahsForPickerAction(): Promise<
  { ok: true; surahs: SurahOption[] } | { ok: false; error: string }
> {
  const auth = await assertAdminOrTeacherPickerAccess();
  if (!auth.ok) return auth;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin
    .from("surahs")
    .select("number, name_ar, ayah_count")
    .order("number", { ascending: true });

  if (error || !data) {
    return { ok: false, error: "تعذر تحميل قائمة السور." };
  }

  return {
    ok: true,
    surahs: data.map((s) => ({
      number: s.number,
      nameAr: s.name_ar,
      ayahCount: s.ayah_count,
    })),
  };
}

export async function fetchVerifiedAyahRangeAction(rawInput: unknown): Promise<
  | {
      ok: true;
      reference: AyahReference;
      badge: string;
      ayahs: VerifiedAyahLine[];
    }
  | { ok: false; error: string }
> {
  const auth = await assertAdminOrTeacherPickerAccess();
  if (!auth.ok) return auth;

  const parsed = rangeSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "نطاق الآيات غير صالح.",
    };
  }

  const { surah, fromAyah, toAyah } = parsed.data;
  const admin = createSupabaseAdminClient();

  const [{ data: surahRow }, { data: ayahsData, error }] = await Promise.all([
    admin
      .from("surahs")
      .select("number, name_ar, ayah_count")
      .eq("number", surah)
      .single(),
    admin
      .from("ayahs")
      .select(
        "id, surah_number, ayah_number, verse_key, text_uthmani, page, juz"
      )
      .eq("surah_number", surah)
      .gte("ayah_number", fromAyah)
      .lte("ayah_number", toAyah)
      .order("ayah_number", { ascending: true }),
  ]);

  if (!surahRow || toAyah > surahRow.ayah_count) {
    return {
      ok: false,
      error: `عدد آيات السورة هو ${surahRow?.ayah_count ?? 0} فقط.`,
    };
  }

  if (error || !ayahsData || ayahsData.length === 0) {
    return { ok: false, error: "لم يتم العثور على الآيات المطلوبة." };
  }

  const reference: AyahReference = {
    surah,
    from_ayah: fromAyah,
    to_ayah: toAyah,
    surah_name_ar: surahRow.name_ar,
    verse_key_range:
      fromAyah === toAyah
        ? `${surah}:${fromAyah}`
        : `${surah}:${fromAyah}-${toAyah}`,
  };

  return {
    ok: true,
    reference,
    badge: formatAyahRefBadge(reference),
    ayahs: ayahsData.map((a) => ({
      id: a.id,
      surahNumber: a.surah_number,
      ayahNumber: a.ayah_number,
      verseKey: a.verse_key,
      textUthmani: a.text_uthmani,
      page: a.page,
      juz: a.juz,
    })),
  };
}

export async function searchAyahsByTextAction(rawInput: unknown): Promise<
  | {
      ok: true;
      results: Array<VerifiedAyahLine & { surahNameAr: string }>;
    }
  | { ok: false; error: string }
> {
  const auth = await assertAdminOrTeacherPickerAccess();
  if (!auth.ok) return auth;

  const parsed = searchSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "نص البحث غير صالح.",
    };
  }

  const admin = createSupabaseAdminClient();
  let query = admin
    .from("ayahs")
    .select("id, surah_number, ayah_number, verse_key, text_uthmani, page, juz")
    .ilike("text_imlaei_simple", `%${parsed.data.query}%`)
    .order("id", { ascending: true })
    .limit(15);

  if (parsed.data.surah) {
    query = query.eq("surah_number", parsed.data.surah);
  }

  const [{ data: rows, error }, { data: surahs }] = await Promise.all([
    query,
    admin.from("surahs").select("number, name_ar"),
  ]);

  if (error || !rows) {
    return { ok: false, error: "تعذر البحث في نص المصحف." };
  }

  const surahNames = new Map((surahs ?? []).map((s) => [s.number, s.name_ar]));

  return {
    ok: true,
    results: rows.map((a) => ({
      id: a.id,
      surahNumber: a.surah_number,
      ayahNumber: a.ayah_number,
      verseKey: a.verse_key,
      textUthmani: a.text_uthmani,
      page: a.page,
      juz: a.juz,
      surahNameAr: surahNames.get(a.surah_number) ?? `سورة ${a.surah_number}`,
    })),
  };
}

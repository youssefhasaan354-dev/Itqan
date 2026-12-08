import { z } from "zod";

export const ayahRefSchema = z
  .object({
    surah: z.number().int().min(1).max(114),
    from_ayah: z.number().int().min(1).max(286),
    to_ayah: z.number().int().min(1).max(286),
    surah_name_ar: z.string().trim().min(1).max(80).optional(),
    verse_key_range: z.string().trim().max(40).optional(),
  })
  .refine(
    (r) => r.to_ayah >= r.from_ayah,
    "رقم الآية النهائية يجب أن لا يقل عن الآية الابتدائية."
  );

export type AyahReference = z.infer<typeof ayahRefSchema>;

export const ayahRefsArraySchema = z.array(ayahRefSchema).max(30);

export function formatAyahRefBadge(ref: AyahReference): string {
  const surahLabel = ref.surah_name_ar ?? `سورة ${ref.surah}`;
  const range =
    ref.from_ayah === ref.to_ayah
      ? `${ref.from_ayah}`
      : `${ref.from_ayah}-${ref.to_ayah}`;
  return `${surahLabel} (${range})`;
}

/**
 * Advisory detector flagging free-typed Arabic text that looks like a pasted
 * Quranic verse (Quranic annotation marks U+06D6..U+06ED, ayah end symbol ۝,
 * or long heavily vocalized Arabic snippets) so editors use AdminAyahPicker instead.
 */
export function detectManualArabicQuranSnippet(text: string): boolean {
  if (!text || text.trim().length === 0) return false;
  // Uthmani small high marks & waqf signs or Unicode end-of-ayah U+06DD
  if (/[\u06D6-\u06ED]/.test(text)) {
    return true;
  }
  const harakatMatches = text.match(/[\u064B-\u065F\u0670]/g);
  return Boolean(
    harakatMatches && harakatMatches.length >= 6 && text.trim().length >= 25
  );
}

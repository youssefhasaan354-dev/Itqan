import { z } from "zod";

export const RECITATION_TIMING_ROW_SCHEMA = z
  .object({
    ayah: z.coerce.number().int().min(1).max(300),
    start_ms: z.coerce.number().int().min(0),
    end_ms: z.coerce.number().int().min(1),
    segments: z.array(z.array(z.number().int())).optional(),
  })
  .refine((r) => r.end_ms >= r.start_ms, {
    message: "وقت النهاية يجب أن يكون أكبر من أو يساوي وقت البداية.",
  });

export type RecitationTimingEntry = z.infer<
  typeof RECITATION_TIMING_ROW_SCHEMA
>;

export interface ParsedAudioFilename {
  ok: true;
  fileName: string;
  surahNumber: number;
  ayahNumber: number | null;
  extension: string;
}

export interface RejectedAudioFilename {
  ok: false;
  fileName: string;
  reason: string;
}

export type AudioFilenameParseResult =
  ParsedAudioFilename | RejectedAudioFilename;

const ALLOWED_AUDIO_EXTENSIONS = new Set([
  "mp3",
  "m4a",
  "ogg",
  "wav",
  "webm",
  "aac",
]);

/**
 * Enforces deterministic filename conventions:
 * - ayah_files: SSSAAA.<ext> (e.g. 001001.mp3, 002255.m4a)
 * - surah_files: SSS.<ext> (e.g. 001.mp3, 114.mp3)
 */
export function parseRecitationAudioFilename(
  rawName: string,
  granularity: "ayah_files" | "surah_files"
): AudioFilenameParseResult {
  const base = rawName.split(/[\\/]/).pop()?.trim() ?? "";
  if (!base) {
    return { ok: false, fileName: rawName, reason: "اسم ملف فارغ" };
  }

  if (granularity === "ayah_files") {
    const match = /^(\d{3})(\d{3})\.([a-z0-9]+)$/i.exec(base);
    if (!match) {
      return {
        ok: false,
        fileName: base,
        reason: "التنسيق المطلوب لملفات الآيات هو SSSAAA.mp3 (مثل 001001.mp3)",
      };
    }
    const surahNumber = Number(match[1]);
    const ayahNumber = Number(match[2]);
    const ext = match[3]!.toLowerCase();
    if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
      return {
        ok: false,
        fileName: base,
        reason: `امتداد غير مدعوم (.${ext})`,
      };
    }
    if (
      surahNumber < 1 ||
      surahNumber > 114 ||
      ayahNumber < 1 ||
      ayahNumber > 286
    ) {
      return {
        ok: false,
        fileName: base,
        reason: "رقم السورة أو الآية خارج النطاق (001–114 / 001–286)",
      };
    }
    return {
      ok: true,
      fileName: base,
      surahNumber,
      ayahNumber,
      extension: ext,
    };
  }

  const match = /^(\d{3})\.([a-z0-9]+)$/i.exec(base);
  if (!match) {
    return {
      ok: false,
      fileName: base,
      reason: "التنسيق المطلوب لملفات السور هو SSS.mp3 (مثل 001.mp3)",
    };
  }
  const surahNumber = Number(match[1]);
  const ext = match[2]!.toLowerCase();
  if (!ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
    return { ok: false, fileName: base, reason: `امتداد غير مدعوم (.${ext})` };
  }
  if (surahNumber < 1 || surahNumber > 114) {
    return {
      ok: false,
      fileName: base,
      reason: "رقم السورة خارج النطاق (001–114)",
    };
  }
  return {
    ok: true,
    fileName: base,
    surahNumber,
    ayahNumber: null,
    extension: ext,
  };
}

export interface CoverageReport {
  totalSurahsCovered: number;
  missingSurahs: number[];
  partialSurahs: Array<{
    surahNumber: number;
    coveredCount: number;
    expectedCount: number;
    missingAyahs: number[];
  }>;
  completeSurahsCount: number;
  coveragePercent: number;
}

export function buildRecitationSetCoverageReport(params: {
  granularity: "ayah_files" | "surah_files";
  surahAyahCounts: Map<number, number>;
  files: Array<{ surahNumber: number; ayahNumber: number | null }>;
}): CoverageReport {
  const { granularity, surahAyahCounts, files } = params;

  if (granularity === "surah_files") {
    const present = new Set(files.map((f) => f.surahNumber));
    const missingSurahs: number[] = [];
    for (let s = 1; s <= 114; s++) {
      if (!present.has(s)) missingSurahs.push(s);
    }
    const completeSurahsCount = 114 - missingSurahs.length;
    return {
      totalSurahsCovered: completeSurahsCount,
      missingSurahs,
      partialSurahs: [],
      completeSurahsCount,
      coveragePercent: Math.round((completeSurahsCount / 114) * 100),
    };
  }

  const bySurah = new Map<number, Set<number>>();
  for (const f of files) {
    if (!f.ayahNumber) continue;
    const set = bySurah.get(f.surahNumber) ?? new Set<number>();
    set.add(f.ayahNumber);
    bySurah.set(f.surahNumber, set);
  }

  const missingSurahs: number[] = [];
  const partialSurahs: CoverageReport["partialSurahs"] = [];
  let completeSurahsCount = 0;

  for (let s = 1; s <= 114; s++) {
    const expectedCount = surahAyahCounts.get(s) ?? 0;
    const presentAyahs = bySurah.get(s);
    if (!presentAyahs || presentAyahs.size === 0) {
      missingSurahs.push(s);
      continue;
    }

    const missingAyahs: number[] = [];
    for (let a = 1; a <= expectedCount; a++) {
      if (!presentAyahs.has(a)) missingAyahs.push(a);
    }

    if (missingAyahs.length === 0) {
      completeSurahsCount++;
    } else {
      partialSurahs.push({
        surahNumber: s,
        coveredCount: presentAyahs.size,
        expectedCount,
        missingAyahs: missingAyahs.slice(0, 30),
      });
    }
  }

  const totalSurahsCovered = 114 - missingSurahs.length;
  return {
    totalSurahsCovered,
    missingSurahs,
    partialSurahs,
    completeSurahsCount,
    coveragePercent: Math.round((completeSurahsCount / 114) * 100),
  };
}

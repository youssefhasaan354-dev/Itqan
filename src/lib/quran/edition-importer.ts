import crypto from "node:crypto";
import { z } from "zod";
import {
  generateEditionCsvTemplate,
  generateEditionJsonTemplate,
  type EditionImportValidationSummary,
} from "./edition-templates";
import { normalizeArabicQuranForSearch } from "./search-normalize";

export {
  generateEditionCsvTemplate,
  generateEditionJsonTemplate,
  type EditionImportValidationSummary,
};

export const EDITION_IMPORT_AYAH_SCHEMA = z.object({
  surah: z.coerce.number().int().min(1).max(114),
  ayah: z.coerce.number().int().min(1).max(300),
  text: z.string().trim().min(1, "نص الآية لا يمكن أن يكون فارغاً"),
  page: z.coerce.number().int().min(1).max(2000),
  juz: z.coerce.number().int().min(1).max(30).default(1),
  line: z.coerce.number().int().min(1).max(35).optional(),
  hafs_verse_key: z
    .string()
    .trim()
    .regex(/^\d{1,3}:\d{1,3}$/)
    .optional(),
});

export type EditionImportAyahRow = z.infer<typeof EDITION_IMPORT_AYAH_SCHEMA>;

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells;
}

export function parseEditionUploadContent(params: {
  format: "json" | "csv";
  content: string;
}): { rows: EditionImportAyahRow[]; parseError: string | null } {
  const trimmed = params.content.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return { rows: [], parseError: "الملف المرفوع فارغ." };
  }

  try {
    if (params.format === "json") {
      const parsedJson = JSON.parse(trimmed) as unknown;
      const arr = Array.isArray(parsedJson)
        ? parsedJson
        : parsedJson &&
            typeof parsedJson === "object" &&
            "ayahs" in parsedJson &&
            Array.isArray((parsedJson as { ayahs: unknown }).ayahs)
          ? (parsedJson as { ayahs: unknown[] }).ayahs
          : null;

      if (!arr) {
        return {
          rows: [],
          parseError:
            "صيغة JSON يجب أن تكون مصفوفة آيات أو كائن يحوي حقل ayahs.",
        };
      }

      const validated: EditionImportAyahRow[] = [];
      for (let i = 0; i < arr.length; i++) {
        const res = EDITION_IMPORT_AYAH_SCHEMA.safeParse(arr[i]);
        if (!res.success) {
          return {
            rows: [],
            parseError: `خطأ في السطر رقم ${i + 1}: ${res.error.issues[0]?.message ?? "بيانات غير صالحة"}`,
          };
        }
        validated.push(res.data);
      }
      return { rows: validated, parseError: null };
    }

    const lines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("#"));
    if (lines.length < 2) {
      return { rows: [], parseError: "ملف CSV لا يحتوي على صفوف بيانات." };
    }
    const headers = parseCsvRow(lines[0]!).map((h) => h.trim().toLowerCase());
    const idx = {
      surah: headers.indexOf("surah"),
      ayah: headers.indexOf("ayah"),
      text: headers.indexOf("text"),
      page: headers.indexOf("page"),
      juz: headers.indexOf("juz"),
      line: headers.indexOf("line"),
      hafs: headers.indexOf("hafs_verse_key"),
    };
    if (idx.surah < 0 || idx.ayah < 0 || idx.text < 0 || idx.page < 0) {
      return {
        rows: [],
        parseError: "الأعمدة المطلوبة في CSV: surah, ayah, text, page.",
      };
    }

    const validated: EditionImportAyahRow[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvRow(lines[i]!);
      const rawRow = {
        surah: cols[idx.surah],
        ayah: cols[idx.ayah],
        text: cols[idx.text],
        page: cols[idx.page],
        juz: idx.juz >= 0 && cols[idx.juz] ? cols[idx.juz] : 1,
        line: idx.line >= 0 && cols[idx.line] ? cols[idx.line] : undefined,
        hafs_verse_key:
          idx.hafs >= 0 && cols[idx.hafs] ? cols[idx.hafs] : undefined,
      };
      const res = EDITION_IMPORT_AYAH_SCHEMA.safeParse(rawRow);
      if (!res.success) {
        return {
          rows: [],
          parseError: `خطأ في صف CSV رقم ${i + 1}: ${res.error.issues[0]?.message ?? "قيمة غير صالحة"}`,
        };
      }
      validated.push(res.data);
    }
    return { rows: validated, parseError: null };
  } catch (err) {
    return {
      rows: [],
      parseError: err instanceof Error ? err.message : "تعذر قراءة الملف.",
    };
  }
}

export function validateEditionImportRows(params: {
  rows: EditionImportAyahRow[];
  expectedSurahCount: number;
  expectedAyahCount: number;
  pagesCount: number;
  linesPerPage: number;
  declaredPerSurahCounts?: Record<string, number>;
}): EditionImportValidationSummary {
  const {
    rows,
    expectedSurahCount,
    expectedAyahCount,
    pagesCount,
    linesPerPage,
    declaredPerSurahCounts = {},
  } = params;

  const errors: string[] = [];
  const warnings: string[] = [];
  const seenKeys = new Set<string>();
  const surahCounts: Record<string, number> = {};
  let minPage = Number.POSITIVE_INFINITY;
  let maxPage = 0;

  for (const r of rows) {
    const key = `${r.surah}:${r.ayah}`;
    if (seenKeys.has(key)) {
      errors.push(`تكرار للآية ${key}`);
      if (errors.length > 25) break;
    }
    seenKeys.add(key);

    if (!r.text.trim()) {
      errors.push(`نص فارغ في الآية ${key}`);
    }
    if (!normalizeArabicQuranForSearch(r.text)) {
      errors.push(`لا توجد حروف عربية مقروءة في الآية ${key}`);
    }
    if (r.page > pagesCount) {
      errors.push(
        `رقم الصفحة (${r.page}) في الآية ${key} يتجاوز عدد صفحات الطبعة (${pagesCount}).`
      );
    }
    if (r.line !== undefined && r.line > linesPerPage) {
      errors.push(
        `رقم السطر (${r.line}) في الآية ${key} يتجاوز الأسطر المحددة للصفحة (${linesPerPage}).`
      );
    }

    minPage = Math.min(minPage, r.page);
    maxPage = Math.max(maxPage, r.page);
    const sKey = String(r.surah);
    surahCounts[sKey] = (surahCounts[sKey] ?? 0) + 1;
  }

  const surahCount = Object.keys(surahCounts).length;
  if (surahCount !== expectedSurahCount) {
    errors.push(
      `عدد السور المستوردة (${surahCount}) لا يطابق المطلوب للطبعة (${expectedSurahCount}).`
    );
  }
  if (rows.length !== expectedAyahCount) {
    errors.push(
      `إجمالي الآيات المستوردة (${rows.length}) لا يطابق العدد المصرّح للطبعة (${expectedAyahCount}).`
    );
  }

  for (const [surahStr, declared] of Object.entries(declaredPerSurahCounts)) {
    const actual = surahCounts[surahStr] ?? 0;
    if (actual !== declared) {
      errors.push(
        `عدد آيات السورة ${surahStr} (${actual}) لا يطابق العدد المصرّح (${declared}).`
      );
    }
  }

  if (rows.length > 0 && maxPage < pagesCount) {
    warnings.push(
      `أعلى صفحة في الملف (${maxPage}) أقل من عدد صفحات الطبعة المعلن (${pagesCount}).`
    );
  }

  const sortedRows = [...rows].sort((a, b) =>
    a.surah !== b.surah ? a.surah - b.surah : a.ayah - b.ayah
  );
  const canonicalCorpus = sortedRows
    .map((r) => `${r.surah}:${r.ayah}:${r.page}:${r.text.trim()}`)
    .join("\n");
  const manifestChecksum = crypto
    .createHash("sha256")
    .update(canonicalCorpus)
    .digest("hex");

  return {
    valid: errors.length === 0 && rows.length > 0,
    totalAyahs: rows.length,
    surahCount,
    minPage: Number.isFinite(minPage) ? minPage : 0,
    maxPage,
    manifestChecksum,
    perSurahCounts: surahCounts,
    errors: errors.slice(0, 30),
    warnings,
    samplePreview: [
      ...sortedRows.slice(0, 3),
      ...(sortedRows.length > 6 ? sortedRows.slice(-2) : []),
    ],
  };
}

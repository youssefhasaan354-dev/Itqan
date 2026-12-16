export interface EditionImportAyahPreview {
  surah: number;
  ayah: number;
  text: string;
  page: number;
  juz: number;
  line?: number;
  hafs_verse_key?: string;
}

export interface EditionImportValidationSummary {
  valid: boolean;
  totalAyahs: number;
  surahCount: number;
  minPage: number;
  maxPage: number;
  manifestChecksum: string;
  perSurahCounts: Record<string, number>;
  errors: string[];
  warnings: string[];
  samplePreview: EditionImportAyahPreview[];
}

export function generateEditionJsonTemplate(): string {
  const sample = {
    schema_version: 1,
    notes: "استبدل الآيات النموذجية بكامل النص الموثق للطبعة (١١٤ سورة).",
    ayahs: [
      {
        surah: 1,
        ayah: 1,
        text: "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ",
        page: 1,
        juz: 1,
        line: 1,
        hafs_verse_key: "1:1",
      },
      {
        surah: 1,
        ayah: 2,
        text: "ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ",
        page: 1,
        juz: 1,
        line: 2,
        hafs_verse_key: "1:2",
      },
    ],
  };
  return JSON.stringify(sample, null, 2);
}

export function generateEditionCsvTemplate(): string {
  return [
    "surah,ayah,text,page,juz,line,hafs_verse_key",
    '1,1,"بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ",1,1,1,1:1',
    '1,2,"ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ",1,1,2,1:2',
  ].join("\n");
}

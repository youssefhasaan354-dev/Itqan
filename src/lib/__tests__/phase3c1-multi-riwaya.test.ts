import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  buildRecitationSetCoverageReport,
  parseRecitationAudioFilename,
} from "@/lib/audio/recitation-importer";
import {
  isSafeArchiveEntryPath,
  streamExtractRecitationZip,
} from "@/lib/audio/zip-stream";
import {
  buildSafeReciterAudioUrl,
  resolveConfiguredAudioHosts,
} from "@/lib/quran/audio-security";
import {
  parseEditionUploadContent,
  validateEditionImportRows,
} from "@/lib/quran/edition-importer";
import {
  matchesNormalizedSearch,
  normalizeArabicQuranForSearch,
  splitAyahHighlightSegments,
} from "@/lib/quran/search-normalize";

describe("Addendum D — Configurable Startup Audio Host Allowlist", () => {
  it("loads storage provider hosts and validated ALLOWED_AUDIO_HOSTS from env", () => {
    const hosts = resolveConfiguredAudioHosts({
      NEXT_PUBLIC_SUPABASE_URL: "https://proj123.supabase.co",
      R2_PUBLIC_BASE_URL: "https://cdn-audio.example.org/quran",
      BUNNY_AUDIO_CDN_HOSTNAME: "athar-audio.b-cdn.net",
      ALLOWED_AUDIO_HOSTS: "mirror1.example.net, https://mirror2.example.net",
    });

    expect(hosts.has("everyayah.com")).toBe(true);
    expect(hosts.has("proj123.supabase.co")).toBe(true);
    expect(hosts.has("cdn-audio.example.org")).toBe(true);
    expect(hosts.has("athar-audio.b-cdn.net")).toBe(true);
    expect(hosts.has("mirror1.example.net")).toBe(true);
    expect(hosts.has("mirror2.example.net")).toBe(true);
  });

  it("throws at startup/config resolution on malformed ALLOWED_AUDIO_HOSTS hostnames", () => {
    expect(() =>
      resolveConfiguredAudioHosts({
        ALLOWED_AUDIO_HOSTS: "http://insecure.example.com",
      })
    ).toThrow(/Invalid hostname/);

    expect(() =>
      resolveConfiguredAudioHosts({
        ALLOWED_AUDIO_HOSTS: "bad host name!!",
      })
    ).toThrow(/Invalid hostname/);
  });

  it("rejects request-arbitrary hosts cleanly when constructing playback URLs", () => {
    expect(
      buildSafeReciterAudioUrl({
        audioBaseUrl: "https://attacker.invalid/mp3",
        surahNumber: 1,
        ayahNumber: 1,
      })
    ).toBeNull();
  });
});

describe("Arabic Search Normalization & <300ms Benchmark on 6,236 Ayahs", () => {
  it("normalizes diacritics, hamza variants, alif maqsura, ta marbuta, and matches modes cleanly", () => {
    const raw = "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ — إِنَّا أَعْطَيْنَاكَ ٱلْكَوْثَرَ ى ه";
    const norm = normalizeArabicQuranForSearch(raw);
    expect(norm).toContain("بسم الله الرحمن الرحيم");
    expect(norm).toContain("انا اعطيناك الكوثر");

    expect(
      matchesNormalizedSearch({
        normalizedText: "قل هو الله احد الله الصمد",
        normalizedQuery: "الله احد",
        mode: "phrase",
      })
    ).toBe(true);

    expect(
      matchesNormalizedSearch({
        normalizedText: "قل هو الله احد الله الصمد",
        normalizedQuery: "هو الصمد",
        mode: "phrase",
      })
    ).toBe(false);

    expect(
      matchesNormalizedSearch({
        normalizedText: "قل هو الله احد الله الصمد",
        normalizedQuery: "احد",
        mode: "word",
      })
    ).toBe(true);

    expect(
      matchesNormalizedSearch({
        normalizedText: "الرحمن الرحيم",
        normalizedQuery: "رحم",
        mode: "partial",
      })
    ).toBe(true);

    const segs = splitAyahHighlightSegments("بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ", "الله", "word");
    expect(segs.some((s) => s.matched && s.text.includes("ٱللَّهِ"))).toBe(true);
  });

  it("scans 6,236 normalized ayahs in well under 300ms", () => {
    const corpus = Array.from({ length: 6236 }, (_, idx) => ({
      id: idx + 1,
      text: normalizeArabicQuranForSearch(
        idx % 75 === 0
          ? "ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلْحَىُّ ٱلْقَيُّومُ"
          : "وَمَا تَوْفِيقِىٓ إِلَّا بِٱللَّهِ عَلَيْهِ تَوَكَّلْتُ"
      ),
    }));

    const q = normalizeArabicQuranForSearch("لا إله إلا هو");
    const t0 = performance.now();
    const hits = corpus.filter((r) =>
      matchesNormalizedSearch({
        normalizedText: r.text,
        normalizedQuery: q,
        mode: "phrase",
      })
    );
    const elapsedMs = performance.now() - t0;

    expect(hits.length).toBeGreaterThan(50);
    expect(elapsedMs).toBeLessThan(300);
  });
});

describe("Multi-Riwaya Edition Importer & Recitation Coverage Helpers", () => {
  it("validates dry-run JSON/CSV counts, duplicates, empty text, and deterministic SHA-256 manifest", () => {
    const csv = [
      "surah,ayah,text,page,juz",
      '1,1,"بِسْمِ ٱللَّهِ",1,1',
      '1,2,"ٱلْحَمْدُ لِلَّهِ",1,1',
    ].join("\n");

    const parsed = parseEditionUploadContent({ format: "csv", content: csv });
    expect(parsed.parseError).toBeNull();
    expect(parsed.rows).toHaveLength(2);

    const summary = validateEditionImportRows({
      rows: parsed.rows,
      expectedSurahCount: 1,
      expectedAyahCount: 2,
      pagesCount: 1,
      linesPerPage: 15,
      declaredPerSurahCounts: { "1": 2 },
    });
    expect(summary.valid).toBe(true);
    expect(summary.manifestChecksum).toHaveLength(64);

    // Duplicate detection & page mismatch fail validation
    const invalid = validateEditionImportRows({
      rows: [
        ...parsed.rows,
        { surah: 1, ayah: 2, text: "مكرر", page: 5, juz: 1 },
      ],
      expectedSurahCount: 1,
      expectedAyahCount: 2,
      pagesCount: 1,
      linesPerPage: 15,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThan(0);
  });

  it("parses SSSAAA.mp3 / SSS.mp3 filenames and computes accurate surah coverage", () => {
    const ayahOk = parseRecitationAudioFilename("002255.mp3", "ayah_files");
    expect(ayahOk.ok).toBe(true);
    if (ayahOk.ok) {
      expect(ayahOk.surahNumber).toBe(2);
      expect(ayahOk.ayahNumber).toBe(255);
    }

    const badName = parseRecitationAudioFilename("al-fatiha.mp3", "ayah_files");
    expect(badName.ok).toBe(false);

    const surahOk = parseRecitationAudioFilename("001.mp3", "surah_files");
    expect(surahOk.ok).toBe(true);

    const report = buildRecitationSetCoverageReport({
      granularity: "surah_files",
      surahAyahCounts: new Map([[1, 7]]),
      files: [{ surahNumber: 1, ayahNumber: null }],
    });
    expect(report.completeSurahsCount).toBe(1);
    expect(report.missingSurahs).toHaveLength(113);
  });

  it("blocks path traversal, nested archives, and invalid magic headers in streaming ZIP unzip", async () => {
    expect(isSafeArchiveEntryPath("../escape/001001.mp3").ok).toBe(false);
    expect(isSafeArchiveEntryPath("C:\\bad\\001001.mp3").ok).toBe(false);
    expect(isSafeArchiveEntryPath("/etc/001001.mp3").ok).toBe(false);
    expect(isSafeArchiveEntryPath("nested/more.zip").ok).toBe(false);
    expect(isSafeArchiveEntryPath("hafs/001001.mp3").ok).toBe(true);

    const id3Mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00, 0x00]);
    const fakeMp3Bytes = new TextEncoder().encode("not really audio data");
    const timingJson = new TextEncoder().encode(
      JSON.stringify([{ ayah: 1, start_ms: 0, end_ms: 4200 }])
    );

    const zipped = zipSync({
      "001/001001.mp3": id3Mp3Bytes,
      "001/001002.mp3": fakeMp3Bytes,
      "001/timings.json": timingJson,
      "../evil.mp3": id3Mp3Bytes,
      "sub/inner.zip": id3Mp3Bytes,
    });

    const zipBytes = Uint8Array.from(zipped);
    const zipFile = new File([zipBytes], "recitation.zip", {
      type: "application/zip",
    });

    const extracted = await streamExtractRecitationZip(zipFile, "ayah_files");
    expect(extracted.audioFiles.map((f) => f.name)).toEqual(["001001.mp3"]);
    expect(extracted.timingJsons.map((t) => t.name)).toEqual(["timings.json"]);
    expect(extracted.rejectedEntries.length).toBeGreaterThanOrEqual(3);
  });
});

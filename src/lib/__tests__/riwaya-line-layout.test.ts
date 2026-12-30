import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildKfgqpcPageLines,
  partitionTokensIntoLines,
  type KfgqpcLayoutBundle,
} from "@/lib/quran/riwaya-line-layout";

const SEVEN_RIWAYAT = [
  "warsh",
  "qalun",
  "shubah",
  "duri",
  "susi",
  "bazzi",
  "qunbul",
] as const;

describe("KFGQPC 15-line riwaya layout solver", () => {
  it("partitions tokens into balanced non-empty lines without dropping or reordering", () => {
    const tokens = ["أ", "ب", "ج", "د", "هـ", "و", "ز", "ح"];
    const widths = tokens.map(() => 2);
    const lines = partitionTokensIntoLines(tokens, widths, 3);
    expect(lines).toHaveLength(3);
    expect(lines.every((l) => l.length > 0)).toBe(true);
    expect(lines.flat()).toEqual(tokens);
  });

  it("builds exact constrained line slots for all 7 non-Hafs riwayat on pages 1, 2, 50, 300, 604", () => {
    for (const slug of SEVEN_RIWAYAT) {
      const file = path.join(
        process.cwd(),
        "public",
        "data",
        "riwayat-layout",
        `${slug}.json`
      );
      const bundle = JSON.parse(
        fs.readFileSync(file, "utf8")
      ) as KfgqpcLayoutBundle;

      for (const p of [1, 2, 50, 300, 604]) {
        const slots = buildKfgqpcPageLines(bundle, p);
        expect(slots.length, `${slug} p${p}`).toBeGreaterThanOrEqual(7);
        expect(slots.length, `${slug} p${p}`).toBeLessThanOrEqual(15);
        for (const s of slots) {
          expect(s.lineNumber).toBeGreaterThanOrEqual(1);
          expect(s.lineNumber).toBeLessThanOrEqual(15);
        }
        if (p >= 50) {
          expect(slots.length, `${slug} p${p} should fill 15 lines`).toBe(15);
        }
      }

      // Surah 9 (At-Tawbah) MUST NOT have a basmalah slot
      const tawbahAyah1 = bundle.ayahs.find((x) => x.s === 9 && x.a === 1)!;
      const tawbahSlots = buildKfgqpcPageLines(bundle, tawbahAyah1.p1);
      expect(
        tawbahSlots.some((s) => s.kind === "bismillah" && s.surahNumber === 9),
        `${slug} Surah 9 must omit basmalah`
      ).toBe(false);
    }
  });
});

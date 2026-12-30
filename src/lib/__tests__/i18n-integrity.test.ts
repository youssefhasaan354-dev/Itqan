import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SUPPORTED_LOCALES, pickLocalized } from "@/i18n/config";

function flattenKeys(
  obj: Record<string, unknown>,
  prefix = ""
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === "object" && v !== null && !Array.isArray(v)) {
      Object.assign(out, flattenKeys(v as Record<string, unknown>, key));
    } else if (typeof v === "string") {
      out[key] = v;
    }
  }
  return out;
}

describe("i18n integrity & Quran translation protection", () => {
  it("has complete non-empty message parity across all supported locales", () => {
    const messagesDir = path.resolve(process.cwd(), "messages");
    const arRaw = JSON.parse(
      fs.readFileSync(path.join(messagesDir, "ar.json"), "utf8")
    ) as Record<string, unknown>;
    const arFlat = flattenKeys(arRaw);
    const arKeys = Object.keys(arFlat).sort();

    for (const locale of SUPPORTED_LOCALES) {
      const filePath = path.join(messagesDir, `${locale}.json`);
      expect(fs.existsSync(filePath), `Missing messages/${locale}.json`).toBe(
        true
      );
      const raw = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<
        string,
        unknown
      >;
      const flat = flattenKeys(raw);
      const keys = Object.keys(flat).sort();

      const missing = arKeys.filter((k) => !(k in flat));
      const extra = keys.filter((k) => !(k in arFlat));
      const empty = keys.filter((k) => (flat[k] ?? "").trim().length === 0);

      expect(missing, `Missing keys in ${locale}.json`).toEqual([]);
      expect(extra, `Extra keys in ${locale}.json`).toEqual([]);
      expect(empty, `Empty values in ${locale}.json`).toEqual([]);
    }
  });

  it("falls back to Arabic when English CMS content is empty", () => {
    expect(pickLocalized("en", "مرحباً", "")).toBe("مرحباً");
    expect(pickLocalized("en", "مرحباً", "   ")).toBe("مرحباً");
    expect(pickLocalized("en", "مرحباً", "Welcome")).toBe("Welcome");
    expect(pickLocalized("ar", "مرحباً", "Welcome")).toBe("مرحباً");
    expect(pickLocalized("ar", "", "Welcome")).toBe("Welcome");
  });

  it('protects Quran text renderers with translate="no" so browser translators cannot alter verses', () => {
    const filesToCheck = [
      "src/app/(public)/page.tsx",
      "src/features/home/live-mushaf-preview.tsx",
      "src/features/mushaf/compare-qiraat-panel.tsx",
      "src/features/mushaf/mushaf-page-surface.tsx",
      "src/features/mushaf/mushaf-study-sheet.tsx",
      "src/features/mushaf/mushaf-word-popover.tsx",
      "src/features/mushaf/live-search-panel.tsx",
      "src/features/mushaf/offline-reader-fallback.tsx",
      "src/features/mushaf/tajweed-text.tsx",
      "src/features/mushaf/riwaya-flowing-reader.tsx",
    ];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(
        content.includes('translate="no"'),
        `Expected translate="no" in ${rel}`
      ).toBe(true);
    }
  });
});

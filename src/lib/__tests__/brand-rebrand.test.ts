import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_CONFIG } from "@/config/site";

describe("Brand Rename & Config Defaults (Athar Al-Quran)", () => {
  it("uses Athar Al-Quran (أثر القرآن) name, tagline, and navy_gold palette default", () => {
    expect(DEFAULT_SITE_CONFIG.platformNameAr).toBe("أثر القرآن");
    expect(DEFAULT_SITE_CONFIG.platformNameEn).toBe("Athar Al-Quran");
    expect(DEFAULT_SITE_CONFIG.taglineAr).toBe("أكاديمية تعليم القرآن الكريم");
    expect(DEFAULT_SITE_CONFIG.colorPreset).toBe("navy_gold");
  });
});

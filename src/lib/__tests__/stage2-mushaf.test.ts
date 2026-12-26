import { afterEach, describe, expect, it } from "vitest";
import { BOOKMARK_COLOR_META } from "@/features/mushaf/mushaf-index-drawer";
import {
  clearPageFontLoaderCacheForTests,
  getNeighborPagesForPreload,
  getPageFontFamilyName,
  loadPageFont,
} from "@/lib/quran/page-font-loader";

describe("Stage 2 Mushaf Page Font Loader & Bookmarks", () => {
  afterEach(() => {
    clearPageFontLoaderCacheForTests();
  });

  it("computes p-2..p+2 neighbor pages within [1..604] boundaries cleanly", () => {
    expect(getNeighborPagesForPreload(1, 604)).toEqual([1, 2, 3]);
    expect(getNeighborPagesForPreload(2, 604)).toEqual([2, 3, 1, 4]);
    expect(getNeighborPagesForPreload(300, 604)).toEqual([
      300, 301, 299, 302, 298,
    ]);
    expect(getNeighborPagesForPreload(604, 604)).toEqual([604, 603, 602]);
  });

  it("sanitizes edition slug into deterministic font family names", () => {
    expect(getPageFontFamilyName("hafs-default", 255)).toBe(
      "AtharPageFont_hafs-default_p255"
    );
    expect(getPageFontFamilyName("warsh/madani.1", 1)).toBe(
      "AtharPageFont_warsh_madani_1_p1"
    );
  });

  it("returns unavailable cleanly when pageFontBaseUrl is unset", async () => {
    const status = await loadPageFont("hafs-default", 1, null);
    expect(status).toBe("unavailable");
  });

  it("provides five distinct semantic bookmark colors with accessible labels", () => {
    const keys = Object.keys(BOOKMARK_COLOR_META);
    expect(keys).toEqual(["gold", "emerald", "ruby", "sapphire", "amber"]);
    for (const k of keys) {
      const meta = BOOKMARK_COLOR_META[k as keyof typeof BOOKMARK_COLOR_META];
      expect(meta.labelAr.length).toBeGreaterThan(0);
      expect(meta.dotClass.length).toBeGreaterThan(0);
    }
  });
});

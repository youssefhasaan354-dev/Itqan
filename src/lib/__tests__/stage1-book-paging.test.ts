import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearMushafPageCacheForTests,
  fetchAndCacheMushafPage,
  getBookPreloadWindow,
  getCachedMushafPage,
  seedMushafPageCache,
} from "@/lib/quran/page-cache";

describe("Stage 1 — Mushaf Book-Like Client Page Cache & Preloader", () => {
  afterEach(() => {
    clearMushafPageCacheForTests();
    vi.restoreAllMocks();
  });

  it("computes symmetric [current, +1, -1, +2, -2] preload windows clamped to edition bounds", () => {
    expect(getBookPreloadWindow(1, 604, 2)).toEqual([1, 2, 3]);
    expect(getBookPreloadWindow(5, 604, 2)).toEqual([5, 6, 4, 7, 3]);
    expect(getBookPreloadWindow(604, 604, 2)).toEqual([604, 603, 602]);
  });

  it("serves seeded pages immediately and deduplicates concurrent network fetches", async () => {
    seedMushafPageCache("hafs-default", {
      page: 1,
      ayahs: [
        {
          id: 1,
          surahNumber: 1,
          surahNameAr: "الفاتحة",
          ayahNumber: 1,
          verseKey: "1:1",
          textUthmani: "test",
          textUthmaniTajweed: "test",
          juz: 1,
          hizb: 1,
          page: 1,
          sajdah: null,
          words: [],
        },
      ],
      madaniLines: [],
    });

    expect(getCachedMushafPage("hafs-default", 1)?.page).toBe(1);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        page: 2,
        ayahs: [
          {
            id: 8,
            surahNumber: 2,
            surahNameAr: "البقرة",
            ayahNumber: 1,
            verseKey: "2:1",
            textUthmani: "alm",
            textUthmaniTajweed: "alm",
            juz: 1,
            hizb: 1,
            page: 2,
            sajdah: null,
            words: [],
          },
        ],
        madaniLines: [],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const [r1, r2] = await Promise.all([
      fetchAndCacheMushafPage("hafs-default", 2),
      fetchAndCacheMushafPage("hafs-default", 2),
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1?.page).toBe(2);
    expect(r2?.page).toBe(2);
    expect(getCachedMushafPage("hafs-default", 2)?.page).toBe(2);
  });
});

/**
 * Per-Page Mushaf Font Lazy Loader (`p - 2 .. p + 2`)
 *
 * Ensures that per-page glyph fonts (e.g. KFGQPC QPC V2 p1..p604.woff2) are
 * loaded lazily for the active page plus 2 neighbouring pages in each direction.
 * Never renders glyph codes before the exact FontFace confirms `"loaded"`:
 * falls back cleanly to verified Unicode KFGQPC Uthmanic Script HAFS.
 */

export type PageFontLoadState = "idle" | "loading" | "ready" | "unavailable";

const fontStateCache = new Map<string, PageFontLoadState>();
const inFlightLoads = new Map<string, Promise<PageFontLoadState>>();

export function getPageFontFamilyName(
  editionSlug: string,
  page: number
): string {
  const safeSlug = editionSlug.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `AtharPageFont_${safeSlug}_p${page}`;
}

export function getNeighborPagesForPreload(
  currentPage: number,
  totalPages: number
): number[] {
  const candidates = [
    currentPage,
    currentPage + 1,
    currentPage - 1,
    currentPage + 2,
    currentPage - 2,
  ];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const p of candidates) {
    if (p >= 1 && p <= totalPages && !seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
  }
  return out;
}

export async function loadPageFont(
  editionSlug: string,
  page: number,
  pageFontBaseUrl: string | null | undefined
): Promise<PageFontLoadState> {
  if (!pageFontBaseUrl || typeof window === "undefined") {
    return "unavailable";
  }
  const cacheKey = `${editionSlug}:${page}`;
  const cached = fontStateCache.get(cacheKey);
  if (cached === "ready" || cached === "unavailable") {
    return cached;
  }
  const pending = inFlightLoads.get(cacheKey);
  if (pending) return pending;

  const task = (async (): Promise<PageFontLoadState> => {
    fontStateCache.set(cacheKey, "loading");
    try {
      const cleanBase = pageFontBaseUrl.replace(/\/+$/, "");
      const url = `${cleanBase}/p${page}.woff2`;
      const probe = await fetch(url, {
        method: "GET",
        mode: "cors",
        cache: "force-cache",
      });
      if (!probe.ok) {
        fontStateCache.set(cacheKey, "unavailable");
        return "unavailable";
      }
      const bytes = await probe.arrayBuffer();
      const familyName = getPageFontFamilyName(editionSlug, page);
      const face = new FontFace(familyName, bytes);
      const loadedFace = await face.load();
      document.fonts.add(loadedFace);
      fontStateCache.set(cacheKey, "ready");
      return "ready";
    } catch {
      fontStateCache.set(cacheKey, "unavailable");
      return "unavailable";
    } finally {
      inFlightLoads.delete(cacheKey);
    }
  })();

  inFlightLoads.set(cacheKey, task);
  return task;
}

export function clearPageFontLoaderCacheForTests(): void {
  fontStateCache.clear();
  inFlightLoads.clear();
}

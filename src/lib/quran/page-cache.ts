import type {
  MadaniLineSlot,
  MushafAyahRecord,
} from "@/lib/quran/mushaf-helpers";

export interface MushafPagePayload {
  page: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
}

const pageCache = new Map<string, MushafPagePayload>();
const inFlightRequests = new Map<string, Promise<MushafPagePayload | null>>();
const MAX_CACHE_ENTRIES = 48;

function makeKey(editionSlug: string, page: number): string {
  return `${editionSlug}:${page}`;
}

export function getBookPreloadWindow(
  currentPage: number,
  totalPages: number,
  radius = 2
): number[] {
  const safeTotal = Math.max(1, totalPages);
  const safeCur = Math.max(1, Math.min(safeTotal, currentPage));
  const out: number[] = [safeCur];
  for (let d = 1; d <= radius; d++) {
    if (safeCur + d <= safeTotal) out.push(safeCur + d);
    if (safeCur - d >= 1) out.push(safeCur - d);
  }
  return out;
}

export function seedMushafPageCache(
  editionSlug: string,
  payload: MushafPagePayload
): void {
  if (!payload || payload.ayahs.length === 0) return;
  const key = makeKey(editionSlug, payload.page);
  if (pageCache.has(key)) {
    pageCache.delete(key);
  }
  pageCache.set(key, payload);
  while (pageCache.size > MAX_CACHE_ENTRIES) {
    const oldest = pageCache.keys().next().value;
    if (!oldest) break;
    pageCache.delete(oldest);
  }
}

export function getCachedMushafPage(
  editionSlug: string,
  page: number
): MushafPagePayload | null {
  const key = makeKey(editionSlug, page);
  const hit = pageCache.get(key);
  if (!hit) return null;
  // Refresh LRU recency
  pageCache.delete(key);
  pageCache.set(key, hit);
  return hit;
}

export async function fetchAndCacheMushafPage(
  editionSlug: string,
  page: number
): Promise<MushafPagePayload | null> {
  if (page < 1) return null;
  const cached = getCachedMushafPage(editionSlug, page);
  if (cached) return cached;

  const key = makeKey(editionSlug, page);
  const pending = inFlightRequests.get(key);
  if (pending) return pending;

  const task = (async (): Promise<MushafPagePayload | null> => {
    try {
      const qs = new URLSearchParams({
        edition: editionSlug,
        page: String(page),
      });
      const res = await fetch(`/api/mushaf/page?${qs.toString()}`, {
        method: "GET",
        cache: "force-cache",
      });
      if (!res.ok) return null;
      const json = (await res.json()) as Partial<MushafPagePayload>;
      if (
        typeof json.page !== "number" ||
        !Array.isArray(json.ayahs) ||
        json.ayahs.length === 0
      ) {
        return null;
      }
      const payload: MushafPagePayload = {
        page: json.page,
        ayahs: json.ayahs,
        madaniLines: Array.isArray(json.madaniLines) ? json.madaniLines : [],
      };
      seedMushafPageCache(editionSlug, payload);
      return payload;
    } catch {
      return null;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, task);
  return task;
}

export function clearMushafPageCacheForTests(): void {
  pageCache.clear();
  inFlightRequests.clear();
}

import "server-only";

import { unstable_cache } from "next/cache";
import { isDatabaseEnvReady } from "@/config/public-env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  filterHonestPublicMetrics,
  type HonestPublicMetric,
  type PublicPlatformRawCounts,
} from "./public-stats-helpers";

export {
  filterHonestPublicMetrics,
  PUBLIC_METRIC_MINIMUMS,
  type HonestPublicMetric,
  type PublicPlatformRawCounts,
} from "./public-stats-helpers";

async function countDistinctMushafPages(
  admin: ReturnType<typeof createSupabaseAdminClient>
): Promise<number> {
  const pageRanges: Array<[number, number]> = [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
    [3000, 3999],
    [4000, 4999],
    [5000, 5999],
    [6000, 6999],
  ];
  const batches = await Promise.all(
    pageRanges.map(([from, to]) =>
      admin.from("ayahs").select("page").range(from, to)
    )
  );
  const pages = new Set<number>();
  for (const b of batches) {
    for (const row of b.data ?? []) {
      if (typeof row.page === "number" && row.page > 0) {
        pages.add(row.page);
      }
    }
  }
  return pages.size;
}

const getCachedRawCounts = unstable_cache(
  async (): Promise<PublicPlatformRawCounts> => {
    if (!isDatabaseEnvReady()) {
      return {
        surahsCount: 0,
        ayahsCount: 0,
        pagesCount: 0,
        publishedCoursesCount: 0,
      };
    }

    const admin = createSupabaseAdminClient();
    const [surahsRes, ayahsRes, pagesCount, coursesRes] = await Promise.all([
      admin.from("surahs").select("number", { count: "exact", head: true }),
      admin.from("ayahs").select("id", { count: "exact", head: true }),
      countDistinctMushafPages(admin),
      admin
        .from("courses")
        .select("id", { count: "exact", head: true })
        .eq("status", "published")
        .is("deleted_at", null),
    ]);

    return {
      surahsCount: surahsRes.count ?? 0,
      ayahsCount: ayahsRes.count ?? 0,
      pagesCount,
      publishedCoursesCount: coursesRes.count ?? 0,
    };
  },
  ["public-platform-stats-v1"],
  { revalidate: 3600 }
);

export async function getPublicPlatformMetrics(): Promise<
  HonestPublicMetric[]
> {
  if (!isDatabaseEnvReady()) return [];
  try {
    const raw = await getCachedRawCounts();
    return filterHonestPublicMetrics(raw);
  } catch (err) {
    console.error("[public-stats] Failed querying real platform counts:", err);
    return [];
  }
}

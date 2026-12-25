export interface PublicPlatformRawCounts {
  surahsCount: number;
  ayahsCount: number;
  pagesCount: number;
  publishedCoursesCount: number;
}

export interface HonestPublicMetric {
  key: "surahs" | "ayahs" | "pages" | "courses";
  value: number;
  labelAr: string;
}

export const PUBLIC_METRIC_MINIMUMS = {
  surahs: 1,
  ayahs: 1,
  pages: 1,
  courses: 3,
} as const;

/**
 * Converts real Postgres counts into display metrics, strictly hiding any value
 * that is zero, negative, non-finite, or below its sensible minimum threshold.
 */
export function filterHonestPublicMetrics(
  counts: PublicPlatformRawCounts
): HonestPublicMetric[] {
  const metrics: HonestPublicMetric[] = [];

  if (
    Number.isFinite(counts.surahsCount) &&
    counts.surahsCount >= PUBLIC_METRIC_MINIMUMS.surahs
  ) {
    metrics.push({
      key: "surahs",
      value: Math.trunc(counts.surahsCount),
      labelAr: "سورة موثّقة",
    });
  }

  if (
    Number.isFinite(counts.ayahsCount) &&
    counts.ayahsCount >= PUBLIC_METRIC_MINIMUMS.ayahs
  ) {
    metrics.push({
      key: "ayahs",
      value: Math.trunc(counts.ayahsCount),
      labelAr: "آية بالرسم العثماني",
    });
  }

  if (
    Number.isFinite(counts.pagesCount) &&
    counts.pagesCount >= PUBLIC_METRIC_MINIMUMS.pages
  ) {
    metrics.push({
      key: "pages",
      value: Math.trunc(counts.pagesCount),
      labelAr: "صفحة مصحف المدينة",
    });
  }

  if (
    Number.isFinite(counts.publishedCoursesCount) &&
    counts.publishedCoursesCount >= PUBLIC_METRIC_MINIMUMS.courses
  ) {
    metrics.push({
      key: "courses",
      value: Math.trunc(counts.publishedCoursesCount),
      labelAr: "دورة متاحة",
    });
  }

  return metrics;
}

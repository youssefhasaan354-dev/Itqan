/**
 * SINGLE SOURCE OF TRUTH mapping short catalog slugs (used in `public/data/study/catalog.json`,
 * `/mushaf?riwaya=...`, and `study-chunks/riwayat/<slug>/full.json`) to canonical database
 * `public.riwayat.slug` values seeded in migration `0026_multi_riwaya_reciters_and_safety.sql`.
 */

export const ALL_CATALOG_RIWAYA_SLUGS = [
  "hafs",
  "shubah",
  "warsh",
  "qalun",
  "duri",
  "susi",
  "bazzi",
  "qunbul",
] as const;

export type CatalogRiwayaSlug = (typeof ALL_CATALOG_RIWAYA_SLUGS)[number];

export const CATALOG_TO_DB_RIWAYA_SLUG: Readonly<
  Record<CatalogRiwayaSlug, string>
> = {
  hafs: "hafs-an-asim",
  shubah: "shubah-an-asim",
  warsh: "warsh-an-nafi",
  qalun: "qalun-an-nafi",
  duri: "al-duri-an-abi-amr",
  susi: "al-susi-an-abi-amr",
  bazzi: "al-bazzi-an-ibn-kathir",
  qunbul: "qunbul-an-ibn-kathir",
};

export const DB_TO_CATALOG_RIWAYA_SLUG: Readonly<
  Record<string, CatalogRiwayaSlug>
> = Object.freeze(
  Object.fromEntries(
    Object.entries(CATALOG_TO_DB_RIWAYA_SLUG).map(([cat, db]) => [
      db,
      cat as CatalogRiwayaSlug,
    ])
  ) as Record<string, CatalogRiwayaSlug>
);

export function toDbRiwayaSlug(inputSlug: string): string | null {
  const clean = inputSlug.trim().toLowerCase();
  if (clean in CATALOG_TO_DB_RIWAYA_SLUG) {
    return CATALOG_TO_DB_RIWAYA_SLUG[clean as CatalogRiwayaSlug];
  }
  if (clean in DB_TO_CATALOG_RIWAYA_SLUG) {
    return clean;
  }
  return null;
}

export function toCatalogRiwayaSlug(
  inputSlug: string
): CatalogRiwayaSlug | null {
  const clean = inputSlug.trim().toLowerCase();
  if (clean in CATALOG_TO_DB_RIWAYA_SLUG) {
    return clean as CatalogRiwayaSlug;
  }
  if (clean in DB_TO_CATALOG_RIWAYA_SLUG) {
    return DB_TO_CATALOG_RIWAYA_SLUG[clean] ?? null;
  }
  return null;
}

export function resolveAllowedCatalogRiwayaSlugs(params: {
  publishedDbRiwayaSlugs: readonly string[];
  isProductionEnv: boolean;
}): {
  approvedCatalogSlugs: CatalogRiwayaSlug[];
  allowedCatalogSlugs: CatalogRiwayaSlug[];
} {
  const approvedSet = new Set<CatalogRiwayaSlug>(["hafs"]);
  for (const dbSlug of params.publishedDbRiwayaSlugs) {
    const mapped = toCatalogRiwayaSlug(dbSlug);
    if (mapped) approvedSet.add(mapped);
  }

  const approvedCatalogSlugs = ALL_CATALOG_RIWAYA_SLUGS.filter((s) =>
    approvedSet.has(s)
  );

  if (!params.isProductionEnv) {
    // Preview / dev: all 8 riwayat are readable with a clear "قيد المراجعة" label on unapproved ones.
    return {
      approvedCatalogSlugs,
      allowedCatalogSlugs: [...ALL_CATALOG_RIWAYA_SLUGS],
    };
  }

  // Production: STRICTLY only Hafs + explicitly approved (status='published') riwayat.
  return {
    approvedCatalogSlugs,
    allowedCatalogSlugs: approvedCatalogSlugs,
  };
}

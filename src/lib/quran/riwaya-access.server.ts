import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import { isProductionBookGateActive } from "@/lib/quran/rights-gate";
import {
  resolveAllowedCatalogRiwayaSlugs,
  type CatalogRiwayaSlug,
} from "@/lib/quran/riwaya-slugs";
import type { RiwayaCatalogMeta } from "@/lib/quran/study-chunks";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface LockedRiwayaCardMeta {
  slug: string;
  nameAr: string;
  ayahCountSystem: string;
  pagesCount: number;
  totalAyahs: number;
  layoutNoteAr: string;
}

export interface ServerRiwayaAccessResult {
  isProductionEnv: boolean;
  approvedCatalogSlugs: CatalogRiwayaSlug[];
  allowedCatalogSlugs: CatalogRiwayaSlug[];
  /** Full metadata passed to client ONLY for server-allowed riwayat */
  allowedRiwayat: RiwayaCatalogMeta[];
  /** Minimal display-only metadata for locked cards on /mushaf index in production (no font/bundle paths) */
  lockedRiwayatCards: LockedRiwayaCardMeta[];
}

function readCatalogRiwayat(): RiwayaCatalogMeta[] {
  try {
    const file = path.join(
      process.cwd(),
      "public",
      "data",
      "study",
      "catalog.json"
    );
    const json = JSON.parse(readFileSync(file, "utf8")) as {
      riwayat?: RiwayaCatalogMeta[];
    };
    return Array.isArray(json.riwayat) ? json.riwayat : [];
  } catch {
    return [];
  }
}

/**
 * Computes server-side riwaya access strictly from `site_settings.project_environment`
 * and explicitly approved (`status = 'published'`, `deleted_at IS NULL`) rows in `public.riwayat`.
 *
 * NOTE ON PUBLIC STORAGE FILES:
 * While this server gate blocks every application route (`?riwaya=`), index card,
 * dropdown, saved `localStorage` choice, and `/mushaf/downloads` entry for unapproved
 * riwayat in production, static files already uploaded under the public `study-chunks`
 * bucket (`riwayat/<slug>/full.json`), `public/data/riwayat-layout/*.json`, and
 * `public/fonts/riwayat/*` (including `kfgqpc/*`) remain directly downloadable by URL
 * unless excluded from production storage or moved to a private bucket.
 */
export async function getServerRiwayaAccess(): Promise<ServerRiwayaAccessResult> {
  const admin = createSupabaseAdminClient();
  const [envRes, riwayatRes] = await Promise.all([
    admin
      .from("site_settings")
      .select("project_environment")
      .limit(1)
      .maybeSingle(),
    admin
      .from("riwayat")
      .select("slug, status, deleted_at")
      .eq("status", "published")
      .is("deleted_at", null),
  ]);

  const isProductionEnv = isProductionBookGateActive(
    envRes.data?.project_environment ?? null
  );
  const publishedDbRiwayaSlugs = (riwayatRes.data ?? []).map((r) => r.slug);
  const { approvedCatalogSlugs, allowedCatalogSlugs } =
    resolveAllowedCatalogRiwayaSlugs({
      publishedDbRiwayaSlugs,
      isProductionEnv,
    });

  const allowedSet = new Set<string>(allowedCatalogSlugs);
  const catalog = readCatalogRiwayat();

  const allowedRiwayat = catalog.filter((r) => allowedSet.has(r.slug));
  const lockedRiwayatCards: LockedRiwayaCardMeta[] = catalog
    .filter((r) => !allowedSet.has(r.slug))
    .map((r) => ({
      slug: r.slug,
      nameAr: r.nameAr,
      ayahCountSystem: r.ayahCountSystem,
      pagesCount: r.pagesCount,
      totalAyahs: r.totalAyahs,
      layoutNoteAr: r.layoutNoteAr,
    }));

  return {
    isProductionEnv,
    approvedCatalogSlugs,
    allowedCatalogSlugs,
    allowedRiwayat,
    lockedRiwayatCards,
  };
}

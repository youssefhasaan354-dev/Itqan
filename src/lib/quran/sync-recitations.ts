import type { SupabaseClient } from "@supabase/supabase-js";
import { CANONICAL_AYAH_COUNT, CANONICAL_SURAH_COUNT } from "./canonical";
import type { Database } from "../supabase/types";

export interface SyncRecitationsResult {
  setsInserted: number;
  filesInserted: number;
  timingsInserted: number;
  totalSets: number;
  totalFiles: number;
  totalTimings: number;
  perSetReport: Array<{
    setId: string;
    reciterNameAr: string;
    style: string;
    status: string;
    filesCount: number;
    completeSurahsCount: number;
    timingsCount: number;
  }>;
}

/**
 * Idempotently syncs legacy `reciters` + `ayah_audio` + word segments
 * into `recitation_sets`, `recitation_files`, and `recitation_timings`,
 * safe to run any number of times on empty or partially populated DBs.
 */
export async function syncMultiRiwayaRecitations(
  supabase: SupabaseClient<Database>
): Promise<SyncRecitationsResult> {
  const { data: legacyReciters, error: recErr } = await supabase
    .from("reciters")
    .select("id")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  if (recErr) {
    throw new Error(`Failed loading reciters for sync: ${recErr.message}`);
  }

  let setsInserted = 0;
  let filesInserted = 0;
  let timingsInserted = 0;
  let totalSets = 0;
  let totalFiles = 0;
  let totalTimings = 0;

  if (!legacyReciters || legacyReciters.length === 0) {
    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "sync_legacy_reciters_to_multi_riwaya"
    );
    if (rpcErr || !rpcData) {
      throw new Error(
        `Failed syncing legacy reciters to multi-riwaya tables: ${rpcErr?.message ?? "empty RPC result"}`
      );
    }
    const stats = rpcData as {
      sets_inserted?: number;
      files_inserted?: number;
      timings_inserted?: number;
      total_sets?: number;
      total_files?: number;
      total_timings?: number;
    };
    setsInserted = Number(stats.sets_inserted ?? 0);
    filesInserted = Number(stats.files_inserted ?? 0);
    timingsInserted = Number(stats.timings_inserted ?? 0);
    totalSets = Number(stats.total_sets ?? 0);
    totalFiles = Number(stats.total_files ?? 0);
    totalTimings = Number(stats.total_timings ?? 0);
  } else {
    for (const rec of legacyReciters) {
      const { data: rpcData, error: rpcErr } = await supabase.rpc(
        "sync_legacy_reciters_to_multi_riwaya",
        { p_reciter_id: rec.id }
      );
      if (rpcErr || !rpcData) {
        throw new Error(
          `Failed syncing reciter ${rec.id} to multi-riwaya tables: ${rpcErr?.message ?? "empty RPC result"}`
        );
      }
      const stats = rpcData as {
        sets_inserted?: number;
        files_inserted?: number;
        timings_inserted?: number;
        total_sets?: number;
        total_files?: number;
        total_timings?: number;
      };
      setsInserted += Number(stats.sets_inserted ?? 0);
      filesInserted += Number(stats.files_inserted ?? 0);
      timingsInserted += Number(stats.timings_inserted ?? 0);
      totalSets = Number(stats.total_sets ?? 0);
      totalFiles = Number(stats.total_files ?? 0);
      totalTimings = Number(stats.total_timings ?? 0);
    }
  }

  const perSetReport = await collectMultiRiwayaCoverageReport(supabase);

  return {
    setsInserted,
    filesInserted,
    timingsInserted,
    totalSets,
    totalFiles,
    totalTimings,
    perSetReport,
  };
}

export async function collectMultiRiwayaCoverageReport(
  supabase: SupabaseClient<Database>
) {
  const [{ data: sets, error: setsErr }, { data: covRows, error: covErr }] =
    await Promise.all([
      supabase
        .from("recitation_sets")
        .select(
          "id, title_ar, style, status, storage_provider, reciters(name_ar)"
        )
        .eq("storage_provider", "external_cdn")
        .is("deleted_at", null)
        .order("created_at", { ascending: true }),
      supabase
        .from("recitation_set_coverage_view")
        .select("set_id, files_count, complete_surahs_count"),
    ]);

  if (setsErr) throw setsErr;
  if (covErr) throw covErr;

  const covMap = new Map(
    (covRows ?? []).map((r) => [
      r.set_id,
      {
        filesCount: Number(r.files_count ?? 0),
        completeSurahsCount: Number(r.complete_surahs_count ?? 0),
      },
    ])
  );

  const report: SyncRecitationsResult["perSetReport"] = [];

  for (const s of sets ?? []) {
    const cov = covMap.get(s.id) ?? { filesCount: 0, completeSurahsCount: 0 };
    const { count: timingsCount, error: tErr } = await supabase
      .from("recitation_timings")
      .select("id, recitation_files!inner(set_id)", {
        count: "exact",
        head: true,
      })
      .eq("recitation_files.set_id", s.id);

    if (tErr) throw tErr;

    const recObj = s.reciters as { name_ar?: string } | null;
    report.push({
      setId: s.id,
      reciterNameAr: recObj?.name_ar ?? s.title_ar,
      style: s.style,
      status: s.status,
      filesCount: cov.filesCount,
      completeSurahsCount: cov.completeSurahsCount,
      timingsCount: timingsCount ?? 0,
    });
  }

  return report;
}

/**
 * Verifies live DB multi-riwaya sync consistency when legacy reciters/ayah_audio exist:
 * every active published legacy reciter must have a synchronized external_cdn recitation_set
 * matching its ayah_audio row count and complete coverage via recitation_set_coverage_view.
 */
export async function verifyMultiRiwayaSyncCoverage(
  supabase: SupabaseClient<Database>
): Promise<SyncRecitationsResult["perSetReport"]> {
  const { count: legacyAudioCount, error: laErr } = await supabase
    .from("ayah_audio")
    .select("id", { count: "exact", head: true });
  if (laErr) throw laErr;

  const { data: legacyReciters, error: lrErr } = await supabase
    .from("reciters")
    .select("id, slug, name_ar, supports_word_sync, is_active, status")
    .eq("is_active", true)
    .eq("status", "published")
    .is("deleted_at", null);
  if (lrErr) throw lrErr;

  if ((legacyAudioCount ?? 0) === 0 || (legacyReciters ?? []).length === 0) {
    return [];
  }

  const report = await collectMultiRiwayaCoverageReport(supabase);
  if (report.length < (legacyReciters ?? []).length) {
    throw new Error(
      `VERIFY-QURAN FAILURE: Expected at least ${legacyReciters?.length} synced recitation_sets, found ${report.length}. Run \`pnpm sync-recitations\`.`
    );
  }

  for (const r of legacyReciters ?? []) {
    const { count: recAudioCount } = await supabase
      .from("ayah_audio")
      .select("id", { count: "exact", head: true })
      .eq("reciter_id", r.id);

    if ((recAudioCount ?? 0) !== CANONICAL_AYAH_COUNT) {
      throw new Error(
        `VERIFY-QURAN FAILURE: Legacy reciter ${r.slug} has ${recAudioCount ?? 0}/${CANONICAL_AYAH_COUNT} ayah_audio rows.`
      );
    }
  }

  for (const row of report) {
    if (
      row.status === "published" &&
      (row.filesCount !== CANONICAL_AYAH_COUNT ||
        row.completeSurahsCount !== CANONICAL_SURAH_COUNT)
    ) {
      throw new Error(
        `VERIFY-QURAN FAILURE: Synced set ${row.setId} (${row.reciterNameAr}) incomplete: ${row.filesCount}/${CANONICAL_AYAH_COUNT} files, ${row.completeSurahsCount}/${CANONICAL_SURAH_COUNT} surahs.`
      );
    }
  }

  return report;
}

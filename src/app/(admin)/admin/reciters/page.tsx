import { RecitersAdminClient } from "@/features/admin/reciters-admin-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { resolveAudioStorageMaxFileBytes } from "@/lib/audio/storage-limits";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminRecitersPage() {
  await requireAdminPageAccess("reciters.write");
  const admin = createSupabaseAdminClient();

  const [
    recitersRes,
    riwayatRes,
    editionsRes,
    setsRes,
    filesRes,
    surahsRes,
    coverageRes,
  ] = await Promise.all([
    admin.from("reciters").select("*").order("sort_order", { ascending: true }),
    admin
      .from("riwayat")
      .select("id, name_ar")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin.from("mushaf_editions").select("id, name_ar").is("deleted_at", null),
    admin
      .from("recitation_sets")
      .select("*")
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: false }),
    admin
      .from("recitation_files")
      .select("*")
      .order("sort_order", { ascending: true })
      .limit(1000),
    admin
      .from("surahs")
      .select("number, ayah_count")
      .order("number", { ascending: true }),
    admin
      .from("recitation_set_coverage_view")
      .select("set_id, files_count, present_surahs, complete_surahs_count"),
  ]);

  const serverCoverageBySetId: Record<
    string,
    { filesCount: number; completeSurahsCount: number; presentSurahs: number[] }
  > = {};
  for (const cov of coverageRes.data ?? []) {
    serverCoverageBySetId[cov.set_id] = {
      filesCount: cov.files_count,
      completeSurahsCount: cov.complete_surahs_count,
      presentSurahs: cov.present_surahs ?? [],
    };
  }

  return (
    <RecitersAdminClient
      initialReciters={(recitersRes.data ?? []).map((r) => ({
        id: r.id,
        slug: r.slug,
        nameAr: r.name_ar,
        nameEn: r.name_en,
        styleAr: r.style_ar,
        bioAr: r.bio_ar,
        audioBaseUrl: r.audio_base_url,
        supportsWordSync: r.supports_word_sync,
        isActive: r.is_active,
        status: r.status,
        sortOrder: r.sort_order,
        deletedAt: r.deleted_at,
      }))}
      riwayatOptions={(riwayatRes.data ?? []).map((r) => ({
        id: r.id,
        nameAr: r.name_ar,
      }))}
      editionOptions={(editionsRes.data ?? []).map((e) => ({
        id: e.id,
        nameAr: e.name_ar,
      }))}
      initialSets={(setsRes.data ?? []).map((s) => ({
        id: s.id,
        reciterId: s.reciter_id,
        riwayaId: s.riwaya_id,
        editionId: s.edition_id,
        titleAr: s.title_ar,
        style: s.style,
        granularity: s.granularity,
        storageProvider: s.storage_provider,
        storagePrefix: s.storage_prefix,
        rightsSourceText: s.rights_source_text,
        offlineAllowed: s.offline_allowed === true,
        displayOrder: s.display_order ?? 0,
        cacheVersion: s.cache_version ?? 1,
        status: s.status,
        deletedAt: s.deleted_at,
      }))}
      initialFiles={(filesRes.data ?? []).map((f) => ({
        id: f.id,
        setId: f.set_id,
        surahNumber: f.surah_number,
        ayahNumber: f.ayah_number,
        storagePath: f.storage_path,
        fileSizeBytes: f.file_size_bytes,
      }))}
      surahAyahCounts={(surahsRes.data ?? []).map((s) => ({
        surah: s.number,
        ayahCount: s.ayah_count,
      }))}
      serverCoverageBySetId={serverCoverageBySetId}
      maxUploadBytesByProvider={{
        supabase: resolveAudioStorageMaxFileBytes("supabase"),
        r2: resolveAudioStorageMaxFileBytes("r2"),
        bunny: resolveAudioStorageMaxFileBytes("bunny"),
        external_cdn: resolveAudioStorageMaxFileBytes("external_cdn"),
      }}
    />
  );
}

import { MushafAdminClient } from "@/features/admin/mushaf-admin-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { buildMushafFontUrl } from "@/lib/quran/mushaf";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminMushafPage() {
  await requireAdminPageAccess("mushaf.write");
  const admin = createSupabaseAdminClient();

  const [riwayatRes, editionsRes, importsRes, studyBooksRes, settingsRes] =
    await Promise.all([
      admin
        .from("riwayat")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      admin
        .from("mushaf_editions")
        .select("*")
        .order("display_order", { ascending: true })
        .order("created_at", { ascending: false }),
      admin
        .from("mushaf_edition_imports")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60),
      admin
        .from("tafsir_sources")
        .select(
          "id, kind, title_ar, author_ar, publisher_ar, edition_text, version_text, source_url, rights_status, cache_version, is_published, sort_order"
        )
        .order("sort_order", { ascending: true }),
      admin
        .from("site_settings")
        .select("publish_uncleared_books_in_production")
        .limit(1)
        .maybeSingle(),
    ]);

  return (
    <MushafAdminClient
      initialRiwayat={(riwayatRes.data ?? []).map((r) => ({
        id: r.id,
        slug: r.slug,
        nameAr: r.name_ar,
        nameEn: r.name_en,
        imamAr: r.imam_ar,
        rawiAr: r.rawi_ar,
        ayahCountSystem: r.ayah_count_system,
        descriptionAr: r.description_ar ?? "",
        status: r.status,
        sortOrder: r.sort_order,
        deletedAt: r.deleted_at,
      }))}
      initialEditions={(editionsRes.data ?? []).map((e) => ({
        id: e.id,
        riwayaId: e.riwaya_id,
        slug: e.slug,
        nameAr: e.name_ar,
        nameEn: e.name_en,
        publisherSource: e.publisher_source,
        licenseText: e.license_text,
        layoutSource: e.layout_source,
        pagesCount: e.pages_count,
        linesPerPage: e.lines_per_page,
        expectedAyahCount: e.expected_ayah_count,
        scriptFontAsset: e.script_font_asset,
        fontStoragePath: e.font_storage_path ?? null,
        fontUrl:
          e.script_font_asset === "custom-font"
            ? buildMushafFontUrl(e.font_storage_path)
            : e.script_font_asset === "uthmanic-hafs"
              ? "/fonts/uthmanic-hafs.woff2"
              : null,
        fontLicenseText: e.font_license_text ?? "",
        sampleVerifiedNote: e.sample_verified_note ?? "",
        isDefault: e.is_default === true,
        displayOrder: e.display_order ?? 0,
        cacheVersion: e.cache_version ?? 1,
        status: e.status,
        verifiedBy: e.verified_by ?? "",
        verifiedAt: e.verified_at,
        manifestChecksum: e.manifest_checksum,
        currentImportVersion: e.current_import_version,
        deletedAt: e.deleted_at,
      }))}
      initialImports={(importsRes.data ?? []).map((imp) => ({
        id: imp.id,
        editionId: imp.edition_id,
        versionNumber: imp.version_number,
        ayahCount: imp.ayah_count,
        manifestChecksum: imp.manifest_checksum,
        notesAr: imp.notes_ar ?? "",
        createdAt: imp.created_at,
      }))}
      initialStudyBooks={(studyBooksRes.data ?? []).map((b) => ({
        id: b.id,
        kind: b.kind,
        titleAr: b.title_ar,
        authorAr: b.author_ar,
        publisherAr: b.publisher_ar ?? "",
        editionText: b.edition_text ?? "",
        versionText: b.version_text ?? "",
        sourceUrl: b.source_url,
        rightsStatus: b.rights_status ?? "unknown",
        cacheVersion: b.cache_version ?? 1,
        isPublished: b.is_published === true,
        sortOrder: b.sort_order,
      }))}
      initialPublishUnclearedInProd={
        settingsRes.data?.publish_uncleared_books_in_production === true
      }
    />
  );
}

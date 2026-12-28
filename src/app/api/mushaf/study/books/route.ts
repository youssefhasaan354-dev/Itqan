import { NextResponse } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import {
  isBookPubliclyVisible,
  isProductionBookGateActive,
  type BookRightsStatus,
} from "@/lib/quran/rights-gate";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const revalidate = 60;

/**
 * Lightweight metadata-only endpoint returning publicly visible study books.
 *
 * SECURITY (Addendum A):
 * - `rights_status` and `permission_status` are ADMIN-ONLY and are NEVER returned here.
 * - In production, unless `site_settings.publish_uncleared_books_in_production = true`,
 *   only `rights_status = 'cleared'` books are returned.
 * - `restricted` books are never returned publicly.
 * - `cacheVersion` bumps automatically on every admin toggle so updated state takes effect instantly.
 */
export async function GET() {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json({ books: [] }, { status: 200 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ books: [] }, { status: 503 });
  }

  // Read admin-only gate flag strictly on server via admin client (never exposed to browser)
  const admin = createSupabaseAdminClient();
  const [settingsRes, booksRes] = await Promise.all([
    admin
      .from("site_settings")
      .select("project_environment, publish_uncleared_books_in_production")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("tafsir_sources")
      .select(
        "id, kind, title_ar, author_ar, era_ar, publisher_ar, edition_text, version_text, attribution_ar, source_url, rights_status, cache_version, chunks_base_path, sort_order, is_published"
      )
      .eq("is_published", true)
      .order("sort_order", { ascending: true }),
  ]);

  if (booksRes.error) {
    return NextResponse.json(
      { error: "تعذر تحميل قائمة الكتب." },
      { status: 500 }
    );
  }

  const isProd = isProductionBookGateActive(
    settingsRes.data?.project_environment ?? null
  );
  const publishUncleared =
    settingsRes.data?.publish_uncleared_books_in_production === true;

  const visible = (booksRes.data ?? []).filter((b) =>
    isBookPubliclyVisible({
      book: {
        id: b.id,
        isPublished: b.is_published === true,
        rightsStatus: (b.rights_status ?? "unknown") as BookRightsStatus,
      },
      isProductionEnv: isProd,
      publishUnclearedInProduction: publishUncleared,
    })
  );

  return NextResponse.json(
    {
      books: visible.map((b) => ({
        id: b.id,
        kind: b.kind,
        titleAr: b.title_ar,
        authorAr: b.author_ar,
        eraAr: b.era_ar,
        publisherAr: b.publisher_ar,
        editionText: b.edition_text,
        versionText: b.version_text,
        attributionAr: b.attribution_ar,
        sourceUrl: b.source_url,
        chunksBasePath: b.chunks_base_path,
        cacheVersion: b.cache_version ?? 1,
        sortOrder: b.sort_order,
      })),
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
      },
    }
  );
}

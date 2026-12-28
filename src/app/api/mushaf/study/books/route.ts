import { NextResponse } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const revalidate = 60;

/**
 * Lightweight metadata-only endpoint returning currently enabled study books
 * from `public.tafsir_sources` (NO bulk tafsir text in Postgres!).
 * Admin toggling `is_published` immediately takes effect without redeploying.
 */
export async function GET() {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json({ books: [] }, { status: 200 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json({ books: [] }, { status: 503 });
  }

  const { data, error } = await supabase
    .from("tafsir_sources")
    .select(
      "id, kind, title_ar, author_ar, era_ar, publisher_ar, edition_text, version_text, attribution_ar, source_url, permission_status, chunks_base_path, sort_order, is_published"
    )
    .eq("is_published", true)
    .order("sort_order", { ascending: true });

  if (error) {
    return NextResponse.json(
      { error: "تعذر تحميل قائمة الكتب." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      books: (data ?? []).map((b) => ({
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
        permissionStatus: b.permission_status,
        chunksBasePath: b.chunks_base_path,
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

import "server-only";

import { createSupabaseServerClient } from "./server";

export interface PublicTrackCard {
  id: string;
  slug: string;
  titleAr: string;
  subtitleAr: string | null;
  iconName: string;
  accentToken: string;
  sortOrder: number;
}

export async function getPublishedTracks(): Promise<PublicTrackCard[]> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("tracks")
      .select(
        "id, slug, title_ar, subtitle_ar, icon_name, accent_token, sort_order"
      )
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      slug: row.slug,
      titleAr: row.title_ar,
      subtitleAr: row.subtitle_ar,
      iconName: row.icon_name,
      accentToken: row.accent_token,
      sortOrder: row.sort_order,
    }));
  } catch {
    return [];
  }
}

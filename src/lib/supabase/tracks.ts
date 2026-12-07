import "server-only";

import { createSupabaseServerClient } from "./server";

export interface PublicTrackCard {
  id: string;
  slug: string;
  titleAr: string;
  subtitleAr: string | null;
  descriptionAr: string | null;
  iconName: string;
  accentToken: string;
  sortOrder: number;
}

export interface PublicCourseSummary {
  id: string;
  slug: string;
  titleAr: string;
  subtitleAr: string | null;
  level: "beginner" | "intermediate" | "advanced" | "all";
  isFree: boolean;
  priceCents: number;
  currency: string;
  estimatedHours: number;
}

export async function getPublishedTracks(): Promise<PublicTrackCard[]> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from("tracks")
      .select(
        "id, slug, title_ar, subtitle_ar, description_ar, icon_name, accent_token, sort_order"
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
      descriptionAr: row.description_ar,
      iconName: row.icon_name,
      accentToken: row.accent_token,
      sortOrder: row.sort_order,
    }));
  } catch {
    return [];
  }
}

export async function getPublishedTrackWithCourses(slug: string): Promise<{
  track: PublicTrackCard;
  courses: PublicCourseSummary[];
} | null> {
  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) return null;

    const { data: trackRow, error: trackErr } = await supabase
      .from("tracks")
      .select(
        "id, slug, title_ar, subtitle_ar, description_ar, icon_name, accent_token, sort_order"
      )
      .eq("slug", slug)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle();

    if (trackErr || !trackRow) return null;

    const { data: courseRows } = await supabase
      .from("courses")
      .select(
        "id, slug, title_ar, subtitle_ar, level, is_free, price_cents, currency, estimated_hours"
      )
      .eq("track_id", trackRow.id)
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    return {
      track: {
        id: trackRow.id,
        slug: trackRow.slug,
        titleAr: trackRow.title_ar,
        subtitleAr: trackRow.subtitle_ar,
        descriptionAr: trackRow.description_ar,
        iconName: trackRow.icon_name,
        accentToken: trackRow.accent_token,
        sortOrder: trackRow.sort_order,
      },
      courses: (courseRows ?? []).map((c) => ({
        id: c.id,
        slug: c.slug,
        titleAr: c.title_ar,
        subtitleAr: c.subtitle_ar,
        level: c.level,
        isFree: c.is_free,
        priceCents: c.price_cents,
        currency: c.currency,
        estimatedHours: Number(c.estimated_hours),
      })),
    };
  } catch {
    return null;
  }
}

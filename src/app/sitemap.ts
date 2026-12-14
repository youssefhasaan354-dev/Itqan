import type { MetadataRoute } from "next";
import { getPublicEnv } from "@/config/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl =
    getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";

  const staticPaths = [
    "",
    "/courses",
    "/mushaf",
    "/blog",
    "/live-sessions",
    "/quran-sources",
    "/privacy",
    "/terms",
  ];

  const entries: MetadataRoute.Sitemap = staticPaths.map((p) => ({
    url: `${baseUrl}${p}`,
    changeFrequency: "weekly",
    priority: p === "" ? 1 : 0.8,
  }));

  try {
    const admin = createSupabaseAdminClient();
    const [{ data: tracks }, { data: courses }, { data: posts }] =
      await Promise.all([
        admin
          .from("tracks")
          .select("slug, updated_at")
          .eq("status", "published")
          .is("deleted_at", null),
        admin
          .from("courses")
          .select("slug, updated_at")
          .eq("status", "published")
          .is("deleted_at", null),
        admin
          .from("posts")
          .select("slug, updated_at")
          .eq("status", "published")
          .is("deleted_at", null),
      ]);

    for (const t of tracks ?? []) {
      entries.push({
        url: `${baseUrl}/tracks/${t.slug}`,
        lastModified: new Date(t.updated_at),
        priority: 0.7,
      });
    }
    for (const c of courses ?? []) {
      entries.push({
        url: `${baseUrl}/courses/${c.slug}`,
        lastModified: new Date(c.updated_at),
        priority: 0.85,
      });
    }
    for (const post of posts ?? []) {
      entries.push({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.updated_at),
        priority: 0.65,
      });
    }
  } catch {
    // Offline build fallback cleanly returns static routes only
  }

  return entries;
}

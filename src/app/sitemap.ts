import type { MetadataRoute } from "next";
import { getPublicEnv, isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  if (!isDatabaseEnvReady()) {
    return [];
  }

  const baseUrl =
    getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";

  const siteConfig = await getSiteConfig();
  const staticPaths: string[] = [];

  if (isVisibilityEnabled(siteConfig, "page_home")) staticPaths.push("");
  if (isVisibilityEnabled(siteConfig, "page_courses")) {
    staticPaths.push("/courses");
  }
  if (isVisibilityEnabled(siteConfig, "page_mushaf")) {
    staticPaths.push("/mushaf");
  }
  if (isVisibilityEnabled(siteConfig, "page_blog")) staticPaths.push("/blog");
  if (isVisibilityEnabled(siteConfig, "page_live_sessions")) {
    staticPaths.push("/live-sessions");
  }
  if (isVisibilityEnabled(siteConfig, "page_about")) staticPaths.push("/about");
  if (isVisibilityEnabled(siteConfig, "page_faq")) staticPaths.push("/faq");
  if (isVisibilityEnabled(siteConfig, "page_teachers")) {
    staticPaths.push("/teachers");
  }
  if (isVisibilityEnabled(siteConfig, "page_pricing")) {
    staticPaths.push("/pricing");
  }
  if (isVisibilityEnabled(siteConfig, "page_contact")) {
    staticPaths.push("/contact");
  }
  if (isVisibilityEnabled(siteConfig, "page_events")) {
    staticPaths.push("/events");
  }
  if (isVisibilityEnabled(siteConfig, "page_competitions")) {
    staticPaths.push("/competitions");
  }
  if (isVisibilityEnabled(siteConfig, "page_kids_corner")) {
    staticPaths.push("/kids");
  }
  if (isVisibilityEnabled(siteConfig, "page_prayer_times")) {
    staticPaths.push("/prayer-times");
  }
  if (isVisibilityEnabled(siteConfig, "page_placement_test")) {
    staticPaths.push("/placement");
  }
  if (isVisibilityEnabled(siteConfig, "page_join_teacher")) {
    staticPaths.push("/join-teacher");
  }
  if (isVisibilityEnabled(siteConfig, "page_admissions")) {
    staticPaths.push("/admissions");
  }
  if (isVisibilityEnabled(siteConfig, "page_library")) {
    staticPaths.push("/library");
  }
  if (isVisibilityEnabled(siteConfig, "page_ijazah")) {
    staticPaths.push("/ijazah");
  }
  if (isVisibilityEnabled(siteConfig, "page_quran_sources")) {
    staticPaths.push("/quran-sources");
  }
  if (isVisibilityEnabled(siteConfig, "page_privacy_terms")) {
    staticPaths.push("/privacy", "/terms");
  }

  const entries: MetadataRoute.Sitemap = staticPaths.map((p) => ({
    url: `${baseUrl}${p}`,
    changeFrequency: "weekly",
    priority: p === "" ? 1 : 0.8,
  }));

  try {
    const admin = createSupabaseAdminClient();
    const showCourses = isVisibilityEnabled(siteConfig, "page_courses");
    const showBlog = isVisibilityEnabled(siteConfig, "page_blog");

    const [tracksRes, coursesRes, postsRes] = await Promise.all([
      showCourses
        ? admin
            .from("tracks")
            .select("slug, updated_at")
            .eq("status", "published")
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      showCourses
        ? admin
            .from("courses")
            .select("slug, updated_at")
            .eq("status", "published")
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
      showBlog
        ? admin
            .from("posts")
            .select("slug, updated_at")
            .eq("status", "published")
            .is("deleted_at", null)
        : Promise.resolve({ data: [] }),
    ]);

    for (const t of tracksRes.data ?? []) {
      entries.push({
        url: `${baseUrl}/tracks/${t.slug}`,
        lastModified: new Date(t.updated_at),
        priority: 0.7,
      });
    }
    for (const c of coursesRes.data ?? []) {
      entries.push({
        url: `${baseUrl}/courses/${c.slug}`,
        lastModified: new Date(c.updated_at),
        priority: 0.85,
      });
    }
    for (const post of postsRes.data ?? []) {
      entries.push({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.updated_at),
        priority: 0.65,
      });
    }
  } catch {
    // Offline build fallback cleanly returns filtered static routes
  }

  return entries;
}

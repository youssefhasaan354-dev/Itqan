import { requireAdminPageAccess } from "@/lib/auth/session";
import type { AyahReference } from "@/lib/quran/refs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { BlogClient, type AdminPostRow } from "@/features/admin/blog-client";

export default async function AdminBlogPage() {
  await requireAdminPageAccess("blog.write");
  const admin = createSupabaseAdminClient();

  const [postsRes, mediaRes] = await Promise.all([
    admin
      .from("posts")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(200),
    admin
      .from("media_assets")
      .select("id, file_name, storage_path, mime_type")
      .eq("status", "ready")
      .is("deleted_at", null)
      .like("mime_type", "image/%")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const initialPosts: AdminPostRow[] = (postsRes.data ?? []).map((p) => ({
    id: p.id,
    slug: p.slug,
    titleAr: p.title_ar,
    excerptAr: p.excerpt_ar ?? "",
    bodyHtml: p.body_html,
    ayahRefs: Array.isArray(p.ayah_refs)
      ? (p.ayah_refs as unknown as AyahReference[])
      : [],
    coverMediaId: p.cover_media_id,
    category: p.category,
    tags: p.tags ?? [],
    seoTitleAr: p.seo_title_ar ?? "",
    seoDescriptionAr: p.seo_description_ar ?? "",
    status: p.status,
    publishedAt: p.published_at,
    deletedAt: p.deleted_at,
    updatedAt: p.updated_at,
  }));

  const imageMediaOptions = (mediaRes.data ?? []).map((m) => ({
    id: m.id,
    fileName: m.file_name,
    storagePath: m.storage_path,
  }));

  return (
    <BlogClient
      initialPosts={initialPosts}
      imageMediaOptions={imageMediaOptions}
    />
  );
}

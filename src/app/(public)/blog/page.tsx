import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AyahMedallion } from "@/components/shared/ayah-medallion";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { isVisibilityEnabled } from "@/config/site";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "المدونة والمقالات",
  description: "مقالات علمية في التجويد وعلوم القرآن ومنهجية الحفظ والمراجعة.",
};

export const dynamic = "force-dynamic";

export default async function PublicBlogPage() {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_blog")) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const { data: posts } = supabase
    ? await supabase
        .from("posts")
        .select("id, slug, title_ar, excerpt_ar, category, published_at")
        .eq("status", "published")
        .is("deleted_at", null)
        .order("published_at", { ascending: false, nullsFirst: false })
        .limit(50)
    : { data: [] };

  const visiblePosts = posts ?? [];

  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-8">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          المدونة والمقالات العلمية
        </h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          مقالات في التجويد وعلوم القرآن ومنهجية الحفظ والمراجعة.
        </p>
      </div>

      {visiblePosts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-10 text-center text-sm text-[var(--text-muted)]">
          لا توجد مقالات منشورة في الوقت الحالي.
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {visiblePosts.map((post, idx) => (
            <Link
              key={post.id}
              href={`/blog/${post.slug}`}
              className="sacred-card card-light-sweep rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-[var(--accent-gold)]">
                  {post.category}
                </p>
                <AyahMedallion
                  number={idx + 1}
                  numeralStyle={siteConfig.numeralStyle}
                  size="sm"
                />
              </div>
              <GoldHairline className="my-3" />
              <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                {post.title_ar}
              </h2>
              {post.excerpt_ar && (
                <p className="mt-2 line-clamp-3 text-sm text-[var(--text-muted)]">
                  {post.excerpt_ar}
                </p>
              )}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

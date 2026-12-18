import Link from "next/link";
import { notFound } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import { formatAyahRefBadge, type AyahReference } from "@/lib/quran/refs";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export default async function PublicBlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_blog")) {
    notFound();
  }

  const { slug } = await params;
  const supabase = await createSupabaseServerClient();
  if (!supabase) notFound();

  const { data: post } = await supabase
    .from("posts")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();

  if (!post) notFound();

  const ayahRefs = Array.isArray(post.ayah_refs)
    ? (post.ayah_refs as unknown as AyahReference[])
    : [];

  const ayahQuotes: Array<{ badge: string; lines: string[] }> = [];
  for (const ref of ayahRefs.slice(0, 10)) {
    const { data: rows } = await supabase
      .from("ayahs")
      .select("text_uthmani, ayah_number")
      .eq("surah_number", ref.surah)
      .gte("ayah_number", ref.from_ayah)
      .lte("ayah_number", ref.to_ayah)
      .order("ayah_number", { ascending: true });
    if (rows && rows.length > 0) {
      ayahQuotes.push({
        badge: formatAyahRefBadge(ref),
        lines: rows.map((r) => `${r.text_uthmani} (${r.ayah_number})`),
      });
    }
  }

  const safeHtml = sanitizeRichHtml(post.body_html);

  return (
    <article className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <Link
        href="/blog"
        className="text-xs font-medium text-[var(--accent-gold)] hover:underline"
      >
        ← العودة إلى المدونة
      </Link>

      <div className="mt-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-8">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          {post.title_ar}
        </h1>
        {post.published_at && (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            نُشر في {new Date(post.published_at).toLocaleDateString("ar-EG")}
          </p>
        )}

        <div className="gold-hairline my-6" aria-hidden="true" />

        <div
          className="space-y-4 leading-relaxed text-[var(--text-secondary)]"
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />

        {ayahQuotes.length > 0 && (
          <div className="mt-8 space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-5">
            <h2 className="text-sm font-bold text-[var(--accent-gold)]">
              الشواهد القرآنية الموثّقة
            </h2>
            {ayahQuotes.map((q) => (
              <div key={q.badge} className="space-y-1">
                <p className="text-xs font-semibold text-[var(--text-muted)]">
                  {q.badge}
                </p>
                <p
                  className="font-quran text-xl leading-loose text-[var(--text-primary)]"
                  dir="rtl"
                >
                  {q.lines.join(" ")}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

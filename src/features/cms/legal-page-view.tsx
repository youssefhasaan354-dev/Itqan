import { notFound } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export async function LegalPageView({
  pageKey,
  fallbackTitle,
}: {
  pageKey: "privacy" | "terms";
  fallbackTitle: string;
}) {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_privacy_terms")) {
    notFound();
  }

  const supabase = await createSupabaseServerClient();
  const res = supabase
    ? await supabase
        .from("pages_content")
        .select("content, updated_at")
        .eq("page_key", pageKey)
        .eq("section_key", "main")
        .eq("status", "published")
        .is("deleted_at", null)
        .maybeSingle()
    : null;

  const content = (res?.data?.content ?? {}) as Record<string, unknown>;
  const titleAr =
    typeof content.title_ar === "string" ? content.title_ar : fallbackTitle;
  const rawBody =
    typeof content.body_html === "string"
      ? content.body_html
      : `<p>تُعدّ هذه الصفحة والالتزامات التنظيمية الخاصة بأكاديمية <strong>${siteConfig.platformNameAr}</strong> وسيُحدّث نصها قريباً بإذن الله.</p>`;
  const safeHtml = sanitizeRichHtml(rawBody);

  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-8">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          {titleAr}
        </h1>
        {res?.data?.updated_at && (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            آخر تحديث:{" "}
            {new Date(res.data.updated_at).toLocaleDateString("ar-EG")}
          </p>
        )}
        <div className="gold-hairline my-6" aria-hidden="true" />
        <div
          className="prose prose-sm max-w-none space-y-4 leading-relaxed text-[var(--text-secondary)]"
          // Sanitized through strict allowlist sanitizer on both write & render
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "عن المنصة",
  description: "رسالة الأكاديمية ومنهجيتها في تعليم القرآن الكريم.",
};

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_about")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const { data: rows } = await admin
    .from("pages_content")
    .select("page_key, section_key, content")
    .in("page_key", ["about", "home"])
    .eq("status", "published")
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  const aboutRows = (rows ?? []).filter(
    (r) => r.page_key === "about" || r.section_key === "about"
  );

  const nonEmptySections = aboutRows
    .map((row) => {
      const c =
        typeof row.content === "object" &&
        row.content !== null &&
        !Array.isArray(row.content)
          ? (row.content as Record<string, unknown>)
          : {};
      const title = typeof c.title_ar === "string" ? c.title_ar.trim() : "";
      const body = typeof c.body_ar === "string" ? c.body_ar.trim() : "";
      const items = Array.isArray(c.items) ? c.items : [];
      if (!title && !body && items.length === 0) return null;
      return {
        key: `${row.page_key}-${row.section_key}`,
        title,
        body,
        items,
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold text-[var(--accent-gold)]">
          {siteConfig.platformNameAr}
        </p>
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          عن المنصة
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          {siteConfig.taglineAr}
        </p>
      </header>

      {nonEmptySections.length === 0 ? (
        <EmptyState
          title="محتوى هذه الصفحة قيد المراجعة والإعداد"
          description="تُنشر تفاصيل التعريف والمنهجية بعد مراجعتها واعتمادها في إدارة المحتوى."
        />
      ) : (
        <div className="space-y-6">
          {nonEmptySections.map((sec) => (
            <section
              key={sec.key}
              className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 sm:p-8"
            >
              {sec.title && (
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  {sec.title}
                </h2>
              )}
              {sec.body && (
                <p className="text-sm leading-relaxed whitespace-pre-line text-[var(--text-secondary)]">
                  {sec.body}
                </p>
              )}
              {sec.items.length > 0 && (
                <ul className="grid gap-3 pt-2 sm:grid-cols-2">
                  {sec.items.map((item, idx) => {
                    const obj =
                      typeof item === "object" && item !== null
                        ? (item as Record<string, unknown>)
                        : {};
                    const t =
                      typeof obj.title_ar === "string"
                        ? obj.title_ar.trim()
                        : "";
                    const d =
                      typeof obj.body_ar === "string" ? obj.body_ar.trim() : "";
                    if (!t && !d) return null;
                    return (
                      <li
                        key={idx}
                        className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                      >
                        {t && (
                          <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                            {t}
                          </h3>
                        )}
                        {d && (
                          <p className="mt-1 text-xs leading-relaxed text-[var(--text-muted)]">
                            {d}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

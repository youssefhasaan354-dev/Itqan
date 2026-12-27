import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, ExternalLink } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { getExternalProviderLabelAr } from "@/lib/links/external-links";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "المكتبة الرقمية",
};

const CATEGORY_LABELS: Record<string, string> = {
  all: "الكل",
  books: "الكتب",
  mutun: "المتون",
  tajweed: "التجويد",
  audio: "الصوتيات",
  other: "مراجع أخرى",
};

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ cat?: string; q?: string }>;
}) {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, sp] = await Promise.all([getSiteConfig(), searchParams]);
  if (!isVisibilityEnabled(siteConfig, "page_library")) {
    notFound();
  }

  const activeCat = sp.cat && sp.cat in CATEGORY_LABELS ? sp.cat : "all";
  const query = (sp.q ?? "").trim();

  const admin = createSupabaseAdminClient();
  let dbQuery = admin
    .from("library_items")
    .select("*")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (activeCat !== "all") {
    dbQuery = dbQuery.eq(
      "category",
      activeCat as "books" | "mutun" | "tajweed" | "audio" | "other"
    );
  }
  if (query) {
    dbQuery = dbQuery.ilike("title_ar", `%${query}%`);
  }

  const { data: items } = await dbQuery;

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-6xl space-y-6 px-4 py-12 sm:px-6"
    >
      <div className="space-y-2 text-center">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          المكتبة الرقمية
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          روابط خارجية موثّقة لكتب التجويد والمتون والمواد الصوتية مع بيان المصدر
          والترخيص.
        </p>
      </div>

      <form className="flex flex-wrap items-center justify-center gap-2">
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="ابحث باسم الكتاب أو المتن..."
          className="w-full max-w-xs rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-sm"
        />
        <input type="hidden" name="cat" value={activeCat} />
        <button
          type="submit"
          className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
        >
          بحث
        </button>
      </form>

      <div className="flex flex-wrap justify-center gap-2 text-xs">
        {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
          <Link
            key={key}
            href={`/library?cat=${key}${query ? `&q=${encodeURIComponent(query)}` : ""}`}
            className={`rounded-full border px-4 py-1.5 font-medium transition-colors ${
              activeCat === key
                ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      {!items || items.length === 0 ? (
        <EmptyState
          title="لا توجد مراجع منشورة حالياً"
          description="ستظهر الكتب والمتون المعتمدة فور نشرها من إدارة الأكاديمية."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <BookOpen className="h-5 w-5 shrink-0 text-[var(--accent-gold)]" />
                  <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-[11px]">
                    {CATEGORY_LABELS[item.category] ?? item.category}
                  </span>
                </div>
                <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                  {item.title_ar}
                </h2>
                {item.author_ar && (
                  <p className="text-xs font-medium text-[var(--accent-gold)]">
                    {item.author_ar}
                  </p>
                )}
                {item.description_ar && (
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    {item.description_ar}
                  </p>
                )}
                {item.source_license_note && (
                  <p className="rounded-lg bg-[var(--bg-primary)] px-2.5 py-1.5 text-[11px] text-[var(--text-muted)]">
                    المصدر/الترخيص: {item.source_license_note}
                  </p>
                )}
              </div>
              <a
                href={item.external_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)] transition-colors hover:bg-[var(--accent-gold)]/10"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>فتح عبر {getExternalProviderLabelAr(item.provider)}</span>
              </a>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

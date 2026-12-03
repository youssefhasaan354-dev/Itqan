import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export const metadata: Metadata = {
  title: "مصادر النص القرآني والتلاوات",
  description:
    "توثيق مصادر النص القرآني العثماني والتجويد والتلاوات الصوتية المعتمدة في المنصة.",
};

export default async function QuranSourcesPage() {
  const t = await getTranslations("quranSources");

  return (
    <section className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="space-y-4">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl">
          {t("title")}
        </h1>
        <p className="text-base leading-relaxed text-[var(--text-secondary)]">
          {t("subtitle")}
        </p>
      </div>

      <div className="gold-hairline my-8" aria-hidden="true" />

      <div className="grid gap-6">
        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {t("primaryTextTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("primaryTextBody")}
          </p>
          <ul className="mt-4 list-disc space-y-1 ps-5 text-xs text-[var(--text-muted)]">
            <li>
              <a
                href="https://quran.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                Quran.com API v4 (Uthmani &amp; Tajweed Editions)
              </a>
            </li>
            <li>
              <a
                href="https://alquran.cloud"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                AlQuran Cloud (Cross-check Verification Edition)
              </a>
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {t("audioTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("audioBody")}
          </p>
          <ul className="mt-4 list-disc space-y-1 ps-5 text-xs text-[var(--text-muted)]">
            <li>
              <a
                href="https://everyayah.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                EveryAyah.com
              </a>
            </li>
            <li>
              <a
                href="https://api.quran.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline-offset-4 hover:underline"
              >
                Quran.com Audio &amp; Word Timing Segments
              </a>
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <h2 className="font-display text-xl font-bold text-[var(--accent-gold)]">
            {t("fontTitle")}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            {t("fontBody")}
          </p>
        </article>
      </div>
    </section>
  );
}

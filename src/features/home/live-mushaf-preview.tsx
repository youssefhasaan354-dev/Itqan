import Link from "next/link";
import { BookOpen } from "lucide-react";
import { SacredReveal } from "@/components/motion/sacred-motion";
import { AyahMedallion } from "@/components/shared/ayah-medallion";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import type { HomeMushafPreviewData } from "@/lib/quran/mushaf";

/**
 * Live DB-backed Mushaf preview block for the Home page.
 * Renders verses strictly from Postgres `ayahs` with `uthmanic-hafs.woff2` (`.quran-text`).
 * Strictly keeps Quranic text static (only whole-container reveal, zero per-word/char animation).
 */
export function LiveMushafPreview({
  preview,
  numeralStyle,
  heading,
  subtitle,
  ctaLabel,
}: {
  preview: HomeMushafPreviewData;
  numeralStyle: NumeralStyle;
  heading: string;
  subtitle: string;
  ctaLabel: string;
}) {
  return (
    <section
      data-home-mushaf-preview="true"
      className="mx-auto max-w-5xl px-4 py-14 sm:px-6 lg:px-8"
    >
      <SacredReveal className="mb-7 text-center">
        <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
          {heading}
        </h2>
        <p className="mt-2 text-sm text-[var(--text-muted)]">{subtitle}</p>
      </SacredReveal>

      <SacredReveal>
        <div className="sacred-card rounded-3xl border-2 border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 sm:p-10">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4 text-xs">
            <span className="inline-flex items-center gap-2 font-bold text-[var(--accent-gold)]">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>سورة {preview.surahNameAr}</span>
            </span>
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1 text-[var(--text-muted)]">
              الصفحة {formatDigits(preview.page, numeralStyle)}
            </span>
          </div>

          <div
            dir="rtl"
            lang="ar"
            translate="no"
            className="quran-text rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)]/75 px-5 py-7 text-center text-2xl text-[var(--text-primary)] sm:px-8 sm:text-3xl"
          >
            {preview.ayahs.map((ayah) => (
              <span
                key={ayah.verseKey}
                data-verse-key={ayah.verseKey}
                className="inline"
              >
                {ayah.textUthmani}{" "}
                <AyahMedallion
                  number={ayah.ayahNumber}
                  numeralStyle={numeralStyle}
                  size="sm"
                  className="mx-1 align-middle"
                />{" "}
              </span>
            ))}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-muted)]">
              عرض حي مباشرةً من جدول الآيات العثماني الموثَّق بالرسم التوقيفي.
            </p>
            <Link
              href={`/mushaf?page=${preview.page}`}
              className="inline-flex h-10 items-center rounded-full bg-[var(--accent-primary)] px-6 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
            >
              {ctaLabel}
            </Link>
          </div>
        </div>
      </SacredReveal>
    </section>
  );
}

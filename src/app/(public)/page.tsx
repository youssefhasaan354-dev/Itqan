import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/shared/empty-state";
import { GeometricPattern } from "@/components/shared/geometric-pattern";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { formatDigits } from "@/lib/numerals";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import { getPublishedTracks } from "@/lib/supabase/tracks";

export default async function HomePage() {
  const [t, siteConfig, tracks] = await Promise.all([
    getTranslations("home"),
    getSiteConfig(),
    getPublishedTracks(),
  ]);

  return (
    <div className="relative overflow-hidden">
      <section className="relative mx-auto flex min-h-[72dvh] max-w-7xl flex-col items-center justify-center px-4 py-20 text-center sm:px-6 lg:px-8">
        <GeometricPattern className="absolute -top-16 h-[520px] w-[520px]" />

        <div className="relative z-10 mx-auto max-w-3xl space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)]/85 px-4 py-1.5 text-xs font-medium text-[var(--accent-gold)]">
            <span aria-hidden="true">۞</span>
            <span>
              {siteConfig.platformNameAr} — {t("eyebrow")}
            </span>
          </div>

          <h1 className="font-display text-4xl leading-tight font-bold text-[var(--text-primary)] sm:text-5xl lg:text-6xl">
            {t("headline")}
          </h1>

          <p className="mx-auto max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
            {t("subtitle")}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4 pt-3">
            <Link
              href="/register"
              className="inline-flex h-12 items-center rounded-full bg-[var(--accent-primary)] px-7 text-sm font-semibold text-[var(--accent-primary-fg)] shadow-sm transition-opacity hover:opacity-90"
            >
              {t("primaryCta")}
            </Link>
            <Link
              href="/quran-sources"
              className="inline-flex h-12 items-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-7 text-sm font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--gold)]"
            >
              {t("secondaryCta")}
            </Link>
          </div>
        </div>
      </section>

      <GoldHairline className="mx-auto max-w-5xl" />

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="mb-10 text-center">
          <h2 className="font-display text-2xl font-bold text-[var(--text-primary)] sm:text-3xl">
            {t("tracksHeading")}
          </h2>
          <p className="mt-2 text-sm text-[var(--text-muted)]">
            {t("tracksSubtitle")}
          </p>
        </div>

        {tracks.length === 0 ? (
          <EmptyState
            title={t("emptyTracksTitle")}
            description={t("emptyTracksDescription")}
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {tracks.map((track, index) => (
              <Link
                key={track.id}
                href={`/tracks/${track.slug}`}
                className="group flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 transition-colors hover:border-[var(--border-gold)]"
              >
                <div>
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-gold)] text-xs font-bold text-[var(--accent-gold)]">
                    {formatDigits(index + 1, siteConfig.numeralStyle)}
                  </span>
                  <h3 className="font-display mt-4 text-lg font-bold text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent-gold)]">
                    {track.titleAr}
                  </h3>
                  {track.subtitleAr && (
                    <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">
                      {track.subtitleAr}
                    </p>
                  )}
                </div>
                <span className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-gold)]">
                  <span>{t("exploreTrack")}</span>
                  <span aria-hidden="true">←</span>
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

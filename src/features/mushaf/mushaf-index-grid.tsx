"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BookMarked,
  BookOpen,
  CheckCircle2,
  Download,
  Lock,
} from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import type { LockedRiwayaCardMeta } from "@/lib/quran/riwaya-access.server";
import type { RiwayaCatalogMeta } from "@/lib/quran/study-chunks";

export const MUSHAF_LAST_RIWAYA_KEY = "athar-mushaf-last-riwaya-v1";
const GUEST_LAST_READ_KEY = "athar-mushaf-last-read-v1";

interface MushafIndexGridProps {
  /** Strictly server-allowed riwayat that the user may open & download */
  riwayat: RiwayaCatalogMeta[];
  /** Minimal display-only metadata for locked cards in production (no open/download) */
  lockedCards?: LockedRiwayaCardMeta[];
  isProductionEnv: boolean;
  /** Catalog slugs explicitly approved (`status = 'published'`) in DB `riwayat` */
  approvedRiwayaSlugs: string[];
  numeralStyle: NumeralStyle;
  onOpenRiwaya: (slug: string, page?: number) => void;
}

export function MushafIndexGrid({
  riwayat,
  lockedCards = [],
  isProductionEnv,
  approvedRiwayaSlugs,
  numeralStyle,
  onOpenRiwaya,
}: MushafIndexGridProps) {
  const [savedPages, setSavedPages] = useState<Record<string, number>>({});
  const [lastRiwayaSlug, setLastRiwayaSlug] = useState<string | null>(null);

  useEffect(() => {
    const allowedSet = new Set(riwayat.map((r) => r.slug));
    try {
      const nextPages: Record<string, number> = {};
      const hafsRaw = localStorage.getItem(GUEST_LAST_READ_KEY);
      if (hafsRaw) {
        const parsed = Number.parseInt(hafsRaw, 10);
        if (parsed >= 1 && parsed <= 604) nextPages.hafs = parsed;
      }
      for (const r of riwayat) {
        if (r.slug === "hafs") continue;
        const raw = localStorage.getItem(`athar-riwaya-last-page-${r.slug}`);
        if (raw) {
          const parsed = Number.parseInt(raw, 10);
          if (parsed >= 1 && parsed <= r.pagesCount) {
            nextPages[r.slug] = parsed;
          }
        }
      }
      setSavedPages(nextPages);
      const rawLast = localStorage.getItem(MUSHAF_LAST_RIWAYA_KEY);
      if (rawLast && allowedSet.has(rawLast)) {
        setLastRiwayaSlug(rawLast);
      } else if (rawLast) {
        // Clear stale locked choice in production
        localStorage.removeItem(MUSHAF_LAST_RIWAYA_KEY);
        setLastRiwayaSlug(null);
      }
    } catch {
      // ignore storage errors
    }
  }, [riwayat]);

  const approvedSet = new Set(approvedRiwayaSlugs);

  return (
    <section
      aria-label="فهرس المصاحف والروايات"
      data-mushaf-index="true"
      className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8"
    >
      <div className="space-y-2 text-center">
        <BookMarked
          className="mx-auto h-9 w-9 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          فهرس المصاحف الشريفة
        </h1>
        <p className="mx-auto max-w-2xl text-sm text-[var(--text-muted)]">
          اختر الرواية التي ترغب في تلاوتها ودراستها. يُحفَظ اختيارك تلقائياً
          لمتابعة القراءة مباشرة، ويمكنك العودة إلى هذا الفهرس في أي وقت.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {riwayat.map((r) => {
          const isHafs = r.slug === "hafs";
          const isApproved = isHafs || approvedSet.has(r.slug);
          const savedPage = savedPages[r.slug];
          const isLast = lastRiwayaSlug === r.slug;

          return (
            <article
              key={r.slug}
              data-mushaf-card={r.slug}
              data-mushaf-locked="false"
              className={`flex h-full flex-col justify-between gap-4 rounded-3xl border-2 bg-[var(--bg-elevated)] p-5 shadow-xs transition-colors ${
                isHafs || isLast
                  ? "border-[var(--border-gold)]"
                  : "border-[var(--border-subtle)] hover:border-[var(--border-gold)]/70"
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--accent-gold)]">
                    {isHafs ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>معتمد · المدينة ١٤٢١هـ</span>
                      </>
                    ) : isApproved ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        <span>معتمد</span>
                      </>
                    ) : (
                      <span>قيد المراجعة</span>
                    )}
                  </span>
                  {isLast && (
                    <span className="text-[10px] font-semibold text-[var(--text-muted)]">
                      آخر قراءة
                    </span>
                  )}
                </div>

                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  رواية {r.nameAr}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {isHafs
                    ? "مصحف المدينة المنورة ١٤٢١هـ بتخطيط ١٥ سطراً وخط مجمع الملك فهد مع التلاوة والتفسير."
                    : `نظام العد: ${r.ayahCountSystem} · ${r.layoutNoteAr}`}
                </p>
                <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {formatDigits(r.pagesCount, numeralStyle)} صفحة ·{" "}
                  {formatDigits(r.totalAyahs, numeralStyle)} آية
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  data-open-riwaya={r.slug}
                  onClick={() => onOpenRiwaya(r.slug, savedPage)}
                  className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
                >
                  <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {savedPage && savedPage > 1
                      ? `متابعة القراءة (ص ${formatDigits(savedPage, numeralStyle)})`
                      : "فتح المصحف"}
                  </span>
                </button>

                <Link
                  href="/mushaf/downloads"
                  aria-label={`تحميل مصحف رواية ${r.nameAr}`}
                  className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-3 text-xs font-semibold text-[var(--accent-gold)] hover:bg-[var(--bg-secondary)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تحميل</span>
                </Link>
              </div>
            </article>
          );
        })}

        {isProductionEnv &&
          lockedCards.map((r) => (
            <article
              key={`locked-${r.slug}`}
              data-mushaf-card={r.slug}
              data-mushaf-locked="true"
              className="flex h-full flex-col justify-between gap-4 rounded-3xl border-2 border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 p-5 opacity-85"
            >
              <div className="space-y-2.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-muted)]">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>قيد المراجعة (مقفل)</span>
                </span>
                <h2 className="font-display text-xl font-bold text-[var(--text-primary)]">
                  رواية {r.nameAr}
                </h2>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  نظام العد: {r.ayahCountSystem} · {r.layoutNoteAr}
                </p>
                <p className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  {formatDigits(r.pagesCount, numeralStyle)} صفحة ·{" "}
                  {formatDigits(r.totalAyahs, numeralStyle)} آية
                </p>
              </div>
              <div className="border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  disabled
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold text-[var(--text-muted)]"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>بانتظار اعتماد الإدارة</span>
                </button>
              </div>
            </article>
          ))}
      </div>
    </section>
  );
}

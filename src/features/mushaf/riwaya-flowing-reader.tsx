"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Loader2 } from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import type { MushafAyahRecord } from "@/lib/quran/mushaf-helpers";
import {
  loadRiwayaBundle,
  resolveHafsAyahNumbersFromRiwayaRow,
  type RiwayaAyahRow,
  type RiwayaCatalogMeta,
  type RiwayaFullBundle,
} from "@/lib/quran/study-chunks";
import { MushafStudySheet } from "@/features/mushaf/mushaf-study-sheet";

interface RiwayaFlowingReaderProps {
  riwaya: RiwayaCatalogMeta;
  numeralStyle: NumeralStyle;
  studyToolsEnabled: boolean;
}

/**
 * Clean flowing reader for the 7 non-Hafs full-text riwayat from Quranpedia
 * (`shubah`, `warsh`, `qalun`, `duri`, `susi`, `bazzi`, `qunbul`).
 *
 * Uses the exact matching official font from `/fonts/riwayat/*` (same-origin,
 * offline-cached), labels clearly that it is flowing view (no fabricated 15-line
 * Madani layout), hides audio since no verified reciter exists for these riwayat,
 * and maps every ayah to its canonical Hafs ayah number via `number_in_hafs` so
 * tafsir/asbab/i'rab/meanings/benefits stay aligned.
 */
export function RiwayaFlowingReader({
  riwaya,
  numeralStyle,
  studyToolsEnabled,
}: RiwayaFlowingReaderProps) {
  const [bundle, setBundle] = useState<RiwayaFullBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [selectedRow, setSelectedRow] = useState<RiwayaAyahRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const fontFormat = riwaya.fontFile.endsWith(".otf") ? "opentype" : "woff2";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setPage(1);
    setSelectedRow(null);
    loadRiwayaBundle(riwaya.slug)
      .then((data) => {
        if (!active) return;
        if (!data) {
          setError(
            "تعذر تحميل نص هذه الرواية. تأكد من الاتصال بالإنترنت أو حملها أولاً."
          );
          return;
        }
        setBundle(data);
        setSelectedRow(data.pages[0]?.rows[0] ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [riwaya.slug]);

  const currentPageObj = useMemo(() => {
    if (!bundle) return null;
    return bundle.pages.find((p) => p.p === page) ?? bundle.pages[0] ?? null;
  }, [bundle, page]);

  const mappedHafsAyah = useMemo(() => {
    if (!selectedRow) return undefined;
    const nums = resolveHafsAyahNumbersFromRiwayaRow(selectedRow);
    return nums[0];
  }, [selectedRow]);

  const selectedAsMushafAyah: MushafAyahRecord | null = useMemo(() => {
    if (!selectedRow) return null;
    return {
      id: selectedRow.s * 1000 + selectedRow.a,
      surahNumber: selectedRow.s,
      surahNameAr: selectedRow.sn,
      ayahNumber: selectedRow.a,
      verseKey: `${selectedRow.s}:${selectedRow.a}`,
      page,
      juz: selectedRow.j,
      hizb: selectedRow.hz,
      sajdah: "",
      textUthmani: selectedRow.t,
      textUthmaniTajweed: selectedRow.t,
      words: [],
    };
  }, [page, selectedRow]);

  return (
    <div className="space-y-4">
      <style>{`@font-face { font-family: '${riwaya.fontFamily}'; src: url('${riwaya.fontFile}') format('${fontFormat}'); font-display: swap; }`}</style>

      {/* Honest layout & audio provenance banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-[var(--text-primary)]">
          <Info
            className="h-4 w-4 shrink-0 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>
            <strong>رواية {riwaya.nameAr}</strong> · نظام العد:{" "}
            {riwaya.ayahCountSystem} · {riwaya.layoutNoteAr}
          </span>
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">
          التلاوة الصوتية مخفية لعدم توفر قارئ موثّق لهذه الرواية بعد
        </span>
      </div>

      {loading ? (
        <div className="flex min-h-[300px] items-center justify-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>جارٍ تحميل مصحف رواية {riwaya.nameAr}...</span>
        </div>
      ) : error || !currentPageObj ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-sm text-rose-700 dark:text-rose-300">
          {error ?? "لا توجد بيانات لهذه الصفحة."}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1.55fr_1fr]">
          {/* Flowing page surface */}
          <article
            aria-label={`رواية ${riwaya.nameAr} — صفحة ${page}`}
            className="flex flex-col justify-between rounded-3xl border-2 border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 shadow-md select-none"
            style={{ WebkitTouchCallout: "none" }}
          >
            <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs text-[var(--text-muted)]">
              <span>
                {Array.from(
                  new Set(
                    currentPageObj.rows.map((r) =>
                      r.sn.startsWith("سورة ") ? r.sn : `سورة ${r.sn}`
                    )
                  )
                ).join(" · ")}
              </span>
              <span className="font-semibold text-[var(--accent-gold)]">
                ص {formatDigits(page, numeralStyle)} /{" "}
                {formatDigits(riwaya.pagesCount, numeralStyle)}
              </span>
            </div>

            <div className="space-y-3">
              {currentPageObj.rows.map((row) => {
                const isSelected =
                  selectedRow?.s === row.s && selectedRow?.a === row.a;
                const hafsList = resolveHafsAyahNumbersFromRiwayaRow(row);
                const differsFromHafs =
                  hafsList.length !== 1 || hafsList[0] !== row.a;

                return (
                  <button
                    key={`${row.s}:${row.a}`}
                    type="button"
                    onClick={() => {
                      setSelectedRow(row);
                      if (
                        typeof window !== "undefined" &&
                        window.innerWidth < 1024 &&
                        studyToolsEnabled
                      ) {
                        setSheetOpen(true);
                      }
                    }}
                    className={`block w-full rounded-2xl border px-3.5 py-2.5 text-right transition-colors ${
                      isSelected
                        ? "border-[var(--border-gold)] bg-[var(--bg-secondary)]"
                        : "border-transparent hover:border-[var(--border-subtle)]"
                    }`}
                  >
                    <p
                      style={{ fontFamily: `'${riwaya.fontFamily}', serif` }}
                      className="text-2xl leading-[2.3] text-[var(--text-primary)]"
                    >
                      {row.t}{" "}
                      <span className="inline-flex min-w-7 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2 py-0.5 font-sans text-xs font-bold text-[var(--accent-gold)]">
                        {formatDigits(row.a, numeralStyle)}
                      </span>
                    </p>
                    {differsFromHafs && (
                      <p className="mt-0.5 font-sans text-[10px] text-[var(--text-muted)]">
                        تقابل في عدّ حفص:{" "}
                        {hafsList.map((n) => `${row.s}:${n}`).join("، ")}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
                <span>السابقة</span>
              </button>
              <span className="text-xs font-semibold text-[var(--accent-gold)]">
                — {formatDigits(page, numeralStyle)} —
              </span>
              <button
                type="button"
                disabled={page >= riwaya.pagesCount}
                onClick={() =>
                  setPage((p) => Math.min(riwaya.pagesCount, p + 1))
                }
                className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold disabled:opacity-40"
              >
                <span>التالية</span>
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </article>

          {/* Desktop Persistent Study Panel mapped via number_in_hafs */}
          {studyToolsEnabled && (
            <div className="hidden lg:block">
              <MushafStudySheet
                open
                variant="panel"
                ayah={selectedAsMushafAyah}
                hafsAyahNumber={mappedHafsAyah}
                ayahFontFamily={riwaya.fontFamily}
                numeralStyle={numeralStyle}
              />
            </div>
          )}
        </div>
      )}

      {/* Mobile Study Sheet */}
      {studyToolsEnabled && (
        <MushafStudySheet
          open={sheetOpen}
          variant="sheet"
          ayah={selectedAsMushafAyah}
          hafsAyahNumber={mappedHafsAyah}
          ayahFontFamily={riwaya.fontFamily}
          numeralStyle={numeralStyle}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}

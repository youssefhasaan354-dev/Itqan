"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Loader2 } from "lucide-react";
import { useMotionSettings } from "@/components/providers/motion-provider";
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
  initialPage?: number;
  numeralStyle: NumeralStyle;
  studyToolsEnabled: boolean;
}

/**
 * Clean flowing reader for the 7 non-Hafs full-text riwayat from Quranpedia
 * (`shubah`, `warsh`, `qalun`, `duri`, `susi`, `bazzi`, `qunbul`), complete with
 * true 3D RTL paper-turn animation (drag/swipe, tap zones, buttons & keyboard),
 * saved last-read page, and clear "قيد المراجعة" label.
 */
export function RiwayaFlowingReader({
  riwaya,
  initialPage = 1,
  numeralStyle,
  studyToolsEnabled,
}: RiwayaFlowingReaderProps) {
  const { effectiveMotion } = useMotionSettings();
  const isReducedMotion = effectiveMotion !== "full";

  const [bundle, setBundle] = useState<RiwayaFullBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(
    Math.max(1, Math.min(riwaya.pagesCount, initialPage))
  );
  const [turnDir, setTurnDir] = useState<"next" | "prev" | null>(null);
  const [turnNonce, setTurnNonce] = useState(0);
  const [dragDx, setDragDx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [dragWidth, setDragWidth] = useState(360);
  const touchStartRef = useRef<{ x: number; y: number; w: number } | null>(
    null
  );

  const [selectedRow, setSelectedRow] = useState<RiwayaAyahRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [requestedTabNonce, setRequestedTabNonce] = useState(0);

  const fontFormat = riwaya.fontFile.endsWith(".otf") ? "opentype" : "woff2";

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(riwaya.pagesCount, nextPage));
      if (clamped === page) return;
      setTurnDir(clamped > page ? "next" : "prev");
      setTurnNonce((n) => n + 1);
      setPage(clamped);
      try {
        localStorage.setItem(
          `athar-riwaya-last-page-${riwaya.slug}`,
          String(clamped)
        );
      } catch {
        // ignore storage errors
      }
    },
    [page, riwaya.pagesCount, riwaya.slug]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    let savedP = initialPage;
    if (savedP <= 1) {
      try {
        const raw = localStorage.getItem(
          `athar-riwaya-last-page-${riwaya.slug}`
        );
        const parsed = raw ? Number.parseInt(raw, 10) : 1;
        if (parsed >= 1 && parsed <= riwaya.pagesCount) savedP = parsed;
      } catch {
        // ignore
      }
    }
    setPage(Math.max(1, Math.min(riwaya.pagesCount, savedP)));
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
        const pObj = data.pages.find((p) => p.p === savedP) ?? data.pages[0];
        setSelectedRow(pObj?.rows[0] ?? null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialPage, riwaya.pagesCount, riwaya.slug]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goToPage(page + 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goToPage(page - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToPage, page]);

  const currentPageObj = useMemo(() => {
    if (!bundle) return null;
    return bundle.pages.find((p) => p.p === page) ?? bundle.pages[0] ?? null;
  }, [bundle, page]);

  const peekPageObj = useMemo(() => {
    if (!bundle || !isDragging || Math.abs(dragDx) < 4) return null;
    const targetP = dragDx > 0 ? page + 1 : page - 1;
    if (targetP < 1 || targetP > riwaya.pagesCount) return null;
    return bundle.pages.find((p) => p.p === targetP) ?? null;
  }, [bundle, dragDx, isDragging, page, riwaya.pagesCount]);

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

  const dragProgress = Math.max(
    0,
    Math.min(1, dragDx / Math.max(240, dragWidth))
  );
  const flipDeg =
    isDragging && dragDx > 0
      ? dragProgress * 110
      : isDragging && dragDx < 0
        ? -Math.min(1, Math.abs(dragDx) / Math.max(240, dragWidth)) * 40
        : 0;

  return (
    <div className="space-y-4">
      <style>{`@font-face { font-family: '${riwaya.fontFamily}'; src: url('${riwaya.fontFile}') format('${fontFormat}'); font-display: swap; }`}</style>

      {/* Honest layout & review status banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2 text-[var(--text-primary)]">
          <Info
            className="h-4 w-4 shrink-0 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span className="rounded-full bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-bold text-[var(--accent-gold)]">
            قيد المراجعة
          </span>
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
          {/* 3D RTL Book Stage */}
          <div className="mushaf-book-stage relative overflow-x-clip">
            {peekPageObj && !isReducedMotion && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 flex flex-col rounded-3xl border-2 border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 opacity-95"
              >
                <p className="mb-2 text-xs text-[var(--text-muted)]">
                  ص {formatDigits(peekPageObj.p, numeralStyle)}
                </p>
                <div className="space-y-2 overflow-hidden opacity-75">
                  {peekPageObj.rows.slice(0, 6).map((r) => (
                    <p
                      key={`pk-${r.s}:${r.a}`}
                      style={{ fontFamily: `'${riwaya.fontFamily}', serif` }}
                      className="text-xl leading-relaxed text-[var(--text-primary)]"
                    >
                      {r.t}
                    </p>
                  ))}
                </div>
                <div
                  className="pointer-events-none absolute inset-0 rounded-3xl bg-black"
                  style={{ opacity: Math.max(0, 0.25 * (1 - dragProgress)) }}
                />
              </div>
            )}

            <div
              key={`riwaya-leaf-${riwaya.slug}-${page}-${turnNonce}`}
              className={`mushaf-book-leaf relative z-10 ${
                !isDragging && turnDir === "next"
                  ? "mushaf-turn-next"
                  : !isDragging && turnDir === "prev"
                    ? "mushaf-turn-prev"
                    : ""
              }`}
              style={
                isDragging && !isReducedMotion
                  ? {
                      transform: `rotateY(${flipDeg}deg)`,
                      transition: "none",
                    }
                  : undefined
              }
              onTouchStart={(e) => {
                const t = e.touches[0];
                if (!t) return;
                const w = e.currentTarget.getBoundingClientRect().width || 360;
                touchStartRef.current = { x: t.clientX, y: t.clientY, w };
                setDragWidth(w);
              }}
              onTouchMove={(e) => {
                const s = touchStartRef.current;
                const t = e.touches[0];
                if (!s || !t) return;
                const dx = t.clientX - s.x;
                const dy = t.clientY - s.y;
                if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
                  setIsDragging(true);
                  setDragDx(dx);
                }
              }}
              onTouchEnd={(e) => {
                const s = touchStartRef.current;
                const t = e.changedTouches[0];
                touchStartRef.current = null;
                setIsDragging(false);
                setDragDx(0);
                if (!s || !t) return;
                const dx = t.clientX - s.x;
                const dy = t.clientY - s.y;
                if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy)) {
                  if (dx > 0) goToPage(page + 1);
                  else goToPage(page - 1);
                }
              }}
              onTouchCancel={() => {
                touchStartRef.current = null;
                setIsDragging(false);
                setDragDx(0);
              }}
            >
              {/* Paper Back Face (visible when leaf pivots past 90deg) */}
              <div
                aria-hidden="true"
                className="mushaf-book-back pointer-events-none absolute inset-0 rounded-3xl border-2 border-[var(--border-gold)]"
              />

              <article
                aria-label={`رواية ${riwaya.nameAr} — صفحة ${page}`}
                className="mushaf-book-face relative flex flex-col justify-between rounded-3xl border-2 border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 shadow-md select-none"
                style={{ WebkitTouchCallout: "none", touchAction: "pan-y" }}
              >
                {/* Dynamic moving shadow on the lifting edge */}
                {isDragging && !isReducedMotion && Math.abs(dragDx) > 4 && (
                  <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-3 z-20 w-10 ${
                      dragDx > 0
                        ? "mushaf-curl-shadow-left left-0"
                        : "mushaf-curl-shadow-right right-0"
                    }`}
                  />
                )}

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
                      <div
                        key={`${row.s}:${row.a}`}
                        onClick={() => {
                          setSelectedRow(row);
                        }}
                        className={`cursor-pointer rounded-2xl border px-3.5 py-2.5 text-right transition-colors ${
                          isSelected
                            ? "border-[var(--border-gold)] bg-[var(--bg-secondary)]"
                            : "border-transparent hover:border-[var(--border-subtle)]"
                        }`}
                      >
                        <p
                          style={{
                            fontFamily: `'${riwaya.fontFamily}', serif`,
                          }}
                          className="text-2xl leading-[2.3] text-[var(--text-primary)]"
                        >
                          {row.t}{" "}
                          <button
                            type="button"
                            aria-label={`خيارات وتفسير آية ${row.a}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedRow(row);
                              setRequestedTabNonce((n) => n + 1);
                              if (
                                typeof window !== "undefined" &&
                                window.innerWidth < 1024 &&
                                studyToolsEnabled
                              ) {
                                setSheetOpen(true);
                              }
                            }}
                            className="inline-flex min-w-7 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2 py-0.5 font-sans text-xs font-bold text-[var(--accent-gold)]"
                          >
                            {formatDigits(row.a, numeralStyle)}
                          </button>
                        </p>
                        {differsFromHafs && (
                          <p className="mt-0.5 font-sans text-[10px] text-[var(--text-muted)]">
                            تقابل في عدّ حفص:{" "}
                            {hafsList.map((n) => `${row.s}:${n}`).join("، ")}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => goToPage(page - 1)}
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
                    onClick={() => goToPage(page + 1)}
                    className="inline-flex min-h-[42px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold disabled:opacity-40"
                  >
                    <span>التالية</span>
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </article>
            </div>
          </div>

          {/* Desktop Persistent Study Panel mapped via number_in_hafs */}
          {studyToolsEnabled && (
            <div className="hidden lg:block">
              <MushafStudySheet
                open
                variant="panel"
                ayah={selectedAsMushafAyah}
                hafsAyahNumber={mappedHafsAyah}
                ayahFontFamily={riwaya.fontFamily}
                requestedTab="tafsir"
                requestedTabNonce={requestedTabNonce}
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
          requestedTab="tafsir"
          requestedTabNonce={requestedTabNonce}
          numeralStyle={numeralStyle}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}

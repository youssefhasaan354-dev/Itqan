"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  Info,
  Loader2,
} from "lucide-react";
import { useMotionSettings } from "@/components/providers/motion-provider";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import type {
  MushafAyahRecord,
  MushafSurahMeta,
} from "@/lib/quran/mushaf-helpers";
import {
  buildKfgqpcPageLines,
  createCanvasFontMeasurer,
  estimateArabicTokenWidth,
  type KfgqpcLayoutBundle,
  type RiwayaPageLineSlot,
} from "@/lib/quran/riwaya-line-layout";
import type { RiwayaCatalogMeta } from "@/lib/quran/study-chunks";
import {
  MushafStudySheet,
  type StudyTabId,
} from "@/features/mushaf/mushaf-study-sheet";
import { MushafWordPopover } from "@/features/mushaf/mushaf-word-popover";

// Exact Hafs virtual page dimensions & uniform font range
const VIRTUAL_PAGE_WIDTH = 520;
const UNIFORM_FONT_MAX_PX = 25;
const UNIFORM_FONT_MIN_PX = 16;

const layoutMemCache = new Map<string, KfgqpcLayoutBundle>();
const loadedFontPromises = new Map<string, Promise<boolean>>();

async function loadKfgqpcBundle(
  slug: string
): Promise<KfgqpcLayoutBundle | null> {
  const hit = layoutMemCache.get(slug);
  if (hit) return hit;
  try {
    const res = await fetch(`/data/riwayat-layout/${slug}.json`, {
      cache: "force-cache",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as KfgqpcLayoutBundle;
    if (!json || !Array.isArray(json.ayahs) || !json.pages) return null;
    layoutMemCache.set(slug, json);
    return json;
  } catch {
    return null;
  }
}

function ensureKfgqpcFontLoaded(
  fontFamily: string,
  fontUrl: string
): Promise<boolean> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") {
    return Promise.resolve(false);
  }
  const existing = loadedFontPromises.get(fontFamily);
  if (existing) return existing;

  const p = (async () => {
    try {
      const face = new FontFace(fontFamily, `url('${fontUrl}')`, {
        display: "swap",
      });
      await face.load();
      document.fonts.add(face);
      return true;
    } catch {
      return false;
    }
  })();
  loadedFontPromises.set(fontFamily, p);
  return p;
}

interface RiwayaPageCardProps {
  bundle: KfgqpcLayoutBundle;
  pageNumber: number;
  fontReady: boolean;
  numeralStyle: NumeralStyle;
  readerArticleThemeClass: string;
  selectedAyahKey: string | null;
  studyToolsEnabled: boolean;
  isPrimaryPage: boolean;
  surahsMap?: ReadonlyMap<number, MushafSurahMeta>;
  onOpenSurahInfo?: (surahNumber: number) => void;
  onSelectAyah: (ayahKey: string) => void;
  onOpenWord: (payload: {
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
    ayahKey: string;
  }) => void;
  onOpenTafsir: (ayahKey: string) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
}

function RiwayaPageCard({
  bundle,
  pageNumber,
  fontReady,
  numeralStyle,
  readerArticleThemeClass,
  selectedAyahKey,
  studyToolsEnabled,
  isPrimaryPage,
  surahsMap,
  onOpenSurahInfo,
  onSelectAyah,
  onOpenWord,
  onOpenTafsir,
  onPrevPage,
  onNextPage,
}: RiwayaPageCardProps) {
  const outerBoxRef = useRef<HTMLDivElement | null>(null);
  const innerCanvasRef = useRef<HTMLDivElement | null>(null);
  const [scaleMetrics, setScaleMetrics] = useState<{
    scale: number;
    scaledHeight: number | null;
  }>({ scale: 1, scaledHeight: null });

  const slots = useMemo<RiwayaPageLineSlot[]>(() => {
    const measurer = fontReady
      ? createCanvasFontMeasurer(bundle.fontFamily, 22)
      : estimateArabicTokenWidth;
    return buildKfgqpcPageLines(bundle, pageNumber, measurer);
  }, [bundle, fontReady, pageNumber]);

  const pageSurahNames = useMemo(() => {
    const indices = bundle.pages[String(pageNumber)] ?? [];
    const seen = new Set<string>();
    const names: string[] = [];
    for (const i of indices) {
      const a = bundle.ayahs[i];
      if (!a) continue;
      const raw = bundle.surahs[String(a.s)]?.ar ?? "";
      if (!raw || seen.has(raw)) continue;
      seen.add(raw);
      names.push(raw.startsWith("سورة ") ? raw : `سورة ${raw}`);
    }
    return names.join(" · ");
  }, [bundle, pageNumber]);

  const pageJuz = useMemo(() => {
    const indices = bundle.pages[String(pageNumber)] ?? [];
    const first = indices.length > 0 ? bundle.ayahs[indices[0]!] : undefined;
    return first?.j ?? 1;
  }, [bundle, pageNumber]);

  // Compute ONE UNIFORM font size across ALL word lines on this page using each
  // line's TRUE natural content width (ignoring justify-between stretching!) so
  // every line fills the 520px Hafs frame at full, lush, legible size without
  // giant word gaps, overflow, or letter distortion.
  useLayoutEffect(() => {
    const outer = outerBoxRef.current;
    const inner = innerCanvasRef.current;
    if (!outer || !inner) return;

    const recalc = () => {
      const availW = outer.clientWidth;
      if (availW <= 0) return;

      const lineEls = Array.from(
        inner.querySelectorAll<HTMLElement>('[data-mushaf-slot-kind="words"]')
      );
      const maxW = VIRTUAL_PAGE_WIDTH - 6;

      const measureLineNaturalWidth = (el: HTMLElement): number => {
        const children = Array.from(el.children) as HTMLElement[];
        if (children.length === 0) return 0;
        let sum = 0;
        for (const c of children) {
          sum += c.getBoundingClientRect().width;
        }
        return sum + Math.max(0, children.length - 1) * 2;
      };

      const maxAllowedPx = pageNumber <= 2 ? 27 : UNIFORM_FONT_MAX_PX;
      const curScale = Math.min(1, availW / VIRTUAL_PAGE_WIDTH) || 1;
      let chosenPx = maxAllowedPx;

      if (lineEls.length > 0) {
        for (const el of lineEls) {
          el.style.fontSize = `${maxAllowedPx}px`;
        }
        const widestAtMax =
          lineEls.reduce(
            (mx, el) => Math.max(mx, measureLineNaturalWidth(el)),
            0
          ) / curScale;

        if (widestAtMax > maxW) {
          chosenPx = Math.max(
            UNIFORM_FONT_MIN_PX,
            Math.floor(maxAllowedPx * (maxW / widestAtMax) * 2) / 2
          );
        }

        for (let guard = 0; guard < 18; guard += 1) {
          for (const el of lineEls) {
            el.style.fontSize = `${chosenPx}px`;
          }
          const widest =
            lineEls.reduce(
              (mx, el) => Math.max(mx, measureLineNaturalWidth(el)),
              0
            ) / curScale;
          const anyLineOverflow = lineEls.some(
            (el) => el.scrollWidth > el.clientWidth + 1
          );
          if (
            (widest <= maxW && !anyLineOverflow) ||
            chosenPx <= UNIFORM_FONT_MIN_PX
          ) {
            break;
          }
          chosenPx = Math.max(UNIFORM_FONT_MIN_PX, chosenPx - 0.5);
        }
      }

      const nextScale = Math.min(1, availW / VIRTUAL_PAGE_WIDTH);
      const naturalH = inner.offsetHeight || 660;
      setScaleMetrics({
        scale: nextScale,
        scaledHeight: Math.ceil(naturalH * nextScale),
      });
    };

    recalc();
    const raf = window.requestAnimationFrame(recalc);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(recalc);
      ro.observe(outer);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [slots, fontReady, pageNumber]);

  return (
    <article
      data-mushaf-page={pageNumber}
      data-riwaya-slug={bundle.slug}
      aria-label={`رواية ${bundle.slug} — صفحة ${pageNumber}`}
      style={{ WebkitTouchCallout: "none", touchAction: "pan-y" }}
      className={`group relative flex flex-col justify-between overflow-x-clip rounded-3xl border-2 p-3 shadow-md select-none sm:p-5 ${readerArticleThemeClass}`}
    >
      {/* RTL Edge Tap Zones: right = prev, left = next (exact Hafs match) */}
      {isPrimaryPage && (
        <>
          <button
            type="button"
            disabled={pageNumber <= 1}
            data-mushaf-edge="prev"
            aria-label="منطقة النقر للصفحة السابقة"
            onClick={(e) => {
              e.stopPropagation();
              onPrevPage();
            }}
            className="absolute inset-y-11 right-0 z-20 flex w-[18%] max-w-[92px] min-w-[54px] items-center justify-start rounded-l-2xl pr-1 text-[var(--mushaf-page-marker)] opacity-0 transition-opacity group-hover:opacity-70 hover:bg-[var(--mushaf-page-highlight)] focus-visible:opacity-100 disabled:pointer-events-none"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={pageNumber >= bundle.pagesCount}
            data-mushaf-edge="next"
            aria-label="منطقة النقر للصفحة التالية"
            onClick={(e) => {
              e.stopPropagation();
              onNextPage();
            }}
            className="absolute inset-y-11 left-0 z-20 flex w-[18%] max-w-[92px] min-w-[54px] items-center justify-end rounded-r-2xl pl-1 text-[var(--mushaf-page-marker)] opacity-0 transition-opacity group-hover:opacity-70 hover:bg-[var(--mushaf-page-highlight)] focus-visible:opacity-100 disabled:pointer-events-none"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Top Running Header: exact Hafs match */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--mushaf-page-line-rule)] pb-1.5 text-[11px] font-semibold text-[var(--mushaf-page-muted)]">
        <span className="truncate text-[var(--mushaf-page-text)]">
          {pageSurahNames || "المصحف الشريف"}
        </span>
        <span className="shrink-0 text-[var(--mushaf-page-marker)]">
          الجزء {formatDigits(pageJuz, numeralStyle)}
        </span>
      </div>

      {/* 15-Line Scaled KFGQPC Frame (exact 520px Hafs virtual canvas) */}
      <div
        ref={outerBoxRef}
        data-mushaf-frame="madani"
        className="relative w-full overflow-hidden"
        style={
          scaleMetrics.scaledHeight !== null
            ? { height: `${scaleMetrics.scaledHeight}px` }
            : undefined
        }
      >
        <div
          ref={innerCanvasRef}
          style={{
            width: `${VIRTUAL_PAGE_WIDTH}px`,
            position: "absolute",
            top: 0,
            left: "50%",
            transform: `translateX(-50%) scale(${scaleMetrics.scale})`,
            transformOrigin: "top center",
          }}
          className={`flex flex-col gap-1 px-1 py-0.5 ${
            pageNumber <= 2 ? "justify-center py-4" : ""
          }`}
        >
          {slots.map((slot) => {
            if (slot.kind === "surah_header") {
              const sMeta = surahsMap?.get(slot.surahNumber);
              const surahDisplay = slot.surahNameAr.startsWith("سورة ")
                ? slot.surahNameAr
                : `سورة ${slot.surahNameAr}`;
              const riwayaAyahCount = bundle.ayahs.filter(
                (x) => x.s === slot.surahNumber
              ).length;

              return (
                <div
                  key={`rh-${pageNumber}-${slot.lineNumber}-${slot.surahNumber}`}
                  data-mushaf-line={slot.lineNumber}
                  data-mushaf-slot-kind="surah_header"
                  className="my-0.5 flex h-[38px] items-center justify-between rounded-xl border-2 border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] px-4"
                >
                  <span className="text-[11px] font-semibold text-[var(--mushaf-page-marker)]">
                    {sMeta
                      ? sMeta.revelationPlace === "makkah"
                        ? "مكية"
                        : "مدنية"
                      : ""}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display text-lg leading-normal font-semibold text-[var(--mushaf-page-text)]">
                      {surahDisplay}
                    </h2>
                    {studyToolsEnabled && onOpenSurahInfo && (
                      <button
                        type="button"
                        data-mushaf-interactive="true"
                        aria-label={`معلومات ${surahDisplay}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSurahInfo(slot.surahNumber);
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-bg)] text-[var(--mushaf-page-marker)] hover:bg-[var(--mushaf-page-highlight)]"
                      >
                        <Info className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <span className="text-[11px] font-semibold text-[var(--mushaf-page-marker)]">
                    {formatDigits(riwayaAyahCount, numeralStyle)} آيات
                  </span>
                </div>
              );
            }

            if (slot.kind === "bismillah") {
              return (
                <p
                  key={`rb-${pageNumber}-${slot.lineNumber}-${slot.surahNumber}`}
                  data-mushaf-line={slot.lineNumber}
                  data-mushaf-slot-kind="bismillah"
                  translate="no"
                  style={{ fontFamily: `'${bundle.fontFamily}', serif` }}
                  className="py-0.5 text-center text-[22px] leading-[1.7] text-[var(--mushaf-page-text)]"
                >
                  {slot.text}
                </p>
              );
            }

            const isCenteredLine = slot.isCentered || slot.tokens.length <= 4;

            return (
              <div
                key={`rl-${pageNumber}-${slot.lineNumber}`}
                data-mushaf-line={slot.lineNumber}
                data-mushaf-slot-kind="words"
                style={{
                  fontFamily: `'${bundle.fontFamily}', serif`,
                  fontSize: `${UNIFORM_FONT_MAX_PX}px`,
                  letterSpacing: 0,
                }}
                className={`flex flex-nowrap items-center border-b border-[var(--mushaf-page-line-rule)] px-1 leading-[1.95] whitespace-nowrap text-[var(--mushaf-page-text)] ${
                  isCenteredLine ? "justify-center gap-x-2" : "justify-between"
                }`}
              >
                {slot.tokens.map((tok, idx) => {
                  const isSelected = selectedAyahKey === tok.ayahKey;
                  if (tok.isEndMarker) {
                    return (
                      <button
                        key={`${tok.ayahKey}-end-${idx}`}
                        type="button"
                        data-mushaf-interactive="true"
                        aria-label={`خيارات وتفسير آية ${tok.ayahNumber}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAyah(tok.ayahKey);
                          if (studyToolsEnabled) onOpenTafsir(tok.ayahKey);
                        }}
                        className={`mx-0.5 inline-flex h-6 min-w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border px-1.5 font-sans text-[11px] font-bold transition-colors ${
                          isSelected
                            ? "border-[var(--mushaf-page-marker)] bg-[var(--mushaf-page-text)] text-[var(--mushaf-page-bg)]"
                            : "border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] text-[var(--mushaf-page-marker)]"
                        }`}
                      >
                        {formatDigits(tok.ayahNumber, numeralStyle)}
                      </button>
                    );
                  }

                  return (
                    <span
                      key={`${tok.ayahKey}-w-${tok.wordIndex}-${idx}`}
                      role={studyToolsEnabled ? "button" : undefined}
                      tabIndex={studyToolsEnabled ? 0 : undefined}
                      data-mushaf-interactive="true"
                      onKeyDown={(e) => {
                        if (!studyToolsEnabled) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onSelectAyah(tok.ayahKey);
                          onOpenWord({
                            surahNumber: tok.surahNumber,
                            ayahNumber: tok.ayahNumber,
                            wordIndex: tok.wordIndex + 1,
                            wordText: tok.text,
                            ayahKey: tok.ayahKey,
                          });
                        }
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectAyah(tok.ayahKey);
                        if (studyToolsEnabled) {
                          onOpenWord({
                            surahNumber: tok.surahNumber,
                            ayahNumber: tok.ayahNumber,
                            wordIndex: tok.wordIndex + 1,
                            wordText: tok.text,
                            ayahKey: tok.ayahKey,
                          });
                        }
                      }}
                      className={`shrink-0 cursor-pointer rounded-sm px-0.5 transition-colors ${
                        isSelected
                          ? "bg-[var(--mushaf-page-highlight)] text-[var(--mushaf-page-text)]"
                          : "hover:bg-[var(--mushaf-page-surface-alt)]"
                      }`}
                    >
                      {tok.text}
                    </span>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Running Footer: exact Hafs match */}
      <div className="mt-2.5 flex items-center justify-between border-t border-[var(--mushaf-page-line-rule)] pt-2 text-xs text-[var(--mushaf-page-muted)]">
        <span>ص {formatDigits(pageNumber, numeralStyle)}</span>
        <span className="font-semibold text-[var(--mushaf-page-marker)]">
          — {formatDigits(pageNumber, numeralStyle)} —
        </span>
        <span>الجزء {formatDigits(pageJuz, numeralStyle)}</span>
      </div>
    </article>
  );
}

interface RiwayaFlowingReaderProps {
  riwaya: RiwayaCatalogMeta;
  initialPage?: number;
  numeralStyle: NumeralStyle;
  studyToolsEnabled: boolean;
  readerArticleThemeClass?: string;
  spreadEnabled?: boolean;
  allowedRiwayaSlugs?: string[];
  surahsMap?: ReadonlyMap<number, MushafSurahMeta>;
  onOpenSurahInfo?: (surahNumber: number) => void;
}

/**
 * Full 15-line KFGQPC Mushaf page renderer for all 7 non-Hafs riwayat, visually
 * unified with Hafs (520px virtual canvas, identical surah header band with
 * revelation place / info / ayah count, ONE uniform font size per page, exact
 * gold medallions, persistent desktop study panel, Compare Qiraat, and 3D RTL turn).
 */
export function RiwayaFlowingReader({
  riwaya,
  initialPage = 1,
  numeralStyle,
  studyToolsEnabled,
  readerArticleThemeClass = "mushaf-theme-default mushaf-surface",
  spreadEnabled = false,
  allowedRiwayaSlugs = ["hafs", riwaya.slug],
  surahsMap,
  onOpenSurahInfo,
}: RiwayaFlowingReaderProps) {
  const { effectiveMotion } = useMotionSettings();
  const isReducedMotion = effectiveMotion !== "full";

  const [bundle, setBundle] = useState<KfgqpcLayoutBundle | null>(null);
  const [fontReady, setFontReady] = useState(false);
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

  const [selectedAyahKey, setSelectedAyahKey] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [requestedTab, setRequestedTab] = useState<StudyTabId>("tafsir");
  const [requestedTabNonce, setRequestedTabNonce] = useState(0);
  const [wordTarget, setWordTarget] = useState<{
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
  } | null>(null);

  const pagesCount = bundle?.pagesCount ?? riwaya.pagesCount;
  const companionPage =
    spreadEnabled && page < pagesCount
      ? page % 2 === 1
        ? page + 1
        : null
      : null;

  const goToPage = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(pagesCount, nextPage));
      if (clamped === page) return;
      setTurnDir(clamped > page ? "next" : "prev");
      setTurnNonce((n) => n + 1);
      setPage(clamped);
      setWordTarget(null);
      try {
        localStorage.setItem(
          `athar-riwaya-last-page-${riwaya.slug}`,
          String(clamped)
        );
      } catch {
        // ignore storage errors
      }
    },
    [page, pagesCount, riwaya.slug]
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFontReady(false);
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
    setSelectedAyahKey(null);
    setWordTarget(null);

    loadKfgqpcBundle(riwaya.slug)
      .then(async (data) => {
        if (!active) return;
        if (!data) {
          setError("تعذر تحميل تخطيط ١٥ سطراً لهذه الرواية.");
          return;
        }
        setBundle(data);
        setSelectedAyahKey(null);
        const ok = await ensureKfgqpcFontLoaded(data.fontFamily, data.fontFile);
        if (active && ok) setFontReady(true);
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

  // Active ayah for desktop persistent side panel (defaults to first ayah on current page)
  const panelAyahObj = useMemo(() => {
    if (!bundle) return null;
    if (selectedAyahKey) {
      const [sStr, aStr] = selectedAyahKey.split(":");
      const found = bundle.ayahs.find(
        (x) => x.s === Number(sStr) && x.a === Number(aStr)
      );
      if (found) return found;
    }
    const firstIdx = bundle.pages[String(page)]?.[0];
    return firstIdx !== undefined ? (bundle.ayahs[firstIdx] ?? null) : null;
  }, [bundle, page, selectedAyahKey]);

  const mappedHafsAyah = panelAyahObj?.h?.[0];

  const panelAsMushafAyah: MushafAyahRecord | null = useMemo(() => {
    if (!bundle || !panelAyahObj) return null;
    return {
      id: panelAyahObj.s * 1000 + panelAyahObj.a,
      surahNumber: panelAyahObj.s,
      surahNameAr: bundle.surahs[String(panelAyahObj.s)]?.ar ?? "",
      ayahNumber: panelAyahObj.a,
      verseKey: `${panelAyahObj.s}:${panelAyahObj.a}`,
      page,
      juz: panelAyahObj.j,
      hizb: 1,
      sajdah: "",
      textUthmani: panelAyahObj.t,
      textUthmaniTajweed: panelAyahObj.t,
      words: [],
    };
  }, [bundle, page, panelAyahObj]);

  const handleOpenWord = useCallback(
    (payload: {
      surahNumber: number;
      ayahNumber: number;
      wordIndex: number;
      wordText: string;
      ayahKey: string;
    }) => {
      setSelectedAyahKey(payload.ayahKey);
      const ayah = bundle?.ayahs.find(
        (x) => x.s === payload.surahNumber && x.a === payload.ayahNumber
      );
      const hafsAyahNum = ayah?.h?.[0] ?? payload.ayahNumber;
      setWordTarget({
        surahNumber: payload.surahNumber,
        ayahNumber: hafsAyahNum,
        wordIndex: payload.wordIndex,
        wordText: payload.wordText,
      });
    },
    [bundle]
  );

  const handleOpenStudyTab = useCallback(
    (ayahKey: string, nextTab: StudyTabId) => {
      setSelectedAyahKey(ayahKey);
      setWordTarget(null);
      setRequestedTab(nextTab);
      setRequestedTabNonce((n) => n + 1);
      setSheetOpen(true);
    },
    []
  );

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

  const peekPageNum =
    isDragging && Math.abs(dragDx) > 4
      ? dragDx > 0
        ? page + 1
        : page - 1
      : null;

  return (
    <div className="space-y-4">
      {bundle && (
        <style>{`@font-face { font-family: '${bundle.fontFamily}'; src: url('${bundle.fontFile}') format('woff2'); font-display: swap; }`}</style>
      )}

      {/* Status + Study / Compare Actions Strip */}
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
            {riwaya.ayahCountSystem} ·{" "}
            <strong className="text-[var(--accent-gold)]">
              توزيع الكلمات على الأسطر تقريبي
            </strong>{" "}
            (مقيد بأرقام الأسطر الرسمية من KFGQPC).
          </span>
        </div>
        {studyToolsEnabled && panelAyahObj && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-riwaya-study-btn="true"
              onClick={() =>
                handleOpenStudyTab(
                  `${panelAyahObj.s}:${panelAyahObj.a}`,
                  "tafsir"
                )
              }
              className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>دراسة الآية</span>
            </button>
            <button
              type="button"
              data-riwaya-compare-btn="true"
              onClick={() =>
                handleOpenStudyTab(
                  `${panelAyahObj.s}:${panelAyahObj.a}`,
                  "compare"
                )
              }
              className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold text-[var(--accent-gold)]"
            >
              <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
              <span>قارن القراءات</span>
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className="skeleton-shimmer flex min-h-[420px] items-center justify-center gap-2 rounded-3xl border border-[var(--border-subtle)] p-6 text-sm text-[var(--text-muted)]">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>جارٍ تحميل مصحف رواية {riwaya.nameAr} (١٥ سطراً)...</span>
        </div>
      ) : error || !bundle ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center text-sm text-rose-700 dark:text-rose-300">
          {error ?? "لا توجد بيانات لهذه الصفحة."}
        </div>
      ) : (
        <div
          className={
            companionPage !== null
              ? "space-y-6"
              : "grid gap-6 lg:grid-cols-[1.65fr_1fr]"
          }
        >
          <div
            className={
              companionPage !== null
                ? "mushaf-book-stage grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5"
                : "mushaf-book-stage relative overflow-x-clip"
            }
          >
            {companionPage === null &&
              peekPageNum !== null &&
              peekPageNum >= 1 &&
              peekPageNum <= bundle.pagesCount &&
              !isReducedMotion && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-0 opacity-95"
                >
                  <RiwayaPageCard
                    bundle={bundle}
                    pageNumber={peekPageNum}
                    fontReady={fontReady}
                    numeralStyle={numeralStyle}
                    readerArticleThemeClass={readerArticleThemeClass}
                    selectedAyahKey={null}
                    studyToolsEnabled={false}
                    isPrimaryPage={false}
                    surahsMap={surahsMap}
                    onSelectAyah={() => {}}
                    onOpenWord={() => {}}
                    onOpenTafsir={() => {}}
                    onPrevPage={() => {}}
                    onNextPage={() => {}}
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
              <div
                aria-hidden="true"
                className={`mushaf-book-back pointer-events-none absolute inset-0 rounded-3xl border-2 border-[var(--mushaf-page-border)] ${readerArticleThemeClass}`}
              />
              <RiwayaPageCard
                bundle={bundle}
                pageNumber={page}
                fontReady={fontReady}
                numeralStyle={numeralStyle}
                readerArticleThemeClass={readerArticleThemeClass}
                selectedAyahKey={selectedAyahKey}
                studyToolsEnabled={studyToolsEnabled}
                isPrimaryPage
                surahsMap={surahsMap}
                onOpenSurahInfo={onOpenSurahInfo}
                onSelectAyah={setSelectedAyahKey}
                onOpenWord={handleOpenWord}
                onOpenTafsir={(k) => handleOpenStudyTab(k, "tafsir")}
                onPrevPage={() => goToPage(page - 1)}
                onNextPage={() => goToPage(page + 1)}
              />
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
            </div>

            {companionPage !== null && (
              <div className="relative z-10">
                <RiwayaPageCard
                  bundle={bundle}
                  pageNumber={companionPage}
                  fontReady={fontReady}
                  numeralStyle={numeralStyle}
                  readerArticleThemeClass={readerArticleThemeClass}
                  selectedAyahKey={selectedAyahKey}
                  studyToolsEnabled={studyToolsEnabled}
                  isPrimaryPage={false}
                  surahsMap={surahsMap}
                  onOpenSurahInfo={onOpenSurahInfo}
                  onSelectAyah={setSelectedAyahKey}
                  onOpenWord={handleOpenWord}
                  onOpenTafsir={(k) => handleOpenStudyTab(k, "tafsir")}
                  onPrevPage={() => goToPage(page - 1)}
                  onNextPage={() => goToPage(page + 1)}
                />
              </div>
            )}
          </div>

          {/* Persistent Desktop Study Panel (exact Hafs behavior!) */}
          {studyToolsEnabled && companionPage === null && (
            <div className="hidden lg:block">
              <MushafStudySheet
                open
                variant="panel"
                ayah={panelAsMushafAyah}
                hafsAyahNumber={mappedHafsAyah}
                ayahFontFamily={bundle.fontFamily}
                requestedTab={requestedTab}
                requestedTabNonce={requestedTabNonce}
                allowedRiwayaSlugs={allowedRiwayaSlugs}
                currentRiwayaSlug={riwaya.slug}
                numeralStyle={numeralStyle}
              />
            </div>
          )}

          {/* Bottom Prev/Next Navigation Bar */}
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 lg:col-span-full">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => goToPage(page - 1)}
              className="btn-press inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span>السابقة</span>
            </button>
            <span className="text-xs font-semibold text-[var(--accent-gold)]">
              ص {formatDigits(page, numeralStyle)} /{" "}
              {formatDigits(bundle.pagesCount, numeralStyle)}
            </span>
            <button
              type="button"
              disabled={page >= bundle.pagesCount}
              onClick={() => goToPage(page + 1)}
              className="btn-press inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold text-[var(--text-primary)] disabled:opacity-40"
            >
              <span>التالية</span>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {/* Word Info Popover with Tafsir + Compare Qiraat buttons */}
      {studyToolsEnabled && (
        <MushafWordPopover
          target={wordTarget}
          numeralStyle={numeralStyle}
          onClose={() => setWordTarget(null)}
          onOpenAyahTafsir={() => {
            setWordTarget(null);
            setRequestedTab("tafsir");
            setRequestedTabNonce((n) => n + 1);
            setSheetOpen(true);
          }}
          onCompareQiraat={() => {
            setWordTarget(null);
            setRequestedTab("compare");
            setRequestedTabNonce((n) => n + 1);
            setSheetOpen(true);
          }}
          onJumpToWord={() => {
            setWordTarget(null);
          }}
        />
      )}

      {/* Ayah Study Sheet (Mobile + Desktop on marker tap / study button / Compare Qiraat) */}
      {studyToolsEnabled && (
        <MushafStudySheet
          open={sheetOpen}
          variant="sheet"
          ayah={panelAsMushafAyah}
          hafsAyahNumber={mappedHafsAyah}
          ayahFontFamily={bundle?.fontFamily}
          requestedTab={requestedTab}
          requestedTabNonce={requestedTabNonce}
          allowedRiwayaSlugs={allowedRiwayaSlugs}
          currentRiwayaSlug={riwaya.slug}
          numeralStyle={numeralStyle}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}

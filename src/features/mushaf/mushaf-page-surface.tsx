"use client";

import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from "react";
import { ChevronLeft, ChevronRight, Info } from "lucide-react";
import { ErrorState } from "@/components/shared/error-state";
import { TajweedText } from "@/features/mushaf/tajweed-text";
import type { ActiveWordHighlight } from "@/features/mushaf/mushaf-audio-bar";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import type {
  MadaniLineSlot,
  MushafAyahRecord,
  MushafSurahMeta,
} from "@/lib/quran/mushaf-helpers";

const WAQF_TOKEN_RE = /^[\u06D6-\u06ED\u06DD\u06E9\u06DE]+$/;
const VIRTUAL_PAGE_WIDTH = 520;

interface MushafPageSurfaceProps {
  pageNumber: number;
  totalPages: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
  isPrimaryPage: boolean;
  isSpreadView: boolean;
  readingMode: "page" | "continuous";
  tajweedEnabled: boolean;
  offlineFallbackActive: boolean;
  madaniFrameRef?: RefObject<HTMLDivElement | null>;
  fontStep: {
    id: string;
    label: string;
    madaniClass: string;
    flowClass: string;
  };
  /**
   * Loaded KFGQPC QPC V2 FontFace family name for THIS exact page.
   * When non-null (and every word token has `codeV2`), the page renders V2 glyph
   * codes with this font ONLY (no Unicode fallback). When null, it renders verified
   * Unicode `textUthmani` with `.quran-text` (`UthmanicHafs`). Never mix them.
   */
  perPageFontFamily?: string | null;
  customFontStyle?: CSSProperties;
  readerArticleThemeClass: string;
  turnDirection?: "next" | "prev" | null;
  numeralStyle: NumeralStyle;
  bismillahText: string;
  surahsMap: ReadonlyMap<number, MushafSurahMeta>;
  selectedAyahId: number | null;
  activeAudioAyahId: number | null;
  activeWordHighlight: ActiveWordHighlight | null;
  memorizationMode: boolean;
  hideTextForSelfTest: boolean;
  revealedAyahIds: number[];
  isLoadingMorePages: boolean;
  continuousLastPage: number;
  loadError: string | null;
  onRetry: () => void;
  onSelectAyah: (ayahId: number) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onCenterTapToggleImmersive: () => void;
  onLoadNextContinuousPage?: () => void;
  onTouchSwipePrevOrNext: (dx: number, dy: number, dt: number) => boolean;
  onDragProgress?: (
    dx: number,
    dy: number,
    width: number,
    phase: "move" | "end" | "cancel",
    dt?: number
  ) => boolean;
  studyToolsEnabled?: boolean;
  highlightedWordRef?: { verseKey: string; wordNumber: number } | null;
  onOpenSurahInfo?: (surahNumber: number) => void;
  onLongPressWord?: (payload: {
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
  }) => void;
  /** Opens full ayah study sheet (phone long-press anywhere on an ayah) */
  onLongPressAyah?: (ayahId: number) => void;
  /** Tapping ayah-end number opens the study sheet directly on Tafsir */
  onOpenAyahTafsir?: (ayahId: number) => void;
}

export function MushafPageSurface({
  pageNumber,
  totalPages,
  ayahs,
  madaniLines,
  isPrimaryPage,
  isSpreadView,
  readingMode,
  tajweedEnabled,
  offlineFallbackActive,
  madaniFrameRef,
  fontStep,
  perPageFontFamily = null,
  customFontStyle,
  readerArticleThemeClass,
  turnDirection = null,
  numeralStyle,
  bismillahText,
  surahsMap,
  selectedAyahId,
  activeAudioAyahId,
  activeWordHighlight,
  memorizationMode,
  hideTextForSelfTest,
  revealedAyahIds,
  isLoadingMorePages,
  continuousLastPage,
  loadError,
  onRetry,
  onSelectAyah,
  onPrevPage,
  onNextPage,
  onCenterTapToggleImmersive,
  onLoadNextContinuousPage,
  onTouchSwipePrevOrNext,
  onDragProgress,
  studyToolsEnabled = false,
  highlightedWordRef = null,
  onOpenSurahInfo,
  onLongPressWord,
  onLongPressAyah,
  onOpenAyahTafsir,
}: MushafPageSurfaceProps) {
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    width: number;
    lockedAxis: "h" | "v" | null;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outerBoxRef = useRef<HTMLDivElement | null>(null);
  const innerCanvasRef = useRef<HTMLDivElement | null>(null);
  const [rovingWordKey, setRovingWordKey] = useState<string | null>(null);
  const [scaleMetrics, setScaleMetrics] = useState<{
    scale: number;
    scaledHeight: number | null;
  }>({ scale: 1, scaledHeight: null });

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearLongPressTimer();
  }, []);

  const startWordLongPress = (
    payload: {
      surahNumber: number;
      ayahNumber: number;
      wordIndex: number;
      wordText: string;
    },
    ayahId?: number
  ) => {
    if (!studyToolsEnabled) return;
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      suppressClickUntilRef.current = Date.now() + 550;
      if (onLongPressAyah && ayahId !== undefined) {
        onLongPressAyah(ayahId);
      } else if (onLongPressWord) {
        onLongPressWord(payload);
      }
      longPressTimerRef.current = null;
    }, 450);
  };

  const pageJuz = ayahs[0]?.juz ?? 1;
  const pageHizb = ayahs[0]?.hizb ?? 1;
  const pageSurahNames = Array.from(
    new Set(ayahs.map((a) => `سورة ${a.surahNameAr}`))
  ).join(" · ");

  const frameKindAttr = isPrimaryPage
    ? "data-mushaf-frame"
    : "data-mushaf-companion-frame";

  const showMadaniPage =
    readingMode === "page" &&
    !offlineFallbackActive &&
    !tajweedEnabled &&
    madaniLines.length > 0;

  // Strict all-or-nothing check: only render V2 glyph codes when the exact page FontFace
  // has confirmed loaded AND every single ayah token on this page carries a codeV2 glyph.
  const canUseV2Glyphs = useMemo(() => {
    if (!perPageFontFamily || !showMadaniPage) return false;
    let seenAny = false;
    for (const slot of madaniLines) {
      if (slot.kind !== "ayah_words") continue;
      for (const item of slot.tokens) {
        seenAny = true;
        if (!item.token.codeV2) return false;
      }
    }
    return seenAny;
  }, [madaniLines, perPageFontFamily, showMadaniPage]);

  // Measure available width (and viewport height on landscape phones) to scale the real
  // 15-line Madani page proportionally across 360px, 390px, landscape, tablet, and desktop.
  useLayoutEffect(() => {
    if (!showMadaniPage) return;
    const outer = outerBoxRef.current;
    const inner = innerCanvasRef.current;
    if (!outer || !inner) return;

    const recalc = () => {
      const availWidth = outer.clientWidth;
      if (availWidth <= 0) return;

      const naturalHeight = inner.scrollHeight || 680;
      const widthScale = availWidth / VIRTUAL_PAGE_WIDTH;
      const isShortLandscape =
        typeof window !== "undefined" &&
        window.innerHeight <= 520 &&
        window.innerWidth > window.innerHeight;
      const heightCap = isShortLandscape
        ? Math.max(0.45, (window.innerHeight - 140) / naturalHeight)
        : Infinity;

      const maxScale = isSpreadView ? 1.2 : 1.32;
      const nextScale = Math.max(
        0.42,
        Math.min(widthScale, heightCap, maxScale)
      );
      const nextHeight = Math.ceil(naturalHeight * nextScale);

      setScaleMetrics((prev) =>
        Math.abs(prev.scale - nextScale) < 0.005 &&
        prev.scaledHeight === nextHeight
          ? prev
          : { scale: nextScale, scaledHeight: nextHeight }
      );
    };

    recalc();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(recalc) : null;
    ro?.observe(outer);
    ro?.observe(inner);
    window.addEventListener("resize", recalc);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", recalc);
    };
  }, [
    canUseV2Glyphs,
    fontStep.id,
    isSpreadView,
    madaniLines,
    pageNumber,
    showMadaniPage,
  ]);

  const PageRootTag = isPrimaryPage ? "article" : "section";
  const turnAnimClass =
    turnDirection === "next"
      ? "mushaf-turn-next"
      : turnDirection === "prev"
        ? "mushaf-turn-prev"
        : "";

  const isClickSuppressed = () => Date.now() < suppressClickUntilRef.current;

  return (
    <PageRootTag
      aria-label={`صفحة ${pageNumber} من المصحف الشريف`}
      data-mushaf-page={pageNumber}
      data-mushaf-glyph-mode={canUseV2Glyphs ? "qpc-v2" : "unicode"}
      onClick={(e) => {
        if (isClickSuppressed()) {
          e.stopPropagation();
          return;
        }
        const target = e.target as HTMLElement | null;
        if (
          target?.closest(
            "button, a, input, select, [data-mushaf-interactive='true']"
          )
        ) {
          return;
        }
        onCenterTapToggleImmersive();
      }}
      onTouchStart={(e) => {
        const touch = e.touches[0];
        if (!touch) return;
        const rect = e.currentTarget.getBoundingClientRect();
        touchStartRef.current = {
          x: touch.clientX,
          y: touch.clientY,
          time: Date.now(),
          width: rect.width || 360,
          lockedAxis: null,
        };
      }}
      onTouchMove={(e) => {
        const start = touchStartRef.current;
        const touch = e.touches[0];
        if (!start || !touch) return;
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        if (Math.abs(dx) > 14 || Math.abs(dy) > 14) {
          clearLongPressTimer();
        }
        if (
          start.lockedAxis === null &&
          (Math.abs(dx) > 10 || Math.abs(dy) > 10)
        ) {
          start.lockedAxis = Math.abs(dx) >= Math.abs(dy) ? "h" : "v";
        }
        if (start.lockedAxis === "h" && onDragProgress && isPrimaryPage) {
          onDragProgress(dx, dy, start.width, "move");
        }
      }}
      onTouchCancel={() => {
        clearLongPressTimer();
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (start?.lockedAxis === "h" && onDragProgress && isPrimaryPage) {
          onDragProgress(0, 0, start.width, "cancel");
        }
      }}
      onTouchEnd={(e) => {
        clearLongPressTimer();
        const start = touchStartRef.current;
        const touch = e.changedTouches[0];
        if (!start || !touch) {
          touchStartRef.current = null;
          return;
        }
        const dx = touch.clientX - start.x;
        const dy = touch.clientY - start.y;
        const dt = Date.now() - start.time;
        const width = start.width;
        const wasHorizontal = start.lockedAxis === "h";
        touchStartRef.current = null;

        if (
          onDragProgress &&
          isPrimaryPage &&
          (wasHorizontal || Math.abs(dx) >= 45)
        ) {
          const handledDrag = onDragProgress(dx, dy, width, "end", dt);
          if (handledDrag) {
            suppressClickUntilRef.current = Date.now() + 450;
          }
          return;
        }

        const handledSwipe = onTouchSwipePrevOrNext(dx, dy, dt);
        if (handledSwipe) {
          suppressClickUntilRef.current = Date.now() + 450;
        }
      }}
      style={{ WebkitTouchCallout: "none", touchAction: "pan-y" }}
      className={`group relative flex flex-col justify-between overflow-x-clip rounded-3xl border-2 p-3 shadow-md select-none sm:p-5 ${readerArticleThemeClass} ${turnAnimClass}`}
    >
      {/* RTL Edge Tap Zones (active on touch phones AND desktop): right = previous, left = next */}
      {readingMode === "page" && (
        <>
          <button
            type="button"
            disabled={pageNumber <= 1}
            data-mushaf-edge="prev"
            aria-label="منطقة النقر للصفحة السابقة"
            onClick={(e) => {
              e.stopPropagation();
              if (isClickSuppressed()) return;
              onPrevPage();
            }}
            className="absolute inset-y-11 right-0 z-20 flex w-[18%] max-w-[92px] min-w-[54px] items-center justify-start rounded-l-2xl pr-1 text-[var(--mushaf-page-marker)] opacity-0 transition-opacity group-hover:opacity-70 hover:bg-[var(--mushaf-page-highlight)] focus-visible:opacity-100 disabled:pointer-events-none"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={pageNumber >= totalPages}
            data-mushaf-edge="next"
            aria-label="منطقة النقر للصفحة التالية"
            onClick={(e) => {
              e.stopPropagation();
              if (isClickSuppressed()) return;
              onNextPage();
            }}
            className="absolute inset-y-11 left-0 z-20 flex w-[18%] max-w-[92px] min-w-[54px] items-center justify-end rounded-r-2xl pl-1 text-[var(--mushaf-page-marker)] opacity-0 transition-opacity group-hover:opacity-70 hover:bg-[var(--mushaf-page-highlight)] focus-visible:opacity-100 disabled:pointer-events-none"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Top Running Header: Surah(s) & Juz */}
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--mushaf-page-line-rule)] pb-1.5 text-[11px] font-semibold text-[var(--mushaf-page-muted)]">
        <span className="truncate text-[var(--mushaf-page-text)]">
          {pageSurahNames || "المصحف الشريف"}
        </span>
        <span className="shrink-0 text-[var(--mushaf-page-marker)]">
          الجزء {formatDigits(pageJuz, numeralStyle)}
        </span>
      </div>

      {/* Page Body */}
      <div className="relative z-10 flex-1">
        {(loadError || ayahs.length === 0) && !offlineFallbackActive ? (
          <div className="flex min-h-[380px] items-center justify-center py-8">
            <ErrorState
              title="تعذر تحميل صفحة المصحف الشريف"
              description={
                loadError ??
                "لم تصل بيانات هذه الصفحة من قاعدة البيانات. يرجى المحاولة مرة أخرى."
              }
              onRetry={onRetry}
            />
          </div>
        ) : (
          <>
            {/* Authentic 15-Line Madani Mushaf Page — rendered on ALL viewports (phones, tablets, desktop) */}
            {showMadaniPage && (
              <div
                ref={outerBoxRef}
                {...{ [frameKindAttr]: "madani" }}
                className="relative w-full overflow-hidden"
                style={
                  scaleMetrics.scaledHeight !== null
                    ? { height: `${scaleMetrics.scaledHeight}px` }
                    : undefined
                }
              >
                <div
                  ref={(node) => {
                    innerCanvasRef.current = node;
                    if (isPrimaryPage && madaniFrameRef) {
                      (
                        madaniFrameRef as React.MutableRefObject<HTMLDivElement | null>
                      ).current = node;
                    }
                  }}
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
                  {madaniLines.map((slot) => {
                    if (slot.kind === "surah_header") {
                      return (
                        <div
                          key={`hdr-${pageNumber}-${slot.lineNumber}-${slot.surah.number}`}
                          data-mushaf-line={slot.lineNumber}
                          data-mushaf-slot-kind="surah_header"
                          className="my-0.5 flex h-[38px] items-center justify-between rounded-xl border-2 border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] px-4"
                        >
                          <span className="text-[11px] font-semibold text-[var(--mushaf-page-marker)]">
                            {slot.surah.revelationPlace === "makkah"
                              ? "مكية"
                              : "مدنية"}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <h2 className="font-display text-lg leading-normal font-semibold text-[var(--mushaf-page-text)]">
                              سورة {slot.surah.nameAr}
                            </h2>
                            {studyToolsEnabled && onOpenSurahInfo && (
                              <button
                                type="button"
                                data-mushaf-interactive="true"
                                aria-label={`معلومات سورة ${slot.surah.nameAr}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenSurahInfo(slot.surah.number);
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-bg)] text-[var(--mushaf-page-marker)] hover:bg-[var(--mushaf-page-highlight)]"
                              >
                                <Info
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                          </div>
                          <span className="text-[11px] font-semibold text-[var(--mushaf-page-marker)]">
                            {formatDigits(slot.surah.ayahCount, numeralStyle)}{" "}
                            آيات
                          </span>
                        </div>
                      );
                    }

                    if (slot.kind === "bismillah") {
                      return (
                        <p
                          key={`bis-${pageNumber}-${slot.lineNumber}-${slot.surahNumber}`}
                          data-mushaf-line={slot.lineNumber}
                          data-mushaf-slot-kind="bismillah"
                          style={customFontStyle}
                          translate="no"
                          className="quran-text py-0.5 text-center text-[22px] leading-[1.7] text-[var(--mushaf-page-text)]"
                        >
                          {slot.text}
                        </p>
                      );
                    }

                    const lineIsCentered =
                      slot.isCentered === true || pageNumber <= 2;

                    return (
                      <div
                        key={`line-${pageNumber}-${slot.lineNumber}`}
                        data-mushaf-line={slot.lineNumber}
                        data-mushaf-slot-kind="words"
                        style={
                          canUseV2Glyphs && perPageFontFamily
                            ? { fontFamily: `'${perPageFontFamily}'` }
                            : customFontStyle
                        }
                        translate="no"
                        className={`${
                          canUseV2Glyphs
                            ? "quran-v2-line text-[25px]"
                            : "quran-text text-[20px] leading-[1.95]"
                        } flex flex-nowrap items-center border-b border-[var(--mushaf-page-line-rule)] px-0.5 whitespace-nowrap text-[var(--mushaf-page-text)] ${
                          lineIsCentered
                            ? "justify-center gap-x-1.5"
                            : "justify-between"
                        }`}
                      >
                        {slot.tokens.map((item, idx) => {
                          const isAyahActive =
                            activeAudioAyahId === item.ayahId;
                          const isAyahSelected = selectedAyahId === item.ayahId;
                          const isWordHighlighted =
                            activeWordHighlight !== null &&
                            activeWordHighlight.ayahId === item.ayahId &&
                            item.token.wordIndex >=
                              activeWordHighlight.wordStartIdx &&
                            item.token.wordIndex <
                              activeWordHighlight.wordEndIdx;

                          const isWordMasked =
                            memorizationMode &&
                            hideTextForSelfTest &&
                            !revealedAyahIds.includes(item.ayahId);

                          if (item.token.charTypeName === "end") {
                            if (canUseV2Glyphs && item.token.codeV2) {
                              return (
                                <button
                                  key={`${item.verseKey}-end-${idx}`}
                                  type="button"
                                  data-mushaf-interactive="true"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isClickSuppressed()) return;
                                    onSelectAyah(item.ayahId);
                                    if (studyToolsEnabled && onOpenAyahTafsir) {
                                      onOpenAyahTafsir(item.ayahId);
                                    } else if (
                                      studyToolsEnabled &&
                                      onLongPressAyah
                                    ) {
                                      onLongPressAyah(item.ayahId);
                                    }
                                  }}
                                  aria-label={`خيارات وتفسير آية ${item.ayahNumber}`}
                                  style={{
                                    fontFamily: `'${perPageFontFamily}'`,
                                  }}
                                  className={`cursor-pointer rounded-md px-0.5 transition-colors ${
                                    isAyahActive || isAyahSelected
                                      ? "bg-[var(--mushaf-page-highlight)] text-[var(--mushaf-page-marker)]"
                                      : "text-[var(--mushaf-page-marker)] hover:bg-[var(--mushaf-page-highlight)]"
                                  }`}
                                >
                                  {item.token.codeV2}
                                </button>
                              );
                            }

                            return (
                              <button
                                key={`${item.verseKey}-end-${idx}`}
                                type="button"
                                data-mushaf-interactive="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (isClickSuppressed()) return;
                                  onSelectAyah(item.ayahId);
                                  if (studyToolsEnabled && onOpenAyahTafsir) {
                                    onOpenAyahTafsir(item.ayahId);
                                  } else if (
                                    studyToolsEnabled &&
                                    onLongPressAyah
                                  ) {
                                    onLongPressAyah(item.ayahId);
                                  }
                                }}
                                aria-label={`خيارات وتفسير آية ${item.ayahNumber}`}
                                className={`mx-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 font-sans text-[11px] font-bold transition-colors ${
                                  isAyahActive || isAyahSelected
                                    ? "border-[var(--mushaf-page-marker)] bg-[var(--mushaf-page-text)] text-[var(--mushaf-page-bg)]"
                                    : "border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] text-[var(--mushaf-page-marker)]"
                                }`}
                              >
                                {formatDigits(item.ayahNumber, numeralStyle)}
                              </button>
                            );
                          }

                          const isSearchWordMatch =
                            highlightedWordRef !== null &&
                            highlightedWordRef.verseKey === item.verseKey &&
                            highlightedWordRef.wordNumber ===
                              item.token.wordIndex + 1;

                          const wordKeyId = `${item.verseKey}:${item.token.wordIndex + 1}`;
                          const isFirstRovingFallback =
                            rovingWordKey === null &&
                            item.verseKey === ayahs[0]?.verseKey &&
                            item.token.wordIndex === 0;
                          const wordTabIndex = !studyToolsEnabled
                            ? undefined
                            : rovingWordKey === wordKeyId ||
                                isFirstRovingFallback
                              ? 0
                              : -1;

                          return (
                            <span
                              key={`${item.verseKey}-w-${item.token.position}-${idx}`}
                              role={studyToolsEnabled ? "button" : undefined}
                              tabIndex={wordTabIndex}
                              aria-label={
                                studyToolsEnabled
                                  ? `كلمة ${item.token.textUthmani} — اضغط Enter لعرض المعنى والصرف`
                                  : undefined
                              }
                              data-mushaf-interactive="true"
                              data-mushaf-word={wordKeyId}
                              onFocus={() => setRovingWordKey(wordKeyId)}
                              onKeyDown={(e) => {
                                if (!studyToolsEnabled) return;
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onSelectAyah(item.ayahId);
                                  onLongPressWord?.({
                                    surahNumber: item.surahNumber,
                                    ayahNumber: item.ayahNumber,
                                    wordIndex: item.token.wordIndex + 1,
                                    wordText: item.token.textUthmani,
                                  });
                                } else if (
                                  e.key === "ArrowLeft" ||
                                  e.key === "ArrowRight"
                                ) {
                                  const all = Array.from(
                                    e.currentTarget
                                      .closest("[data-mushaf-page]")
                                      ?.querySelectorAll<HTMLElement>(
                                        "[data-mushaf-word]"
                                      ) ?? []
                                  );
                                  const cur = all.indexOf(e.currentTarget);
                                  if (cur === -1) return;
                                  e.preventDefault();
                                  e.stopPropagation();
                                  // RTL: ArrowLeft advances forward, ArrowRight goes back
                                  const nextIdx =
                                    e.key === "ArrowLeft" ? cur + 1 : cur - 1;
                                  const nextEl = all[nextIdx];
                                  if (nextEl) nextEl.focus();
                                }
                              }}
                              onPointerDown={() =>
                                startWordLongPress(
                                  {
                                    surahNumber: item.surahNumber,
                                    ayahNumber: item.ayahNumber,
                                    wordIndex: item.token.wordIndex + 1,
                                    wordText: item.token.textUthmani,
                                  },
                                  item.ayahId
                                )
                              }
                              onPointerUp={clearLongPressTimer}
                              onPointerLeave={clearLongPressTimer}
                              onPointerCancel={clearLongPressTimer}
                              onContextMenu={(e) => {
                                if (studyToolsEnabled) {
                                  e.preventDefault();
                                  if (onLongPressAyah) {
                                    onLongPressAyah(item.ayahId);
                                  } else if (onLongPressWord) {
                                    onLongPressWord({
                                      surahNumber: item.surahNumber,
                                      ayahNumber: item.ayahNumber,
                                      wordIndex: item.token.wordIndex + 1,
                                      wordText: item.token.textUthmani,
                                    });
                                  }
                                }
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (isClickSuppressed()) return;
                                onSelectAyah(item.ayahId);
                                if (studyToolsEnabled && onLongPressWord) {
                                  onLongPressWord({
                                    surahNumber: item.surahNumber,
                                    ayahNumber: item.ayahNumber,
                                    wordIndex: item.token.wordIndex + 1,
                                    wordText: item.token.textUthmani,
                                  });
                                }
                              }}
                              className={`cursor-pointer rounded-sm px-0.5 transition-colors ${
                                isWordMasked
                                  ? "bg-[var(--mushaf-page-surface-alt)] opacity-0 select-none"
                                  : isWordHighlighted || isSearchWordMatch
                                    ? "bg-[var(--mushaf-page-highlight)] text-[var(--mushaf-page-text)] ring-1 ring-[var(--mushaf-page-marker)]"
                                    : isAyahActive || isAyahSelected
                                      ? "bg-[var(--mushaf-page-highlight)] text-[var(--mushaf-page-text)]"
                                      : "hover:bg-[var(--mushaf-page-surface-alt)]"
                              }`}
                            >
                              <span aria-hidden="true">
                                {canUseV2Glyphs
                                  ? item.token.codeV2
                                  : item.token.textUthmani}
                              </span>
                            </span>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional Flowing List View (continuous mode, tajweed mode, offline pack, or edition without line metadata) */}
            {!showMadaniPage && (
              <div
                {...{ [frameKindAttr]: "flowing" }}
                className="block space-y-4"
              >
                {ayahs.map((ayah, idx) => {
                  const prevAyah = idx > 0 ? ayahs[idx - 1] : null;
                  const isNewSurah =
                    !prevAyah || prevAyah.surahNumber !== ayah.surahNumber;
                  const surahMeta = surahsMap.get(ayah.surahNumber);
                  const isAyahActive = activeAudioAyahId === ayah.id;
                  const isAyahSelected = selectedAyahId === ayah.id;

                  return (
                    <div
                      key={`${ayah.page}-${ayah.id}`}
                      className="space-y-2.5"
                    >
                      {isNewSurah && ayah.ayahNumber === 1 && surahMeta && (
                        <div className="space-y-2 pt-1.5">
                          <div className="flex items-center justify-between rounded-2xl border border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] px-4 py-2">
                            <span className="text-[11px] text-[var(--mushaf-page-marker)]">
                              {surahMeta.revelationPlace === "makkah"
                                ? "مكية"
                                : "مدنية"}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <h2 className="font-display text-base font-bold text-[var(--mushaf-page-text)]">
                                سورة {surahMeta.nameAr}
                              </h2>
                              {studyToolsEnabled && onOpenSurahInfo && (
                                <button
                                  type="button"
                                  data-mushaf-interactive="true"
                                  aria-label={`معلومات سورة ${surahMeta.nameAr}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenSurahInfo(surahMeta.number);
                                  }}
                                  className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-bg)] text-[var(--mushaf-page-marker)] hover:bg-[var(--mushaf-page-highlight)]"
                                >
                                  <Info
                                    className="h-3.5 w-3.5"
                                    aria-hidden="true"
                                  />
                                </button>
                              )}
                            </div>
                            <span className="text-[11px] text-[var(--mushaf-page-marker)]">
                              {formatDigits(surahMeta.ayahCount, numeralStyle)}{" "}
                              آيات
                            </span>
                          </div>
                          {surahMeta.bismillahPre && bismillahText && (
                            <p
                              style={customFontStyle}
                              translate="no"
                              className="quran-text text-center text-xl text-[var(--mushaf-page-text)]"
                            >
                              {bismillahText}
                            </p>
                          )}
                        </div>
                      )}

                      <div
                        data-mushaf-interactive="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isClickSuppressed()) return;
                          onSelectAyah(ayah.id);
                        }}
                        className={`cursor-pointer rounded-2xl border px-3.5 py-2 transition-colors ${
                          isAyahActive || isAyahSelected
                            ? "border-[var(--mushaf-page-marker)] bg-[var(--mushaf-page-highlight)]"
                            : "border-transparent hover:border-[var(--mushaf-page-line-rule)]"
                        }`}
                      >
                        <p
                          style={customFontStyle}
                          translate="no"
                          className={`quran-text leading-[2.25] text-[var(--mushaf-page-text)] ${fontStep.flowClass}`}
                        >
                          <span
                            className={
                              memorizationMode &&
                              hideTextForSelfTest &&
                              !revealedAyahIds.includes(ayah.id)
                                ? "opacity-0 select-none"
                                : undefined
                            }
                          >
                            {studyToolsEnabled && !tajweedEnabled ? (
                              (() => {
                                let wIdx = 0;
                                return ayah.textUthmani
                                  .split(/(\s+)/)
                                  .map((part, pIdx) => {
                                    if (!part.trim()) return part;
                                    if (WAQF_TOKEN_RE.test(part.trim())) {
                                      return (
                                        <span key={`w-${ayah.id}-${pIdx}`}>
                                          {part}
                                        </span>
                                      );
                                    }
                                    wIdx++;
                                    const currWordIdx = wIdx;
                                    const isMatchedWord =
                                      highlightedWordRef !== null &&
                                      highlightedWordRef.verseKey ===
                                        ayah.verseKey &&
                                      highlightedWordRef.wordNumber ===
                                        currWordIdx;
                                    return (
                                      <span
                                        key={`w-${ayah.id}-${pIdx}`}
                                        data-mushaf-word={`${ayah.verseKey}:${currWordIdx}`}
                                        onPointerDown={() =>
                                          startWordLongPress(
                                            {
                                              surahNumber: ayah.surahNumber,
                                              ayahNumber: ayah.ayahNumber,
                                              wordIndex: currWordIdx,
                                              wordText: part,
                                            },
                                            ayah.id
                                          )
                                        }
                                        onPointerUp={clearLongPressTimer}
                                        onPointerLeave={clearLongPressTimer}
                                        onPointerCancel={clearLongPressTimer}
                                        onContextMenu={(e) => {
                                          e.preventDefault();
                                          if (onLongPressAyah) {
                                            onLongPressAyah(ayah.id);
                                          } else if (onLongPressWord) {
                                            onLongPressWord({
                                              surahNumber: ayah.surahNumber,
                                              ayahNumber: ayah.ayahNumber,
                                              wordIndex: currWordIdx,
                                              wordText: part,
                                            });
                                          }
                                        }}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          if (isClickSuppressed()) return;
                                          onSelectAyah(ayah.id);
                                          if (
                                            studyToolsEnabled &&
                                            onLongPressWord
                                          ) {
                                            onLongPressWord({
                                              surahNumber: ayah.surahNumber,
                                              ayahNumber: ayah.ayahNumber,
                                              wordIndex: currWordIdx,
                                              wordText: part,
                                            });
                                          }
                                        }}
                                        className={`rounded px-0.5 transition-colors ${
                                          isMatchedWord
                                            ? "bg-[var(--gold)]/35 ring-1 ring-[var(--accent-gold)]"
                                            : "hover:bg-[var(--bg-secondary)]/50"
                                        }`}
                                      >
                                        {part}
                                      </span>
                                    );
                                  });
                              })()
                            ) : (
                              <TajweedText
                                markup={ayah.textUthmaniTajweed}
                                plainText={ayah.textUthmani}
                                enabled={tajweedEnabled}
                              />
                            )}
                          </span>{" "}
                          <button
                            type="button"
                            data-mushaf-interactive="true"
                            aria-label={`خيارات وتفسير آية ${ayah.ayahNumber}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectAyah(ayah.id);
                              if (studyToolsEnabled && onOpenAyahTafsir) {
                                onOpenAyahTafsir(ayah.id);
                              } else if (studyToolsEnabled && onLongPressAyah) {
                                onLongPressAyah(ayah.id);
                              }
                            }}
                            className="inline-flex min-h-[28px] min-w-7 items-center justify-center rounded-full border border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] px-2 py-0.5 font-sans text-xs font-bold text-[var(--mushaf-page-marker)] hover:bg-[var(--mushaf-page-highlight)]"
                          >
                            {formatDigits(ayah.ayahNumber, numeralStyle)}
                          </button>
                        </p>
                      </div>
                    </div>
                  );
                })}

                {isPrimaryPage &&
                  readingMode === "continuous" &&
                  continuousLastPage < totalPages &&
                  onLoadNextContinuousPage && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        disabled={isLoadingMorePages}
                        onClick={(e) => {
                          e.stopPropagation();
                          onLoadNextContinuousPage();
                        }}
                        className="min-h-[44px] rounded-xl border border-[var(--mushaf-page-border)] bg-[var(--mushaf-page-surface-alt)] px-5 py-2 text-xs font-semibold text-[var(--mushaf-page-marker)] disabled:opacity-50"
                      >
                        {isLoadingMorePages
                          ? "جارٍ تحميل الصفحة التالية..."
                          : `متابعة قراءة الصفحة ${formatDigits(continuousLastPage + 1, numeralStyle)}`}
                      </button>
                    </div>
                  )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Bottom Running Footer */}
      <div className="mt-2.5 flex items-center justify-between border-t border-[var(--mushaf-page-line-rule)] pt-2 text-xs text-[var(--mushaf-page-muted)]">
        <span>الحزب {formatDigits(pageHizb, numeralStyle)}</span>
        <span className="font-semibold text-[var(--mushaf-page-marker)]">
          — {formatDigits(pageNumber, numeralStyle)} —
        </span>
        <span>الجزء {formatDigits(pageJuz, numeralStyle)}</span>
      </div>
    </PageRootTag>
  );
}

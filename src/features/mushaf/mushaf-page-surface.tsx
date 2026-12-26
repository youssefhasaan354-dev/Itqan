"use client";

import { useRef, type CSSProperties, type RefObject } from "react";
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

interface MushafPageSurfaceProps {
  pageNumber: number;
  totalPages: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
  isPrimaryPage: boolean;
  isSpreadView: boolean;
  readingMode: "page" | "continuous";
  tajweedEnabled: boolean;
  autoFlowFallback: boolean;
  offlineFallbackActive: boolean;
  madaniFrameRef?: RefObject<HTMLDivElement | null>;
  fontStep: {
    id: string;
    label: string;
    madaniClass: string;
    flowClass: string;
  };
  customFontStyle?: CSSProperties;
  readerArticleThemeClass: string;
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
  onTouchSwipePrevOrNext: (dx: number, dy: number, dt: number) => void;
  studyToolsEnabled?: boolean;
  highlightedWordRef?: { verseKey: string; wordNumber: number } | null;
  onOpenSurahInfo?: (surahNumber: number) => void;
  onLongPressWord?: (payload: {
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
  }) => void;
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
  autoFlowFallback,
  offlineFallbackActive,
  madaniFrameRef,
  fontStep,
  customFontStyle,
  readerArticleThemeClass,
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
  studyToolsEnabled = false,
  highlightedWordRef = null,
  onOpenSurahInfo,
  onLongPressWord,
}: MushafPageSurfaceProps) {
  let touchStart: { x: number; y: number; time: number } | null = null;
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const startWordLongPress = (payload: {
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
  }) => {
    if (!studyToolsEnabled || !onLongPressWord) return;
    clearLongPressTimer();
    longPressTimerRef.current = setTimeout(() => {
      onLongPressWord(payload);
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

  const showMadaniDesktop =
    readingMode === "page" &&
    !offlineFallbackActive &&
    !tajweedEnabled &&
    !autoFlowFallback &&
    madaniLines.length > 0;

  const PageRootTag = isPrimaryPage ? "article" : "section";

  return (
    <PageRootTag
      aria-label={`صفحة ${pageNumber} من المصحف الشريف`}
      data-mushaf-page={pageNumber}
      onClick={(e) => {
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
        touchStart = { x: touch.clientX, y: touch.clientY, time: Date.now() };
      }}
      onTouchEnd={(e) => {
        const touch = e.changedTouches[0];
        if (!touchStart || !touch) {
          touchStart = null;
          return;
        }
        const dx = touch.clientX - touchStart.x;
        const dy = touch.clientY - touchStart.y;
        const dt = Date.now() - touchStart.time;
        touchStart = null;
        onTouchSwipePrevOrNext(dx, dy, dt);
      }}
      className={`group relative flex min-h-[620px] flex-col justify-between overflow-x-hidden rounded-3xl border-2 border-[var(--border-gold)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-md sm:p-6 ${readerArticleThemeClass}`}
    >
      {/* RTL Edge Tap Zones: right side = previous page, left side = next page */}
      {readingMode === "page" && (
        <>
          <button
            type="button"
            disabled={pageNumber <= 1}
            aria-label="منطقة النقر للصفحة السابقة"
            onClick={(e) => {
              e.stopPropagation();
              onPrevPage();
            }}
            className="absolute inset-y-12 right-0 z-10 hidden w-8 items-center justify-center rounded-l-2xl text-[var(--accent-gold)] opacity-0 transition-opacity group-hover:opacity-80 hover:bg-[var(--accent-gold)]/10 focus-visible:opacity-100 disabled:pointer-events-none sm:flex"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={pageNumber >= totalPages}
            aria-label="منطقة النقر للصفحة التالية"
            onClick={(e) => {
              e.stopPropagation();
              onNextPage();
            }}
            className="absolute inset-y-12 left-0 z-10 hidden w-8 items-center justify-center rounded-r-2xl text-[var(--accent-gold)] opacity-0 transition-opacity group-hover:opacity-80 hover:bg-[var(--accent-gold)]/10 focus-visible:opacity-100 disabled:pointer-events-none sm:flex"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </>
      )}

      {/* Top Running Header: Surah(s) & Juz */}
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-[11px] font-semibold text-[var(--text-muted)]">
        <span className="truncate text-[var(--text-primary)]">
          {pageSurahNames || "المصحف الشريف"}
        </span>
        <span className="shrink-0 text-[var(--accent-gold)]">
          الجزء {formatDigits(pageJuz, numeralStyle)}
        </span>
      </div>

      {/* Page Body */}
      <div className="flex-1">
        {(loadError || ayahs.length === 0) && !offlineFallbackActive ? (
          <div className="flex min-h-[460px] items-center justify-center py-8">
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
            {showMadaniDesktop && (
              <div
                ref={isPrimaryPage ? madaniFrameRef : undefined}
                {...{ [frameKindAttr]: "madani" }}
                className="hidden space-y-1.5 md:block"
              >
                {madaniLines.map((slot) => {
                  if (slot.kind === "surah_header") {
                    return (
                      <div
                        key={`hdr-${pageNumber}-${slot.lineNumber}-${slot.surah.number}`}
                        data-mushaf-line={slot.lineNumber}
                        data-mushaf-slot-kind="surah_header"
                        className="my-1.5 flex items-center justify-between rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2"
                      >
                        <span className="text-[11px] text-[var(--accent-gold)]">
                          {slot.surah.revelationPlace === "makkah"
                            ? "مكية"
                            : "مدنية"}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <h2 className="font-display text-base font-bold text-[var(--text-primary)] sm:text-lg">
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
                              className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] text-[var(--accent-gold)] hover:bg-[var(--bg-primary)]"
                            >
                              <Info
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                            </button>
                          )}
                        </div>
                        <span className="text-[11px] text-[var(--accent-gold)]">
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
                        className="quran-text py-0.5 text-center text-xl text-[var(--text-primary)] sm:text-2xl"
                      >
                        {slot.text}
                      </p>
                    );
                  }

                  return (
                    <div
                      key={`line-${pageNumber}-${slot.lineNumber}`}
                      data-mushaf-line={slot.lineNumber}
                      data-mushaf-slot-kind="words"
                      style={customFontStyle}
                      className={`quran-text flex flex-nowrap items-baseline justify-center gap-x-1 border-b border-[var(--border-subtle)]/35 py-1 text-center whitespace-nowrap ${
                        isSpreadView
                          ? fontStep.id === "xl"
                            ? "text-2xl xl:text-[26px]"
                            : fontStep.id === "lg"
                              ? "text-lg xl:text-[21px]"
                              : fontStep.id === "sm"
                                ? "text-sm xl:text-[17px]"
                                : "text-base xl:text-[19px]"
                          : fontStep.madaniClass
                      }`}
                    >
                      {slot.tokens.map((item, idx) => {
                        const isAyahActive = activeAudioAyahId === item.ayahId;
                        const isAyahSelected = selectedAyahId === item.ayahId;
                        const isWordHighlighted =
                          activeWordHighlight !== null &&
                          activeWordHighlight.ayahId === item.ayahId &&
                          item.token.wordIndex >=
                            activeWordHighlight.wordStartIdx &&
                          item.token.wordIndex < activeWordHighlight.wordEndIdx;

                        const isWordMasked =
                          memorizationMode &&
                          hideTextForSelfTest &&
                          !revealedAyahIds.includes(item.ayahId);

                        if (item.token.charTypeName === "end") {
                          return (
                            <button
                              key={`${item.verseKey}-end-${idx}`}
                              type="button"
                              data-mushaf-interactive="true"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectAyah(item.ayahId);
                              }}
                              aria-label={`آية ${item.ayahNumber}`}
                              className={`mx-0.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full border px-1.5 font-sans text-[11px] font-bold transition-colors ${
                                isAyahActive || isAyahSelected
                                  ? "border-[var(--accent-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                                  : "border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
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

                        return (
                          <span
                            key={`${item.verseKey}-w-${item.token.position}-${idx}`}
                            data-mushaf-interactive="true"
                            onPointerDown={() =>
                              startWordLongPress({
                                surahNumber: item.surahNumber,
                                ayahNumber: item.ayahNumber,
                                wordIndex: item.token.wordIndex + 1,
                                wordText: item.token.textUthmani,
                              })
                            }
                            onPointerUp={clearLongPressTimer}
                            onPointerLeave={clearLongPressTimer}
                            onPointerCancel={clearLongPressTimer}
                            onContextMenu={(e) => {
                              if (studyToolsEnabled && onLongPressWord) {
                                e.preventDefault();
                                onLongPressWord({
                                  surahNumber: item.surahNumber,
                                  ayahNumber: item.ayahNumber,
                                  wordIndex: item.token.wordIndex + 1,
                                  wordText: item.token.textUthmani,
                                });
                              }
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectAyah(item.ayahId);
                            }}
                            className={`cursor-pointer rounded-md px-0.5 transition-all ${
                              isWordMasked
                                ? "bg-[var(--border-subtle)]/35 opacity-0 select-none"
                                : isWordHighlighted || isSearchWordMatch
                                  ? "bg-[var(--gold)]/35 text-[var(--text-primary)] ring-1 ring-[var(--accent-gold)]"
                                  : isAyahActive
                                    ? "bg-[var(--status-success-bg)] text-[var(--text-primary)]"
                                    : isAyahSelected
                                      ? "bg-[var(--bg-secondary)]/80"
                                      : "hover:bg-[var(--bg-secondary)]/60"
                            }`}
                          >
                            {item.token.textUthmani}
                          </span>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Flowing Responsive / Continuous / Tajweed / Overflow-Fallback View */}
            <div
              {...{ [frameKindAttr]: "flowing" }}
              className={
                readingMode === "continuous" ||
                offlineFallbackActive ||
                tajweedEnabled ||
                autoFlowFallback ||
                madaniLines.length === 0
                  ? "block space-y-4"
                  : "space-y-4 md:hidden"
              }
            >
              {isPrimaryPage && autoFlowFallback && !tajweedEnabled && (
                <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-center text-[11px] text-[var(--text-muted)]">
                  عرض انسيابي متكيّف منعاً لتجاوز السطور مع مقاس العرض أو حجم الخط
                  المختار.
                </p>
              )}
              {ayahs.map((ayah, idx) => {
                const prevAyah = idx > 0 ? ayahs[idx - 1] : null;
                const isNewSurah =
                  !prevAyah || prevAyah.surahNumber !== ayah.surahNumber;
                const surahMeta = surahsMap.get(ayah.surahNumber);
                const isAyahActive = activeAudioAyahId === ayah.id;
                const isAyahSelected = selectedAyahId === ayah.id;

                return (
                  <div key={`${ayah.page}-${ayah.id}`} className="space-y-2.5">
                    {isNewSurah && ayah.ayahNumber === 1 && surahMeta && (
                      <div className="space-y-2 pt-1.5">
                        <div className="flex items-center justify-between rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2">
                          <span className="text-[11px] text-[var(--accent-gold)]">
                            {surahMeta.revelationPlace === "makkah"
                              ? "مكية"
                              : "مدنية"}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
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
                                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] text-[var(--accent-gold)] hover:bg-[var(--bg-primary)]"
                              >
                                <Info
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                              </button>
                            )}
                          </div>
                          <span className="text-[11px] text-[var(--accent-gold)]">
                            {formatDigits(surahMeta.ayahCount, numeralStyle)}{" "}
                            آيات
                          </span>
                        </div>
                        {surahMeta.bismillahPre && bismillahText && (
                          <p
                            style={customFontStyle}
                            className="quran-text text-center text-xl text-[var(--text-primary)]"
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
                        onSelectAyah(ayah.id);
                      }}
                      className={`cursor-pointer rounded-2xl border px-3.5 py-2 transition-colors ${
                        isAyahActive
                          ? "border-[var(--accent-gold)] bg-[var(--status-success-bg)]"
                          : isAyahSelected
                            ? "border-[var(--border-gold)] bg-[var(--bg-secondary)]/70"
                            : "border-transparent hover:border-[var(--border-subtle)]"
                      }`}
                    >
                      <p
                        style={customFontStyle}
                        className={`quran-text leading-[2.25] text-[var(--text-primary)] ${fontStep.flowClass}`}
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
                                        startWordLongPress({
                                          surahNumber: ayah.surahNumber,
                                          ayahNumber: ayah.ayahNumber,
                                          wordIndex: currWordIdx,
                                          wordText: part,
                                        })
                                      }
                                      onPointerUp={clearLongPressTimer}
                                      onPointerLeave={clearLongPressTimer}
                                      onPointerCancel={clearLongPressTimer}
                                      onContextMenu={(e) => {
                                        if (onLongPressWord) {
                                          e.preventDefault();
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
                        <span className="inline-flex min-w-7 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-2 py-0.5 font-sans text-xs font-bold text-[var(--accent-gold)]">
                          {formatDigits(ayah.ayahNumber, numeralStyle)}
                        </span>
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
                      className="min-h-[44px] rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-5 py-2 text-xs font-semibold text-[var(--accent-gold)] disabled:opacity-50"
                    >
                      {isLoadingMorePages
                        ? "جارٍ تحميل الصفحة التالية..."
                        : `متابعة قراءة الصفحة ${formatDigits(continuousLastPage + 1, numeralStyle)}`}
                    </button>
                  </div>
                )}
            </div>
          </>
        )}
      </div>

      {/* Bottom Running Footer */}
      <div className="mt-4 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-muted)]">
        <span>الحزب {formatDigits(pageHizb, numeralStyle)}</span>
        <span className="font-semibold text-[var(--accent-gold)]">
          — {formatDigits(pageNumber, numeralStyle)} —
        </span>
        <span>الجزء {formatDigits(pageJuz, numeralStyle)}</span>
      </div>
    </PageRootTag>
  );
}

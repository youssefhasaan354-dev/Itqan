"use client";

import { useEffect, useState } from "react";
import {
  BookOpen,
  ExternalLink,
  GitCompareArrows,
  Loader2,
  Sparkles,
  X,
} from "lucide-react";
import { formatDigits } from "@/lib/numerals";
import type { NumeralStyle } from "@/config/site";
import { normalizeArabicQuranForSearch } from "@/lib/quran/search-normalize";
import {
  findEntriesForAyah,
  loadStudyCatalog,
  loadStudySurahChunk,
} from "@/lib/quran/study-chunks";

interface WordSegment {
  form: string;
  role: string;
  pos: string | null;
  inflection: string | null;
  qualifiers: string[];
  description: string | null;
  root: string | null;
  lemma: string | null;
}

interface WordMorphEntry {
  wordNumber: number;
  dbWordIndex: number;
  wordText: string;
  translationEn: string | null;
  phonetic: string | null;
  rootAr: string | null;
  lemmaAr: string | null;
  posSummaryAr: string | null;
  segments: WordSegment[];
}

interface RootOccurrence {
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  verseKey: string;
  dbWordIndex: number;
  wordText: string;
  page: number;
}

interface WordStudyPayload {
  verseKey: string;
  dbWordIndex: number;
  words: WordMorphEntry[];
  gharibText: string | null;
  irabText: string | null;
  rootOccurrencesCount: number;
  rootOccurrences: RootOccurrence[];
  corpusAttribution?: { labelAr: string; url: string };
}

interface MushafWordPopoverProps {
  target: {
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
  } | null;
  numeralStyle: NumeralStyle;
  onClose: () => void;
  onOpenAyahTafsir?: (surahNumber: number, ayahNumber: number) => void;
  onCompareQiraat?: (surahNumber: number, ayahNumber: number) => void;
  onJumpToWord: (page: number, verseKey: string, wordIndex: number) => void;
}

export function MushafWordPopover({
  target,
  numeralStyle,
  onClose,
  onOpenAyahTafsir,
  onCompareQiraat,
  onJumpToWord,
}: MushafWordPopoverProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<WordStudyPayload | null>(null);
  const [staticWordMeanings, setStaticWordMeanings] = useState<
    Array<{ sourceTitleAr: string; word: string; meaning: string }>
  >([]);

  useEffect(() => {
    if (!target) {
      setData(null);
      setError(null);
      setStaticWordMeanings([]);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setStaticWordMeanings([]);
    const qs = new URLSearchParams({
      surah: String(target.surahNumber),
      ayah: String(target.ayahNumber),
      word: String(target.wordIndex),
    });

    // Fetch static word meanings for THIS word only from enabled compressed chunks
    const normTarget = normalizeArabicQuranForSearch(target.wordText);
    const meaningBooks = [
      { id: "al-siraj-meanings", titleAr: "السراج في بيان غريب القرآن" },
      { id: "kalimat-al-quran", titleAr: "كلمات القرآن تفسير وبيان" },
      { id: "ibn-al-jawzi-gharib", titleAr: "تذكرة الأريب في تفسير الغريب" },
    ];
    void (async () => {
      const cat = await loadStudyCatalog();
      const partialById = new Map<string, number[]>();
      for (const cb of cat?.books ?? []) {
        if (Array.isArray(cb.availableSurahs)) {
          partialById.set(cb.id, cb.availableSurahs);
        }
      }
      const lists = await Promise.all(
        meaningBooks.map(async (mb) => {
          const avail = partialById.get(mb.id);
          if (avail && !avail.includes(target.surahNumber)) return [];
          const chunk = await loadStudySurahChunk(mb.id, target.surahNumber);
          const entries = findEntriesForAyah(chunk, target.ayahNumber);
          const matched: Array<{
            sourceTitleAr: string;
            word: string;
            meaning: string;
          }> = [];
          for (const e of entries) {
            for (const wm of e.w ?? []) {
              const normW = normalizeArabicQuranForSearch(wm.word);
              if (
                normTarget &&
                normW &&
                (normW === normTarget ||
                  normW.includes(normTarget) ||
                  normTarget.includes(normW))
              ) {
                matched.push({
                  sourceTitleAr: mb.titleAr,
                  word: wm.word,
                  meaning: wm.meaning,
                });
              }
            }
          }
          return matched;
        })
      );
      if (active) setStaticWordMeanings(lists.flat().slice(0, 4));
    })();

    fetch(`/api/mushaf/study/word?${qs.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error("تعذر تحميل تحليل هذه الكلمة حالياً.");
        }
        return (await res.json()) as WordStudyPayload;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "تعذر التحميل.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [target]);

  useEffect(() => {
    if (!target) return;
    const prevFocused =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (prevFocused && prevFocused.isConnected) {
        prevFocused.focus();
      }
    };
  }, [onClose, target]);

  if (!target) return null;

  const primaryWord = data?.words[0] ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`تحليل كلمة ${target.wordText}`}
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div>
            <p className="text-[11px] font-semibold text-[var(--accent-gold)]">
              تحليل الكلمة · {target.surahNumber}:{target.ayahNumber}:
              {target.wordIndex}
            </p>
            <h2
              translate="no"
              className="quran-text mt-0.5 text-2xl font-bold text-[var(--text-primary)]"
            >
              {target.wordText}
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {onOpenAyahTafsir && (
              <button
                type="button"
                onClick={() => {
                  const s = target.surahNumber;
                  const a = target.ayahNumber;
                  onClose();
                  onOpenAyahTafsir(s, a);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>تفسير الآية</span>
              </button>
            )}
            {onCompareQiraat && (
              <button
                type="button"
                onClick={() => {
                  const s = target.surahNumber;
                  const a = target.ayahNumber;
                  onClose();
                  onCompareQiraat(s, a);
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-[var(--accent-gold)] transition-colors hover:bg-[var(--bg-primary)]"
              >
                <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                <span>قارن القراءات</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق بطاقة الكلمة"
              className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-10 text-[var(--text-muted)]">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>جارٍ جلب التحليل الصرفي والجذر...</span>
            </div>
          ) : error ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
              {error}
            </p>
          ) : (
            <>
              {/* Quick Summary Badges */}
              {primaryWord && (
                <div className="flex flex-wrap gap-2">
                  {primaryWord.rootAr && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 font-bold text-[var(--accent-gold)]">
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>الجذر: {primaryWord.rootAr}</span>
                    </span>
                  )}
                  {primaryWord.lemmaAr && (
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1 font-semibold text-[var(--text-primary)]">
                      المادة: {primaryWord.lemmaAr}
                    </span>
                  )}
                  {primaryWord.posSummaryAr && (
                    <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1 text-[var(--text-muted)]">
                      {primaryWord.posSummaryAr}
                    </span>
                  )}
                </div>
              )}

              {/* Morphology Segments */}
              {data && data.words.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                  <h3 className="font-bold text-[var(--text-primary)]">
                    التفصيل الصرفي والنحوي
                  </h3>
                  <div className="space-y-2">
                    {data.words.map((w) =>
                      w.segments.map((seg, i) => (
                        <div
                          key={`${w.wordNumber}-${i}`}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span
                              translate="no"
                              className="quran-text text-lg font-bold text-[var(--text-primary)]"
                            >
                              {seg.form}
                            </span>
                            <div className="flex flex-wrap gap-1 text-[11px]">
                              {seg.pos && (
                                <span className="rounded-md bg-[var(--bg-secondary)] px-2 py-0.5 font-semibold text-[var(--accent-gold)]">
                                  {seg.pos}
                                </span>
                              )}
                              {seg.inflection && (
                                <span className="rounded-md border border-[var(--border-subtle)] px-2 py-0.5 text-[var(--text-primary)]">
                                  {seg.inflection}
                                </span>
                              )}
                            </div>
                          </div>
                          {seg.description && (
                            <p className="mt-1 leading-relaxed text-[var(--text-muted)]">
                              {seg.description}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Word-specific meanings from al-Siraj / Kalimat al-Quran / Ibn al-Jawzi */}
              {staticWordMeanings.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-3.5">
                  <h3 className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                    <BookOpen
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>معنى الكلمة</span>
                  </h3>
                  <div className="space-y-2">
                    {staticWordMeanings.map((wm, idx) => (
                      <div
                        key={`${wm.sourceTitleAr}-${idx}`}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                      >
                        <p
                          translate="no"
                          className="quran-text text-base font-bold text-[var(--accent-gold)]"
                        >
                          {wm.word}
                        </p>
                        <p className="mt-0.5 leading-relaxed text-[var(--text-primary)]">
                          {wm.meaning}
                        </p>
                        <p className="mt-1 text-[10px] text-[var(--text-muted)]">
                          المصدر: {wm.sourceTitleAr}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Gharib (Nuzhat al-Qulub d. 330H) */}
              {data?.gharibText && (
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                  <h3 className="flex items-center gap-1.5 font-bold text-[var(--text-primary)]">
                    <BookOpen
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>غريب القرآن (نزهة القلوب — السجستاني)</span>
                  </h3>
                  <p className="leading-loose whitespace-pre-line text-[var(--text-secondary)]">
                    {data.gharibText}
                  </p>
                </div>
              )}

              {/* I'rab Snippet */}
              {data?.irabText && (
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                  <h3 className="font-bold text-[var(--text-primary)]">
                    إعراب الموضع (التبيان — العكبري)
                  </h3>
                  <p className="max-h-40 overflow-y-auto leading-loose whitespace-pre-line text-[var(--text-secondary)]">
                    {data.irabText}
                  </p>
                </div>
              )}

              {/* Occurrences of same root */}
              {data && data.rootOccurrences.length > 0 && (
                <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-[var(--text-primary)]">
                      ورود نفس الجذر في القرآن (
                      {formatDigits(data.rootOccurrencesCount, numeralStyle)})
                    </h3>
                  </div>
                  <div className="grid max-h-52 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                    {data.rootOccurrences.map((occ) => (
                      <button
                        key={`${occ.verseKey}:${occ.dbWordIndex}:${occ.wordText}`}
                        type="button"
                        onClick={() => {
                          onJumpToWord(occ.page, occ.verseKey, occ.dbWordIndex);
                          onClose();
                        }}
                        className="flex min-h-[44px] items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-right hover:border-[var(--border-gold)]"
                      >
                        <span
                          translate="no"
                          className="quran-text text-base text-[var(--text-primary)]"
                        >
                          {occ.wordText}
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--accent-gold)]">
                          {occ.surahNameAr} ({occ.ayahNumber})
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Required GNU GPL Corpus Attribution */}
              {data?.corpusAttribution && (
                <a
                  href={data.corpusAttribution.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] underline hover:text-[var(--accent-gold)]"
                >
                  <span>{data.corpusAttribution.labelAr}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

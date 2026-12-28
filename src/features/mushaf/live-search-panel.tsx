"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  normalizeArabicQuranForSearch,
  splitAyahHighlightSegments,
} from "@/lib/quran/search-normalize";
import {
  loadOfflineHafsSearchIndex,
  type OfflineSearchIndex,
} from "@/lib/quran/study-chunks";

interface LiveSearchPanelProps {
  numeralStyle: NumeralStyle;
  onSelectAyah: (page: number, verseKey: string) => void;
}

interface LiveMatchRow {
  surah: number;
  surahName: string;
  ayah: number;
  page: number;
  text: string;
  verseKey: string;
}

const MAX_RENDERED_RESULTS = 60;

export function LiveSearchPanel({
  numeralStyle,
  onSelectAyah,
}: LiveSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [indexData, setIndexData] = useState<OfflineSearchIndex | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(false);
  const [indexError, setIndexError] = useState<string | null>(null);

  // Lazy-load the offline client-side Hafs index (~520 KB gzipped, cached forever by SW)
  const ensureIndexLoaded = () => {
    if (indexData || loadingIndex) return;
    setLoadingIndex(true);
    setIndexError(null);
    loadOfflineHafsSearchIndex()
      .then((data) => {
        if (!data) {
          setIndexError("تعذر تحميل فهرس البحث الفوري.");
          return;
        }
        setIndexData(data);
      })
      .finally(() => setLoadingIndex(false));
  };

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 150);
    return () => clearTimeout(t);
  }, [query]);

  const surahNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of indexData?.surahs ?? []) {
      map.set(s.n, s.name);
    }
    return map;
  }, [indexData]);

  const { matches, totalCount } = useMemo<{
    matches: LiveMatchRow[];
    totalCount: number;
  }>(() => {
    const normQ = normalizeArabicQuranForSearch(debouncedQuery);
    if (!indexData || normQ.length < 2) {
      return { matches: [], totalCount: 0 };
    }
    const found: LiveMatchRow[] = [];
    let count = 0;
    for (const row of indexData.rows) {
      const [surah, ayah, page, text, normText] = row;
      if (!normText.includes(normQ)) continue;
      count++;
      if (found.length < MAX_RENDERED_RESULTS) {
        found.push({
          surah,
          surahName: surahNameById.get(surah) ?? `سورة ${surah}`,
          ayah,
          page,
          text,
          verseKey: `${surah}:${ayah}`,
        });
      }
    }
    return { matches: found, totalCount: count };
  }, [debouncedQuery, indexData, surahNameById]);

  const isActiveSearch = debouncedQuery.trim().length >= 2;

  return (
    <div
      data-mushaf-live-search="true"
      className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-3.5"
    >
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute right-3 h-4 w-4 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onFocus={ensureIndexLoaded}
          onChange={(e) => {
            ensureIndexLoaded();
            setQuery(e.target.value);
          }}
          placeholder="ابحث فورياً في القرآن (بدون تشكيل، يعمل دون إنترنت)..."
          aria-label="بحث فوري في آيات القرآن الكريم"
          className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] pr-9 pl-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-gold)] focus:outline-none"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setDebouncedQuery("");
            }}
            aria-label="مسح البحث"
            className="absolute left-2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {loadingIndex && (
        <p className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          <span>
            جارٍ تجهيز فهرس البحث الفوري (يُحفظ للاستخدام دون إنترنت)...
          </span>
        </p>
      )}

      {indexError && (
        <p className="text-[11px] text-rose-700 dark:text-rose-300">
          {indexError}
        </p>
      )}

      {isActiveSearch && indexData && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-muted)]">
            <span>
              إجمالي النتائج:{" "}
              <strong className="text-[var(--accent-gold)]">
                {formatDigits(totalCount, numeralStyle)}
              </strong>{" "}
              آية
            </span>
            {totalCount > MAX_RENDERED_RESULTS && (
              <span>
                يُعرض أول {formatDigits(MAX_RENDERED_RESULTS, numeralStyle)}{" "}
                نتيجة
              </span>
            )}
          </div>

          {matches.length === 0 ? (
            <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-center text-xs text-[var(--text-muted)]">
              لا توجد آيات مطابقة لـ «{debouncedQuery}».
            </p>
          ) : (
            <ul className="max-h-80 space-y-1.5 overflow-y-auto pr-0.5">
              {matches.map((m) => {
                const segs = splitAyahHighlightSegments(
                  m.text,
                  debouncedQuery,
                  "partial"
                );
                return (
                  <li key={m.verseKey}>
                    <button
                      type="button"
                      onClick={() => onSelectAyah(m.page, m.verseKey)}
                      className="w-full space-y-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 text-right transition-colors hover:border-[var(--border-gold)]"
                    >
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-[var(--text-primary)]">
                          سورة {m.surahName} — آية{" "}
                          {formatDigits(m.ayah, numeralStyle)}
                        </span>
                        <span className="text-[var(--accent-gold)]">
                          ص {formatDigits(m.page, numeralStyle)}
                        </span>
                      </div>
                      <p className="quran-text text-base leading-[1.95] text-[var(--text-secondary)]">
                        {segs.map((seg, idx) =>
                          seg.matched ? (
                            <mark
                              key={idx}
                              className="rounded bg-[var(--gold)]/30 px-0.5 font-bold text-[var(--text-primary)]"
                            >
                              {seg.text}
                            </mark>
                          ) : (
                            <span key={idx}>{seg.text}</span>
                          )
                        )}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  normalizeArabicQuranForSearch,
  splitAyahHighlightSegments,
} from "@/lib/quran/search-normalize";
import { loadOfflineHafsSearchIndex } from "@/lib/quran/study-chunks";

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
  const [matches, setMatches] = useState<LiveMatchRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(false);
  const [indexError, setIndexError] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);
  const usingFallbackRef = useRef(false);

  const ensureWorkerReady = () => {
    if (workerRef.current || usingFallbackRef.current) return;
    if (typeof Worker !== "undefined") {
      try {
        const w = new Worker("/workers/mushaf-search-worker.js");
        w.onmessage = (e: MessageEvent) => {
          const msg = e.data as {
            type?: string;
            requestId?: number;
            totalCount?: number;
            matches?: LiveMatchRow[];
            elapsedMs?: number;
            message?: string;
          };
          if (msg.type === "READY") {
            setLoadingIndex(false);
            return;
          }
          if (msg.type === "ERROR") {
            setLoadingIndex(false);
            setIndexError("تعذر تحميل فهرس البحث الفوري.");
            return;
          }
          if (msg.type === "RESULTS") {
            if (msg.requestId !== reqIdRef.current) return;
            setLoadingIndex(false);
            setMatches(msg.matches ?? []);
            setTotalCount(msg.totalCount ?? 0);
            setElapsedMs(
              typeof msg.elapsedMs === "number" ? msg.elapsedMs : null
            );
          }
        };
        w.onerror = () => {
          usingFallbackRef.current = true;
          workerRef.current = null;
          setLoadingIndex(false);
        };
        workerRef.current = w;
        setLoadingIndex(true);
        w.postMessage({
          type: "PRELOAD",
          manifestUrl: "/data/search/manifest.json",
        });
        return;
      } catch {
        usingFallbackRef.current = true;
      }
    } else {
      usingFallbackRef.current = true;
    }
  };

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 120);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const q = debouncedQuery;
    if (q.length < 2) {
      setMatches([]);
      setTotalCount(0);
      setElapsedMs(null);
      return;
    }
    ensureWorkerReady();
    const id = ++reqIdRef.current;

    if (workerRef.current) {
      setIndexError(null);
      workerRef.current.postMessage({
        type: "SEARCH",
        requestId: id,
        query: q,
        limit: MAX_RENDERED_RESULTS,
        manifestUrl: "/data/search/manifest.json",
      });
      return;
    }

    // Fallback path only if Web Worker is unavailable
    let active = true;
    setLoadingIndex(true);
    const t0 = performance.now();
    loadOfflineHafsSearchIndex()
      .then((indexData) => {
        if (!active || id !== reqIdRef.current) return;
        if (!indexData) {
          setIndexError("تعذر تحميل فهرس البحث الفوري.");
          return;
        }
        const normQ = normalizeArabicQuranForSearch(q);
        const sMap = new Map(indexData.surahs.map((s) => [s.n, s.name]));
        const found: LiveMatchRow[] = [];
        let count = 0;
        for (const [surah, ayah, page, text, normText] of indexData.rows) {
          if (!normText.includes(normQ)) continue;
          count++;
          if (found.length < MAX_RENDERED_RESULTS) {
            found.push({
              surah,
              surahName: sMap.get(surah) ?? `سورة ${surah}`,
              ayah,
              page,
              text,
              verseKey: `${surah}:${ayah}`,
            });
          }
        }
        setMatches(found);
        setTotalCount(count);
        setElapsedMs(Number((performance.now() - t0).toFixed(2)));
      })
      .finally(() => {
        if (active) setLoadingIndex(false);
      });

    return () => {
      active = false;
    };
  }, [debouncedQuery]);

  const isActiveSearch = debouncedQuery.length >= 2;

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
          onFocus={ensureWorkerReady}
          onChange={(e) => {
            ensureWorkerReady();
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
              setMatches([]);
              setTotalCount(0);
              setElapsedMs(null);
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
            جارٍ تجهيز فهرس البحث الفوري والتحقق من بصمته (Web Worker)...
          </span>
        </p>
      )}

      {indexError && (
        <p className="text-[11px] text-rose-700 dark:text-rose-300">
          {indexError}
        </p>
      )}

      {isActiveSearch && !indexError && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
            <span>
              إجمالي النتائج:{" "}
              <strong className="text-[var(--accent-gold)]">
                {formatDigits(totalCount, numeralStyle)}
              </strong>{" "}
              آية
              {elapsedMs !== null && (
                <span className="mr-2 font-mono text-[10px] opacity-80">
                  ({elapsedMs} ms)
                </span>
              )}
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
                          {m.surahName.startsWith("سورة ")
                            ? m.surahName
                            : `سورة ${m.surahName}`}{" "}
                          — آية {formatDigits(m.ayah, numeralStyle)}
                        </span>
                        <span className="text-[var(--accent-gold)]">
                          ص {formatDigits(m.page, numeralStyle)}
                        </span>
                      </div>
                      <p
                        translate="no"
                        className="quran-text text-base leading-[1.95] text-[var(--text-secondary)]"
                      >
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

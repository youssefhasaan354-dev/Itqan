"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, Loader2, Trash2 } from "lucide-react";
import {
  getStudyChunksBaseUrl,
  loadStudyCatalog,
  type StudyCatalogBook,
} from "@/lib/quran/study-chunks";

const STUDY_CACHE_NAME = "athar-pwa-study-v1";
const DOWNLOADED_BOOKS_KEY = "athar-offline-study-books-v1";

function formatSize(bytes: number): string {
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} ك.ب`;
  return `${(kb / 1024).toFixed(2)} م.ب`;
}

/**
 * Addendum E: Per-book offline pack downloader & deleter inside CacheStorage.
 * Shows exact compressed size BEFORE downloading, tracks live progress,
 * and allows deleting any book anytime.
 */
export function OfflineBooksPanel() {
  const [books, setBooks] = useState<StudyCatalogBook[]>([]);
  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [progress, setProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const [cat, apiAllowed] = await Promise.all([
        loadStudyCatalog(),
        fetch("/api/mushaf/study/books")
          .then((r) => (r.ok ? r.json() : null))
          .then((j: { books?: Array<{ id: string }> } | null) =>
            j?.books ? new Set(j.books.map((b) => b.id)) : null
          )
          .catch(() => null),
      ]);
      if (active && cat?.books) {
        // Respect server-side production publishing gate when online
        const filtered = apiAllowed
          ? cat.books.filter((b) => apiAllowed.has(b.id))
          : cat.books;
        setBooks(filtered);
      }
      try {
        const raw = localStorage.getItem(DOWNLOADED_BOOKS_KEY);
        if (active && raw) {
          const parsed = JSON.parse(raw) as string[];
          if (Array.isArray(parsed)) setDownloadedIds(parsed);
        }
      } catch {
        // Ignore storage errors
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const persistDownloaded = (next: string[]) => {
    setDownloadedIds(next);
    try {
      localStorage.setItem(DOWNLOADED_BOOKS_KEY, JSON.stringify(next));
    } catch {
      // Ignore
    }
  };

  async function handleDownloadBook(book: StudyCatalogBook) {
    const base = getStudyChunksBaseUrl();
    if (!base || typeof caches === "undefined") {
      setStatusMsg("الحفظ دون إنترنت غير مدعوم في هذا المتصفح.");
      return;
    }
    setBusyId(book.id);
    setProgress({ done: 0, total: 114 });
    setStatusMsg(null);
    try {
      const cache = await caches.open(STUDY_CACHE_NAME);
      let done = 0;
      const CONCURRENCY = 6;
      const queue = Array.isArray(book.availableSurahs)
        ? [...book.availableSurahs]
        : Array.from({ length: 114 }, (_, i) => i + 1);
      setProgress({ done: 0, total: queue.length });
      const total = queue.length;
      async function worker() {
        while (queue.length > 0) {
          const s = queue.shift();
          if (!s) break;
          const url = `${base}/${book.chunksBasePath}/${s}.json`;
          try {
            const res = await fetch(url, { cache: "force-cache" });
            if (res.ok) await cache.put(url, res);
          } catch {
            // Transient fetch failure
          }
          done++;
          if (done % 6 === 0 || done === total) {
            setProgress({ done, total });
          }
        }
      }
      await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
      persistDownloaded(
        downloadedIds.includes(book.id)
          ? downloadedIds
          : [...downloadedIds, book.id]
      );
      setStatusMsg(`تم حفظ «${book.titleAr}» للاستخدام دون إنترنت.`);
    } finally {
      setBusyId(null);
      setProgress(null);
    }
  }

  async function handleDeleteBook(book: StudyCatalogBook) {
    const base = getStudyChunksBaseUrl();
    if (base && typeof caches !== "undefined") {
      const cache = await caches.open(STUDY_CACHE_NAME);
      const keys = await cache.keys();
      const prefix = `${base}/${book.chunksBasePath}/`;
      await Promise.all(
        keys.filter((k) => k.url.startsWith(prefix)).map((k) => cache.delete(k))
      );
    }
    persistDownloaded(downloadedIds.filter((id) => id !== book.id));
    setStatusMsg(`تم حذف «${book.titleAr}» من جهازك.`);
  }

  const totalDownloadedGzipBytes = books
    .filter((b) => downloadedIds.includes(b.id))
    .reduce((acc, b) => acc + b.totalGzipBytes, 0);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            حفظ كتب التفسير والإعراب والمعاني دون إنترنت ({books.length})
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            اختر الكتب التي تريد حفظها فقط؛ يُعرض الحجم المضغوط قبل التحميل ويمكن
            الحذف في أي وقت.
          </p>
        </div>
        {totalDownloadedGzipBytes > 0 && (
          <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1 text-xs font-semibold text-[var(--accent-gold)]">
            المحفوظ حالياً: {formatSize(totalDownloadedGzipBytes)}
          </span>
        )}
      </div>

      {statusMsg && (
        <p
          role="status"
          className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)]"
        >
          {statusMsg}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {books.map((book) => {
          const isSaved = downloadedIds.includes(book.id);
          const isBusy = busyId === book.id;
          return (
            <div
              key={book.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-display text-sm font-bold text-[var(--text-primary)]">
                    {book.titleAr}
                  </p>
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--accent-gold)]">
                    {formatSize(book.totalGzipBytes)}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {book.authorAr}
                </p>
                <p className="text-[10px] text-[var(--text-secondary)]">
                  {book.publisherAr} · تغطية {book.ayahCoverageCount} آية
                </p>
              </div>

              <div className="flex gap-2">
                {isSaved ? (
                  <>
                    <span className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      <span>محفوظ</span>
                    </span>
                    <button
                      type="button"
                      disabled={isBusy}
                      aria-label={`حذف ${book.titleAr} من الجهاز`}
                      onClick={() => void handleDeleteBook(book)}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-rose-500/40 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => void handleDownloadBook(book)}
                    className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 text-xs font-bold text-[var(--text-primary)] hover:opacity-90 disabled:opacity-50"
                  >
                    {isBusy && progress ? (
                      <>
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>
                          {progress.done}/{progress.total} سورة
                        </span>
                      </>
                    ) : (
                      <>
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>حفظ ({formatSize(book.totalGzipBytes)})</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

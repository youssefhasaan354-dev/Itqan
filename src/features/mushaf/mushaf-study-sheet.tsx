"use client";

import { motion, useDragControls } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Columns2,
  Copy,
  ExternalLink,
  FileText,
  GitCompareArrows,
  Lightbulb,
  Play,
  Share2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useMotionSettings } from "@/components/providers/motion-provider";
import { SacredSkeleton } from "@/components/motion/sacred-motion";
import { CompareQiraatPanel } from "@/features/mushaf/compare-qiraat-panel";
import { SACRED_TRANSITION } from "@/lib/motion";
import { formatDigits } from "@/lib/numerals";
import type { NumeralStyle } from "@/config/site";
import type { MushafAyahRecord } from "@/lib/quran/mushaf-helpers";
import {
  findEntriesForAyah,
  formatAyahRangeLabelAr,
  loadStudyCatalog,
  loadStudySurahChunk,
  type StudyBookKind,
  type StudyChunkEntry,
  type StudySurahChunk,
} from "@/lib/quran/study-chunks";

export type StudyTabId =
  "tafsir" | "asbab" | "irab" | "meanings" | "benefits" | "qiraat" | "compare";

export interface EnabledStudyBook {
  id: string;
  kind: StudyBookKind;
  titleAr: string;
  authorAr: string;
  eraAr: string | null;
  publisherAr: string;
  editionText: string;
  versionText: string;
  attributionAr: string;
  sourceUrl: string;
  chunksBasePath: string | null;
  cacheVersion?: number;
  sortOrder: number;
}

interface StudyMorphWord {
  wordNumber: number;
  dbWordIndex: number;
  wordText: string;
  translationEn: string | null;
  rootAr: string | null;
  lemmaAr: string | null;
  posSummaryAr: string | null;
}

interface StudyQiraatItem {
  id: number;
  ayahWord: string;
  qiraaText: string;
  readers: Array<{
    qiraaId: number | null;
    qiraaShortAr: string;
    qiraaFullAr: string;
    rawiId: number | null;
    rawiNameAr: string;
    rawiFullAr: string;
  }>;
}

interface MushafStudySheetProps {
  open: boolean;
  variant?: "sheet" | "panel";
  ayah: MushafAyahRecord | null;
  /** Mapped Hafs ayah number when reading non-Hafs riwaya */
  hafsAyahNumber?: number;
  /** Optional override font family for non-Hafs riwayat ayah preview text */
  ayahFontFamily?: string;
  /** Forces switching to this tab when `requestedTabNonce` changes */
  requestedTab?: StudyTabId | null;
  requestedTabNonce?: number;
  /** Server-allowed catalog riwaya slugs for Compare Qiraat (approved only in production) */
  allowedRiwayaSlugs?: string[];
  /** Currently active catalog riwaya slug */
  currentRiwayaSlug?: string;
  numeralStyle: NumeralStyle;
  onClose?: () => void;
  onPlayAyah?: (ayahId: number) => void;
  onSelectWordForPopover?: (wordIndex: number, wordText: string) => void;
}

function formatSurahDisplayAr(name: string): string {
  const trimmed = name.trim();
  return trimmed.startsWith("سورة ") ? trimmed : `سورة ${trimmed}`;
}

export function MushafStudySheet({
  open,
  variant = "sheet",
  ayah,
  hafsAyahNumber,
  ayahFontFamily,
  requestedTab = null,
  requestedTabNonce = 0,
  allowedRiwayaSlugs = ["hafs"],
  currentRiwayaSlug = "hafs",
  numeralStyle,
  onClose,
  onPlayAyah,
  onSelectWordForPopover,
}: MushafStudySheetProps) {
  const { effectiveMotion } = useMotionSettings();
  const dragControls = useDragControls();

  const [books, setBooks] = useState<EnabledStudyBook[]>([]);
  const [partialSurahsByBook, setPartialSurahsByBook] = useState<
    Record<string, number[]>
  >({});
  const [booksLoaded, setBooksLoaded] = useState(false);

  const [tab, setTab] = useState<StudyTabId>(requestedTab ?? "tafsir");

  useEffect(() => {
    if (requestedTab && requestedTabNonce > 0) {
      setTab(requestedTab);
    }
  }, [requestedTab, requestedTabNonce]);
  const [selectedBookByTab, setSelectedBookByTab] = useState<
    Record<"tafsir" | "asbab" | "irab" | "meanings", string>
  >({
    tafsir: "al-mokhtasar-quranenc",
    asbab: "wahidi-asbab",
    irab: "al-jadwal-irab",
    meanings: "al-siraj-meanings",
  });
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [secondaryTafsirId, setSecondaryTafsirId] = useState("ibn-kathir");

  const [chunksByBook, setChunksByBook] = useState<
    Record<string, StudySurahChunk | null>
  >({});
  const [loadingChunks, setLoadingChunks] = useState(false);

  const [morphologyWords, setMorphologyWords] = useState<StudyMorphWord[]>([]);
  const [qiraat, setQiraat] = useState<StudyQiraatItem[]>([]);
  const [hafsText, setHafsText] = useState<string | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const lookupSurah = ayah?.surahNumber ?? 0;
  const lookupAyah = hafsAyahNumber ?? ayah?.ayahNumber ?? 0;

  // 1) Fetch live enabled books list (respects instant admin toggles without deploy!)
  useEffect(() => {
    if (!open && variant === "sheet") return;
    if (booksLoaded) return;
    let active = true;
    (async () => {
      const cat = await loadStudyCatalog();
      if (cat?.books) {
        const partialMap: Record<string, number[]> = {};
        for (const cb of cat.books) {
          if (Array.isArray(cb.availableSurahs)) {
            partialMap[cb.id] = cb.availableSurahs;
          }
        }
        if (active) setPartialSurahsByBook(partialMap);
      }
      try {
        const res = await fetch("/api/mushaf/study/books");
        if (res.ok) {
          const j = (await res.json()) as { books?: EnabledStudyBook[] };
          if (active && Array.isArray(j.books) && j.books.length > 0) {
            setBooks(j.books);
            setBooksLoaded(true);
            return;
          }
        }
      } catch {
        // Offline fallback to static catalog.json
      }
      if (active && cat) {
        setBooks(
          cat.books.map((b) => ({
            id: b.id,
            kind: b.kind,
            titleAr: b.titleAr,
            authorAr: b.authorAr,
            eraAr: b.eraAr,
            publisherAr: b.publisherAr,
            editionText: b.editionText,
            versionText: b.versionText,
            attributionAr: b.attributionAr,
            sourceUrl: b.sourceUrl,
            chunksBasePath: b.chunksBasePath,
            cacheVersion: 1,
            sortOrder: b.sortOrder,
          }))
        );
      }
      if (active) setBooksLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [booksLoaded, open, variant]);

  const booksByKind = useMemo(() => {
    const hasSurahContent = (b: EnabledStudyBook) => {
      const avail = partialSurahsByBook[b.id];
      if (!avail || lookupSurah < 1) return true;
      return avail.includes(lookupSurah);
    };
    return {
      tafsir: books.filter((b) => b.kind === "tafsir" && hasSurahContent(b)),
      asbab: books.filter((b) => b.kind === "asbab" && hasSurahContent(b)),
      irab: books.filter((b) => b.kind === "irab" && hasSurahContent(b)),
      meanings: books.filter(
        (b) =>
          (b.kind === "meanings" || b.kind === "gharib") && hasSurahContent(b)
      ),
      benefits: books.filter(
        (b) => b.kind === "benefits" && hasSurahContent(b)
      ),
    };
  }, [books, lookupSurah, partialSurahsByBook]);

  // Keep selected book valid if an admin disables a book
  useEffect(() => {
    if (books.length === 0) return;
    setSelectedBookByTab((prev) => {
      const next = { ...prev };
      for (const k of ["tafsir", "asbab", "irab", "meanings"] as const) {
        const list = booksByKind[k];
        if (list.length > 0 && !list.some((b) => b.id === next[k])) {
          next[k] = list[0]!.id;
        }
      }
      return next;
    });
    if (
      booksByKind.tafsir.length > 1 &&
      !booksByKind.tafsir.some((b) => b.id === secondaryTafsirId)
    ) {
      setSecondaryTafsirId(booksByKind.tafsir[1]!.id);
    }
  }, [books.length, booksByKind, secondaryTafsirId]);

  // 2) Load morphology & qira'at from lightweight DB API
  useEffect(() => {
    if ((!open && variant === "sheet") || !ayah || lookupSurah < 1) return;
    let active = true;
    setMetaError(null);
    fetch(`/api/mushaf/study/ayah?surah=${lookupSurah}&ayah=${lookupAyah}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("تعذر تحميل القراءات والصرف.");
        return (await res.json()) as {
          hafsText?: string | null;
          morphologyWords?: StudyMorphWord[];
          qiraat?: StudyQiraatItem[];
        };
      })
      .then((json) => {
        if (!active) return;
        setHafsText(json.hafsText ?? null);
        setMorphologyWords(json.morphologyWords ?? []);
        setQiraat(json.qiraat ?? []);
      })
      .catch(() => {
        if (active) setMetaError("تعذر جلب بيانات القراءات والصرف مؤقتاً.");
      });
    return () => {
      active = false;
    };
  }, [ayah, lookupAyah, lookupSurah, open, variant]);

  // 3) Load static compressed JSON chunks for the active tab & selected book(s) on demand
  useEffect(() => {
    if ((!open && variant === "sheet") || !ayah || books.length === 0) return;

    const toFetch = new Set<string>();
    // Pre-fetch primary book of each tab so empty tabs can be hidden accurately
    if (selectedBookByTab.tafsir) toFetch.add(selectedBookByTab.tafsir);
    if (compareEnabled && secondaryTafsirId) toFetch.add(secondaryTafsirId);
    for (const b of booksByKind.asbab) toFetch.add(b.id);
    for (const b of booksByKind.irab) toFetch.add(b.id);
    for (const b of booksByKind.meanings) toFetch.add(b.id);
    for (const b of booksByKind.benefits) toFetch.add(b.id);

    const missing = [...toFetch].filter(
      (id) => !(`${id}:${lookupSurah}` in chunksByBook)
    );
    if (missing.length === 0) return;

    let active = true;
    setLoadingChunks(true);
    Promise.all(
      missing.map(async (id) => {
        const avail = partialSurahsByBook[id];
        if (avail && !avail.includes(lookupSurah)) {
          return { key: `${id}:${lookupSurah}`, chunk: null };
        }
        const meta = books.find((b) => b.id === id);
        const chunk = await loadStudySurahChunk(
          id,
          lookupSurah,
          meta?.chunksBasePath ?? undefined,
          meta?.cacheVersion
        );
        return { key: `${id}:${lookupSurah}`, chunk };
      })
    )
      .then((results) => {
        if (!active) return;
        setChunksByBook((prev) => {
          const next = { ...prev };
          for (const r of results) next[r.key] = r.chunk;
          return next;
        });
      })
      .finally(() => {
        if (active) setLoadingChunks(false);
      });

    return () => {
      active = false;
    };
  }, [
    ayah,
    books,
    booksByKind.asbab,
    booksByKind.benefits,
    booksByKind.irab,
    booksByKind.meanings,
    chunksByBook,
    compareEnabled,
    lookupSurah,
    open,
    partialSurahsByBook,
    secondaryTafsirId,
    selectedBookByTab.tafsir,
    variant,
  ]);

  // Compute entries for each category for the current ayah
  const entriesFor = (bookId: string): StudyChunkEntry[] =>
    findEntriesForAyah(
      chunksByBook[`${bookId}:${lookupSurah}`] ?? null,
      lookupAyah
    );

  const tabAvailability = useMemo(() => {
    const hasTafsir = booksByKind.tafsir.length > 0;
    const hasAsbab = booksByKind.asbab.some((b) => entriesFor(b.id).length > 0);
    const hasIrab =
      booksByKind.irab.some((b) => entriesFor(b.id).length > 0) ||
      morphologyWords.length > 0;
    const hasMeanings =
      booksByKind.meanings.some((b) => entriesFor(b.id).length > 0) ||
      morphologyWords.length > 0;
    const hasBenefits = booksByKind.benefits.some(
      (b) => entriesFor(b.id).length > 0
    );
    const hasQiraat = qiraat.length > 0;

    return {
      tafsir: hasTafsir,
      asbab: hasAsbab,
      irab: hasIrab,
      meanings: hasMeanings,
      benefits: hasBenefits,
      qiraat: hasQiraat,
      compare: true,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    booksByKind,
    chunksByBook,
    lookupAyah,
    lookupSurah,
    morphologyWords,
    qiraat,
  ]);

  const visibleTabs = useMemo(() => {
    const all: Array<{
      id: StudyTabId;
      label: string;
      Icon: typeof BookOpen;
    }> = [
      { id: "tafsir", label: "التفسير", Icon: BookOpen },
      { id: "compare", label: "قارن القراءات", Icon: GitCompareArrows },
      { id: "asbab", label: "أسباب النزول", Icon: BookOpen },
      { id: "irab", label: "الإعراب", Icon: FileText },
      { id: "meanings", label: "معاني الكلمات", Icon: Sparkles },
      { id: "benefits", label: "الفوائد والتدبر", Icon: Lightbulb },
      { id: "qiraat", label: "القراءات", Icon: Volume2 },
    ];
    return all.filter((t) => tabAvailability[t.id]);
  }, [tabAvailability]);

  // If the current tab became empty on a new ayah, switch cleanly to the first non-empty tab.
  // Wait for `booksLoaded` so the initial "tafsir" tab is never hijacked by "compare" before books load.
  useEffect(() => {
    if (!booksLoaded || visibleTabs.length === 0) return;
    if (!visibleTabs.some((t) => t.id === tab)) {
      setTab(visibleTabs[0]!.id);
    }
  }, [booksLoaded, tab, visibleTabs]);

  useEffect(() => {
    if (variant !== "sheet" || !open || !onClose) return;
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
  }, [onClose, open, variant]);

  if ((variant === "sheet" && !open) || !ayah) return null;

  const copyReferenceText = `﴿${ayah.textUthmani}﴾ [${formatSurahDisplayAr(ayah.surahNameAr)}: ${ayah.ayahNumber}]`;

  const renderBookAttribution = (book: EnabledStudyBook | undefined) => {
    if (!book) return null;
    // Addendum A: rights_status is strictly admin-only; show ONLY author, publisher, edition, version, and source publicly.
    return (
      <div className="space-y-1 border-b border-[var(--border-subtle)] pb-2">
        <h3 className="font-bold text-[var(--text-primary)]">{book.titleAr}</h3>
        <p className="text-[11px] text-[var(--text-muted)]">
          المؤلف: {book.authorAr}
          {book.eraAr ? ` (${book.eraAr})` : ""}
        </p>
        <p className="text-[11px] text-[var(--text-muted)]">
          {book.publisherAr ? `الناشر: ${book.publisherAr}` : ""}
          {book.editionText ? ` · ${book.editionText}` : ""}
          {book.versionText ? ` · نسخة ${book.versionText}` : ""}
        </p>
        <a
          href={book.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--accent-gold)] underline hover:opacity-80"
        >
          <span>المصدر الأصلي</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </div>
    );
  };

  const renderChunkEntries = (
    book: EnabledStudyBook | undefined,
    emptyText: string
  ) => {
    if (!book) return null;
    const items = entriesFor(book.id);
    return (
      <div className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
        {renderBookAttribution(book)}
        {items.length === 0 ? (
          <p className="text-xs leading-relaxed text-[var(--text-muted)]">
            {loadingChunks ? "جارٍ تحميل المحتوى..." : emptyText}
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((item, idx) => {
              const rangeLabel = formatAyahRangeLabelAr(item);
              return (
                <div
                  key={`${book.id}-${item.a}-${idx}`}
                  className="space-y-1.5"
                >
                  {rangeLabel && (
                    <span className="inline-flex rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent-gold)]">
                      يشمل {rangeLabel}
                    </span>
                  )}
                  {item.w && item.w.length > 0 ? (
                    <ul className="divide-y divide-[var(--border-subtle)]">
                      {item.w.map((wm, wi) => (
                        <li key={`${wm.word}-${wi}`} className="py-1.5">
                          <span
                            translate="no"
                            className="quran-text ml-2 text-base font-bold text-[var(--accent-gold)]"
                          >
                            {wm.word}:
                          </span>
                          <span className="text-xs leading-relaxed text-[var(--text-primary)]">
                            {wm.meaning}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs leading-[2.05] whitespace-pre-line text-[var(--text-primary)]">
                      {item.t}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const innerContent = (
    <>
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[var(--accent-gold)]">
            دراسة الآية · {ayah.verseKey}
            {hafsAyahNumber && hafsAyahNumber !== ayah.ayahNumber
              ? ` (تقابل حفص ${lookupSurah}:${hafsAyahNumber})`
              : ""}
          </p>
          <h2 className="font-display truncate text-base font-bold text-[var(--text-primary)]">
            {formatSurahDisplayAr(ayah.surahNameAr)} — الآية{" "}
            {formatDigits(ayah.ayahNumber, numeralStyle)}
          </h2>
        </div>
        {variant === "sheet" && onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة دراسة الآية"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Ayah Preview & Quick Actions */}
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/70 px-4 py-3">
        <p
          style={
            ayahFontFamily
              ? { fontFamily: `'${ayahFontFamily}', serif` }
              : undefined
          }
          translate="no"
          className={`${ayahFontFamily ? "" : "quran-text"} text-lg leading-[2.05] text-[var(--text-primary)]`}
        >
          {ayah.textUthmani}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {onPlayAyah && (
            <button
              type="button"
              onClick={() => onPlayAyah(ayah.id)}
              className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>استماع</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) {
                void navigator.clipboard.writeText(copyReferenceText);
                setCopyStatus("تم النسخ مع المرجع.");
                setTimeout(() => setCopyStatus(null), 2000);
              }
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>نسخ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (navigator.share) {
                void navigator
                  .share({
                    title: `${formatSurahDisplayAr(ayah.surahNameAr)} (${ayah.ayahNumber})`,
                    text: copyReferenceText,
                  })
                  .catch(() => {});
              }
            }}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
          >
            <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>مشاركة</span>
          </button>
          {copyStatus && (
            <span className="text-[11px] font-semibold text-[var(--accent-gold)]">
              {copyStatus}
            </span>
          )}
        </div>
      </div>

      {/* Tabs (empty tabs automatically hidden!) */}
      <div
        role="tablist"
        aria-label="أقسام دراسة الآية"
        className="flex gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 p-2"
      >
        {visibleTabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold transition-colors ${
              tab === id
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "text-[var(--text-muted)] hover:bg-[var(--bg-primary)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
        {!booksLoaded ||
        (loadingChunks && Object.keys(chunksByBook).length === 0) ? (
          <div role="status" aria-busy="true" className="space-y-3 py-2">
            <SacredSkeleton className="h-9 w-2/3" />
            <SacredSkeleton className="h-24 w-full" />
            <SacredSkeleton className="h-20 w-full" />
          </div>
        ) : (
          <>
            {metaError && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-800 dark:text-amber-300">
                {metaError}
              </p>
            )}

            {tab === "tafsir" && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="اختر كتاب التفسير"
                    value={selectedBookByTab.tafsir}
                    onChange={(e) =>
                      setSelectedBookByTab((p) => ({
                        ...p,
                        tafsir: e.target.value,
                      }))
                    }
                    className="min-h-[38px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold"
                  >
                    {booksByKind.tafsir.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.titleAr}
                      </option>
                    ))}
                  </select>

                  {booksByKind.tafsir.length > 1 && variant === "sheet" && (
                    <button
                      type="button"
                      aria-pressed={compareEnabled}
                      onClick={() => setCompareEnabled((v) => !v)}
                      className={`inline-flex min-h-[38px] items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold ${
                        compareEnabled
                          ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                      }`}
                    >
                      <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>مقارنة</span>
                    </button>
                  )}
                </div>

                {compareEnabled && booksByKind.tafsir.length > 1 && (
                  <select
                    aria-label="اختر التفسير الثاني للمقارنة"
                    value={secondaryTafsirId}
                    onChange={(e) => setSecondaryTafsirId(e.target.value)}
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold"
                  >
                    {booksByKind.tafsir.map((src) => (
                      <option key={`cmp-${src.id}`} value={src.id}>
                        {src.titleAr}
                      </option>
                    ))}
                  </select>
                )}

                <div
                  className={
                    compareEnabled && variant === "sheet"
                      ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                      : "space-y-3"
                  }
                >
                  {renderChunkEntries(
                    booksByKind.tafsir.find(
                      (b) => b.id === selectedBookByTab.tafsir
                    ),
                    "لا يتوفر نص لهذه الآية في هذا الكتاب (قد يكون التغطية جزئية أو مدمجة)."
                  )}
                  {compareEnabled &&
                    variant === "sheet" &&
                    renderChunkEntries(
                      booksByKind.tafsir.find(
                        (b) => b.id === secondaryTafsirId
                      ),
                      "لا يتوفر نص لهذه الآية في الكتاب الثاني."
                    )}
                </div>
              </div>
            )}

            {tab === "asbab" && (
              <div className="space-y-3">
                {booksByKind.asbab.length > 1 && (
                  <select
                    aria-label="اختر كتاب أسباب النزول"
                    value={selectedBookByTab.asbab}
                    onChange={(e) =>
                      setSelectedBookByTab((p) => ({
                        ...p,
                        asbab: e.target.value,
                      }))
                    }
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold"
                  >
                    {booksByKind.asbab.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.titleAr}
                      </option>
                    ))}
                  </select>
                )}
                {renderChunkEntries(
                  booksByKind.asbab.find(
                    (b) => b.id === selectedBookByTab.asbab
                  ),
                  "لم يُذكر سبب نزول خاص لهذه الآية في هذا الكتاب."
                )}
              </div>
            )}

            {tab === "irab" && (
              <div className="space-y-3">
                {booksByKind.irab.length > 1 && (
                  <select
                    aria-label="اختر كتاب الإعراب"
                    value={selectedBookByTab.irab}
                    onChange={(e) =>
                      setSelectedBookByTab((p) => ({
                        ...p,
                        irab: e.target.value,
                      }))
                    }
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold"
                  >
                    {booksByKind.irab.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.titleAr}
                      </option>
                    ))}
                  </select>
                )}
                {renderChunkEntries(
                  booksByKind.irab.find((b) => b.id === selectedBookByTab.irab),
                  "لم يُدرج نص مفرد لهذه الآية في هذا الكتاب."
                )}

                {morphologyWords.length > 0 && (
                  <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                    <h3 className="font-bold text-[var(--text-primary)]">
                      التحليل الصرفي للكلمات (انقر للجذر والمواضع)
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {morphologyWords.map((w) => (
                        <button
                          key={w.wordNumber}
                          type="button"
                          onClick={() =>
                            onSelectWordForPopover?.(w.dbWordIndex, w.wordText)
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 hover:border-[var(--border-gold)]"
                        >
                          <span
                            translate="no"
                            className="quran-text text-sm text-[var(--text-primary)]"
                          >
                            {w.wordText}
                          </span>
                          {w.rootAr && (
                            <span className="text-[10px] font-semibold text-[var(--accent-gold)]">
                              ({w.rootAr})
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "meanings" && (
              <div className="space-y-3">
                {booksByKind.meanings.length > 1 && (
                  <select
                    aria-label="اختر كتاب معاني الكلمات"
                    value={selectedBookByTab.meanings}
                    onChange={(e) =>
                      setSelectedBookByTab((p) => ({
                        ...p,
                        meanings: e.target.value,
                      }))
                    }
                    className="min-h-[38px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold"
                  >
                    {booksByKind.meanings.map((src) => (
                      <option key={src.id} value={src.id}>
                        {src.titleAr}
                      </option>
                    ))}
                  </select>
                )}
                {renderChunkEntries(
                  booksByKind.meanings.find(
                    (b) => b.id === selectedBookByTab.meanings
                  ),
                  "لا تتوفر مفردات مسجلة لهذه الآية في هذا الكتاب."
                )}
              </div>
            )}

            {tab === "benefits" && (
              <div className="space-y-3">
                {booksByKind.benefits.map((book) => {
                  const items = entriesFor(book.id);
                  if (items.length === 0) return null;
                  return (
                    <div
                      key={book.id}
                      className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                    >
                      {renderBookAttribution(book)}
                      <div className="space-y-2.5">
                        {items.map((n, idx) => (
                          <div
                            key={`${book.id}-${idx}`}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                          >
                            <p className="text-xs leading-[1.95] whitespace-pre-line text-[var(--text-primary)]">
                              {n.t}
                            </p>
                            {(n.au || n.cat) && (
                              <p className="mt-1.5 text-[10px] font-medium text-[var(--text-muted)]">
                                {n.au ? `— ${n.au}` : ""}
                                {n.cat ? ` · ${n.cat}` : ""}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {tab === "compare" && (
              <CompareQiraatPanel
                surahNumber={lookupSurah}
                hafsAyahNumber={lookupAyah}
                hafsText={
                  hafsText ??
                  (currentRiwayaSlug === "hafs" ? ayah.textUthmani : null)
                }
                allowedRiwayaSlugs={allowedRiwayaSlugs}
                currentRiwayaSlug={currentRiwayaSlug}
                numeralStyle={numeralStyle}
                qiraatItems={qiraat}
              />
            )}

            {tab === "qiraat" && (
              <div className="space-y-2.5">
                {qiraat.map((q) => (
                  <div
                    key={q.id}
                    className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
                  >
                    {q.ayahWord && (
                      <p
                        translate="no"
                        className="quran-text text-lg font-bold text-[var(--accent-gold)]"
                      >
                        {q.ayahWord}
                      </p>
                    )}
                    <p className="leading-loose text-[var(--text-primary)]">
                      {q.qiraaText}
                    </p>
                    {q.readers.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-1">
                        {q.readers.map((r, idx) => (
                          <span
                            key={`${q.id}-${idx}`}
                            className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-primary)]"
                          >
                            {r.qiraaShortAr || r.qiraaFullAr}
                            {r.rawiNameAr ? ` (${r.rawiNameAr})` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </>
  );

  // Desktop Persistent Side Panel
  if (variant === "panel") {
    return (
      <aside
        aria-label={`لوحة دراسة الآية ${ayah.verseKey}`}
        data-mushaf-study-panel="desktop"
        className="flex max-h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-sm lg:sticky lg:top-4"
      >
        {innerContent}
      </aside>
    );
  }

  // Mobile Bottom Sheet / Modal
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] lg:items-stretch lg:justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`نافذة دراسة الآية ${ayah.verseKey}`}
      onClick={onClose}
    >
      <motion.div
        dir="rtl"
        drag={effectiveMotion === "off" ? false : "y"}
        dragControls={dragControls}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 260 }}
        dragElastic={0.18}
        onDragEnd={(_, info) => {
          if (info.offset.y > 105 || info.velocity.y > 500) {
            onClose?.();
          }
        }}
        initial={effectiveMotion === "off" ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SACRED_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-2xl lg:h-full lg:max-h-none lg:max-w-2xl lg:rounded-none lg:rounded-r-3xl"
      >
        <div
          onPointerDown={(e) => {
            if (effectiveMotion !== "off") dragControls.start(e);
          }}
          className="flex cursor-grab touch-none justify-center pt-2.5 pb-1 active:cursor-grabbing lg:hidden"
          aria-hidden="true"
        >
          <span className="h-1.5 w-12 rounded-full bg-[var(--border-gold)]/70" />
        </div>
        {innerContent}
      </motion.div>
    </div>
  );
}

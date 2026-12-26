"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  BookOpen,
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  HardDrive,
  Info,
  MessageSquarePlus,
  Play,
  Repeat,
  Search,
  Share2,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { PwaInstallButton } from "@/components/pwa/pwa-manager";
import { OfflinePackDrawer } from "@/features/mushaf/offline-pack-drawer";
import {
  deleteAyahNoteAction,
  syncMushafLastReadAction,
  toggleAyahBookmarkAction,
  updatePreferredReciterAction,
  upsertAyahNoteAction,
} from "@/features/mushaf/mushaf-actions";
import {
  MushafAudioBar,
  type ActiveWordHighlight,
} from "@/features/mushaf/mushaf-audio-bar";
import { ErrorState } from "@/components/shared/error-state";
import {
  TajweedLegendPanel,
  TajweedText,
} from "@/features/mushaf/tajweed-text";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  getOfflineEditionPack,
  verifyStoredEditionPackIntegrity,
} from "@/lib/pwa/offline-packs";
import { CANONICAL_PAGE_COUNT } from "@/lib/quran/canonical";
import type {
  MadaniLineSlot,
  MushafAyahRecord,
  MushafHizbStart,
  MushafJuzStart,
  MushafReciterInfo,
  MushafSurahMeta,
  MushafUserState,
  PublishedEditionOption,
  PublishedRiwayaOption,
} from "@/lib/quran/mushaf-helpers";
import type { SearchMatchMode } from "@/lib/quran/search-normalize";

interface SearchResultRow {
  id: number;
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  verseKey: string;
  page: number;
  textUthmani: string;
  highlights?: Array<{ text: string; matched: boolean }>;
}

interface MushafReaderClientProps {
  page: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
  surahs: MushafSurahMeta[];
  juzStarts: MushafJuzStart[];
  hizbStarts?: MushafHizbStart[];
  bismillahText: string;
  reciters: MushafReciterInfo[];
  riwayat: PublishedRiwayaOption[];
  editions: PublishedEditionOption[];
  activeRiwayaSlug: string;
  activeEdition: PublishedEditionOption;
  isAuthenticated: boolean;
  initialUserState: MushafUserState;
  highlightVerseKey?: string | null;
  initialReadingMode?: "page" | "continuous";
  hasExplicitQuery?: boolean;
  numeralStyle: NumeralStyle;
  showRiwayaSelectors?: boolean;
  hasPublishedTafsir?: boolean;
  pwaEnabled?: boolean;
  pwaOfflinePacksEnabled?: boolean;
  pwaAudioOfflineEnabled?: boolean;
  loadError?: string | null;
}

const GUEST_LAST_READ_KEY = "athar-mushaf-last-read-v1";
const MUSHAF_PREFS_KEY = "athar-mushaf-prefs-v1";
const FONT_SIZE_STEPS = [
  {
    id: "sm",
    label: "ص",
    madaniClass: "text-base md:text-[18px] xl:text-[20px]",
    flowClass: "text-xl",
  },
  {
    id: "md",
    label: "م",
    madaniClass: "text-lg md:text-[20px] xl:text-[23px]",
    flowClass: "text-2xl",
  },
  {
    id: "lg",
    label: "ك",
    madaniClass: "text-xl md:text-[22px] xl:text-[26px]",
    flowClass: "text-3xl",
  },
  {
    id: "xl",
    label: "ك+",
    madaniClass: "text-3xl md:text-[34px]",
    flowClass: "text-4xl",
  },
] as const;

export function MushafReaderClient({
  page,
  ayahs,
  madaniLines,
  surahs,
  juzStarts,
  hizbStarts = [],
  bismillahText,
  reciters,
  riwayat,
  editions,
  activeRiwayaSlug,
  activeEdition,
  isAuthenticated,
  initialUserState,
  highlightVerseKey = null,
  initialReadingMode = "page",
  hasExplicitQuery = false,
  numeralStyle,
  showRiwayaSelectors = false,
  hasPublishedTafsir = false,
  pwaEnabled = false,
  pwaOfflinePacksEnabled = false,
  pwaAudioOfflineEnabled = false,
  loadError = null,
}: MushafReaderClientProps) {
  const router = useRouter();
  const [isNavPending, startNavTransition] = useTransition();
  const [isMutPending, startMutTransition] = useTransition();

  const [tajweedEnabled, setTajweedEnabled] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [fontIdx, setFontIdx] = useState(1);
  const [autoFlowFallback, setAutoFlowFallback] = useState(false);
  const madaniFrameRef = useRef<HTMLDivElement | null>(null);
  const [viewportTick, setViewportTick] = useState(0);
  const [selectedAyahId, setSelectedAyahId] = useState<number | null>(() => {
    if (highlightVerseKey) {
      const found = ayahs.find((a) => a.verseKey === highlightVerseKey);
      if (found) return found.id;
    }
    return ayahs[0]?.id ?? null;
  });

  const [activeAudioAyahId, setActiveAudioAyahId] = useState<number | null>(
    null
  );
  const [activeWordHighlight, setActiveWordHighlight] =
    useState<ActiveWordHighlight | null>(null);
  const [playTrigger, setPlayTrigger] = useState<{
    ayahId: number;
    nonce: number;
  } | null>(null);
  const [repeatTrigger, setRepeatTrigger] = useState<{
    ayahId: number;
    nonce: number;
  } | null>(null);
  const [memorizationMode, setMemorizationMode] = useState(false);
  const [hideTextForSelfTest, setHideTextForSelfTest] = useState(false);
  const [revealedAyahIds, setRevealedAyahIds] = useState<number[]>([]);
  const [memFromAyahId, setMemFromAyahId] = useState<number>(ayahs[0]?.id ?? 1);
  const [memToAyahId, setMemToAyahId] = useState<number>(
    ayahs[ayahs.length - 1]?.id ?? 1
  );
  const [memRepeatCount, setMemRepeatCount] = useState<number>(3);
  const [memRangeRequest, setMemRangeRequest] = useState<{
    fromAyahId: number;
    toAyahId: number;
    repeatCount: number;
    nonce: number;
  } | null>(null);
  const [readingMode, setReadingMode] = useState<"page" | "continuous">(
    initialReadingMode
  );
  const [readerTheme, setReaderTheme] = useState<
    "default" | "white" | "dark" | "sepia"
  >("default");
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const [extraContinuousAyahs, setExtraContinuousAyahs] = useState<
    MushafAyahRecord[]
  >([]);
  const [continuousLastPage, setContinuousLastPage] = useState(page);
  const [isLoadingMorePages, setIsLoadingMorePages] = useState(false);
  const [offlineFallbackAyahs, setOfflineFallbackAyahs] = useState<
    MushafAyahRecord[] | null
  >(null);
  const [hasEditionOffline, setHasEditionOffline] = useState(false);
  const [offlineDrawerOpen, setOfflineDrawerOpen] = useState(false);
  const [activeReciterMeta, setActiveReciterMeta] =
    useState<MushafReciterInfo | null>(reciters[0] ?? null);
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(
    null
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [searchMode, setSearchMode] = useState<SearchMatchMode>("partial");
  const [searchJuz, setSearchJuz] = useState<string>("");
  const [searchFromSurah, setSearchFromSurah] = useState<string>("");
  const [searchToSurah, setSearchToSurah] = useState<string>("");
  const [searchResults, setSearchResults] = useState<SearchResultRow[] | null>(
    null
  );
  const [searchTotalCount, setSearchTotalCount] = useState(0);
  const [searchPage, setSearchPage] = useState(1);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [pageInput, setPageInput] = useState(String(page));

  const [bookmarks, setBookmarks] = useState(initialUserState.bookmarks);
  const [notesByAyahId, setNotesByAyahId] = useState(
    initialUserState.notesByAyahId
  );
  const [noteDraft, setNoteDraft] = useState("");
  const [guestLastReadPage, setGuestLastReadPage] = useState<number | null>(
    null
  );
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    setPageInput(String(page));
    setExtraContinuousAyahs([]);
    setContinuousLastPage(page);
    setOfflineFallbackAyahs(null);
    setRevealedAyahIds([]);
    setMemFromAyahId(ayahs[0]?.id ?? 1);
    setMemToAyahId(ayahs[ayahs.length - 1]?.id ?? 1);
    if (highlightVerseKey) {
      const matched = ayahs.find((a) => a.verseKey === highlightVerseKey);
      if (matched) setSelectedAyahId(matched.id);
    } else if (ayahs[0]) {
      setSelectedAyahId(ayahs[0].id);
    }
  }, [ayahs, highlightVerseKey, page]);

  // Load persisted Mushaf preferences & optional offline fallback if live query fails
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MUSHAF_PREFS_KEY);
      if (raw) {
        const prefs = JSON.parse(raw) as {
          readingMode?: "page" | "continuous";
          readerTheme?: "default" | "white" | "dark" | "sepia";
          editionSlug?: string;
          riwayaSlug?: string;
        };
        if (prefs.readingMode && !hasExplicitQuery) {
          setReadingMode(prefs.readingMode);
        }
        if (prefs.readerTheme) {
          setReaderTheme(prefs.readerTheme);
        }
        if (
          !hasExplicitQuery &&
          prefs.editionSlug &&
          prefs.editionSlug !== activeEdition.slug &&
          editions.some((e) => e.slug === prefs.editionSlug)
        ) {
          const qs = new URLSearchParams({ edition: prefs.editionSlug });
          if (prefs.riwayaSlug && prefs.riwayaSlug !== "hafs-default") {
            qs.set("riwaya", prefs.riwayaSlug);
          }
          router.replace(`/mushaf?${qs.toString()}`);
        }
      }
    } catch {
      // Ignore storage failure
    }
  }, [activeEdition.slug, editions, hasExplicitQuery, router]);

  useEffect(() => {
    try {
      localStorage.setItem(
        MUSHAF_PREFS_KEY,
        JSON.stringify({
          readingMode,
          readerTheme,
          editionSlug: activeEdition.slug,
          riwayaSlug: activeRiwayaSlug,
        })
      );
    } catch {
      // Ignore storage failure
    }
  }, [activeEdition.slug, activeRiwayaSlug, readerTheme, readingMode]);

  useEffect(() => {
    if (!loadError && ayahs.length > 0) return;
    let active = true;
    getOfflineEditionPack(activeEdition.slug)
      .then(async (pack) => {
        if (!active || !pack) return;
        const ok = await verifyStoredEditionPackIntegrity(pack);
        if (!active || !ok) return;
        const pageRows = pack.ayahs
          .filter((a) => a.page === page)
          .map<MushafAyahRecord>((a) => ({
            ...a,
            textUthmaniTajweed: a.textUthmani,
            words: [],
          }));
        if (pageRows.length > 0) {
          setOfflineFallbackAyahs(pageRows);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeEdition.slug, ayahs.length, loadError, page]);

  useEffect(() => {
    return () => {
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
      }
    };
  }, []);

  async function toggleWakeLock() {
    if (wakeLockActive && wakeLockRef.current) {
      await wakeLockRef.current.release().catch(() => {});
      wakeLockRef.current = null;
      setWakeLockActive(false);
      return;
    }
    const navWakeLock =
      typeof navigator !== "undefined"
        ? (
            navigator as unknown as {
              wakeLock?: {
                request: (
                  kind: "screen"
                ) => Promise<{ release: () => Promise<void> }>;
              };
            }
          ).wakeLock
        : undefined;
    if (!navWakeLock) {
      setActionFeedback("ميزة إبقاء الشاشة مضيئة غير مدعومة في هذا المتصفح.");
      return;
    }
    try {
      const sentinel = await navWakeLock.request("screen");
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
      setActionFeedback("تم تفعيل إبقاء الشاشة مضيئة أثناء التلاوة.");
    } catch {
      setActionFeedback("تعذر تفعيل قفل إضاءة الشاشة حالياً.");
    }
  }

  async function loadNextContinuousPage() {
    if (continuousLastPage >= totalPages || isLoadingMorePages) return;
    const nextP = continuousLastPage + 1;
    setIsLoadingMorePages(true);
    try {
      const qs = new URLSearchParams({
        edition: activeEdition.slug,
        page: String(nextP),
      });
      const res = await fetch(`/api/mushaf/page?${qs.toString()}`);
      if (!res.ok) return;
      const json = (await res.json()) as { ayahs?: MushafAyahRecord[] };
      if (json.ayahs && json.ayahs.length > 0) {
        setExtraContinuousAyahs((prev) => [...prev, ...json.ayahs!]);
        setContinuousLastPage(nextP);
      }
    } finally {
      setIsLoadingMorePages(false);
    }
  }

  // Persist last read: DB sync when authenticated, localStorage when guest
  useEffect(() => {
    const firstAyah = ayahs[0];
    if (!firstAyah) return;

    if (!isAuthenticated) {
      try {
        const prev = localStorage.getItem(GUEST_LAST_READ_KEY);
        if (prev) {
          const parsed = JSON.parse(prev) as { page?: number };
          if (parsed.page && parsed.page !== page) {
            setGuestLastReadPage(parsed.page);
          }
        }
        localStorage.setItem(
          GUEST_LAST_READ_KEY,
          JSON.stringify({ page, updatedAt: Date.now() })
        );
      } catch {
        // Ignore storage errors cleanly
      }
      return;
    }

    const timer = setTimeout(() => {
      void syncMushafLastReadAction({
        mushafPage: page,
        surahNumber: firstAyah.surahNumber,
        ayahNumber: firstAyah.ayahNumber,
      });
    }, 1200);
    return () => clearTimeout(timer);
  }, [ayahs, isAuthenticated, page]);

  const totalPages = activeEdition.pagesCount || CANONICAL_PAGE_COUNT;

  const navigateToPage = (
    targetPage: number,
    verseKey?: string,
    riwayaSlugOverride?: string,
    editionSlugOverride?: string
  ) => {
    const safe = Math.max(1, Math.min(totalPages, targetPage));
    const rSlug = riwayaSlugOverride ?? activeRiwayaSlug;
    const eSlug = editionSlugOverride ?? activeEdition.slug;
    const qs = new URLSearchParams({ page: String(safe) });
    if (verseKey) qs.set("verse", verseKey);
    if (rSlug && rSlug !== "hafs-default") qs.set("riwaya", rSlug);
    if (eSlug && eSlug !== "hafs-default") qs.set("edition", eSlug);
    startNavTransition(() => {
      router.push(`/mushaf?${qs.toString()}`);
    });
  };

  async function runSearch(targetPage = 1, queryOverride?: string) {
    const q = (queryOverride ?? searchQuery).trim();
    if (!q) {
      setSearchResults(null);
      setSearchTotalCount(0);
      return;
    }
    setIsSearching(true);
    try {
      const qs = new URLSearchParams({
        q,
        mode: searchMode,
        editionSlug: activeEdition.slug,
        page: String(targetPage),
      });
      if (searchJuz) qs.set("juz", searchJuz);
      if (searchFromSurah) qs.set("fromSurah", searchFromSurah);
      if (searchToSurah) qs.set("toSurah", searchToSurah);
      const res = await fetch(`/api/mushaf/search?${qs.toString()}`);
      const json = (await res.json()) as {
        results?: SearchResultRow[];
        totalCount?: number;
        page?: number;
      };
      setSearchResults(json.results ?? []);
      setSearchTotalCount(json.totalCount ?? json.results?.length ?? 0);
      setSearchPage(json.page ?? targetPage);
      if (isAuthenticated && !recentSearches.includes(q)) {
        setRecentSearches((prev) => [q, ...prev].slice(0, 6));
      }
    } finally {
      setIsSearching(false);
    }
  }

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    await runSearch(1);
  }

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    fetch("/api/mushaf/search?historyOnly=1")
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (data: { recentSearches?: Array<{ queryText: string }> } | null) => {
          if (!active || !data?.recentSearches) return;
          setRecentSearches(
            Array.from(
              new Set(data.recentSearches.map((h) => h.queryText))
            ).slice(0, 6)
          );
        }
      )
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    const onResize = () => setViewportTick((n) => n + 1);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useLayoutEffect(() => {
    setAutoFlowFallback(false);
  }, [page, fontIdx, tajweedEnabled, viewportTick]);

  useLayoutEffect(() => {
    if (tajweedEnabled || madaniLines.length === 0 || autoFlowFallback) return;
    const container = madaniFrameRef.current;
    if (!container || container.offsetParent === null) return;

    const frameRect = container.getBoundingClientRect();
    let hasOverflow = container.scrollWidth > container.clientWidth + 2;
    if (!hasOverflow) {
      const lineEls = Array.from(
        container.querySelectorAll<HTMLElement>("[data-mushaf-line]")
      );
      for (const el of lineEls) {
        const elRect = el.getBoundingClientRect();
        if (
          el.scrollWidth > el.clientWidth + 2 ||
          elRect.width > frameRect.width + 2
        ) {
          hasOverflow = true;
          break;
        }
        if (el.dataset.mushafSlotKind === "words") {
          const children = Array.from(el.children) as HTMLElement[];
          if (children.length > 1) {
            const topValues = children.map(
              (c) => c.getBoundingClientRect().top
            );
            if (Math.max(...topValues) - Math.min(...topValues) > 18) {
              hasOverflow = true;
              break;
            }
          }
        }
      }
    }
    if (hasOverflow) {
      setAutoFlowFallback(true);
    }
  }, [
    autoFlowFallback,
    fontIdx,
    madaniLines.length,
    page,
    tajweedEnabled,
    viewportTick,
  ]);

  const currentJuz = ayahs[0]?.juz ?? 1;
  const currentSurahNum = ayahs[0]?.surahNumber ?? 1;
  const surahsInPage = useMemo(() => {
    const seen = new Set<number>();
    const names: string[] = [];
    for (const a of ayahs) {
      if (!seen.has(a.surahNumber)) {
        seen.add(a.surahNumber);
        names.push(a.surahNameAr);
      }
    }
    return names;
  }, [ayahs]);

  const surahsMap = useMemo(
    () => new Map(surahs.map((s) => [s.number, s])),
    [surahs]
  );

  const selectedAyah = useMemo(
    () => ayahs.find((a) => a.id === selectedAyahId) ?? ayahs[0] ?? null,
    [ayahs, selectedAyahId]
  );

  const isSelectedBookmarked = useMemo(() => {
    if (!selectedAyah) return false;
    return bookmarks.some(
      (b) =>
        b.surahNumber === selectedAyah.surahNumber &&
        b.ayahNumber === selectedAyah.ayahNumber
    );
  }, [bookmarks, selectedAyah]);

  const fontStep = FONT_SIZE_STEPS[fontIdx] ?? FONT_SIZE_STEPS[1];
  const displayAyahs = useMemo(
    () =>
      offlineFallbackAyahs ??
      (readingMode === "continuous"
        ? [...ayahs, ...extraContinuousAyahs]
        : ayahs),
    [ayahs, extraContinuousAyahs, offlineFallbackAyahs, readingMode]
  );

  const customFontFamilyName =
    !activeEdition.isBuiltInDefault && activeEdition.fontUrl
      ? `AtharEditionFont_${activeEdition.slug.replace(/[^a-zA-Z0-9]/g, "_")}`
      : null;
  const customFontStyle = customFontFamilyName
    ? { fontFamily: `'${customFontFamilyName}'` }
    : undefined;

  const readerArticleThemeClass =
    readerTheme === "sepia"
      ? "mushaf-theme-sepia"
      : readerTheme === "dark"
        ? "!bg-[#061329] !text-[#F3F6FB]"
        : readerTheme === "white"
          ? "!bg-[#FFFFFF] !text-[#002057]"
          : "bg-[var(--bg-elevated)]";

  const currentSurahMeta = surahsMap.get(currentSurahNum) ?? null;
  const currentHizb = ayahs[0]?.hizb ?? 1;

  return (
    <div
      dir="rtl"
      className="mx-auto max-w-6xl space-y-5 px-3 py-6 sm:px-6 lg:px-8"
    >
      {customFontFamilyName && activeEdition.fontUrl && (
        <style>{`@font-face { font-family: '${customFontFamilyName}'; src: url('${activeEdition.fontUrl}') format('woff2'); font-display: swap; }`}</style>
      )}
      {/* Top Toolbar: Page, Surah, Juz Navigation + Tajweed + Font Size */}
      <header className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display flex items-center gap-2 text-xl font-bold text-[var(--text-primary)] sm:text-2xl">
              <BookOpen
                className="h-5 w-5 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span>المصحف الشريف</span>
            </h1>
            <p className="mt-0.5 text-xs text-[var(--text-muted)]">
              {surahsInPage.join(" · ")} — الجزء{" "}
              {formatDigits(currentJuz, numeralStyle)} — صفحة{" "}
              {formatDigits(page, numeralStyle)} من{" "}
              {formatDigits(totalPages, numeralStyle)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isAuthenticated
              ? initialUserState.lastReadPage
              : guestLastReadPage) && (
              <button
                type="button"
                onClick={() =>
                  navigateToPage(
                    isAuthenticated
                      ? initialUserState.lastReadPage!
                      : guestLastReadPage!
                  )
                }
                className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-gold)] hover:opacity-90"
              >
                آخر قراءة: ص{" "}
                {formatDigits(
                  isAuthenticated
                    ? initialUserState.lastReadPage!
                    : guestLastReadPage!,
                  numeralStyle
                )}
              </button>
            )}

            {/* Font size controls */}
            <div
              role="group"
              aria-label="حجم الخط القرآني"
              className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-0.5"
            >
              {FONT_SIZE_STEPS.map((step, idx) => (
                <button
                  key={step.id}
                  type="button"
                  onClick={() => setFontIdx(idx)}
                  aria-pressed={fontIdx === idx}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    fontIdx === idx
                      ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {step.label}
                </button>
              ))}
            </div>

            {/* Tajweed Toggle */}
            <button
              type="button"
              onClick={() => setTajweedEnabled((v) => !v)}
              aria-pressed={tajweedEnabled}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                tajweedEnabled
                  ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>تلوين التجويد</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMemorizationMode((v) => !v);
                setHideTextForSelfTest(false);
                setRevealedAyahIds([]);
              }}
              aria-pressed={memorizationMode}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                memorizationMode
                  ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
              }`}
            >
              <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
              <span>وضع الحفظ</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLegend((v) => !v)}
              aria-expanded={showLegend}
              aria-label="دليل ألوان التجويد"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:border-[var(--border-gold)]"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              <span>دليل الألوان</span>
            </button>

            {/* Reading Mode: Page vs Continuous */}
            <div
              role="group"
              aria-label="وضع القراءة"
              className="inline-flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={readingMode === "page"}
                onClick={() => setReadingMode("page")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  readingMode === "page"
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                صفحات
              </button>
              <button
                type="button"
                aria-pressed={readingMode === "continuous"}
                onClick={() => setReadingMode("continuous")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                  readingMode === "continuous"
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                متواصل
              </button>
            </div>

            {/* Reader Theme: Default / White / Dark / Sepia */}
            <select
              aria-label="مظهر صفحة المصحف"
              value={readerTheme}
              onChange={(e) =>
                setReaderTheme(
                  e.target.value as "default" | "white" | "dark" | "sepia"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs"
            >
              <option value="default">مظهر الموقع</option>
              <option value="white">صفحة بيضاء</option>
              <option value="sepia">ورق دافئ (Sepia)</option>
              <option value="dark">صفحة ليلية</option>
            </select>

            {/* Wake Lock */}
            <button
              type="button"
              onClick={() => void toggleWakeLock()}
              aria-pressed={wakeLockActive}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
                wakeLockActive
                  ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-muted)]"
              }`}
            >
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              <span>إبقاء الشاشة</span>
            </button>

            {pwaEnabled && (
              <>
                <button
                  type="button"
                  onClick={() => setOfflineDrawerOpen(true)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    hasEditionOffline
                      ? "border-emerald-600/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                      : "border-[var(--border-gold)] bg-[var(--bg-primary)] text-[var(--accent-gold)]"
                  }`}
                >
                  <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {hasEditionOffline
                      ? "متاح دون إنترنت"
                      : "تحميل المصحف دون إنترنت"}
                  </span>
                </button>
                <PwaInstallButton />
              </>
            )}
          </div>
        </div>

        {/* Layout provenance & edition verification strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
          <span>
            المرجع الموثَّق: {activeEdition.layoutSource}
            {activeEdition.verifiedBy
              ? ` · موثَّقة بواسطة: ${activeEdition.verifiedBy}`
              : ""}
          </span>
          {offlineFallbackAyahs && (
            <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
              تتم القراءة من الحزمة المحفوظة دون إنترنت
            </span>
          )}
        </div>

        {/* Riwaya & Edition Row (hidden until selector flag is enabled) */}
        {showRiwayaSelectors && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="اختر الرواية"
                value={activeRiwayaSlug}
                onChange={(e) => {
                  const nextRiwaya = e.target.value;
                  navigateToPage(1, undefined, nextRiwaya, "");
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium"
              >
                {riwayat.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    الرواية: {r.nameAr}
                  </option>
                ))}
              </select>

              <select
                aria-label="اختر طبعة المصحف"
                value={activeEdition.slug}
                onChange={(e) => {
                  navigateToPage(
                    1,
                    undefined,
                    activeRiwayaSlug,
                    e.target.value
                  );
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium"
              >
                {editions.map((ed) => (
                  <option key={ed.slug} value={ed.slug}>
                    الطبعة: {ed.nameAr}
                  </option>
                ))}
              </select>
            </div>

            <span className="text-[11px] text-[var(--text-muted)]">
              {riwayat.length <= 1
                ? "حفص عن عاصم هو المصحف الافتراضي الموثَّق — لم تُنشر روايات إضافية بعد."
                : activeEdition.layoutSource}
            </span>
          </div>
        )}

        {/* Navigation Row: Surah, Juz, Hizb, Page Jump, Prev/Next, Slider and Search */}
        <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--border-subtle)] pt-3">
          {/* Surah selector */}
          <select
            aria-label="اختر السورة"
            value={currentSurahNum}
            onChange={(e) => {
              const sNum = Number(e.target.value);
              const meta = surahsMap.get(sNum);
              if (meta) navigateToPage(meta.pageStart, `${sNum}:1`);
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium"
          >
            {surahs.map((s) => (
              <option key={s.number} value={s.number}>
                {formatDigits(s.number, numeralStyle)}. سورة {s.nameAr}
              </option>
            ))}
          </select>

          {/* Juz selector */}
          <select
            aria-label="اختر الجزء"
            value={currentJuz}
            onChange={(e) => {
              const jNum = Number(e.target.value);
              const found = juzStarts.find((j) => j.juz === jNum);
              if (found) navigateToPage(found.page, found.verseKey);
            }}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium"
          >
            {juzStarts.map((j) => (
              <option key={j.juz} value={j.juz}>
                الجزء {formatDigits(j.juz, numeralStyle)} (ص{" "}
                {formatDigits(j.page, numeralStyle)})
              </option>
            ))}
          </select>

          {/* Hizb selector */}
          {hizbStarts.length > 0 && (
            <select
              aria-label="اختر الحزب"
              value={currentHizb}
              onChange={(e) => {
                const hNum = Number(e.target.value);
                const found = hizbStarts.find((h) => h.hizb === hNum);
                if (found) navigateToPage(found.page, found.verseKey);
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium"
            >
              {hizbStarts.map((h) => (
                <option key={h.hizb} value={h.hizb}>
                  الحزب {formatDigits(h.hizb, numeralStyle)} (ص{" "}
                  {formatDigits(h.page, numeralStyle)})
                </option>
              ))}
            </select>
          )}

          {/* Prev / Page Input / Next */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page <= 1 || isNavPending}
              onClick={() => navigateToPage(page - 1)}
              aria-label="الصفحة السابقة"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-2 text-xs disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span>السابقة</span>
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = Number.parseInt(pageInput, 10);
                if (Number.isFinite(parsed)) navigateToPage(parsed);
              }}
              className="flex items-center gap-1"
            >
              <input
                type="number"
                min={1}
                max={totalPages}
                aria-label="رقم الصفحة"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                className="w-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-center text-xs font-semibold"
              />
              <button
                type="submit"
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
              >
                انتقال
              </button>
            </form>

            <button
              type="button"
              disabled={page >= totalPages || isNavPending}
              onClick={() => navigateToPage(page + 1)}
              aria-label="الصفحة التالية"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-2 text-xs disabled:opacity-40"
            >
              <span>التالية</span>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Arabic rich search / surah:ayah jump */}
          <form
            onSubmit={handleSearchSubmit}
            className="flex min-w-[240px] flex-1 flex-wrap gap-1.5"
          >
            <select
              aria-label="نمط البحث"
              value={searchMode}
              onChange={(e) => setSearchMode(e.target.value as SearchMatchMode)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px]"
            >
              <option value="partial">جزء كلمة</option>
              <option value="word">كلمة كاملة</option>
              <option value="phrase">عبارة مطابقة</option>
            </select>
            <select
              aria-label="تصفية بالجزء"
              value={searchJuz}
              onChange={(e) => setSearchJuz(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px]"
            >
              <option value="">كل الأجزاء</option>
              {Array.from({ length: 30 }, (_, i) => i + 1).map((j) => (
                <option key={j} value={String(j)}>
                  ج {formatDigits(j, numeralStyle)}
                </option>
              ))}
            </select>
            <select
              aria-label="من سورة"
              value={searchFromSurah}
              onChange={(e) => setSearchFromSurah(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px]"
            >
              <option value="">من سورة</option>
              {surahs.map((s) => (
                <option key={`from-${s.number}`} value={String(s.number)}>
                  {formatDigits(s.number, numeralStyle)}. {s.nameAr}
                </option>
              ))}
            </select>
            <select
              aria-label="إلى سورة"
              value={searchToSurah}
              onChange={(e) => setSearchToSurah(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px]"
            >
              <option value="">إلى سورة</option>
              {surahs.map((s) => (
                <option key={`to-${s.number}`} value={String(s.number)}>
                  {formatDigits(s.number, numeralStyle)}. {s.nameAr}
                </option>
              ))}
            </select>
            <div className="relative min-w-[160px] flex-1">
              <Search
                className="pointer-events-none absolute top-2.5 right-3 h-3.5 w-3.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث في الآيات أو اكتب (2:255)..."
                aria-label="بحث في القرآن الكريم"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-2 pr-8 pl-3 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
            >
              {isSearching ? "..." : "بحث"}
            </button>
          </form>
        </div>

        {isAuthenticated && recentSearches.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
            <span>بحثك الأخير:</span>
            {recentSearches.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => {
                  setSearchQuery(item);
                  void runSearch(1, item);
                }}
                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-0.5 hover:border-[var(--border-gold)]"
              >
                {item}
              </button>
            ))}
          </div>
        )}

        {/* Fast Page Slider (RTL-oriented navigation slider) */}
        <div className="flex items-center gap-3 border-t border-[var(--border-subtle)] pt-2.5 text-xs">
          <label
            htmlFor="mushaf-page-slider"
            className="shrink-0 text-[11px] font-medium text-[var(--text-muted)]"
          >
            تصفح سريع (ص {formatDigits(page, numeralStyle)} /{" "}
            {formatDigits(totalPages, numeralStyle)}):
          </label>
          <input
            id="mushaf-page-slider"
            type="range"
            min={1}
            max={totalPages}
            value={Number.parseInt(pageInput, 10) || page}
            onChange={(e) => setPageInput(e.target.value)}
            onMouseUp={(e) =>
              navigateToPage(Number((e.target as HTMLInputElement).value))
            }
            onTouchEnd={(e) =>
              navigateToPage(Number((e.target as HTMLInputElement).value))
            }
            onKeyUp={(e) => {
              if (e.key === "Enter" || e.key.startsWith("Arrow")) {
                navigateToPage(Number((e.target as HTMLInputElement).value));
              }
            }}
            aria-label="شريط الانتقال السريع بين صفحات المصحف"
            className="h-1.5 flex-1 cursor-pointer accent-[var(--accent-primary)]"
          />
        </div>
      </header>

      {/* Optional Tajweed Color Legend */}
      {(showLegend || tajweedEnabled) && <TajweedLegendPanel />}

      {/* Memorization Self-Test & Repeat Panel */}
      {memorizationMode && ayahs.length > 0 && (
        <section
          aria-label="وضع الحفظ والاختبار الذاتي"
          className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
                وضع الحفظ والتسميع الذاتي
              </h2>
              <p className="text-[11px] text-[var(--text-muted)]">
                كرّر نطاق الآيات المحدد، وأخفِ النص لاختبار حفظك مع إظهاره آية آية
                عند الحاجة.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={hideTextForSelfTest}
                onClick={() => {
                  setHideTextForSelfTest((v) => !v);
                  setRevealedAyahIds([]);
                }}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                  hideTextForSelfTest
                    ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                }`}
              >
                {hideTextForSelfTest ? (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {hideTextForSelfTest
                    ? "إلغاء إخفاء النص"
                    : "إخفاء النص للاختبار الذاتي"}
                </span>
              </button>

              {hideTextForSelfTest && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const nextHidden = ayahs.find(
                        (a) => !revealedAyahIds.includes(a.id)
                      );
                      if (nextHidden) {
                        setRevealedAyahIds((prev) => [...prev, nextHidden.id]);
                      }
                    }}
                    className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
                  >
                    إظهار الآية التالية
                  </button>
                  <button
                    type="button"
                    onClick={() => setRevealedAyahIds([])}
                    className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)]"
                  >
                    إخفاء الكل
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)]">من آية:</span>
              <select
                value={memFromAyahId}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMemFromAyahId(v);
                  if (v > memToAyahId) setMemToAyahId(v);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
              >
                {ayahs.map((a) => (
                  <option key={`mem-f-${a.id}`} value={a.id}>
                    {a.surahNameAr} ({formatDigits(a.ayahNumber, numeralStyle)})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)]">إلى آية:</span>
              <select
                value={memToAyahId}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMemToAyahId(v);
                  if (v < memFromAyahId) setMemFromAyahId(v);
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
              >
                {ayahs.map((a) => (
                  <option key={`mem-t-${a.id}`} value={a.id}>
                    {a.surahNameAr} ({formatDigits(a.ayahNumber, numeralStyle)})
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5">
              <span className="text-[var(--text-muted)]">التكرار:</span>
              <select
                value={memRepeatCount}
                onChange={(e) => setMemRepeatCount(Number(e.target.value))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5"
              >
                {[1, 3, 5, 7, 10].map((n) => (
                  <option key={`rep-${n}`} value={n}>
                    {formatDigits(n, numeralStyle)} مرات
                  </option>
                ))}
              </select>
            </label>

            <button
              type="button"
              onClick={() =>
                setMemRangeRequest({
                  fromAyahId: Math.min(memFromAyahId, memToAyahId),
                  toAyahId: Math.max(memFromAyahId, memToAyahId),
                  repeatCount: memRepeatCount,
                  nonce: Date.now(),
                })
              }
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
            >
              تشغيل وتكرار النطاق
            </button>
          </div>
        </section>
      )}

      {/* Search Results Drawer */}
      {searchResults !== null && (
        <section className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-[var(--text-primary)]">
              نتائج البحث ({formatDigits(searchTotalCount, numeralStyle)})
            </h2>
            <button
              type="button"
              onClick={() => setSearchResults(null)}
              className="text-xs text-[var(--text-muted)] hover:underline"
            >
              إغلاق النتائج
            </button>
          </div>
          {searchResults.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              لم يتم العثور على آيات مطابقة. جرّب كلمة قرآنية أخرى أو صيغة
              (سورة:آية) مثل 2:255.
            </p>
          ) : (
            <>
              <ul className="max-h-72 space-y-2 overflow-y-auto">
                {searchResults.map((r) => (
                  <li
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                  >
                    <div className="space-y-1">
                      <p className="quran-text text-lg text-[var(--text-primary)]">
                        {r.highlights && r.highlights.length > 0
                          ? r.highlights.map((seg, idx) =>
                              seg.matched ? (
                                <mark
                                  key={idx}
                                  className="rounded bg-[var(--gold)]/35 px-0.5 text-[var(--text-primary)]"
                                >
                                  {seg.text}
                                </mark>
                              ) : (
                                <span key={idx}>{seg.text}</span>
                              )
                            )
                          : r.textUthmani}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        سورة {r.surahNameAr} — آية{" "}
                        {formatDigits(r.ayahNumber, numeralStyle)} — صفحة{" "}
                        {formatDigits(r.page, numeralStyle)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchResults(null);
                        navigateToPage(r.page, r.verseKey);
                      }}
                      className="shrink-0 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                    >
                      فتح الآية
                    </button>
                  </li>
                ))}
              </ul>
              {searchTotalCount > 20 && (
                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-xs">
                  <button
                    type="button"
                    disabled={searchPage <= 1 || isSearching}
                    onClick={() => void runSearch(searchPage - 1)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 disabled:opacity-40"
                  >
                    السابق
                  </button>
                  <span>
                    صفحة {formatDigits(searchPage, numeralStyle)} من{" "}
                    {formatDigits(
                      Math.ceil(searchTotalCount / 20),
                      numeralStyle
                    )}
                  </span>
                  <button
                    type="button"
                    disabled={
                      searchPage * 20 >= searchTotalCount || isSearching
                    }
                    onClick={() => void runSearch(searchPage + 1)}
                    className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 disabled:opacity-40"
                  >
                    التالي
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Lazy-loaded Audio Bar */}
      <MushafAudioBar
        ayahs={ayahs}
        reciters={reciters}
        initialReciterId={initialUserState.preferredReciterId}
        selectedAyahId={selectedAyahId}
        numeralStyle={numeralStyle}
        onActiveAyahChange={setActiveAudioAyahId}
        onActiveWordChange={setActiveWordHighlight}
        onReciterChange={(id) => {
          if (isAuthenticated) {
            void updatePreferredReciterAction(id);
          }
        }}
        onActiveReciterMetaChange={setActiveReciterMeta}
        onNavigateSurahDelta={(delta) => {
          const nextNum = Math.max(1, Math.min(114, currentSurahNum + delta));
          const meta = surahsMap.get(nextNum);
          if (meta) navigateToPage(meta.pageStart, `${nextNum}:1`);
        }}
        playTriggerRequest={playTrigger}
        repeatTriggerRequest={repeatTrigger}
        memorizationRangeRequest={memRangeRequest}
      />

      {/* Main Content: Mushaf Frame + Selected Ayah Tools */}
      <div className="grid gap-6 lg:grid-cols-[1.65fr_1fr]">
        {/* Mushaf Page Surface (supports RTL swipe: dragging right opens next page in Arabic book) */}
        <article
          aria-label={`صفحة ${page} من المصحف الشريف`}
          onTouchStart={(e) => {
            const touch = e.touches[0];
            if (!touch) return;
            touchStartRef.current = {
              x: touch.clientX,
              y: touch.clientY,
              time: Date.now(),
            };
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            const touch = e.changedTouches[0];
            touchStartRef.current = null;
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            const dt = Date.now() - start.time;
            if (Math.abs(dx) > 65 && Math.abs(dy) < 55 && dt < 650) {
              if (dx > 0 && page < totalPages) {
                navigateToPage(page + 1);
              } else if (dx < 0 && page > 1) {
                navigateToPage(page - 1);
              }
            }
          }}
          className={`min-h-[680px] rounded-3xl border-2 border-[var(--border-gold)] p-5 shadow-md sm:p-8 ${readerArticleThemeClass}`}
        >
          {(loadError || ayahs.length === 0) && !offlineFallbackAyahs ? (
            <div className="flex min-h-[480px] items-center justify-center py-8">
              <ErrorState
                title="تعذر تحميل صفحة المصحف الشريف"
                description={
                  loadError ??
                  "لم تصل بيانات هذه الصفحة من قاعدة البيانات. يرجى المحاولة مرة أخرى."
                }
                onRetry={() => router.refresh()}
              />
            </div>
          ) : (
            <>
              {/* Desktop / Tablet 15-Line Madani Frame (hidden in continuous mode or when overflow/tajweed triggers flowing view) */}
              {readingMode === "page" &&
                !offlineFallbackAyahs &&
                !tajweedEnabled &&
                !autoFlowFallback &&
                madaniLines.length > 0 && (
                  <div
                    ref={madaniFrameRef}
                    data-mushaf-frame="madani"
                    className="hidden space-y-2 md:block"
                  >
                    {madaniLines.map((slot) => {
                      if (slot.kind === "surah_header") {
                        return (
                          <div
                            key={`hdr-${slot.lineNumber}-${slot.surah.number}`}
                            data-mushaf-line={slot.lineNumber}
                            data-mushaf-slot-kind="surah_header"
                            className="my-2 flex items-center justify-between rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-5 py-2.5"
                          >
                            <span className="text-xs text-[var(--accent-gold)]">
                              {slot.surah.revelationPlace === "makkah"
                                ? "مكية"
                                : "مدنية"}
                            </span>
                            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                              سورة {slot.surah.nameAr}
                            </h2>
                            <span className="text-xs text-[var(--accent-gold)]">
                              {formatDigits(slot.surah.ayahCount, numeralStyle)}{" "}
                              آيات
                            </span>
                          </div>
                        );
                      }

                      if (slot.kind === "bismillah") {
                        return (
                          <p
                            key={`bis-${slot.lineNumber}-${slot.surahNumber}`}
                            data-mushaf-line={slot.lineNumber}
                            data-mushaf-slot-kind="bismillah"
                            style={customFontStyle}
                            className="quran-text py-1 text-center text-2xl text-[var(--text-primary)]"
                          >
                            {slot.text}
                          </p>
                        );
                      }

                      return (
                        <div
                          key={`line-${slot.lineNumber}`}
                          data-mushaf-line={slot.lineNumber}
                          data-mushaf-slot-kind="words"
                          style={customFontStyle}
                          className={`quran-text flex flex-nowrap items-baseline justify-center gap-x-1 border-b border-[var(--border-subtle)]/40 py-1 text-center whitespace-nowrap ${fontStep.madaniClass}`}
                        >
                          {slot.tokens.map((item, idx) => {
                            const isAyahActive =
                              activeAudioAyahId === item.ayahId;
                            const isAyahSelected =
                              selectedAyahId === item.ayahId;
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
                              return (
                                <button
                                  key={`${item.verseKey}-end-${idx}`}
                                  type="button"
                                  onClick={() => {
                                    setSelectedAyahId(item.ayahId);
                                    if (
                                      memorizationMode &&
                                      hideTextForSelfTest
                                    ) {
                                      setRevealedAyahIds((prev) =>
                                        prev.includes(item.ayahId)
                                          ? prev
                                          : [...prev, item.ayahId]
                                      );
                                    }
                                  }}
                                  aria-label={`آية ${item.ayahNumber}`}
                                  className={`mx-0.5 inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-1.5 font-sans text-xs font-bold transition-colors ${
                                    isAyahActive || isAyahSelected
                                      ? "border-[var(--accent-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                                      : "border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                                  }`}
                                >
                                  {formatDigits(item.ayahNumber, numeralStyle)}
                                </button>
                              );
                            }

                            return (
                              <span
                                key={`${item.verseKey}-w-${item.token.position}-${idx}`}
                                onClick={() => {
                                  setSelectedAyahId(item.ayahId);
                                  if (memorizationMode && hideTextForSelfTest) {
                                    setRevealedAyahIds((prev) =>
                                      prev.includes(item.ayahId)
                                        ? prev
                                        : [...prev, item.ayahId]
                                    );
                                  }
                                }}
                                className={`cursor-pointer rounded-md px-0.5 transition-all ${
                                  isWordMasked
                                    ? "bg-[var(--border-subtle)]/35 opacity-0 select-none"
                                    : isWordHighlighted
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
                data-mushaf-frame="flowing"
                className={
                  readingMode === "continuous" ||
                  offlineFallbackAyahs !== null ||
                  tajweedEnabled ||
                  autoFlowFallback ||
                  madaniLines.length === 0
                    ? "block space-y-5"
                    : "space-y-5 md:hidden"
                }
              >
                {autoFlowFallback && !tajweedEnabled && (
                  <p className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-center text-[11px] text-[var(--text-muted)]">
                    عرض انسيابي متكيّف منعاً لتجاوز السطور مع مقاس العرض أو حجم
                    الخط المختار.
                  </p>
                )}
                {displayAyahs.map((ayah, idx) => {
                  const prevAyah = idx > 0 ? displayAyahs[idx - 1] : null;
                  const isNewSurah =
                    !prevAyah || prevAyah.surahNumber !== ayah.surahNumber;
                  const surahMeta = surahsMap.get(ayah.surahNumber);
                  const isAyahActive = activeAudioAyahId === ayah.id;
                  const isAyahSelected = selectedAyahId === ayah.id;

                  return (
                    <div key={`${ayah.page}-${ayah.id}`} className="space-y-3">
                      {isNewSurah && ayah.ayahNumber === 1 && surahMeta && (
                        <div className="space-y-2 pt-2">
                          <div className="flex items-center justify-between rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2">
                            <span className="text-[11px] text-[var(--accent-gold)]">
                              {surahMeta.revelationPlace === "makkah"
                                ? "مكية"
                                : "مدنية"}
                            </span>
                            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                              سورة {surahMeta.nameAr}
                            </h2>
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
                        onClick={() => {
                          setSelectedAyahId(ayah.id);
                          if (memorizationMode && hideTextForSelfTest) {
                            setRevealedAyahIds((prev) =>
                              prev.includes(ayah.id) ? prev : [...prev, ayah.id]
                            );
                          }
                        }}
                        className={`cursor-pointer rounded-2xl border px-3.5 py-2.5 transition-colors ${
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
                            <TajweedText
                              markup={ayah.textUthmaniTajweed}
                              plainText={ayah.textUthmani}
                              enabled={tajweedEnabled}
                            />
                          </span>{" "}
                          <span className="inline-flex min-w-7 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-2 py-0.5 font-sans text-xs font-bold text-[var(--accent-gold)]">
                            {formatDigits(ayah.ayahNumber, numeralStyle)}
                          </span>
                        </p>
                      </div>
                    </div>
                  );
                })}
                {readingMode === "continuous" &&
                  continuousLastPage < totalPages && (
                    <div className="pt-2 text-center">
                      <button
                        type="button"
                        disabled={isLoadingMorePages}
                        onClick={() => void loadNextContinuousPage()}
                        className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-5 py-2 text-xs font-semibold text-[var(--accent-gold)] disabled:opacity-50"
                      >
                        {isLoadingMorePages
                          ? "جارٍ تحميل الصفحة التالية..."
                          : `متابعة قراءة الصفحة ${formatDigits(continuousLastPage + 1, numeralStyle)}`}
                      </button>
                    </div>
                  )}
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-muted)]">
                <span>
                  الحزب {formatDigits(ayahs[0]?.hizb ?? 1, numeralStyle)}
                </span>
                <span className="font-semibold text-[var(--accent-gold)]">
                  — {formatDigits(page, numeralStyle)} —
                </span>
                <span>الجزء {formatDigits(currentJuz, numeralStyle)}</span>
              </div>
            </>
          )}
        </article>

        {/* Sidebar: Selected Ayah Inspector, Bookmarks & Personal Notes */}
        <aside className="space-y-4">
          {selectedAyah && (
            <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-[var(--accent-gold)]">
                    الآية المحددة · {selectedAyah.verseKey}
                  </p>
                  <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
                    سورة {selectedAyah.surahNameAr} — آية{" "}
                    {formatDigits(selectedAyah.ayahNumber, numeralStyle)}
                  </h2>
                </div>
                {selectedAyah.sajdah && (
                  <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-gold)]">
                    موضع سجدة
                  </span>
                )}
              </div>

              <p
                style={customFontStyle}
                className="quran-text rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xl text-[var(--text-primary)]"
              >
                {selectedAyah.textUthmani}
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setPlayTrigger({
                      ayahId: selectedAyah.id,
                      nonce: Date.now(),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>استمع للآية</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setRepeatTrigger({
                      ayahId: selectedAyah.id,
                      nonce: Date.now(),
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                >
                  <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تكرار</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const copyText = `${selectedAyah.textUthmani} [سورة ${selectedAyah.surahNameAr}: ${selectedAyah.ayahNumber}]`;
                    void navigator.clipboard
                      ?.writeText(copyText)
                      .then(() =>
                        setActionFeedback("تم نسخ الآية من النص الموثّق بنجاح.")
                      )
                      .catch(() => setActionFeedback("تعذر النسخ التلقائي."));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>نسخ</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const deepUrl = `${window.location.origin}/mushaf?edition=${encodeURIComponent(activeEdition.slug)}&page=${selectedAyah.page}&ayah=${encodeURIComponent(selectedAyah.verseKey)}`;
                    if (navigator.share) {
                      void navigator
                        .share({
                          title: `سورة ${selectedAyah.surahNameAr} — آية ${selectedAyah.ayahNumber}`,
                          text: selectedAyah.textUthmani,
                          url: deepUrl,
                        })
                        .catch(() => {});
                    } else {
                      void navigator.clipboard
                        ?.writeText(deepUrl)
                        .then(() =>
                          setActionFeedback("تم نسخ رابط الآية للمشاركة.")
                        )
                        .catch(() => {});
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                >
                  <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>مشاركة</span>
                </button>

                {hasPublishedTafsir && (
                  <Link
                    href="/tracks/tafseer-muyassar"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-semibold text-[var(--accent-gold)]"
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>التفسير الميسّر</span>
                  </Link>
                )}

                {isAuthenticated ? (
                  <button
                    type="button"
                    disabled={isMutPending}
                    onClick={() => {
                      startMutTransition(async () => {
                        const res = await toggleAyahBookmarkAction({
                          surahNumber: selectedAyah.surahNumber,
                          ayahNumber: selectedAyah.ayahNumber,
                          mushafPage: selectedAyah.page,
                          labelAr: `${selectedAyah.surahNameAr} (${selectedAyah.ayahNumber})`,
                        });
                        if (!res.ok) {
                          setActionFeedback(res.error);
                          return;
                        }
                        if (res.data.bookmarked && res.data.bookmark) {
                          setBookmarks((prev) => [res.data.bookmark!, ...prev]);
                        } else {
                          setBookmarks((prev) =>
                            prev.filter(
                              (b) =>
                                !(
                                  b.surahNumber === selectedAyah.surahNumber &&
                                  b.ayahNumber === selectedAyah.ayahNumber
                                )
                            )
                          );
                        }
                        setActionFeedback(res.message);
                      });
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                      isSelectedBookmarked
                        ? "border-[var(--accent-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isSelectedBookmarked ? "محفوظة بالعلامات" : "حفظ علامة"}
                    </span>
                  </button>
                ) : (
                  <Link
                    href={`/login?redirect=${encodeURIComponent(`/mushaf?page=${page}`)}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2 text-xs text-[var(--text-muted)] hover:border-[var(--border-gold)]"
                  >
                    <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>سجّل لحفظ العلامات والملاحظات</span>
                  </Link>
                )}
              </div>

              {actionFeedback && (
                <p
                  role="status"
                  className="text-[11px] font-medium text-[var(--accent-gold)]"
                >
                  {actionFeedback}
                </p>
              )}

              {/* Notes on Selected Ayah (Logged-in with RLS) */}
              {isAuthenticated && (
                <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                    <MessageSquarePlus
                      className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>ملاحظاتك وتدبرك للآية</span>
                  </p>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!noteDraft.trim()) return;
                      startMutTransition(async () => {
                        const res = await upsertAyahNoteAction({
                          ayahId: selectedAyah.id,
                          bodyText: noteDraft.trim(),
                        });
                        if (!res.ok) {
                          setActionFeedback(res.error);
                          return;
                        }
                        setNotesByAyahId((prev) => ({
                          ...prev,
                          [selectedAyah.id]: [
                            res.data,
                            ...(prev[selectedAyah.id] ?? []),
                          ],
                        }));
                        setNoteDraft("");
                        setActionFeedback(res.message);
                      });
                    }}
                    className="space-y-2"
                  >
                    <textarea
                      rows={2}
                      value={noteDraft}
                      onChange={(e) => setNoteDraft(e.target.value)}
                      placeholder="اكتب فائدة أو ملحوظة متعلقة بالآية..."
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={isMutPending || !noteDraft.trim()}
                      className="rounded-xl bg-[var(--accent-primary)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                    >
                      حفظ الملاحظة
                    </button>
                  </form>

                  <ul className="space-y-2">
                    {(notesByAyahId[selectedAyah.id] ?? []).map((note) => (
                      <li
                        key={note.id}
                        className="flex items-start justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 text-xs"
                      >
                        <p className="leading-relaxed text-[var(--text-secondary)]">
                          {note.bodyText}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            startMutTransition(async () => {
                              const res = await deleteAyahNoteAction(note.id);
                              if (res.ok) {
                                setNotesByAyahId((prev) => ({
                                  ...prev,
                                  [selectedAyah.id]: (
                                    prev[selectedAyah.id] ?? []
                                  ).filter((n) => n.id !== note.id),
                                }));
                              }
                            });
                          }}
                          aria-label="حذف الملاحظة"
                          className="shrink-0 text-red-600 hover:opacity-80"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* Saved Ayah Bookmarks List */}
          {isAuthenticated && (
            <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
              <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                <Bookmark
                  className="h-4 w-4 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <span>
                  علاماتك المرجعية (
                  {formatDigits(bookmarks.length, numeralStyle)})
                </span>
              </h2>
              {bookmarks.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  لا توجد علامات مرجعية محفوظة بعد.
                </p>
              ) : (
                <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                  {bookmarks.map((bm) => (
                    <li key={bm.id}>
                      <button
                        type="button"
                        onClick={() =>
                          navigateToPage(
                            bm.mushafPage,
                            `${bm.surahNumber}:${bm.ayahNumber}`
                          )
                        }
                        className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-start hover:border-[var(--border-gold)]"
                      >
                        <span className="font-medium text-[var(--text-primary)]">
                          {bm.labelAr || `${bm.surahNumber}:${bm.ayahNumber}`}
                        </span>
                        <span className="text-[11px] text-[var(--accent-gold)]">
                          ص {formatDigits(bm.mushafPage, numeralStyle)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </aside>
      </div>

      <OfflinePackDrawer
        open={offlineDrawerOpen}
        onClose={() => setOfflineDrawerOpen(false)}
        activeEdition={activeEdition}
        currentSurah={currentSurahMeta}
        currentSurahAyahIds={ayahs
          .filter((a) => a.surahNumber === currentSurahNum)
          .map((a) => a.id)}
        activeReciter={activeReciterMeta}
        pwaOfflinePacksEnabled={pwaOfflinePacksEnabled}
        pwaAudioOfflineEnabled={pwaAudioOfflineEnabled}
        onPackChanged={setHasEditionOffline}
      />
    </div>
  );
}

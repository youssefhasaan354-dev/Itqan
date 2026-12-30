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
  List,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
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
  createKhatmaPlanAction,
  deleteAyahNoteAction,
  deleteKhatmaPlanAction,
  syncMushafLastReadAction,
  toggleAyahBookmarkAction,
  updateBookmarkColorAction,
  updateKhatmaProgressAction,
  updatePreferredReciterAction,
  upsertAyahNoteAction,
} from "@/features/mushaf/mushaf-actions";
import {
  BOOKMARK_COLOR_META,
  MushafIndexDrawer,
  type IndexDrawerTab,
} from "@/features/mushaf/mushaf-index-drawer";
import { MushafGestureHint } from "@/features/mushaf/mushaf-gesture-hint";
import {
  MUSHAF_LAST_RIWAYA_KEY,
  MushafIndexGrid,
} from "@/features/mushaf/mushaf-index-grid";
import { MushafKhatmaPanel } from "@/features/mushaf/mushaf-khatma-panel";
import { LiveSearchPanel } from "@/features/mushaf/live-search-panel";
import { MushafPageSurface } from "@/features/mushaf/mushaf-page-surface";
import {
  MushafStudySheet,
  type StudyTabId,
} from "@/features/mushaf/mushaf-study-sheet";
import { MushafSurahInfoModal } from "@/features/mushaf/mushaf-surah-info-modal";
import { MushafWordPopover } from "@/features/mushaf/mushaf-word-popover";
import { RiwayaFlowingReader } from "@/features/mushaf/riwaya-flowing-reader";
import type { LockedRiwayaCardMeta } from "@/lib/quran/riwaya-access.server";
import { toCatalogRiwayaSlug } from "@/lib/quran/riwaya-slugs";
import type { RiwayaCatalogMeta } from "@/lib/quran/study-chunks";
import {
  MushafAudioBar,
  type ActiveWordHighlight,
} from "@/features/mushaf/mushaf-audio-bar";
import { TajweedLegendPanel } from "@/features/mushaf/tajweed-text";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import {
  getOfflineEditionPack,
  verifyStoredEditionPackIntegrity,
} from "@/lib/pwa/offline-packs";
import { CANONICAL_PAGE_COUNT } from "@/lib/quran/canonical";
import {
  fetchAndCacheMushafPage,
  getBookPreloadWindow,
  getCachedMushafPage,
  seedMushafPageCache,
  type MushafPagePayload,
} from "@/lib/quran/page-cache";
import {
  getNeighborPagesForPreload,
  getPageFontFamilyName,
  loadPageFont,
} from "@/lib/quran/page-font-loader";
import type {
  BookmarkColor,
  KhatmaPlanSummary,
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
  scope?: "quran" | "tafsir";
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  verseKey: string;
  wordNumber?: number;
  matchedWordText?: string;
  rootAr?: string | null;
  sourceTitleAr?: string;
  excerpt?: string;
  page: number;
  textUthmani: string;
  highlights?: Array<{ text: string; matched: boolean }>;
}

interface MushafCompanionPage {
  page: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
}

interface MushafReaderClientProps {
  page: number;
  ayahs: MushafAyahRecord[];
  madaniLines: MadaniLineSlot[];
  initialCompanionPage?: MushafCompanionPage | null;
  pageFontBaseUrl?: string | null;
  khatmaEnabled?: boolean;
  studyToolsEnabled?: boolean;
  highlightWordNumber?: number | null;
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
  isProductionEnv?: boolean;
  approvedRiwayaSlugs?: string[];
  serverAllowedRiwayat?: RiwayaCatalogMeta[];
  lockedRiwayatCards?: LockedRiwayaCardMeta[];
  initialRequestedCatalogSlug?: string | null;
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
  page: initialPage,
  ayahs: initialAyahs,
  madaniLines: initialMadaniLines,
  initialCompanionPage = null,
  pageFontBaseUrl = null,
  khatmaEnabled = false,
  studyToolsEnabled = false,
  highlightWordNumber = null,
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
  isProductionEnv = false,
  approvedRiwayaSlugs = ["hafs"],
  serverAllowedRiwayat = [],
  lockedRiwayatCards = [],
  initialRequestedCatalogSlug = null,
}: MushafReaderClientProps) {
  const router = useRouter();
  const [isNavPending, startNavTransition] = useTransition();
  const [isMutPending, startMutTransition] = useTransition();

  // Client-side book paging state (seeded synchronously from SSR — zero flash/navigation)
  const [page, setPage] = useState(initialPage);
  const [ayahs, setAyahs] = useState<MushafAyahRecord[]>(initialAyahs);
  const [madaniLines, setMadaniLines] =
    useState<MadaniLineSlot[]>(initialMadaniLines);
  const [companionPage, setCompanionPage] =
    useState<MushafCompanionPage | null>(initialCompanionPage);
  const [activeHighlightVerseKey, setActiveHighlightVerseKey] = useState<
    string | null
  >(highlightVerseKey);
  const [turnNonce, setTurnNonce] = useState(0);
  const [dragState, setDragState] = useState<{
    active: boolean;
    dx: number;
    settling: boolean;
    targetPage: number | null;
    dir: "next" | "prev" | "snap" | null;
  }>({ active: false, dx: 0, settling: false, targetPage: null, dir: null });
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestReqIdRef = useRef(0);

  // Sync SSR props only when switching riwaya/edition route
  useEffect(() => {
    seedMushafPageCache(activeEdition.slug, {
      page: initialPage,
      ayahs: initialAyahs,
      madaniLines: initialMadaniLines,
    });
    if (initialCompanionPage) {
      seedMushafPageCache(activeEdition.slug, initialCompanionPage);
    }
    setPage(initialPage);
    setRiwayaInitialPage(initialPage > 0 ? initialPage : 1);
    setAyahs(initialAyahs);
    setMadaniLines(initialMadaniLines);
    setCompanionPage(initialCompanionPage);
    setActiveHighlightVerseKey(highlightVerseKey);
  }, [
    activeEdition.slug,
    highlightVerseKey,
    initialAyahs,
    initialCompanionPage,
    initialMadaniLines,
    initialPage,
  ]);

  useEffect(() => {
    return () => {
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
    };
  }, []);

  const [tajweedEnabled, setTajweedEnabled] = useState(false);
  const [showLegend, setShowLegend] = useState(false);
  const [fontIdx, setFontIdx] = useState(1);
  const [turnDirection, setTurnDirection] = useState<"next" | "prev" | null>(
    null
  );
  const madaniFrameRef = useRef<HTMLDivElement | null>(null);
  const [selectedAyahId, setSelectedAyahId] = useState<number | null>(() => {
    if (highlightVerseKey) {
      const found = initialAyahs.find((a) => a.verseKey === highlightVerseKey);
      if (found) return found.id;
    }
    return initialAyahs[0]?.id ?? null;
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

  const [searchQuery, setSearchQuery] = useState("");
  const [searchScope, setSearchScope] = useState<"quran" | "tafsir">("quran");
  const [searchTafsirSource, setSearchTafsirSource] = useState("jalalayn");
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

  const [studySheetOpen, setStudySheetOpen] = useState(false);
  const [studyRequestedTab, setStudyRequestedTab] =
    useState<StudyTabId>("tafsir");
  const [studyRequestedTabNonce, setStudyRequestedTabNonce] = useState(0);
  const [showMushafIndex, setShowMushafIndex] = useState(!hasExplicitQuery);
  const [riwayaInitialPage, setRiwayaInitialPage] = useState(
    initialPage > 0 ? initialPage : 1
  );
  const [surahInfoTarget, setSurahInfoTarget] = useState<number | null>(null);
  const [wordPopoverTarget, setWordPopoverTarget] = useState<{
    surahNumber: number;
    ayahNumber: number;
    wordIndex: number;
    wordText: string;
  } | null>(null);
  // STRICT SERVER ALLOWLIST: Only server-approved riwayat are ever passed to client.
  const qpRiwayat = serverAllowedRiwayat;
  const allowedCatalogSet = useMemo(
    () => new Set(serverAllowedRiwayat.map((r) => r.slug)),
    [serverAllowedRiwayat]
  );

  const [activeQpRiwayaSlug, setActiveQpRiwayaSlug] = useState<string>(() => {
    if (
      initialRequestedCatalogSlug &&
      serverAllowedRiwayat.some((r) => r.slug === initialRequestedCatalogSlug)
    ) {
      return initialRequestedCatalogSlug;
    }
    const mapped = toCatalogRiwayaSlug(activeRiwayaSlug);
    if (mapped && serverAllowedRiwayat.some((r) => r.slug === mapped)) {
      return mapped;
    }
    return "hafs";
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const rawQ = sp.get("riwaya")?.trim();
    if (rawQ) {
      const normalized = toCatalogRiwayaSlug(rawQ);
      if (normalized && allowedCatalogSet.has(normalized)) {
        setActiveQpRiwayaSlug(normalized);
        setShowMushafIndex(false);
        try {
          localStorage.setItem(MUSHAF_LAST_RIWAYA_KEY, normalized);
        } catch {
          // ignore
        }
      } else {
        // Disallowed slug — force safe Hafs fallback and clear stale storage
        setActiveQpRiwayaSlug("hafs");
        try {
          localStorage.removeItem(MUSHAF_LAST_RIWAYA_KEY);
        } catch {
          // ignore
        }
      }
      return;
    }

    // If localStorage points to a riwaya that is now locked in production, purge it immediately
    try {
      const stored = localStorage.getItem(MUSHAF_LAST_RIWAYA_KEY);
      if (stored && !allowedCatalogSet.has(stored)) {
        localStorage.removeItem(MUSHAF_LAST_RIWAYA_KEY);
      }
    } catch {
      // ignore
    }
  }, [allowedCatalogSet]);

  const openAyahTafsir = (ayahId: number) => {
    setSelectedAyahId(ayahId);
    setStudyRequestedTab("tafsir");
    setStudyRequestedTabNonce((n) => n + 1);
    if (studyToolsEnabled) {
      setStudySheetOpen(true);
    }
  };

  const openAyahCompareQiraat = (ayahId: number) => {
    setSelectedAyahId(ayahId);
    setStudyRequestedTab("compare");
    setStudyRequestedTabNonce((n) => n + 1);
    if (studyToolsEnabled) {
      setStudySheetOpen(true);
    }
  };

  const handleOpenRiwayaFromIndex = (slug: string, savedPage?: number) => {
    if (!allowedCatalogSet.has(slug)) return;
    setActiveQpRiwayaSlug(slug);
    setShowMushafIndex(false);
    try {
      localStorage.setItem(MUSHAF_LAST_RIWAYA_KEY, slug);
    } catch {
      // ignore
    }
    if (typeof window !== "undefined") {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set("riwaya", slug);
      if (savedPage && savedPage > 1) {
        nextUrl.searchParams.set("page", String(savedPage));
      } else {
        nextUrl.searchParams.delete("page");
      }
      window.history.replaceState(null, "", nextUrl.toString());
    }
    if (slug === "hafs") {
      if (savedPage && savedPage > 1 && savedPage !== page) {
        navigateToPage(savedPage);
      }
    } else {
      setRiwayaInitialPage(savedPage && savedPage > 1 ? savedPage : 1);
    }
  };

  const activeQpRiwaya = useMemo(
    () =>
      activeQpRiwayaSlug !== "hafs"
        ? (qpRiwayat.find((r) => r.slug === activeQpRiwayaSlug) ?? null)
        : null,
    [activeQpRiwayaSlug, qpRiwayat]
  );
  const [highlightedWordRef, setHighlightedWordRef] = useState<{
    verseKey: string;
    wordNumber: number;
  } | null>(
    highlightVerseKey && highlightWordNumber
      ? { verseKey: highlightVerseKey, wordNumber: highlightWordNumber }
      : null
  );

  const [bookmarks, setBookmarks] = useState(initialUserState.bookmarks);
  const [selectedBookmarkColor, setSelectedBookmarkColor] =
    useState<BookmarkColor>("gold");
  const [khatmaPlans, setKhatmaPlans] = useState<KhatmaPlanSummary[]>(
    initialUserState.khatmaPlans
  );
  const [notesByAyahId, setNotesByAyahId] = useState(
    initialUserState.notesByAyahId
  );
  const [noteDraft, setNoteDraft] = useState("");
  const [guestLastReadPage, setGuestLastReadPage] = useState<number | null>(
    null
  );
  const [resumeDismissed, setResumeDismissed] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [spreadEnabled, setSpreadEnabled] = useState(true);
  const [isImmersive, setIsImmersive] = useState(false);
  const [indexDrawerOpen, setIndexDrawerOpen] = useState(false);
  const [indexDrawerTab, setIndexDrawerTab] =
    useState<IndexDrawerTab>("surahs");
  const [sliderPreviewPage, setSliderPreviewPage] = useState<number | null>(
    null
  );
  const [loadedPageFonts, setLoadedPageFonts] = useState<number[]>([]);
  const [isWideDesktop, setIsWideDesktop] = useState(false);

  useLayoutEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsWideDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    setPageInput(String(page));
    setSliderPreviewPage(null);
    setExtraContinuousAyahs([]);
    setContinuousLastPage(page);
    setOfflineFallbackAyahs(null);
    setRevealedAyahIds([]);
    setMemFromAyahId(ayahs[0]?.id ?? 1);
    setMemToAyahId(ayahs[ayahs.length - 1]?.id ?? 1);
    if (activeHighlightVerseKey) {
      const matched = ayahs.find((a) => a.verseKey === activeHighlightVerseKey);
      if (matched) setSelectedAyahId(matched.id);
    } else if (ayahs[0]) {
      setSelectedAyahId(ayahs[0].id);
    }
  }, [activeHighlightVerseKey, ayahs, page]);

  // Load persisted Mushaf preferences & optional offline fallback if live query fails
  const hasLoadedPrefsRef = useRef(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(MUSHAF_PREFS_KEY);
      if (raw) {
        const prefs = JSON.parse(raw) as {
          readingMode?: "page" | "continuous";
          readerTheme?: "default" | "white" | "dark" | "sepia";
          spreadEnabled?: boolean;
          editionSlug?: string;
          riwayaSlug?: string;
        };
        if (prefs.readingMode && !hasExplicitQuery) {
          setReadingMode(prefs.readingMode);
        }
        if (prefs.readerTheme) {
          setReaderTheme(prefs.readerTheme);
        }
        if (typeof prefs.spreadEnabled === "boolean") {
          setSpreadEnabled(prefs.spreadEnabled);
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
    } finally {
      hasLoadedPrefsRef.current = true;
    }
  }, [activeEdition.slug, editions, hasExplicitQuery, router]);

  useEffect(() => {
    if (!hasLoadedPrefsRef.current) return;
    try {
      localStorage.setItem(
        MUSHAF_PREFS_KEY,
        JSON.stringify({
          readingMode,
          readerTheme,
          spreadEnabled,
          editionSlug: activeEdition.slug,
          riwayaSlug: activeRiwayaSlug,
        })
      );
    } catch {
      // Ignore storage failure
    }
  }, [
    activeEdition.slug,
    activeRiwayaSlug,
    readerTheme,
    readingMode,
    spreadEnabled,
  ]);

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

  // Seed & preload data + per-page glyph fonts for [page - 2 .. page + 2] (+ companion)
  useEffect(() => {
    let active = true;
    const dataTargets = new Set<number>(
      getBookPreloadWindow(page, totalPages, 2)
    );
    const companionNum =
      page % 2 === 1
        ? page + 1 <= totalPages
          ? page + 1
          : null
        : page - 1 >= 1
          ? page - 1
          : null;
    if (companionNum !== null) {
      for (const np of getBookPreloadWindow(companionNum, totalPages, 2)) {
        dataTargets.add(np);
      }
    }

    for (const p of dataTargets) {
      void fetchAndCacheMushafPage(activeEdition.slug, p).then((loaded) => {
        if (!active || !loaded || p !== companionNum) return;
        setCompanionPage(loaded);
      });
    }

    if (pageFontBaseUrl) {
      const fontTargets = new Set<number>(
        getNeighborPagesForPreload(page, totalPages)
      );
      if (companionNum !== null) {
        for (const np of getNeighborPagesForPreload(companionNum, totalPages)) {
          fontTargets.add(np);
        }
      }
      for (const p of fontTargets) {
        void loadPageFont(activeEdition.slug, p, pageFontBaseUrl).then(
          (status) => {
            if (!active || status !== "ready") return;
            setLoadedPageFonts((prev) =>
              prev.includes(p) ? prev : [...prev, p]
            );
          }
        );
      }
    }

    return () => {
      active = false;
    };
  }, [activeEdition.slug, page, pageFontBaseUrl, totalPages]);

  const applyClientPage = (
    safe: number,
    payload: MushafPagePayload,
    dir: "next" | "prev" | null,
    verseKey?: string,
    wordNumber?: number
  ) => {
    if (settleTimerRef.current) {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = null;
    }
    setDragState({
      active: false,
      dx: 0,
      settling: false,
      targetPage: null,
      dir: null,
    });
    setPage(safe);
    setAyahs(payload.ayahs);
    setMadaniLines(payload.madaniLines);
    setPageInput(String(safe));
    setTurnDirection(dir);
    setTurnNonce((n) => n + 1);
    setActiveHighlightVerseKey(verseKey ?? null);
    if (verseKey && wordNumber && wordNumber >= 1) {
      setHighlightedWordRef({ verseKey, wordNumber });
    } else {
      setHighlightedWordRef(null);
    }

    const companionNum =
      safe % 2 === 1
        ? safe + 1 <= totalPages
          ? safe + 1
          : null
        : safe - 1 >= 1
          ? safe - 1
          : null;
    if (companionNum !== null) {
      const cachedComp = getCachedMushafPage(activeEdition.slug, companionNum);
      if (cachedComp) {
        setCompanionPage(cachedComp);
      } else {
        void fetchAndCacheMushafPage(activeEdition.slug, companionNum).then(
          (c) => {
            if (c) setCompanionPage(c);
          }
        );
      }
    } else {
      setCompanionPage(null);
    }

    if (typeof window !== "undefined") {
      const qs = new URLSearchParams({ page: String(safe) });
      if (verseKey) qs.set("verse", verseKey);
      if (wordNumber && wordNumber >= 1) qs.set("word", String(wordNumber));
      if (activeRiwayaSlug && activeRiwayaSlug !== "hafs-default") {
        qs.set("riwaya", activeRiwayaSlug);
      }
      if (activeEdition.slug && activeEdition.slug !== "hafs-default") {
        qs.set("edition", activeEdition.slug);
      }
      window.history.replaceState(null, "", `/mushaf?${qs.toString()}`);
    }
  };

  const navigateToPage = (
    targetPage: number,
    verseKey?: string,
    riwayaSlugOverride?: string,
    editionSlugOverride?: string,
    wordNumber?: number
  ) => {
    const rSlug = riwayaSlugOverride ?? activeRiwayaSlug;
    const eSlug = editionSlugOverride ?? activeEdition.slug;

    // Switching riwaya or edition requires reloading its full catalog via server route
    if (rSlug !== activeRiwayaSlug || eSlug !== activeEdition.slug) {
      const qs = new URLSearchParams({ page: String(Math.max(1, targetPage)) });
      if (verseKey) qs.set("verse", verseKey);
      if (wordNumber && wordNumber >= 1) qs.set("word", String(wordNumber));
      if (rSlug && rSlug !== "hafs-default") qs.set("riwaya", rSlug);
      if (eSlug && eSlug !== "hafs-default") qs.set("edition", eSlug);
      startNavTransition(() => {
        router.push(`/mushaf?${qs.toString()}`);
      });
      return;
    }

    const safe = Math.max(1, Math.min(totalPages, targetPage));
    const dir: "next" | "prev" | null =
      safe > page ? "next" : safe < page ? "prev" : null;

    const reqId = ++latestReqIdRef.current;
    const cached = getCachedMushafPage(activeEdition.slug, safe);
    if (cached) {
      applyClientPage(safe, cached, dir, verseKey, wordNumber);
      return;
    }

    // Fetch via cacheable read-only endpoint without full document navigation
    void (async () => {
      let payload = await fetchAndCacheMushafPage(activeEdition.slug, safe);
      if (!payload) {
        const pack = await getOfflineEditionPack(activeEdition.slug).catch(
          () => null
        );
        if (pack) {
          const rows = pack.ayahs
            .filter((a) => a.page === safe)
            .map<MushafAyahRecord>((a) => ({
              ...a,
              textUthmaniTajweed: a.textUthmani,
              words: [],
            }));
          if (rows.length > 0) {
            payload = { page: safe, ayahs: rows, madaniLines: [] };
          }
        }
      }
      if (reqId !== latestReqIdRef.current || !payload) return;
      applyClientPage(safe, payload, dir, verseKey, wordNumber);
    })();
  };

  // Keep browser Back / Forward synced with client-side replaceState URLs
  useEffect(() => {
    const onPopState = () => {
      const sp = new URLSearchParams(window.location.search);
      const rawP = Number.parseInt(sp.get("page") ?? "1", 10);
      if (!Number.isFinite(rawP) || rawP === page) return;
      const safe = Math.max(1, Math.min(totalPages, rawP));
      const cached = getCachedMushafPage(activeEdition.slug, safe);
      if (cached) {
        applyClientPage(safe, cached, safe > page ? "next" : "prev");
      } else {
        void fetchAndCacheMushafPage(activeEdition.slug, safe).then((p) => {
          if (p) applyClientPage(safe, p, safe > page ? "next" : "prev");
        });
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  });

  // RTL Keyboard navigation (ArrowLeft = Next page, ArrowRight = Prev page, Escape = exit fullscreen)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (indexDrawerOpen) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === "ArrowLeft" && page < totalPages) {
        e.preventDefault();
        navigateToPage(page + 1);
      } else if (e.key === "ArrowRight" && page > 1) {
        e.preventDefault();
        navigateToPage(page - 1);
      } else if (e.key === "Escape" && isImmersive) {
        setIsImmersive(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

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
        scope: studyToolsEnabled ? searchScope : "quran",
        mode: searchMode,
        editionSlug: activeEdition.slug,
        page: String(targetPage),
      });
      if (studyToolsEnabled && searchScope === "tafsir") {
        qs.set("sourceId", searchTafsirSource);
      }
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
      ? "mushaf-theme-sepia mushaf-surface"
      : readerTheme === "dark"
        ? "mushaf-theme-dark mushaf-surface"
        : readerTheme === "white"
          ? "mushaf-theme-white mushaf-surface"
          : "mushaf-theme-default mushaf-surface";

  const currentSurahMeta = surahsMap.get(currentSurahNum) ?? null;
  const currentHizb = ayahs[0]?.hizb ?? 1;

  const resumePage = isAuthenticated
    ? initialUserState.lastReadPage
    : guestLastReadPage;

  const isSpreadActiveOnDesktop =
    isWideDesktop &&
    spreadEnabled &&
    readingMode === "page" &&
    !offlineFallbackAyahs &&
    companionPage !== null;

  const sliderPreviewMeta = useMemo(() => {
    const p = sliderPreviewPage;
    if (!p) return null;
    const surah =
      [...surahs].reverse().find((s) => s.pageStart <= p) ?? surahs[0];
    const juz =
      [...juzStarts].reverse().find((j) => j.page <= p) ?? juzStarts[0];
    return {
      page: p,
      surahNameAr: surah?.nameAr ?? "",
      juz: juz?.juz ?? 1,
    };
  }, [juzStarts, sliderPreviewPage, surahs]);

  const orderedSpreadPages = useMemo(() => {
    const primaryEntry = {
      pageNumber: page,
      ayahs: displayAyahs,
      madaniLines,
      isPrimaryPage: true,
    };
    if (!isSpreadActiveOnDesktop || !companionPage) {
      return [primaryEntry];
    }
    const companionEntry = {
      pageNumber: companionPage.page,
      ayahs: companionPage.ayahs,
      madaniLines: companionPage.madaniLines,
      isPrimaryPage: false,
    };
    // RTL Arabic Mushaf: odd page always appears first (right side), even page second (left side)
    return page % 2 === 1
      ? [primaryEntry, companionEntry]
      : [companionEntry, primaryEntry];
  }, [companionPage, displayAyahs, isSpreadActiveOnDesktop, madaniLines, page]);

  const isReducedMotion =
    typeof window !== "undefined" &&
    (document.documentElement.dataset.motion === "off" ||
      document.documentElement.dataset.motion === "reduced" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  const dragPeekPage = useMemo(() => {
    if (isSpreadActiveOnDesktop || Math.abs(dragState.dx) < 4) return null;
    const targetNum =
      dragState.dx > 0
        ? page < totalPages
          ? page + 1
          : null
        : page > 1
          ? page - 1
          : null;
    if (targetNum === null) return null;
    return getCachedMushafPage(activeEdition.slug, targetNum);
  }, [
    activeEdition.slug,
    dragState.dx,
    isSpreadActiveOnDesktop,
    page,
    totalPages,
  ]);

  if (showMushafIndex) {
    return (
      <div dir="rtl" className="min-h-[60dvh]">
        {qpRiwayat.length > 0 ? (
          <MushafIndexGrid
            riwayat={qpRiwayat}
            lockedCards={lockedRiwayatCards}
            isProductionEnv={isProductionEnv}
            approvedRiwayaSlugs={approvedRiwayaSlugs}
            numeralStyle={numeralStyle}
            onOpenRiwaya={handleOpenRiwayaFromIndex}
          />
        ) : (
          <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-[var(--text-muted)]">
            جارٍ تجهيز فهرس المصاحف...
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={`mx-auto space-y-5 px-3 py-5 pb-[calc(6.5rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:pb-8 ${
        isSpreadActiveOnDesktop ? "max-w-[1400px]" : "max-w-6xl"
      }`}
    >
      {isImmersive && (
        <div className="sticky top-2 z-40 flex items-center justify-between rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)]/95 px-4 py-2 shadow-lg backdrop-blur-sm">
          <span className="text-xs font-semibold text-[var(--text-primary)]">
            وضع القراءة المركّز · {surahsInPage.join(" · ")} (ص{" "}
            {formatDigits(page, numeralStyle)})
          </span>
          <button
            type="button"
            onClick={() => setIsImmersive(false)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>خروج من ملء الشاشة</span>
          </button>
        </div>
      )}
      {customFontFamilyName && activeEdition.fontUrl && (
        <style>{`@font-face { font-family: '${customFontFamilyName}'; src: url('${activeEdition.fontUrl}') format('woff2'); font-display: swap; }`}</style>
      )}
      {/* Top Toolbar: Page, Surah, Juz Navigation + Tajweed + Font Size */}
      {!isImmersive && (
        <header className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-mushaf-back-index="true"
                  onClick={() => {
                    setShowMushafIndex(true);
                    if (typeof window !== "undefined") {
                      window.history.replaceState(null, "", "/mushaf");
                    }
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3.5 text-xs font-semibold text-[var(--accent-gold)] hover:opacity-90"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>فهرس المصاحف</span>
                </button>
              </div>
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
                  className="min-h-[44px] rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--accent-gold)] hover:opacity-90"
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
                    className={`min-h-[44px] min-w-[44px] rounded-lg px-2.5 py-1 text-xs font-semibold ${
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
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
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
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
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
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-1.5 text-xs text-[var(--text-muted)] hover:border-[var(--border-gold)]"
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
                  className={`min-h-[44px] rounded-lg px-3 py-1 text-xs font-semibold ${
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
                  className={`min-h-[44px] rounded-lg px-3 py-1 text-xs font-semibold ${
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
                className={`inline-flex min-h-[44px] items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-medium ${
                  wakeLockActive
                    ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-muted)]"
                }`}
              >
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <span>إبقاء الشاشة</span>
              </button>

              {/* Spread Toggle (Wide Desktop / Landscape Tablet) */}
              <button
                type="button"
                onClick={() => setSpreadEnabled((v) => !v)}
                aria-pressed={spreadEnabled}
                className={`hidden min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold lg:inline-flex ${
                  spreadEnabled
                    ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{spreadEnabled ? "عرض صفحتين" : "صفحة واحدة"}</span>
              </button>

              {/* Index & Colored Bookmarks Drawer */}
              <button
                type="button"
                onClick={() => {
                  setIndexDrawerTab("surahs");
                  setIndexDrawerOpen(true);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
              >
                <List
                  className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <span>الفهرس والعلامات</span>
              </button>

              {/* Immersive Fullscreen Mode */}
              <button
                type="button"
                onClick={() => setIsImmersive(true)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
              >
                <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>ملء الشاشة</span>
              </button>

              {pwaEnabled && (
                <>
                  <button
                    type="button"
                    onClick={() => setOfflineDrawerOpen(true)}
                    className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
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
            <div className="flex flex-wrap items-center gap-2">
              {showRiwayaSelectors && qpRiwayat.length > 1 && (
                <select
                  aria-label={`تبديل الرواية السريع (${qpRiwayat.length})`}
                  data-mushaf-riwaya-switcher="true"
                  value={activeQpRiwayaSlug}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (allowedCatalogSet.has(next)) {
                      setActiveQpRiwayaSlug(next);
                      try {
                        localStorage.setItem(MUSHAF_LAST_RIWAYA_KEY, next);
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="min-h-[34px] rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-2.5 text-[11px] font-semibold text-[var(--text-primary)]"
                >
                  {qpRiwayat.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      رواية {r.nameAr}
                      {r.layoutMode === "page-15-line"
                        ? " (١٥ سطراً)"
                        : " (١٥ سطراً — تقريبي)"}
                    </option>
                  ))}
                </select>
              )}
              <Link
                href="/mushaf/downloads"
                className="inline-flex min-h-[34px] items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-[11px] font-semibold text-[var(--accent-gold)] hover:border-[var(--border-gold)]"
              >
                تحميل المصاحف PDF
              </Link>
              {offlineFallbackAyahs && (
                <span className="rounded-full bg-amber-500/10 px-2.5 py-0.5 font-semibold text-amber-800 dark:text-amber-300">
                  تتم القراءة من الحزمة المحفوظة دون إنترنت
                </span>
              )}
            </div>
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
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs disabled:opacity-40"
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
                  className="min-h-[44px] w-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-center text-xs font-semibold"
                />
                <button
                  type="submit"
                  className="min-h-[44px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
                >
                  انتقال
                </button>
              </form>

              <button
                type="button"
                disabled={page >= totalPages || isNavPending}
                onClick={() => navigateToPage(page + 1)}
                aria-label="الصفحة التالية"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs disabled:opacity-40"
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
              {studyToolsEnabled && (
                <select
                  aria-label="نطاق البحث"
                  value={searchScope}
                  onChange={(e) => {
                    const nextScope = e.target.value as "quran" | "tafsir";
                    setSearchScope(nextScope);
                    setSearchResults(null);
                  }}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px] font-semibold"
                >
                  <option value="quran">في القرآن</option>
                  <option value="tafsir">في التفسير</option>
                </select>
              )}
              {studyToolsEnabled && searchScope === "tafsir" ? (
                <select
                  aria-label="مصدر التفسير للبحث"
                  value={searchTafsirSource}
                  onChange={(e) => setSearchTafsirSource(e.target.value)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px]"
                >
                  <option value="jalalayn">الجلالين</option>
                  <option value="ibn-kathir">ابن كثير</option>
                  <option value="baghawi">البغوي</option>
                </select>
              ) : (
                <select
                  aria-label="نمط البحث"
                  value={searchMode}
                  onChange={(e) =>
                    setSearchMode(e.target.value as SearchMatchMode)
                  }
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-[11px]"
                >
                  <option value="partial">جزء كلمة</option>
                  <option value="word">كلمة كاملة</option>
                  <option value="phrase">عبارة مطابقة</option>
                  {studyToolsEnabled && (
                    <option value="root">الجذر اللغوي</option>
                  )}
                </select>
              )}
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
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-2 pr-8 pl-3 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="min-h-[44px] min-w-[52px] rounded-xl bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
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
      )}

      {/* Auto Continue Where You Stopped Banner */}
      {!isImmersive &&
        resumePage !== null &&
        resumePage !== page &&
        !resumeDismissed && (
          <div
            role="region"
            aria-label="متابعة القراءة من حيث توقفت"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs"
          >
            <span className="font-semibold text-[var(--text-primary)]">
              توقفت سابقاً عند الصفحة {formatDigits(resumePage, numeralStyle)} —
              هل تود متابعة القراءة منها؟
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => navigateToPage(resumePage)}
                className="min-h-[38px] rounded-xl bg-[var(--accent-primary)] px-3.5 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
              >
                متابعة إلى ص {formatDigits(resumePage, numeralStyle)}
              </button>
              <button
                type="button"
                onClick={() => setResumeDismissed(true)}
                className="min-h-[38px] rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-muted)]"
              >
                إخفاء
              </button>
            </div>
          </div>
        )}

      {/* Optional Khatma Plans Tracker (Visibility-Gated) */}
      {!isImmersive && khatmaEnabled && (
        <MushafKhatmaPanel
          plans={khatmaPlans}
          currentPage={page}
          isAuthenticated={isAuthenticated}
          numeralStyle={numeralStyle}
          onCreatePlan={async (input) => {
            const res = await createKhatmaPlanAction(input);
            if (!res.ok) {
              setActionFeedback(res.error);
              return;
            }
            setKhatmaPlans((prev) => [res.data, ...prev]);
            setActionFeedback(res.message);
          }}
          onUpdateProgress={async (planId, targetP, status) => {
            const res = await updateKhatmaProgressAction({
              planId,
              currentPage: targetP,
              status,
            });
            if (!res.ok) {
              setActionFeedback(res.error);
              return;
            }
            setKhatmaPlans((prev) =>
              prev.map((p) => (p.id === planId ? res.data : p))
            );
            setActionFeedback(res.message);
          }}
          onDeletePlan={async (planId) => {
            const res = await deleteKhatmaPlanAction(planId);
            if (!res.ok) {
              setActionFeedback(res.error);
              return;
            }
            setKhatmaPlans((prev) => prev.filter((p) => p.id !== planId));
            setActionFeedback(res.message);
          }}
        />
      )}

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
                      {r.scope === "tafsir" ? (
                        <>
                          <p className="text-[11px] font-bold text-[var(--accent-gold)]">
                            {r.sourceTitleAr} · سورة {r.surahNameAr} (
                            {formatDigits(r.ayahNumber, numeralStyle)})
                          </p>
                          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                            {r.excerpt}
                          </p>
                        </>
                      ) : (
                        <>
                          <p
                            translate="no"
                            className="quran-text text-lg text-[var(--text-primary)]"
                          >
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
                            {formatDigits(r.ayahNumber, numeralStyle)}
                            {r.wordNumber
                              ? ` · كلمة ${formatDigits(r.wordNumber, numeralStyle)}`
                              : ""}
                            {r.rootAr ? ` · الجذر (${r.rootAr})` : ""} — صفحة{" "}
                            {formatDigits(r.page, numeralStyle)}
                          </p>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchResults(null);
                        navigateToPage(
                          r.page,
                          r.verseKey,
                          undefined,
                          undefined,
                          r.wordNumber
                        );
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

      {/* Lazy-loaded Audio Bar (hidden on non-Hafs riwayat until verified reciters exist) */}
      {!isImmersive && !activeQpRiwaya && (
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
      )}

      {/* One-time dismissible hint for gestures + keyboard alternatives */}
      {!isImmersive && studyToolsEnabled && activeQpRiwayaSlug === "hafs" && (
        <MushafGestureHint />
      )}

      {/* Instant Client-Side Offline Live Search (Hafs, Web Worker, diacritic & hamza insensitive) */}
      {!isImmersive && activeQpRiwayaSlug === "hafs" && (
        <LiveSearchPanel
          numeralStyle={numeralStyle}
          onSelectAyah={(targetP, verseKey) =>
            navigateToPage(targetP, verseKey)
          }
        />
      )}

      {/* Non-Hafs 15-Line KFGQPC Mushaf Reader (visually unified with Hafs) */}
      {activeQpRiwaya ? (
        <RiwayaFlowingReader
          riwaya={activeQpRiwaya}
          initialPage={riwayaInitialPage}
          numeralStyle={numeralStyle}
          studyToolsEnabled={studyToolsEnabled}
          readerArticleThemeClass={readerArticleThemeClass}
          spreadEnabled={isWideDesktop && spreadEnabled}
          allowedRiwayaSlugs={serverAllowedRiwayat.map((r) => r.slug)}
          surahsMap={surahsMap}
          onOpenSurahInfo={(sNum) => setSurahInfoTarget(sNum)}
        />
      ) : (
        /* Main Content: 2-Page Spread (or Single Page) + Selected Ayah Tools */
        <div
          className={
            isImmersive || isSpreadActiveOnDesktop
              ? "space-y-6"
              : "grid gap-6 lg:grid-cols-[1.65fr_1fr]"
          }
        >
          <div
            className={
              isSpreadActiveOnDesktop
                ? "mushaf-book-stage grid grid-cols-1 gap-4 lg:grid-cols-2 lg:gap-5"
                : "mushaf-book-stage relative w-full overflow-x-clip"
            }
          >
            {/* Underlying revealed page sheet during finger drag (book curl effect) */}
            {!isSpreadActiveOnDesktop && dragPeekPage && !isReducedMotion && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-0 opacity-95"
              >
                <MushafPageSurface
                  pageNumber={dragPeekPage.page}
                  totalPages={totalPages}
                  ayahs={dragPeekPage.ayahs}
                  madaniLines={dragPeekPage.madaniLines}
                  isPrimaryPage={false}
                  isSpreadView={false}
                  readingMode="page"
                  tajweedEnabled={tajweedEnabled}
                  offlineFallbackActive={false}
                  fontStep={fontStep}
                  perPageFontFamily={
                    pageFontBaseUrl &&
                    loadedPageFonts.includes(dragPeekPage.page)
                      ? getPageFontFamilyName(
                          activeEdition.slug,
                          dragPeekPage.page
                        )
                      : null
                  }
                  customFontStyle={customFontStyle}
                  readerArticleThemeClass={readerArticleThemeClass}
                  numeralStyle={numeralStyle}
                  bismillahText={bismillahText}
                  surahsMap={surahsMap}
                  selectedAyahId={null}
                  activeAudioAyahId={null}
                  activeWordHighlight={null}
                  memorizationMode={false}
                  hideTextForSelfTest={false}
                  revealedAyahIds={[]}
                  isLoadingMorePages={false}
                  continuousLastPage={dragPeekPage.page}
                  loadError={null}
                  onRetry={() => undefined}
                  onSelectAyah={() => undefined}
                  onPrevPage={() => undefined}
                  onNextPage={() => undefined}
                  onCenterTapToggleImmersive={() => undefined}
                  onTouchSwipePrevOrNext={() => false}
                />
              </div>
            )}

            {orderedSpreadPages.map((entry) => {
              const perPageFontReady = Boolean(
                pageFontBaseUrl && loadedPageFonts.includes(entry.pageNumber)
              );
              const perPageFontFamily = perPageFontReady
                ? getPageFontFamilyName(activeEdition.slug, entry.pageNumber)
                : null;

              const showDragTransform =
                entry.isPrimaryPage &&
                !isSpreadActiveOnDesktop &&
                !isReducedMotion &&
                (dragState.active || dragState.settling);

              const rawRatio =
                showDragTransform && typeof window !== "undefined"
                  ? dragState.dx /
                    Math.max(260, Math.min(window.innerWidth, 560))
                  : 0;
              const flipAngle =
                rawRatio > 0
                  ? Math.min(172, rawRatio * 145)
                  : Math.max(-55, rawRatio * 55);
              const flipDepthShadow = Math.min(0.42, Math.abs(rawRatio) * 0.45);

              return (
                <div
                  key={`surface-${entry.isPrimaryPage ? "primary" : "comp"}-${entry.pageNumber}-${entry.isPrimaryPage ? turnNonce : 0}`}
                  style={
                    showDragTransform
                      ? {
                          transformOrigin:
                            rawRatio >= 0 ? "right center" : "left center",
                          transform: `perspective(1800px) rotateY(${flipAngle}deg)`,
                          transition: dragState.active
                            ? "none"
                            : "transform 280ms cubic-bezier(0.22, 1, 0.36, 1)",
                        }
                      : undefined
                  }
                  className={
                    entry.isPrimaryPage
                      ? "mushaf-book-leaf relative z-10 min-w-0"
                      : "mushaf-book-leaf hidden min-w-0 lg:block"
                  }
                >
                  {/* Realistic paper back-face visible when flipping past 90deg in 3D RTL turn */}
                  {showDragTransform && (
                    <div
                      aria-hidden="true"
                      className="mushaf-book-back pointer-events-none absolute inset-0 rounded-3xl border-2 border-[var(--border-gold)]"
                    />
                  )}
                  {/* Dynamic moving paper-edge shadow while dragging */}
                  {showDragTransform && Math.abs(dragState.dx) > 6 && (
                    <div
                      aria-hidden="true"
                      style={{ opacity: flipDepthShadow }}
                      className={`pointer-events-none absolute inset-y-4 z-30 w-12 ${
                        dragState.dx > 0
                          ? "mushaf-curl-shadow-left left-0"
                          : "mushaf-curl-shadow-right right-0"
                      }`}
                    />
                  )}
                  <div className="mushaf-book-face">
                    <MushafPageSurface
                      pageNumber={entry.pageNumber}
                      totalPages={totalPages}
                      ayahs={entry.ayahs}
                      madaniLines={entry.madaniLines}
                      isPrimaryPage={entry.isPrimaryPage}
                      isSpreadView={isSpreadActiveOnDesktop}
                      readingMode={readingMode}
                      tajweedEnabled={tajweedEnabled}
                      offlineFallbackActive={
                        entry.isPrimaryPage && offlineFallbackAyahs !== null
                      }
                      madaniFrameRef={
                        entry.isPrimaryPage ? madaniFrameRef : undefined
                      }
                      fontStep={fontStep}
                      perPageFontFamily={perPageFontFamily}
                      customFontStyle={customFontStyle}
                      readerArticleThemeClass={readerArticleThemeClass}
                      turnDirection={
                        entry.isPrimaryPage &&
                        !dragState.active &&
                        !dragState.settling
                          ? turnDirection
                          : null
                      }
                      numeralStyle={numeralStyle}
                      bismillahText={bismillahText}
                      surahsMap={surahsMap}
                      selectedAyahId={selectedAyahId}
                      activeAudioAyahId={activeAudioAyahId}
                      activeWordHighlight={activeWordHighlight}
                      memorizationMode={memorizationMode}
                      hideTextForSelfTest={hideTextForSelfTest}
                      revealedAyahIds={revealedAyahIds}
                      isLoadingMorePages={isLoadingMorePages}
                      continuousLastPage={continuousLastPage}
                      loadError={entry.isPrimaryPage ? loadError : null}
                      onRetry={() => router.refresh()}
                      studyToolsEnabled={studyToolsEnabled}
                      highlightedWordRef={highlightedWordRef}
                      onOpenSurahInfo={(sNum) => setSurahInfoTarget(sNum)}
                      onLongPressWord={(payload) =>
                        setWordPopoverTarget(payload)
                      }
                      onLongPressAyah={(ayahId) => {
                        setSelectedAyahId(ayahId);
                        if (studyToolsEnabled) {
                          setStudySheetOpen(true);
                        }
                      }}
                      onOpenAyahTafsir={openAyahTafsir}
                      onSelectAyah={(ayahId) => {
                        setSelectedAyahId(ayahId);
                        if (memorizationMode && hideTextForSelfTest) {
                          setRevealedAyahIds((prev) =>
                            prev.includes(ayahId) ? prev : [...prev, ayahId]
                          );
                        }
                      }}
                      onPrevPage={() => {
                        if (page > 1) navigateToPage(page - 1);
                      }}
                      onNextPage={() => {
                        if (page < totalPages) navigateToPage(page + 1);
                      }}
                      onCenterTapToggleImmersive={() =>
                        setIsImmersive((v) => !v)
                      }
                      onLoadNextContinuousPage={() =>
                        void loadNextContinuousPage()
                      }
                      onDragProgress={(dx, _dy, width, phase, dt = 300) => {
                        if (readingMode !== "page" || isSpreadActiveOnDesktop) {
                          return false;
                        }
                        if (phase === "move") {
                          const canDragNext = dx > 0 && page < totalPages;
                          const canDragPrev = dx < 0 && page > 1;
                          const clampedDx =
                            canDragNext || canDragPrev ? dx : dx * 0.18;
                          setDragState({
                            active: true,
                            dx: clampedDx,
                            settling: false,
                            targetPage: null,
                            dir: null,
                          });
                          return true;
                        }
                        if (phase === "cancel") {
                          setDragState({
                            active: false,
                            dx: 0,
                            settling: true,
                            targetPage: null,
                            dir: "snap",
                          });
                          if (settleTimerRef.current)
                            clearTimeout(settleTimerRef.current);
                          settleTimerRef.current = setTimeout(() => {
                            setDragState({
                              active: false,
                              dx: 0,
                              settling: false,
                              targetPage: null,
                              dir: null,
                            });
                          }, 220);
                          return false;
                        }

                        const velocity = dt > 0 ? Math.abs(dx) / dt : 0;
                        const passedThreshold =
                          Math.abs(dx) >= Math.max(45, width * 0.2) ||
                          (Math.abs(dx) >= 35 && velocity >= 0.45);
                        const targetP =
                          dx > 0 && page < totalPages
                            ? page + 1
                            : dx < 0 && page > 1
                              ? page - 1
                              : null;

                        if (passedThreshold && targetP !== null) {
                          if (isReducedMotion) {
                            navigateToPage(targetP);
                            return true;
                          }
                          const outX = dx > 0 ? width * 1.05 : -width * 1.05;
                          setDragState({
                            active: false,
                            dx: outX,
                            settling: true,
                            targetPage: targetP,
                            dir: dx > 0 ? "next" : "prev",
                          });
                          if (settleTimerRef.current)
                            clearTimeout(settleTimerRef.current);
                          settleTimerRef.current = setTimeout(() => {
                            navigateToPage(targetP);
                          }, 180);
                          return true;
                        }

                        // Snap back smoothly when drag didn't pass threshold
                        setDragState({
                          active: false,
                          dx: 0,
                          settling: true,
                          targetPage: null,
                          dir: "snap",
                        });
                        if (settleTimerRef.current)
                          clearTimeout(settleTimerRef.current);
                        settleTimerRef.current = setTimeout(() => {
                          setDragState({
                            active: false,
                            dx: 0,
                            settling: false,
                            targetPage: null,
                            dir: null,
                          });
                        }, 220);
                        return Math.abs(dx) >= 12;
                      }}
                      onTouchSwipePrevOrNext={(dx, dy, dt) => {
                        if (
                          Math.abs(dx) >= 45 &&
                          Math.abs(dy) < Math.abs(dx) * 0.9 &&
                          dt < 900
                        ) {
                          if (dx > 0 && page < totalPages) {
                            navigateToPage(page + 1);
                            return true;
                          }
                          if (dx < 0 && page > 1) {
                            navigateToPage(page - 1);
                            return true;
                          }
                        }
                        return false;
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sidebar: Selected Ayah Inspector, Bookmarks & Personal Notes */}
          <aside
            className={
              isSpreadActiveOnDesktop
                ? "grid grid-cols-1 gap-4 lg:grid-cols-2"
                : "space-y-4"
            }
          >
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
                  translate="no"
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
                          setActionFeedback(
                            "تم نسخ الآية من النص الموثّق بنجاح."
                          )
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

                  {studyToolsEnabled && (
                    <button
                      type="button"
                      onClick={() => setStudySheetOpen(true)}
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3.5 py-2 text-xs font-bold text-[var(--accent-gold)] hover:opacity-90"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>دراسة الآية (التفسير والإعراب والقراءات)</span>
                    </button>
                  )}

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
                    <div className="flex flex-wrap items-center gap-2">
                      <div
                        role="group"
                        aria-label="اختر لون العلامة المرجعية"
                        className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-1"
                      >
                        {(
                          Object.keys(BOOKMARK_COLOR_META) as BookmarkColor[]
                        ).map((c) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={`لون ${BOOKMARK_COLOR_META[c].labelAr}`}
                            aria-pressed={selectedBookmarkColor === c}
                            onClick={() => setSelectedBookmarkColor(c)}
                            className={`h-6 w-6 rounded-full border-2 p-0.5 transition-transform ${
                              selectedBookmarkColor === c
                                ? "scale-110 border-[var(--text-primary)]"
                                : "border-transparent opacity-75 hover:opacity-100"
                            }`}
                          >
                            <span
                              className={`block h-full w-full rounded-full ${BOOKMARK_COLOR_META[c].dotClass}`}
                            />
                          </button>
                        ))}
                      </div>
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
                              color: selectedBookmarkColor,
                            });
                            if (!res.ok) {
                              setActionFeedback(res.error);
                              return;
                            }
                            if (res.data.bookmarked && res.data.bookmark) {
                              setBookmarks((prev) => [
                                res.data.bookmark!,
                                ...prev,
                              ]);
                            } else {
                              setBookmarks((prev) =>
                                prev.filter(
                                  (b) =>
                                    !(
                                      b.surahNumber ===
                                        selectedAyah.surahNumber &&
                                      b.ayahNumber === selectedAyah.ayahNumber
                                    )
                                )
                              );
                            }
                            setActionFeedback(res.message);
                          });
                        }}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                          isSelectedBookmarked
                            ? "border-[var(--accent-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                        }`}
                      >
                        <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isSelectedBookmarked
                            ? "محفوظة بالعلامات"
                            : "حفظ علامة"}
                        </span>
                      </button>
                    </div>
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
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Desktop Persistent Tafsir & Study Side Panel (follows selected ayah) */}
            {studyToolsEnabled && !isSpreadActiveOnDesktop && selectedAyah && (
              <div className="hidden lg:block">
                <MushafStudySheet
                  open
                  variant="panel"
                  ayah={selectedAyah}
                  requestedTab={studyRequestedTab}
                  requestedTabNonce={studyRequestedTabNonce}
                  allowedRiwayaSlugs={serverAllowedRiwayat.map((r) => r.slug)}
                  currentRiwayaSlug="hafs"
                  numeralStyle={numeralStyle}
                  onPlayAyah={(ayahId) =>
                    setPlayTrigger({ ayahId, nonce: Date.now() })
                  }
                  onSelectWordForPopover={(wordIndex, wordText) =>
                    setWordPopoverTarget({
                      surahNumber: selectedAyah.surahNumber,
                      ayahNumber: selectedAyah.ayahNumber,
                      wordIndex,
                      wordText,
                    })
                  }
                />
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
      )}

      {/* Fixed Bottom Navigation Bar on Phones (inline on desktop) */}
      {!isImmersive && !activeQpRiwaya && (
        <nav
          aria-label="شريط التنقل السفلي بين صفحات المصحف"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-gold)] bg-[var(--bg-elevated)]/95 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,32,87,0.1)] backdrop-blur-md lg:static lg:rounded-2xl lg:border lg:p-2.5 lg:shadow-sm"
        >
          {sliderPreviewMeta && (
            <div
              role="status"
              className="mb-2 flex items-center justify-center gap-2 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]"
            >
              <span>سورة {sliderPreviewMeta.surahNameAr}</span>
              <span>·</span>
              <span>
                الجزء {formatDigits(sliderPreviewMeta.juz, numeralStyle)}
              </span>
              <span>·</span>
              <span className="text-[var(--accent-gold)]">
                ص {formatDigits(sliderPreviewMeta.page, numeralStyle)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={page <= 1 || isNavPending}
              onClick={() => navigateToPage(page - 1)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold disabled:opacity-40 sm:gap-1 sm:px-3"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
              <span>السابقة</span>
            </button>

            <div className="flex min-w-[70px] flex-1 items-center gap-2">
              <input
                type="range"
                min={1}
                max={totalPages}
                value={sliderPreviewPage ?? page}
                aria-label="شريط التمرير السفلي لصفحات المصحف"
                onChange={(e) => {
                  const val = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(val)) setSliderPreviewPage(val);
                }}
                onMouseUp={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setSliderPreviewPage(null);
                  navigateToPage(val);
                }}
                onTouchEnd={(e) => {
                  const val = Number((e.target as HTMLInputElement).value);
                  setSliderPreviewPage(null);
                  navigateToPage(val);
                }}
                className="h-2 w-full cursor-pointer accent-[var(--accent-primary)]"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                setIndexDrawerTab("surahs");
                setIndexDrawerOpen(true);
              }}
              aria-label="فتح الفهرس"
              className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--border-gold)] sm:px-3"
            >
              <List
                className="h-4 w-4 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span className="hidden sm:inline">الفهرس</span>
            </button>

            <button
              type="button"
              disabled={page >= totalPages || isNavPending}
              onClick={() => navigateToPage(page + 1)}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 text-xs font-semibold disabled:opacity-40 sm:gap-1 sm:px-3"
            >
              <span>التالية</span>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}

      <MushafIndexDrawer
        open={indexDrawerOpen}
        onClose={() => setIndexDrawerOpen(false)}
        initialTab={indexDrawerTab}
        surahs={surahs}
        juzStarts={juzStarts}
        hizbStarts={hizbStarts}
        bookmarks={bookmarks}
        numeralStyle={numeralStyle}
        isAuthenticated={isAuthenticated}
        onJumpToPage={(targetP, verseKey) => navigateToPage(targetP, verseKey)}
        onChangeBookmarkColor={async (bookmarkId, color) => {
          const res = await updateBookmarkColorAction({ bookmarkId, color });
          if (!res.ok) {
            setActionFeedback(res.error);
            return;
          }
          setBookmarks((prev) =>
            prev.map((bm) =>
              bm.id === bookmarkId ? { ...bm, color: res.data.color } : bm
            )
          );
          setActionFeedback(res.message);
        }}
      />

      <MushafStudySheet
        open={studySheetOpen}
        ayah={selectedAyah}
        requestedTab={studyRequestedTab}
        requestedTabNonce={studyRequestedTabNonce}
        allowedRiwayaSlugs={serverAllowedRiwayat.map((r) => r.slug)}
        currentRiwayaSlug="hafs"
        numeralStyle={numeralStyle}
        onClose={() => setStudySheetOpen(false)}
        onPlayAyah={(ayahId) => setPlayTrigger({ ayahId, nonce: Date.now() })}
        onSelectWordForPopover={(wordIndex, wordText) => {
          if (!selectedAyah) return;
          setWordPopoverTarget({
            surahNumber: selectedAyah.surahNumber,
            ayahNumber: selectedAyah.ayahNumber,
            wordIndex,
            wordText,
          });
        }}
      />

      <MushafWordPopover
        target={wordPopoverTarget}
        numeralStyle={numeralStyle}
        onClose={() => setWordPopoverTarget(null)}
        onOpenAyahTafsir={(sNum, aNum) => {
          const found = ayahs.find(
            (a) => a.surahNumber === sNum && a.ayahNumber === aNum
          );
          if (found) openAyahTafsir(found.id);
          else {
            setStudyRequestedTab("tafsir");
            setStudyRequestedTabNonce((n) => n + 1);
            setStudySheetOpen(true);
          }
        }}
        onCompareQiraat={(sNum, aNum) => {
          const found = ayahs.find(
            (a) => a.surahNumber === sNum && a.ayahNumber === aNum
          );
          if (found) openAyahCompareQiraat(found.id);
          else {
            setStudyRequestedTab("compare");
            setStudyRequestedTabNonce((n) => n + 1);
            setStudySheetOpen(true);
          }
        }}
        onJumpToWord={(targetP, verseKey, wordIdx) =>
          navigateToPage(targetP, verseKey, undefined, undefined, wordIdx)
        }
      />

      <MushafSurahInfoModal
        surahNumber={surahInfoTarget}
        numeralStyle={numeralStyle}
        onClose={() => setSurahInfoTarget(null)}
      />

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

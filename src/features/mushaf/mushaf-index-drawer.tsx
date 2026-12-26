"use client";

import { useEffect, useMemo, useState } from "react";
import { Bookmark, BookOpen, Layers, Search, X } from "lucide-react";
import { formatDigits } from "@/lib/numerals";
import type {
  BookmarkColor,
  MushafHizbStart,
  MushafJuzStart,
  MushafSurahMeta,
  MushafUserState,
} from "@/lib/quran/mushaf-helpers";

export type IndexDrawerTab = "surahs" | "juz" | "hizb" | "bookmarks";

export const BOOKMARK_COLOR_META: Record<
  BookmarkColor,
  { labelAr: string; dotClass: string; badgeClass: string }
> = {
  gold: {
    labelAr: "ذهبي",
    dotClass: "bg-[#CA8E2B]",
    badgeClass:
      "border-[#CA8E2B]/50 bg-[#CA8E2B]/15 text-[#8A5C12] dark:text-[#E5B869]",
  },
  emerald: {
    labelAr: "زمردي",
    dotClass: "bg-emerald-600",
    badgeClass:
      "border-emerald-600/40 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
  },
  ruby: {
    labelAr: "ياقوتي",
    dotClass: "bg-rose-600",
    badgeClass:
      "border-rose-600/40 bg-rose-500/12 text-rose-800 dark:text-rose-300",
  },
  sapphire: {
    labelAr: "أزرق",
    dotClass: "bg-sky-600",
    badgeClass:
      "border-sky-600/40 bg-sky-500/12 text-sky-800 dark:text-sky-300",
  },
  amber: {
    labelAr: "كهرماني",
    dotClass: "bg-amber-600",
    badgeClass:
      "border-amber-600/40 bg-amber-500/12 text-amber-800 dark:text-amber-300",
  },
};

interface MushafIndexDrawerProps {
  open: boolean;
  onClose: () => void;
  initialTab?: IndexDrawerTab;
  surahs: MushafSurahMeta[];
  juzStarts: MushafJuzStart[];
  hizbStarts: MushafHizbStart[];
  bookmarks: MushafUserState["bookmarks"];
  numeralStyle: "western" | "arabic_indic";
  isAuthenticated: boolean;
  onJumpToPage: (page: number, verseKey?: string) => void;
  onChangeBookmarkColor: (
    bookmarkId: string,
    color: BookmarkColor
  ) => Promise<void>;
}

export function MushafIndexDrawer({
  open,
  onClose,
  initialTab = "surahs",
  surahs,
  juzStarts,
  hizbStarts,
  bookmarks,
  numeralStyle,
  isAuthenticated,
  onJumpToPage,
  onChangeBookmarkColor,
}: MushafIndexDrawerProps) {
  const [tab, setTab] = useState<IndexDrawerTab>(initialTab);
  const [surahFilter, setSurahFilter] = useState("");
  const [bookmarkColorFilter, setBookmarkColorFilter] = useState<
    BookmarkColor | "all"
  >("all");

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const surahNamesByNum = useMemo(
    () => new Map(surahs.map((s) => [s.number, s.nameAr])),
    [surahs]
  );

  const filteredSurahs = useMemo(() => {
    const q = surahFilter.trim();
    if (!q) return surahs;
    return surahs.filter(
      (s) =>
        s.nameAr.includes(q) ||
        s.nameUthmani.includes(q) ||
        String(s.number) === q
    );
  }, [surahFilter, surahs]);

  const filteredBookmarks = useMemo(() => {
    if (bookmarkColorFilter === "all") return bookmarks;
    return bookmarks.filter((b) => b.color === bookmarkColorFilter);
  }, [bookmarkColorFilter, bookmarks]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-start bg-black/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="فهرس المصحف والعلامات"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <h2 className="text-base font-bold text-[var(--text-primary)]">
            فهرس المصحف الشريف
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الفهرس"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="أقسام الفهرس"
          className="grid grid-cols-4 gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 p-2"
        >
          {(
            [
              { id: "surahs", label: "السور", Icon: BookOpen },
              { id: "juz", label: "الأجزاء", Icon: Layers },
              { id: "hizb", label: "الأحزاب", Icon: Layers },
              { id: "bookmarks", label: "العلامات", Icon: Bookmark },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                className={`inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-primary)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3">
          {tab === "surahs" && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-3.5 right-3 h-4 w-4 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={surahFilter}
                  onChange={(e) => setSurahFilter(e.target.value)}
                  placeholder="تصفية السور بالاسم أو الرقم..."
                  aria-label="تصفية قائمة السور"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-2 pr-9 pl-3 text-sm"
                />
              </div>

              <ul className="divide-y divide-[var(--border-subtle)]">
                {filteredSurahs.map((s) => (
                  <li key={s.number}>
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToPage(s.pageStart, `${s.number}:1`);
                        onClose();
                      }}
                      className="flex min-h-[48px] w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-right hover:bg-[var(--bg-secondary)]"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--accent-primary)]/5 text-xs font-bold text-[var(--text-primary)]">
                          {formatDigits(s.number, numeralStyle)}
                        </span>
                        <div>
                          <div className="text-sm font-bold text-[var(--text-primary)]">
                            سورة {s.nameAr}
                          </div>
                          <div className="text-[11px] text-[var(--text-muted)]">
                            {s.revelationPlace === "makkah" ? "مكية" : "مدنية"}{" "}
                            · {formatDigits(s.ayahCount, numeralStyle)} آية
                          </div>
                        </div>
                      </div>
                      <span className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--text-muted)]">
                        ص {formatDigits(s.pageStart, numeralStyle)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === "juz" && (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {juzStarts.map((j) => (
                <li key={j.juz}>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToPage(j.page, j.verseKey);
                      onClose();
                    }}
                    className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-right hover:border-[var(--border-gold)]"
                  >
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        الجزء {formatDigits(j.juz, numeralStyle)}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        سورة{" "}
                        {surahNamesByNum.get(j.surahNumber) ?? j.surahNumber}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[var(--accent-gold)]">
                      ص {formatDigits(j.page, numeralStyle)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {tab === "hizb" && (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {hizbStarts.map((h) => (
                <li key={h.hizb}>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToPage(h.page, h.verseKey);
                      onClose();
                    }}
                    className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-right hover:border-[var(--border-gold)]"
                  >
                    <div>
                      <div className="text-sm font-bold text-[var(--text-primary)]">
                        الحزب {formatDigits(h.hizb, numeralStyle)}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        سورة{" "}
                        {surahNamesByNum.get(h.surahNumber) ?? h.surahNumber}
                      </div>
                    </div>
                    <span className="text-xs font-semibold text-[var(--accent-gold)]">
                      ص {formatDigits(h.page, numeralStyle)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {tab === "bookmarks" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBookmarkColorFilter("all")}
                  className={`min-h-[36px] rounded-full border px-3 text-xs font-semibold ${
                    bookmarkColorFilter === "all"
                      ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-muted)]"
                  }`}
                >
                  الكل ({bookmarks.length})
                </button>
                {(Object.keys(BOOKMARK_COLOR_META) as BookmarkColor[]).map(
                  (colorKey) => {
                    const meta = BOOKMARK_COLOR_META[colorKey];
                    const active = bookmarkColorFilter === colorKey;
                    return (
                      <button
                        key={colorKey}
                        type="button"
                        onClick={() => setBookmarkColorFilter(colorKey)}
                        className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium ${
                          active
                            ? meta.badgeClass
                            : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-muted)]"
                        }`}
                      >
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`}
                          aria-hidden="true"
                        />
                        <span>{meta.labelAr}</span>
                      </button>
                    );
                  }
                )}
              </div>

              {filteredBookmarks.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-xs text-[var(--text-muted)]">
                  {isAuthenticated
                    ? "لا توجد علامات مرجعية مطابقة لهذا التصنيف بعد."
                    : "سجّل الدخول لحفظ علامات مرجعية ملونة عبر أجهزتك."}
                </div>
              ) : (
                <ul className="space-y-2">
                  {filteredBookmarks.map((bm) => {
                    const meta =
                      BOOKMARK_COLOR_META[bm.color] ?? BOOKMARK_COLOR_META.gold;
                    return (
                      <li
                        key={bm.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToPage(
                                bm.mushafPage,
                                `${bm.surahNumber}:${bm.ayahNumber}`
                              );
                              onClose();
                            }}
                            className="flex min-h-[44px] flex-1 items-center gap-2 text-right"
                          >
                            <span
                              className={`h-3 w-3 shrink-0 rounded-full ${meta.dotClass}`}
                              aria-hidden="true"
                            />
                            <div>
                              <div className="text-sm font-bold text-[var(--text-primary)]">
                                {bm.labelAr ||
                                  `${bm.surahNumber}:${bm.ayahNumber}`}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                صفحة {formatDigits(bm.mushafPage, numeralStyle)}
                              </div>
                            </div>
                          </button>

                          {isAuthenticated && (
                            <div className="flex items-center gap-1">
                              {(
                                Object.keys(
                                  BOOKMARK_COLOR_META
                                ) as BookmarkColor[]
                              ).map((c) => (
                                <button
                                  key={c}
                                  type="button"
                                  aria-label={`تغيير لون العلامة إلى ${BOOKMARK_COLOR_META[c].labelAr}`}
                                  onClick={() =>
                                    void onChangeBookmarkColor(bm.id, c)
                                  }
                                  className={`h-6 w-6 rounded-full border-2 p-0.5 transition-transform ${
                                    bm.color === c
                                      ? "scale-110 border-[var(--text-primary)]"
                                      : "border-transparent opacity-70 hover:opacity-100"
                                  }`}
                                >
                                  <span
                                    className={`block h-full w-full rounded-full ${BOOKMARK_COLOR_META[c].dotClass}`}
                                  />
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

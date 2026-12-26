"use client";

import { motion, useDragControls } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Columns2,
  Copy,
  FileText,
  Play,
  Share2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { useMotionSettings } from "@/components/providers/motion-provider";
import { SacredSkeleton } from "@/components/motion/sacred-motion";
import { SACRED_TRANSITION } from "@/lib/motion";
import { formatDigits } from "@/lib/numerals";
import type { NumeralStyle } from "@/config/site";
import type { MushafAyahRecord } from "@/lib/quran/mushaf-helpers";

type StudyTabId = "tafsir" | "irab" | "meanings" | "qiraat" | "asbab" | "notes";

interface StudySource {
  id: string;
  kind: "tafsir" | "irab" | "asbab" | "gharib";
  titleAr: string;
  authorAr: string;
  eraAr: string | null;
  attributionAr: string;
  sourceUrl: string;
}

interface StudyEntry {
  sourceId: string;
  bodyText: string;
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

interface AyahStudyPayload {
  verseKey: string;
  sources: StudySource[];
  entries: StudyEntry[];
  morphologyWords: StudyMorphWord[];
  qiraat: StudyQiraatItem[];
  corpusAttribution?: { labelAr: string; url: string };
}

interface MushafStudySheetProps {
  open: boolean;
  ayah: MushafAyahRecord | null;
  numeralStyle: NumeralStyle;
  onClose: () => void;
  onPlayAyah: (ayahId: number) => void;
  onSelectWordForPopover: (wordIndex: number, wordText: string) => void;
}

export function MushafStudySheet({
  open,
  ayah,
  numeralStyle,
  onClose,
  onPlayAyah,
  onSelectWordForPopover,
}: MushafStudySheetProps) {
  const [tab, setTab] = useState<StudyTabId>("tafsir");
  const { effectiveMotion } = useMotionSettings();
  const dragControls = useDragControls();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [payload, setPayload] = useState<AyahStudyPayload | null>(null);
  const [primaryTafsirId, setPrimaryTafsirId] = useState("jalalayn");
  const [compareEnabled, setCompareEnabled] = useState(false);
  const [secondaryTafsirId, setSecondaryTafsirId] = useState("ibn-kathir");
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !ayah) return;
    let active = true;
    setLoading(true);
    setError(null);
    fetch(
      `/api/mushaf/study/ayah?surah=${ayah.surahNumber}&ayah=${ayah.ayahNumber}`
    )
      .then(async (res) => {
        if (!res.ok) throw new Error("تعذر تحميل مواد دراسة الآية.");
        return (await res.json()) as AyahStudyPayload;
      })
      .then((json) => {
        if (!active) return;
        setPayload(json);
        const tafsirList = json.sources.filter((s) => s.kind === "tafsir");
        if (
          tafsirList.length > 0 &&
          !tafsirList.some((s) => s.id === primaryTafsirId)
        ) {
          setPrimaryTafsirId(tafsirList[0]!.id);
        }
        if (
          tafsirList.length > 1 &&
          !tafsirList.some((s) => s.id === secondaryTafsirId)
        ) {
          setSecondaryTafsirId(tafsirList[1]!.id);
        }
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
  }, [ayah, open, primaryTafsirId, secondaryTafsirId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, open]);

  const tafsirSources = useMemo(
    () => (payload?.sources ?? []).filter((s) => s.kind === "tafsir"),
    [payload]
  );

  const entryBySource = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of payload?.entries ?? []) {
      map.set(e.sourceId, e.bodyText);
    }
    return map;
  }, [payload]);

  if (!open || !ayah) return null;

  const copyReferenceText = `﴿${ayah.textUthmani}﴾ [سورة ${ayah.surahNameAr}: ${ayah.ayahNumber}]`;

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
            onClose();
          }
        }}
        initial={effectiveMotion === "off" ? false : { opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SACRED_TRANSITION}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-2xl lg:h-full lg:max-h-none lg:max-w-2xl lg:rounded-none lg:rounded-r-3xl"
      >
        {/* Drag Handle (Mobile Bottom Sheet) */}
        <div
          onPointerDown={(e) => {
            if (effectiveMotion !== "off") dragControls.start(e);
          }}
          className="flex cursor-grab touch-none justify-center pt-2.5 pb-1 active:cursor-grabbing lg:hidden"
          aria-hidden="true"
        >
          <span className="h-1.5 w-12 rounded-full bg-[var(--border-gold)]/70" />
        </div>
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div>
            <p className="text-[11px] font-semibold text-[var(--accent-gold)]">
              دراسة الآية · {ayah.verseKey}
            </p>
            <h2 className="font-display text-base font-bold text-[var(--text-primary)]">
              سورة {ayah.surahNameAr} — الآية{" "}
              {formatDigits(ayah.ayahNumber, numeralStyle)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة دراسة الآية"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Ayah Banner */}
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/70 px-5 py-3">
          <p className="quran-text text-xl leading-[2.1] text-[var(--text-primary)]">
            {ayah.textUthmani}
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onPlayAyah(ayah.id)}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>استماع</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (navigator.clipboard) {
                  void navigator.clipboard.writeText(copyReferenceText);
                  setCopyStatus("تم نسخ الآية مع مرجع السورة والآية.");
                  setTimeout(() => setCopyStatus(null), 2200);
                }
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>نسخ مع المرجع</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (navigator.share) {
                  void navigator
                    .share({
                      title: `سورة ${ayah.surahNameAr} (${ayah.ayahNumber})`,
                      text: copyReferenceText,
                    })
                    .catch(() => {});
                }
              }}
              className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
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

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="أقسام دراسة الآية"
          className="flex gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/60 p-2"
        >
          {(
            [
              { id: "tafsir", label: "التفسير", Icon: BookOpen },
              { id: "irab", label: "الإعراب", Icon: FileText },
              { id: "meanings", label: "الكلمات والغريب", Icon: Sparkles },
              { id: "qiraat", label: "القراءات العشر", Icon: Volume2 },
              { id: "asbab", label: "أسباب النزول", Icon: BookOpen },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors ${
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
        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {loading ? (
            <div
              role="status"
              aria-busy="true"
              className="space-y-3 py-4"
              aria-label="جارٍ التحميل"
            >
              <SacredSkeleton className="h-10 w-2/3" />
              <SacredSkeleton className="h-28 w-full" />
              <SacredSkeleton className="h-20 w-full" />
            </div>
          ) : error ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
              {error}
            </p>
          ) : (
            <>
              {tab === "tafsir" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <select
                      aria-label="اختر كتاب التفسير"
                      value={primaryTafsirId}
                      onChange={(e) => setPrimaryTafsirId(e.target.value)}
                      className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold"
                    >
                      {tafsirSources.map((src) => (
                        <option key={src.id} value={src.id}>
                          {src.titleAr}
                        </option>
                      ))}
                    </select>

                    {tafsirSources.length > 1 && (
                      <button
                        type="button"
                        aria-pressed={compareEnabled}
                        onClick={() => setCompareEnabled((v) => !v)}
                        className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold ${
                          compareEnabled
                            ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-primary)] text-[var(--text-primary)]"
                        }`}
                      >
                        <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>مقارنة مصدرين</span>
                      </button>
                    )}

                    {compareEnabled && tafsirSources.length > 1 && (
                      <select
                        aria-label="اختر التفسير الثاني للمقارنة"
                        value={secondaryTafsirId}
                        onChange={(e) => setSecondaryTafsirId(e.target.value)}
                        className="min-h-[40px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-semibold"
                      >
                        {tafsirSources.map((src) => (
                          <option key={`cmp-${src.id}`} value={src.id}>
                            {src.titleAr}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div
                    className={
                      compareEnabled
                        ? "grid grid-cols-1 gap-3 sm:grid-cols-2"
                        : "space-y-3"
                    }
                  >
                    {[
                      primaryTafsirId,
                      ...(compareEnabled ? [secondaryTafsirId] : []),
                    ].map((srcId, i) => {
                      const srcMeta = tafsirSources.find((s) => s.id === srcId);
                      const body = entryBySource.get(srcId);
                      return (
                        <div
                          key={`${srcId}-${i}`}
                          className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                        >
                          <div className="border-b border-[var(--border-subtle)] pb-2">
                            <h3 className="font-bold text-[var(--text-primary)]">
                              {srcMeta?.titleAr ?? srcId}
                            </h3>
                            {srcMeta && (
                              <p className="text-[11px] text-[var(--text-muted)]">
                                {srcMeta.authorAr}
                                {srcMeta.eraAr ? ` (${srcMeta.eraAr})` : ""}
                              </p>
                            )}
                          </div>
                          <p className="leading-[2] whitespace-pre-line text-[var(--text-secondary)]">
                            {body ?? "لا يتوفر نص لهذه الآية في هذا المصدر."}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {tab === "irab" && (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <h3 className="font-bold text-[var(--text-primary)]">
                      التبيان في إعراب القرآن — أبو البقاء العكبري (ت ٦١٦هـ)
                    </h3>
                    <p className="leading-[2] whitespace-pre-line text-[var(--text-secondary)]">
                      {entryBySource.get("ukbari-irab") ??
                        "لم يُدرج نص مفرد لهذه الآية في التبيان (قد يكون معطوفاً على الآية السابقة)."}
                    </p>
                  </div>

                  {payload && payload.morphologyWords.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                      <h3 className="font-bold text-[var(--text-primary)]">
                        التحليل الصرفي السريع للكلمات (اضغط على أي كلمة للجذر
                        والمواضع)
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {payload.morphologyWords.map((w) => (
                          <button
                            key={w.wordNumber}
                            type="button"
                            onClick={() =>
                              onSelectWordForPopover(w.dbWordIndex, w.wordText)
                            }
                            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 hover:border-[var(--border-gold)]"
                          >
                            <span className="quran-text text-base text-[var(--text-primary)]">
                              {w.wordText}
                            </span>
                            {w.rootAr && (
                              <span className="text-[11px] font-semibold text-[var(--accent-gold)]">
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
                <div className="space-y-4">
                  <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <h3 className="font-bold text-[var(--text-primary)]">
                      غريب القرآن — نزهة القلوب للسجستاني (ت ٣٣٠هـ)
                    </h3>
                    <p className="leading-[2] whitespace-pre-line text-[var(--text-secondary)]">
                      {entryBySource.get("sijistani-gharib") ??
                        "ألفاظ هذه الآية واضحة الدلالة ولم يُفرد لها تعليق في نزهة القلوب."}
                    </p>
                  </div>

                  {payload && payload.morphologyWords.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                      <h3 className="font-bold text-[var(--text-primary)]">
                        مفردات الآية وأصولها الصرفية
                      </h3>
                      <ul className="divide-y divide-[var(--border-subtle)]">
                        {payload.morphologyWords.map((w) => (
                          <li
                            key={`m-${w.wordNumber}`}
                            className="flex flex-wrap items-center justify-between gap-2 py-2"
                          >
                            <button
                              type="button"
                              onClick={() =>
                                onSelectWordForPopover(
                                  w.dbWordIndex,
                                  w.wordText
                                )
                              }
                              className="quran-text text-lg font-bold text-[var(--text-primary)] hover:text-[var(--accent-gold)]"
                            >
                              {w.wordText}
                            </button>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                              {w.rootAr && (
                                <span className="font-semibold text-[var(--accent-gold)]">
                                  الجذر: {w.rootAr}
                                </span>
                              )}
                              {w.lemmaAr && <span>المادة: {w.lemmaAr}</span>}
                              {w.posSummaryAr && (
                                <span>({w.posSummaryAr})</span>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              {tab === "qiraat" && (
                <div className="space-y-3">
                  {!payload || payload.qiraat.length === 0 ? (
                    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-[var(--text-muted)]">
                      متفق عليها بين القراء العشر، أو لا يوجد اختلاف مسجل في هذا
                      الموضع.
                    </div>
                  ) : (
                    payload.qiraat.map((q) => (
                      <div
                        key={q.id}
                        className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                      >
                        {q.ayahWord && (
                          <p className="quran-text text-lg font-bold text-[var(--accent-gold)]">
                            {q.ayahWord}
                          </p>
                        )}
                        <p className="leading-loose text-[var(--text-primary)]">
                          {q.qiraaText}
                        </p>
                        {q.readers.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {q.readers.map((r, idx) => (
                              <span
                                key={`${q.id}-${idx}`}
                                className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                              >
                                {r.qiraaShortAr || r.qiraaFullAr}
                                {r.rawiNameAr ? ` (${r.rawiNameAr})` : ""}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === "asbab" && (
                <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                  <h3 className="font-bold text-[var(--text-primary)]">
                    أسباب نزول القرآن — الإمام الواحدي (ت ٤٦٨هـ)
                  </h3>
                  <p className="leading-[2] whitespace-pre-line text-[var(--text-secondary)]">
                    {entryBySource.get("wahidi-asbab") ??
                      "لم يُذكر سبب نزول خاص لهذه الآية في كتاب أسباب النزول للواحدي."}
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}

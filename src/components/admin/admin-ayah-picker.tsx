"use client";

import { BookOpenCheck, Search, X } from "lucide-react";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  fetchVerifiedAyahRangeAction,
  listSurahsForPickerAction,
  searchAyahsByTextAction,
  type SurahOption,
  type VerifiedAyahLine,
} from "@/features/admin/ayah-picker-actions";
import { formatAyahRefBadge, type AyahReference } from "@/lib/quran/refs";

interface AdminAyahPickerProps {
  mode: "single" | "multiple";
  selectedRefs: AyahReference[];
  onChange: (nextRefs: AyahReference[]) => void;
  buttonLabel?: string;
}

export function AdminAyahPicker({
  mode,
  selectedRefs,
  onChange,
  buttonLabel = "اختيار آية من المصحف الموثّق",
}: AdminAyahPickerProps) {
  const [open, setOpen] = useState(false);
  const [surahs, setSurahs] = useState<SurahOption[]>([]);
  const [surahNum, setSurahNum] = useState(1);
  const [fromAyah, setFromAyah] = useState(1);
  const [toAyah, setToAyah] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<VerifiedAyahLine & { surahNameAr: string }>
  >([]);
  const [previewData, setPreviewData] = useState<{
    reference: AyahReference;
    ayahs: VerifiedAyahLine[];
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!open || surahs.length > 0) return;
    startTransition(async () => {
      const res = await listSurahsForPickerAction();
      if (res.ok) {
        setSurahs(res.surahs);
      } else {
        setErrorMsg(res.error);
      }
    });
  }, [open, surahs.length]);

  const currentSurah = useMemo(
    () => surahs.find((s) => s.number === surahNum),
    [surahNum, surahs]
  );

  const handlePreviewRange = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await fetchVerifiedAyahRangeAction({
        surah: surahNum,
        fromAyah,
        toAyah,
      });
      if (!res.ok) {
        setPreviewData(null);
        setErrorMsg(res.error);
        return;
      }
      setPreviewData({ reference: res.reference, ayahs: res.ayahs });
    });
  };

  const handleSearch = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await searchAyahsByTextAction({ query: searchQuery });
      if (!res.ok) {
        setErrorMsg(res.error);
        return;
      }
      setSearchResults(res.results);
    });
  };

  const insertReference = (ref: AyahReference) => {
    if (mode === "single") {
      onChange([ref]);
      setOpen(false);
      return;
    }
    const exists = selectedRefs.some(
      (r) =>
        r.surah === ref.surah &&
        r.from_ayah === ref.from_ayah &&
        r.to_ayah === ref.to_ayah
    );
    if (!exists) {
      onChange([...selectedRefs, ref]);
    }
    setOpen(false);
  };

  const removeRef = (index: number) => {
    onChange(selectedRefs.filter((_, idx) => idx !== index));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-gold)] hover:bg-[var(--bg-muted)]"
        >
          <BookOpenCheck className="h-4 w-4" />
          <span>{buttonLabel}</span>
        </button>

        {selectedRefs.map((ref, idx) => (
          <span
            key={`${ref.surah}:${ref.from_ayah}-${ref.to_ayah}`}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--status-success-bg)] px-3 py-1 text-xs font-medium text-[var(--text-primary)]"
          >
            <span>{formatAyahRefBadge(ref)}</span>
            <button
              type="button"
              onClick={() => removeRef(idx)}
              aria-label="إزالة المرجع القرآني"
              className="rounded-full p-0.5 text-[var(--text-muted)] hover:text-red-600"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="منتقي الآيات الموثّق"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
        >
          <div className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-[var(--accent-gold)]">
                  منتقي الآيات الموثّق (من قاعدة البيانات)
                </h3>
                <p className="text-xs text-[var(--text-muted)]">
                  تُسترجع الآيات بالنص العثماني المعتمد من جدول المصحف دون إدخال
                  يدوي.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق منتقي الآيات"
                className="rounded-lg border border-[var(--border-subtle)] p-1.5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}

            <div className="mt-4 space-y-5">
              {/* Mode 1: Surah & Range Picker */}
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  ١. الاختيار بالسورة ونطاق الآيات
                </p>
                <div className="grid gap-3 sm:grid-cols-4">
                  <select
                    value={surahNum}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setSurahNum(next);
                      setFromAyah(1);
                      setToAyah(1);
                    }}
                    aria-label="اختر السورة"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm sm:col-span-2"
                  >
                    {surahs.map((s) => (
                      <option key={s.number} value={s.number}>
                        {s.number}. {s.nameAr} ({s.ayahCount})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={currentSurah?.ayahCount ?? 286}
                    value={fromAyah}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setFromAyah(val);
                      if (toAyah < val) setToAyah(val);
                    }}
                    aria-label="من الآية"
                    placeholder="من آية"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                  />
                  <input
                    type="number"
                    min={fromAyah}
                    max={currentSurah?.ayahCount ?? 286}
                    value={toAyah}
                    onChange={(e) => setToAyah(Number(e.target.value))}
                    aria-label="إلى الآية"
                    placeholder="إلى آية"
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                  />
                </div>

                <button
                  type="button"
                  disabled={isPending}
                  onClick={handlePreviewRange}
                  className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                >
                  معاينة النص العثماني
                </button>

                {previewData && (
                  <div className="space-y-3 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4">
                    <div
                      dir="rtl"
                      className="font-quran text-xl leading-[2.3] text-[var(--text-primary)]"
                    >
                      {previewData.ayahs.map((a) => (
                        <span key={a.id} className="inline">
                          {a.textUthmani}{" "}
                          <span className="text-sm text-[var(--accent-gold)]">
                            ﴿{a.ayahNumber}﴾{" "}
                          </span>
                        </span>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => insertReference(previewData.reference)}
                      className="rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
                    >
                      إدراج المرجع: {formatAyahRefBadge(previewData.reference)}
                    </button>
                  </div>
                )}
              </div>

              {/* Mode 2: Search by text */}
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  ٢. البحث السريع في كلمات القرآن الكريم
                </p>
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="اكتب كلمة إملائية للبحث (مثل: الله لا إله)..."
                    className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleSearch}
                    className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)]"
                  >
                    <Search className="h-3.5 w-3.5" />
                    <span>بحث</span>
                  </button>
                </div>

                {searchResults.length > 0 && (
                  <div className="max-h-52 space-y-2 overflow-y-auto">
                    {searchResults.map((a) => (
                      <div
                        key={a.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                      >
                        <div className="space-y-1">
                          <span className="text-[11px] font-semibold text-[var(--accent-gold)]">
                            {a.surahNameAr} ({a.verseKey})
                          </span>
                          <p className="font-quran text-base text-[var(--text-primary)]">
                            {a.textUthmani}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            insertReference({
                              surah: a.surahNumber,
                              from_ayah: a.ayahNumber,
                              to_ayah: a.ayahNumber,
                              surah_name_ar: a.surahNameAr,
                              verse_key_range: a.verseKey,
                            })
                          }
                          className="shrink-0 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                        >
                          اختيار
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { BookOpen, Loader2, X } from "lucide-react";
import { formatDigits } from "@/lib/numerals";
import type { NumeralStyle } from "@/config/site";

interface SurahInfoPayload {
  surahNumber: number;
  nameAr: string;
  nameUthmani: string;
  revelationPlace: string;
  ayahCount: number;
  pageStart: number;
  pageEnd: number;
  revelationOrder: number | null;
  revelationPlaceAr: string;
  wordsCount: number | null;
  introductionAr: string;
  themesAr: string;
  graceAr: string;
  attributionAr: string;
}

interface MushafSurahInfoModalProps {
  surahNumber: number | null;
  numeralStyle: NumeralStyle;
  onClose: () => void;
}

export function MushafSurahInfoModal({
  surahNumber,
  numeralStyle,
  onClose,
}: MushafSurahInfoModalProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<SurahInfoPayload | null>(null);

  useEffect(() => {
    if (!surahNumber) {
      setData(null);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    fetch(`/api/mushaf/study/surah?surah=${surahNumber}`)
      .then(async (res) => {
        if (!res.ok) throw new Error("تعذر تحميل بطاقة السورة.");
        return (await res.json()) as SurahInfoPayload;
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
  }, [surahNumber]);

  useEffect(() => {
    if (!surahNumber) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, surahNumber]);

  if (!surahNumber) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="بطاقة السورة التعريفية"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <BookOpen
              className="h-5 w-5 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {data ? `سورة ${data.nameAr}` : `السورة ${surahNumber}`}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق بطاقة السورة"
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-[var(--text-muted)]">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>جارٍ تحميل معلومات السورة...</span>
            </div>
          ) : error ? (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-rose-700 dark:text-rose-300">
              {error}
            </p>
          ) : data ? (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    النوع
                  </div>
                  <div className="mt-1 font-bold text-[var(--accent-gold)]">
                    {data.revelationPlaceAr}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-center">
                  <div className="text-[11px] text-[var(--text-muted)]">
                    عدد الآيات
                  </div>
                  <div className="mt-1 font-bold text-[var(--text-primary)]">
                    {formatDigits(data.ayahCount, numeralStyle)}
                  </div>
                </div>
                {data.revelationOrder && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-center">
                    <div className="text-[11px] text-[var(--text-muted)]">
                      ترتيب النزول
                    </div>
                    <div className="mt-1 font-bold text-[var(--text-primary)]">
                      {formatDigits(data.revelationOrder, numeralStyle)}
                    </div>
                  </div>
                )}
                {data.wordsCount && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-center">
                    <div className="text-[11px] text-[var(--text-muted)]">
                      عدد الكلمات
                    </div>
                    <div className="mt-1 font-bold text-[var(--text-primary)]">
                      {formatDigits(data.wordsCount, numeralStyle)}
                    </div>
                  </div>
                )}
              </div>

              {data.introductionAr && (
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                  <h3 className="font-bold text-[var(--text-primary)]">
                    التعريف بالسورة
                  </h3>
                  <p className="leading-loose whitespace-pre-line text-[var(--text-secondary)]">
                    {data.introductionAr}
                  </p>
                </div>
              )}

              {data.themesAr && (
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                  <h3 className="font-bold text-[var(--text-primary)]">
                    الموضوعات والمقاصد
                  </h3>
                  <p className="leading-loose whitespace-pre-line text-[var(--text-secondary)]">
                    {data.themesAr}
                  </p>
                </div>
              )}

              {data.graceAr && (
                <div className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                  <h3 className="font-bold text-[var(--text-primary)]">
                    ما ورد في فضلها
                  </h3>
                  <p className="leading-loose whitespace-pre-line text-[var(--text-secondary)]">
                    {data.graceAr}
                  </p>
                </div>
              )}

              <p className="text-[11px] text-[var(--text-muted)]">
                المصدر الموثق: {data.attributionAr}
              </p>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}

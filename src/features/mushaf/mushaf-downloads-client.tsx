"use client";

import { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  Download,
  ExternalLink,
  HardDrive,
  Loader2,
} from "lucide-react";
import type { RiwayaCatalogMeta } from "@/lib/quran/study-chunks";
import { loadRiwayaBundle } from "@/lib/quran/study-chunks";
import {
  OFFICIAL_KFGQPC_PORTAL_URL,
  type VerifiedPdfDownload,
} from "@/lib/quran/mushaf-downloads";
import { OfflineBooksPanel } from "@/features/mushaf/offline-books-panel";

interface MushafDownloadsClientProps {
  riwayat: RiwayaCatalogMeta[];
  pdfs: VerifiedPdfDownload[];
}

export function MushafDownloadsClient({
  riwayat,
  pdfs,
}: MushafDownloadsClientProps) {
  const [filterSlug, setFilterSlug] = useState<string>("all");
  const [cachedSlugs, setCachedSlugs] = useState<string[]>([]);
  const [downloadingSlug, setDownloadingSlug] = useState<string | null>(null);
  const [offlineMsg, setOfflineMsg] = useState<string | null>(null);

  const filteredPdfs =
    filterSlug === "all"
      ? pdfs
      : pdfs.filter(
          (p) => p.riwayaSlug === filterSlug || p.riwayaSlug === "multi"
        );

  async function handleOfflineDownload(r: RiwayaCatalogMeta) {
    setDownloadingSlug(r.slug);
    setOfflineMsg(null);
    try {
      const data = await loadRiwayaBundle(r.slug);
      if (!data) {
        setOfflineMsg(`تعذر حفظ رواية ${r.nameAr} دون إنترنت حالياً.`);
        return;
      }
      setCachedSlugs((prev) =>
        prev.includes(r.slug) ? prev : [...prev, r.slug]
      );
      setOfflineMsg(
        `تم حفظ نص رواية «${r.nameAr}» (${data.totalAyahs} آية) على جهازك للاستخدام دون إنترنت.`
      );
    } finally {
      setDownloadingSlug(null);
    }
  }

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <header className="space-y-3 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
              <BookOpen
                className="h-6 w-6 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span>تحميل المصاحف</span>
            </h1>
            <p className="text-sm text-[var(--text-muted)]">
              روابط خارجية موثَّقة لملفات PDF (لا نستضيف ملفات PDF على خوادمنا
              لتقليل التكلفة)، بالإضافة إلى إمكانية حفظ كل رواية للقراءة دون
              إنترنت داخل التطبيق.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href="/mushaf"
              className="inline-flex min-h-[42px] items-center rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 text-xs font-bold text-[var(--accent-gold)]"
            >
              العودة للمصحف الشريف
            </Link>
            <a
              href={OFFICIAL_KFGQPC_PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 text-xs font-bold text-[var(--accent-primary-fg)]"
            >
              <span>مجمع الملك فهد الرسمي</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </header>

      {/* In-app Offline Download per Riwaya (8 Full-Text Riwayat) */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
            <HardDrive
              className="h-5 w-5 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>الحفظ داخل التطبيق دون إنترنت (٨ روايات كاملة)</span>
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            حجم كل رواية مضغوطاً حوالي ٣٢٠ كيلوبايت فقط، وتُحفظ في ذاكرة جهازك
            للتصفح السريع دون إنترنت.
          </p>
        </div>

        {offlineMsg && (
          <p
            role="status"
            className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)]"
          >
            {offlineMsg}
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {riwayat.map((r) => {
            const isCached = cachedSlugs.includes(r.slug);
            const isBusy = downloadingSlug === r.slug;
            return (
              <div
                key={r.slug}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div className="space-y-1">
                  <p className="font-display text-base font-bold text-[var(--text-primary)]">
                    {r.nameAr}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {r.ayahCountSystem} · {(r.fullGzipBytes / 1024).toFixed(0)}{" "}
                    ك.ب (مضغوط)
                  </p>
                  <p className="text-[10px] text-[var(--accent-gold)]">
                    {r.layoutMode === "page-15-line"
                      ? "تخطيط ١٥ سطراً موثّق"
                      : "عرض نصي انسيابي بالخط العثماني"}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleOfflineDownload(r)}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 text-xs font-bold text-[var(--text-primary)] hover:opacity-90 disabled:opacity-50"
                >
                  {isBusy ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>جارٍ الحفظ...</span>
                    </>
                  ) : isCached ? (
                    <>
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>محفوظ دون إنترنت</span>
                    </>
                  ) : (
                    <>
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>حفظ دون إنترنت</span>
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Per-book Offline Download & Delete with exact compressed sizes */}
      <OfflineBooksPanel />

      {/* Verified External PDF Links */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              مصاحف PDF خارجية موثَّقة ({filteredPdfs.length})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              تم التحقق من كل رابط وحجمه مباشرة من المصدر قبل إدراجه هنا.
            </p>
          </div>
          <select
            aria-label="تصفية المصاحف حسب الرواية"
            value={filterSlug}
            onChange={(e) => setFilterSlug(e.target.value)}
            className="min-h-[42px] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs font-semibold"
          >
            <option value="all">جميع الروايات</option>
            <option value="hafs">حفص عن عاصم</option>
            <option value="shubah">شعبة عن عاصم</option>
            <option value="warsh">ورش عن نافع</option>
            <option value="qalun">قالون عن نافع</option>
            <option value="duri">الدوري عن أبي عمرو</option>
            <option value="susi">السوسي عن أبي عمرو</option>
            <option value="bazzi">البزي عن ابن كثير</option>
            <option value="qunbul">قنبل عن ابن كثير</option>
          </select>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {filteredPdfs.map((pdf) => (
            <article
              key={pdf.id}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[10px] font-bold text-[var(--accent-gold)]">
                    {pdf.riwayaAr}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--text-muted)]">
                    {pdf.sizeMb}
                  </span>
                </div>
                <h3 className="font-display text-sm font-bold text-[var(--text-primary)]">
                  {pdf.titleAr}
                </h3>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {pdf.publisherAr}
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {pdf.editionNoteAr}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={pdf.directPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>تحميل PDF مباشرة</span>
                </a>
                <a
                  href={pdf.pageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                >
                  <span>صفحة المصدر</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

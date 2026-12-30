"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookOpen, RefreshCw, WifiOff } from "lucide-react";
import {
  listOfflineEditionPacks,
  type StoredEditionPack,
} from "@/lib/pwa/offline-packs";

export function OfflineReaderFallback() {
  const [packs, setPacks] = useState<StoredEditionPack[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    listOfflineEditionPacks()
      .then((list) => {
        setPacks(list);
        if (list[0]) setSelectedSlug(list[0].slug);
      })
      .catch(() => {});
  }, []);

  const activePack = packs.find((p) => p.slug === selectedSlug) ?? null;
  const pageAyahs = activePack
    ? activePack.ayahs.filter((a) => a.page === page)
    : [];

  return (
    <div dir="rtl" className="mx-auto max-w-4xl space-y-6 px-4 py-10">
      <div className="space-y-3 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 text-center shadow-sm">
        <WifiOff
          className="mx-auto h-10 w-10 text-[var(--accent-gold)]"
          aria-hidden="true"
        />
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          لا يوجد اتصال بالإنترنت حالياً
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          يمكنك إعادة المحاولة أو متابعة القراءة من حزم المصحف المحفوظة على
          جهازك.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>إعادة المحاولة</span>
          </button>
          <Link
            href="/mushaf"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-gold)] px-5 py-2 text-xs font-semibold text-[var(--text-primary)]"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>فتح المصحف المحفوظ</span>
          </Link>
        </div>
      </div>

      {activePack && (
        <section className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="الطبعة المحفوظة"
              value={selectedSlug}
              onChange={(e) => {
                setSelectedSlug(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs font-medium"
            >
              {packs.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.nameAr}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 disabled:opacity-40"
              >
                السابقة
              </button>
              <span className="font-semibold">
                صفحة {page} / {activePack.pagesCount}
              </span>
              <button
                type="button"
                disabled={page >= activePack.pagesCount}
                onClick={() =>
                  setPage((p) => Math.min(activePack.pagesCount, p + 1))
                }
                className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 disabled:opacity-40"
              >
                التالية
              </button>
            </div>
          </div>

          <div
            translate="no"
            className="quran-text rounded-2xl border border-[var(--border-gold)]/60 bg-[var(--bg-primary)] p-5 text-2xl leading-[2.4] text-[var(--text-primary)]"
          >
            {pageAyahs.map((a) => (
              <span key={a.id} className="inline">
                {a.textUthmani}{" "}
                <span className="mx-1 inline-block text-lg text-[var(--accent-gold)]">
                  ﴿{a.ayahNumber}﴾
                </span>{" "}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

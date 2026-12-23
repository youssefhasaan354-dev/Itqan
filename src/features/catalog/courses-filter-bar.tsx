"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CatalogTrackFilter } from "@/lib/supabase/courses";

export function CoursesFilterBar({
  tracks,
  initialQuery,
  initialTrack,
  initialLevel,
  initialPrice,
}: {
  tracks: CatalogTrackFilter[];
  initialQuery: string;
  initialTrack: string;
  initialLevel: string;
  initialPrice: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQuery);
  const [track, setTrack] = useState(initialTrack);
  const [level, setLevel] = useState(initialLevel);
  const [price, setPrice] = useState(initialPrice);

  function applyFilters(e: React.FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (track) params.set("track", track);
    if (level) params.set("level", level);
    if (price) params.set("price", price);
    const qs = params.toString();
    router.push(qs ? `/courses?${qs}` : "/courses");
  }

  return (
    <form
      onSubmit={applyFilters}
      className="grid gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 sm:grid-cols-2 lg:grid-cols-5"
    >
      <div className="relative">
        <Search
          className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="ابحث عن دورة..."
          aria-label="ابحث عن دورة"
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] py-2 ps-9 pe-3 text-sm text-[var(--text-primary)]"
        />
      </div>

      <select
        value={track}
        onChange={(e) => setTrack(e.target.value)}
        aria-label="تصفية حسب المسار"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
      >
        <option value="">جميع المسارات</option>
        {tracks.map((t) => (
          <option key={t.id} value={t.slug}>
            {t.titleAr}
          </option>
        ))}
      </select>

      <select
        value={level}
        onChange={(e) => setLevel(e.target.value)}
        aria-label="تصفية حسب المستوى"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
      >
        <option value="">كل المستويات</option>
        <option value="beginner">مبتدئ</option>
        <option value="intermediate">متوسط</option>
        <option value="advanced">متقدم</option>
        <option value="all">للجميع</option>
      </select>

      <select
        value={price}
        onChange={(e) => setPrice(e.target.value)}
        aria-label="تصفية حسب السعر"
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
      >
        <option value="">الكل (مجانية ومدفوعة)</option>
        <option value="free">دورات مجانية</option>
        <option value="paid">دورات مدفوعة</option>
      </select>

      <button
        type="submit"
        className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-[var(--accent-primary-fg)]"
      >
        تطبيق التصفية
      </button>
    </form>
  );
}

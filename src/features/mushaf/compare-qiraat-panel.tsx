"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import type { NumeralStyle } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import type {
  KfgqpcLayoutAyah,
  KfgqpcLayoutBundle,
} from "@/lib/quran/riwaya-line-layout";

interface CompareQiraatBookItem {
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

interface CompareQiraatPanelProps {
  surahNumber: number;
  hafsAyahNumber: number;
  hafsText: string | null;
  /** Strictly server-allowed catalog slugs (in production: approved riwayat only) */
  allowedRiwayaSlugs: string[];
  currentRiwayaSlug?: string;
  numeralStyle: NumeralStyle;
  qiraatItems: CompareQiraatBookItem[];
}

const RIWAYA_LABELS: Record<string, { nameAr: string; fontFamily?: string }> = {
  hafs: { nameAr: "حفص عن عاصم" },
  warsh: { nameAr: "ورش عن نافع", fontFamily: "KfgqpcWarsh10" },
  qalun: { nameAr: "قالون عن نافع", fontFamily: "KfgqpcQaloon10" },
  shubah: { nameAr: "شعبة عن عاصم", fontFamily: "KfgqpcShouba8" },
  duri: { nameAr: "الدوري عن أبي عمرو", fontFamily: "KfgqpcDoori9" },
  susi: { nameAr: "السوسي عن أبي عمرو", fontFamily: "KfgqpcSoosi9" },
  bazzi: { nameAr: "البزي عن ابن كثير", fontFamily: "KfgqpcBazzi7" },
  qunbul: { nameAr: "قنبل عن ابن كثير", fontFamily: "KfgqpcQumbul7" },
};

const bundleCache = new Map<string, KfgqpcLayoutBundle>();
const fontLoadCache = new Map<string, Promise<boolean>>();

async function getBundle(slug: string): Promise<KfgqpcLayoutBundle | null> {
  const hit = bundleCache.get(slug);
  if (hit) return hit;
  try {
    const res = await fetch(`/data/riwayat-layout/${slug}.json`, {
      cache: "force-cache",
    });
    if (!res.ok) return null;
    const json = (await res.json()) as KfgqpcLayoutBundle;
    if (!json || !Array.isArray(json.ayahs)) return null;
    bundleCache.set(slug, json);
    return json;
  } catch {
    return null;
  }
}

function loadFont(fontFamily: string, fontUrl: string): Promise<boolean> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") {
    return Promise.resolve(false);
  }
  const existing = fontLoadCache.get(fontFamily);
  if (existing) return existing;
  const p = (async () => {
    try {
      const f = new FontFace(fontFamily, `url('${fontUrl}')`, {
        display: "swap",
      });
      await f.load();
      document.fonts.add(f);
      return true;
    } catch {
      return false;
    }
  })();
  fontLoadCache.set(fontFamily, p);
  return p;
}

/**
 * Side-by-side Qiraat comparison panel (`قارن القراءات`).
 * Uses the existing Hafs mapping (`h[]`) to handle merged and split ayahs cleanly,
 * renders each riwaya strictly in its own official font, includes qiraat books
 * content below, and performs NO automatic difference highlighting.
 */
export function CompareQiraatPanel({
  surahNumber,
  hafsAyahNumber,
  hafsText,
  allowedRiwayaSlugs,
  currentRiwayaSlug = "hafs",
  numeralStyle,
  qiraatItems,
}: CompareQiraatPanelProps) {
  const availableSlugs = useMemo(() => {
    const uniq = Array.from(new Set(allowedRiwayaSlugs)).filter(
      (s) => s in RIWAYA_LABELS
    );
    return uniq.length > 0 ? uniq : ["hafs"];
  }, [allowedRiwayaSlugs]);

  const [selectedSlugs, setSelectedSlugs] = useState<string[]>(() => {
    const initial = new Set<string>();
    if (availableSlugs.includes("hafs")) initial.add("hafs");
    if (availableSlugs.includes(currentRiwayaSlug)) {
      initial.add(currentRiwayaSlug);
    }
    if (initial.size < 2 && availableSlugs.length > 1) {
      initial.add(availableSlugs[1]!);
    }
    return Array.from(initial);
  });

  const [bundlesBySlug, setBundlesBySlug] = useState<
    Record<string, KfgqpcLayoutBundle | null>
  >({});
  const [loadingSlugs, setLoadingSlugs] = useState<Record<string, boolean>>({});

  // Keep selected slugs strictly within server-allowed list
  useEffect(() => {
    const allowedSet = new Set(availableSlugs);
    setSelectedSlugs((prev) => {
      const next = prev.filter((s) => allowedSet.has(s));
      return next.length > 0 ? next : [availableSlugs[0]!];
    });
  }, [availableSlugs]);

  useEffect(() => {
    let active = true;
    const toLoad = selectedSlugs.filter(
      (s) => s !== "hafs" && !(s in bundlesBySlug)
    );
    if (toLoad.length === 0) return;

    setLoadingSlugs((prev) => {
      const next = { ...prev };
      for (const s of toLoad) next[s] = true;
      return next;
    });

    Promise.all(
      toLoad.map(async (slug) => {
        const b = await getBundle(slug);
        if (b) await loadFont(b.fontFamily, b.fontFile);
        return { slug, bundle: b };
      })
    ).then((results) => {
      if (!active) return;
      setBundlesBySlug((prev) => {
        const next = { ...prev };
        for (const r of results) next[r.slug] = r.bundle;
        return next;
      });
      setLoadingSlugs((prev) => {
        const next = { ...prev };
        for (const r of results) next[r.slug] = false;
        return next;
      });
    });

    return () => {
      active = false;
    };
  }, [bundlesBySlug, selectedSlugs]);

  const toggleSlug = (slug: string) => {
    setSelectedSlugs((prev) => {
      if (prev.includes(slug)) {
        if (prev.length === 1) return prev;
        return prev.filter((x) => x !== slug);
      }
      return [...prev, slug];
    });
  };

  return (
    <div className="space-y-4" data-compare-qiraat-panel="true">
      <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
        <p className="text-xs font-bold text-[var(--text-primary)]">
          اختر الروايات للمقارنة (الآية المقابلة في عدّ حفص:{" "}
          {formatDigits(surahNumber, numeralStyle)}:
          {formatDigits(hafsAyahNumber, numeralStyle)})
        </p>
        <div className="flex flex-wrap gap-1.5">
          {availableSlugs.map((slug) => {
            const active = selectedSlugs.includes(slug);
            return (
              <button
                key={slug}
                type="button"
                aria-pressed={active}
                data-compare-riwaya-chip={slug}
                onClick={() => toggleSlug(slug)}
                className={`min-h-[34px] rounded-full border px-3 text-[11px] font-semibold transition-colors ${
                  active
                    ? "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--border-gold)]"
                }`}
              >
                {RIWAYA_LABELS[slug]?.nameAr ?? slug}
              </button>
            );
          })}
        </div>
        <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">
          لا يُطبَّق تمييز آلي للفروق لاختلاف ترميز الخطوط الرسمية بين الروايات.
        </p>
      </div>

      {/* Selected riwayat comparison cards */}
      <div className="space-y-2.5">
        {selectedSlugs.map((slug) => {
          const meta = RIWAYA_LABELS[slug];
          if (slug === "hafs") {
            return (
              <div
                key="cmp-hafs"
                data-compare-card="hafs"
                className="space-y-1.5 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-3.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[var(--accent-gold)]">
                    رواية {meta?.nameAr}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    آية {formatDigits(surahNumber, numeralStyle)}:
                    {formatDigits(hafsAyahNumber, numeralStyle)}
                  </span>
                </div>
                <p
                  translate="no"
                  className="quran-text text-xl leading-[2.2] text-[var(--text-primary)]"
                >
                  {hafsText || "جارٍ جلب نص حفص..."}
                </p>
              </div>
            );
          }

          if (loadingSlugs[slug]) {
            return (
              <div
                key={`cmp-${slug}`}
                className="flex items-center gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-xs text-[var(--text-muted)]"
              >
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>جارٍ تحميل رواية {meta?.nameAr}...</span>
              </div>
            );
          }

          const bundle = bundlesBySlug[slug];
          const matches: KfgqpcLayoutAyah[] = bundle
            ? bundle.ayahs.filter(
                (a) =>
                  a.s === surahNumber && (a.h ?? [a.a]).includes(hafsAyahNumber)
              )
            : [];

          return (
            <div
              key={`cmp-${slug}`}
              data-compare-card={slug}
              className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="font-bold text-[var(--accent-gold)]">
                  رواية {meta?.nameAr ?? slug}
                </span>
                {matches.length > 0 && (
                  <span className="text-[var(--text-muted)]">
                    آية{" "}
                    {matches
                      .map(
                        (m) =>
                          `${formatDigits(m.s, numeralStyle)}:${formatDigits(m.a, numeralStyle)}`
                      )
                      .join("، ")}
                  </span>
                )}
              </div>

              {matches.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  لا يتوفر مقابل مطابق لهذه الآية في البيانات المحمَّلة لهذه
                  الرواية.
                </p>
              ) : (
                <div className="space-y-2">
                  {matches.length > 1 && (
                    <p className="rounded-lg bg-[var(--bg-secondary)] px-2.5 py-1 text-[10px] font-medium text-[var(--accent-gold)]">
                      تقابل الآية في عدّ حفص أكثر من آية في هذه الرواية (آية
                      مقسَّمة).
                    </p>
                  )}
                  {matches.map((m) => (
                    <div key={`${slug}-${m.s}:${m.a}`} className="space-y-1">
                      <p
                        dir="rtl"
                        style={{
                          fontFamily: `'${bundle?.fontFamily ?? meta?.fontFamily}', serif`,
                        }}
                        className="text-xl leading-[2.2] text-[var(--text-primary)]"
                      >
                        {m.t}{" "}
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-1 font-sans text-[10px] font-bold text-[var(--accent-gold)]">
                          {formatDigits(m.a, numeralStyle)}
                        </span>
                      </p>
                      {m.h && m.h.length > 1 && (
                        <p className="text-[10px] font-medium text-[var(--text-muted)]">
                          آية مدمجة تقابل في عدّ حفص:{" "}
                          {m.h
                            .map((n) => formatDigits(n, numeralStyle))
                            .join("، ")}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Qiraat Books Content for this Ayah */}
      {qiraatItems.length > 0 && (
        <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
          <h3 className="text-xs font-bold text-[var(--text-primary)]">
            اختلافات القراءات من الكتب المعتمدة
          </h3>
          {qiraatItems.map((q) => (
            <div
              key={q.id}
              className="space-y-1.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
            >
              {q.ayahWord && (
                <p
                  translate="no"
                  className="quran-text text-base font-bold text-[var(--accent-gold)]"
                >
                  {q.ayahWord}
                </p>
              )}
              <p className="text-xs leading-loose text-[var(--text-primary)]">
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
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Download,
  HardDrive,
  RefreshCw,
  Trash2,
  Volume2,
  X,
} from "lucide-react";
import {
  deleteOfflineAudioPack,
  deleteOfflineEditionPack,
  downloadEditionOfflinePack,
  downloadSurahAudioOffline,
  estimateOfflineStorage,
  listOfflineAudioSurahs,
  listOfflineEditionPacks,
  verifyStoredEditionPackIntegrity,
  type StoredAudioSurahPack,
  type StoredEditionPack,
} from "@/lib/pwa/offline-packs";
import type {
  MushafReciterInfo,
  MushafSurahMeta,
  PublishedEditionOption,
} from "@/lib/quran/mushaf-helpers";

interface OfflinePackDrawerProps {
  open: boolean;
  onClose: () => void;
  activeEdition: PublishedEditionOption;
  currentSurah: MushafSurahMeta | null;
  currentSurahAyahIds: number[];
  activeReciter: MushafReciterInfo | null;
  pwaOfflinePacksEnabled: boolean;
  pwaAudioOfflineEnabled: boolean;
  onPackChanged?: (hasActiveEditionOffline: boolean) => void;
}

function formatBytesMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "٠ م.ب";
  return `${(bytes / (1024 * 1024)).toFixed(2)} م.ب`;
}

export function OfflinePackDrawer({
  open,
  onClose,
  activeEdition,
  currentSurah,
  currentSurahAyahIds,
  activeReciter,
  pwaOfflinePacksEnabled,
  pwaAudioOfflineEnabled,
  onPackChanged,
}: OfflinePackDrawerProps) {
  const [packs, setPacks] = useState<StoredEditionPack[]>([]);
  const [audioPacks, setAudioPacks] = useState<StoredAudioSurahPack[]>([]);
  const [integrityOkBySlug, setIntegrityOkBySlug] = useState<
    Record<string, boolean>
  >({});
  const [quota, setQuota] = useState<{
    usageBytes: number;
    quotaBytes: number;
    supported: boolean;
  }>({ usageBytes: 0, quotaBytes: 0, supported: false });
  const [progressPct, setProgressPct] = useState<number | null>(null);
  const [progressLabel, setProgressLabel] = useState<string>("");
  const [audioPct, setAudioPct] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshPacks = useCallback(async () => {
    const [edList, audList, est] = await Promise.all([
      listOfflineEditionPacks(),
      listOfflineAudioSurahs(),
      estimateOfflineStorage(),
    ]);
    setPacks(edList);
    setAudioPacks(audList);
    setQuota({
      usageBytes: est.usageBytes,
      quotaBytes: est.quotaBytes,
      supported: est.supported,
    });

    const verifiedMap: Record<string, boolean> = {};
    for (const p of edList) {
      verifiedMap[p.slug] = await verifyStoredEditionPackIntegrity(p);
    }
    setIntegrityOkBySlug(verifiedMap);

    const activeStored = edList.find((p) => p.slug === activeEdition.slug);
    onPackChanged?.(
      Boolean(
        activeStored &&
        verifiedMap[activeStored.slug] &&
        activeStored.cacheVersion >= activeEdition.cacheVersion
      )
    );
  }, [activeEdition.cacheVersion, activeEdition.slug, onPackChanged]);

  useEffect(() => {
    void refreshPacks();
  }, [refreshPacks, open]);

  if (!open) return null;

  const activePack = packs.find((p) => p.slug === activeEdition.slug) ?? null;
  const isActiveStale =
    activePack !== null &&
    (activePack.cacheVersion < activeEdition.cacheVersion ||
      integrityOkBySlug[activePack.slug] === false);

  const canDownloadCurrentAudio =
    pwaAudioOfflineEnabled &&
    Boolean(activeReciter?.setId) &&
    activeReciter?.offlineAllowed === true &&
    Boolean(currentSurah) &&
    currentSurahAyahIds.length > 0;

  async function handleDownloadEdition() {
    setErrorMsg(null);
    setProgressPct(5);
    setProgressLabel("بدء التحضير...");
    try {
      await downloadEditionOfflinePack(
        activeEdition.slug,
        activeEdition.cacheVersion,
        (pct, label) => {
          setProgressPct(pct);
          setProgressLabel(label);
        }
      );
      await refreshPacks();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر تنزيل المصحف حالياً."
      );
    } finally {
      setProgressPct(null);
      setProgressLabel("");
    }
  }

  async function handleDownloadCurrentSurahAudio() {
    if (!canDownloadCurrentAudio || !activeReciter?.setId || !currentSurah) {
      return;
    }
    setErrorMsg(null);
    setAudioPct(5);
    try {
      await downloadSurahAudioOffline({
        setId: activeReciter.setId,
        reciterId: activeReciter.id,
        reciterNameAr: activeReciter.nameAr,
        surahNumber: currentSurah.number,
        ayahIds: currentSurahAyahIds,
        cacheVersion: activeReciter.cacheVersion ?? 1,
        onProgress: (pct) => setAudioPct(pct),
      });
      await refreshPacks();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "تعذر تحميل تلاوة السورة."
      );
    } finally {
      setAudioPct(null);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="offline-packs-title"
      dir="rtl"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center"
    >
      <div className="max-h-[90dvh] w-full max-w-xl space-y-5 overflow-y-auto rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="offline-packs-title"
              className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]"
            >
              <HardDrive
                className="h-5 w-5 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <span>إدارة الحفظ والقراءة دون إنترنت</span>
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              تنزيل نص المصحف والتحقق من تكامله (SHA-256) للقراءة في حال انقطاع
              الاتصال.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التخزين دون إنترنت"
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-secondary)]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {quota.supported && quota.quotaBytes > 0 && (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-[var(--text-secondary)]">
                المساحة المستخدمة على الجهاز
              </span>
              <span className="font-semibold text-[var(--text-primary)]">
                {formatBytesMb(quota.usageBytes)} /{" "}
                {formatBytesMb(quota.quotaBytes)}
              </span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
          >
            {errorMsg}
          </div>
        )}

        {/* Active Edition Download Action */}
        <section className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                {activeEdition.nameAr}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                الحجم التقريبي للحزمة الكاملة: ~٢.٥ ميجابايت (نص + تخطيط{" "}
                {activeEdition.pagesCount} صفحة · كاش v
                {activeEdition.cacheVersion})
              </p>
            </div>
            {activePack && !isActiveStale && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>محفوظ وموثَّق</span>
              </span>
            )}
          </div>

          {!pwaOfflinePacksEnabled ? (
            <p className="text-xs text-[var(--text-muted)]">
              تنزيل حزم القراءة دون إنترنت معطّل من إعدادات الإدارة حالياً.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={progressPct !== null}
                onClick={() => void handleDownloadEdition()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                {isActiveStale ? (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {progressPct !== null
                    ? `${progressLabel} (${progressPct}%)`
                    : isActiveStale
                      ? "تحديث النسخة المحفوظة (نسخة أحدث متاحة)"
                      : activePack
                        ? "إعادة التحميل والتحقق"
                        : "تحميل المصحف للقراءة بدون إنترنت"}
                </span>
              </button>
            </div>
          )}

          {progressPct !== null && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-secondary)]">
              <div
                className="h-full bg-[var(--accent-gold)] transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </section>

        {/* Per-Surah Audio Offline Download (gated on offline_allowed) */}
        {currentSurah && (
          <section className="space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
            <div className="flex items-center gap-2">
              <Volume2
                className="h-4 w-4 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                تنزيل صوت سورة {currentSurah.nameAr} دون إنترنت
              </h3>
            </div>
            {canDownloadCurrentAudio ? (
              <div className="space-y-2">
                <p className="text-[11px] text-[var(--text-muted)]">
                  القارئ: {activeReciter?.nameAr} — التقدير:{" "}
                  {currentSurah.ayahCount} مقطع / ملفات معتمدة
                </p>
                <button
                  type="button"
                  disabled={audioPct !== null}
                  onClick={() => void handleDownloadCurrentSurahAudio()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-gold)] disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {audioPct !== null
                      ? `جارٍ التنزيل (${audioPct}%)...`
                      : `تحميل سورة ${currentSurah.nameAr} للاستماع بدون إنترنت`}
                  </span>
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)]">
                تنزيل التلاوات الصوتية معطّل لهذا القارئ أو غير مصرّح به بعد في
                سجل الحقوق.
              </p>
            )}
          </section>
        )}

        {/* Stored Packs Manager */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-bold text-[var(--text-secondary)]">
            الحزم المحفوظة على هذا الجهاز ({packs.length + audioPacks.length})
          </h3>
          {packs.length === 0 && audioPacks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-4 text-center text-xs text-[var(--text-muted)]">
              لا توجد حزم محفوظة بعد.
            </p>
          ) : (
            <ul className="space-y-2">
              {packs.map((p) => (
                <li
                  key={p.slug}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      {p.nameAr} (v{p.cacheVersion})
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {p.ayahsCount} آية · {formatBytesMb(p.approxBytes)} ·{" "}
                      {integrityOkBySlug[p.slug]
                        ? "بصمة سليمة"
                        : "تتطلب إعادة التحقق"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteOfflineEditionPack(p.slug).then(refreshPacks)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] text-red-600"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>حذف</span>
                  </button>
                </li>
              ))}
              {audioPacks.map((a) => (
                <li
                  key={a.key}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[var(--text-primary)]">
                      تلاوة: {a.reciterNameAr} — سورة رقم {a.surahNumber}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      {a.tracksCount} ملف · {formatBytesMb(a.approxBytes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void deleteOfflineAudioPack(a.key).then(refreshPacks)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1 text-[11px] text-red-600"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>حذف</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

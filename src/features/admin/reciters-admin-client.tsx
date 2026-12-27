"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  FileArchive,
  FileAudio2,
  FolderUp,
  Pencil,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  bumpRecitationSetCacheVersionAction,
  deleteRecitationFileAction,
  finalizeRecitationAudioUploadAction,
  importRecitationTimingsAction,
  prepareRecitationAudioUploadAction,
  reorderRecitationFilesAction,
  toggleDeleteRecitationSetAction,
  toggleDeleteReciterAction,
  upsertRecitationSetAction,
  upsertReciterAction,
} from "@/features/admin/reciters-actions";
import {
  runWithConcurrency,
  uploadAudioFileWithProgress,
} from "@/lib/audio/client-upload";
import {
  buildRecitationSetCoverageReport,
  parseRecitationAudioFilename,
} from "@/lib/audio/recitation-importer";
import {
  buildStorageFileSizeExceededMessage,
  resolveAudioStorageMaxFileBytes,
} from "@/lib/audio/storage-limits";
import {
  streamExtractRecitationZip,
  validateLocalAudioMagicBytes,
} from "@/lib/audio/zip-stream";

export interface AdminReciterRow {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  styleAr: string;
  bioAr: string;
  audioBaseUrl: string;
  supportsWordSync: boolean;
  isActive: boolean;
  status: "draft" | "published" | "scheduled" | "archived";
  sortOrder: number;
  deletedAt: string | null;
}

export interface AdminRecitationSetRow {
  id: string;
  reciterId: string;
  riwayaId: string;
  editionId: string | null;
  titleAr: string;
  style: "murattal" | "mujawwad" | "muallim";
  granularity: "ayah_files" | "surah_files";
  storageProvider: "supabase" | "r2" | "bunny" | "external_cdn";
  storagePrefix: string;
  rightsSourceText: string;
  offlineAllowed: boolean;
  displayOrder: number;
  cacheVersion: number;
  status: "draft" | "published" | "scheduled" | "archived";
  deletedAt: string | null;
}

export interface AdminRecitationFileRow {
  id: string;
  setId: string;
  surahNumber: number;
  ayahNumber: number | null;
  storagePath: string;
  fileSizeBytes: number | null;
}

export function RecitersAdminClient({
  initialReciters,
  riwayatOptions,
  editionOptions,
  initialSets,
  initialFiles,
  surahAyahCounts,
  serverCoverageBySetId = {},
  maxUploadBytesByProvider,
}: {
  initialReciters: AdminReciterRow[];
  riwayatOptions: Array<{ id: string; nameAr: string }>;
  editionOptions: Array<{ id: string; nameAr: string }>;
  initialSets: AdminRecitationSetRow[];
  initialFiles: AdminRecitationFileRow[];
  surahAyahCounts: Array<{ surah: number; ayahCount: number }>;
  serverCoverageBySetId?: Record<
    string,
    { filesCount: number; completeSurahsCount: number; presentSurahs: number[] }
  >;
  maxUploadBytesByProvider?: Record<
    "supabase" | "r2" | "bunny" | "external_cdn",
    number
  >;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"reciters" | "sets" | "uploader">("reciters");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Reciter state
  const [editingReciterId, setEditingReciterId] = useState<string | null>(null);
  const [recSlug, setRecSlug] = useState("");
  const [recNameAr, setRecNameAr] = useState("");
  const [recNameEn, setRecNameEn] = useState("");
  const [recStyleAr, setRecStyleAr] = useState("مرتل");
  const [recBioAr, setRecBioAr] = useState("");
  const [recStatus, setRecStatus] = useState<
    "draft" | "published" | "archived"
  >("draft");

  // Set state
  const [editingSetId, setEditingSetId] = useState<string | null>(null);
  const [setReciterId, setSetReciterId] = useState(
    initialReciters[0]?.id ?? ""
  );
  const [setRiwayaId, setSetRiwayaId] = useState(riwayatOptions[0]?.id ?? "");
  const [setEditionId, setSetEditionId] = useState("");
  const [setTitleAr, setSetTitleAr] = useState("");
  const [setStyle, setSetStyle] = useState<"murattal" | "mujawwad" | "muallim">(
    "murattal"
  );
  const [setGranularity, setSetGranularity] = useState<
    "ayah_files" | "surah_files"
  >("ayah_files");
  const [setPrefix, setSetPrefix] = useState("");
  const [setRights, setSetRights] = useState("");
  const [setOfflineAllowed, setSetOfflineAllowed] = useState(false);
  const [setDisplayOrder, setSetDisplayOrder] = useState(0);
  const [setStatus, setSetStatus] = useState<
    "draft" | "published" | "archived"
  >("draft");

  // Uploader & coverage state
  const [selectedSetId, setSelectedSetId] = useState(initialSets[0]?.id ?? "");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [failedFileNames, setFailedFileNames] = useState<string[]>([]);
  const [zipRejectedEntries, setZipRejectedEntries] = useState<
    Array<{ name: string; reason: string }>
  >([]);
  const [extractedTimings, setExtractedTimings] = useState<
    Array<{ name: string; content: string }>
  >([]);
  const [isExtractingZip, setIsExtractingZip] = useState(false);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<Record<string, string>>(
    {}
  );
  const [timingFileId, setTimingFileId] = useState("");
  const [timingJsonText, setTimingJsonText] = useState("");

  const activeSet = initialSets.find((s) => s.id === selectedSetId) ?? null;

  const activeMaxUploadBytes = activeSet
    ? (maxUploadBytesByProvider?.[activeSet.storageProvider] ??
      resolveAudioStorageMaxFileBytes(activeSet.storageProvider))
    : resolveAudioStorageMaxFileBytes("supabase");
  const activeMaxUploadMb = Math.round(activeMaxUploadBytes / (1024 * 1024));

  const parsedPreview = useMemo(() => {
    if (!activeSet) return [];
    return pendingFiles.map((file) => {
      if (file.size > activeMaxUploadBytes) {
        return {
          file,
          parsed: {
            ok: false as const,
            reason: buildStorageFileSizeExceededMessage({
              fileSizeBytes: file.size,
              maxAllowedBytes: activeMaxUploadBytes,
              provider: activeSet.storageProvider,
            }),
          },
        };
      }
      return {
        file,
        parsed: parseRecitationAudioFilename(file.name, activeSet.granularity),
      };
    });
  }, [pendingFiles, activeSet, activeMaxUploadBytes]);

  const setFiles = useMemo(
    () => initialFiles.filter((f) => f.setId === selectedSetId),
    [initialFiles, selectedSetId]
  );

  const coverage = useMemo(() => {
    if (!activeSet) return null;
    const serverCov = serverCoverageBySetId[activeSet.id];
    if (serverCov && serverCov.filesCount > setFiles.length) {
      const presentSet = new Set(serverCov.presentSurahs);
      const missingSurahs: number[] = [];
      for (const s of surahAyahCounts) {
        if (!presentSet.has(s.surah)) missingSurahs.push(s.surah);
      }
      return {
        completeSurahsCount: serverCov.completeSurahsCount,
        missingSurahs,
        coveragePercent: Number(
          ((serverCov.completeSurahsCount / 114) * 100).toFixed(1)
        ),
      };
    }
    const countMap = new Map(
      surahAyahCounts.map((s) => [s.surah, s.ayahCount])
    );
    return buildRecitationSetCoverageReport({
      granularity: activeSet.granularity,
      surahAyahCounts: countMap,
      files: setFiles,
    });
  }, [activeSet, serverCoverageBySetId, setFiles, surahAyahCounts]);

  function handleSaveReciter(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertReciterAction({
        id: editingReciterId ?? undefined,
        slug: recSlug,
        nameAr: recNameAr,
        nameEn: recNameEn,
        styleAr: recStyleAr,
        bioAr: recBioAr,
        status: recStatus,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
      setEditingReciterId(null);
      setRecSlug("");
      setRecNameAr("");
      setRecNameEn("");
      setRecBioAr("");
      router.refresh();
    });
  }

  function handleSaveSet(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertRecitationSetAction({
        id: editingSetId ?? undefined,
        reciterId: setReciterId,
        riwayaId: setRiwayaId,
        editionId: setEditionId || null,
        titleAr: setSetTitleAr,
        style: setStyle,
        granularity: setGranularity,
        storageProvider: "supabase",
        storagePrefix: setPrefix,
        rightsSourceText: setRights,
        offlineAllowed: setOfflineAllowed,
        displayOrder: setDisplayOrder,
        status: setStatus,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
      setEditingSetId(null);
      setSetTitleAr("");
      setSetPrefix("");
      setSetRights("");
      setSetOfflineAllowed(false);
      setSetDisplayOrder(0);
      router.refresh();
    });
  }

  async function handleStreamingZipSelect(zipFile: File | null) {
    if (!zipFile || !activeSet) return;
    setFeedback(null);
    setZipRejectedEntries([]);
    setExtractedTimings([]);
    setIsExtractingZip(true);
    try {
      const result = await streamExtractRecitationZip(
        zipFile,
        activeSet.granularity
      );
      setPendingFiles(result.audioFiles);
      setZipRejectedEntries(result.rejectedEntries);
      setExtractedTimings(result.timingJsons);
      setFailedFileNames([]);
      setUploadProgress({});
      if (result.timingJsons[0]) {
        setTimingJsonText(result.timingJsons[0].content);
      }
      setFeedback({
        type: result.audioFiles.length > 0 ? "ok" : "err",
        text: `تم فحص الأرشيف بالبث المباشر: ${result.audioFiles.length} ملف صوتي صالح، ${result.timingJsons.length} ملف توقيت، ${result.rejectedEntries.length} مدخل مرفوض.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "تعذر قراءة ملف ZIP.",
      });
    } finally {
      setIsExtractingZip(false);
    }
  }

  async function handleDirectBulkUpload(onlyFailed = false) {
    if (!activeSet || parsedPreview.length === 0 || isUploadingBatch) return;
    setFeedback(null);
    const validItems = parsedPreview.filter(
      (x) =>
        x.parsed.ok && (!onlyFailed || failedFileNames.includes(x.file.name))
    );
    if (validItems.length === 0) {
      setFeedback({
        type: "err",
        text: onlyFailed
          ? "لا توجد ملفات فاشلة لإعادة المحاولة."
          : "لا توجد ملفات صوتية مطابقة لتنسيق التسمية المطلوب.",
      });
      return;
    }

    setIsUploadingBatch(true);
    let uploadedCount = 0;
    const nextFailed: string[] = [];

    try {
      await runWithConcurrency(validItems, 4, async (item) => {
        setUploadProgress((p) => ({
          ...p,
          [item.file.name]: "فحص البصمة...",
        }));
        const sizeErrMsg =
          item.file.size > activeMaxUploadBytes
            ? buildStorageFileSizeExceededMessage({
                fileSizeBytes: item.file.size,
                maxAllowedBytes: activeMaxUploadBytes,
                provider: activeSet.storageProvider,
              })
            : undefined;
        const magicCheck = await validateLocalAudioMagicBytes(
          item.file,
          activeMaxUploadBytes,
          sizeErrMsg
        );
        if (!magicCheck.valid) {
          nextFailed.push(item.file.name);
          setUploadProgress((p) => ({
            ...p,
            [item.file.name]: `مرفوض: ${magicCheck.error}`,
          }));
          return;
        }

        setUploadProgress((p) => ({
          ...p,
          [item.file.name]: "تجهيز الرابط...",
        }));
        const prep = await prepareRecitationAudioUploadAction({
          setId: activeSet.id,
          fileName: item.file.name,
          mimeType: magicCheck.mime,
          sizeBytes: item.file.size,
        });
        if (!prep.ok) {
          nextFailed.push(item.file.name);
          setUploadProgress((p) => ({
            ...p,
            [item.file.name]: `فشل: ${prep.error}`,
          }));
          return;
        }

        try {
          await uploadAudioFileWithProgress({
            file: item.file,
            mimeType: magicCheck.mime,
            uploadUrl: prep.data.uploadUrl,
            resumableEndpoint: prep.data.resumableEndpoint,
            storagePath: prep.data.storagePath,
            onProgress: (pct) =>
              setUploadProgress((p) => ({
                ...p,
                [item.file.name]: `رفع مباشر ${pct}%`,
              })),
          });
        } catch (err) {
          nextFailed.push(item.file.name);
          setUploadProgress((p) => ({
            ...p,
            [item.file.name]:
              `فشل الرفع: ${err instanceof Error ? err.message : "خطأ شبكة"}`,
          }));
          return;
        }

        const fin = await finalizeRecitationAudioUploadAction({
          setId: activeSet.id,
          surahNumber: prep.data.surahNumber,
          ayahNumber: prep.data.ayahNumber,
          storagePath: prep.data.storagePath,
          sizeBytes: item.file.size,
        });
        if (!fin.ok) {
          nextFailed.push(item.file.name);
          setUploadProgress((p) => ({
            ...p,
            [item.file.name]: `رفض: ${fin.error}`,
          }));
          return;
        }

        uploadedCount++;
        setUploadProgress((p) => ({ ...p, [item.file.name]: "مكتمل ✓" }));
      });
    } finally {
      setIsUploadingBatch(false);
    }

    setFailedFileNames(nextFailed);
    setFeedback({
      type: uploadedCount > 0 ? "ok" : "err",
      text: `تم رفع واعتماد ${uploadedCount} من أصل ${validItems.length} ملفاً صوتياً${
        nextFailed.length > 0
          ? ` (${nextFailed.length} فاشل قابل لإعادة المحاولة)`
          : ""
      }.`,
    });
    router.refresh();
  }

  function handleMoveFile(fileIndex: number, direction: -1 | 1) {
    if (!activeSet) return;
    const swapIndex = fileIndex + direction;
    if (swapIndex < 0 || swapIndex >= setFiles.length) return;
    const nextOrder = setFiles.map((f) => f.id);
    const tmp = nextOrder[fileIndex]!;
    nextOrder[fileIndex] = nextOrder[swapIndex]!;
    nextOrder[swapIndex] = tmp;

    startTransition(async () => {
      const res = await reorderRecitationFilesAction({
        setId: activeSet.id,
        orderedIds: nextOrder.slice(0, 200),
      });
      setFeedback({
        type: res.ok ? "ok" : "err",
        text: res.ok ? res.message : res.error,
      });
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          إدارة القراء ومجموعات التلاوة والرفع الصوتي
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          تُرفع الملفات الصوتية مباشرةً من المتصفح إلى التخزين الآمن دون المرور
          بخادم التطبيق، ولا يُنشر أي مصحف مرتل إلا بعد تعبئة حقل الحقوق والمصدر.
        </p>
      </header>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
              : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        {(
          [
            { id: "reciters", label: "القراء" },
            { id: "sets", label: "مجموعات التلاوة والحقوق" },
            { id: "uploader", label: "الرفع المباشر والتوقيت والتغطية" },
          ] as const
        ).map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === tItem.id
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {tab === "reciters" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveReciter}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            <input
              type="text"
              required
              dir="ltr"
              placeholder="slug (e.g. al-husary-warsh)"
              value={recSlug}
              onChange={(e) => setRecSlug(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="اسم القارئ بالعربية"
              value={recNameAr}
              onChange={(e) => setRecNameAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              dir="ltr"
              placeholder="English Name"
              value={recNameEn}
              onChange={(e) => setRecNameEn(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="النوع (مرتل / مجود)"
              value={recStyleAr}
              onChange={(e) => setRecStyleAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <select
              value={recStatus}
              onChange={(e) =>
                setRecStatus(
                  e.target.value as "draft" | "published" | "archived"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="draft">مسودة (مخفي)</option>
              <option value="published">منشور</option>
              <option value="archived">مؤرشف</option>
            </select>
            <input
              type="text"
              placeholder="نبذة مختصرة"
              value={recBioAr}
              onChange={(e) => setRecBioAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] sm:col-span-2 lg:col-span-3"
            >
              {editingReciterId ? "تحديث القارئ" : "إضافة قارئ جديد"}
            </button>
          </form>

          <div className="space-y-2.5">
            {initialReciters.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-display text-base font-bold">
                      {r.nameAr}
                    </span>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      {r.slug}
                    </span>
                    <span className="rounded-full border border-[var(--border-gold)] px-2 py-0.5 text-[11px]">
                      {r.status === "published" ? "منشور" : "مسودة"}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)]">
                    {r.styleAr}{" "}
                    {r.supportsWordSync ? "· مزامنة كلمات متاحة" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReciterId(r.id);
                      setRecSlug(r.slug);
                      setRecNameAr(r.nameAr);
                      setRecNameEn(r.nameEn);
                      setRecStyleAr(r.styleAr);
                      setRecBioAr(r.bioAr);
                      setRecStatus(
                        r.status === "scheduled" ? "draft" : r.status
                      );
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                  >
                    <Pencil className="h-3 w-3" />
                    <span>تعديل</span>
                  </button>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await toggleDeleteReciterAction(
                          r.id,
                          Boolean(r.deletedAt)
                        );
                        setFeedback({
                          type: res.ok ? "ok" : "err",
                          text: res.ok ? res.message : res.error,
                        });
                        router.refresh();
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                  >
                    {r.deletedAt ? (
                      <>
                        <RotateCcw className="h-3 w-3" />
                        <span>استعادة</span>
                      </>
                    ) : (
                      <>
                        <Trash2 className="h-3 w-3 text-red-600" />
                        <span>حذف</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "sets" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSet}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            <select
              required
              value={setReciterId}
              onChange={(e) => setSetReciterId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              {initialReciters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameAr}
                </option>
              ))}
            </select>
            <select
              required
              value={setRiwayaId}
              onChange={(e) => setSetRiwayaId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              {riwayatOptions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameAr}
                </option>
              ))}
            </select>
            <select
              value={setEditionId}
              onChange={(e) => setSetEditionId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="">طبعة اختيارية</option>
              {editionOptions.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nameAr}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              placeholder="عنوان المجموعة (مثال: المصحف المرتل برواية ورش)"
              value={setTitleAr}
              onChange={(e) => setSetTitleAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <select
              value={setStyle}
              onChange={(e) =>
                setSetStyle(
                  e.target.value as "murattal" | "mujawwad" | "muallim"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="murattal">مرتل</option>
              <option value="mujawwad">مجود</option>
              <option value="muallim">معلم</option>
            </select>
            <select
              value={setGranularity}
              onChange={(e) =>
                setSetGranularity(
                  e.target.value as "ayah_files" | "surah_files"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="ayah_files">ملفات آيات (SSSAAA.mp3)</option>
              <option value="surah_files">ملفات سور كاملة (SSS.mp3)</option>
            </select>
            <input
              type="text"
              required
              dir="ltr"
              placeholder="storage prefix (e.g. warsh/husary-murattal)"
              value={setPrefix}
              onChange={(e) => setSetPrefix(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <select
              value={setStatus}
              onChange={(e) =>
                setSetStatus(
                  e.target.value as "draft" | "published" | "archived"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="draft">مسودة</option>
              <option value="published">منشور (يلزم تعبئة الحقوق)</option>
              <option value="archived">مؤرشف</option>
            </select>
            <input
              type="text"
              placeholder="الحقوق والمصدر الصوتي (إلزامي قبل النشر)"
              value={setRights}
              onChange={(e) => setSetRights(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-3">
              <input
                type="number"
                min={0}
                placeholder="الترتيب"
                value={setDisplayOrder}
                onChange={(e) => setSetDisplayOrder(Number(e.target.value))}
                className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={setOfflineAllowed}
                  onChange={(e) => setSetOfflineAllowed(e.target.checked)}
                />
                <span>
                  السماح بتحميل السور دون إنترنت (`offline_allowed` — يُفعّل فقط
                  بعد تأكيد حقوق التوزيع)
                </span>
              </label>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] sm:col-span-2 lg:col-span-3"
            >
              {editingSetId ? "تحديث المجموعة" : "إنشاء مجموعة تلاوة"}
            </button>
          </form>

          {initialSets.length === 0 ? (
            <EmptyState
              title="لا توجد مجموعات تلاوة مخصصة بعد"
              description="أضف مجموعة تلاوة مرتبطة بالقارئ والرواية لرفع التسجيلات الصوتية."
            />
          ) : (
            <div className="space-y-2.5">
              {initialSets.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
                >
                  <div>
                    <h3 className="font-display text-sm font-bold">
                      {s.titleAr}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      النمط: {s.style} · الملفات:{" "}
                      {s.granularity === "ayah_files" ? "لكل آية" : "لكل سورة"}{" "}
                      · الحالة: {s.status} · تحميل أوفلاين:{" "}
                      {s.offlineAllowed ? "مصرّح" : "معطّل افتراضياً"} · كاش: v
                      {s.cacheVersion}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      الحقوق: {s.rightsSourceText || "غير محددة بعد"}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await bumpRecitationSetCacheVersionAction(
                            s.id
                          );
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          router.refresh();
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                    >
                      +١ الكاش
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingSetId(s.id);
                        setSetReciterId(s.reciterId);
                        setSetRiwayaId(s.riwayaId);
                        setSetEditionId(s.editionId ?? "");
                        setSetTitleAr(s.titleAr);
                        setSetStyle(s.style);
                        setSetGranularity(s.granularity);
                        setSetPrefix(s.storagePrefix);
                        setSetRights(s.rightsSourceText);
                        setSetOfflineAllowed(s.offlineAllowed);
                        setSetDisplayOrder(s.displayOrder);
                        setSetStatus(
                          s.status === "scheduled" ? "draft" : s.status
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await toggleDeleteRecitationSetAction(
                            s.id,
                            Boolean(s.deletedAt)
                          );
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          router.refresh();
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs"
                    >
                      {s.deletedAt ? (
                        <>
                          <RotateCcw className="h-3 w-3" />
                          <span>استعادة</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-3 w-3 text-red-600" />
                          <span>حذف</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "uploader" && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            <strong>تنبيه سياسة الروابط فقط:</strong> للحفاظ على تكلفة التخزين
            والباندويث عند الحد الأدنى، يُفضَّل استخدام روابط CDN خارجية أو
            Cloudflare R2 / Bunny / SoundCloud بدلاً من رفع ملفات صوتية كبيرة إلى
            حاوية Supabase المجانية. تبقى البيانات والتغطية الحالية محفوظة
            بالكامل.
          </div>
          <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
            <select
              value={selectedSetId}
              onChange={(e) => setSelectedSetId(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="">اختر مجموعة تلاوة للرفع</option>
              {initialSets.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.titleAr} ({s.granularity === "ayah_files" ? "آيات" : "سور"}
                  )
                </option>
              ))}
            </select>

            {activeSet && (
              <>
                <div className="rounded-xl border border-[var(--border-gold)]/45 bg-[var(--bg-primary)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                  الحد الأقصى لحجم الملف المفرد لمزود التخزين الحالي (
                  <strong className="text-[var(--text-primary)]">
                    {activeSet.storageProvider}
                  </strong>
                  ):{" "}
                  <strong className="text-[var(--accent-gold)]">
                    {activeMaxUploadMb} ميجابايت
                  </strong>{" "}
                  (سقف الخطة المجانية في Supabase هو ٥٠ ميجابايت؛ للتسجيلات
                  الكبيرة ارفع عبر خطة Pro مع ضبط{" "}
                  <span dir="ltr" className="font-mono">
                    SUPABASE_STORAGE_MAX_FILE_SIZE_MB
                  </span>{" "}
                  أو بدّل إلى Cloudflare R2 / Bunny Storage).
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-gold)] bg-[var(--bg-primary)] p-5 text-center">
                    <FolderUp className="mb-2 h-6 w-6 text-[var(--accent-gold)]" />
                    <span className="text-xs font-semibold">
                      اختيار مجلد كامل (المسار الأساسي)
                    </span>
                    <span className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {activeSet.granularity === "ayah_files"
                        ? "تسمية SSSAAA.mp3 (مثل 001001.mp3)"
                        : "تسمية SSS.mp3 (مثل 001.mp3)"}
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="audio/*"
                      {...({
                        webkitdirectory: "",
                        directory: "",
                      } as Record<string, string>)}
                      onChange={(e) => {
                        setZipRejectedEntries([]);
                        setFailedFileNames([]);
                        setUploadProgress({});
                        setPendingFiles(Array.from(e.target.files ?? []));
                      }}
                      className="sr-only"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-primary)] p-5 text-center">
                    <FileAudio2 className="mb-2 h-6 w-6 text-[var(--accent-gold)]" />
                    <span className="text-xs font-semibold">
                      اختيار ملفات صوتية متعددة
                    </span>
                    <span className="mt-1 text-[11px] text-[var(--text-muted)]">
                      رفع متوازٍ ومستأنف للملفات الكبيرة (TUS)
                    </span>
                    <input
                      type="file"
                      multiple
                      accept="audio/*"
                      onChange={(e) => {
                        setZipRejectedEntries([]);
                        setFailedFileNames([]);
                        setUploadProgress({});
                        setPendingFiles(Array.from(e.target.files ?? []));
                      }}
                      className="sr-only"
                    />
                  </label>

                  <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-primary)] p-5 text-center">
                    <FileArchive className="mb-2 h-6 w-6 text-[var(--accent-gold)]" />
                    <span className="text-xs font-semibold">
                      {isExtractingZip
                        ? "جاري فك الأرشيف بالبث..."
                        : "أرشيف ZIP متدفق (مسار ثانوي)"}
                    </span>
                    <span className="mt-1 text-[11px] text-[var(--text-muted)]">
                      حد أقصى ٥٠٠ ميجابايت · فحص المسارات والبصمة
                    </span>
                    <input
                      type="file"
                      accept=".zip,application/zip"
                      disabled={isExtractingZip || isUploadingBatch}
                      onChange={(e) =>
                        void handleStreamingZipSelect(
                          e.target.files?.[0] ?? null
                        )
                      }
                      className="sr-only"
                    />
                  </label>
                </div>

                {zipRejectedEntries.length > 0 && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300">
                    <p className="font-bold">
                      مدخلات مرفوضة من الأرشيف ({zipRejectedEntries.length}):
                    </p>
                    <ul className="mt-1 max-h-28 space-y-0.5 overflow-y-auto">
                      {zipRejectedEntries.slice(0, 30).map((rej, idx) => (
                        <li key={`${rej.name}-${idx}`}>
                          <span dir="ltr" className="font-mono">
                            {rej.name}
                          </span>
                          : {rej.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {extractedTimings.length > 0 && (
                  <div className="rounded-xl border border-[var(--border-gold)]/40 bg-[var(--bg-primary)] p-3 text-xs">
                    تم العثور على {extractedTimings.length} ملف توقيت JSON داخل
                    الأرشيف ({extractedTimings[0]?.name}) وتجهيزه للربط بالأسفل.
                  </div>
                )}

                {parsedPreview.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold">
                        معاينة التسمية والمسار قبل الرفع (Dry-Run ·{" "}
                        {parsedPreview.filter((p) => p.parsed.ok).length} صالح
                        من {parsedPreview.length})
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {failedFileNames.length > 0 && (
                          <button
                            type="button"
                            disabled={isUploadingBatch}
                            onClick={() => void handleDirectBulkUpload(true)}
                            className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>
                              إعادة محاولة الفاشلة ({failedFileNames.length})
                            </span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isUploadingBatch}
                          onClick={() => void handleDirectBulkUpload(false)}
                          className="rounded-xl bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
                        >
                          {isUploadingBatch
                            ? "جاري الرفع المتوازي..."
                            : "بدء الرفع المباشر للملفات الصالحة"}
                        </button>
                      </div>
                    </div>
                    <div className="max-h-48 space-y-1 overflow-y-auto text-xs">
                      {parsedPreview.map(({ file, parsed }) => (
                        <div
                          key={`${file.name}-${file.size}`}
                          className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 py-1"
                        >
                          <span dir="ltr" className="font-mono">
                            {file.name}
                          </span>
                          <span>
                            {parsed.ok
                              ? `سورة ${parsed.surahNumber}${parsed.ayahNumber ? ` : آية ${parsed.ayahNumber}` : " (كاملة)"}`
                              : parsed.reason}
                          </span>
                          <span className="text-[11px] text-[var(--accent-gold)]">
                            {uploadProgress[file.name] ??
                              (parsed.ok ? "جاهز" : "مرفوض")}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {coverage && (
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4 text-xs">
                    <h3 className="font-bold">
                      تقرير التغطية: {coverage.completeSurahsCount} / ١١٤ سورة
                      مكتملة ({coverage.coveragePercent}%) · إجمالي الملفات:{" "}
                      {serverCoverageBySetId[activeSet.id]?.filesCount ??
                        setFiles.length}
                    </h3>
                    <p className="mt-1 text-[var(--text-muted)]">
                      السور المفقودة ({coverage.missingSurahs.length}):{" "}
                      {coverage.missingSurahs.slice(0, 20).join("، ") ||
                        "لا يوجد"}
                      {coverage.missingSurahs.length > 20 ? "…" : ""}
                    </p>
                  </div>
                )}

                {setFiles.length > 0 && (
                  <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <h3 className="flex items-center gap-1.5 text-xs font-bold">
                      <FileAudio2 className="h-4 w-4 text-[var(--accent-gold)]" />
                      <span>الملفات المرفوعة ({setFiles.length})</span>
                    </h3>
                    <div className="max-h-56 space-y-1 overflow-y-auto text-xs">
                      {setFiles.map((f, idx) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 py-1.5"
                        >
                          <span>
                            سورة {f.surahNumber}
                            {f.ayahNumber ? ` · آية ${f.ayahNumber}` : ""}
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              disabled={isPending || idx === 0}
                              onClick={() => handleMoveFile(idx, -1)}
                              aria-label="تحريك لأعلى"
                              className="rounded border border-[var(--border-subtle)] p-1 text-[var(--text-muted)] disabled:opacity-30"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={
                                isPending || idx === setFiles.length - 1
                              }
                              onClick={() => handleMoveFile(idx, 1)}
                              aria-label="تحريك لأسفل"
                              className="rounded border border-[var(--border-subtle)] p-1 text-[var(--text-muted)] disabled:opacity-30"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setTimingFileId(f.id)}
                              className="rounded border border-[var(--border-gold)] px-2 py-0.5 text-[11px] text-[var(--accent-gold)]"
                            >
                              ربط توقيت
                            </button>
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                startTransition(async () => {
                                  const res = await deleteRecitationFileAction(
                                    f.id
                                  );
                                  setFeedback({
                                    type: res.ok ? "ok" : "err",
                                    text: res.ok ? res.message : res.error,
                                  });
                                  router.refresh();
                                })
                              }
                              className="rounded border border-red-500/30 px-2 py-0.5 text-[11px] text-red-600"
                            >
                              حذف
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {timingFileId && (
                      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                        <label className="block text-xs font-semibold">
                          توقيت الآيات JSON للملف المحدد (`[
                          {'{"ayah":1,"start_ms":0,"end_ms":4200}'}]`):
                        </label>
                        <textarea
                          rows={3}
                          dir="ltr"
                          value={timingJsonText}
                          onChange={(e) => setTimingJsonText(e.target.value)}
                          className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 font-mono text-xs"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            startTransition(async () => {
                              const res = await importRecitationTimingsAction({
                                fileId: timingFileId,
                                timingsJson: timingJsonText,
                              });
                              setFeedback({
                                type: res.ok ? "ok" : "err",
                                text: res.ok ? res.message : res.error,
                              });
                              if (res.ok) setTimingFileId("");
                            })
                          }
                          className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                        >
                          حفظ التوقيتات
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

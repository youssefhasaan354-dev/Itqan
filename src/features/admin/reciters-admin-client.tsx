"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { FileAudio2, FolderUp, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  deleteRecitationFileAction,
  finalizeRecitationAudioUploadAction,
  importRecitationTimingsAction,
  prepareRecitationAudioUploadAction,
  toggleDeleteReciterAction,
  upsertRecitationSetAction,
  upsertReciterAction,
} from "@/features/admin/reciters-actions";
import {
  buildRecitationSetCoverageReport,
  parseRecitationAudioFilename,
} from "@/lib/audio/recitation-importer";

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
}: {
  initialReciters: AdminReciterRow[];
  riwayatOptions: Array<{ id: string; nameAr: string }>;
  editionOptions: Array<{ id: string; nameAr: string }>;
  initialSets: AdminRecitationSetRow[];
  initialFiles: AdminRecitationFileRow[];
  surahAyahCounts: Array<{ surah: number; ayahCount: number }>;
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
  const [setStatus, setSetStatus] = useState<
    "draft" | "published" | "archived"
  >("draft");

  // Uploader & coverage state
  const [selectedSetId, setSelectedSetId] = useState(initialSets[0]?.id ?? "");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploadProgress, setUploadProgress] = useState<Record<string, string>>(
    {}
  );
  const [timingFileId, setTimingFileId] = useState("");
  const [timingJsonText, setTimingJsonText] = useState("");

  const activeSet = initialSets.find((s) => s.id === selectedSetId) ?? null;

  const parsedPreview = useMemo(() => {
    if (!activeSet) return [];
    return pendingFiles.map((file) => ({
      file,
      parsed: parseRecitationAudioFilename(file.name, activeSet.granularity),
    }));
  }, [pendingFiles, activeSet]);

  const setFiles = useMemo(
    () => initialFiles.filter((f) => f.setId === selectedSetId),
    [initialFiles, selectedSetId]
  );

  const coverage = useMemo(() => {
    if (!activeSet) return null;
    const countMap = new Map(
      surahAyahCounts.map((s) => [s.surah, s.ayahCount])
    );
    return buildRecitationSetCoverageReport({
      granularity: activeSet.granularity,
      surahAyahCounts: countMap,
      files: setFiles,
    });
  }, [activeSet, setFiles, surahAyahCounts]);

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
      router.refresh();
    });
  }

  async function handleDirectBulkUpload() {
    if (!activeSet || parsedPreview.length === 0) return;
    setFeedback(null);
    const validItems = parsedPreview.filter((x) => x.parsed.ok);
    if (validItems.length === 0) {
      setFeedback({
        type: "err",
        text: "لا توجد ملفات صوتية مطابقة لتنسيق التسمية المطلوب.",
      });
      return;
    }

    let uploadedCount = 0;
    for (const item of validItems) {
      if (!item.parsed.ok) continue;
      setUploadProgress((p) => ({ ...p, [item.file.name]: "تجهيز الرابط..." }));
      const prep = await prepareRecitationAudioUploadAction({
        setId: activeSet.id,
        fileName: item.file.name,
        mimeType: item.file.type || "audio/mpeg",
        sizeBytes: item.file.size,
      });
      if (!prep.ok) {
        setUploadProgress((p) => ({
          ...p,
          [item.file.name]: `فشل: ${prep.error}`,
        }));
        continue;
      }

      setUploadProgress((p) => ({ ...p, [item.file.name]: "رفع مباشر..." }));
      const putRes = await fetch(prep.data.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": item.file.type || "audio/mpeg" },
        body: item.file,
      });
      if (!putRes.ok) {
        setUploadProgress((p) => ({
          ...p,
          [item.file.name]: `فشل الرفع (${putRes.status})`,
        }));
        continue;
      }

      const fin = await finalizeRecitationAudioUploadAction({
        setId: activeSet.id,
        surahNumber: prep.data.surahNumber,
        ayahNumber: prep.data.ayahNumber,
        storagePath: prep.data.storagePath,
        sizeBytes: item.file.size,
      });
      if (!fin.ok) {
        setUploadProgress((p) => ({
          ...p,
          [item.file.name]: `رفض: ${fin.error}`,
        }));
        continue;
      }

      uploadedCount++;
      setUploadProgress((p) => ({ ...p, [item.file.name]: "مكتمل ✓" }));
    }

    setFeedback({
      type: uploadedCount > 0 ? "ok" : "err",
      text: `تم رفع واعتماد ${uploadedCount} من أصل ${validItems.length} ملفاً صوتياً.`,
    });
    router.refresh();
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
                      · الحالة: {s.status}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      الحقوق: {s.rightsSourceText || "غير محددة بعد"}
                    </p>
                  </div>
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
                      setSetStatus(
                        s.status === "scheduled" ? "draft" : s.status
                      );
                    }}
                    className="rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                  >
                    تعديل
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "uploader" && (
        <div className="space-y-6">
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
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--border-gold)] bg-[var(--bg-primary)] p-6 text-center">
                  <FolderUp className="mb-2 h-6 w-6 text-[var(--accent-gold)]" />
                  <span className="text-xs font-semibold">
                    اختر ملفات صوتية (
                    {activeSet.granularity === "ayah_files"
                      ? "تسمية SSSAAA.mp3 مثل 001001.mp3"
                      : "تسمية SSS.mp3 مثل 001.mp3"}
                    )
                  </span>
                  <input
                    type="file"
                    multiple
                    accept="audio/*"
                    onChange={(e) =>
                      setPendingFiles(Array.from(e.target.files ?? []))
                    }
                    className="sr-only"
                  />
                </label>

                {parsedPreview.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold">
                        معاينة التسمية والمسار قبل الرفع (Dry-Run)
                      </h3>
                      <button
                        type="button"
                        onClick={() => void handleDirectBulkUpload()}
                        className="rounded-xl bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                      >
                        بدء الرفع المباشر للملفات الصالحة
                      </button>
                    </div>
                    <div className="max-h-48 space-y-1 overflow-y-auto text-xs">
                      {parsedPreview.map(({ file, parsed }) => (
                        <div
                          key={file.name}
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
                      مكتملة ({coverage.coveragePercent}%)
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
                      {setFiles.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between border-b border-[var(--border-subtle)]/50 py-1.5"
                        >
                          <span>
                            سورة {f.surahNumber}
                            {f.ayahNumber ? ` · آية ${f.ayahNumber}` : ""}
                          </span>
                          <div className="flex gap-2">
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

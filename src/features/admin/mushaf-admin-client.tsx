"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  CheckCircle2,
  Download,
  FileCheck2,
  History,
  Pencil,
  Printer,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  bumpEditionCacheVersionAction,
  commitImportEditionAction,
  dryRunImportEditionAction,
  rollbackEditionImportAction,
  setPublishUnclearedBooksInProdAction,
  setRiwayaApprovalAction,
  toggleDeleteEditionAction,
  toggleDeleteRiwayaAction,
  toggleStudyBookPublishedAction,
  upsertMushafEditionAction,
  upsertRiwayaAction,
  verifyAndPublishEditionAction,
} from "@/features/admin/mushaf-actions";
import { PROD_UNCLEARED_CONFIRM_PHRASE } from "@/lib/quran/rights-gate";
import { toCatalogRiwayaSlug } from "@/lib/quran/riwaya-slugs";
import {
  generateEditionCsvTemplate,
  generateEditionJsonTemplate,
  type EditionImportValidationSummary,
} from "@/lib/quran/edition-templates";

export interface AdminRiwayaRow {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  imamAr: string;
  rawiAr: string;
  ayahCountSystem: string;
  descriptionAr: string;
  status: "draft" | "published" | "scheduled" | "archived";
  sortOrder: number;
  deletedAt: string | null;
}

export interface AdminEditionRow {
  id: string;
  riwayaId: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  publisherSource: string;
  licenseText: string;
  layoutSource: string;
  pagesCount: number;
  linesPerPage: number;
  expectedAyahCount: number;
  scriptFontAsset: string;
  fontStoragePath: string | null;
  fontUrl: string | null;
  fontLicenseText: string;
  sampleVerifiedNote: string;
  isDefault: boolean;
  displayOrder: number;
  cacheVersion: number;
  status: "draft" | "verified" | "published";
  verifiedBy: string;
  verifiedAt: string | null;
  manifestChecksum: string | null;
  currentImportVersion: number;
  deletedAt: string | null;
}

export interface AdminEditionImportRow {
  id: string;
  editionId: string;
  versionNumber: number;
  ayahCount: number;
  manifestChecksum: string;
  notesAr: string;
  createdAt: string;
}

function downloadTextFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export interface AdminStudyBookRow {
  id: string;
  kind: string;
  titleAr: string;
  authorAr: string;
  publisherAr: string;
  editionText: string;
  versionText: string;
  sourceUrl: string;
  rightsStatus:
    "cleared" | "owner_decision_permission_pending" | "unknown" | "restricted";
  cacheVersion: number;
  isPublished: boolean;
  sortOrder: number;
}

export function MushafAdminClient({
  initialRiwayat,
  initialEditions,
  initialImports,
  initialStudyBooks = [],
  initialPublishUnclearedInProd = false,
}: {
  initialRiwayat: AdminRiwayaRow[];
  initialEditions: AdminEditionRow[];
  initialImports: AdminEditionImportRow[];
  initialStudyBooks?: AdminStudyBookRow[];
  initialPublishUnclearedInProd?: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<
    "riwayat" | "editions" | "books" | "importer" | "readiness"
  >("riwayat");
  const [studyBooks, setStudyBooks] =
    useState<AdminStudyBookRow[]>(initialStudyBooks);
  const [publishUnclearedInProd, setPublishUnclearedInProd] = useState(
    initialPublishUnclearedInProd
  );
  const [prodConfirmText, setProdConfirmText] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  // Riwaya Form State
  const [editingRiwayaId, setEditingRiwayaId] = useState<string | null>(null);
  const [rSlug, setRSlug] = useState("");
  const [rNameAr, setRNameAr] = useState("");
  const [rNameEn, setRNameEn] = useState("");
  const [rImamAr, setRImamAr] = useState("");
  const [rRawiAr, setRRawiAr] = useState("");
  const [rCountSystem, setRCountSystem] = useState("الكوفي");
  const [rStatus, setRStatus] = useState<"draft" | "published" | "archived">(
    "draft"
  );
  const [rSortOrder, setRSortOrder] = useState(1);

  // Edition Form State
  const [editingEditionId, setEditingEditionId] = useState<string | null>(null);
  const [eRiwayaId, setERiwayaId] = useState(initialRiwayat[0]?.id ?? "");
  const [eSlug, setESlug] = useState("");
  const [eNameAr, setENameAr] = useState("");
  const [ePublisher, setEPublisher] = useState("");
  const [eLayoutSource, setELayoutSource] = useState("");
  const [eLicense, setELicense] = useState("");
  const [ePagesCount, setEPagesCount] = useState(604);
  const [eLinesPerPage, setELinesPerPage] = useState(15);
  const [eExpectedAyahs, setEExpectedAyahs] = useState(6236);
  const [eFont, setEFont] = useState<
    "uthmanic-hafs" | "ibm-arabic" | "custom-font"
  >("uthmanic-hafs");
  const [eFontLicense, setEFontLicense] = useState("");
  const [eIsDefault, setEIsDefault] = useState(false);
  const [eDisplayOrder, setEDisplayOrder] = useState(0);
  const [reviewerByEdition, setReviewerByEdition] = useState<
    Record<string, string>
  >({});
  const [sampleNoteByEdition, setSampleNoteByEdition] = useState<
    Record<string, string>
  >({});
  const [fontLicenseUploadByEdition, setFontLicenseUploadByEdition] = useState<
    Record<string, string>
  >({});
  const [uploadingFontForId, setUploadingFontForId] = useState<string | null>(
    null
  );

  // Importer State
  const [impEditionId, setImpEditionId] = useState(
    initialEditions[0]?.id ?? ""
  );
  const [impFormat, setImpFormat] = useState<"json" | "csv">("json");
  const [impContent, setImpContent] = useState("");
  const [impNotes, setImpNotes] = useState("");
  const [dryRunResult, setDryRunResult] =
    useState<EditionImportValidationSummary | null>(null);

  function loadRiwayaForEdit(r: AdminRiwayaRow) {
    setEditingRiwayaId(r.id);
    setRSlug(r.slug);
    setRNameAr(r.nameAr);
    setRNameEn(r.nameEn);
    setRImamAr(r.imamAr);
    setRRawiAr(r.rawiAr);
    setRCountSystem(r.ayahCountSystem);
    setRStatus(r.status === "scheduled" ? "draft" : r.status);
    setRSortOrder(r.sortOrder);
  }

  function resetRiwayaForm() {
    setEditingRiwayaId(null);
    setRSlug("");
    setRNameAr("");
    setRNameEn("");
    setRImamAr("");
    setRRawiAr("");
    setRCountSystem("الكوفي");
    setRStatus("draft");
    setRSortOrder(initialRiwayat.length + 1);
  }

  function handleSaveRiwaya(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertRiwayaAction({
        id: editingRiwayaId ?? undefined,
        slug: rSlug,
        nameAr: rNameAr,
        nameEn: rNameEn,
        imamAr: rImamAr,
        rawiAr: rRawiAr,
        ayahCountSystem: rCountSystem,
        status: rStatus,
        sortOrder: rSortOrder,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
      resetRiwayaForm();
      router.refresh();
    });
  }

  function handleSaveEdition(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    startTransition(async () => {
      const res = await upsertMushafEditionAction({
        id: editingEditionId ?? undefined,
        riwayaId: eRiwayaId,
        slug: eSlug,
        nameAr: eNameAr,
        publisherSource: ePublisher,
        layoutSource: eLayoutSource,
        licenseText: eLicense,
        pagesCount: ePagesCount,
        linesPerPage: eLinesPerPage,
        expectedAyahCount: eExpectedAyahs,
        scriptFontAsset: eFont,
        fontLicenseText: eFontLicense,
        isDefault: eIsDefault,
        displayOrder: eDisplayOrder,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
      setEditingEditionId(null);
      setESlug("");
      setENameAr("");
      setEPublisher("");
      setELayoutSource("");
      setEFontLicense("");
      setEIsDefault(false);
      setEDisplayOrder(0);
      router.refresh();
    });
  }

  async function handleEditionFontUpload(
    editionId: string,
    file: File | undefined
  ) {
    if (!file) return;
    const license = (fontLicenseUploadByEdition[editionId] ?? "").trim();
    if (license.length < 5) {
      setFeedback({
        type: "err",
        text: "أدخل نص ترخيص الخط ومصدره (٥ أحرف فأكثر) قبل رفع ملف WOFF2.",
      });
      return;
    }
    setUploadingFontForId(editionId);
    setFeedback(null);
    try {
      const fd = new FormData();
      fd.append("editionId", editionId);
      fd.append("fontLicenseText", license);
      fd.append("file", file);
      const res = await fetch("/api/admin/mushaf-font", {
        method: "POST",
        body: fd,
      });
      const json = (await res.json()) as { error?: string; publicUrl?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          text: json.error ?? "تعذر رفع خط الطبعة.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text: "تم رفع خط WOFF2 والتحقق من بصمته. عاين العينة أدناه ثم اعتمد الطبعة.",
      });
      router.refresh();
    } finally {
      setUploadingFontForId(null);
    }
  }

  function handleDryRun() {
    if (!impEditionId) {
      setFeedback({ type: "err", text: "يرجى اختيار طبعة مصحف أولاً." });
      return;
    }
    setFeedback(null);
    startTransition(async () => {
      const res = await dryRunImportEditionAction({
        editionId: impEditionId,
        format: impFormat,
        content: impContent,
        notesAr: impNotes,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setDryRunResult(res.data);
      setFeedback({
        type: res.data.valid ? "ok" : "err",
        text: res.message,
      });
    });
  }

  function handleCommitImport() {
    if (!impEditionId) return;
    setFeedback(null);
    startTransition(async () => {
      const res = await commitImportEditionAction({
        editionId: impEditionId,
        format: impFormat,
        content: impContent,
        notesAr: impNotes,
      });
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setFeedback({ type: "ok", text: res.message });
      setImpContent("");
      setDryRunResult(null);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          إدارة الروايات والمصاحف واستيراد النصوص
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          جميع الروايات والطبعات المستوردة تبدأ بحالة مسودة ولا تُنشر تلقائياً؛
          يلزم توثيق الطبعة الورقية (`layout_source`) ومراجعة بشرية مسجَّلة قبل
          الإتاحة في المصحف العام. نص حفص الافتراضي في الجداول الأساسية محمي ولا
          يُمسّ.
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
            { id: "riwayat", label: "الروايات (١٤ قراءة)" },
            { id: "editions", label: "طبعات المصاحف والاعتماد البشري" },
            {
              id: "books",
              label: `كتب التفسير والدراسة (${studyBooks.filter((b) => b.isPublished).length}/${studyBooks.length})`,
            },
            { id: "importer", label: "مستورد النصوص والتراجع (Dry-Run)" },
            { id: "readiness", label: "لوحة الجاهزية والتغطية" },
          ] as const
        ).map((tItem) => (
          <button
            key={tItem.id}
            type="button"
            onClick={() => setTab(tItem.id)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
              tab === tItem.id
                ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            {tItem.label}
          </button>
        ))}
      </div>

      {tab === "riwayat" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveRiwaya}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 sm:grid-cols-2 lg:grid-cols-4"
          >
            <input
              type="text"
              required
              dir="ltr"
              placeholder="slug (e.g. warsh-an-nafi)"
              value={rSlug}
              onChange={(e) => setRSlug(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="الاسم بالعربية"
              value={rNameAr}
              onChange={(e) => setRNameAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              dir="ltr"
              placeholder="English Name"
              value={rNameEn}
              onChange={(e) => setRNameEn(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="الإمام"
              value={rImamAr}
              onChange={(e) => setRImamAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="الراوي"
              value={rRawiAr}
              onChange={(e) => setRRawiAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="نظام عدّ الآيات (الكوفي / المدني...)"
              value={rCountSystem}
              onChange={(e) => setRCountSystem(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <select
              value={rStatus}
              onChange={(e) =>
                setRStatus(e.target.value as "draft" | "published" | "archived")
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="draft">مسودة (مخفي)</option>
              <option value="published">منشور</option>
              <option value="archived">مؤرشف</option>
            </select>
            <div className="flex gap-2">
              <input
                type="number"
                value={rSortOrder}
                onChange={(e) => setRSortOrder(Number(e.target.value))}
                className="w-20 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={isPending}
                className="flex-1 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                {editingRiwayaId ? "تحديث" : "إضافة"}
              </button>
              {editingRiwayaId && (
                <button
                  type="button"
                  onClick={resetRiwayaForm}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                >
                  إلغاء
                </button>
              )}
            </div>
          </form>

          <div className="space-y-2.5">
            {initialRiwayat.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-base font-bold text-[var(--text-primary)]">
                      {r.nameAr}
                    </span>
                    <span className="font-mono text-xs text-[var(--text-muted)]">
                      {r.slug}
                    </span>
                    <span className="rounded-full border border-[var(--border-gold)] px-2 py-0.5 text-[11px] font-medium">
                      {r.status === "published" ? "منشور" : "مسودة"}
                    </span>
                    {r.deletedAt && (
                      <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] text-red-600">
                        محذوف مؤقتاً
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    الإمام: {r.imamAr} · الراوي: {r.rawiAr} · العدّ:{" "}
                    {r.ayahCountSystem}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!r.deletedAt && (
                    <button
                      type="button"
                      disabled={isPending}
                      data-approve-riwaya={
                        toCatalogRiwayaSlug(r.slug) ?? r.slug
                      }
                      onClick={() =>
                        startTransition(async () => {
                          const nextApproved = r.status !== "published";
                          const res = await setRiwayaApprovalAction({
                            id: r.id,
                            approved: nextApproved,
                          });
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          if (res.ok) router.refresh();
                        })
                      }
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        r.status === "published"
                          ? "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                          : "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                      }`}
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      <span>
                        {r.status === "published"
                          ? "إلغاء الاعتماد"
                          : "اعتماد ونشر"}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => loadRiwayaForEdit(r)}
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
                        const res = await toggleDeleteRiwayaAction(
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

      {tab === "editions" && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveEdition}
            className="grid gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5 sm:grid-cols-2 lg:grid-cols-3"
          >
            <select
              required
              value={eRiwayaId}
              onChange={(e) => setERiwayaId(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              {initialRiwayat.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nameAr}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              dir="ltr"
              placeholder="slug (e.g. warsh-madinah-1440)"
              value={eSlug}
              onChange={(e) => setESlug(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="اسم الطبعة بالعربية"
              value={eNameAr}
              onChange={(e) => setENameAr(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="الناشر أو المصدر المعتمد"
              value={ePublisher}
              onChange={(e) => setEPublisher(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="مرجع التخطيط الورقي layout_source (الطبعة والسنة)"
              value={eLayoutSource}
              onChange={(e) => setELayoutSource(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs sm:col-span-2"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="number"
                required
                min={1}
                placeholder="الصفحات"
                value={ePagesCount}
                onChange={(e) => setEPagesCount(Number(e.target.value))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-xs"
              />
              <input
                type="number"
                required
                min={1}
                placeholder="السطور"
                value={eLinesPerPage}
                onChange={(e) => setELinesPerPage(Number(e.target.value))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-xs"
              />
              <input
                type="number"
                required
                min={1}
                placeholder="الآيات"
                value={eExpectedAyahs}
                onChange={(e) => setEExpectedAyahs(Number(e.target.value))}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2 py-2 text-xs"
              />
            </div>
            <select
              value={eFont}
              onChange={(e) =>
                setEFont(
                  e.target.value as
                    "uthmanic-hafs" | "ibm-arabic" | "custom-font"
                )
              }
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            >
              <option value="uthmanic-hafs">uthmanic-hafs</option>
              <option value="ibm-arabic">ibm-arabic</option>
              <option value="custom-font">custom-font</option>
            </select>
            <input
              type="text"
              placeholder="الترخيص / الإذن العام"
              value={eLicense}
              onChange={(e) => setELicense(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="ترخيص خط الطبعة (.woff2)"
              value={eFontLicense}
              onChange={(e) => setEFontLicense(e.target.value)}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={0}
                placeholder="الترتيب"
                value={eDisplayOrder}
                onChange={(e) => setEDisplayOrder(Number(e.target.value))}
                className="w-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-2 text-xs"
              />
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={eIsDefault}
                  onChange={(e) => setEIsDefault(e.target.checked)}
                />
                <span>الطبعة الافتراضية</span>
              </label>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] sm:col-span-3"
            >
              {editingEditionId ? "تحديث الطبعة" : "إنشاء طبعة جديدة (مسودة)"}
            </button>
          </form>

          {initialEditions.length === 0 ? (
            <EmptyState
              title="لا توجد طبعات إضافية مسجلة بعد"
              description="أنشئ طبعة مصحف جديدة لأي رواية، ثم استورد نصها وتحقق منه بشرياً قبل النشر."
            />
          ) : (
            <div className="space-y-3">
              {initialEditions.map((ed) => (
                <div
                  key={ed.id}
                  className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display text-base font-bold">
                        {ed.nameAr}{" "}
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          /{ed.slug}
                        </span>
                        {ed.isDefault && (
                          <span className="ms-2 rounded-full bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] text-[var(--accent-primary-fg)]">
                            افتراضي
                          </span>
                        )}
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        مرجع التخطيط (`layout_source`): {ed.layoutSource} ·{" "}
                        {ed.pagesCount} صفحة · {ed.expectedAyahCount} آية ·
                        إصدار النص: v{ed.currentImportVersion} · كاش: v
                        {ed.cacheVersion} · الترتيب: {ed.displayOrder}
                      </p>
                      {ed.verifiedBy && (
                        <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="inline h-3.5 w-3.5" />{" "}
                          المراجع البشري: {ed.verifiedBy}
                          {ed.sampleVerifiedNote
                            ? ` (${ed.sampleVerifiedNote})`
                            : ""}
                        </p>
                      )}
                    </div>
                    <span className="rounded-full border border-[var(--border-gold)] px-3 py-1 text-xs font-semibold">
                      {ed.status === "published"
                        ? "منشور"
                        : ed.status === "verified"
                          ? "تم التحقق البشري"
                          : "مسودة"}
                    </span>
                  </div>

                  {/* Per-Edition Font Upload & Live Rendered Sample Gate */}
                  <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">
                        خط الطبعة ({ed.scriptFontAsset})
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {ed.fontStoragePath
                          ? `ملف WOFF2 مرفوع · الترخيص: ${ed.fontLicenseText}`
                          : "الخط الافتراضي أو لم يُرفع ملف .woff2 بعد"}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        placeholder="ترخيص ومصدر خط الطبعة (مطلوب لملفات .woff2)"
                        value={
                          fontLicenseUploadByEdition[ed.id] ??
                          ed.fontLicenseText
                        }
                        onChange={(e) =>
                          setFontLicenseUploadByEdition((prev) => ({
                            ...prev,
                            [ed.id]: e.target.value,
                          }))
                        }
                        className="min-w-[220px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs"
                      />
                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]">
                        <Upload className="h-3.5 w-3.5" />
                        <span>
                          {uploadingFontForId === ed.id
                            ? "جارٍ الرفع..."
                            : "رفع خط .woff2"}
                        </span>
                        <input
                          type="file"
                          accept=".woff2,font/woff2"
                          className="sr-only"
                          disabled={uploadingFontForId === ed.id}
                          onChange={(e) =>
                            void handleEditionFontUpload(
                              ed.id,
                              e.target.files?.[0]
                            )
                          }
                        />
                      </label>
                    </div>

                    {ed.fontUrl && (
                      <div className="rounded-lg border border-[var(--border-gold)]/50 bg-[var(--bg-elevated)] p-3">
                        <style>{`@font-face { font-family: 'EditionSample_${ed.id.replace(/[^a-zA-Z0-9]/g, "")}'; src: url('${ed.fontUrl}') format('woff2'); font-display: swap; }`}</style>
                        <p className="mb-1 text-[11px] text-[var(--text-muted)]">
                          معاينة حيّة بالخط الفعلي للطبعة (دون أي خط بديل):
                        </p>
                        <p
                          dir="rtl"
                          style={{
                            fontFamily: `'EditionSample_${ed.id.replace(/[^a-zA-Z0-9]/g, "")}'`,
                          }}
                          className="text-xl leading-loose text-[var(--text-primary)]"
                        >
                          بِسْمِ اللَّهِ الرَّحْمَـٰنِ الرَّحِيمِ ﴿١﴾ الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ ﴿٢﴾
                        </p>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-3">
                    <input
                      type="text"
                      placeholder="اسم المراجع البشري الموثِّق"
                      value={reviewerByEdition[ed.id] ?? ed.verifiedBy}
                      onChange={(e) =>
                        setReviewerByEdition((prev) => ({
                          ...prev,
                          [ed.id]: e.target.value,
                        }))
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      placeholder="تأكيد فحص العينة والخط (مطلوب قبل النشر)"
                      value={
                        sampleNoteByEdition[ed.id] ?? ed.sampleVerifiedNote
                      }
                      onChange={(e) =>
                        setSampleNoteByEdition((prev) => ({
                          ...prev,
                          [ed.id]: e.target.value,
                        }))
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await verifyAndPublishEditionAction({
                            editionId: ed.id,
                            targetStatus: "verified",
                            verifiedBy:
                              reviewerByEdition[ed.id] ?? ed.verifiedBy,
                            sampleVerifiedNote:
                              sampleNoteByEdition[ed.id] ??
                              ed.sampleVerifiedNote,
                          });
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          router.refresh();
                        })
                      }
                      className="rounded-lg border border-[var(--border-gold)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)]"
                    >
                      اعتماد المراجعة (Verified)
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await verifyAndPublishEditionAction({
                            editionId: ed.id,
                            targetStatus: "published",
                            verifiedBy:
                              reviewerByEdition[ed.id] ?? ed.verifiedBy,
                            sampleVerifiedNote:
                              sampleNoteByEdition[ed.id] ??
                              ed.sampleVerifiedNote,
                          });
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          router.refresh();
                        })
                      }
                      className="rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
                    >
                      نشر الطبعة (Publish)
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await bumpEditionCacheVersionAction(
                            ed.id
                          );
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          router.refresh();
                        })
                      }
                      className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
                    >
                      +١ ترقية الكاش
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingEditionId(ed.id);
                        setERiwayaId(ed.riwayaId);
                        setESlug(ed.slug);
                        setENameAr(ed.nameAr);
                        setEPublisher(ed.publisherSource);
                        setELayoutSource(ed.layoutSource);
                        setELicense(ed.licenseText);
                        setEFontLicense(ed.fontLicenseText);
                        setEPagesCount(ed.pagesCount);
                        setELinesPerPage(ed.linesPerPage);
                        setEExpectedAyahs(ed.expectedAyahCount);
                        setEFont(
                          ed.scriptFontAsset === "custom-font" ||
                            ed.scriptFontAsset === "ibm-arabic"
                            ? ed.scriptFontAsset
                            : "uthmanic-hafs"
                        );
                        setEIsDefault(ed.isDefault);
                        setEDisplayOrder(ed.displayOrder);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs"
                    >
                      <Pencil className="h-3 w-3" />
                      <span>تعديل</span>
                    </button>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        startTransition(async () => {
                          const res = await toggleDeleteEditionAction(
                            ed.id,
                            Boolean(ed.deletedAt)
                          );
                          setFeedback({
                            type: res.ok ? "ok" : "err",
                            text: res.ok ? res.message : res.error,
                          });
                          router.refresh();
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 px-2.5 py-1.5 text-xs text-red-600"
                    >
                      {ed.deletedAt ? (
                        <>
                          <RotateCcw className="h-3 w-3" />
                          <span>استعادة</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="h-3 w-3" />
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

      {tab === "importer" && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  "mushaf-edition-template.json",
                  generateEditionJsonTemplate(),
                  "application/json"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-3 py-2 text-xs font-semibold text-[var(--accent-gold)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تحميل قالب JSON</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  "mushaf-edition-template.csv",
                  generateEditionCsvTemplate(),
                  "text/csv"
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-semibold"
            >
              <Download className="h-3.5 w-3.5" />
              <span>تحميل قالب CSV</span>
            </button>
          </div>

          <div className="space-y-4 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={impEditionId}
                onChange={(e) => setImpEditionId(e.target.value)}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              >
                <option value="">اختر طبعة المصحف</option>
                {initialEditions.map((ed) => (
                  <option key={ed.id} value={ed.id}>
                    {ed.nameAr} ({ed.slug})
                  </option>
                ))}
              </select>
              <select
                value={impFormat}
                onChange={(e) => setImpFormat(e.target.value as "json" | "csv")}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
              >
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
              </select>
              <input
                type="file"
                accept=".json,.csv,application/json,text/csv"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  setImpFormat(f.name.endsWith(".csv") ? "csv" : "json");
                  setImpContent(await f.text());
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-1.5 text-xs"
              />
            </div>

            <textarea
              rows={6}
              dir="ltr"
              placeholder="أو الصق محتوى JSON/CSV هنا للمعاينة التجريبية..."
              value={impContent}
              onChange={(e) => setImpContent(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 font-mono text-xs"
            />
            <input
              type="text"
              placeholder="ملاحظات الإصدار (اختياري)"
              value={impNotes}
              onChange={(e) => setImpNotes(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={isPending || !impContent}
                onClick={handleDryRun}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)] disabled:opacity-50"
              >
                <FileCheck2 className="h-3.5 w-3.5" />
                <span>فحص ومعاينة تجريبية (Dry-Run)</span>
              </button>
              <button
                type="button"
                disabled={isPending || !dryRunResult?.valid}
                onClick={handleCommitImport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>اعتماد الاستيراد كإصدار مسودة</span>
              </button>
            </div>
          </div>

          {dryRunResult && (
            <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 print:border-black">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold">
                  تقرير التحقق القابل للطباعة
                </h3>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs print:hidden"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>طباعة التقرير</span>
                </button>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                السور: {dryRunResult.surahCount} · الآيات:{" "}
                {dryRunResult.totalAyahs} · الصفحات: {dryRunResult.minPage}–
                {dryRunResult.maxPage} · SHA-256:{" "}
                <span className="font-mono">
                  {dryRunResult.manifestChecksum.slice(0, 16)}…
                </span>
              </p>
              {dryRunResult.errors.length > 0 && (
                <ul className="list-disc space-y-1 ps-5 text-xs text-red-600 dark:text-red-300">
                  {dryRunResult.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}
              <div className="space-y-1 border-t border-[var(--border-subtle)] pt-2">
                {dryRunResult.samplePreview.map((s) => (
                  <p
                    key={`${s.surah}:${s.ayah}`}
                    translate="no"
                    className="quran-text text-base"
                  >
                    [{s.surah}:{s.ayah}] {s.text}
                  </p>
                ))}
              </div>
            </div>
          )}

          {initialImports.length > 0 && (
            <div className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
              <h3 className="font-display flex items-center gap-2 text-sm font-bold">
                <History className="h-4 w-4 text-[var(--accent-gold)]" />
                <span>سجل الإصدارات والتراجع (Rollback)</span>
              </h3>
              {initialImports.map((imp) => (
                <div
                  key={imp.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
                >
                  <span>
                    v{imp.versionNumber} · {imp.ayahCount} آية ·{" "}
                    <span className="font-mono">
                      {imp.manifestChecksum.slice(0, 12)}…
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await rollbackEditionImportAction(
                          imp.editionId,
                          imp.versionNumber
                        );
                        setFeedback({
                          type: res.ok ? "ok" : "err",
                          text: res.ok ? res.message : res.error,
                        });
                        router.refresh();
                      })
                    }
                    className="rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-gold)]"
                  >
                    استعادة هذا الإصدار
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "books" && (
        <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              إدارة كتب التفسير والإعراب والمعاني (تفعيل/إيقاف فوري)
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              حقل حالة الحقوق (rights_status) يظهر هنا للمشرفين فقط ولا يُرسل
              للمتصفح العام. كل تبديل يرفع رقم نسخة الكاش (cache_version) ويُسجَّل
              في سجل التدقيق. النسخ التي يحفظها المستخدم دون إنترنت لا يمكن
              سحبها بعد التحميل.
            </p>
          </div>

          {/* Global Production Override Gate */}
          <div className="space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-[var(--text-primary)]">
                  بوابة الإنتاج للكتب غير المصرَّح بها بعد
                  (publish_uncleared_books_in_production)
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  في بيئة المعاينة والتجريب تُنشر الكتب المفعّلة افتراضياً. في
                  الإنتاج تُخفى الكتب غير cleared تلقائياً ما لم يُفعَّل هذا المفتاح
                  بعبارة تأكيد صريحة ومسجَّلة في audit_log.
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-0.5 font-semibold ${
                  publishUnclearedInProd
                    ? "border-amber-600/50 bg-amber-500/20 text-amber-900 dark:text-amber-200"
                    : "border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]"
                }`}
              >
                {publishUnclearedInProd
                  ? "مفعّل في الإنتاج"
                  : "مغلق (الافتراضي الآمن)"}
              </span>
            </div>

            {!publishUnclearedInProd ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={prodConfirmText}
                  onChange={(e) => setProdConfirmText(e.target.value)}
                  placeholder={`اكتب عبارة التأكيد: ${PROD_UNCLEARED_CONFIRM_PHRASE}`}
                  aria-label="عبارة تأكيد نشر الكتب غير المرخصة في الإنتاج"
                  className="min-w-[260px] flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={
                    isPending ||
                    prodConfirmText.trim() !== PROD_UNCLEARED_CONFIRM_PHRASE
                  }
                  onClick={() => {
                    setFeedback(null);
                    startTransition(async () => {
                      const res = await setPublishUnclearedBooksInProdAction({
                        enabled: true,
                        confirmationText: prodConfirmText,
                      });
                      if (!res.ok) {
                        setFeedback({ type: "err", text: res.error });
                        return;
                      }
                      setPublishUnclearedInProd(true);
                      setProdConfirmText("");
                      setFeedback({ type: "ok", text: res.message });
                      router.refresh();
                    });
                  }}
                  className="rounded-xl bg-amber-700 px-3.5 py-2 font-semibold text-white disabled:opacity-40"
                >
                  تفعيل في الإنتاج (موثّق)
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setFeedback(null);
                  startTransition(async () => {
                    const res = await setPublishUnclearedBooksInProdAction({
                      enabled: false,
                      confirmationText: "",
                    });
                    if (!res.ok) {
                      setFeedback({ type: "err", text: res.error });
                      return;
                    }
                    setPublishUnclearedInProd(false);
                    setFeedback({ type: "ok", text: res.message });
                    router.refresh();
                  });
                }}
                className="rounded-xl border border-rose-500/40 bg-[var(--bg-primary)] px-3.5 py-2 font-semibold text-rose-700 dark:text-rose-300"
              >
                إغلاق فوراً (عرض cleared فقط في الإنتاج)
              </button>
            )}
          </div>
          {studyBooks.length === 0 ? (
            <EmptyState
              title="لا توجد كتب دراسة مسجَّلة"
              description="تأكد من تطبيق الترحيل 0051 لإدراج بيانات الكتب."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-right text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 font-semibold">الكتاب والمؤلف</th>
                    <th className="py-2 font-semibold">النوع</th>
                    <th className="py-2 font-semibold">الناشر والمصدر</th>
                    <th className="py-2 font-semibold">حالة الإذن</th>
                    <th className="py-2 font-semibold">الحالة</th>
                    <th className="py-2 font-semibold">إجراء</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {studyBooks.map((book) => {
                    const rightsBadge =
                      book.rightsStatus === "cleared"
                        ? {
                            label: "cleared",
                            cls: "border-[var(--border-gold)] bg-[var(--bg-secondary)] text-[var(--accent-gold)]",
                          }
                        : book.rightsStatus ===
                            "owner_decision_permission_pending"
                          ? {
                              label: "owner_decision_permission_pending",
                              cls: "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300",
                            }
                          : book.rightsStatus === "restricted"
                            ? {
                                label: "restricted",
                                cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
                              }
                            : {
                                label: "unknown",
                                cls: "border-slate-400/40 bg-slate-500/10 text-slate-700 dark:text-slate-300",
                              };
                    return (
                      <tr key={book.id}>
                        <td className="py-2.5">
                          <p className="font-bold text-[var(--text-primary)]">
                            {book.titleAr}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {book.authorAr} · cache v{book.cacheVersion}
                          </p>
                        </td>
                        <td className="py-2.5">
                          {book.kind === "tafsir"
                            ? "تفسير"
                            : book.kind === "irab"
                              ? "إعراب"
                              : book.kind === "asbab"
                                ? "أسباب نزول"
                                : book.kind === "benefits"
                                  ? "فوائد وتدبر"
                                  : "معانٍ وغريب"}
                        </td>
                        <td className="py-2.5">
                          <p>{book.publisherAr || "—"}</p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {book.editionText}
                            {book.versionText ? ` · v${book.versionText}` : ""}
                          </p>
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold ${rightsBadge.cls}`}
                          >
                            {rightsBadge.label}
                          </span>
                        </td>
                        <td className="py-2.5 font-semibold">
                          {book.isPublished ? "مفعّل للقرّاء" : "مخفي"}
                        </td>
                        <td className="py-2.5">
                          <button
                            type="button"
                            disabled={
                              isPending ||
                              (!book.isPublished &&
                                book.rightsStatus === "restricted")
                            }
                            onClick={() => {
                              setFeedback(null);
                              startTransition(async () => {
                                const res =
                                  await toggleStudyBookPublishedAction({
                                    bookId: book.id,
                                    isPublished: !book.isPublished,
                                  });
                                if (!res.ok) {
                                  setFeedback({
                                    type: "err",
                                    text: res.error,
                                  });
                                  return;
                                }
                                setStudyBooks((prev) =>
                                  prev.map((row) =>
                                    row.id === book.id
                                      ? {
                                          ...row,
                                          isPublished: res.data.isPublished,
                                          cacheVersion: res.data.cacheVersion,
                                        }
                                      : row
                                  )
                                );
                                setFeedback({ type: "ok", text: res.message });
                                router.refresh();
                              });
                            }}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                              book.isPublished
                                ? "border-rose-500/40 text-rose-700 hover:bg-rose-500/10 dark:text-rose-300"
                                : "border-[var(--border-gold)] bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                            }`}
                          >
                            {book.isPublished ? "إخفاء فوري" : "تفعيل"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === "readiness" && (
        <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            لوحة الجاهزية الشاملة للروايات والطبعات
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            عرض موحّد لحالة الروايات والطبعات واستيراد النصوص والخطوط والاعتماد
            البشري ونسخة الكاش الحالية.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-right text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                  <th className="py-2 font-semibold">الطبعة</th>
                  <th className="py-2 font-semibold">الحالة</th>
                  <th className="py-2 font-semibold">النص</th>
                  <th className="py-2 font-semibold">الخط والترخيص</th>
                  <th className="py-2 font-semibold">المراجع البشري</th>
                  <th className="py-2 font-semibold">الكاش</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {initialEditions.map((ed) => (
                  <tr key={ed.id}>
                    <td className="py-2.5 font-medium">{ed.nameAr}</td>
                    <td className="py-2.5">{ed.status}</td>
                    <td className="py-2.5">v{ed.currentImportVersion}</td>
                    <td className="py-2.5">
                      {ed.scriptFontAsset}{" "}
                      {ed.scriptFontAsset === "custom-font"
                        ? ed.fontStoragePath
                          ? "(مرفوع)"
                          : "(ناقص)"
                        : ""}
                    </td>
                    <td className="py-2.5">
                      {ed.verifiedBy || "بانتظار الاعتماد"}
                    </td>
                    <td className="py-2.5">v{ed.cacheVersion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

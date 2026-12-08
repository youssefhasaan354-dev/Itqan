"use client";

import { History, RotateCcw } from "lucide-react";
import { useState, useTransition } from "react";
import {
  restoreLegalPageVersionAction,
  saveLegalPageVersionAction,
} from "@/features/admin/cms-actions";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";

export interface LegalPageVersionRow {
  id: string;
  pageContentId: string;
  versionNumber: number;
  titleAr: string;
  bodyHtml: string;
  seoTitleAr: string;
  seoDescriptionAr: string;
  noteAr: string;
  createdAt: string;
}

export interface LegalPageData {
  id: string | null;
  pageKey: "privacy" | "terms";
  titleAr: string;
  bodyHtml: string;
  seoTitleAr: string;
  seoDescriptionAr: string;
  status: "draft" | "published" | "scheduled" | "archived";
  versions: LegalPageVersionRow[];
}

export function LegalPagesTab({
  initialPages,
  onFeedback,
}: {
  initialPages: LegalPageData[];
  onFeedback: (fb: { type: "ok" | "err"; text: string }) => void;
}) {
  const [pages, setPages] = useState(initialPages);
  const [selectedKey, setSelectedKey] = useState<"privacy" | "terms">(
    "privacy"
  );
  const current = pages.find((p) => p.pageKey === selectedKey) ?? pages[0]!;

  const [titleAr, setTitleAr] = useState(current.titleAr);
  const [bodyHtml, setBodyHtml] = useState(current.bodyHtml);
  const [seoTitleAr, setSeoTitleAr] = useState(current.seoTitleAr);
  const [seoDescriptionAr, setSeoDescriptionAr] = useState(
    current.seoDescriptionAr
  );
  const [status, setStatus] = useState<LegalPageData["status"]>(current.status);
  const [noteAr, setNoteAr] = useState("");
  const [isPending, startTransition] = useTransition();

  function switchPage(key: "privacy" | "terms") {
    setSelectedKey(key);
    const next = pages.find((p) => p.pageKey === key);
    if (!next) return;
    setTitleAr(next.titleAr);
    setBodyHtml(next.bodyHtml);
    setSeoTitleAr(next.seoTitleAr);
    setSeoDescriptionAr(next.seoDescriptionAr);
    setStatus(next.status);
    setNoteAr("");
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveLegalPageVersionAction({
        pageKey: selectedKey,
        titleAr,
        bodyHtml,
        seoTitleAr,
        seoDescriptionAr,
        status,
        noteAr,
      });

      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }

      const cleanBody = sanitizeRichHtml(bodyHtml);
      const { id: savedPageId, versionId, versionNumber } = res.data;
      const newVersion: LegalPageVersionRow = {
        id: versionId,
        pageContentId: savedPageId,
        versionNumber,
        titleAr: titleAr.trim(),
        bodyHtml: cleanBody,
        seoTitleAr: seoTitleAr.trim(),
        seoDescriptionAr: seoDescriptionAr.trim(),
        noteAr: noteAr.trim() || `إصدار رقم ${versionNumber}`,
        createdAt: new Date().toISOString(),
      };

      setPages((prev) =>
        prev.map((p) =>
          p.pageKey === selectedKey
            ? {
                ...p,
                id: savedPageId,
                titleAr: titleAr.trim(),
                bodyHtml: cleanBody,
                seoTitleAr: seoTitleAr.trim(),
                seoDescriptionAr: seoDescriptionAr.trim(),
                status,
                versions: [newVersion, ...p.versions],
              }
            : p
        )
      );
      setNoteAr("");
      onFeedback({
        type: "ok",
        text: `تم حفظ الصفحة وتوثيق الإصدار رقم ${versionNumber}.`,
      });
    });
  }

  function handleRestore(version: LegalPageVersionRow) {
    if (!current.id) return;
    startTransition(async () => {
      const res = await restoreLegalPageVersionAction({
        pageContentId: current.id!,
        versionId: version.id,
      });
      if (!res.ok) {
        onFeedback({ type: "err", text: res.error });
        return;
      }
      setTitleAr(version.titleAr);
      setBodyHtml(version.bodyHtml);
      setSeoTitleAr(version.seoTitleAr);
      setSeoDescriptionAr(version.seoDescriptionAr);

      const { versionId, versionNumber } = res.data;
      const newVer: LegalPageVersionRow = {
        ...version,
        id: versionId,
        versionNumber,
        noteAr: `استعادة الإصدار رقم ${version.versionNumber}`,
        createdAt: new Date().toISOString(),
      };
      setPages((prev) =>
        prev.map((p) =>
          p.pageKey === selectedKey
            ? {
                ...p,
                titleAr: version.titleAr,
                bodyHtml: version.bodyHtml,
                seoTitleAr: version.seoTitleAr,
                seoDescriptionAr: version.seoDescriptionAr,
                versions: [newVer, ...p.versions],
              }
            : p
        )
      );
      onFeedback({
        type: "ok",
        text: `تمت استعادة الإصدار رقم ${version.versionNumber} في إصدار جديد (${versionNumber}).`,
      });
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => switchPage("privacy")}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            selectedKey === "privacy"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
          }`}
        >
          سياسة الخصوصية (/privacy)
        </button>
        <button
          type="button"
          onClick={() => switchPage("terms")}
          className={`rounded-xl px-4 py-2 text-sm font-medium ${
            selectedKey === "terms"
              ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
          }`}
        >
          الشروط والأحكام (/terms)
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
        >
          <h2 className="font-display text-lg font-bold">
            تحرير{" "}
            {selectedKey === "privacy" ? "سياسة الخصوصية" : "الشروط والأحكام"}
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">العنوان</label>
              <input
                type="text"
                required
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">الحالة</label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as LegalPageData["status"])
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              >
                <option value="published">منشور</option>
                <option value="draft">مسودة</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium">
              نص الصفحة (HTML منقّح)
            </label>
            <textarea
              rows={8}
              required
              value={bodyHtml}
              onChange={(e) => setBodyHtml(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium">
                عنوان SEO
              </label>
              <input
                type="text"
                value={seoTitleAr}
                onChange={(e) => setSeoTitleAr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">
                وصف الإصدار (للمراجعة)
              </label>
              <input
                type="text"
                value={noteAr}
                onChange={(e) => setNoteAr(e.target.value)}
                placeholder="مثال: تحديث بند بيانات التسجيل"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPending ? "جارٍ الحفظ..." : "حفظ وإنشاء إصدار جديد"}
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <div className="flex items-center gap-2">
            <History
              className="h-4 w-4 text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <h2 className="font-display text-lg font-bold">
              سجل الإصدارات السابقة ({current.versions.length})
            </h2>
          </div>

          {current.versions.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[var(--border-subtle)] p-6 text-center text-sm text-[var(--text-muted)]">
              لا توجد إصدارات محفوظة لهذه الصفحة بعد.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {current.versions.map((ver) => (
                <li
                  key={ver.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5"
                >
                  <div>
                    <p className="text-sm font-semibold">
                      إصدار #{ver.versionNumber} — {ver.titleAr}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                      {ver.noteAr}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleRestore(ver)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)] disabled:opacity-50"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>استعادة</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

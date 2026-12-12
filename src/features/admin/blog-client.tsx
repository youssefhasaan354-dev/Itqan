"use client";

import { BookOpen, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { AdminAyahPicker } from "@/components/admin/admin-ayah-picker";
import {
  restorePostAction,
  softDeletePostAction,
  upsertPostAction,
} from "@/features/admin/blog-actions";
import { BLOG_CATEGORIES } from "@/features/admin/cms-schemas";
import type { AyahReference } from "@/lib/quran/refs";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";

export interface BlogMediaOption {
  id: string;
  fileName: string;
  storagePath: string;
}

export interface AdminPostRow {
  id: string;
  slug: string;
  titleAr: string;
  excerptAr: string;
  bodyHtml: string;
  ayahRefs: AyahReference[];
  coverMediaId: string | null;
  category: string;
  tags: string[];
  seoTitleAr: string;
  seoDescriptionAr: string;
  status: "draft" | "published" | "scheduled" | "archived";
  publishedAt: string | null;
  deletedAt: string | null;
  updatedAt: string;
}

interface BlogClientProps {
  initialPosts: AdminPostRow[];
  imageMediaOptions: BlogMediaOption[];
}

const CATEGORY_LABELS: Record<string, string> = {
  general: "عام",
  tajweed: "التجويد والأداء",
  hifz: "طرق الحفظ والمراجعة",
  tafsir: "التدبّر والتفسير",
  announcements: "أخبار المنصة",
};

const STATUS_LABELS: Record<AdminPostRow["status"], string> = {
  draft: "مسودة",
  published: "منشور",
  scheduled: "مجدول",
  archived: "مؤرشف",
};

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BlogClient({
  initialPosts,
  imageMediaOptions,
}: BlogClientProps) {
  const [posts, setPosts] = useState(initialPosts);
  const [showDeleted, setShowDeleted] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [slug, setSlug] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [excerptAr, setExcerptAr] = useState("");
  const [bodyHtml, setBodyHtml] = useState("<p></p>");
  const [ayahRefs, setAyahRefs] = useState<AyahReference[]>([]);
  const [coverMediaId, setCoverMediaId] = useState<string>("");
  const [category, setCategory] = useState<string>("general");
  const [tagsRaw, setTagsRaw] = useState("");
  const [seoTitleAr, setSeoTitleAr] = useState("");
  const [seoDescriptionAr, setSeoDescriptionAr] = useState("");
  const [status, setStatus] = useState<AdminPostRow["status"]>("draft");
  const [publishedAt, setPublishedAt] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function resetForm() {
    setEditingId(undefined);
    setSlug("");
    setTitleAr("");
    setExcerptAr("");
    setBodyHtml("<p></p>");
    setAyahRefs([]);
    setCoverMediaId("");
    setCategory("general");
    setTagsRaw("");
    setSeoTitleAr("");
    setSeoDescriptionAr("");
    setStatus("draft");
    setPublishedAt("");
  }

  function loadPost(post: AdminPostRow) {
    setEditingId(post.id);
    setSlug(post.slug);
    setTitleAr(post.titleAr);
    setExcerptAr(post.excerptAr);
    setBodyHtml(post.bodyHtml);
    setAyahRefs(post.ayahRefs);
    setCoverMediaId(post.coverMediaId ?? "");
    setCategory(post.category);
    setTagsRaw(post.tags.join("، "));
    setSeoTitleAr(post.seoTitleAr);
    setSeoDescriptionAr(post.seoDescriptionAr);
    setStatus(post.status);
    setPublishedAt(toLocalDatetimeInput(post.publishedAt));
    setFeedback(null);
  }

  function appendTagSnippet(snippet: string) {
    setBodyHtml((prev) => `${prev}\n${snippet}`.trim());
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const parsedTags = tagsRaw
      .split(/[،,]/)
      .map((s) => s.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await upsertPostAction({
        id: editingId,
        slug,
        titleAr,
        excerptAr,
        bodyHtml,
        ayahRefs,
        coverMediaId: coverMediaId || null,
        category,
        tags: parsedTags,
        seoTitleAr,
        seoDescriptionAr,
        status,
        publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
      });

      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }

      const nextRow: AdminPostRow = {
        id: res.data.id,
        slug: slug.trim().toLowerCase(),
        titleAr: titleAr.trim(),
        excerptAr: excerptAr.trim(),
        bodyHtml: sanitizeRichHtml(bodyHtml),
        ayahRefs,
        coverMediaId: coverMediaId || null,
        category,
        tags: parsedTags,
        seoTitleAr: seoTitleAr.trim(),
        seoDescriptionAr: seoDescriptionAr.trim(),
        status,
        publishedAt: publishedAt ? new Date(publishedAt).toISOString() : null,
        deletedAt: null,
        updatedAt: new Date().toISOString(),
      };

      setPosts((prev) =>
        editingId
          ? prev.map((p) => (p.id === editingId ? nextRow : p))
          : [nextRow, ...prev]
      );
      setFeedback({
        type: "ok",
        text: editingId ? "تم تحديث المقال بنجاح." : "تم إنشاء المقال بنجاح.",
      });
      resetForm();
    });
  }

  function handleSoftDelete(id: string) {
    startTransition(async () => {
      const res = await softDeletePostAction(id);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setPosts((prev) =>
        prev.map((p) =>
          p.id === id ? { ...p, deletedAt: new Date().toISOString() } : p
        )
      );
      if (editingId === id) resetForm();
      setFeedback({ type: "ok", text: "تم نقل المقال إلى المحذوفات." });
    });
  }

  function handleRestore(id: string) {
    startTransition(async () => {
      const res = await restorePostAction(id);
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error });
        return;
      }
      setPosts((prev) =>
        prev.map((p) => (p.id === id ? { ...p, deletedAt: null } : p))
      );
      setFeedback({ type: "ok", text: "تمت استعادة المقال بنجاح." });
    });
  }

  const visiblePosts = posts.filter((p) =>
    showDeleted ? Boolean(p.deletedAt) : !p.deletedAt
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            المدونة والمقالات العلمية
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            إنشاء وتنسيق المقالات مع تعقيم HTML صارم على الخادم وربط الشواهد
            القرآنية عبر منتقي الآيات الموثّق فقط.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowDeleted((v) => !v)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-gold)]"
        >
          {showDeleted ? "عرض المقالات النشطة" : "عرض سلة المحذوفات"}
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1.2fr_1fr]">
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
              {editingId ? "تعديل المقال" : "مقال جديد"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[var(--text-muted)] underline"
              >
                إلغاء التعديل
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                عنوان المقال
              </label>
              <input
                type="text"
                required
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
                placeholder="مثال: مراتب القراءة وآداب التلاوة"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                المعرّف المختصر (Slug)
              </label>
              <input
                type="text"
                required
                dir="ltr"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
                placeholder="tajweed-levels"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                التصنيف
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {BLOG_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c] ?? c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                حالة النشر
              </label>
              <select
                value={status}
                onChange={(e) =>
                  setStatus(e.target.value as AdminPostRow["status"])
                }
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="draft">مسودة</option>
                <option value="published">منشور</option>
                <option value="scheduled">مجدول</option>
                <option value="archived">مؤرشف</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                تاريخ النشر / الجدولة
              </label>
              <input
                type="datetime-local"
                dir="ltr"
                value={publishedAt}
                onChange={(e) => setPublishedAt(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                صورة الغلاف (من مكتبة الوسائط)
              </label>
              <select
                value={coverMediaId}
                onChange={(e) => setCoverMediaId(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                <option value="">بدون صورة غلاف</option>
                {imageMediaOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fileName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                الوسوم (مفصولة بفاصلة)
              </label>
              <input
                type="text"
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
                placeholder="التجويد، الحفظ، التدبر"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              ملخص المقال
            </label>
            <textarea
              rows={2}
              value={excerptAr}
              onChange={(e) => setExcerptAr(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                محتوى المقال (HTML منقّح بقائمة مسموحة فقط)
              </label>
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => appendTagSnippet("<h2>عنوان فرعي</h2>")}
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 hover:border-[var(--border-gold)]"
                >
                  + عنوان H2
                </button>
                <button
                  type="button"
                  onClick={() => appendTagSnippet("<p>فقرة جديدة</p>")}
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 hover:border-[var(--border-gold)]"
                >
                  + فقرة
                </button>
                <button
                  type="button"
                  onClick={() =>
                    appendTagSnippet("<ul>\n  <li>نقطة</li>\n</ul>")
                  }
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 hover:border-[var(--border-gold)]"
                >
                  + قائمة
                </button>
                <button
                  type="button"
                  onClick={() =>
                    appendTagSnippet("<blockquote>اقتباس</blockquote>")
                  }
                  className="rounded-lg border border-[var(--border-subtle)] px-2 py-0.5 hover:border-[var(--border-gold)]"
                >
                  + اقتباس
                </button>
              </div>
            </div>
            <textarea
              rows={7}
              required
              value={bodyHtml}
              onChange={(e) => setBodyHtml(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 font-mono text-xs text-[var(--text-primary)]"
            />
            <p className="mt-1 text-[11px] text-[var(--text-muted)]">
              تُزال أي وسوم خطرة (مثل script/iframe) تلقائياً، وتُضاف الاستشهادات
              القرآنية حصرياً عبر المنتقي أدناه.
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border-gold)]/40 bg-[var(--bg-primary)] p-3">
            <p className="mb-2 text-xs font-semibold text-[var(--accent-gold)]">
              الاقتباسات القرآنية الموثّقة
            </p>
            <AdminAyahPicker
              mode="multiple"
              selectedRefs={ayahRefs}
              onChange={setAyahRefs}
              buttonLabel="إضافة شاهد قرآني للمقال"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                عنوان SEO
              </label>
              <input
                type="text"
                value={seoTitleAr}
                onChange={(e) => setSeoTitleAr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
                وصف SEO
              </label>
              <input
                type="text"
                value={seoDescriptionAr}
                onChange={(e) => setSeoDescriptionAr(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>
              {isPending
                ? "جارٍ الحفظ..."
                : editingId
                  ? "حفظ التعديلات"
                  : "نشر / حفظ المقال"}
            </span>
          </button>
        </form>

        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
            {showDeleted
              ? "المقالات المحذوفة"
              : `المقالات (${visiblePosts.length})`}
          </h2>

          {visiblePosts.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] p-8 text-center text-sm text-[var(--text-muted)]">
              <BookOpen
                className="mb-2 h-6 w-6 opacity-60"
                aria-hidden="true"
              />
              <p>
                {showDeleted
                  ? "لا توجد مقالات في سلة المحذوفات."
                  : "لم تُضف أي مقالات بعد."}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {visiblePosts.map((post) => (
                <li
                  key={post.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[var(--text-primary)]">
                        {post.titleAr}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                        /{post.slug} •{" "}
                        {CATEGORY_LABELS[post.category] ?? post.category} •{" "}
                        {STATUS_LABELS[post.status]}
                      </p>
                      {post.ayahRefs.length > 0 && (
                        <p className="mt-1 text-[11px] text-[var(--accent-gold)]">
                          شواهد قرآنية: {post.ayahRefs.length}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {post.deletedAt ? (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRestore(post.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-gold)] px-2.5 py-1 text-xs text-[var(--accent-gold)]"
                        >
                          <RotateCcw
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          <span>استعادة</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => loadPost(post)}
                            className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs hover:border-[var(--border-gold)]"
                          >
                            تعديل
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleSoftDelete(post.id)}
                            aria-label="حذف المقال"
                            className="rounded-lg border border-red-500/30 p-1.5 text-red-600 hover:bg-red-500/10"
                          >
                            <Trash2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

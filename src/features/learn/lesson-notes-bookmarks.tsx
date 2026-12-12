"use client";

import { Bookmark, StickyNote, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import {
  deleteLessonNoteAction,
  toggleLessonBookmarkAction,
  upsertLessonNoteAction,
} from "@/features/learn/learn-actions";

export interface LessonNoteItem {
  id: string;
  bodyText: string;
  updatedAt: string;
}

export function LessonNotesBookmarks({
  lessonId,
  courseId,
  lessonTitle,
  initialBookmarked,
  initialNotes,
  isAuthenticated,
}: {
  lessonId: string;
  courseId: string;
  lessonTitle: string;
  initialBookmarked: boolean;
  initialNotes: LessonNoteItem[];
  isAuthenticated: boolean;
}) {
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [notes, setNotes] = useState<LessonNoteItem[]>(initialNotes);
  const [draftNote, setDraftNote] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!isAuthenticated) {
    return (
      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 text-xs text-[var(--text-muted)]">
        سجّل الدخول لحفظ العلامات المرجعية وملاحظاتك الخاصة على الدروس.
      </div>
    );
  }

  return (
    <div dir="rtl" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
        <div className="flex items-center gap-2 text-xs font-semibold">
          <StickyNote
            className="h-4 w-4 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>ملاحظاتي وعلاماتي المرجعية</span>
        </div>

        <button
          type="button"
          disabled={isPending}
          onClick={() =>
            startTransition(async () => {
              const res = await toggleLessonBookmarkAction({
                lessonId,
                courseId,
                labelAr: lessonTitle,
              });
              if (!res.ok) {
                setFeedback({ type: "err", text: res.error });
                return;
              }
              setBookmarked(res.data.bookmarked);
              setFeedback({ type: "ok", text: res.message });
            })
          }
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors ${
            bookmarked
              ? "border-[var(--accent-gold)] bg-[var(--accent-gold)]/10 text-[var(--accent-gold)]"
              : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{bookmarked ? "مُعلَّم للعودة" : "حفظ علامة مرجعية"}</span>
        </button>
      </div>

      {feedback && (
        <p
          role="status"
          className={`rounded-xl border px-3 py-2 text-xs ${
            feedback.type === "ok"
              ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-text)]"
              : "border-red-500/30 bg-red-500/10 text-red-600"
          }`}
        >
          {feedback.text}
        </p>
      )}

      <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!draftNote.trim()) return;
            startTransition(async () => {
              const res = await upsertLessonNoteAction({
                lessonId,
                bodyText: draftNote,
              });
              if (!res.ok) {
                setFeedback({ type: "err", text: res.error });
                return;
              }
              setNotes((prev) => [res.data, ...prev]);
              setDraftNote("");
              setFeedback({ type: "ok", text: res.message });
            });
          }}
          className="space-y-2"
        >
          <textarea
            rows={3}
            value={draftNote}
            onChange={(e) => setDraftNote(e.target.value)}
            placeholder="دوّن فوائد الدرس أو تنبيهات التجويد الخاصة بك هنا..."
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={isPending || !draftNote.trim()}
            className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
          >
            حفظ الملاحظة
          </button>
        </form>

        {notes.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            لا توجد ملاحظات محفوظة لهذا الدرس بعد.
          </p>
        ) : (
          <ul className="space-y-2">
            {notes.map((n) => (
              <li
                key={n.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-xs"
              >
                <p className="leading-relaxed whitespace-pre-wrap text-[var(--text-primary)]">
                  {n.bodyText}
                </p>
                <button
                  type="button"
                  aria-label="حذف الملاحظة"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await deleteLessonNoteAction(n.id);
                      if (res.ok) {
                        setNotes((prev) => prev.filter((x) => x.id !== n.id));
                      }
                    })
                  }
                  className="shrink-0 rounded-lg p-1.5 text-red-500 hover:bg-red-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

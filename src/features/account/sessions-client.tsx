"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Calendar, CheckCircle2, Users, Video } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  bookLiveSessionAction,
  cancelSessionBookingAction,
} from "@/features/account/account-actions";
import { LiveSessionJoinButton } from "@/features/sessions/live-sessions-join-button";

export interface StudentSessionRow {
  id: string;
  titleAr: string;
  descriptionAr: string | null;
  startsAt: string;
  endsAt: string;
  status: "scheduled" | "live" | "completed" | "cancelled";
  maxCapacity: number | null;
  bookedCount: number;
  isBookedByMe: boolean;
  recordingUrl: string | null;
}

export function StudentSessionsClient({
  sessions,
}: {
  sessions: StudentSessionRow[];
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  function handleBook(sessionId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await bookLiveSessionAction(sessionId);
      setFeedback({
        type: res.ok ? "ok" : "err",
        text: res.ok ? res.message : res.error,
      });
      if (res.ok) router.refresh();
    });
  }

  function handleCancel(sessionId: string) {
    setFeedback(null);
    startTransition(async () => {
      const res = await cancelSessionBookingAction(sessionId);
      setFeedback({
        type: res.ok ? "ok" : "err",
        text: res.ok ? res.message : res.error,
      });
      if (res.ok) router.refresh();
    });
  }

  return (
    <div dir="rtl" className="mx-auto max-w-5xl space-y-6 px-4 py-10 sm:px-6">
      <header className="space-y-1">
        <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
          <Video
            className="h-6 w-6 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <span>حلقاتي المباشرة</span>
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          احجز مقعدك في الحلقات المتاحة، وأدر حجوزاتك، وانضم قبل الموعد بـ ١٥
          دقيقة.
        </p>
      </header>

      {feedback && (
        <div
          role="status"
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm ${
            feedback.type === "ok"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
              : "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{feedback.text}</span>
        </div>
      )}

      {sessions.length === 0 ? (
        <EmptyState
          title="لا توجد حلقات مباشرة مجدولة حالياً"
          description="ستظهر الحلقات المتاحة لدوراتك والحلقات العامة فور جدولتها من المعلمين."
        />
      ) : (
        <div className="grid gap-5 md:grid-cols-2">
          {sessions.map((s) => (
            <article
              key={s.id}
              className={`space-y-3 rounded-3xl border p-6 ${
                s.isBookedByMe
                  ? "border-[var(--border-gold)] bg-[var(--bg-secondary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-[var(--accent-gold)]">
                  <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                  {new Date(s.startsAt).toLocaleString("ar-EG")}
                </span>
                {s.maxCapacity && (
                  <span className="inline-flex items-center gap-1 text-[var(--text-muted)]">
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    {s.bookedCount} / {s.maxCapacity}
                  </span>
                )}
              </div>

              <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                {s.titleAr}
              </h2>
              {s.descriptionAr && (
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {s.descriptionAr}
                </p>
              )}

              {s.isBookedByMe ? (
                <div className="space-y-2 pt-2">
                  {s.status !== "completed" && s.status !== "cancelled" && (
                    <LiveSessionJoinButton sessionId={s.id} />
                  )}
                  {s.status === "completed" && s.recordingUrl && (
                    <a
                      href={s.recordingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block rounded-xl border border-[var(--border-gold)] px-4 py-2 text-xs font-semibold text-[var(--accent-gold)]"
                    >
                      مشاهدة تسجيل الحلقة
                    </a>
                  )}
                  {s.status === "scheduled" && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleCancel(s.id)}
                      className="block rounded-xl border border-red-500/30 px-3 py-1.5 text-xs text-red-600"
                    >
                      إلغاء الحجز
                    </button>
                  )}
                </div>
              ) : (
                s.status === "scheduled" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleBook(s.id)}
                    className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-50"
                  >
                    حجز مقعد
                  </button>
                )
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

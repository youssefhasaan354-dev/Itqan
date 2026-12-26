"use client";

import { CheckCircle2, Star, Trash2, XCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import {
  moderateCourseReviewAction,
  softDeleteCourseReviewAction,
} from "@/features/reviews/review-actions";

export interface AdminReviewItem {
  id: string;
  courseTitleAr: string;
  studentName: string;
  rating: number;
  commentAr: string;
  status: "pending" | "approved" | "rejected";
  moderationNote: string | null;
  createdAt: string;
}

export function AdminReviewsClient({
  initialReviews,
}: {
  initialReviews: AdminReviewItem[];
}) {
  const [reviews, setReviews] = useState(initialReviews);
  const [filter, setFilter] = useState<
    "all" | "pending" | "approved" | "rejected"
  >("all");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const filtered =
    filter === "all" ? reviews : reviews.filter((r) => r.status === filter);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            مراجعات وتقييمات الدورات
          </h1>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            تقييمات الطلاب المسجلين فعلياً فقط؛ لا يظهر أي تقييم للزوار إلا بعد
            الاعتماد الصريح.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {(
            [
              ["all", "الكل"],
              ["pending", "قيد المراجعة"],
              ["approved", "معتمد"],
              ["rejected", "مرفوض"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setFilter(val)}
              className={`rounded-full px-3.5 py-1.5 font-medium transition-colors ${
                filter === val
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      {feedback && (
        <p className="rounded-xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs font-medium text-[var(--text-primary)]">
          {feedback}
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          title="لا توجد مراجعات ضمن هذا التصنيف"
          description="عند إرسال الطلاب المسجلين لتقييماتهم ستظهر هنا للمراجعة والاعتماد."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-bold text-[var(--text-primary)]">
                      {item.studentName}
                    </span>
                    <span className="text-[var(--text-muted)]">•</span>
                    <span className="font-semibold text-[var(--accent-gold)]">
                      {item.courseTitleAr}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`h-3.5 w-3.5 ${
                          n <= item.rating
                            ? "fill-[var(--accent-gold)] text-[var(--accent-gold)]"
                            : "text-[var(--border-subtle)]"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                </div>

                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    item.status === "approved"
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : item.status === "rejected"
                        ? "bg-red-500/15 text-red-700 dark:text-red-300"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                  }`}
                >
                  {item.status === "approved"
                    ? "معتمد ومنشور"
                    : item.status === "rejected"
                      ? "مرفوض"
                      : "قيد المراجعة"}
                </span>
              </div>

              <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                {item.commentAr}
              </p>

              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {item.status !== "approved" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await moderateCourseReviewAction({
                          id: item.id,
                          decision: "approved",
                        });
                        setFeedback(res.ok ? res.message : res.error);
                        if (res.ok) {
                          setReviews((prev) =>
                            prev.map((r) =>
                              r.id === item.id
                                ? { ...r, status: "approved" }
                                : r
                            )
                          );
                        }
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>اعتماد</span>
                  </button>
                )}

                {item.status !== "rejected" && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() =>
                      startTransition(async () => {
                        const res = await moderateCourseReviewAction({
                          id: item.id,
                          decision: "rejected",
                        });
                        setFeedback(res.ok ? res.message : res.error);
                        if (res.ok) {
                          setReviews((prev) =>
                            prev.map((r) =>
                              r.id === item.id
                                ? { ...r, status: "rejected" }
                                : r
                            )
                          );
                        }
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-500/40 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-300"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>رفض</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isPending}
                  onClick={() =>
                    startTransition(async () => {
                      const res = await softDeleteCourseReviewAction(item.id);
                      setFeedback(res.ok ? res.message : res.error);
                      if (res.ok) {
                        setReviews((prev) =>
                          prev.filter((r) => r.id !== item.id)
                        );
                      }
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 px-3 py-1.5 font-semibold text-red-600 dark:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>نقل للمحذوفات</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

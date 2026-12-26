"use client";

import { MessageSquareQuote, Star } from "lucide-react";
import { useState, useTransition } from "react";
import { submitCourseReviewAction } from "@/features/reviews/review-actions";
import { formatDigits } from "@/lib/numerals";

export interface PublicCourseReviewItem {
  id: string;
  authorName: string;
  rating: number;
  commentAr: string;
  createdAt: string;
}

export interface MyCourseReviewState {
  rating: number;
  commentAr: string;
  status: "pending" | "approved" | "rejected";
}

export function CourseReviewsSection({
  courseId,
  courseSlug,
  approvedReviews,
  isEnrolled,
  myReview,
}: {
  courseId: string;
  courseSlug: string;
  approvedReviews: PublicCourseReviewItem[];
  isEnrolled: boolean;
  myReview: MyCourseReviewState | null;
}) {
  const [rating, setRating] = useState(myReview?.rating ?? 5);
  const [comment, setComment] = useState(myReview?.commentAr ?? "");
  const [statusLabel, setStatusLabel] = useState<string | null>(
    myReview?.status === "pending"
      ? "تقييمك قيد المراجعة من الإدارة."
      : myReview?.status === "approved"
        ? "تقييمك منشور حالياً."
        : myReview?.status === "rejected"
          ? "تم رفض التقييم السابق؛ يمكنك تعديله وإعادة الإرسال."
          : null
  );
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const avgRating =
    approvedReviews.length > 0
      ? (
          approvedReviews.reduce((acc, r) => acc + r.rating, 0) /
          approvedReviews.length
        ).toFixed(1)
      : null;

  return (
    <section
      aria-labelledby="course-reviews-heading"
      className="space-y-4 pt-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquareQuote
            className="h-5 w-5 text-[var(--accent-gold)]"
            aria-hidden="true"
          />
          <h2
            id="course-reviews-heading"
            className="font-display text-xl font-bold text-[var(--text-primary)]"
          >
            آراء الطلاب المسجلين
          </h2>
        </div>

        {avgRating && (
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-3 py-1 text-xs font-semibold text-[var(--text-primary)]">
            <Star
              className="h-3.5 w-3.5 fill-[var(--accent-gold)] text-[var(--accent-gold)]"
              aria-hidden="true"
            />
            <span>
              {formatDigits(avgRating)} ({formatDigits(approvedReviews.length)})
            </span>
          </div>
        )}
      </div>

      {approvedReviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center text-sm text-[var(--text-muted)]">
          لا توجد مراجعات معتمدة لهذه الدورة بعد.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {approvedReviews.map((review) => (
            <article
              key={review.id}
              className="space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  {review.authorName}
                </p>
                <div
                  className="flex items-center gap-0.5"
                  aria-label={`التقييم ${review.rating} من 5`}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={`h-3.5 w-3.5 ${
                        n <= review.rating
                          ? "fill-[var(--accent-gold)] text-[var(--accent-gold)]"
                          : "text-[var(--border-subtle)]"
                      }`}
                      aria-hidden="true"
                    />
                  ))}
                </div>
              </div>
              <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                {review.commentAr}
              </p>
            </article>
          ))}
        </div>
      )}

      {isEnrolled && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setFeedback(null);
            startTransition(async () => {
              const res = await submitCourseReviewAction({
                courseId,
                courseSlug,
                rating,
                commentAr: comment,
              });
              if (!res.ok) {
                setFeedback({ ok: false, text: res.error });
                return;
              }
              setStatusLabel("تقييمك قيد المراجعة من الإدارة.");
              setFeedback({ ok: true, text: res.message });
            });
          }}
          className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              أضف تقييمك للدورة
            </h3>
            {statusLabel && (
              <span className="text-[11px] font-medium text-[var(--accent-gold)]">
                {statusLabel}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-[var(--text-muted)]">التقييم:</span>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setRating(n)}
                aria-label={`${n} نجوم`}
                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-transparent hover:border-[var(--border-gold)]"
              >
                <Star
                  className={`h-4 w-4 ${
                    n <= rating
                      ? "fill-[var(--accent-gold)] text-[var(--accent-gold)]"
                      : "text-[var(--text-muted)]"
                  }`}
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>

          <label className="block space-y-1 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">
              رأيك وتجربتك في الدورة (يُنشر بعد المراجعة)
            </span>
            <textarea
              rows={3}
              required
              minLength={10}
              maxLength={800}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="اكتب تجربتك بوضوح في المنهج والشرح..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2 text-xs"
            />
          </label>

          {feedback && (
            <p
              className={`rounded-xl px-3 py-2 text-xs ${
                feedback.ok
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : "bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {feedback.text}
            </p>
          )}

          <button
            type="submit"
            disabled={isPending}
            className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--accent-primary)] px-5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] disabled:opacity-60"
          >
            {isPending ? "جاري الإرسال..." : "إرسال التقييم للمراجعة"}
          </button>
        </form>
      )}
    </section>
  );
}

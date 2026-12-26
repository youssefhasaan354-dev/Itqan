export type RecitationGrade =
  "excellent" | "very_good" | "needs_review" | "repeat";

export const RECITATION_GRADE_META: Record<
  RecitationGrade,
  {
    labelAr: string;
    baseDays: number;
    ratingValue: number;
    resetsStreak: boolean;
  }
> = {
  excellent: {
    labelAr: "ممتاز",
    baseDays: 7,
    ratingValue: 5,
    resetsStreak: false,
  },
  very_good: {
    labelAr: "جيد جداً",
    baseDays: 3,
    ratingValue: 4,
    resetsStreak: true,
  },
  needs_review: {
    labelAr: "يحتاج مراجعة",
    baseDays: 1,
    ratingValue: 3,
    resetsStreak: true,
  },
  repeat: {
    labelAr: "إعادة",
    baseDays: 0,
    ratingValue: 2,
    resetsStreak: true,
  },
};

export interface SpacedReviewResult {
  nextConsecutiveExcellent: number;
  intervalDays: number;
  nextReviewDate: string; // YYYY-MM-DD (UTC)
  assignmentStatus: "approved" | "needs_revision";
  submissionStatus: "approved" | "retry";
}

/**
 * Pure spaced-review calculator:
 * - excellent: 7d -> 14d (2nd consecutive) -> 30d (3rd+ consecutive)
 * - very_good: 3d (resets consecutive excellent)
 * - needs_review: 1d (resets consecutive excellent)
 * - repeat: 0d / same day (resets consecutive excellent)
 * Teachers can optionally override `nextReviewDate`.
 */
export function computeSpacedReviewSchedule(params: {
  grade: RecitationGrade;
  previousConsecutiveExcellent: number;
  reviewedOnDate?: Date;
  overrideNextReviewDate?: string | null;
}): SpacedReviewResult {
  const { grade, previousConsecutiveExcellent } = params;
  const baseDate = params.reviewedOnDate ?? new Date();
  const safePrev = Math.max(0, Math.floor(previousConsecutiveExcellent));

  let nextStreak = 0;
  let intervalDays = RECITATION_GRADE_META[grade].baseDays;

  if (grade === "excellent") {
    nextStreak = safePrev + 1;
    if (nextStreak === 1) {
      intervalDays = 7;
    } else if (nextStreak === 2) {
      intervalDays = 14;
    } else {
      intervalDays = 30;
    }
  }

  let nextReviewDate: string;
  if (
    params.overrideNextReviewDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.overrideNextReviewDate.trim())
  ) {
    nextReviewDate = params.overrideNextReviewDate.trim();
  } else {
    const target = new Date(
      Date.UTC(
        baseDate.getUTCFullYear(),
        baseDate.getUTCMonth(),
        baseDate.getUTCDate() + intervalDays
      )
    );
    nextReviewDate = target.toISOString().slice(0, 10);
  }

  const isPassing = grade === "excellent" || grade === "very_good";
  return {
    nextConsecutiveExcellent: nextStreak,
    intervalDays,
    nextReviewDate,
    assignmentStatus: isPassing ? "approved" : "needs_revision",
    submissionStatus: isPassing ? "approved" : "retry",
  };
}

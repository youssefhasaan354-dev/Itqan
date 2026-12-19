export const MAX_ALLOWED_PLAYBACK_RATE = 2;
export const MAX_INITIAL_WATCH_SECONDS = 90;
export const PROGRESS_JITTER_SECONDS = 15;
export const MIN_COMPLETION_ELAPSED_SECONDS = 10;

export interface ExistingProgressSnapshot {
  createdAt: string;
  updatedAt: string;
  watchedSeconds: number;
  completed: boolean;
  completedAt: string | null;
}

export interface ProgressEvaluationInput {
  nowMs: number;
  inputWatchedSeconds: number;
  inputDeltaSeconds: number;
  inputCompleted?: boolean;
  playbackRate?: number;
  lessonDurationSeconds: number | null;
  completionThresholdPct: number;
  videoOpenMode: "embed" | "external";
  existing: ExistingProgressSnapshot | null;
}

export type ProgressEvaluationResult =
  | {
      ok: true;
      nextWatchedSeconds: number;
      nextCompleted: boolean;
      becameCompleted: boolean;
      effectiveDeltaSeconds: number;
    }
  | {
      ok: false;
      error: string;
      suspiciousReason:
        | "single_claim_completion"
        | "impossible_initial_jump"
        | "impossible_time_jump"
        | "completion_threshold_not_met";
      auditDetails: Record<string, unknown>;
    };

/**
 * Enforces server-side elapsed-time and playback-rate bounds on lesson progress
 * updates, rejects impossible forward jumps and single-request completion claims,
 * and computes verified next progress state.
 */
export function evaluateLessonProgressUpdate(
  params: ProgressEvaluationInput
): ProgressEvaluationResult {
  const {
    nowMs,
    inputWatchedSeconds,
    inputDeltaSeconds,
    inputCompleted,
    playbackRate = 1,
    lessonDurationSeconds,
    completionThresholdPct,
    videoOpenMode,
    existing,
  } = params;

  const safeRate = Math.max(
    0.5,
    Math.min(
      MAX_ALLOWED_PLAYBACK_RATE,
      Number.isFinite(playbackRate) ? playbackRate : 1
    )
  );
  // Allow 1x floor so normal pauses/resumes at slower speeds (0.75x) aren't penalized negatively
  const boundingRate = Math.max(1, safeRate);

  if (!existing) {
    if (inputCompleted === true) {
      return {
        ok: false,
        error:
          "لا يمكن تسجيل إتمام الدرس من طلب واحد؛ يلزم متابعة المشاهدة للتحقق من المدة.",
        suspiciousReason: "single_claim_completion",
        auditDetails: {
          inputWatchedSeconds,
          inputDeltaSeconds,
          inputCompleted,
        },
      };
    }

    if (
      inputWatchedSeconds > MAX_INITIAL_WATCH_SECONDS ||
      inputDeltaSeconds > MAX_INITIAL_WATCH_SECONDS
    ) {
      return {
        ok: false,
        error: "قفزة غير صالحة في مدة المشاهدة الأولية.",
        suspiciousReason: "impossible_initial_jump",
        auditDetails: {
          inputWatchedSeconds,
          inputDeltaSeconds,
          maxAllowedInitialSeconds: MAX_INITIAL_WATCH_SECONDS,
        },
      };
    }

    return {
      ok: true,
      nextWatchedSeconds: Math.max(0, inputWatchedSeconds),
      nextCompleted: false,
      becameCompleted: false,
      effectiveDeltaSeconds: Math.min(
        inputDeltaSeconds,
        MAX_INITIAL_WATCH_SECONDS
      ),
    };
  }

  const prevUpdatedMs = Date.parse(existing.updatedAt);
  const elapsedSec = Number.isFinite(prevUpdatedMs)
    ? Math.max(0, (nowMs - prevUpdatedMs) / 1000)
    : 0;

  const maxAllowedGain =
    Math.ceil(elapsedSec * boundingRate) + PROGRESS_JITTER_SECONDS;
  const requestedGain = Math.max(
    0,
    inputWatchedSeconds - existing.watchedSeconds
  );

  if (requestedGain > maxAllowedGain || inputDeltaSeconds > maxAllowedGain) {
    return {
      ok: false,
      error: "تم رصد قفزة غير متوافقة مع الزمن الفعلي للمشاهدة.",
      suspiciousReason: "impossible_time_jump",
      auditDetails: {
        prevWatchedSeconds: existing.watchedSeconds,
        inputWatchedSeconds,
        inputDeltaSeconds,
        requestedGain,
        elapsedSeconds: Number(elapsedSec.toFixed(2)),
        boundingRate,
        maxAllowedGain,
      },
    };
  }

  const nextWatched = Math.max(existing.watchedSeconds, inputWatchedSeconds);
  const nextCompleted =
    inputCompleted !== undefined ? inputCompleted : existing.completed;
  const becameCompleted = nextCompleted && !existing.completed;

  if (becameCompleted) {
    const createdMs = Date.parse(existing.createdAt);
    const totalElapsedSinceStart = Number.isFinite(createdMs)
      ? Math.max(0, (nowMs - createdMs) / 1000)
      : elapsedSec;

    const safeThreshold = Math.max(
      50,
      Math.min(100, completionThresholdPct || 80)
    );
    const hasKnownDuration =
      videoOpenMode !== "external" &&
      typeof lessonDurationSeconds === "number" &&
      lessonDurationSeconds > 0;

    if (hasKnownDuration) {
      const requiredWatched = Math.floor(
        (lessonDurationSeconds * safeThreshold) / 100
      );
      if (
        nextWatched < requiredWatched ||
        totalElapsedSinceStart * MAX_ALLOWED_PLAYBACK_RATE +
          PROGRESS_JITTER_SECONDS <
          requiredWatched
      ) {
        return {
          ok: false,
          error: `يلزم مشاهدة ${safeThreshold}% على الأقل من الدرس قبل تسجيل الإتمام.`,
          suspiciousReason: "completion_threshold_not_met",
          auditDetails: {
            nextWatched,
            requiredWatched,
            lessonDurationSeconds,
            thresholdPct: safeThreshold,
            totalElapsedSinceStart: Number(totalElapsedSinceStart.toFixed(2)),
          },
        };
      }
    } else if (totalElapsedSinceStart < MIN_COMPLETION_ELAPSED_SECONDS) {
      return {
        ok: false,
        error: "يرجى إمضاء وقت كافٍ في دراسة الدرس قبل تسجيل الإتمام.",
        suspiciousReason: "completion_threshold_not_met",
        auditDetails: {
          nextWatched,
          totalElapsedSinceStart: Number(totalElapsedSinceStart.toFixed(2)),
          minRequiredElapsedSeconds: MIN_COMPLETION_ELAPSED_SECONDS,
        },
      };
    }
  }

  return {
    ok: true,
    nextWatchedSeconds: nextWatched,
    nextCompleted,
    becameCompleted,
    effectiveDeltaSeconds: Math.min(inputDeltaSeconds, maxAllowedGain),
  };
}

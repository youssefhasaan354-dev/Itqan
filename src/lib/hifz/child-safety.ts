import { formatDigits } from "@/lib/numerals";

export const GUARDIAN_CONSENT_BASE_VERSION = "v2.0-ar-2026-12";

export function buildGuardianConsentVersion(
  reviewedDays: number,
  unreviewedDays: number
): string {
  const safeReviewed = Math.max(1, Math.floor(reviewedDays));
  const safeUnreviewed = Math.max(1, Math.floor(unreviewedDays));
  return `${GUARDIAN_CONSENT_BASE_VERSION}:r${safeReviewed}:u${safeUnreviewed}`;
}

export function buildGuardianConsentText(
  reviewedDays: number,
  unreviewedDays: number
): string {
  const reviewedLabel = formatDigits(
    Math.max(1, Math.floor(reviewedDays)),
    "arabic_indic"
  );
  const unreviewedLabel = formatDigits(
    Math.max(1, Math.floor(unreviewedDays)),
    "arabic_indic"
  );
  return `أقرّ بصفتي ولي الأمر الشرعي للطالب القاصر بموافقتي الصريحة على تسجيل صوت الطالب في تلاوة القرآن الكريم ورفعه على منصة أثر القرآن لأغراض التصحيح والمتابعة التربوية حصراً من قِبل المعلم المكلّف والإدارة، مع بقاء التسجيلات في حاوية خاصة غير متاحة للعامة، وحذف التسجيل تلقائياً بعد (${reviewedLabel} يوماً بعد المراجعة أو ${unreviewedLabel} يوماً إذا لم يُراجع)، وحقي الكامل في سحب هذه الموافقة في أي وقت لحذف جميع التسجيلات فوراً.`;
}

export const GUARDIAN_CONSENT_TEXT_VERSION = buildGuardianConsentVersion(
  90,
  180
);
export const GUARDIAN_CONSENT_TEXT_AR = buildGuardianConsentText(90, 180);

export const MAX_RECITATION_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_RECITATION_DURATION_SECONDS = 300; // 5 minutes

export const ALLOWED_RECITATION_UPLOAD_MIMES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/x-m4a",
  "audio/aac",
  "audio/ogg",
]);

export type RecordingEligibilityReason =
  | "eligible"
  | "legal_review_disabled"
  | "missing_birth_year"
  | "guardian_consent_required"
  | "guardian_consent_pending"
  | "guardian_consent_rejected"
  | "guardian_consent_withdrawn"
  | "guardian_consent_retention_extended";

export function isMinorBirthYear(
  birthYear: number | null | undefined,
  currentYear: number = new Date().getUTCFullYear()
): boolean | null {
  if (typeof birthYear !== "number" || !Number.isInteger(birthYear)) {
    return null;
  }
  // Using birth year only without month/day means a user at (currentYear - birthYear === 18) can still be 17.
  return currentYear - birthYear <= 18;
}

export function evaluateRecitationRecordingEligibility(params: {
  legalApproved: boolean;
  birthYear: number | null | undefined;
  consentStatus:
    "pending" | "approved" | "rejected" | "withdrawn" | "superseded" | null;
  currentYear?: number;
  configuredRetentionReviewed?: number;
  configuredRetentionUnreviewed?: number;
  consentRetentionReviewedSnapshot?: number | null;
  consentRetentionUnreviewedSnapshot?: number | null;
  consentVersion?: string | null;
}): {
  allowed: boolean;
  reason: RecordingEligibilityReason;
  isMinor: boolean | null;
} {
  const isMinor = isMinorBirthYear(params.birthYear, params.currentYear);

  if (!params.legalApproved) {
    return { allowed: false, reason: "legal_review_disabled", isMinor };
  }
  if (isMinor === null) {
    return { allowed: false, reason: "missing_birth_year", isMinor: null };
  }
  if (!isMinor) {
    return { allowed: true, reason: "eligible", isMinor: false };
  }
  if (params.consentStatus === "approved") {
    const confRev = params.configuredRetentionReviewed;
    const confUnrev = params.configuredRetentionUnreviewed;
    const snapRev = params.consentRetentionReviewedSnapshot;
    const snapUnrev = params.consentRetentionUnreviewedSnapshot;
    const hasLongerReviewed =
      typeof confRev === "number" && (snapRev == null || confRev > snapRev);
    const hasLongerUnreviewed =
      typeof confUnrev === "number" &&
      (snapUnrev == null || confUnrev > snapUnrev);
    const isOutdatedBaseVersion =
      typeof params.consentVersion === "string" &&
      !params.consentVersion.startsWith(GUARDIAN_CONSENT_BASE_VERSION);

    if (hasLongerReviewed || hasLongerUnreviewed || isOutdatedBaseVersion) {
      return {
        allowed: false,
        reason: "guardian_consent_retention_extended",
        isMinor: true,
      };
    }
    return { allowed: true, reason: "eligible", isMinor: true };
  }
  if (params.consentStatus === "pending") {
    return {
      allowed: false,
      reason: "guardian_consent_pending",
      isMinor: true,
    };
  }
  if (params.consentStatus === "rejected") {
    return {
      allowed: false,
      reason: "guardian_consent_rejected",
      isMinor: true,
    };
  }
  if (params.consentStatus === "withdrawn") {
    return {
      allowed: false,
      reason: "guardian_consent_withdrawn",
      isMinor: true,
    };
  }
  return {
    allowed: false,
    reason: "guardian_consent_required",
    isMinor: true,
  };
}

export function normalizeRecitationMime(rawMime: string): string {
  // Strip codec parameters like "audio/webm;codecs=opus" or "audio/mp4;codecs=mp4a.40.2"
  return rawMime.split(";")[0]!.trim().toLowerCase();
}

export function validateRecitationAudioMeta(params: {
  mimeType: string;
  sizeBytes: number;
  durationSeconds: number;
}):
  | {
      valid: true;
      normalizedMime: string;
      extension: "webm" | "m4a" | "aac" | "ogg";
    }
  | { valid: false; error: string } {
  const normalized = normalizeRecitationMime(params.mimeType);
  if (!ALLOWED_RECITATION_UPLOAD_MIMES.has(normalized)) {
    return {
      valid: false,
      error:
        "صيغة التسجيل غير مدعومة. الصيغ المسموحة: WebM (Opus) أو MP4/M4A أو AAC أو OGG فقط.",
    };
  }

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { valid: false, error: "ملف التسجيل فارغ أو غير صالح." };
  }
  if (params.sizeBytes > MAX_RECITATION_AUDIO_BYTES) {
    return {
      valid: false,
      error: "حجم التسجيل الصوتي يتجاوز الحد الأقصى المسموح (١٠ ميجابايت).",
    };
  }

  if (
    !Number.isFinite(params.durationSeconds) ||
    params.durationSeconds <= 0 ||
    params.durationSeconds > MAX_RECITATION_DURATION_SECONDS
  ) {
    return {
      valid: false,
      error: "مدة التسجيل الصوتي يجب أن لا تتجاوز ٥ دقائق (٣٠٠ ثانية).",
    };
  }

  const extMap: Record<string, "webm" | "m4a" | "aac" | "ogg"> = {
    "audio/webm": "webm",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/aac": "aac",
    "audio/ogg": "ogg",
  };

  return {
    valid: true,
    normalizedMime: normalized === "audio/x-m4a" ? "audio/mp4" : normalized,
    extension: extMap[normalized] ?? "webm",
  };
}

export const DEFAULT_RETENTION_DAYS_REVIEWED = 90;
export const DEFAULT_RETENTION_DAYS_UNREVIEWED = 180;

export function isRecitationAudioExpired(
  row: {
    reviewed_at: string | null;
    created_at: string;
  },
  retention: {
    reviewedDays: number;
    unreviewedDays: number;
  },
  nowMs: number = Date.now()
): boolean {
  const dayMs = 24 * 60 * 60 * 1000;
  if (row.reviewed_at) {
    const reviewedMs = new Date(row.reviewed_at).getTime();
    if (!Number.isFinite(reviewedMs)) return false;
    return reviewedMs <= nowMs - retention.reviewedDays * dayMs;
  }
  const createdMs = new Date(row.created_at).getTime();
  if (!Number.isFinite(createdMs)) return false;
  return createdMs <= nowMs - retention.unreviewedDays * dayMs;
}

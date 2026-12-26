import { describe, expect, it } from "vitest";
import {
  evaluateRecitationRecordingEligibility,
  GUARDIAN_CONSENT_TEXT_VERSION,
  isMinorBirthYear,
  isRecitationAudioExpired,
  MAX_RECITATION_AUDIO_BYTES,
  MAX_RECITATION_DURATION_SECONDS,
  normalizeRecitationMime,
  validateRecitationAudioMeta,
} from "@/lib/hifz/child-safety";
import { computeSpacedReviewSchedule } from "@/lib/hifz/spaced-review";
import { validateMediaHeaderBytes } from "@/lib/security/file-validation";

describe("Prompt 3.0 Phase 2 — Spaced Review, Child Safety & Recitation Audio Validation", () => {
  it("computes spaced review intervals for excellent streak progression and other grades", () => {
    const base = new Date("2026-12-01T10:00:00Z");

    const ex1 = computeSpacedReviewSchedule({
      grade: "excellent",
      previousConsecutiveExcellent: 0,
      reviewedOnDate: base,
    });
    expect(ex1.intervalDays).toBe(7);
    expect(ex1.nextConsecutiveExcellent).toBe(1);
    expect(ex1.nextReviewDate).toBe("2026-12-08");
    expect(ex1.assignmentStatus).toBe("approved");
    expect(ex1.submissionStatus).toBe("approved");

    const ex2 = computeSpacedReviewSchedule({
      grade: "excellent",
      previousConsecutiveExcellent: 1,
      reviewedOnDate: base,
    });
    expect(ex2.intervalDays).toBe(14);
    expect(ex2.nextConsecutiveExcellent).toBe(2);
    expect(ex2.nextReviewDate).toBe("2026-12-15");

    const ex3 = computeSpacedReviewSchedule({
      grade: "excellent",
      previousConsecutiveExcellent: 2,
      reviewedOnDate: base,
    });
    expect(ex3.intervalDays).toBe(30);
    expect(ex3.nextConsecutiveExcellent).toBe(3);
    expect(ex3.nextReviewDate).toBe("2026-12-31");

    const vg = computeSpacedReviewSchedule({
      grade: "very_good",
      previousConsecutiveExcellent: 2,
      reviewedOnDate: base,
    });
    expect(vg.intervalDays).toBe(3);
    expect(vg.nextConsecutiveExcellent).toBe(0);
    expect(vg.nextReviewDate).toBe("2026-12-04");
    expect(vg.assignmentStatus).toBe("approved");

    const nr = computeSpacedReviewSchedule({
      grade: "needs_review",
      previousConsecutiveExcellent: 2,
      reviewedOnDate: base,
    });
    expect(nr.intervalDays).toBe(1);
    expect(nr.nextConsecutiveExcellent).toBe(0);
    expect(nr.nextReviewDate).toBe("2026-12-02");
    expect(nr.assignmentStatus).toBe("needs_revision");
    expect(nr.submissionStatus).toBe("retry");

    const rep = computeSpacedReviewSchedule({
      grade: "repeat",
      previousConsecutiveExcellent: 1,
      reviewedOnDate: base,
    });
    expect(rep.intervalDays).toBe(0);
    expect(rep.nextConsecutiveExcellent).toBe(0);
    expect(rep.nextReviewDate).toBe("2026-12-01");
    expect(rep.assignmentStatus).toBe("needs_revision");
    expect(rep.submissionStatus).toBe("retry");

    const overridden = computeSpacedReviewSchedule({
      grade: "excellent",
      previousConsecutiveExcellent: 0,
      reviewedOnDate: base,
      overrideNextReviewDate: "2027-01-10",
    });
    expect(overridden.nextReviewDate).toBe("2027-01-10");
  });

  it("enforces child safety: legal flag, birth year, admin-approved guardian consent, and withdrawal", () => {
    expect(GUARDIAN_CONSENT_TEXT_VERSION).toMatch(/^v2\./);
    expect(isMinorBirthYear(null)).toBeNull();
    expect(isMinorBirthYear(2012, 2026)).toBe(true);
    expect(isMinorBirthYear(2005, 2026)).toBe(false);

    // Legal flag disabled blocks everyone
    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: false,
        birthYear: 1995,
        consentStatus: null,
        currentYear: 2026,
      })
    ).toEqual({
      allowed: false,
      reason: "legal_review_disabled",
      isMinor: false,
    });

    // Missing birth year blocks
    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: null,
        consentStatus: null,
        currentYear: 2026,
      })
    ).toEqual({
      allowed: false,
      reason: "missing_birth_year",
      isMinor: null,
    });

    // Under-18 without, pending, rejected, withdrawn vs admin-approved
    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: 2014,
        consentStatus: null,
        currentYear: 2026,
      }).reason
    ).toBe("guardian_consent_required");

    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: 2014,
        consentStatus: "pending",
        currentYear: 2026,
      }).reason
    ).toBe("guardian_consent_pending");

    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: 2014,
        consentStatus: "rejected",
        currentYear: 2026,
      }).reason
    ).toBe("guardian_consent_rejected");

    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: 2014,
        consentStatus: "withdrawn",
        currentYear: 2026,
      }).reason
    ).toBe("guardian_consent_withdrawn");

    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: 2014,
        consentStatus: "approved",
        currentYear: 2026,
      })
    ).toEqual({ allowed: true, reason: "eligible", isMinor: true });

    // Adult (18+) is eligible once legal flag is approved
    expect(
      evaluateRecitationRecordingEligibility({
        legalApproved: true,
        birthYear: 2000,
        consentStatus: null,
        currentYear: 2026,
      })
    ).toEqual({ allowed: true, reason: "eligible", isMinor: false });
  });

  it("validates audio codecs, 5-min duration, 10MB size, and WebM/MP4 magic bytes", () => {
    expect(normalizeRecitationMime("audio/webm;codecs=opus")).toBe(
      "audio/webm"
    );
    expect(normalizeRecitationMime("audio/mp4;codecs=mp4a.40.2")).toBe(
      "audio/mp4"
    );

    const webmMeta = validateRecitationAudioMeta({
      mimeType: "audio/webm;codecs=opus",
      sizeBytes: 256_000,
      durationSeconds: 300,
    });
    expect(webmMeta).toEqual({
      valid: true,
      normalizedMime: "audio/webm",
      extension: "webm",
    });

    const iosMeta = validateRecitationAudioMeta({
      mimeType: "audio/mp4",
      sizeBytes: 512_000,
      durationSeconds: 120,
    });
    expect(iosMeta).toEqual({
      valid: true,
      normalizedMime: "audio/mp4",
      extension: "m4a",
    });

    expect(
      validateRecitationAudioMeta({
        mimeType: "audio/webm",
        sizeBytes: MAX_RECITATION_AUDIO_BYTES + 1,
        durationSeconds: 60,
      }).valid
    ).toBe(false);

    expect(
      validateRecitationAudioMeta({
        mimeType: "audio/mp4",
        sizeBytes: 1000,
        durationSeconds: MAX_RECITATION_DURATION_SECONDS + 1,
      }).valid
    ).toBe(false);

    expect(
      validateRecitationAudioMeta({
        mimeType: "text/html",
        sizeBytes: 1000,
        durationSeconds: 10,
      }).valid
    ).toBe(false);

    // Magic bytes: WebM EBML header & MP4/M4A ftyp header
    const validWebm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42]);
    expect(validateMediaHeaderBytes(validWebm, "audio/webm").valid).toBe(true);
    expect(validateMediaHeaderBytes(validWebm, "audio/mp4").valid).toBe(false);

    const validMp4 = new Uint8Array([
      0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20,
    ]);
    expect(validateMediaHeaderBytes(validMp4, "audio/mp4").valid).toBe(true);

    const spoofedScript = new Uint8Array(
      Buffer.from("<script>alert(1)</script>")
    );
    expect(validateMediaHeaderBytes(spoofedScript, "audio/webm").valid).toBe(
      false
    );
  });

  it("evaluates configurable 90-day reviewed and 180-day unreviewed audio retention cutoffs", () => {
    const nowMs = new Date("2026-12-25T00:00:00Z").getTime();
    const retention = { reviewedDays: 90, unreviewedDays: 180 };

    // Reviewed 89 days ago -> keep
    expect(
      isRecitationAudioExpired(
        {
          created_at: "2026-09-01T00:00:00Z",
          reviewed_at: "2026-09-27T00:00:00Z",
        },
        retention,
        nowMs
      )
    ).toBe(false);

    // Reviewed 91 days ago -> expire
    expect(
      isRecitationAudioExpired(
        {
          created_at: "2026-09-01T00:00:00Z",
          reviewed_at: "2026-09-24T00:00:00Z",
        },
        retention,
        nowMs
      )
    ).toBe(true);

    // Unreviewed 179 days ago -> keep
    expect(
      isRecitationAudioExpired(
        {
          created_at: "2026-06-30T00:00:00Z",
          reviewed_at: null,
        },
        retention,
        nowMs
      )
    ).toBe(false);

    // Unreviewed 181 days ago -> expire
    expect(
      isRecitationAudioExpired(
        {
          created_at: "2026-06-26T00:00:00Z",
          reviewed_at: null,
        },
        retention,
        nowMs
      )
    ).toBe(true);
  });
});

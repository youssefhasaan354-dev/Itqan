import { describe, expect, it } from "vitest";
import { evaluateLessonProgressUpdate } from "@/features/learn/progress-guard";
import {
  buildStorageFileSizeExceededMessage,
  resolveAudioStorageMaxFileBytes,
} from "@/lib/audio/storage-limits";
import {
  decryptBackupBuffer,
  encryptBackupBuffer,
} from "@/lib/security/backup-crypto";

describe("Additional Fix A — Server-Side Lesson Progress Bounds", () => {
  const T0 = Date.parse("2026-12-19T12:00:00.000Z");

  it("allows bounded initial watch save and rejects single-claim completion or huge initial jump", () => {
    const validInit = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 15,
      inputDeltaSeconds: 15,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: null,
    });
    expect(validInit.ok).toBe(true);

    const singleClaimDone = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 20,
      inputDeltaSeconds: 20,
      inputCompleted: true,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "external",
      existing: null,
    });
    expect(singleClaimDone.ok).toBe(false);
    if (!singleClaimDone.ok) {
      expect(singleClaimDone.suspiciousReason).toBe("single_claim_completion");
    }

    const hugeJump = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 500,
      inputDeltaSeconds: 500,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: null,
    });
    expect(hugeJump.ok).toBe(false);
    if (!hugeJump.ok) {
      expect(hugeJump.suspiciousReason).toBe("impossible_initial_jump");
    }
  });

  it("bounds watched seconds increase by real elapsed wall-clock time and playback rate (max 2x)", () => {
    const existing = {
      createdAt: "2026-12-19T11:55:00.000Z",
      updatedAt: "2026-12-19T11:59:50.000Z", // 10 seconds before T0
      watchedSeconds: 100,
      completed: false,
      completedAt: null,
    };

    // At 1x speed over 10s real time (+15s jitter = 25s max gain): +35s must be rejected
    const oneXJump = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 135,
      inputDeltaSeconds: 35,
      playbackRate: 1,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing,
    });
    expect(oneXJump.ok).toBe(false);
    if (!oneXJump.ok) {
      expect(oneXJump.suspiciousReason).toBe("impossible_time_jump");
    }

    // At 2x speed over 10s real time (+15s jitter = 35s max gain): +35s is allowed
    const twoXValid = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 135,
      inputDeltaSeconds: 35,
      playbackRate: 2,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing,
    });
    expect(twoXValid.ok).toBe(true);

    // Even if client lies about playbackRate: 10, server caps at 2x so +60s in 10s is rejected
    const fakeRateJump = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 160,
      inputDeltaSeconds: 60,
      playbackRate: 10,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing,
    });
    expect(fakeRateJump.ok).toBe(false);
  });

  it("blocks premature completion below duration threshold and permits verified completion", () => {
    const tooEarly = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 120,
      inputDeltaSeconds: 10,
      inputCompleted: true,
      playbackRate: 1,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T11:50:00.000Z",
        updatedAt: "2026-12-19T11:59:45.000Z",
        watchedSeconds: 110,
        completed: false,
        completedAt: null,
      },
    });
    expect(tooEarly.ok).toBe(false);
    if (!tooEarly.ok) {
      expect(tooEarly.suspiciousReason).toBe("completion_threshold_not_met");
    }

    const validDone = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 500,
      inputDeltaSeconds: 15,
      inputCompleted: true,
      playbackRate: 1,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T11:50:00.000Z", // 600s real elapsed
        updatedAt: "2026-12-19T11:59:45.000Z", // 15s since last save
        watchedSeconds: 485,
        completed: false,
        completedAt: null,
      },
    });
    expect(validDone.ok).toBe(true);
    if (validDone.ok) {
      expect(validDone.nextCompleted).toBe(true);
      expect(validDone.becameCompleted).toBe(true);
    }
  });

  it("handles real-time manual scenarios: short lesson, resume, rewind, 2x speed, and skipping", () => {
    // 1) Short lesson (25s): initial single claim rejected, completes after real elapsed >= 20s (80%)
    const shortInitFail = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 20,
      inputDeltaSeconds: 20,
      inputCompleted: true,
      lessonDurationSeconds: 25,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: null,
    });
    expect(shortInitFail.ok).toBe(false);

    const shortComplete = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 22,
      inputDeltaSeconds: 12,
      inputCompleted: true,
      playbackRate: 1,
      lessonDurationSeconds: 25,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T11:59:35.000Z", // 25s real elapsed
        updatedAt: "2026-12-19T11:59:48.000Z", // 12s since last save
        watchedSeconds: 10,
        completed: false,
        completedAt: null,
      },
    });
    expect(shortComplete.ok).toBe(true);
    if (shortComplete.ok) {
      expect(shortComplete.nextCompleted).toBe(true);
    }

    // 2) Resume: returning after 1 hour idle & watching +15s advances smoothly
    const resumeRes = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 195,
      inputDeltaSeconds: 15,
      playbackRate: 1,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T10:50:00.000Z",
        updatedAt: "2026-12-19T10:59:45.000Z", // 1h ago
        watchedSeconds: 180,
        completed: false,
        completedAt: null,
      },
    });
    expect(resumeRes.ok).toBe(true);
    if (resumeRes.ok) {
      expect(resumeRes.nextWatchedSeconds).toBe(195);
    }

    // 3) Rewind: seeking backwards from 200s -> 60s and playing 15s keeps max watched at 200s
    const rewindRes = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 75,
      inputDeltaSeconds: 15,
      playbackRate: 1,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T11:55:00.000Z",
        updatedAt: "2026-12-19T11:59:45.000Z",
        watchedSeconds: 200,
        completed: false,
        completedAt: null,
      },
    });
    expect(rewindRes.ok).toBe(true);
    if (rewindRes.ok) {
      expect(rewindRes.nextWatchedSeconds).toBe(200);
      expect(rewindRes.effectiveDeltaSeconds).toBe(15);
    }

    // 4) 2x speed: 15s elapsed allows +30s watched (+15s jitter) cleanly
    const twoXRes = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 130,
      inputDeltaSeconds: 30,
      playbackRate: 2,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T11:58:00.000Z",
        updatedAt: "2026-12-19T11:59:45.000Z",
        watchedSeconds: 100,
        completed: false,
        completedAt: null,
      },
    });
    expect(twoXRes.ok).toBe(true);

    // 5) Skipping: scrubbing forward from 20s to 500s in 4s is rejected as impossible_time_jump
    const skipReject = evaluateLessonProgressUpdate({
      nowMs: T0,
      inputWatchedSeconds: 500,
      inputDeltaSeconds: 480,
      playbackRate: 1,
      lessonDurationSeconds: 600,
      completionThresholdPct: 80,
      videoOpenMode: "embed",
      existing: {
        createdAt: "2026-12-19T11:59:30.000Z",
        updatedAt: "2026-12-19T11:59:56.000Z", // 4s ago
        watchedSeconds: 20,
        completed: false,
        completedAt: null,
      },
    });
    expect(skipReject.ok).toBe(false);
    if (!skipReject.ok) {
      expect(skipReject.suspiciousReason).toBe("impossible_time_jump");
    }
  });
});

describe("Prompt 2.5 Section 0 — Audio Storage Provider Size Limits", () => {
  it("defaults Supabase limit to 50MB (Free tier) and respects Pro / R2 / Bunny env overrides", () => {
    expect(resolveAudioStorageMaxFileBytes("supabase", {})).toBe(
      50 * 1024 * 1024
    );
    expect(
      resolveAudioStorageMaxFileBytes("supabase", {
        SUPABASE_STORAGE_MAX_FILE_SIZE_MB: "150",
      })
    ).toBe(150 * 1024 * 1024);
    expect(resolveAudioStorageMaxFileBytes("r2", {})).toBe(200 * 1024 * 1024);

    const errMsg = buildStorageFileSizeExceededMessage({
      fileSizeBytes: 85 * 1024 * 1024,
      maxAllowedBytes: 50 * 1024 * 1024,
      provider: "supabase",
    });
    expect(errMsg).toContain("50 ميجابايت");
    expect(errMsg).toContain("Cloudflare R2");
  });
});

describe("Additional Fix B — AES-256-GCM Encrypted Backup Artifacts", () => {
  const strongPass = "Athar-AlQuran-Strong-Passphrase-2026!";

  it("encrypts and decrypts payloads, failing closed on short/wrong passphrases or tampering", () => {
    const plain = Buffer.from("-- SQL DUMP HEADER --\nSELECT 1;", "utf8");

    expect(() => encryptBackupBuffer(plain, "short")).toThrow(/at least 16/);

    const encrypted = encryptBackupBuffer(plain, strongPass);
    expect(encrypted.subarray(0, 8).toString("ascii")).toBe("ATHARBK1");
    expect(encrypted.includes(plain)).toBe(false);

    const decrypted = decryptBackupBuffer(encrypted, strongPass);
    expect(decrypted.toString("utf8")).toBe(plain.toString("utf8"));

    expect(() =>
      decryptBackupBuffer(encrypted, "Wrong-Strong-Passphrase-2026!")
    ).toThrow();

    const tampered = Buffer.from(encrypted);
    tampered[tampered.byteLength - 1] =
      tampered[tampered.byteLength - 1]! ^ 0xff;
    expect(() => decryptBackupBuffer(tampered, strongPass)).toThrow();
  });
});

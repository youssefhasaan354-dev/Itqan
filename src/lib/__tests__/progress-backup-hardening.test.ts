import { describe, expect, it } from "vitest";
import { evaluateLessonProgressUpdate } from "@/features/learn/progress-guard";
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

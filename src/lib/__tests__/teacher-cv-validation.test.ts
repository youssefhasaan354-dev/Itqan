import { describe, expect, it } from "vitest";
import {
  MAX_TEACHER_CV_BYTES,
  validateTeacherCvBytes,
} from "@/lib/auth/cv-validation";

describe("Teacher CV upload validation", () => {
  it("accepts genuine PDF bytes and assigns a random UUID path", () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e]);
    const res = validateTeacherCvBytes("../../my-secret-cv.pdf", pdfBytes);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.mime).toBe("application/pdf");
      expect(res.storagePath).toMatch(/^cvs\/[0-9a-f-]{36}\.pdf$/);
      expect(res.storagePath).not.toContain("my-secret-cv");
      expect(res.storagePath).not.toContain("..");
    }
  });

  it("rejects disguised executables or invalid magic bytes", () => {
    const fakePdf = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03]); // MZ header
    const res = validateTeacherCvBytes("resume.pdf", fakePdf);
    expect(res.ok).toBe(false);
  });

  it("rejects unsupported extensions and oversized files", () => {
    const htmlBytes = new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c]);
    expect(validateTeacherCvBytes("cv.html", htmlBytes).ok).toBe(false);

    const bigPdf = new Uint8Array(MAX_TEACHER_CV_BYTES + 1);
    bigPdf[0] = 0x25;
    bigPdf[1] = 0x50;
    bigPdf[2] = 0x44;
    bigPdf[3] = 0x46;
    expect(validateTeacherCvBytes("big.pdf", bigPdf).ok).toBe(false);
  });
});

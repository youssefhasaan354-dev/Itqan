import { describe, expect, it } from "vitest";
import {
  validateMediaHeaderBytes,
  validateMediaUploadDeclaration,
} from "@/lib/security/file-validation";

describe("Phase 2b media validation (declaration + magic bytes)", () => {
  it("rejects SVG and oversized files before upload preparation", () => {
    const svgRes = validateMediaUploadDeclaration(
      "public-assets",
      "image/svg+xml",
      512
    );
    expect(svgRes.valid).toBe(false);

    const bigImg = validateMediaUploadDeclaration(
      "public-assets",
      "image/png",
      6 * 1024 * 1024
    );
    expect(bigImg.valid).toBe(false);

    const validPdf = validateMediaUploadDeclaration(
      "lesson-media",
      "application/pdf",
      2 * 1024 * 1024
    );
    expect(validPdf).toEqual({ valid: true, extension: "pdf" });
  });

  it("verifies authentic PNG/PDF/MP3 magic bytes and blocks spoofed SVG payloads", () => {
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    expect(validateMediaHeaderBytes(pngBytes, "image/png")).toEqual({
      valid: true,
    });

    const pdfBytes = new TextEncoder().encode("%PDF-1.7\n");
    expect(validateMediaHeaderBytes(pdfBytes, "application/pdf")).toEqual({
      valid: true,
    });

    const mp3Bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
    expect(validateMediaHeaderBytes(mp3Bytes, "audio/mpeg")).toEqual({
      valid: true,
    });

    const spoofedSvg = new TextEncoder().encode("<svg onload=alert(1)></svg>");
    expect(validateMediaHeaderBytes(spoofedSvg, "image/png").valid).toBe(false);
    expect(validateMediaHeaderBytes(spoofedSvg, "application/pdf").valid).toBe(
      false
    );
  });
});

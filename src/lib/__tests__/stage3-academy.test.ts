import { describe, expect, it } from "vitest";
import {
  admissionApplicationSchema,
  assignmentSubmissionSchema,
  libraryItemFormSchema,
} from "@/features/academy/academy-schemas";
import {
  formatCairoDateTime,
  formatDaysOfWeekAr,
  generateVerificationCode,
} from "@/lib/academy/timezone";

describe("Stage 3 Academy Hub schemas & helpers", () => {
  it("requires guardian data and consent for minor applicants (age <= 18 by year)", () => {
    const currentYear = new Date().getFullYear();
    const rejected = admissionApplicationSchema.safeParse({
      fullName: "طالب ناشئ",
      email: "minor@example.com",
      birthYear: currentYear - 15,
      guardianConsent: false,
    });
    expect(rejected.success).toBe(false);

    const accepted = admissionApplicationSchema.safeParse({
      fullName: "طالب ناشئ",
      email: "minor@example.com",
      birthYear: currentYear - 15,
      guardianName: "ولي الأمر",
      guardianPhone: "+201000000000",
      guardianConsent: true,
    });
    expect(accepted.success).toBe(true);
  });

  it("validates assignment submissions require text or allowlisted external link", () => {
    expect(
      assignmentSubmissionSchema.safeParse({
        assignmentId: "00000000-0000-4000-8000-000000000001",
      }).success
    ).toBe(false);

    expect(
      assignmentSubmissionSchema.safeParse({
        assignmentId: "00000000-0000-4000-8000-000000000001",
        submissionUrl: "https://evil.example.com/file.pdf",
      }).success
    ).toBe(false);

    expect(
      assignmentSubmissionSchema.safeParse({
        assignmentId: "00000000-0000-4000-8000-000000000001",
        submissionUrl:
          "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view",
      }).success
    ).toBe(true);
  });

  it("validates library items strictly require HTTPS allowlisted URL", () => {
    expect(
      libraryItemFormSchema.safeParse({
        titleAr: "متن الجزرية",
        category: "mutun",
        externalUrl: "http://drive.google.com/file/d/123456789012/view",
      }).success
    ).toBe(false);

    expect(
      libraryItemFormSchema.safeParse({
        titleAr: "متن الجزرية",
        category: "mutun",
        externalUrl:
          "https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view",
        sourceLicenseNote: "وقف عام",
      }).success
    ).toBe(true);
  });

  it("generates random unguessable verification codes >= 12 chars and formats Cairo time", () => {
    const c1 = generateVerificationCode(14);
    const c2 = generateVerificationCode(14);
    expect(c1.length).toBeGreaterThanOrEqual(14);
    expect(c1).not.toBe(c2);
    expect(formatDaysOfWeekAr([0, 2, 4])).toContain("الأحد");
    expect(formatCairoDateTime("2026-12-27T18:00:00.000Z")).toBeTruthy();
  });
});

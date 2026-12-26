import { describe, expect, it } from "vitest";
import { LAUNCH_MODE_VISIBILITY_DEFAULTS } from "@/config/visibility";
import { TRASH_ENTITY_META } from "@/features/admin/trash-meta";
import { buildCertificateHtmlDocument } from "@/lib/certificates/pdf";
import { scrubSensitiveText } from "@/lib/monitoring/scrub";

describe("Stage 6 — Certificates PDF, Error Monitoring Scrubbing & Admin Trash", () => {
  it("renders self-contained RTL Arabic certificate HTML with QR code and respects privacy opt-out", async () => {
    const publicHtml = await buildCertificateHtmlDocument({
      platformNameAr: "أثر القرآن",
      taglineAr: "أكاديمية تعليم القرآن الكريم",
      studentName: "يوسف حسان",
      hideStudentName: false,
      courseTitleAr: "إتقان أحكام التجويد",
      verificationCode: "ATHAR-9X8K-7M2P-4Q",
      issuedAtIso: "2026-12-26T12:00:00Z",
      verifyUrl: "https://athar.example/certificates/ATHAR-9X8K-7M2P-4Q",
    });

    expect(publicHtml).toContain('lang="ar" dir="rtl"');
    expect(publicHtml).toContain("أثر القرآن");
    expect(publicHtml).toContain("يوسف حسان");
    expect(publicHtml).toContain("إتقان أحكام التجويد");
    expect(publicHtml).toContain("ATHAR-9X8K-7M2P-4Q");
    expect(publicHtml).toContain("<svg");

    const hiddenHtml = await buildCertificateHtmlDocument({
      platformNameAr: "أثر القرآن",
      taglineAr: "أكاديمية تعليم القرآن الكريم",
      studentName: "الاسم السري",
      hideStudentName: true,
      courseTitleAr: "إتقان أحكام التجويد",
      verificationCode: "ATHAR-9X8K-7M2P-4Q",
      issuedAtIso: "2026-12-26T12:00:00Z",
      verifyUrl: "https://athar.example/certificates/ATHAR-9X8K-7M2P-4Q",
    });

    expect(hiddenHtml).not.toContain("الاسم السري");
    expect(hiddenHtml).toContain("طالب أتمّ الدورة بنجاح");
  });

  it("scrubs emails, Postgres URIs, and token patterns before recording error events", () => {
    const fakeToken = ["sb", "secret", "demo123456789"].join("_");
    const raw = `Failed for student@example.com with postgresql://postgres:pass123@db.host/postgres and key ${fakeToken}`;
    const scrubbed = scrubSensitiveText(raw);
    expect(scrubbed).not.toContain("student@example.com");
    expect(scrubbed).not.toContain("pass123");
    expect(scrubbed).not.toContain("demo123456789");
    expect(scrubbed).toContain("[EMAIL]");
    expect(scrubbed).toContain("[DB_URI]");
    expect(scrubbed).toContain("[SUPABASE_KEY]");
  });

  it("registers module_course_reviews as OFF by default and covers trash restore entity permissions", () => {
    expect(LAUNCH_MODE_VISIBILITY_DEFAULTS.module_course_reviews).toBe(false);
    expect(TRASH_ENTITY_META.courses.perm).toBe("courses.write");
    expect(TRASH_ENTITY_META.course_reviews.perm).toBe("courses.write");
    expect(TRASH_ENTITY_META.posts.perm).toBe("blog.write");
    expect(TRASH_ENTITY_META.pricing_plans.perm).toBe("commerce.write");
  });
});

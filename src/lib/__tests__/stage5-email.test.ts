import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { getSmtpConfigState } from "@/lib/email/smtp-config";
import {
  renderPlatformEmailTemplate,
  type PlatformEmailTemplateKey,
} from "@/lib/email/templates";

describe("Stage 5 Arabic RTL Email Templates, Safe SMTP Fallback & Cron Limits", () => {
  const prevHost = process.env.SMTP_HOST;
  const prevUser = process.env.SMTP_USER;
  const prevPass = process.env.SMTP_PASS;
  const prevFrom = process.env.SMTP_FROM;

  afterEach(() => {
    process.env.SMTP_HOST = prevHost;
    process.env.SMTP_USER = prevUser;
    process.env.SMTP_PASS = prevPass;
    process.env.SMTP_FROM = prevFrom;
  });

  it("renders all 7 Arabic RTL templates safely, escaping HTML & adding unsubscribe to reminders only", () => {
    const allKeys: PlatformEmailTemplateKey[] = [
      "welcome",
      "payment_approved",
      "payment_rejected",
      "new_assignment",
      "recitation_reviewed",
      "session_reminder",
      "daily_review_reminder",
    ];

    for (const key of allKeys) {
      const rendered = renderPlatformEmailTemplate(key, {
        platformNameAr: "أثر القرآن",
        appUrl: "https://athar.example",
        studentNameAr: '<script>alert("xss")</script> أحمد',
        courseTitleAr: "دورة التجويد",
        reasonAr: "صورة الإيصال غير واضحة",
        assignmentSummaryAr: "سورة البقرة (1-5)",
        gradeLabelAr: "ممتاز",
        nextReviewDate: "2027-01-01",
        sessionTitleAr: "حلقة التلقين",
        sessionStartsAtLabel: "الجمعة 5:00 م",
        dueCount: 3,
        unsubscribeUrl: "https://athar.example/unsubscribe?token=abc123def456",
      });

      expect(rendered.html).toContain('lang="ar" dir="rtl"');
      expect(rendered.html).not.toContain("<script>");
      expect(rendered.html).toContain("&lt;script&gt;");
      expect(rendered.text.length).toBeGreaterThan(20);

      if (rendered.isEssential) {
        expect(rendered.html).not.toContain("/unsubscribe?token=");
      } else {
        expect(rendered.html).toContain("/unsubscribe?token=abc123def456");
      }
    }
  });

  it("reports SMTP disabled cleanly when env vars are missing", () => {
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    delete process.env.SMTP_FROM;
    const state = getSmtpConfigState();
    expect(state.configured).toBe(false);
  });

  it("keeps Vercel cron entries strictly within Hobby 2-cron limit", () => {
    const vercel = JSON.parse(
      readFileSync(path.join(process.cwd(), "vercel.json"), "utf8")
    ) as { crons?: unknown[] };
    expect(Array.isArray(vercel.crons)).toBe(true);
    expect((vercel.crons ?? []).length).toBeLessThanOrEqual(2);
  });
});

import { describe, expect, it } from "vitest";
import {
  liveSessionFormSchema,
  postFormSchema,
  testimonialFormSchema,
} from "@/features/admin/cms-schemas";
import {
  canReadSessionMeetingLink,
  getMeetingProvider,
} from "@/lib/meetings/provider";
import {
  sanitizeHref,
  sanitizeRichHtml,
  stripHtmlToPlainText,
} from "@/lib/security/html-sanitizer";

describe("HTML allowlist sanitizer", () => {
  it("strips script, iframe, event handlers, and javascript: URIs while preserving safe prose", () => {
    const dirty = `
      <h2>عنوان المقال</h2>
      <p dir="rtl" onclick="alert(1)" style="color:red">نص <strong>مهم</strong>
        <a href="javascript:alert(1)">رابط خطير</a>
        <a href="https://itqan.example/article" target="_blank">رابط آمن</a>
      </p>
      <script>fetch('https://evil.test')</script>
      <iframe src="https://evil.test"></iframe>
      <img src=x onerror=alert(2) />
    `;
    const clean = sanitizeRichHtml(dirty);
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onerror");
    expect(clean).not.toContain("javascript:");
    expect(clean).not.toContain("style=");
    expect(clean).toContain("<h2>عنوان المقال</h2>");
    expect(clean).toContain('<p dir="rtl">');
    expect(clean).toContain("<strong>مهم</strong>");
    expect(clean).toContain(
      '<a href="https://itqan.example/article" target="_blank" rel="noopener noreferrer">رابط آمن</a>'
    );
  });

  it("rejects entity-encoded javascript: and protocol-relative links in sanitizeHref", () => {
    expect(sanitizeHref("&#106;avascript:alert(1)")).toBeNull();
    expect(sanitizeHref("//evil.test/phish")).toBeNull();
    expect(sanitizeHref("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeHref("/blog/intro")).toBe("/blog/intro");
    expect(sanitizeHref("https://example.org/doc")).toBe(
      "https://example.org/doc"
    );
  });

  it("extracts readable plain text after stripping markup", () => {
    expect(stripHtmlToPlainText("<p>مرحباً <strong>بكم</strong></p>")).toBe(
      "مرحباً بكم"
    );
  });
});

describe("MeetingProvider & join window security policy", () => {
  it("enforces HTTPS and provider host constraints", () => {
    expect(
      getMeetingProvider("zoom").validateJoinUrl("http://zoom.us/j/1").ok
    ).toBe(false);
    expect(
      getMeetingProvider("zoom").validateJoinUrl("https://evil.test/j/1").ok
    ).toBe(false);
    expect(
      getMeetingProvider("zoom").validateJoinUrl(
        "https://us02web.zoom.us/j/123"
      ).ok
    ).toBe(true);
    expect(
      getMeetingProvider("external_link").validateJoinUrl(
        "https://127.0.0.1/room"
      ).ok
    ).toBe(false);
  });

  it("reveals meeting URL ONLY to teacher/admins or booked/enrolled participants near session time", () => {
    const startsAt = new Date("2026-12-10T18:00:00Z");
    const endsAt = new Date("2026-12-10T19:00:00Z");

    const baseCtx = {
      sessionId: "11111111-1111-4111-8111-111111111111",
      startsAt,
      endsAt,
      status: "scheduled" as const,
      teacherId: "teacher-1",
      courseId: "course-1",
      hasSessionsWritePermission: false,
    };

    // Too early (30 minutes before start) for booked student -> denied
    expect(
      canReadSessionMeetingLink({
        ...baseCtx,
        actorUserId: "student-1",
        hasConfirmedBooking: true,
        isEnrolledInCourse: true,
        now: new Date("2026-12-10T17:30:00Z"),
      })
    ).toBe(false);

    // Within 15-minute window, unbooked & unenrolled student -> denied
    expect(
      canReadSessionMeetingLink({
        ...baseCtx,
        actorUserId: "student-unbooked",
        hasConfirmedBooking: false,
        isEnrolledInCourse: false,
        now: new Date("2026-12-10T17:50:00Z"),
      })
    ).toBe(false);

    // Within 15-minute window, booked student -> allowed
    expect(
      canReadSessionMeetingLink({
        ...baseCtx,
        actorUserId: "student-booked",
        hasConfirmedBooking: true,
        isEnrolledInCourse: false,
        now: new Date("2026-12-10T17:50:00Z"),
      })
    ).toBe(true);

    // Within window, enrolled student -> allowed
    expect(
      canReadSessionMeetingLink({
        ...baseCtx,
        actorUserId: "student-enrolled",
        hasConfirmedBooking: false,
        isEnrolledInCourse: true,
        now: new Date("2026-12-10T18:10:00Z"),
      })
    ).toBe(true);

    // Owning teacher or sessions.write admin anytime -> allowed
    expect(
      canReadSessionMeetingLink({
        ...baseCtx,
        actorUserId: "teacher-1",
        hasConfirmedBooking: false,
        isEnrolledInCourse: false,
        now: new Date("2026-12-01T10:00:00Z"),
      })
    ).toBe(true);

    // Cancelled session -> denied for students even in window
    expect(
      canReadSessionMeetingLink({
        ...baseCtx,
        status: "cancelled",
        actorUserId: "student-booked",
        hasConfirmedBooking: true,
        isEnrolledInCourse: true,
        now: new Date("2026-12-10T18:05:00Z"),
      })
    ).toBe(false);
  });
});

describe("Phase 2c-2 Zod schemas", () => {
  it("requires publishedAt for scheduled posts and valid slug", () => {
    const missingDate = postFormSchema.safeParse({
      slug: "tajweed-basics",
      titleAr: "أساسيات التجويد",
      bodyHtml: "<p>مقال تعليمي</p>",
      status: "scheduled",
      publishedAt: null,
    });
    expect(missingDate.success).toBe(false);

    const valid = postFormSchema.safeParse({
      slug: "tajweed-basics",
      titleAr: "أساسيات التجويد",
      bodyHtml: "<p>مقال تعليمي نافع</p>",
      status: "scheduled",
      publishedAt: "2026-12-20T12:00:00Z",
      ayahRefs: [{ surah: 73, from_ayah: 4, to_ayah: 4 }],
    });
    expect(valid.success).toBe(true);
  });

  it("validates testimonial approval_status and session timestamps", () => {
    const t = testimonialFormSchema.safeParse({
      authorNameAr: "أحمد",
      quoteAr: "أكاديمية ممتازة في تعليم القرآن الكريم.",
      rating: 5,
      status: "published",
      approvalStatus: "approved",
    });
    expect(t.success).toBe(true);

    const invalidRange = liveSessionFormSchema.safeParse({
      teacherId: "22222222-2222-4222-8222-222222222222",
      titleAr: "حلقة مراجعة",
      startsAt: "2026-12-10T19:00:00Z",
      endsAt: "2026-12-10T18:00:00Z",
      meetingProvider: "external_link",
      meetingUrl: "https://meet.example.com/room",
      status: "scheduled",
    });
    expect(invalidRange.success).toBe(false);
  });
});

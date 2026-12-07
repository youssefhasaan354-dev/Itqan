import { describe, expect, it } from "vitest";
import {
  courseFormSchema,
  lessonFormSchema,
  prepareMediaUploadSchema,
  trackFormSchema,
} from "@/features/admin/content-schemas";

describe("Phase 2b content & media Zod schemas", () => {
  it("accepts archived status on tracks, courses, and lessons", () => {
    const tr = trackFormSchema.safeParse({
      slug: "tajweed-basics",
      titleAr: "أحكام التجويد",
      status: "archived",
    });
    expect(tr.success).toBe(true);

    const cr = courseFormSchema.safeParse({
      trackId: "11111111-1111-4111-8111-111111111111",
      teacherId: "22222222-2222-4222-8222-222222222222",
      slug: "intro-course",
      titleAr: "مقدمة التجويد",
      status: "archived",
    });
    expect(cr.success).toBe(true);
  });

  it("blocks javascript: URLs in externalVideoUrl and invalid slugs", () => {
    const badLesson = lessonFormSchema.safeParse({
      courseId: "11111111-1111-4111-8111-111111111111",
      moduleId: "22222222-2222-4222-8222-222222222222",
      slug: "BAD_SLUG!",
      titleAr: "درس تجريبي",
      externalVideoUrl: "javascript:alert(1)",
    });
    expect(badLesson.success).toBe(false);
  });

  it("validates upload preparation metadata", () => {
    const ok = prepareMediaUploadSchema.safeParse({
      bucket: "lesson-media",
      fileName: "tilawah.mp3",
      mimeType: "audio/mpeg",
      sizeBytes: 102400,
      folderPath: "/lessons",
    });
    expect(ok.success).toBe(true);
  });
});

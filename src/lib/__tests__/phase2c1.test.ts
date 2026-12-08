import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mockRpc = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: mockRpc,
  }),
}));

import {
  questionFormSchema,
  quizFormSchema,
} from "@/features/admin/quiz-schemas";
import {
  ayahRefSchema,
  detectManualArabicQuranSnippet,
  formatAyahRefBadge,
} from "@/lib/quran/refs";
import { consumeRateLimit } from "@/lib/security/rate-limit";

describe("Phase 2c-1 Rate Limiter (Fail Closed), Ayah Picker & Quiz Schemas", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it("fails closed when Postgres check_rate_limit RPC returns error or throws", async () => {
    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: "db connection failed" },
    });

    const resOnError = await consumeRateLimit({
      bucketKey: "media-upload:user-1",
      limit: 30,
      windowSeconds: 3600,
    });
    expect(resOnError).toEqual({ allowed: false, remaining: 0 });

    mockRpc.mockRejectedValueOnce(new Error("network timeout"));
    const resOnThrow = await consumeRateLimit({
      bucketKey: "media-upload:user-1",
      limit: 30,
      windowSeconds: 3600,
    });
    expect(resOnThrow).toEqual({ allowed: false, remaining: 0 });

    mockRpc.mockResolvedValueOnce({
      data: [{ allowed: true, remaining: 29 }],
      error: null,
    });
    const resAllowed = await consumeRateLimit({
      bucketKey: "media-upload:user-1",
      limit: 30,
      windowSeconds: 3600,
    });
    expect(resAllowed).toEqual({ allowed: true, remaining: 29 });
  });

  it("validates Ayah references and flags manual vocalized Quranic snippets", () => {
    const valid = ayahRefSchema.safeParse({
      surah: 2,
      from_ayah: 255,
      to_ayah: 255,
      surah_name_ar: "البقرة",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(formatAyahRefBadge(valid.data)).toBe("البقرة (255)");
    }

    const inverted = ayahRefSchema.safeParse({
      surah: 2,
      from_ayah: 10,
      to_ayah: 5,
    });
    expect(inverted.success).toBe(false);

    expect(
      detectManualArabicQuranSnippet("ٱللَّهُ لَآ إِلَـٰهَ إِلَّا هُوَ ٱلۡحَىُّ ٱلۡقَيُّومُ ۚ")
    ).toBe(true);
    expect(detectManualArabicQuranSnippet("ما حكم الإقلاب في التجويد؟")).toBe(
      false
    );
  });

  it("validates quiz and question schemas across MCQ, ordering, and fill-blank", () => {
    const qz = quizFormSchema.safeParse({
      courseId: "11111111-1111-4111-8111-111111111111",
      titleAr: "اختبار التجويد",
      passPercentage: 80,
      status: "published",
    });
    expect(qz.success).toBe(true);

    const mcqMissingCorrect = questionFormSchema.safeParse({
      quizId: "22222222-2222-4222-8222-222222222222",
      questionType: "mcq",
      promptAr: "سؤال تجريبي",
      options: [
        { labelAr: "أ", isCorrect: false, sortOrder: 1 },
        { labelAr: "ب", isCorrect: false, sortOrder: 2 },
      ],
    });
    expect(mcqMissingCorrect.success).toBe(false);

    const validFillBlank = questionFormSchema.safeParse({
      quizId: "22222222-2222-4222-8222-222222222222",
      questionType: "fill_blank",
      promptAr: "أكمل الحكم التالي",
      options: [{ labelAr: "فراغ ١", blankAnswer: "الإدغام", sortOrder: 1 }],
    });
    expect(validFillBlank.success).toBe(true);
  });
});

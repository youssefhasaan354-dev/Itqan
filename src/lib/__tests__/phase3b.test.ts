import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  gradeQuizAttempt,
  normalizeArabicBlankAnswer,
  type AuthoritativeQuestion,
} from "@/features/learn/quiz-grading";
import { normalizeSafeExternalVideoEmbed } from "@/lib/media/provider";
import { parseAyahRefsJson } from "@/lib/quran/lesson-ayahs";

describe("Phase 3b Learning Engine (Quiz Grading, MediaProvider, Ayah Refs)", () => {
  it("grades all 5 question types accurately and enforces pass threshold", () => {
    const questions: AuthoritativeQuestion[] = [
      {
        id: "q-mcq",
        question_type: "mcq",
        explanation_ar: "الإدغام بغنة يكون في أحرف ينمو.",
        points: 2,
        options: [
          {
            id: "opt-mcq-1",
            question_id: "q-mcq",
            label_ar: "ينمو",
            is_correct: true,
            correct_order: null,
            blank_answer: null,
            sort_order: 1,
          },
          {
            id: "opt-mcq-2",
            question_id: "q-mcq",
            label_ar: "يرملون دون غنة",
            is_correct: false,
            correct_order: null,
            blank_answer: null,
            sort_order: 2,
          },
        ],
      },
      {
        id: "q-tf",
        question_type: "true_false",
        explanation_ar: "النون المشددة تُغن بمقدار حركتين.",
        points: 1,
        options: [
          {
            id: "opt-tf-1",
            question_id: "q-tf",
            label_ar: "صح",
            is_correct: true,
            correct_order: null,
            blank_answer: null,
            sort_order: 1,
          },
          {
            id: "opt-tf-2",
            question_id: "q-tf",
            label_ar: "خطأ",
            is_correct: false,
            correct_order: null,
            blank_answer: null,
            sort_order: 2,
          },
        ],
      },
      {
        id: "q-ord",
        question_type: "ordering",
        explanation_ar: "ترتيب الاستعاذة ثم البسملة ثم الفاتحة.",
        points: 2,
        options: [
          {
            id: "opt-ord-2",
            question_id: "q-ord",
            label_ar: "البسملة",
            is_correct: true,
            correct_order: 2,
            blank_answer: null,
            sort_order: 1,
          },
          {
            id: "opt-ord-1",
            question_id: "q-ord",
            label_ar: "الاستعاذة",
            is_correct: true,
            correct_order: 1,
            blank_answer: null,
            sort_order: 2,
          },
          {
            id: "opt-ord-3",
            question_id: "q-ord",
            label_ar: "الفاتحة",
            is_correct: true,
            correct_order: 3,
            blank_answer: null,
            sort_order: 3,
          },
        ],
      },
      {
        id: "q-blank",
        question_type: "fill_blank",
        explanation_ar: "أحرف الإظهار الحلقي ستة.",
        points: 2,
        options: [
          {
            id: "opt-blank-1",
            question_id: "q-blank",
            label_ar: "الإظهار الحلقي",
            is_correct: true,
            correct_order: null,
            blank_answer: "الإظهار الحلقي",
            sort_order: 1,
          },
        ],
      },
      {
        id: "q-audio",
        question_type: "audio",
        explanation_ar: "المد في الآية مد متصل.",
        points: 3,
        options: [
          {
            id: "opt-aud-1",
            question_id: "q-audio",
            label_ar: "مد متصل",
            is_correct: true,
            correct_order: null,
            blank_answer: null,
            sort_order: 1,
          },
          {
            id: "opt-aud-2",
            question_id: "q-audio",
            label_ar: "مد طبيعي",
            is_correct: false,
            correct_order: null,
            blank_answer: null,
            sort_order: 2,
          },
        ],
      },
    ];

    const fullScore = gradeQuizAttempt({
      questions,
      passPercentage: 70,
      answers: {
        "q-mcq": { type: "mcq", selectedOptionId: "opt-mcq-1" },
        "q-tf": { type: "true_false", selectedOptionId: "opt-tf-1" },
        "q-ord": {
          type: "ordering",
          orderedOptionIds: ["opt-ord-1", "opt-ord-2", "opt-ord-3"],
        },
        // Tests Arabic hamza/tashkeel normalization
        "q-blank": { type: "fill_blank", textAnswer: "  الاِظْهَار   الحلقي  " },
        "q-audio": { type: "audio", selectedOptionId: "opt-aud-1" },
      },
    });

    expect(fullScore.totalPoints).toBe(10);
    expect(fullScore.earnedPoints).toBe(10);
    expect(fullScore.scorePercentage).toBe(100);
    expect(fullScore.passed).toBe(true);
    expect(fullScore.perQuestion.every((q) => q.isCorrect)).toBe(true);

    const partialFail = gradeQuizAttempt({
      questions,
      passPercentage: 70,
      answers: {
        "q-mcq": { type: "mcq", selectedOptionId: "opt-mcq-1" },
        "q-tf": { type: "true_false", selectedOptionId: "opt-tf-2" },
        "q-ord": {
          type: "ordering",
          orderedOptionIds: ["opt-ord-2", "opt-ord-1", "opt-ord-3"],
        },
        "q-blank": { type: "fill_blank", textAnswer: "إجابة خاطئة" },
        "q-audio": { type: "audio", selectedOptionId: "opt-aud-2" },
      },
    });

    expect(partialFail.earnedPoints).toBe(2);
    expect(partialFail.scorePercentage).toBe(20);
    expect(partialFail.passed).toBe(false);
    expect(normalizeArabicBlankAnswer("  أَحْمَدُ  ")).toBe("احمد");
  });

  it("normalizes safe external video embeds and blocks unsafe URLs/schemes", () => {
    const yt = normalizeSafeExternalVideoEmbed(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
    );
    expect(yt.ok).toBe(true);
    if (yt.ok) {
      expect(yt.embedUrl).toBe(
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&enablejsapi=1"
      );
      expect(yt.providerName).toBe("youtube");
    }

    const vimeo = normalizeSafeExternalVideoEmbed(
      "https://vimeo.com/123456789"
    );
    expect(vimeo.ok).toBe(true);
    if (vimeo.ok) {
      expect(vimeo.embedUrl).toBe("https://player.vimeo.com/video/123456789");
    }

    const bunny = normalizeSafeExternalVideoEmbed(
      "https://iframe.mediadelivery.net/play/12345/abc-def"
    );
    expect(bunny.ok).toBe(true);

    expect(normalizeSafeExternalVideoEmbed("javascript:alert(1)").ok).toBe(
      false
    );
    expect(
      normalizeSafeExternalVideoEmbed("https://evil.example.com/video.mp4").ok
    ).toBe(false);
  });

  it("parses ayah_refs JSON arrays and single refs strictly", () => {
    const refs = parseAyahRefsJson([
      { surah: 1, from_ayah: 1, to_ayah: 7, surah_name_ar: "الفاتحة" },
    ]);
    expect(refs).toHaveLength(1);
    expect(refs[0]?.surah).toBe(1);

    const bad = parseAyahRefsJson([{ surah: 115, from_ayah: 5, to_ayah: 1 }]);
    expect(bad).toHaveLength(0);
  });
});

export type QuestionType =
  "mcq" | "true_false" | "ordering" | "fill_blank" | "audio";

export interface AuthoritativeOption {
  id: string;
  question_id: string;
  label_ar: string;
  is_correct: boolean;
  correct_order: number | null;
  blank_answer: string | null;
  sort_order: number;
}

export interface AuthoritativeQuestion {
  id: string;
  question_type: QuestionType;
  explanation_ar: string | null;
  points: number;
  options: AuthoritativeOption[];
}

export type SubmittedQuestionAnswer =
  | { type: "mcq" | "true_false" | "audio"; selectedOptionId: string }
  | { type: "ordering"; orderedOptionIds: string[] }
  | { type: "fill_blank"; textAnswer: string };

export interface GradedQuestionFeedback {
  questionId: string;
  isCorrect: boolean;
  earnedPoints: number;
  totalPoints: number;
  explanationAr: string | null;
}

export interface QuizGradingResult {
  totalPoints: number;
  earnedPoints: number;
  scorePercentage: number;
  passed: boolean;
  perQuestion: GradedQuestionFeedback[];
}

export function normalizeArabicBlankAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ");
}

export function gradeQuizAttempt(params: {
  questions: AuthoritativeQuestion[];
  answers: Record<string, SubmittedQuestionAnswer | undefined>;
  passPercentage: number;
}): QuizGradingResult {
  let totalPoints = 0;
  let earnedPoints = 0;
  const perQuestion: GradedQuestionFeedback[] = [];

  for (const question of params.questions) {
    const pts = Math.max(1, question.points);
    totalPoints += pts;
    const answer = params.answers[question.id];
    let isCorrect = false;

    if (
      question.question_type === "mcq" ||
      question.question_type === "true_false" ||
      question.question_type === "audio"
    ) {
      if (
        answer &&
        (answer.type === "mcq" ||
          answer.type === "true_false" ||
          answer.type === "audio")
      ) {
        const chosen = question.options.find(
          (o) => o.id === answer.selectedOptionId
        );
        isCorrect = Boolean(chosen?.is_correct);
      }
    } else if (question.question_type === "ordering") {
      if (answer && answer.type === "ordering") {
        const expected = [...question.options]
          .sort(
            (a, b) =>
              (a.correct_order ?? a.sort_order) -
              (b.correct_order ?? b.sort_order)
          )
          .map((o) => o.id);

        isCorrect =
          expected.length > 0 &&
          expected.length === answer.orderedOptionIds.length &&
          expected.every((id, idx) => answer.orderedOptionIds[idx] === id);
      }
    } else if (question.question_type === "fill_blank") {
      if (answer && answer.type === "fill_blank") {
        const normalizedInput = normalizeArabicBlankAnswer(answer.textAnswer);
        if (normalizedInput.length > 0) {
          const accepted = question.options
            .filter((o) => o.is_correct !== false)
            .map((o) =>
              normalizeArabicBlankAnswer(o.blank_answer ?? o.label_ar ?? "")
            )
            .filter((v) => v.length > 0);
          isCorrect = accepted.includes(normalizedInput);
        }
      }
    }

    const earned = isCorrect ? pts : 0;
    earnedPoints += earned;
    perQuestion.push({
      questionId: question.id,
      isCorrect,
      earnedPoints: earned,
      totalPoints: pts,
      explanationAr: question.explanation_ar,
    });
  }

  const scorePercentage =
    totalPoints > 0
      ? Math.round((earnedPoints / totalPoints) * 100 * 100) / 100
      : 0;
  const passed = scorePercentage >= params.passPercentage;

  return {
    totalPoints,
    earnedPoints,
    scorePercentage,
    passed,
    perQuestion,
  };
}

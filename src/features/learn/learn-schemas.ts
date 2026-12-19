import { z } from "zod";

export const saveProgressSchema = z.object({
  courseId: z.string().uuid(),
  lessonId: z.string().uuid(),
  watchedSeconds: z.coerce.number().int().min(0).max(86400),
  deltaSeconds: z.coerce.number().int().min(0).max(1800).default(0),
  playbackRate: z.coerce.number().min(0.5).max(2).optional(),
  completed: z.boolean().optional(),
});

export const lessonNoteSchema = z.object({
  id: z.string().uuid().optional(),
  lessonId: z.string().uuid(),
  bodyText: z
    .string()
    .trim()
    .min(1, "يرجى كتابة نص الملاحظة.")
    .max(4000, "الملاحظة طويلة جداً."),
});

export const toggleBookmarkSchema = z.object({
  lessonId: z.string().uuid(),
  courseId: z.string().uuid(),
  labelAr: z.string().trim().max(160).optional(),
});

export const submittedAnswerSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.enum(["mcq", "true_false", "audio"]),
    selectedOptionId: z.string().uuid(),
  }),
  z.object({
    type: z.literal("ordering"),
    orderedOptionIds: z.array(z.string().uuid()).min(1).max(30),
  }),
  z.object({
    type: z.literal("fill_blank"),
    textAnswer: z.string().trim().max(300),
  }),
]);

export const submitQuizSchema = z.object({
  quizId: z.string().uuid(),
  lessonId: z.string().uuid(),
  answers: z.record(z.string().uuid(), submittedAnswerSchema),
});

export const updateDailyGoalSchema = z.object({
  dailyGoalMinutes: z.coerce
    .number()
    .int()
    .min(5, "الحد الأدنى للهدف اليومي ٥ دقائق.")
    .max(240, "الحد الأقصى للهدف اليومي ٢٤٠ دقيقة."),
});

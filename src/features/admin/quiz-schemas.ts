import { z } from "zod";
import { contentStatusSchema } from "@/features/admin/content-schemas";
import { ayahRefSchema } from "@/lib/quran/refs";

export const quizFormSchema = z.object({
  id: z.string().uuid().optional(),
  courseId: z.string().uuid("يرجى اختيار الدورة"),
  lessonId: z.string().uuid().nullable().default(null),
  titleAr: z
    .string()
    .trim()
    .min(2, "عنوان الاختبار مطلوب")
    .max(150, "عنوان الاختبار طويل جداً"),
  descriptionAr: z.string().trim().max(2000).optional().default(""),
  passPercentage: z.coerce
    .number()
    .int()
    .min(1, "نسبة النجاح بين ١ و ١٠٠")
    .max(100, "نسبة النجاح بين ١ و ١٠٠")
    .default(70),
  maxAttempts: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .nullable()
    .optional()
    .default(null),
  timeLimitMinutes: z.coerce
    .number()
    .int()
    .min(1)
    .max(600)
    .nullable()
    .optional()
    .default(null),
  shuffleQuestions: z.boolean().default(false),
  status: contentStatusSchema.default("draft"),
});

export type QuizFormInput = z.infer<typeof quizFormSchema>;

export const questionOptionInputSchema = z.object({
  id: z.string().uuid().optional(),
  labelAr: z.string().trim().min(1, "نص الخيار مطلوب").max(300),
  isCorrect: z.boolean().default(false),
  correctOrder: z.coerce.number().int().min(1).max(20).nullable().default(null),
  blankAnswer: z.string().trim().max(200).nullable().default(null),
  sortOrder: z.coerce.number().int().min(0).max(100).default(0),
});

export type QuestionOptionInput = z.infer<typeof questionOptionInputSchema>;

export const questionTypeSchema = z.enum([
  "mcq",
  "true_false",
  "ordering",
  "fill_blank",
  "audio",
]);

export const questionFormSchema = z
  .object({
    id: z.string().uuid().optional(),
    quizId: z.string().uuid("معرّف الاختبار غير صالح"),
    questionType: questionTypeSchema.default("mcq"),
    promptAr: z
      .string()
      .trim()
      .min(2, "نص السؤال مطلوب")
      .max(2000, "نص السؤال طويل جداً"),
    ayahRef: ayahRefSchema.nullable().default(null),
    audioMediaId: z.string().uuid().nullable().default(null),
    explanationAr: z.string().trim().max(2000).optional().default(""),
    points: z.coerce.number().int().min(1).max(100).default(1),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
    options: z.array(questionOptionInputSchema).min(1).max(12),
  })
  .superRefine((data, ctx) => {
    if (
      data.questionType === "mcq" ||
      data.questionType === "true_false" ||
      data.questionType === "audio"
    ) {
      if (data.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "يجب إضافة خيارين على الأقل لهذا النوع من الأسئلة.",
        });
      }
      if (!data.options.some((o) => o.isCorrect)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "يجب تحديد إجابة صحيحة واحدة على الأقل.",
        });
      }
    } else if (data.questionType === "ordering") {
      if (data.options.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "سؤال الترتيب يتطلب عنصرين على الأقل.",
        });
      }
    } else if (data.questionType === "fill_blank") {
      const hasBlank = data.options.some((o) =>
        Boolean(o.blankAnswer && o.blankAnswer.trim().length > 0)
      );
      if (!hasBlank) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "سؤال إكمال الفراغ يتطلب كتابة الإجابة الصحيحة.",
        });
      }
    }
  });

export type QuestionFormInput = z.infer<typeof questionFormSchema>;

export const changeQuizStatusSchema = z.object({
  id: z.string().uuid(),
  status: contentStatusSchema,
});

export const reorderQuestionsSchema = z.object({
  quizId: z.string().uuid(),
  orderedIds: z.array(z.string().uuid()).min(1).max(200),
});

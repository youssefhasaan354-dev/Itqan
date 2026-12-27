import { z } from "zod";
import { isMinorBirthYear } from "@/lib/hifz/child-safety";
import { normalizeExternalLink } from "@/lib/links/external-links";

const optionalMeetingUrlSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    if (!val) return "";
    const parsed = normalizeExternalLink(val, [
      "zoom",
      "google_meet",
      "telegram",
    ]);
    if (!parsed.ok) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: parsed.error });
      return z.NEVER;
    }
    return parsed.data.url;
  });

const optionalAnyApprovedUrlSchema = z
  .string()
  .trim()
  .transform((val, ctx) => {
    if (!val) return "";
    const parsed = normalizeExternalLink(val);
    if (!parsed.ok) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: parsed.error });
      return z.NEVER;
    }
    return parsed.data.url;
  });

export const admissionApplicationSchema = z
  .object({
    fullName: z.string().trim().min(2, "الاسم الكامل مطلوب").max(120),
    email: z.string().trim().email("البريد الإلكتروني غير صالح").max(160),
    phone: z.string().trim().max(40).optional().default(""),
    birthYear: z.coerce.number().int().min(1920).max(2026),
    guardianName: z.string().trim().max(120).optional().default(""),
    guardianPhone: z.string().trim().max(40).optional().default(""),
    guardianConsent: z.boolean().optional().default(false),
    desiredTrackSlug: z.string().trim().max(80).optional().default(""),
    level: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
    notes: z.string().trim().max(1000).optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (isMinorBirthYear(data.birthYear)) {
      if (!data.guardianName.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["guardianName"],
          message: "بيانات ولي الأمر مطلوبة للمتقدمين دون ١٨ عاماً.",
        });
      }
      if (!data.guardianPhone.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["guardianPhone"],
          message: "رقم هاتف ولي الأمر مطلوب للمتقدمين دون ١٨ عاماً.",
        });
      }
      if (!data.guardianConsent) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["guardianConsent"],
          message: "يجب إقرار موافقة ولي الأمر للمتقدمين دون ١٨ عاماً.",
        });
      }
    }
  });

export const reviewAdmissionSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["pending", "interview", "accepted", "rejected", "converted"]),
  reviewNotes: z.string().trim().max(1000).optional().default(""),
  placementTestUrl: optionalMeetingUrlSchema.optional().default(""),
  placementTestAt: z.string().trim().optional().default(""),
});

export const halaqaFormSchema = z.object({
  id: z.string().uuid().optional(),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      "المعرّف يقبل حروفاً إنجليزية صغيرة وأرقاماً وشرطة فقط"
    ),
  titleAr: z.string().trim().min(2, "اسم الحلقة مطلوب").max(140),
  descriptionAr: z.string().trim().max(1000).optional().default(""),
  teacherId: z.string().uuid().nullable().optional().default(null),
  capacity: z.coerce.number().int().min(1).max(200).default(15),
  scheduleAr: z.string().trim().max(240).optional().default(""),
  daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).default([]),
  startTimeLocal: z.string().trim().optional().default(""),
  durationMinutes: z.coerce.number().int().min(15).max(240).default(60),
  meetingUrl: optionalMeetingUrlSchema.optional().default(""),
  groupUrl: optionalAnyApprovedUrlSchema.optional().default(""),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
});

export const halaqaMemberSchema = z.object({
  halaqaId: z.string().uuid(),
  userId: z.string().uuid(),
  status: z.enum(["active", "paused", "left"]).default("active"),
});

export const halaqaAttendanceSchema = z.object({
  halaqaId: z.string().uuid(),
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  userId: z.string().uuid(),
  status: z.enum(["present", "absent", "excused", "late"]),
  note: z.string().trim().max(300).optional().default(""),
});

export const assignmentFormSchema = z.object({
  id: z.string().uuid().optional(),
  titleAr: z.string().trim().min(2, "عنوان الواجب مطلوب").max(160),
  descriptionAr: z.string().trim().max(2000).optional().default(""),
  courseId: z.string().uuid().nullable().optional().default(null),
  halaqaId: z.string().uuid().nullable().optional().default(null),
  dueAt: z.string().trim().optional().default(""),
  maxScore: z.coerce.number().int().min(1).max(1000).default(100),
  attachmentUrl: optionalAnyApprovedUrlSchema.optional().default(""),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
});

export const assignmentSubmissionSchema = z
  .object({
    assignmentId: z.string().uuid(),
    submissionText: z.string().trim().max(5000).optional().default(""),
    submissionUrl: optionalAnyApprovedUrlSchema.optional().default(""),
  })
  .superRefine((data, ctx) => {
    if (!data.submissionText && !data.submissionUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["submissionText"],
        message: "أدخل نص الحل أو رابطاً خارجياً معتمداً.",
      });
    }
  });

export const gradeAssignmentSchema = z.object({
  submissionId: z.string().uuid(),
  status: z.enum(["graded", "resubmit"]),
  score: z.coerce.number().int().min(0).max(1000).nullable().default(null),
  teacherNote: z.string().trim().max(1000).optional().default(""),
});

export const libraryItemFormSchema = z.object({
  id: z.string().uuid().optional(),
  titleAr: z.string().trim().min(2, "العنوان مطلوب").max(160),
  authorAr: z.string().trim().max(120).optional().default(""),
  category: z
    .enum(["books", "mutun", "tajweed", "audio", "other"])
    .default("books"),
  descriptionAr: z.string().trim().max(1500).optional().default(""),
  externalUrl: z
    .string()
    .trim()
    .min(1, "الرابط الخارجي مطلوب")
    .transform((val, ctx) => {
      const parsed = normalizeExternalLink(val);
      if (!parsed.ok) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: parsed.error });
        return z.NEVER;
      }
      return parsed.data;
    }),
  sourceLicenseNote: z.string().trim().max(500).optional().default(""),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const ijazahRequestSchema = z.object({
  riwayaLabelAr: z.string().trim().min(2, "اسم الرواية مطلوب").max(120),
  requirementsNote: z.string().trim().max(1500).optional().default(""),
});

export const issueIjazahSchema = z.object({
  requestId: z.string().uuid().nullable().optional().default(null),
  userId: z.string().uuid(),
  riwayaLabelAr: z.string().trim().min(2).max(120),
  issuerNameAr: z.string().trim().min(2).max(120),
  hideStudentName: z.boolean().default(false),
});

export const supportTicketCreateSchema = z.object({
  subject: z.string().trim().min(3, "عنوان التذكرة مطلوب").max(160),
  category: z
    .enum(["general", "technical", "academic", "admissions", "billing"])
    .default("general"),
  message: z.string().trim().min(5, "اكتب تفاصيل استفسارك").max(3000),
});

export const supportTicketReplySchema = z.object({
  ticketId: z.string().uuid(),
  body: z.string().trim().min(2, "الرد فارغ").max(3000),
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
});

export const surveyFormSchema = z.object({
  id: z.string().uuid().optional(),
  titleAr: z.string().trim().min(2, "عنوان الاستبيان مطلوب").max(160),
  descriptionAr: z.string().trim().max(1000).optional().default(""),
  questions: z
    .array(
      z.object({
        id: z.string().min(1),
        labelAr: z.string().min(1),
      })
    )
    .min(1, "أضف سؤالاً واحداً على الأقل")
    .max(20),
  status: z.enum(["draft", "published", "closed"]).default("draft"),
});

export const surveyResponseSchema = z.object({
  surveyId: z.string().uuid(),
  answers: z.record(z.string(), z.string().max(1000)),
});

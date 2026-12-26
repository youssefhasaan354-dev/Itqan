import { z } from "zod";

export const updateSessionNotesSchema = z.object({
  sessionId: z.string().uuid("معرّف الحلقة غير صالح"),
  teacherSessionNotes: z
    .string()
    .trim()
    .max(3000, "ملاحظات الحلقة طويلة جداً (الحد الأقصى ٣٠٠٠ حرف)"),
});

export const markSessionAttendanceSchema = z.object({
  sessionId: z.string().uuid("معرّف الحلقة غير صالح"),
  bookingId: z.string().uuid("معرّف الحجز غير صالح"),
  attendanceStatus: z.enum(["pending", "present", "absent", "excused"]),
  attendanceNotes: z
    .string()
    .trim()
    .max(1000, "ملاحظة الحضور طويلة جداً (الحد الأقصى ١٠٠٠ حرف)")
    .optional()
    .default(""),
});

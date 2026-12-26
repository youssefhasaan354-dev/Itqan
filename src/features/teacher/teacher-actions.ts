"use server";

import { revalidatePath } from "next/cache";
import { isVisibilityEnabled } from "@/config/site";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext, hasPermission } from "@/lib/auth/session";
import { hasActiveTeacherStudentRelationship } from "@/lib/hifz/teacher-access";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import {
  markSessionAttendanceSchema,
  updateSessionNotesSchema,
} from "./teacher-schemas";

async function requireTeacherAreaActor() {
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "module_teacher_area")) {
    return {
      ok: false as const,
      error: "بوابة المعلم الموسّعة غير مفعّلة حالياً.",
    };
  }

  if (!ctx || ctx.effectiveUser.isSuspended) {
    return { ok: false as const, error: "يجب تسجيل الدخول بحساب نشط." };
  }

  const canAdminSessions =
    hasPermission(ctx.effectiveUser, "sessions.write") ||
    hasPermission(ctx.effectiveUser, "courses.write") ||
    ctx.effectiveUser.roleSlug === "super_admin";

  if (!ctx.effectiveUser.isTeacher && !canAdminSessions) {
    return {
      ok: false as const,
      error: "هذا الإجراء مقتصر على المعلم أو الإدارة المخوّلة.",
    };
  }

  return { ok: true as const, ctx, canAdminSessions };
}

export async function updateSessionNotesAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const guard = await requireTeacherAreaActor();
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsed = updateSessionNotesSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الملاحظات غير صالحة.",
    };
  }

  const teacherId = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: sessionRow } = await admin
    .from("live_sessions")
    .select("id, teacher_id, teacher_session_notes, deleted_at")
    .eq("id", parsed.data.sessionId)
    .maybeSingle();

  if (!sessionRow || sessionRow.deleted_at) {
    return { ok: false, error: "الحلقة غير موجودة." };
  }

  if (sessionRow.teacher_id !== teacherId && !guard.canAdminSessions) {
    return {
      ok: false,
      error: "لا يمكنك تعديل ملاحظات حلقة لا تدرّسها.",
    };
  }

  const nextNotes = parsed.data.teacherSessionNotes || null;
  const { error } = await admin
    .from("live_sessions")
    .update({ teacher_session_notes: nextNotes })
    .eq("id", sessionRow.id);

  if (error) {
    return { ok: false, error: "تعذر حفظ ملاحظات الحلقة." };
  }

  await writeAuditLog({
    actorId: teacherId,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "teacher_session_notes_updated",
    entityType: "live_sessions",
    entityId: sessionRow.id,
    beforeData: { teacher_session_notes: sessionRow.teacher_session_notes },
    afterData: { teacher_session_notes: nextNotes },
  });

  revalidatePath("/teacher/sessions");
  return {
    ok: true,
    data: null,
    message: "تم حفظ ملاحظات الحلقة بنجاح.",
  };
}

export async function markSessionAttendanceAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const guard = await requireTeacherAreaActor();
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsed = markSessionAttendanceSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الحضور غير صالحة.",
    };
  }

  const teacherId = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const [sessionRes, bookingRes] = await Promise.all([
    admin
      .from("live_sessions")
      .select("id, course_id, teacher_id, deleted_at")
      .eq("id", parsed.data.sessionId)
      .maybeSingle(),
    admin
      .from("bookings")
      .select(
        "id, session_id, user_id, status, attendance_status, attendance_notes"
      )
      .eq("id", parsed.data.bookingId)
      .maybeSingle(),
  ]);

  const sessionRow = sessionRes.data;
  const bookingRow = bookingRes.data;

  if (!sessionRow || sessionRow.deleted_at) {
    return { ok: false, error: "الحلقة غير موجودة." };
  }
  if (sessionRow.teacher_id !== teacherId && !guard.canAdminSessions) {
    return {
      ok: false,
      error: "لا يمكنك تسجيل حضور طلاب في حلقة معلم آخر.",
    };
  }
  if (!bookingRow || bookingRow.session_id !== sessionRow.id) {
    return { ok: false, error: "الحجز غير مرتبط بهذه الحلقة." };
  }
  if (bookingRow.status !== "confirmed" && bookingRow.status !== "attended") {
    return {
      ok: false,
      error: "لا يمكن تسجيل الحضور لحجز ملغى أو غير مؤكد.",
    };
  }

  if (sessionRow.course_id && !guard.canAdminSessions) {
    const stillRelated = await hasActiveTeacherStudentRelationship(
      admin,
      teacherId,
      bookingRow.user_id
    );
    if (!stillRelated) {
      return {
        ok: false,
        error: "انتهت علاقة التسجيل أو الإسناد مع هذا الطالب.",
      };
    }
  }

  const nowIso = new Date().toISOString();
  const cleanNotes = parsed.data.attendanceNotes || null;

  const { error } = await admin
    .from("bookings")
    .update({
      attendance_status: parsed.data.attendanceStatus,
      attendance_notes: cleanNotes,
      attendance_marked_by: teacherId,
      attendance_marked_at: nowIso,
    })
    .eq("id", bookingRow.id);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة الحضور وملاحظات الطالب." };
  }

  await writeAuditLog({
    actorId: teacherId,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "teacher_session_attendance_marked",
    entityType: "bookings",
    entityId: bookingRow.id,
    beforeData: {
      attendance_status: bookingRow.attendance_status,
      attendance_notes: bookingRow.attendance_notes,
    },
    afterData: {
      session_id: sessionRow.id,
      student_id: bookingRow.user_id,
      attendance_status: parsed.data.attendanceStatus,
      attendance_notes: cleanNotes,
    },
  });

  revalidatePath("/teacher/sessions");
  revalidatePath("/teacher/students");
  return {
    ok: true,
    data: null,
    message: "تم تحديث حالة الحضور والملاحظات بنجاح.",
  };
}

"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import {
  admissionApplicationSchema,
  assignmentFormSchema,
  assignmentSubmissionSchema,
  gradeAssignmentSchema,
  halaqaAttendanceSchema,
  halaqaFormSchema,
  halaqaMemberSchema,
  ijazahRequestSchema,
  issueIjazahSchema,
  libraryItemFormSchema,
  reviewAdmissionSchema,
  supportTicketCreateSchema,
  supportTicketReplySchema,
  surveyFormSchema,
  surveyResponseSchema,
} from "@/features/academy/academy-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { isVisibilityEnabled } from "@/config/site";
import { generateVerificationCode } from "@/lib/academy/timezone";
import { writeAuditLog } from "@/lib/audit";
import {
  assertActionPermission,
  getAuthSessionContext,
  hasPermission,
} from "@/lib/auth/session";
import { isMinorBirthYear } from "@/lib/hifz/child-safety";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import type { Json } from "@/lib/supabase/types";

function revalidateAcademyPaths() {
  revalidatePath("/admin/academy");
  revalidatePath("/admin");
  revalidatePath("/admissions");
  revalidatePath("/library");
  revalidatePath("/ijazah");
  revalidatePath("/schedule");
  revalidatePath("/assignments");
  revalidatePath("/support");
  revalidatePath("/surveys");
  revalidatePath("/dashboard");
}

async function getCallerIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return h.get("x-real-ip") ?? "unknown";
}

// 1) Admissions
export async function submitAdmissionApplicationAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_admissions")) {
    return { ok: false, error: "بوابة الالتحاق غير متاحة حالياً." };
  }

  const ip = await getCallerIp();
  const rl = await consumeRateLimit({
    bucketKey: `admissions:${ip}`,
    limit: 5,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: "تم تجاوز الحد المسموح لتقديم الطلبات مؤقتاً. حاول لاحقاً.",
    };
  }

  const parsed = admissionApplicationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الطلب غير صالحة.",
    };
  }

  const d = parsed.data;
  const isMinor = isMinorBirthYear(d.birthYear) === true;
  const admin = createSupabaseAdminClient();

  const { data: created, error } = await admin
    .from("admission_applications")
    .insert({
      full_name: d.fullName,
      email: d.email.toLowerCase(),
      phone: d.phone || null,
      birth_year: d.birthYear,
      is_minor: isMinor,
      guardian_name: isMinor ? d.guardianName : null,
      guardian_phone: isMinor ? d.guardianPhone : null,
      guardian_consent: isMinor ? Boolean(d.guardianConsent) : false,
      desired_track_slug: d.desiredTrackSlug || null,
      level: d.level,
      notes: d.notes || null,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !created) {
    return { ok: false, error: "تعذر إرسال طلب الالتحاق." };
  }

  revalidatePath("/admin/academy");
  revalidatePath("/admin");
  return {
    ok: true,
    data: { id: created.id },
    message: "تم استلام طلب الالتحاق بنجاح. ستتواصل معك الإدارة قريباً.",
  };
}

export async function reviewAdmissionApplicationAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reviewAdmissionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المراجعة غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: before } = await admin
    .from("admission_applications")
    .select("*")
    .eq("id", d.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!before) return { ok: false, error: "الطلب غير موجود." };

  const updatePayload = {
    status: d.status,
    review_notes: d.reviewNotes || null,
    placement_test_url: d.placementTestUrl || null,
    placement_test_at: d.placementTestAt || null,
    reviewed_by: auth.ctx.realUser.userId,
  };

  const { error } = await admin
    .from("admission_applications")
    .update(updatePayload)
    .eq("id", d.id);

  if (error) return { ok: false, error: "تعذر تحديث حالة الطلب." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update",
    entityType: "admission_applications",
    entityId: d.id,
    beforeData: before,
    afterData: updatePayload,
  });

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم تحديث حالة الطلب بنجاح." };
}

export async function convertAdmissionToStudentAction(
  rawId: unknown
): Promise<ActionResult<{ userId: string }>> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: app } = await admin
    .from("admission_applications")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!app) return { ok: false, error: "الطلب غير موجود." };
  if (app.converted_user_id) {
    return {
      ok: true,
      data: { userId: app.converted_user_id },
      message: "تم تحويل هذا الطلب مسبقاً.",
    };
  }

  // Create/invite user without inventing or exposing passwords
  const { data: invited, error: invErr } =
    await admin.auth.admin.inviteUserByEmail(app.email, {
      data: { full_name: app.full_name },
    });

  if (invErr || !invited.user) {
    return {
      ok: false,
      error:
        "تعذر إرسال دعوة الحساب (قد يكون البريد مسجلاً مسبقاً أو SMTP غير مفعّل).",
    };
  }

  await admin
    .from("profiles")
    .update({
      full_name: app.full_name,
      birth_year: app.birth_year,
    })
    .eq("id", invited.user.id);

  await admin
    .from("admission_applications")
    .update({
      status: "converted",
      converted_user_id: invited.user.id,
      reviewed_by: auth.ctx.realUser.userId,
    })
    .eq("id", app.id);

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "convert_admission_to_student",
    entityType: "admission_applications",
    entityId: app.id,
    afterData: { converted_user_id: invited.user.id },
  });

  revalidateAcademyPaths();
  return {
    ok: true,
    data: { userId: invited.user.id },
    message: "تم إرسال دعوة الحساب للطالب وتحويل الطلب بنجاح.",
  };
}

// 2) Halaqat, members & attendance
export async function upsertHalaqaAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("sessions.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = halaqaFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الحلقة غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const payload = {
    slug: d.slug,
    title_ar: d.titleAr,
    description_ar: d.descriptionAr || null,
    teacher_id: d.teacherId || null,
    capacity: d.capacity,
    schedule_ar: d.scheduleAr || null,
    timezone: "Africa/Cairo",
    days_of_week: d.daysOfWeek,
    start_time_local: d.startTimeLocal || null,
    duration_minutes: d.durationMinutes,
    meeting_url: d.meetingUrl || null,
    group_url: d.groupUrl || null,
    status: d.status,
  };

  if (d.id) {
    const { data: before } = await admin
      .from("halaqat")
      .select("*")
      .eq("id", d.id)
      .maybeSingle();
    const { error } = await admin
      .from("halaqat")
      .update(payload)
      .eq("id", d.id);
    if (error) return { ok: false, error: "تعذر تحديث الحلقة." };
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "halaqat",
      entityId: d.id,
      beforeData: before,
      afterData: payload,
    });
    revalidateAcademyPaths();
    return { ok: true, data: { id: d.id }, message: "تم تحديث الحلقة." };
  }

  const { data: created, error } = await admin
    .from("halaqat")
    .insert({ ...payload, created_by: auth.ctx.realUser.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء الحلقة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "halaqat",
    entityId: created.id,
    afterData: payload,
  });
  revalidateAcademyPaths();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء الحلقة." };
}

export async function addHalaqaMemberAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("sessions.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const parsed = halaqaMemberSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات العضو غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("halaqa_members").upsert(
    {
      halaqa_id: parsed.data.halaqaId,
      user_id: parsed.data.userId,
      status: parsed.data.status,
    },
    { onConflict: "halaqa_id,user_id" }
  );
  if (error) return { ok: false, error: "تعذر تحديث عضوية الطالب في الحلقة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "upsert_member",
    entityType: "halaqa_members",
    entityId: parsed.data.halaqaId,
    afterData: parsed.data,
  });

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم حفظ عضوية الطالب." };
}

export async function recordHalaqaAttendanceAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };

  const parsed = halaqaAttendanceSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات الحضور غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: halaqa } = await admin
    .from("halaqat")
    .select("teacher_id")
    .eq("id", parsed.data.halaqaId)
    .maybeSingle();

  const canRecord =
    hasPermission(ctx.effectiveUser, "sessions.write") ||
    halaqa?.teacher_id === ctx.effectiveUser.userId;
  if (!canRecord)
    return { ok: false, error: "غير مصرح لك بتسجيل حضور هذه الحلقة." };

  const { error } = await admin.from("halaqa_attendance").upsert(
    {
      halaqa_id: parsed.data.halaqaId,
      session_date: parsed.data.sessionDate,
      user_id: parsed.data.userId,
      status: parsed.data.status,
      note: parsed.data.note || null,
      recorded_by: ctx.realUser.userId,
    },
    { onConflict: "halaqa_id,session_date,user_id" }
  );
  if (error) return { ok: false, error: "تعذر تسجيل الحضور." };

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم تسجيل الحضور." };
}

// 3) Assignments & Submissions (text/external-link only)
export async function upsertAssignmentAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };
  const isAdmin = hasPermission(ctx.effectiveUser, "courses.write");
  if (!isAdmin && !ctx.effectiveUser.isTeacher) {
    return { ok: false, error: "غير مصرح بإنشاء الواجبات." };
  }

  const parsed = assignmentFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الواجب غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const payload = {
    title_ar: d.titleAr,
    description_ar: d.descriptionAr || null,
    course_id: d.courseId || null,
    halaqa_id: d.halaqaId || null,
    teacher_id: ctx.effectiveUser.userId,
    due_at: d.dueAt || null,
    max_score: d.maxScore,
    attachment_url: d.attachmentUrl || null,
    status: d.status,
  };

  if (d.id) {
    const { data: existing } = await admin
      .from("assignments")
      .select("teacher_id")
      .eq("id", d.id)
      .maybeSingle();
    if (!isAdmin && existing?.teacher_id !== ctx.effectiveUser.userId) {
      return { ok: false, error: "لا يمكنك تعديل واجب معلم آخر." };
    }
    const { error } = await admin
      .from("assignments")
      .update(payload)
      .eq("id", d.id);
    if (error) return { ok: false, error: "تعذر تحديث الواجب." };
    revalidateAcademyPaths();
    return { ok: true, data: { id: d.id }, message: "تم تحديث الواجب." };
  }

  const { data: created, error } = await admin
    .from("assignments")
    .insert({ ...payload, created_by: ctx.realUser.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء الواجب." };
  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "create",
    entityType: "assignments",
    entityId: created.id,
    afterData: payload,
  });
  revalidateAcademyPaths();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء الواجب." };
}

export async function submitAssignmentAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لتسليم الواجب." };

  const rl = await consumeRateLimit({
    bucketKey: `assignment-submit:${ctx.effectiveUser.userId}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) return { ok: false, error: "محاولات كثيرة، حاول لاحقاً." };

  const parsed = assignmentSubmissionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات التسليم غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: assignment } = await admin
    .from("assignments")
    .select("id, status, course_id, halaqa_id")
    .eq("id", parsed.data.assignmentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!assignment || assignment.status !== "published") {
    return { ok: false, error: "الواجب غير متاح للتسليم." };
  }

  const { error } = await admin.from("assignment_submissions").upsert(
    {
      assignment_id: parsed.data.assignmentId,
      user_id: ctx.effectiveUser.userId,
      submission_text: parsed.data.submissionText || null,
      submission_url: parsed.data.submissionUrl || null,
      status: "submitted",
    },
    { onConflict: "assignment_id,user_id" }
  );
  if (error) return { ok: false, error: "تعذر تسليم الواجب." };

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم تسليم الواجب بنجاح." };
}

export async function gradeAssignmentSubmissionAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };

  const parsed = gradeAssignmentSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات التقييم غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: sub } = await admin
    .from("assignment_submissions")
    .select("id, assignment_id")
    .eq("id", parsed.data.submissionId)
    .maybeSingle();
  if (!sub) return { ok: false, error: "التسليم غير موجود." };

  const { data: assignment } = await admin
    .from("assignments")
    .select("teacher_id, max_score")
    .eq("id", sub.assignment_id)
    .maybeSingle();

  const canGrade =
    hasPermission(ctx.effectiveUser, "courses.write") ||
    assignment?.teacher_id === ctx.effectiveUser.userId;
  if (!canGrade) return { ok: false, error: "غير مصرح بتقييم هذا الواجب." };

  if (
    parsed.data.score !== null &&
    assignment &&
    parsed.data.score > assignment.max_score
  ) {
    return {
      ok: false,
      error: `الدرجة تتجاوز الحد الأقصى (${assignment.max_score}).`,
    };
  }

  const { error } = await admin
    .from("assignment_submissions")
    .update({
      status: parsed.data.status,
      score: parsed.data.score,
      teacher_note: parsed.data.teacherNote || null,
      graded_by: ctx.realUser.userId,
      graded_at: new Date().toISOString(),
    })
    .eq("id", sub.id);

  if (error) return { ok: false, error: "تعذر حفظ التقييم." };
  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "grade_assignment",
    entityType: "assignment_submissions",
    entityId: sub.id,
    afterData: parsed.data,
  });

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم حفظ تقييم الواجب." };
}

// 4) Library (external links only)
export async function upsertLibraryItemAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = libraryItemFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المكتبة غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const payload = {
    title_ar: d.titleAr,
    author_ar: d.authorAr || null,
    category: d.category,
    description_ar: d.descriptionAr || null,
    external_url: d.externalUrl.url,
    provider: d.externalUrl.provider,
    source_license_note: d.sourceLicenseNote,
    status: d.status,
    sort_order: d.sortOrder,
  };

  if (d.id) {
    const { error } = await admin
      .from("library_items")
      .update(payload)
      .eq("id", d.id);
    if (error) return { ok: false, error: "تعذر تحديث المرجع." };
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "library_items",
      entityId: d.id,
      afterData: payload,
    });
    revalidateAcademyPaths();
    return { ok: true, data: { id: d.id }, message: "تم تحديث المرجع." };
  }

  const { data: created, error } = await admin
    .from("library_items")
    .insert({ ...payload, created_by: auth.ctx.realUser.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إضافة المرجع." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "library_items",
    entityId: created.id,
    afterData: payload,
  });
  revalidateAcademyPaths();
  return { ok: true, data: { id: created.id }, message: "تمت إضافة المرجع." };
}

export async function deleteLibraryItemAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  await admin
    .from("library_items")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم حذف المرجع." };
}

// 5) Ijazah Requests & Issued Records
export async function submitIjazahRequestAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لتقديم طلب إجازة." };

  const parsed = ijazahRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الطلب غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: created, error } = await admin
    .from("ijazah_requests")
    .insert({
      user_id: ctx.effectiveUser.userId,
      riwaya_label_ar: parsed.data.riwayaLabelAr,
      requirements_note: parsed.data.requirementsNote || null,
      status: "pending",
    })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إرسال طلب الإجازة." };

  revalidateAcademyPaths();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إرسال طلب الإجازة للمراجعة العلمية.",
  };
}

export async function issueIjazahRecordAction(
  rawInput: unknown
): Promise<ActionResult<{ verificationCode: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = issueIjazahSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الإصدار غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: studentProfile } = await admin
    .from("profiles")
    .select("full_name")
    .eq("id", parsed.data.userId)
    .maybeSingle();

  const verificationCode = generateVerificationCode(14);
  const { data: rec, error } = await admin
    .from("ijazah_records")
    .insert({
      request_id: parsed.data.requestId || null,
      user_id: parsed.data.userId,
      verification_code: verificationCode,
      student_name_snapshot: studentProfile?.full_name || "طالب مجاز",
      hide_student_name: parsed.data.hideStudentName,
      riwaya_label_ar: parsed.data.riwayaLabelAr,
      issuer_name_ar: parsed.data.issuerNameAr,
    })
    .select("id")
    .single();

  if (error || !rec) return { ok: false, error: "تعذر إصدار سجل الإجازة." };

  if (parsed.data.requestId) {
    await admin
      .from("ijazah_requests")
      .update({ status: "issued" })
      .eq("id", parsed.data.requestId);
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "issue_ijazah",
    entityType: "ijazah_records",
    entityId: rec.id,
    afterData: {
      verification_code: verificationCode,
      user_id: parsed.data.userId,
    },
  });

  revalidateAcademyPaths();
  return {
    ok: true,
    data: { verificationCode },
    message: "تم إصدار الإجازة وتوليد رمز التحقق.",
  };
}

// 6) Support Tickets (strictly student <-> admin)
export async function createSupportTicketAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول لفتح تذكرة دعم." };

  const rl = await consumeRateLimit({
    bucketKey: `support-ticket:${ctx.effectiveUser.userId}`,
    limit: 10,
    windowSeconds: 3600,
  });
  if (!rl.allowed) return { ok: false, error: "محاولات كثيرة، حاول لاحقاً." };

  const parsed = supportTicketCreateSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات التذكرة غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: created, error } = await admin
    .from("support_tickets")
    .insert({
      user_id: ctx.effectiveUser.userId,
      subject: parsed.data.subject,
      category: parsed.data.category,
      message: parsed.data.message,
      status: "open",
    })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء التذكرة." };

  revalidateAcademyPaths();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إرسال تذكرتك للإدارة.",
  };
}

export async function replySupportTicketAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };

  const parsed = supportTicketReplySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "الرد غير صالح.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: ticket } = await admin
    .from("support_tickets")
    .select("id, user_id")
    .eq("id", parsed.data.ticketId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!ticket) return { ok: false, error: "التذكرة غير موجودة." };

  const isAdmin =
    hasPermission(ctx.effectiveUser, "communication.write") ||
    hasPermission(ctx.effectiveUser, "users.manage");
  if (!isAdmin && ticket.user_id !== ctx.effectiveUser.userId) {
    return { ok: false, error: "غير مصرح بالرد على هذه التذكرة." };
  }

  const { error } = await admin.from("support_ticket_replies").insert({
    ticket_id: ticket.id,
    author_id: ctx.effectiveUser.userId,
    author_is_admin: isAdmin,
    body: parsed.data.body,
  });
  if (error) return { ok: false, error: "تعذر إرسال الرد." };

  if (isAdmin && parsed.data.status) {
    await admin
      .from("support_tickets")
      .update({ status: parsed.data.status })
      .eq("id", ticket.id);
    await writeAuditLog({
      actorId: ctx.realUser.userId,
      impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
      action: "reply_support_ticket",
      entityType: "support_tickets",
      entityId: ticket.id,
      afterData: { status: parsed.data.status },
    });
  }

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "تم إضافة الرد." };
}

// 7) Surveys & Opt-in student testimonials
export async function upsertSurveyAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = surveyFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الاستبيان غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const payload = {
    title_ar: d.titleAr,
    description_ar: d.descriptionAr || null,
    questions_json: d.questions as unknown as Json,
    status: d.status,
  };

  if (d.id) {
    const { error } = await admin
      .from("surveys")
      .update(payload)
      .eq("id", d.id);
    if (error) return { ok: false, error: "تعذر تحديث الاستبيان." };
    revalidateAcademyPaths();
    return { ok: true, data: { id: d.id }, message: "تم تحديث الاستبيان." };
  }

  const { data: created, error } = await admin
    .from("surveys")
    .insert({ ...payload, created_by: auth.ctx.realUser.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء الاستبيان." };
  revalidateAcademyPaths();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء الاستبيان." };
}

export async function submitSurveyResponseAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول للمشاركة." };

  const parsed = surveyResponseSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "إجابات غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("survey_responses").upsert(
    {
      survey_id: parsed.data.surveyId,
      user_id: ctx.effectiveUser.userId,
      answers_json: parsed.data.answers as unknown as Json,
    },
    { onConflict: "survey_id,user_id" }
  );
  if (error) return { ok: false, error: "تعذر إرسال الإجابة." };

  revalidateAcademyPaths();
  return { ok: true, data: undefined, message: "شكراً لمشاركتك رأيك." };
}

export async function submitOptInTestimonialAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };

  const schema = z.object({
    quoteAr: z
      .string()
      .trim()
      .min(10, "اكتب رأيك (١٠ أحرف على الأقل)")
      .max(800),
    rating: z.coerce.number().int().min(1).max(5).default(5),
    isOptIn: z.literal(true, {
      errorMap: () => ({ message: "يجب الموافقة الصريحة على نشر شهادتك." }),
    }),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الشهادة غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("testimonials").insert({
    author_name_ar: ctx.effectiveUser.fullName || "طالب مشارك",
    quote_ar: parsed.data.quoteAr,
    rating: parsed.data.rating,
    user_id: ctx.effectiveUser.userId,
    is_opt_in: true,
    status: "draft",
    approval_status: "pending",
    is_demo: false,
  });
  if (error) return { ok: false, error: "تعذر إرسال رأيك." };

  revalidateAcademyPaths();
  return {
    ok: true,
    data: undefined,
    message: "تم إرسال شهادتك للمراجعة قبل النشر.",
  };
}

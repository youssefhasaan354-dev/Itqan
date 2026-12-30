"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { isVisibilityEnabled } from "@/config/site";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { generateVerificationCode } from "@/lib/academy/timezone";
import { writeAuditLog } from "@/lib/audit";
import {
  assertActionPermission,
  getAuthSessionContext,
  hasPermission,
} from "@/lib/auth/session";
import { hasActiveTeacherStudentRelationship } from "@/lib/hifz/teacher-access";
import { normalizeExternalLink } from "@/lib/links/external-links";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

function revalidateAllExtensions() {
  revalidatePath("/plan");
  revalidatePath("/placement");
  revalidatePath("/events");
  revalidatePath("/competitions");
  revalidatePath("/join-teacher");
  revalidatePath("/kids");
  revalidatePath("/admin/fees");
  revalidatePath("/admin/extensions");
  revalidatePath("/parent");
}

// ============================================================
// Stage 2: Per-student memorisation plan & placement test
// ============================================================
export async function upsertMemorisationPlanAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };
  const isAdmin = hasPermission(ctx.effectiveUser, "courses.write");
  if (!isAdmin && !ctx.effectiveUser.isTeacher) {
    return { ok: false, error: "غير مصرح بتعديل خطة الحفظ." };
  }

  const parsed = z
    .object({
      studentId: z.string().uuid(),
      planDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      newHifzTarget: z.string().trim().max(400).default(""),
      reviewTarget: z.string().trim().max(400).default(""),
      dailyWirdTarget: z.string().trim().max(400).default(""),
      teacherNote: z.string().trim().max(1000).optional().default(""),
    })
    .safeParse(rawInput);

  if (!parsed.success)
    return { ok: false, error: "بيانات خطة الحفظ غير صالحة." };

  const d = parsed.data;
  const admin = createSupabaseAdminClient();

  if (!isAdmin) {
    const assigned = await hasActiveTeacherStudentRelationship(
      admin,
      ctx.effectiveUser.userId,
      d.studentId
    );
    if (!assigned) {
      return {
        ok: false,
        error: "هذا الطالب غير مسند إليك حالياً ولا يمكنك تعديل خطته.",
      };
    }
  }

  const { data: row, error } = await admin
    .from("student_memorisation_plans")
    .upsert(
      {
        student_id: d.studentId,
        teacher_id: ctx.effectiveUser.userId,
        plan_date: d.planDate,
        new_hifz_target: d.newHifzTarget,
        review_target: d.reviewTarget,
        daily_wird_target: d.dailyWirdTarget,
        teacher_note: d.teacherNote || null,
        deleted_at: null,
      },
      { onConflict: "student_id,plan_date" }
    )
    .select("id")
    .single();

  if (error || !row) return { ok: false, error: "تعذر حفظ خطة الحفظ." };

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "upsert_memorisation_plan",
    entityType: "student_memorisation_plans",
    entityId: row.id,
    afterData: d,
  });

  revalidateAllExtensions();
  return { ok: true, data: { id: row.id }, message: "تم حفظ خطة الحفظ." };
}

export async function deleteMemorisationPlanAction(
  rawId: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };
  const isAdmin = hasPermission(ctx.effectiveUser, "courses.write");
  if (!isAdmin && !ctx.effectiveUser.isTeacher) {
    return { ok: false, error: "غير مصرح بحذف خطة الحفظ." };
  }
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: plan } = await admin
    .from("student_memorisation_plans")
    .select("id, student_id")
    .eq("id", idParsed.data)
    .maybeSingle();
  if (!plan) return { ok: false, error: "الخطة غير موجودة." };

  if (!isAdmin) {
    const assigned = await hasActiveTeacherStudentRelationship(
      admin,
      ctx.effectiveUser.userId,
      plan.student_id
    );
    if (!assigned) {
      return { ok: false, error: "هذا الطالب غير مسند إليك حالياً." };
    }
  }

  const { error } = await admin
    .from("student_memorisation_plans")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف الخطة." };

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "student_memorisation_plans",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل خطة الحفظ إلى السلة." };
}

export async function restoreMemorisationPlanAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("student_memorisation_plans")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة الخطة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "student_memorisation_plans",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة خطة الحفظ." };
}

export async function toggleMemorisationPlanItemAction(
  rawInput: unknown
): Promise<ActionResult> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };

  const parsed = z
    .object({
      planId: z.string().uuid(),
      field: z.enum(["new_hifz_done", "review_done", "daily_wird_done"]),
      value: z.boolean(),
    })
    .safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: plan } = await admin
    .from("student_memorisation_plans")
    .select("id, student_id")
    .eq("id", parsed.data.planId)
    .maybeSingle();

  if (!plan || plan.student_id !== ctx.effectiveUser.userId) {
    return { ok: false, error: "غير مصرح بتعديل هذه الخطة." };
  }

  const checkedOffAt = new Date().toISOString();
  const patch =
    parsed.data.field === "new_hifz_done"
      ? { new_hifz_done: parsed.data.value, checked_off_at: checkedOffAt }
      : parsed.data.field === "review_done"
        ? { review_done: parsed.data.value, checked_off_at: checkedOffAt }
        : { daily_wird_done: parsed.data.value, checked_off_at: checkedOffAt };
  const { error } = await admin
    .from("student_memorisation_plans")
    .update(patch)
    .eq("id", plan.id);

  if (error) return { ok: false, error: "تعذر تحديث حالة الإنجاز." };
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم التحديث." };
}

export async function suggestPlacementFromAttemptAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; suggestedLevel: string }>> {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_placement_test")) {
    return { ok: false, error: "صفحة تحديد المستوى غير مفعّلة حالياً." };
  }
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول." };

  // SECURITY: Never accept client-supplied scorePercentage. Read score & quiz strictly
  // from the student's own submitted `attempts` record stored in the database.
  const parsed = z
    .object({
      attemptId: z.string().uuid(),
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "معرّف محاولة الاختبار غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: attempt, error: attErr } = await admin
    .from("attempts")
    .select("id, user_id, quiz_id, score_percentage, submitted_at")
    .eq("id", parsed.data.attemptId)
    .eq("user_id", ctx.effectiveUser.userId)
    .maybeSingle();

  if (attErr || !attempt || !attempt.submitted_at) {
    return {
      ok: false,
      error: "محاولة الاختبار غير موجودة أو لم تُسلَّم بعد.",
    };
  }

  const scorePct = Math.max(
    0,
    Math.min(100, Number(attempt.score_percentage ?? 0))
  );
  const suggestedLevel =
    scorePct >= 80 ? "advanced" : scorePct >= 50 ? "intermediate" : "beginner";

  const { data: created, error } = await admin
    .from("placement_results")
    .insert({
      user_id: ctx.effectiveUser.userId,
      quiz_id: attempt.quiz_id,
      attempt_id: attempt.id,
      score_percentage: scorePct,
      suggested_level: suggestedLevel,
      status: "suggested",
    })
    .select("id")
    .single();

  if (error || !created)
    return { ok: false, error: "تعذر حفظ نتيجة تحديد المستوى." };
  revalidateAllExtensions();
  return {
    ok: true,
    data: { id: created.id, suggestedLevel },
    message: "تم اقتراح المستوى وبانتظار اعتماد الإدارة.",
  };
}

export async function confirmPlacementResultAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid(),
      confirmedLevel: z.enum(["beginner", "intermediate", "advanced"]),
      confirmedHalaqaId: z.string().uuid().nullable().optional().default(null),
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "بيانات الاعتماد غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("placement_results")
    .update({
      confirmed_level: parsed.data.confirmedLevel,
      confirmed_halaqa_id: parsed.data.confirmedHalaqaId || null,
      status: "confirmed",
      confirmed_by: auth.ctx.realUser.userId,
      confirmed_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.id);

  if (error) return { ok: false, error: "تعذر اعتماد تحديد المستوى." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "confirm_placement",
    entityType: "placement_results",
    entityId: parsed.data.id,
    afterData: parsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم اعتماد المستوى والحلقة." };
}

export async function deletePlacementResultAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("placement_results")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف نتيجة تحديد المستوى." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "placement_results",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل النتيجة إلى السلة." };
}

export async function restorePlacementResultAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("placement_results")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة نتيجة تحديد المستوى." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "placement_results",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة النتيجة." };
}

// ============================================================
// Stage 3: Events, Competitions & Join as Teacher
// ============================================================
export async function upsertEventAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("sessions.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid().optional(),
      slug: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      titleAr: z.string().trim().min(2).max(160),
      descriptionAr: z.string().trim().max(2000).optional().default(""),
      startsAt: z.string().min(4),
      endsAt: z.string().optional().default(""),
      capacity: z.coerce.number().int().min(1).max(5000).default(100),
      externalUrl: z.string().trim().optional().default(""),
      status: z.enum(["draft", "published", "archived"]).default("draft"),
    })
    .safeParse(rawInput);

  if (!parsed.success)
    return { ok: false, error: "بيانات الفعالية غير صالحة." };
  const d = parsed.data;
  let extUrl: string | null = null;
  let provider: string | null = null;
  if (d.externalUrl) {
    const norm = normalizeExternalLink(d.externalUrl);
    if (!norm.ok) return { ok: false, error: norm.error };
    extUrl = norm.data.url;
    provider = norm.data.provider;
  }

  const startsDate = new Date(d.startsAt);
  if (Number.isNaN(startsDate.getTime())) {
    return { ok: false, error: "تاريخ بداية الفعالية غير صالح." };
  }
  let endsIso: string | null = null;
  if (d.endsAt) {
    const endsDate = new Date(d.endsAt);
    if (Number.isNaN(endsDate.getTime())) {
      return { ok: false, error: "تاريخ نهاية الفعالية غير صالح." };
    }
    endsIso = endsDate.toISOString();
  }

  const admin = createSupabaseAdminClient();
  const payload = {
    slug: d.slug,
    title_ar: d.titleAr,
    description_ar: d.descriptionAr || null,
    starts_at: startsDate.toISOString(),
    ends_at: endsIso,
    capacity: d.capacity,
    external_url: extUrl,
    provider,
    status: d.status,
  };

  if (d.id) {
    const { data: before } = await admin
      .from("events")
      .select("slug, title_ar, starts_at, ends_at, capacity, status")
      .eq("id", d.id)
      .maybeSingle();
    const { error } = await admin.from("events").update(payload).eq("id", d.id);
    if (error) return { ok: false, error: "تعذر تحديث الفعالية." };
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "events",
      entityId: d.id,
      beforeData: before ?? null,
      afterData: payload,
    });
    revalidateAllExtensions();
    return { ok: true, data: { id: d.id }, message: "تم تحديث الفعالية." };
  }

  const { data: created, error } = await admin
    .from("events")
    .insert({ ...payload, created_by: auth.ctx.realUser.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء الفعالية." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "events",
    entityId: created.id,
    afterData: payload,
  });
  revalidateAllExtensions();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء الفعالية." };
}

export async function deleteEventAction(rawId: unknown): Promise<ActionResult> {
  const auth = await assertActionPermission("sessions.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("events")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف الفعالية." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "events",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل الفعالية إلى السلة." };
}

export async function restoreEventAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("sessions.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("events")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة الفعالية." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "events",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة الفعالية." };
}

export async function registerForEventAction(
  rawEventId: unknown
): Promise<ActionResult> {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_events")) {
    return { ok: false, error: "صفحة الفعاليات غير مفعّلة حالياً." };
  }
  const ctx = await getAuthSessionContext();
  if (!ctx)
    return { ok: false, error: "يجب تسجيل الدخول للتسجيل في الفعالية." };

  const idParsed = z.string().uuid().safeParse(rawEventId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.rpc("register_for_event_atomic", {
    p_event_id: idParsed.data,
    p_user_id: ctx.effectiveUser.userId,
  });

  if (error || !data || typeof data !== "object") {
    return { ok: false, error: "تعذر إتمام التسجيل." };
  }
  const res = data as { ok?: boolean; error?: string; message?: string };
  if (!res.ok) {
    return { ok: false, error: res.error ?? "تعذر إتمام التسجيل." };
  }

  revalidateAllExtensions();
  return {
    ok: true,
    data: undefined,
    message: res.message ?? "تم تسجيلك في الفعالية بنجاح.",
  };
}

export async function submitTeacherApplicationAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_join_teacher")) {
    return { ok: false, error: "نموذج انضمام المعلمين مغلق حالياً." };
  }

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rl = await consumeRateLimit({
    bucketKey: `join-teacher:${ip}`,
    limit: 5,
    windowSeconds: 3600,
  });
  if (!rl.allowed) return { ok: false, error: "محاولات كثيرة، حاول لاحقاً." };

  const parsed = z
    .object({
      fullName: z.string().trim().min(3).max(120),
      email: z.string().trim().email().max(160),
      phone: z.string().trim().max(40).optional().default(""),
      specialtiesAr: z.string().trim().min(3).max(300),
      bioAr: z.string().trim().min(10).max(2000),
      sampleUrl: z.string().trim().optional().default(""),
    })
    .safeParse(rawInput);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الطلب غير صالحة.",
    };
  }

  let sampleUrl: string | null = null;
  if (parsed.data.sampleUrl) {
    const norm = normalizeExternalLink(parsed.data.sampleUrl);
    if (!norm.ok) return { ok: false, error: norm.error };
    sampleUrl = norm.data.url;
  }

  const admin = createSupabaseAdminClient();
  const { data: created, error } = await admin
    .from("teacher_applications")
    .insert({
      full_name: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      phone: parsed.data.phone || null,
      specialties_ar: parsed.data.specialtiesAr,
      bio_ar: parsed.data.bioAr,
      sample_url: sampleUrl,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !created)
    return { ok: false, error: "تعذر إرسال طلب الانضمام." };
  revalidateAllExtensions();
  return {
    ok: true,
    data: { id: created.id },
    message:
      "تم استلام طلبك بنجاح وسيُراجَع من الإدارة دون منح صلاحيات قبل الموافقة.",
  };
}

export async function reviewTeacherApplicationAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid(),
      status: z.enum([
        "pending",
        "reviewing",
        "interview",
        "approved",
        "rejected",
      ]),
      reviewNotes: z.string().trim().max(1000).optional().default(""),
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "بيانات المراجعة غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: appRow } = await admin
    .from("teacher_applications")
    .select("*")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (!appRow) return { ok: false, error: "طلب المعلم غير موجود." };

  const { error } = await admin
    .from("teacher_applications")
    .update({
      status: parsed.data.status,
      review_notes: parsed.data.reviewNotes || null,
      rejection_reason:
        parsed.data.status === "rejected"
          ? parsed.data.reviewNotes || null
          : null,
      reviewed_by: auth.ctx.realUser.userId,
    })
    .eq("id", parsed.data.id);

  if (error) return { ok: false, error: "تعذر تحديث حالة الطلب." };

  // SECURITY: Teacher permissions are granted ONLY upon explicit admin approval.
  if (parsed.data.status === "approved" && appRow.user_id) {
    const { data: teacherRole } = await admin
      .from("roles")
      .select("id")
      .eq("slug", "teacher")
      .maybeSingle();

    const slugBase = `teacher-${appRow.user_id.slice(0, 8)}`;
    await admin
      .from("profiles")
      .update({
        is_teacher: true,
        ...(teacherRole?.id ? { role_id: teacherRole.id } : {}),
        teacher_slug: slugBase,
        qualifications_ar: appRow.qualifications_ar || appRow.specialties_ar,
        qualifications_en: appRow.qualifications_en || null,
        ijazah_ar: appRow.ijazah_ar || null,
        ijazah_en: appRow.ijazah_en || null,
        experience_years: appRow.experience_years ?? null,
        experience_ar: appRow.experience_ar || null,
        experience_en: appRow.experience_en || null,
        riwayat: appRow.riwayat ?? [],
        languages: appRow.languages ?? [],
        bio_ar: appRow.bio_ar || null,
      })
      .eq("id", appRow.user_id);
  } else if (parsed.data.status === "rejected" && appRow.user_id) {
    await admin
      .from("profiles")
      .update({ is_teacher: false, teacher_public_visible: false })
      .eq("id", appRow.user_id);
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "review_teacher_application",
    entityType: "teacher_applications",
    entityId: parsed.data.id,
    beforeData: { status: appRow.status },
    afterData: parsed.data,
  });
  revalidateAllExtensions();
  revalidatePath("/teachers");
  revalidatePath("/dashboard");
  return { ok: true, data: undefined, message: "تم تحديث حالة طلب المعلم." };
}

export async function getTeacherCvSignedUrlAction(
  rawId: unknown
): Promise<ActionResult<{ url: string }>> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: appRow } = await admin
    .from("teacher_applications")
    .select("cv_storage_path")
    .eq("id", idParsed.data)
    .maybeSingle();

  if (!appRow?.cv_storage_path) {
    return { ok: false, error: "لا توجد سيرة ذاتية مرفقة بهذا الطلب." };
  }

  const { data: signed, error } = await admin.storage
    .from("teacher-cvs")
    .createSignedUrl(appRow.cv_storage_path, 300);
  if (error || !signed?.signedUrl) {
    return { ok: false, error: "تعذر إنشاء رابط تحميل السيرة الذاتية." };
  }
  return {
    ok: true,
    data: { url: signed.signedUrl },
    message: "تم إنشاء رابط مؤقت لعرض السيرة الذاتية.",
  };
}

export async function deleteTeacherApplicationAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("teacher_applications")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف طلب المعلم." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "teacher_applications",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل الطلب إلى السلة." };
}

export async function restoreTeacherApplicationAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("teacher_applications")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة طلب المعلم." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "teacher_applications",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة الطلب." };
}

export async function upsertCompetitionAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid().optional(),
      slug: z
        .string()
        .trim()
        .min(2)
        .max(80)
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
      titleAr: z.string().trim().min(2).max(160),
      descriptionAr: z.string().trim().max(2000).optional().default(""),
      rulesAr: z.string().trim().max(3000).optional().default(""),
      startsAt: z.string().min(4),
      endsAt: z.string().optional().default(""),
      externalUrl: z.string().trim().optional().default(""),
      status: z.enum(["draft", "published", "archived"]).default("draft"),
    })
    .safeParse(rawInput);

  if (!parsed.success)
    return { ok: false, error: "بيانات المسابقة غير صالحة." };
  const d = parsed.data;

  let extUrl: string | null = null;
  if (d.externalUrl) {
    const norm = normalizeExternalLink(d.externalUrl);
    if (!norm.ok) return { ok: false, error: norm.error };
    extUrl = norm.data.url;
  }

  const startsDate = new Date(d.startsAt);
  if (Number.isNaN(startsDate.getTime())) {
    return { ok: false, error: "تاريخ بداية المسابقة غير صالح." };
  }
  let endsIso: string | null = null;
  if (d.endsAt) {
    const endsDate = new Date(d.endsAt);
    if (Number.isNaN(endsDate.getTime())) {
      return { ok: false, error: "تاريخ نهاية المسابقة غير صالح." };
    }
    endsIso = endsDate.toISOString();
  }

  const payload = {
    slug: d.slug,
    title_ar: d.titleAr,
    description_ar: d.descriptionAr || null,
    rules_ar: d.rulesAr || null,
    starts_at: startsDate.toISOString(),
    ends_at: endsIso,
    external_url: extUrl,
    status: d.status,
  };

  const admin = createSupabaseAdminClient();
  if (d.id) {
    const { data: before } = await admin
      .from("competitions")
      .select("slug, title_ar, status")
      .eq("id", d.id)
      .maybeSingle();
    const { error } = await admin
      .from("competitions")
      .update(payload)
      .eq("id", d.id);
    if (error) return { ok: false, error: "تعذر تحديث المسابقة." };
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "competitions",
      entityId: d.id,
      beforeData: before ?? null,
      afterData: payload,
    });
    revalidateAllExtensions();
    return { ok: true, data: { id: d.id }, message: "تم تحديث المسابقة." };
  }

  const { data: created, error } = await admin
    .from("competitions")
    .insert({ ...payload, created_by: auth.ctx.realUser.userId })
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء المسابقة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "competitions",
    entityId: created.id,
    afterData: payload,
  });
  revalidateAllExtensions();
  return { ok: true, data: { id: created.id }, message: "تم إنشاء المسابقة." };
}

export async function deleteCompetitionAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("competitions")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف المسابقة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "competitions",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل المسابقة إلى السلة." };
}

export async function restoreCompetitionAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("competitions")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة المسابقة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "competitions",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة المسابقة." };
}

export async function recordCompetitionResultAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      competitionId: z.string().uuid(),
      userId: z.string().uuid(),
      resultLabelAr: z.string().trim().min(2).max(120),
      score: z.coerce
        .number()
        .min(0)
        .max(1000)
        .nullable()
        .optional()
        .default(null),
      notesAr: z.string().trim().max(500).optional().default(""),
    })
    .safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات النتيجة غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("competition_results").upsert(
    {
      competition_id: parsed.data.competitionId,
      user_id: parsed.data.userId,
      result_label_ar: parsed.data.resultLabelAr,
      score: parsed.data.score,
      notes_ar: parsed.data.notesAr || null,
      published_at: new Date().toISOString(),
      created_by: auth.ctx.realUser.userId,
      deleted_at: null,
    },
    { onConflict: "competition_id,user_id" }
  );

  if (error) return { ok: false, error: "تعذر حفظ النتيجة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "record_competition_result",
    entityType: "competition_results",
    entityId: parsed.data.competitionId,
    afterData: parsed.data,
  });
  revalidateAllExtensions();
  return {
    ok: true,
    data: undefined,
    message: "تم حفظ النتيجة الخاصة بالمتسابق.",
  };
}

export async function deleteCompetitionResultAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("competition_results")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف النتيجة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "competition_results",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل النتيجة إلى السلة." };
}

export async function restoreCompetitionResultAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("competition_results")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة النتيجة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "competition_results",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة النتيجة." };
}

// ============================================================
// Stage 4: Kids Corner (curated external links only)
// ============================================================
export async function upsertKidsResourceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid().optional(),
      titleAr: z.string().trim().min(2).max(140),
      category: z
        .enum(["stories", "alphabet", "recitation", "games", "videos"])
        .default("stories"),
      ageGroup: z.string().trim().max(30).default("4-10"),
      descriptionAr: z.string().trim().max(500).optional().default(""),
      externalUrl: z.string().trim().min(1),
      sourceNote: z.string().trim().max(300).optional().default(""),
      status: z.enum(["draft", "published", "archived"]).default("draft"),
    })
    .safeParse(rawInput);

  if (!parsed.success) return { ok: false, error: "بيانات المورد غير صالحة." };
  const norm = normalizeExternalLink(parsed.data.externalUrl);
  if (!norm.ok) return { ok: false, error: norm.error };

  const admin = createSupabaseAdminClient();
  const payload = {
    title_ar: parsed.data.titleAr,
    category: parsed.data.category,
    age_group: parsed.data.ageGroup,
    description_ar: parsed.data.descriptionAr || null,
    external_url: norm.data.url,
    provider: norm.data.provider,
    source_note: parsed.data.sourceNote,
    status: parsed.data.status,
  };

  if (parsed.data.id) {
    const { data: before } = await admin
      .from("kids_resources")
      .select("title_ar, category, status, external_url")
      .eq("id", parsed.data.id)
      .maybeSingle();
    const { error } = await admin
      .from("kids_resources")
      .update(payload)
      .eq("id", parsed.data.id);
    if (error) return { ok: false, error: "تعذر تحديث رابط الأطفال." };
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "kids_resources",
      entityId: parsed.data.id,
      beforeData: before ?? null,
      afterData: payload,
    });
    revalidateAllExtensions();
    return {
      ok: true,
      data: { id: parsed.data.id },
      message: "تم تحديث رابط الأطفال.",
    };
  }

  const { data: created, error } = await admin
    .from("kids_resources")
    .insert({ ...payload, created_by: auth.ctx.realUser.userId })
    .select("id")
    .single();

  if (error || !created)
    return { ok: false, error: "تعذر إضافة رابط الأطفال." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "kids_resources",
    entityId: created.id,
    afterData: { title_ar: parsed.data.titleAr, external_url: norm.data.url },
  });
  revalidateAllExtensions();
  return {
    ok: true,
    data: { id: created.id },
    message: "تمت إضافة الرابط لركن الأطفال.",
  };
}

export async function deleteKidsResourceAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("kids_resources")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر حذف المورد." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "kids_resources",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تم نقل الرابط إلى السلة." };
}

export async function restoreKidsResourceAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("kids_resources")
    .update({ deleted_at: null })
    .eq("id", idParsed.data);
  if (error) return { ok: false, error: "تعذر استعادة المورد." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "kids_resources",
    entityId: idParsed.data,
  });
  revalidateAllExtensions();
  return { ok: true, data: undefined, message: "تمت استعادة الرابط." };
}

// ============================================================
// Stage 5A: Manual Fee Invoices & Cash/Wallet/Transfer Payments
// ============================================================
export async function createFeeInvoiceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string; invoiceNumber: string }>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      userId: z.string().uuid(),
      feeType: z.enum(["monthly", "course", "other"]).default("monthly"),
      labelAr: z.string().trim().min(2).max(160),
      amountEgp: z.coerce.number().min(0).max(500000),
      discountEgp: z.coerce.number().min(0).max(500000).default(0),
      dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      notes: z.string().trim().max(500).optional().default(""),
    })
    .safeParse(rawInput);

  if (!parsed.success)
    return { ok: false, error: "بيانات الفاتورة غير صالحة." };
  const amountCents = Math.round(parsed.data.amountEgp * 100);
  const discountCents = Math.min(
    amountCents,
    Math.round(parsed.data.discountEgp * 100)
  );
  const netDue = Math.max(0, amountCents - discountCents);
  const invoiceNumber = `INV-${generateVerificationCode(10)}`;

  const admin = createSupabaseAdminClient();
  const { data: created, error } = await admin
    .from("student_fee_invoices")
    .insert({
      invoice_number: invoiceNumber,
      user_id: parsed.data.userId,
      fee_type: parsed.data.feeType,
      label_ar: parsed.data.labelAr,
      amount_cents: amountCents,
      discount_cents: discountCents,
      paid_cents: 0,
      currency: "EGP",
      due_date: parsed.data.dueDate,
      status: netDue === 0 ? "waived" : "due",
      notes: parsed.data.notes || null,
      created_by: auth.ctx.realUser.userId,
    })
    .select("id")
    .single();

  if (error || !created) return { ok: false, error: "تعذر إنشاء الفاتورة." };
  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create_fee_invoice",
    entityType: "student_fee_invoices",
    entityId: created.id,
    afterData: { invoiceNumber, amountCents, discountCents },
  });
  revalidateAllExtensions();
  return {
    ok: true,
    data: { id: created.id, invoiceNumber },
    message: `تم إصدار الفاتورة ${invoiceNumber}.`,
  };
}

export async function recordManualFeePaymentAction(
  rawInput: unknown
): Promise<ActionResult<{ receiptNumber: string }>> {
  const auth = await assertActionPermission("commerce.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      invoiceId: z.string().uuid(),
      amountEgp: z.coerce.number().positive().max(500000),
      method: z.enum(["cash", "wallet", "transfer"]),
      referenceCode: z.string().trim().max(80).optional().default(""),
      notes: z.string().trim().max(400).optional().default(""),
    })
    .safeParse(rawInput);

  if (!parsed.success) return { ok: false, error: "بيانات الدفعة غير صالحة." };

  const admin = createSupabaseAdminClient();
  const payCents = Math.round(parsed.data.amountEgp * 100);
  const receiptNumber = `RCP-${generateVerificationCode(10)}`;

  // Atomic FOR UPDATE transaction prevents concurrent payment updates from losing paid_cents
  const { data: rpcData, error: rpcErr } = await admin.rpc(
    "record_manual_fee_payment_atomic",
    {
      p_invoice_id: parsed.data.invoiceId,
      p_pay_cents: payCents,
      p_method: parsed.data.method,
      p_receipt_number: receiptNumber,
      p_actor_id: auth.ctx.realUser.userId,
      p_reference_code: parsed.data.referenceCode || null,
      p_notes: parsed.data.notes || null,
    }
  );

  if (rpcErr || !rpcData || typeof rpcData !== "object") {
    return { ok: false, error: "تعذر تسجيل الإيصال." };
  }
  const res = rpcData as {
    ok?: boolean;
    error?: string;
    nextStatus?: string;
    nextPaidCents?: number;
  };
  if (!res.ok) {
    return { ok: false, error: res.error ?? "تعذر تسجيل الإيصال." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "record_manual_fee_payment",
    entityType: "manual_fee_payments",
    entityId: parsed.data.invoiceId,
    afterData: {
      receiptNumber,
      payCents,
      method: parsed.data.method,
      nextPaidCents: res.nextPaidCents,
      nextStatus: res.nextStatus,
    },
  });

  revalidateAllExtensions();
  return {
    ok: true,
    data: { receiptNumber },
    message: `تم تسجيل الدفعة وإصدار الإيصال ${receiptNumber}.`,
  };
}

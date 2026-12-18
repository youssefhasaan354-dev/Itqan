"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { liveSessionFormSchema } from "@/features/admin/cms-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import {
  getAuthSessionContext,
  hasPermission,
  type AuthSessionContext,
} from "@/lib/auth/session";
import {
  canReadSessionMeetingLink,
  getMeetingProvider,
} from "@/lib/meetings/provider";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function revalidateSessions() {
  revalidatePath("/admin/sessions");
  revalidatePath("/live-sessions");
}

function redactSessionForAudit(row: Record<string, unknown>) {
  return {
    ...row,
    meeting_url: row.meeting_url ? "[REDACTED]" : null,
  };
}

async function assertSessionManageAccess(
  targetTeacherId?: string
): Promise<
  | { ok: true; ctx: AuthSessionContext; hasAdminPerm: boolean }
  | { ok: false; error: string }
> {
  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول أولاً." };

  const hasAdminPerm = hasPermission(ctx.effectiveUser, "sessions.write");
  if (hasAdminPerm) {
    return { ok: true, ctx, hasAdminPerm: true };
  }

  if (
    ctx.effectiveUser.isTeacher &&
    (!targetTeacherId || targetTeacherId === ctx.effectiveUser.userId)
  ) {
    return { ok: true, ctx, hasAdminPerm: false };
  }

  return { ok: false, error: "ليست لديك صلاحية إدارة هذه الحلقة المباشرة." };
}

export async function upsertLiveSessionAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const parsed = liveSessionFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الحلقة غير صالحة.",
    };
  }

  const input = parsed.data;
  const auth = await assertSessionManageAccess(input.teacherId);
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `sessions-write:${auth.ctx.realUser.userId}`,
    limit: 60,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: "تجاوزت الحد المسموح لتعديل الحلقات حالياً.",
    };
  }

  const provider = getMeetingProvider(input.meetingProvider);
  let normalizedUrl: string | null = null;
  if (input.meetingUrl) {
    const provResult = await provider.provisionMeeting({
      titleAr: input.titleAr,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      manualUrl: input.meetingUrl,
    });
    if (!provResult.ok) return { ok: false, error: provResult.error };
    normalizedUrl = provResult.data.meetingUrl;
  }

  const admin = createSupabaseAdminClient();
  const startsIso = new Date(input.startsAt).toISOString();
  const endsIso = new Date(input.endsAt).toISOString();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("live_sessions")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الحلقة المباشرة غير موجودة." };

    if (
      !auth.hasAdminPerm &&
      beforeRow.teacher_id !== auth.ctx.effectiveUser.userId
    ) {
      return {
        ok: false,
        error: "لا يمكنك تعديل حلقة تابعة لمعلم آخر.",
      };
    }

    const effectiveTeacherId = auth.hasAdminPerm
      ? input.teacherId
      : auth.ctx.effectiveUser.userId;

    const payload = {
      course_id: input.courseId,
      teacher_id: effectiveTeacherId,
      title_ar: input.titleAr,
      description_ar: input.descriptionAr || null,
      starts_at: startsIso,
      ends_at: endsIso,
      max_capacity: input.maxCapacity,
      meeting_provider: provider.id,
      meeting_url: normalizedUrl ?? beforeRow.meeting_url,
      recording_media_id: input.recordingMediaId,
      recording_url: input.recordingUrl || null,
      is_public_preview: input.isPublicPreview,
      status: input.status,
    };

    const { error } = await admin
      .from("live_sessions")
      .update(payload)
      .eq("id", input.id);
    if (error) return { ok: false, error: "تعذر تحديث الحلقة المباشرة." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "live_sessions",
      entityId: input.id,
      beforeData: redactSessionForAudit(beforeRow),
      afterData: redactSessionForAudit(payload),
    });

    revalidateSessions();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث الحلقة المباشرة بنجاح.",
    };
  }

  const insertPayload = {
    course_id: input.courseId,
    teacher_id: auth.hasAdminPerm
      ? input.teacherId
      : auth.ctx.effectiveUser.userId,
    title_ar: input.titleAr,
    description_ar: input.descriptionAr || null,
    starts_at: startsIso,
    ends_at: endsIso,
    max_capacity: input.maxCapacity,
    meeting_provider: provider.id,
    meeting_url: normalizedUrl,
    recording_media_id: input.recordingMediaId,
    recording_url: input.recordingUrl || null,
    is_public_preview: input.isPublicPreview,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("live_sessions")
    .insert(insertPayload)
    .select("id")
    .single();
  if (error || !created) {
    return { ok: false, error: "تعذر إنشاء الحلقة المباشرة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "live_sessions",
    entityId: created.id,
    beforeData: null,
    afterData: redactSessionForAudit(insertPayload),
  });

  revalidateSessions();
  return {
    ok: true,
    data: { id: created.id },
    message: "تمت جدولة الحلقة المباشرة بنجاح.",
  };
}

export async function softDeleteLiveSessionAction(
  id: string
): Promise<ActionResult<null>> {
  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "معرّف الحلقة غير صالح." };

  const auth = await assertSessionManageAccess();
  if (!auth.ok) return { ok: false, error: auth.error };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("live_sessions")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الحلقة غير موجودة." };
  if (
    !auth.hasAdminPerm &&
    beforeRow.teacher_id !== auth.ctx.effectiveUser.userId
  ) {
    return { ok: false, error: "لا يمكنك حذف حلقة لمعلم آخر." };
  }

  const now = new Date().toISOString();
  const { error } = await admin
    .from("live_sessions")
    .update({ deleted_at: now })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف الحلقة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "live_sessions",
    entityId: validId.data,
    beforeData: redactSessionForAudit(beforeRow),
    afterData: { deleted_at: now },
  });

  revalidateSessions();
  return { ok: true, data: null, message: "تم حذف الحلقة." };
}

export async function restoreLiveSessionAction(
  id: string
): Promise<ActionResult<null>> {
  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "معرّف الحلقة غير صالح." };

  const auth = await assertSessionManageAccess();
  if (!auth.ok) return { ok: false, error: auth.error };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("live_sessions")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow)
    return { ok: false, error: "الحلقة غير موجودة في المحذوفات." };

  if (
    !auth.hasAdminPerm &&
    beforeRow.teacher_id !== auth.ctx.effectiveUser.userId
  ) {
    return { ok: false, error: "لا يمكنك استعادة حلقة لمعلم آخر." };
  }

  const { error } = await admin
    .from("live_sessions")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر استعادة الحلقة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "live_sessions",
    entityId: validId.data,
    beforeData: redactSessionForAudit(beforeRow),
    afterData: { deleted_at: null },
  });

  revalidateSessions();
  return { ok: true, data: null, message: "تمت استعادة الحلقة." };
}

import { isDatabaseEnvReady } from "@/config/public-env";
import { isLiveSessionsEnabled } from "@/config/site";
import { getSiteConfig } from "@/lib/supabase/site-settings";

/**
 * Protected join-link resolver: enforces strict authorization in BOTH
 * PostgreSQL RLS/RPC (`get_session_meeting_link`) AND application server code (`canReadSessionMeetingLink`).
 */
export async function getAuthorizedSessionJoinUrlAction(
  sessionId: string
): Promise<ActionResult<{ joinUrl: string }>> {
  if (!isDatabaseEnvReady()) {
    return { ok: false, error: "النظام في وضع التجهيز حالياً." };
  }

  const siteConfig = await getSiteConfig();
  if (!isLiveSessionsEnabled(siteConfig)) {
    return { ok: false, error: "وحدة الحلقات المباشرة معطّلة حالياً." };
  }

  const validId = z.string().uuid().safeParse(sessionId);
  if (!validId.success) return { ok: false, error: "معرّف الحلقة غير صالح." };

  const ctx = await getAuthSessionContext();
  if (!ctx) return { ok: false, error: "يجب تسجيل الدخول للانضمام للحلقة." };

  const admin = createSupabaseAdminClient();
  const { data: sessionRow } = await admin
    .from("live_sessions")
    .select(
      "id, course_id, teacher_id, starts_at, ends_at, status, meeting_url, deleted_at"
    )
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!sessionRow) {
    return { ok: false, error: "الحلقة غير متاحة." };
  }

  const uid = ctx.effectiveUser.userId;
  const hasAdminPerm = hasPermission(ctx.effectiveUser, "sessions.write");

  const [bookingRes, enrollmentRes] = await Promise.all([
    admin
      .from("bookings")
      .select("id")
      .eq("session_id", sessionRow.id)
      .eq("user_id", uid)
      .eq("status", "confirmed")
      .maybeSingle(),
    sessionRow.course_id
      ? admin
          .from("enrollments")
          .select("id")
          .eq("course_id", sessionRow.course_id)
          .eq("user_id", uid)
          .eq("status", "active")
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const allowedByServerPolicy = canReadSessionMeetingLink({
    sessionId: sessionRow.id,
    startsAt: sessionRow.starts_at,
    endsAt: sessionRow.ends_at,
    status: sessionRow.status,
    teacherId: sessionRow.teacher_id,
    courseId: sessionRow.course_id,
    actorUserId: uid,
    isSuspended: ctx.effectiveUser.isSuspended,
    hasSessionsWritePermission: hasAdminPerm,
    hasConfirmedBooking: Boolean(bookingRes.data),
    isEnrolledInCourse: Boolean(enrollmentRes.data),
  });

  if (!allowedByServerPolicy) {
    return {
      ok: false,
      error:
        "رابط الحلقة متاح فقط للمشاركين المسجلين أو المحجوزين قبل بدء الحلقة بـ ١٥ دقيقة.",
    };
  }

  // Secondary verification through user's authenticated Supabase RPC
  const userClient = await createSupabaseServerClient();
  if (!userClient) {
    return { ok: false, error: "تعذر التحقق من جلسة المستخدم." };
  }

  const { data: rpcUrl, error: rpcErr } = await userClient.rpc(
    "get_session_meeting_link",
    { p_session_id: sessionRow.id }
  );

  if (rpcErr || !rpcUrl) {
    return {
      ok: false,
      error:
        "تعذر الحصول على رابط الحلقة المباشرة؛ تأكد من أهليتك وتوقيت الحلقة.",
    };
  }

  return {
    ok: true,
    data: { joinUrl: rpcUrl },
    message: "تم التحقق من صلاحية الانضمام.",
  };
}

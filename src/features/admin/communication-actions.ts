"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  announcementFormSchema,
  bulkIdsSchema,
  contactUpdateSchema,
  emailTemplateVersionSchema,
  sendNotificationSchema,
} from "@/features/admin/phase2c3-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import {
  sanitizeHref,
  sanitizeRichHtml,
  stripHtmlToPlainText,
} from "@/lib/security/html-sanitizer";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function revalidateComm() {
  revalidatePath("/admin/communication");
}

export async function updateContactMessageAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `comm-write:${auth.ctx.realUser.userId}`,
    limit: 150,
    windowSeconds: 3600,
  });
  if (!rl.allowed)
    return { ok: false, error: "تجاوزت الحد المسموح للتعديلات." };

  const parsed = contactUpdateSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الرسالة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("contact_messages")
    .select("*")
    .eq("id", input.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الرسالة غير موجودة." };

  const now = new Date().toISOString();
  const isRepliedNow =
    input.replyStatus === "replied" && beforeRow.reply_status !== "replied";
  const patch = {
    status: input.status,
    reply_status: input.replyStatus,
    assigned_to: input.assignedTo,
    admin_notes: input.adminNotes || null,
    replied_at: isRepliedNow ? now : beforeRow.replied_at,
    replied_by: isRepliedNow ? auth.ctx.realUser.userId : beforeRow.replied_by,
  };

  const { error } = await admin
    .from("contact_messages")
    .update(patch)
    .eq("id", input.id);
  if (error) return { ok: false, error: "تعذر تحديث حالة الرسالة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update",
    entityType: "contact_messages",
    entityId: input.id,
    beforeData: beforeRow,
    afterData: patch,
  });

  revalidateComm();
  return { ok: true, data: null, message: "تم تحديث رسالة التواصل." };
}

export async function bulkContactStatusAction(rawInput: {
  ids: string[];
  status: "new" | "in_progress" | "resolved" | "archived";
}): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = bulkIdsSchema
    .extend({
      status: z.enum(["new", "in_progress", "resolved", "archived"]),
    })
    .safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات التحديث غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("contact_messages")
    .update({ status: parsed.data.status })
    .in("id", parsed.data.ids)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "تعذر تنفيذ التحديث الجماعي." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "bulk_update",
    entityType: "contact_messages",
    entityId: null,
    beforeData: null,
    afterData: { ids: parsed.data.ids, status: parsed.data.status },
  });

  revalidateComm();
  return { ok: true, data: null, message: "تم تحديث الرسائل المحددة." };
}

export async function softDeleteContactMessageAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("contact_messages")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الرسالة غير موجودة." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("contact_messages")
    .update({ deleted_at: now })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف الرسالة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "contact_messages",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidateComm();
  return { ok: true, data: null, message: "تم نقل الرسالة للمحذوفات." };
}

export async function restoreContactMessageAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("contact_messages")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الرسالة غير موجودة بالمحذوفات." };

  const { error } = await admin
    .from("contact_messages")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر استعادة الرسالة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "contact_messages",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateComm();
  return { ok: true, data: null, message: "تمت استعادة الرسالة." };
}

export async function upsertAnnouncementAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = announcementFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الإعلان غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const startsIso = input.startsAt
    ? new Date(input.startsAt).toISOString()
    : null;
  const endsIso = input.endsAt ? new Date(input.endsAt).toISOString() : null;

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("announcements")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!beforeRow) return { ok: false, error: "الإعلان غير موجود." };

    const patch = {
      title_ar: input.titleAr,
      body_ar: input.bodyAr,
      target_role_id: input.targetRoleId,
      is_banner: input.isBanner,
      starts_at: startsIso,
      ends_at: endsIso,
      status: input.status,
    };

    const { error } = await admin
      .from("announcements")
      .update(patch)
      .eq("id", input.id);
    if (error) return { ok: false, error: "تعذر تحديث الإعلان." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "announcements",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: patch,
    });

    revalidateComm();
    return { ok: true, data: { id: input.id }, message: "تم تحديث الإعلان." };
  }

  const insertPayload = {
    title_ar: input.titleAr,
    body_ar: input.bodyAr,
    target_role_id: input.targetRoleId,
    is_banner: input.isBanner,
    starts_at: startsIso,
    ends_at: endsIso,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("announcements")
    .insert(insertPayload)
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إنشاء الإعلان." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "announcements",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateComm();
  return { ok: true, data: { id: created.id }, message: "تم نشر/حفظ الإعلان." };
}

export async function softDeleteAnnouncementAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("announcements")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الإعلان غير موجود." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("announcements")
    .update({ deleted_at: now })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف الإعلان." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "announcements",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidateComm();
  return { ok: true, data: null, message: "تم حذف الإعلان." };
}

export async function restoreAnnouncementAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("announcements")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الإعلان غير موجود بالمحذوفات." };

  const { error } = await admin
    .from("announcements")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر استعادة الإعلان." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "announcements",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateComm();
  return { ok: true, data: null, message: "تمت استعادة الإعلان." };
}

export async function sendNotificationAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = sendNotificationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الإشعار غير صالحة.",
    };
  }

  const input = parsed.data;
  const safeUrl = input.actionUrl ? sanitizeHref(input.actionUrl) : null;
  if (input.actionUrl && !safeUrl) {
    return { ok: false, error: "رابط الإجراء غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const payload = {
    user_id: input.userId,
    title_ar: input.titleAr,
    body_ar: input.bodyAr,
    action_url: safeUrl,
    category: input.category,
  };

  const { data: created, error } = await admin
    .from("notifications")
    .insert(payload)
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إرسال الإشعار." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "send_notification",
    entityType: "notifications",
    entityId: created.id,
    beforeData: null,
    afterData: payload,
  });

  revalidateComm();
  return { ok: true, data: { id: created.id }, message: "تم إرسال الإشعار." };
}

export async function softDeleteNotificationAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("notifications")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الإشعار غير موجود." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("notifications")
    .update({ deleted_at: now })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف الإشعار." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "notifications",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidateComm();
  return { ok: true, data: null, message: "تم حذف الإشعار." };
}

export async function saveEmailTemplateVersionAction(
  rawInput: unknown
): Promise<
  ActionResult<{ id: string; versionId: string; versionNumber: number }>
> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = emailTemplateVersionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات قالب البريد غير صالحة.",
    };
  }

  const input = parsed.data;
  const cleanHtml = sanitizeRichHtml(input.bodyHtml);
  if (stripHtmlToPlainText(cleanHtml).length < 3) {
    return { ok: false, error: "محتوى القالب فارغ بعد التعقيم الأمني." };
  }

  const admin = createSupabaseAdminClient();
  const { data: existing } = input.id
    ? await admin
        .from("email_templates")
        .select("*")
        .eq("id", input.id)
        .maybeSingle()
    : await admin
        .from("email_templates")
        .select("*")
        .eq("template_key", input.templateKey)
        .maybeSingle();

  let tplId: string;
  if (existing) {
    tplId = existing.id;
    const { error } = await admin
      .from("email_templates")
      .update({
        template_key: input.templateKey,
        subject_ar: input.subjectAr,
        body_html: cleanHtml,
        variables: input.variables,
        description_ar: input.descriptionAr || null,
        deleted_at: null,
      })
      .eq("id", tplId);
    if (error) return { ok: false, error: "تعذر تحديث قالب البريد." };
  } else {
    const { data: inserted, error } = await admin
      .from("email_templates")
      .insert({
        template_key: input.templateKey,
        subject_ar: input.subjectAr,
        body_html: cleanHtml,
        variables: input.variables,
        description_ar: input.descriptionAr || null,
        created_by: auth.ctx.realUser.userId,
      })
      .select("id")
      .single();
    if (error || !inserted) {
      return { ok: false, error: "تعذر إنشاء قالب البريد." };
    }
    tplId = inserted.id;
  }

  const { data: latest } = await admin
    .from("email_template_versions")
    .select("version_number")
    .eq("template_id", tplId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextVer = (latest?.version_number ?? 0) + 1;

  const { data: verRow, error: verErr } = await admin
    .from("email_template_versions")
    .insert({
      template_id: tplId,
      template_key: input.templateKey,
      version_number: nextVer,
      subject_ar: input.subjectAr,
      body_html: cleanHtml,
      variables: input.variables,
      note_ar: input.noteAr || `إصدار رقم ${nextVer}`,
      created_by: auth.ctx.realUser.userId,
    })
    .select("id")
    .single();
  if (verErr || !verRow) {
    return { ok: false, error: "تعذر تسجيل نسخة القالب." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: existing ? "update" : "create",
    entityType: "email_templates",
    entityId: tplId,
    beforeData: existing,
    afterData: {
      template_key: input.templateKey,
      version_number: nextVer,
      subject_ar: input.subjectAr,
    },
  });

  revalidateComm();
  return {
    ok: true,
    data: { id: tplId, versionId: verRow.id, versionNumber: nextVer },
    message: `تم حفظ القالب بالإصدار رقم ${nextVer}.`,
  };
}

export async function restoreEmailTemplateVersionAction(rawInput: {
  templateId: string;
  versionId: string;
}): Promise<ActionResult<{ versionId: string; versionNumber: number }>> {
  const auth = await assertActionPermission("communication.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      templateId: z.string().uuid(),
      versionId: z.string().uuid(),
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "بيانات الاستعادة غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: beforeTpl } = await admin
    .from("email_templates")
    .select("*")
    .eq("id", parsed.data.templateId)
    .maybeSingle();
  if (!beforeTpl) return { ok: false, error: "القالب غير موجود." };

  const { data: ver } = await admin
    .from("email_template_versions")
    .select("*")
    .eq("id", parsed.data.versionId)
    .eq("template_id", parsed.data.templateId)
    .maybeSingle();
  if (!ver) return { ok: false, error: "الإصدار المحدد غير موجود." };

  const { data: latest } = await admin
    .from("email_template_versions")
    .select("version_number")
    .eq("template_id", beforeTpl.id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextVer = (latest?.version_number ?? 0) + 1;

  const { error: upErr } = await admin
    .from("email_templates")
    .update({
      subject_ar: ver.subject_ar,
      body_html: ver.body_html,
      variables: ver.variables,
    })
    .eq("id", beforeTpl.id);
  if (upErr) return { ok: false, error: "تعذر استعادة نسخة القالب." };

  const { data: newVer } = await admin
    .from("email_template_versions")
    .insert({
      template_id: beforeTpl.id,
      template_key: beforeTpl.template_key,
      version_number: nextVer,
      subject_ar: ver.subject_ar,
      body_html: ver.body_html,
      variables: ver.variables,
      note_ar: `استعادة الإصدار رقم ${ver.version_number}`,
      created_by: auth.ctx.realUser.userId,
    })
    .select("id")
    .single();

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "email_templates",
    entityId: beforeTpl.id,
    beforeData: beforeTpl,
    afterData: {
      restored_from_version: ver.version_number,
      new_version_number: nextVer,
    },
  });

  revalidateComm();
  return {
    ok: true,
    data: { versionId: newVer?.id ?? ver.id, versionNumber: nextVer },
    message: `تمت استعادة الإصدار رقم ${ver.version_number}.`,
  };
}

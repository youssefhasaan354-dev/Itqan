"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  faqFormSchema,
  homeSectionFormSchema,
  legalPageFormSchema,
  testimonialApprovalSchema,
  testimonialFormSchema,
} from "@/features/admin/cms-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { detectManualArabicQuranSnippet } from "@/lib/quran/refs";
import {
  sanitizeRichHtml,
  stripHtmlToPlainText,
} from "@/lib/security/html-sanitizer";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

function revalidateCms() {
  revalidatePath("/admin/cms");
  revalidatePath("/privacy");
  revalidatePath("/terms");
  revalidatePath("/");
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().uuid()).min(1).max(300),
});

export async function upsertFaqAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `cms-write:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات المحتوى حالياً." };
  }

  const parsed = faqFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات السؤال غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("faqs")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!beforeRow) return { ok: false, error: "السؤال غير موجود." };

    const payload = {
      question_ar: input.questionAr,
      answer_ar: input.answerAr,
      category: input.category,
      sort_order: input.sortOrder,
      status: input.status,
    };
    const { error } = await admin
      .from("faqs")
      .update(payload)
      .eq("id", input.id);
    if (error) return { ok: false, error: "تعذر تحديث السؤال." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "faqs",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateCms();
    return { ok: true, data: { id: input.id }, message: "تم تحديث السؤال." };
  }

  const insertPayload = {
    question_ar: input.questionAr,
    answer_ar: input.answerAr,
    category: input.category,
    sort_order: input.sortOrder,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };
  const { data: created, error } = await admin
    .from("faqs")
    .insert(insertPayload)
    .select("id")
    .single();

  if (error || !created) return { ok: false, error: "تعذر إنشاء السؤال." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "faqs",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateCms();
  return { ok: true, data: { id: created.id }, message: "تمت إضافة السؤال." };
}

export async function reorderFaqsAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reorderSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات الترتيب غير صالحة." };

  const admin = createSupabaseAdminClient();
  for (let i = 0; i < parsed.data.orderedIds.length; i += 1) {
    await admin
      .from("faqs")
      .update({ sort_order: i })
      .eq("id", parsed.data.orderedIds[i]!)
      .is("deleted_at", null);
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "reorder",
    entityType: "faqs",
    entityId: null,
    beforeData: null,
    afterData: { ordered_ids: parsed.data.orderedIds },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تم تحديث الترتيب." };
}

export async function softDeleteFaqAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("faqs")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "العنصر غير موجود." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("faqs")
    .update({ deleted_at: now })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر الحذف." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "faqs",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تم الحذف." };
}

export async function restoreFaqAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("faqs")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "العنصر غير موجود في المحذوفات." };

  const { error } = await admin
    .from("faqs")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر الاستعادة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "faqs",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تمت الاستعادة." };
}

export async function upsertTestimonialAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `cms-write:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات المحتوى حالياً." };
  }

  const parsed = testimonialFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الشهادة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("testimonials")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();
    if (!beforeRow) return { ok: false, error: "الشهادة غير موجودة." };

    const payload = {
      author_name_ar: input.authorNameAr,
      author_role_ar: input.authorRoleAr || null,
      quote_ar: input.quoteAr,
      rating: input.rating,
      avatar_media_id: input.avatarMediaId,
      course_id: input.courseId,
      sort_order: input.sortOrder,
      status: input.status,
      approval_status: input.approvalStatus,
    };

    const { error } = await admin
      .from("testimonials")
      .update(payload)
      .eq("id", input.id);
    if (error) return { ok: false, error: "تعذر تحديث الشهادة." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "testimonials",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateCms();
    return { ok: true, data: { id: input.id }, message: "تم تحديث الشهادة." };
  }

  const insertPayload = {
    author_name_ar: input.authorNameAr,
    author_role_ar: input.authorRoleAr || null,
    quote_ar: input.quoteAr,
    rating: input.rating,
    avatar_media_id: input.avatarMediaId,
    course_id: input.courseId,
    sort_order: input.sortOrder,
    status: input.status,
    approval_status: input.approvalStatus,
    created_by: auth.ctx.realUser.userId,
  };
  const { data: created, error } = await admin
    .from("testimonials")
    .insert(insertPayload)
    .select("id")
    .single();
  if (error || !created) return { ok: false, error: "تعذر إضافة الشهادة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "testimonials",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateCms();
  return { ok: true, data: { id: created.id }, message: "تمت إضافة الشهادة." };
}

export async function reorderTestimonialsAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reorderSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "بيانات الترتيب غير صالحة." };

  const admin = createSupabaseAdminClient();
  for (let i = 0; i < parsed.data.orderedIds.length; i += 1) {
    await admin
      .from("testimonials")
      .update({ sort_order: i })
      .eq("id", parsed.data.orderedIds[i]!)
      .is("deleted_at", null);
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "reorder",
    entityType: "testimonials",
    entityId: null,
    beforeData: null,
    afterData: { ordered_ids: parsed.data.orderedIds },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تم تحديث الترتيب." };
}

export async function setTestimonialApprovalAction(rawInput: {
  id: string;
  approvalStatus: "pending" | "approved" | "rejected";
}): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid(),
      approvalStatus: testimonialApprovalSchema,
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "بيانات الاعتماد غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("testimonials")
    .select("*")
    .eq("id", parsed.data.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الشهادة غير موجودة." };

  const { error } = await admin
    .from("testimonials")
    .update({ approval_status: parsed.data.approvalStatus })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, error: "تعذر تحديث حالة الاعتماد." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "approval_change",
    entityType: "testimonials",
    entityId: parsed.data.id,
    beforeData: { approval_status: beforeRow.approval_status },
    afterData: { approval_status: parsed.data.approvalStatus },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تم تحديث حالة الاعتماد." };
}

export async function softDeleteTestimonialAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("testimonials")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الشهادة غير موجودة." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("testimonials")
    .update({ deleted_at: now })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر حذف الشهادة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "testimonials",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تم حذف الشهادة." };
}

export async function restoreTestimonialAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "المعرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("testimonials")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();
  if (!beforeRow)
    return { ok: false, error: "الشهادة غير موجودة في المحذوفات." };

  const { error } = await admin
    .from("testimonials")
    .update({ deleted_at: null })
    .eq("id", validId.data);
  if (error) return { ok: false, error: "تعذر استعادة الشهادة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "testimonials",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateCms();
  return { ok: true, data: null, message: "تمت استعادة الشهادة." };
}

export async function saveLegalPageVersionAction(
  rawInput: unknown
): Promise<
  ActionResult<{ id: string; versionId: string; versionNumber: number }>
> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `cms-write:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات المحتوى حالياً." };
  }

  const parsed = legalPageFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الصفحة غير صالحة.",
    };
  }

  const input = parsed.data;
  const cleanHtml = sanitizeRichHtml(input.bodyHtml);
  const plain = stripHtmlToPlainText(cleanHtml);
  if (plain.length < 5) {
    return { ok: false, error: "محتوى الصفحة فارغ بعد التعقيم." };
  }
  if (detectManualArabicQuranSnippet(plain)) {
    return {
      ok: false,
      error: "لا يُسمح بكتابة الآيات القرآنية يدوياً داخل النص الحر.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: existingPage } = await admin
    .from("pages_content")
    .select("*")
    .eq("page_key", input.pageKey)
    .eq("section_key", "main")
    .maybeSingle();

  const contentJson = {
    title_ar: input.titleAr,
    body_html: cleanHtml,
  } as unknown as Json;

  const now = new Date().toISOString();
  let pageId: string;

  if (existingPage) {
    pageId = existingPage.id;
    const { error } = await admin
      .from("pages_content")
      .update({
        content: contentJson,
        seo_title_ar: input.seoTitleAr || null,
        seo_description_ar: input.seoDescriptionAr || null,
        status: input.status,
        published_at:
          input.status === "published"
            ? (existingPage.published_at ?? now)
            : existingPage.published_at,
        deleted_at: null,
      })
      .eq("id", pageId);
    if (error) return { ok: false, error: "تعذر حفظ الصفحة القانونية." };
  } else {
    const { data: inserted, error } = await admin
      .from("pages_content")
      .insert({
        page_key: input.pageKey,
        section_key: "main",
        content: contentJson,
        seo_title_ar: input.seoTitleAr || null,
        seo_description_ar: input.seoDescriptionAr || null,
        status: input.status,
        published_at: input.status === "published" ? now : null,
        created_by: auth.ctx.realUser.userId,
      })
      .select("id")
      .single();
    if (error || !inserted) {
      return { ok: false, error: "تعذر إنشاء الصفحة القانونية." };
    }
    pageId = inserted.id;
  }

  const { data: latestVersion } = await admin
    .from("pages_content_versions")
    .select("version_number")
    .eq("page_content_id", pageId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = (latestVersion?.version_number ?? 0) + 1;

  const { data: insertedVer, error: verErr } = await admin
    .from("pages_content_versions")
    .insert({
      page_content_id: pageId,
      page_key: input.pageKey,
      section_key: "main",
      version_number: nextVersion,
      content: contentJson,
      seo_title_ar: input.seoTitleAr || null,
      seo_description_ar: input.seoDescriptionAr || null,
      note_ar: input.noteAr || `إصدار رقم ${nextVersion}`,
      created_by: auth.ctx.realUser.userId,
    })
    .select("id")
    .single();

  if (verErr || !insertedVer) {
    return { ok: false, error: "حُفظت الصفحة لكن تعذر تسجيل نسخة الأرشيف." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update",
    entityType: "pages_content",
    entityId: pageId,
    beforeData: existingPage,
    afterData: {
      page_key: input.pageKey,
      version_number: nextVersion,
      content: contentJson,
    },
  });

  revalidateCms();
  return {
    ok: true,
    data: {
      id: pageId,
      versionId: insertedVer.id,
      versionNumber: nextVersion,
    },
    message: "تم حفظ الصفحة وإنشاء إصدار جديد.",
  };
}

export async function restoreLegalPageVersionAction(rawInput: {
  pageContentId: string;
  versionId: string;
}): Promise<ActionResult<{ versionId: string; versionNumber: number }>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      pageContentId: z.string().uuid(),
      versionId: z.string().uuid(),
    })
    .safeParse(rawInput);
  if (!parsed.success)
    return { ok: false, error: "بيانات الاستعادة غير صالحة." };

  const admin = createSupabaseAdminClient();
  const { data: beforePage } = await admin
    .from("pages_content")
    .select("*")
    .eq("id", parsed.data.pageContentId)
    .maybeSingle();
  if (!beforePage) return { ok: false, error: "الصفحة غير موجودة." };

  const { data: targetVer } = await admin
    .from("pages_content_versions")
    .select("*")
    .eq("id", parsed.data.versionId)
    .eq("page_content_id", parsed.data.pageContentId)
    .maybeSingle();
  if (!targetVer) return { ok: false, error: "الإصدار المحدد غير موجود." };

  const { data: latestVersion } = await admin
    .from("pages_content_versions")
    .select("version_number")
    .eq("page_content_id", beforePage.id)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  const nextVersion = (latestVersion?.version_number ?? 0) + 1;

  const { error: upErr } = await admin
    .from("pages_content")
    .update({
      content: targetVer.content,
      seo_title_ar: targetVer.seo_title_ar,
      seo_description_ar: targetVer.seo_description_ar,
    })
    .eq("id", beforePage.id);
  if (upErr) return { ok: false, error: "تعذر استعادة الإصدار." };

  const { data: restoredVer } = await admin
    .from("pages_content_versions")
    .insert({
      page_content_id: beforePage.id,
      page_key: beforePage.page_key,
      section_key: beforePage.section_key,
      version_number: nextVersion,
      content: targetVer.content,
      seo_title_ar: targetVer.seo_title_ar,
      seo_description_ar: targetVer.seo_description_ar,
      note_ar: `استعادة الإصدار رقم ${targetVer.version_number}`,
      created_by: auth.ctx.realUser.userId,
    })
    .select("id")
    .single();

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "pages_content",
    entityId: beforePage.id,
    beforeData: beforePage,
    afterData: {
      restored_from_version: targetVer.version_number,
      new_version_number: nextVersion,
    },
  });

  revalidateCms();
  return {
    ok: true,
    data: {
      versionId: restoredVer?.id ?? targetVer.id,
      versionNumber: nextVersion,
    },
    message: "تمت استعادة الإصدار بنجاح.",
  };
}

export async function saveHomeSectionAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `cms-write:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات المحتوى حالياً." };
  }

  const parsed = homeSectionFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات القسم غير صالحة.",
    };
  }

  const input = parsed.data;
  const cleanText = (s: string) => stripHtmlToPlainText(s).trim();

  let contentPayload: Record<string, unknown>;
  if (input.sectionKey === "about") {
    contentPayload = {
      eyebrow_ar: cleanText(input.eyebrowAr) || "عن المنصة",
      title_ar: cleanText(input.titleAr),
      body_ar: cleanText(input.subtitleOrBodyAr),
    };
  } else if (input.sectionKey === "what_you_study") {
    contentPayload = {
      title_ar: cleanText(input.titleAr),
      subtitle_ar: cleanText(input.subtitleOrBodyAr),
      items: input.items.map((it) => ({
        title_ar: cleanText(it.titleAr),
        description_ar: cleanText(it.descriptionAr),
      })),
    };
  } else if (input.sectionKey === "how_it_works") {
    contentPayload = {
      title_ar: cleanText(input.titleAr),
      subtitle_ar: cleanText(input.subtitleOrBodyAr),
      steps: input.items.map((it) => ({
        title_ar: cleanText(it.titleAr),
        description_ar: cleanText(it.descriptionAr),
      })),
    };
  } else {
    const safeHref = (raw: string, fallback: string) =>
      raw.startsWith("/") ? raw : fallback;
    contentPayload = {
      title_ar: cleanText(input.titleAr),
      body_ar: cleanText(input.subtitleOrBodyAr),
      cta_label_ar: cleanText(input.ctaLabelAr) || "إنشاء حساب طالب",
      cta_href: safeHref(input.ctaHref, "/register"),
      secondary_label_ar:
        cleanText(input.secondaryLabelAr) || "افتح المصحف الشريف",
      secondary_href: safeHref(input.secondaryHref, "/mushaf"),
    };
  }

  const reviewedByClean =
    input.reviewedConfirmed && input.reviewedBy.trim().length >= 2
      ? cleanText(input.reviewedBy)
      : null;
  if (reviewedByClean) {
    contentPayload.reviewed_by = reviewedByClean;
    contentPayload.reviewed_at = new Date().toISOString();
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("pages_content")
    .select("*")
    .eq("page_key", "home")
    .eq("section_key", input.sectionKey)
    .maybeSingle();

  const { data: upserted, error } = await admin
    .from("pages_content")
    .upsert(
      {
        page_key: "home",
        section_key: input.sectionKey,
        content: contentPayload as Json,
        status: input.status,
        published_at:
          input.status === "published" ? new Date().toISOString() : null,
      },
      { onConflict: "page_key,section_key" }
    )
    .select("id")
    .single();

  if (error || !upserted) {
    return { ok: false, error: "تعذر حفظ قسم الصفحة الرئيسية." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: beforeRow ? "update" : "create",
    entityType: "pages_content",
    entityId: upserted.id,
    beforeData: beforeRow,
    afterData: {
      page_key: "home",
      section_key: input.sectionKey,
      content: contentPayload as Json,
      status: input.status,
    },
  });

  revalidateCms();
  return {
    ok: true,
    data: { id: upserted.id },
    message: "تم حفظ قسم الصفحة الرئيسية وتحديث الموقع العام.",
  };
}

export async function saveAboutPageAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `cms-write:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت الحد المسموح لتعديلات المحتوى حالياً." };
  }

  const { aboutPageFormSchema } = await import("@/features/admin/cms-schemas");
  const parsed = aboutPageFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "بيانات صفحة عن المنصة غير صالحة.",
    };
  }

  const input = parsed.data;
  const cleanText = (s: string) => stripHtmlToPlainText(s).trim();
  const contentPayload: Record<string, unknown> = {
    title_ar: cleanText(input.titleAr),
    body_ar: cleanText(input.bodyAr),
    items: input.items.map((it) => ({
      title_ar: cleanText(it.titleAr),
      description_ar: cleanText(it.descriptionAr),
    })),
  };

  if (input.reviewedConfirmed && input.reviewedBy.trim().length >= 2) {
    contentPayload.reviewed_by = cleanText(input.reviewedBy);
    contentPayload.reviewed_at = new Date().toISOString();
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("pages_content")
    .select("*")
    .eq("page_key", "about")
    .eq("section_key", "main")
    .maybeSingle();

  const { data: upserted, error } = await admin
    .from("pages_content")
    .upsert(
      {
        page_key: "about",
        section_key: "main",
        content: contentPayload as Json,
        status: input.status,
        published_at:
          input.status === "published" ? new Date().toISOString() : null,
      },
      { onConflict: "page_key,section_key" }
    )
    .select("id")
    .single();

  if (error || !upserted) {
    return { ok: false, error: "تعذر حفظ صفحة عن المنصة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: beforeRow ? "update" : "create",
    entityType: "pages_content",
    entityId: upserted.id,
    beforeData: beforeRow,
    afterData: {
      page_key: "about",
      section_key: "main",
      content: contentPayload as Json,
      status: input.status,
    },
  });

  revalidateCms();
  revalidatePath("/about");
  return {
    ok: true,
    data: { id: upserted.id },
    message: "تم حفظ محتوى صفحة عن المنصة.",
  };
}

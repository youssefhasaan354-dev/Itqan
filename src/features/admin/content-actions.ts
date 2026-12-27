"use server";

import { revalidatePath } from "next/cache";
import {
  changeContentStatusSchema,
  courseFormSchema,
  lessonFormSchema,
  lessonResourceFormSchema,
  moduleFormSchema,
  reorderContentItemsSchema,
  trackFormSchema,
} from "@/features/admin/content-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { runDailyBrokenLinksCheck } from "@/lib/links/broken-link-checker";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { z } from "zod";

function revalidateContentRoutes() {
  revalidatePath("/admin/content");
  revalidatePath("/");
}

export async function upsertTrackAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = trackFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المسار غير صالحة.",
    };
  }

  const input = parsed.data;
  if (input.requiresScholarReview && input.status === "published") {
    return {
      ok: false,
      error:
        "هذا المسار يتطلب مراجعة شرعية وعلمية قبل النشر؛ يُرجى إتمام المراجعة أولاً.",
    };
  }
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("tracks")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) {
      return { ok: false, error: "المسار غير موجود." };
    }

    const payload = {
      slug: input.slug,
      title_ar: input.titleAr,
      subtitle_ar: input.subtitleAr || null,
      description_ar: input.descriptionAr || null,
      icon_name: input.iconName,
      accent_token: input.accentToken,
      sort_order: input.sortOrder,
      status: input.status,
      requires_scholar_review: input.requiresScholarReview,
    };

    const { error } = await admin
      .from("tracks")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "المعرّف (Slug) مستخدم لمسار آخر بالفعل."
          : "تعذر تحديث المسار.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "tracks",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateContentRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث المسار بنجاح.",
    };
  }

  const payload = {
    slug: input.slug,
    title_ar: input.titleAr,
    subtitle_ar: input.subtitleAr || null,
    description_ar: input.descriptionAr || null,
    icon_name: input.iconName,
    accent_token: input.accentToken,
    sort_order: input.sortOrder,
    status: input.status,
    requires_scholar_review: input.requiresScholarReview,
    is_demo: false,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("tracks")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("duplicate")
        ? "المعرّف (Slug) مستخدم بالفعل."
        : "تعذر إنشاء المسار.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "tracks",
    entityId: created.id,
    afterData: created,
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء المسار بنجاح.",
  };
}

export async function deleteTrackAction(rawId: unknown): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف المسار غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("tracks")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "المسار غير موجود." };

  const { count } = await admin
    .from("courses")
    .select("id", { count: "exact", head: true })
    .eq("track_id", idParsed.data)
    .is("deleted_at", null);

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error:
        "لا يمكن حذف المسار لوجود دورات مرتبطة به؛ انقل الدورات أو أرشف المسار.",
    };
  }

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("tracks")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف المسار." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "tracks",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: undefined,
    message: "تم نقل المسار إلى سلة المحذوفات.",
  };
}

export async function upsertCourseAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = courseFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الدورة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();
  const normalizedPrice = input.isFree ? 0 : input.priceCents;

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("courses")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الدورة غير موجودة." };

    const payload = {
      track_id: input.trackId,
      teacher_id: input.teacherId,
      slug: input.slug,
      title_ar: input.titleAr,
      subtitle_ar: input.subtitleAr || null,
      description_html: input.descriptionHtml,
      level: input.level,
      price_cents: normalizedPrice,
      currency: input.currency,
      is_free: input.isFree,
      thumbnail_media_id: input.thumbnailMediaId,
      estimated_hours: input.estimatedHours,
      sort_order: input.sortOrder,
      status: input.status,
      published_at:
        input.status === "published" && !beforeRow.published_at
          ? new Date().toISOString()
          : beforeRow.published_at,
      is_featured: input.isFeatured,
      video_open_mode: input.videoOpenMode ?? null,
    };

    const { error } = await admin
      .from("courses")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "المعرّف (Slug) مستخدم لدورة أخرى."
          : "تعذر تحديث الدورة.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "courses",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateContentRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث الدورة بنجاح.",
    };
  }

  const payload = {
    track_id: input.trackId,
    teacher_id: input.teacherId,
    slug: input.slug,
    title_ar: input.titleAr,
    subtitle_ar: input.subtitleAr || null,
    description_html: input.descriptionHtml,
    level: input.level,
    price_cents: normalizedPrice,
    currency: input.currency,
    is_free: input.isFree,
    thumbnail_media_id: input.thumbnailMediaId,
    estimated_hours: input.estimatedHours,
    sort_order: input.sortOrder,
    status: input.status,
    published_at:
      input.status === "published" ? new Date().toISOString() : null,
    is_featured: input.isFeatured,
    video_open_mode: input.videoOpenMode ?? null,
    is_demo: false,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("courses")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("duplicate")
        ? "المعرّف (Slug) مستخدم بالفعل."
        : "تعذر إنشاء الدورة.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "courses",
    entityId: created.id,
    afterData: created,
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء الدورة بنجاح.",
  };
}

export async function deleteCourseAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف الدورة غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("courses")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الدورة غير موجودة." };

  const { count } = await admin
    .from("enrollments")
    .select("id", { count: "exact", head: true })
    .eq("course_id", idParsed.data)
    .eq("status", "active")
    .is("deleted_at", null);

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error:
        "لا يمكن حذف دورة بها طلاب مسجلون حالياً؛ يمكنك أرشفتها بدلاً من ذلك.",
    };
  }

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("courses")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف الدورة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "courses",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateContentRoutes();
  return { ok: true, data: undefined, message: "تم حذف الدورة بنجاح." };
}

export async function upsertModuleAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = moduleFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الوحدة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("modules")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الوحدة غير موجودة." };

    const payload = {
      course_id: input.courseId,
      title_ar: input.titleAr,
      description_ar: input.descriptionAr || null,
      sort_order: input.sortOrder,
    };

    const { error } = await admin
      .from("modules")
      .update(payload)
      .eq("id", input.id);

    if (error) return { ok: false, error: "تعذر تحديث الوحدة." };

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "modules",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateContentRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث الوحدة بنجاح.",
    };
  }

  const payload = {
    course_id: input.courseId,
    title_ar: input.titleAr,
    description_ar: input.descriptionAr || null,
    sort_order: input.sortOrder,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("modules")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) return { ok: false, error: "تعذر إنشاء الوحدة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "modules",
    entityId: created.id,
    afterData: created,
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء الوحدة بنجاح.",
  };
}

export async function deleteModuleAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف الوحدة غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("modules")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الوحدة غير موجودة." };

  const { count } = await admin
    .from("lessons")
    .select("id", { count: "exact", head: true })
    .eq("module_id", idParsed.data)
    .is("deleted_at", null);

  if ((count ?? 0) > 0) {
    return {
      ok: false,
      error: "لا يمكن حذف وحدة تحتوي على دروس؛ احذف أو انقل الدروس أولاً.",
    };
  }

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("modules")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف الوحدة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "modules",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateContentRoutes();
  return { ok: true, data: undefined, message: "تم حذف الوحدة." };
}

export async function upsertLessonAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = lessonFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الدرس غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  // Verify the module belongs to the specified course
  const { data: moduleRow } = await admin
    .from("modules")
    .select("id, course_id")
    .eq("id", input.moduleId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!moduleRow || moduleRow.course_id !== input.courseId) {
    return { ok: false, error: "الوحدة المختارة لا تتبع لهذه الدورة." };
  }

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("lessons")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الدرس غير موجود." };

    const payload = {
      course_id: input.courseId,
      module_id: input.moduleId,
      slug: input.slug,
      title_ar: input.titleAr,
      description_ar: input.descriptionAr || null,
      lesson_type: input.lessonType,
      content_html: input.contentHtml,
      external_video_url: input.externalVideoUrl || null,
      external_audio_url: input.externalAudioUrl || null,
      audio_media_id: input.audioMediaId,
      duration_seconds: input.durationSeconds,
      is_free_preview: input.isFreePreview,
      ayah_refs: input.ayahRefs as Json,
      sort_order: input.sortOrder,
      status: input.status,
    };

    const { error } = await admin
      .from("lessons")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "معرّف الدرس (Slug) مستخدم بالفعل داخل هذه الدورة."
          : "تعذر تحديث الدرس.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "lessons",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateContentRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث الدرس بنجاح.",
    };
  }

  const payload = {
    course_id: input.courseId,
    module_id: input.moduleId,
    slug: input.slug,
    title_ar: input.titleAr,
    description_ar: input.descriptionAr || null,
    lesson_type: input.lessonType,
    content_html: input.contentHtml,
    external_video_url: input.externalVideoUrl || null,
    external_audio_url: input.externalAudioUrl || null,
    audio_media_id: input.audioMediaId,
    duration_seconds: input.durationSeconds,
    is_free_preview: input.isFreePreview,
    ayah_refs: input.ayahRefs as Json,
    sort_order: input.sortOrder,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("lessons")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("duplicate")
        ? "معرّف الدرس (Slug) مستخدم بالفعل داخل هذه الدورة."
        : "تعذر إنشاء الدرس.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "lessons",
    entityId: created.id,
    afterData: created,
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء الدرس بنجاح.",
  };
}

export async function deleteLessonAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف الدرس غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("lessons")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الدرس غير موجود." };

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("lessons")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف الدرس." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "lessons",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateContentRoutes();
  return { ok: true, data: undefined, message: "تم حذف الدرس بنجاح." };
}

export async function changeContentStatusAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = changeContentStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات تغيير الحالة غير صالحة." };
  }

  const { entity, id, status } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: beforeRow } = await admin
    .from(entity)
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "العنصر غير موجود." };

  if (
    entity === "tracks" &&
    status === "published" &&
    "requires_scholar_review" in beforeRow &&
    beforeRow.requires_scholar_review
  ) {
    return {
      ok: false,
      error:
        "هذا المسار يتطلب مراجعة شرعية وعلمية قبل النشر؛ افتح تعديله لإتمام المراجعة أولاً.",
    };
  }

  const coursePayload =
    entity === "courses" &&
    status === "published" &&
    !("published_at" in beforeRow && beforeRow.published_at)
      ? { status, published_at: new Date().toISOString() }
      : { status };

  const { error } =
    entity === "courses"
      ? await admin.from("courses").update(coursePayload).eq("id", id)
      : await admin.from(entity).update({ status }).eq("id", id);

  if (error) return { ok: false, error: "تعذر تحديث حالة النشر." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "status_change",
    entityType: entity,
    entityId: id,
    beforeData: { status: beforeRow.status },
    afterData: entity === "courses" ? coursePayload : { status },
  });

  revalidateContentRoutes();
  return { ok: true, data: undefined, message: "تم تحديث الحالة بنجاح." };
}

export async function reorderContentItemsAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reorderContentItemsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "قائمة الترتيب غير صالحة." };
  }

  const { entity, orderedIds } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: beforeRows } = await admin
    .from(entity)
    .select("id, sort_order")
    .in("id", orderedIds)
    .is("deleted_at", null);

  const updates = orderedIds.map((id, idx) =>
    admin
      .from(entity)
      .update({ sort_order: idx + 1 })
      .eq("id", id)
  );
  const results = await Promise.all(updates);
  if (results.some((r) => Boolean(r.error))) {
    return { ok: false, error: "تعذر حفظ الترتيب الجديد." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "reorder",
    entityType: entity,
    entityId: orderedIds[0] ?? null,
    beforeData: beforeRows ?? [],
    afterData: orderedIds.map((id, idx) => ({ id, sort_order: idx + 1 })),
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: undefined,
    message: "تم حفظ الترتيب الجديد.",
  };
}

export async function addLessonExternalResourceAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = lessonResourceFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المورد غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: lesson } = await admin
    .from("lessons")
    .select("id")
    .eq("id", input.lessonId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!lesson) {
    return { ok: false, error: "الدرس غير موجود." };
  }

  const { data: created, error } = await admin
    .from("lesson_resources")
    .insert({
      lesson_id: input.lessonId,
      title_ar: input.titleAr,
      external_url: input.externalUrl.url,
      provider: input.externalUrl.provider,
      resource_kind: input.resourceKind,
      sort_order: input.sortOrder,
    })
    .select("*")
    .single();

  if (error || !created) {
    return { ok: false, error: "تعذر إضافة الرابط الخارجي للدرس." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "lesson_resources",
    entityId: created.id,
    afterData: created,
  });

  revalidateContentRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تمت إضافة الرابط الخارجي للدرس بنجاح.",
  };
}

export async function deleteLessonResourceAction(
  rawId: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف المورد غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("lesson_resources")
    .select("*")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "المورد غير موجود." };

  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("lesson_resources")
    .update({ deleted_at: deletedAt })
    .eq("id", idParsed.data);

  if (error) return { ok: false, error: "تعذر حذف المورد." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "lesson_resources",
    entityId: idParsed.data,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateContentRoutes();
  return { ok: true, data: undefined, message: "تم حذف المورد بنجاح." };
}

export async function runBrokenLinksCheckAction(): Promise<
  ActionResult<{ checkedCount: number; brokenCount: number }>
> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const summary = await runDailyBrokenLinksCheck({
    actorId: auth.ctx.realUser.userId,
  });

  revalidatePath("/admin/content");
  revalidatePath("/admin");

  return {
    ok: true,
    data: {
      checkedCount: summary.checkedCount,
      brokenCount: summary.brokenCount,
    },
    message: `تم فحص ${summary.checkedCount} رابطاً — المعطل: ${summary.brokenCount}.`,
  };
}

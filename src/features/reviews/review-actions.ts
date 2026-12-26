"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { isVisibilityEnabled } from "@/config/site";
import { writeAuditLog } from "@/lib/audit";
import {
  assertActionPermission,
  getAuthSessionContext,
} from "@/lib/auth/session";
import { stripHtmlToPlainText } from "@/lib/security/html-sanitizer";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const submitReviewSchema = z.object({
  courseId: z.string().uuid(),
  courseSlug: z.string().trim().min(1).max(160),
  rating: z.number().int().min(1).max(5),
  commentAr: z
    .string()
    .trim()
    .min(10, "يُرجى كتابة تقييم واضح من ١٠ أحرف على الأقل.")
    .max(800, "الحد الأقصى للتقييم ٨٠٠ حرف."),
});

export async function submitCourseReviewAction(rawInput: {
  courseId: string;
  courseSlug: string;
  rating: number;
  commentAr: string;
}): Promise<ActionResult<{ id: string; status: "pending" }>> {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "module_course_reviews")) {
    return { ok: false, error: "وحدة تقييمات الدورات غير مفعلة حالياً." };
  }

  const ctx = await getAuthSessionContext();
  if (!ctx) {
    return { ok: false, error: "يجب تسجيل الدخول لإرسال تقييمك." };
  }

  const parsed = submitReviewSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات التقييم غير مكتملة.",
    };
  }

  const cleanComment = stripHtmlToPlainText(parsed.data.commentAr).trim();
  if (cleanComment.length < 10) {
    return {
      ok: false,
      error: "يجب أن يحتوي التقييم على نص واضح لا يقل عن ١٠ أحرف.",
    };
  }

  const userId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `course-review:${userId}`,
    limit: 10,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: "تم تجاوز الحد المسموح لإرسال التقييمات مؤقتاً.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: enrolled } = await admin
    .from("enrollments")
    .select("id")
    .eq("user_id", userId)
    .eq("course_id", parsed.data.courseId)
    .eq("status", "active")
    .is("deleted_at", null)
    .maybeSingle();

  if (!enrolled) {
    return {
      ok: false,
      error: "إرسال التقييم متاح فقط للطلاب المسجلين في هذه الدورة.",
    };
  }

  const { data: existing } = await admin
    .from("course_reviews")
    .select("id")
    .eq("course_id", parsed.data.courseId)
    .eq("user_id", userId)
    .maybeSingle();

  const now = new Date().toISOString();
  if (existing) {
    const { error } = await admin
      .from("course_reviews")
      .update({
        rating: parsed.data.rating,
        comment_ar: cleanComment,
        status: "pending",
        moderated_by: null,
        moderated_at: null,
        moderation_note: null,
        deleted_at: null,
        updated_at: now,
      })
      .eq("id", existing.id);

    if (error) {
      return { ok: false, error: "تعذر تحديث التقييم حالياً." };
    }
    revalidatePath(`/courses/${parsed.data.courseSlug}`);
    revalidatePath("/admin/reviews");
    return {
      ok: true,
      data: { id: existing.id, status: "pending" },
      message: "تم إرسال تقييمك للمراجعة، وسيظهر بعد اعتماده من الإدارة.",
    };
  }

  const { data: created, error } = await admin
    .from("course_reviews")
    .insert({
      course_id: parsed.data.courseId,
      user_id: userId,
      rating: parsed.data.rating,
      comment_ar: cleanComment,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !created) {
    return { ok: false, error: "تعذر حفظ التقييم حالياً." };
  }

  revalidatePath(`/courses/${parsed.data.courseSlug}`);
  revalidatePath("/admin/reviews");
  return {
    ok: true,
    data: { id: created.id, status: "pending" },
    message: "تم إرسال تقييمك للمراجعة، وسيظهر بعد اعتماده من الإدارة.",
  };
}

const moderateReviewSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approved", "rejected", "pending"]),
  moderationNote: z.string().trim().max(300).optional(),
});

export async function moderateCourseReviewAction(rawInput: {
  id: string;
  decision: "approved" | "rejected" | "pending";
  moderationNote?: string;
}): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = moderateReviewSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات مراجعة التقييم غير صالحة." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("course_reviews")
    .select("*")
    .eq("id", parsed.data.id)
    .maybeSingle();

  if (!beforeRow) {
    return { ok: false, error: "التقييم غير موجود." };
  }

  const now = new Date().toISOString();
  const { error } = await admin
    .from("course_reviews")
    .update({
      status: parsed.data.decision,
      moderated_by:
        parsed.data.decision === "pending" ? null : auth.ctx.realUser.userId,
      moderated_at: parsed.data.decision === "pending" ? null : now,
      moderation_note: parsed.data.moderationNote?.trim() || null,
      updated_at: now,
    })
    .eq("id", parsed.data.id);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة التقييم." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "moderate_review",
    entityType: "course_reviews",
    entityId: parsed.data.id,
    beforeData: { status: beforeRow.status },
    afterData: {
      status: parsed.data.decision,
      moderation_note: parsed.data.moderationNote ?? null,
    },
  });

  const { data: crsRow } = await admin
    .from("courses")
    .select("slug")
    .eq("id", beforeRow.course_id)
    .maybeSingle();

  if (crsRow?.slug) revalidatePath(`/courses/${crsRow.slug}`);
  revalidatePath("/admin/reviews");
  return {
    ok: true,
    data: undefined,
    message:
      parsed.data.decision === "approved"
        ? "تم اعتماد التقييم ونشره في صفحة الدورة."
        : parsed.data.decision === "rejected"
          ? "تم رفض التقييم وإخفاؤه."
          : "تمت إعادة التقييم لقائمة الانتظار.",
  };
}

export async function softDeleteCourseReviewAction(
  rawId: string
): Promise<ActionResult> {
  const auth = await assertActionPermission("courses.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idCheck = z.string().uuid().safeParse(rawId);
  if (!idCheck.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const now = new Date().toISOString();
  const { data: beforeRow } = await admin
    .from("course_reviews")
    .select("*")
    .eq("id", idCheck.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "التقييم غير موجود." };

  const { error } = await admin
    .from("course_reviews")
    .update({ deleted_at: now, updated_at: now })
    .eq("id", idCheck.data);

  if (error) return { ok: false, error: "تعذر نقل التقييم إلى سلة المحذوفات." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "course_reviews",
    entityId: idCheck.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidatePath("/admin/reviews");
  revalidatePath("/admin/trash");
  return {
    ok: true,
    data: undefined,
    message: "تم نقل التقييم لسلة المحذوفات.",
  };
}

"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isVisibilityEnabled } from "@/config/site";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import {
  getAuthSessionContext,
  hasPermission,
  type AuthSessionContext,
} from "@/lib/auth/session";
import {
  buildGuardianConsentText,
  buildGuardianConsentVersion,
  GUARDIAN_CONSENT_BASE_VERSION,
  isMinorBirthYear,
} from "@/lib/hifz/child-safety";
import { hasActiveTeacherStudentRelationship } from "@/lib/hifz/teacher-access";
import {
  computeSpacedReviewSchedule,
  RECITATION_GRADE_META,
} from "@/lib/hifz/spaced-review";
import { removeStoragePathsVerified } from "@/lib/media/cleanup";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import type { Json } from "@/lib/supabase/types";
import {
  addTimestampNoteSchema,
  birthYearSchema,
  createHifzAssignmentSchema,
  guardianConsentRequestSchema,
  reviewRecitationSchema,
} from "./hifz-schemas";

async function requireSignedInAccount(): Promise<
  { ok: true; ctx: AuthSessionContext } | { ok: false; error: string }
> {
  const ctx = await getAuthSessionContext();
  if (!ctx || ctx.effectiveUser.isSuspended) {
    return { ok: false, error: "يجب تسجيل الدخول بحساب نشط أولاً." };
  }
  return { ok: true, ctx };
}

async function requireHifzUser(): Promise<
  { ok: true; ctx: AuthSessionContext } | { ok: false; error: string }
> {
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "module_hifz_tracker")) {
    return { ok: false, error: "وحدة متابعة الحفظ غير مفعّلة حالياً." };
  }
  if (!ctx || ctx.effectiveUser.isSuspended) {
    return { ok: false, error: "يجب تسجيل الدخول بحساب نشط أولاً." };
  }
  return { ok: true, ctx };
}

export async function setBirthYearAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsed = birthYearSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "سنة الميلاد غير صالحة.",
    };
  }

  const uid = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: profile } = await admin
    .from("profiles")
    .select("birth_year")
    .eq("id", uid)
    .maybeSingle();

  if (profile?.birth_year !== null && profile?.birth_year !== undefined) {
    return {
      ok: false,
      error: "تم تسجيل سنة الميلاد مسبقاً؛ لتعديلها يُرجى التواصل مع الإدارة.",
    };
  }

  const { error } = await admin
    .from("profiles")
    .update({ birth_year: parsed.data.birthYear })
    .eq("id", uid);

  if (error) {
    return { ok: false, error: "تعذر حفظ سنة الميلاد." };
  }

  await writeAuditLog({
    actorId: uid,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "profile_set_birth_year",
    entityType: "profiles",
    entityId: uid,
    afterData: { birth_year: parsed.data.birthYear },
  });

  revalidatePath("/hifz");
  revalidatePath("/profile");
  return {
    ok: true,
    data: null,
    message: "تم حفظ سنة الميلاد والتحقق من متطلبات العمر بنجاح.",
  };
}

export async function submitGuardianConsentAction(
  rawInput: unknown
): Promise<ActionResult<null>> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsed = guardianConsentRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات ولي الأمر غير مكتملة.",
    };
  }

  const uid = guard.ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `guardian-consent-submit:${uid}`,
    limit: 5,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تم إرسال عدة طلبات مؤخراً؛ يُرجى الانتظار." };
  }

  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("birth_year")
    .eq("id", uid)
    .maybeSingle();

  const isMinor = isMinorBirthYear(profile?.birth_year ?? null);
  if (isMinor === null) {
    return { ok: false, error: "يُرجى تسجيل سنة الميلاد أولاً." };
  }
  if (!isMinor) {
    return {
      ok: false,
      error: "حساب البالغين لا يتطلب موافقة ولي أمر.",
    };
  }

  const [siteConfig, activeConsentRes] = await Promise.all([
    getSiteConfig(),
    admin
      .from("guardian_consents")
      .select(
        "id, status, consent_text_version, retention_days_reviewed_snapshot, retention_days_unreviewed_snapshot"
      )
      .eq("student_id", uid)
      .in("status", ["pending", "approved"])
      .maybeSingle(),
  ]);

  const existingActive = activeConsentRes.data;
  const configuredReviewed = siteConfig.recitationRetentionDaysReviewed;
  const configuredUnreviewed = siteConfig.recitationRetentionDaysUnreviewed;

  if (existingActive) {
    const canSupersede =
      existingActive.status === "approved" &&
      (configuredReviewed >
        (existingActive.retention_days_reviewed_snapshot ?? 0) ||
        configuredUnreviewed >
          (existingActive.retention_days_unreviewed_snapshot ?? 0) ||
        !String(existingActive.consent_text_version ?? "").startsWith(
          GUARDIAN_CONSENT_BASE_VERSION
        ));

    if (!canSupersede) {
      return {
        ok: false,
        error:
          existingActive.status === "approved"
            ? "موافقة ولي الأمر معتمدة بالفعل لهذا الحساب."
            : "يوجد طلب موافقة ولي أمر قيد مراجعة الإدارة بالفعل.",
      };
    }

    const { error: supErr } = await admin
      .from("guardian_consents")
      .update({ status: "superseded" })
      .eq("id", existingActive.id);

    if (supErr) {
      return {
        ok: false,
        error: "تعذر استبدال موافقة ولي الأمر السابقة بالموافقة المحدّثة.",
      };
    }
  }

  const consentVersion = buildGuardianConsentVersion(
    configuredReviewed,
    configuredUnreviewed
  );
  const consentSnapshot = buildGuardianConsentText(
    configuredReviewed,
    configuredUnreviewed
  );

  const { data: inserted, error } = await admin
    .from("guardian_consents")
    .insert({
      student_id: uid,
      guardian_name: parsed.data.guardianName,
      guardian_relation: parsed.data.guardianRelation,
      guardian_contact: parsed.data.guardianContact,
      consent_text_version: consentVersion,
      consent_text_snapshot: consentSnapshot,
      retention_days_reviewed_snapshot: configuredReviewed,
      retention_days_unreviewed_snapshot: configuredUnreviewed,
      recorded_by_user_id: uid,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return { ok: false, error: "تعذر إرسال طلب موافقة ولي الأمر." };
  }

  await writeAuditLog({
    actorId: uid,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "guardian_consent_submitted",
    entityType: "guardian_consents",
    entityId: inserted.id,
    afterData: {
      guardian_relation: parsed.data.guardianRelation,
      consent_text_version: consentVersion,
      retention_days_reviewed_snapshot: configuredReviewed,
      retention_days_unreviewed_snapshot: configuredUnreviewed,
    },
  });

  revalidatePath("/hifz");
  revalidatePath("/profile");
  revalidatePath("/admin/users");
  return {
    ok: true,
    data: null,
    message:
      "تم تسجيل موافقة ولي الأمر وإرسالها لإدارة المنصة للاعتماد قبل إتاحة التسجيل الصوتي.",
  };
}

export async function withdrawGuardianConsentAction(): Promise<
  ActionResult<{ deletedAudioCount: number }>
> {
  // Withdrawal MUST remain reachable even when module_hifz_tracker is disabled.
  const guard = await requireSignedInAccount();
  if (!guard.ok) return { ok: false, error: guard.error };

  const uid = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();
  const nowIso = new Date().toISOString();

  const { data: activeConsent, error: consentLookupErr } = await admin
    .from("guardian_consents")
    .select("id, status")
    .eq("student_id", uid)
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (consentLookupErr) {
    return { ok: false, error: "تعذر التحقق من سجل موافقة ولي الأمر." };
  }

  if (!activeConsent) {
    return {
      ok: false,
      error: "لا توجد موافقة ولي أمر نشطة أو قيد الانتظار لسحبها.",
    };
  }

  const { data: studentMedia, error: mediaListErr } = await admin
    .from("media_assets")
    .select("id, storage_path")
    .eq("uploaded_by", uid)
    .eq("bucket", "recitations")
    .is("deleted_at", null);

  if (mediaListErr) {
    return {
      ok: false,
      error: "تعذر حصر التسجيلات الصوتية قبل سحب الموافقة.",
    };
  }

  const storagePaths = (studentMedia ?? [])
    .map((m) => m.storage_path)
    .filter((p): p is string => Boolean(p));

  if (storagePaths.length > 0) {
    const rmRes = await removeStoragePathsVerified(
      admin,
      "recitations",
      storagePaths
    );
    if (!rmRes.ok) {
      await writeAuditLog({
        actorId: uid,
        action: "guardian_consent_withdraw_storage_failed",
        entityType: "guardian_consents",
        entityId: activeConsent.id,
        afterData: { error: rmRes.error, paths_count: storagePaths.length },
      });
      return {
        ok: false,
        error:
          "تعذر حذف ملفات التسجيلات الصوتية من حاوية التخزين؛ لم يُسجَّل سحب الموافقة كحذف مكتمل وسنعيد المحاولة.",
      };
    }

    const { error: mediaUpdErr } = await admin
      .from("media_assets")
      .update({ deleted_at: nowIso })
      .in(
        "id",
        (studentMedia ?? []).map((m) => m.id)
      );

    if (mediaUpdErr) {
      await writeAuditLog({
        actorId: uid,
        action: "guardian_consent_withdraw_db_failed",
        entityType: "guardian_consents",
        entityId: activeConsent.id,
        afterData: { step: "media_assets", error: mediaUpdErr.message },
      });
      return {
        ok: false,
        error: "تعذر تحديث سجلات الوسائط بعد إزالة الملفات.",
      };
    }
  }

  const { error: subUpdErr } = await admin
    .from("recitation_submissions")
    .update({ audio_media_id: null, audio_deleted_at: nowIso })
    .eq("student_id", uid)
    .is("audio_deleted_at", null);

  if (subUpdErr) {
    await writeAuditLog({
      actorId: uid,
      action: "guardian_consent_withdraw_db_failed",
      entityType: "guardian_consents",
      entityId: activeConsent.id,
      afterData: { step: "recitation_submissions", error: subUpdErr.message },
    });
    return {
      ok: false,
      error: "تعذر تحديث حالة حذف الملفات الصوتية في سجل التلاوات.",
    };
  }

  const { error: withdrawErr } = await admin
    .from("guardian_consents")
    .update({
      status: "withdrawn",
      withdrawn_at: nowIso,
    })
    .eq("id", activeConsent.id);

  if (withdrawErr) {
    await writeAuditLog({
      actorId: uid,
      action: "guardian_consent_withdraw_db_failed",
      entityType: "guardian_consents",
      entityId: activeConsent.id,
      afterData: { step: "guardian_consents", error: withdrawErr.message },
    });
    return { ok: false, error: "تعذر تحديث حالة سحب موافقة ولي الأمر." };
  }

  await writeAuditLog({
    actorId: uid,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "guardian_consent_withdrawn",
    entityType: "guardian_consents",
    entityId: activeConsent.id,
    afterData: {
      deleted_audio_count: storagePaths.length,
      withdrawn_at: nowIso,
    },
  });

  revalidatePath("/hifz");
  revalidatePath("/profile");
  revalidatePath("/teacher");
  revalidatePath("/admin/users");
  return {
    ok: true,
    data: { deletedAudioCount: storagePaths.length },
    message:
      "تم سحب موافقة ولي الأمر وحذف جميع التسجيلات الصوتية للطالب فوراً مع إبقاء سجل التقييم.",
  };
}

export async function deleteMyRecitationRecordingAction(
  submissionId: string
): Promise<ActionResult<null>> {
  // Recording deletion MUST remain available even when module_hifz_tracker is disabled.
  const guard = await requireSignedInAccount();
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsedId = z.string().uuid().safeParse(submissionId);
  if (!parsedId.success) {
    return { ok: false, error: "معرّف التسجيل غير صالح." };
  }

  const uid = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: sub } = await admin
    .from("recitation_submissions")
    .select("id, student_id, audio_media_id, audio_deleted_at, deleted_at")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (!sub || sub.deleted_at || sub.student_id !== uid) {
    return { ok: false, error: "التلاوة غير موجودة أو لا تخص حسابك." };
  }

  const nowIso = new Date().toISOString();
  if (sub.audio_media_id) {
    const { data: asset, error: assetErr } = await admin
      .from("media_assets")
      .select("id, bucket, storage_path")
      .eq("id", sub.audio_media_id)
      .maybeSingle();

    if (assetErr) {
      return { ok: false, error: "تعذر قراءة بيانات الملف الصوتي لحذفه." };
    }

    if (asset && asset.bucket === "recitations" && asset.storage_path) {
      const rmRes = await removeStoragePathsVerified(admin, "recitations", [
        asset.storage_path,
      ]);
      if (!rmRes.ok) {
        await writeAuditLog({
          actorId: uid,
          action: "recitation_audio_delete_storage_failed",
          entityType: "recitation_submissions",
          entityId: sub.id,
          afterData: { error: rmRes.error },
        });
        return {
          ok: false,
          error: "تعذر إزالة الملف الصوتي من حاوية التخزين؛ لم يُسجَّل كمحذوف.",
        };
      }
    }

    const { error: mediaUpdErr } = await admin
      .from("media_assets")
      .update({ deleted_at: nowIso })
      .eq("id", sub.audio_media_id);

    if (mediaUpdErr) {
      await writeAuditLog({
        actorId: uid,
        action: "recitation_audio_delete_db_failed",
        entityType: "recitation_submissions",
        entityId: sub.id,
        afterData: { step: "media_assets", error: mediaUpdErr.message },
      });
      return { ok: false, error: "تعذر تحديث سجل الوسائط بعد حذف الملف." };
    }
  }

  const { error } = await admin
    .from("recitation_submissions")
    .update({
      audio_media_id: null,
      audio_deleted_at: nowIso,
    })
    .eq("id", sub.id);

  if (error) {
    await writeAuditLog({
      actorId: uid,
      action: "recitation_audio_delete_db_failed",
      entityType: "recitation_submissions",
      entityId: sub.id,
      afterData: { step: "recitation_submissions", error: error.message },
    });
    return { ok: false, error: "تعذر تحديث سجل التلاوة بعد حذف الملف." };
  }

  await writeAuditLog({
    actorId: uid,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "recitation_audio_deleted_by_student",
    entityType: "recitation_submissions",
    entityId: sub.id,
    afterData: { audio_deleted_at: nowIso },
  });

  revalidatePath("/hifz");
  revalidatePath("/profile");
  revalidatePath("/teacher");
  return {
    ok: true,
    data: null,
    message: "تم حذف التسجيل الصوتي بنجاح مع الاحتفاظ بالملاحظات والتقييم.",
  };
}

export async function markAssignmentReadyAction(
  assignmentId: string
): Promise<ActionResult<null>> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const parsedId = z.string().uuid().safeParse(assignmentId);
  if (!parsedId.success) {
    return { ok: false, error: "معرّف الورد غير صالح." };
  }

  const uid = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("hifz_assignments")
    .select("id, student_id, teacher_id, status, deleted_at")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (!row || row.deleted_at || row.student_id !== uid) {
    return { ok: false, error: "الورد غير موجود." };
  }

  const { error } = await admin
    .from("hifz_assignments")
    .update({ status: "submitted" })
    .eq("id", row.id);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة الورد." };
  }

  await writeAuditLog({
    actorId: uid,
    action: "hifz_marked_ready_for_review",
    entityType: "hifz_assignments",
    entityId: row.id,
    beforeData: { status: row.status },
    afterData: { status: "submitted" },
  });

  revalidatePath("/hifz");
  revalidatePath("/teacher");
  return {
    ok: true,
    data: null,
    message: "تم تعليم الورد بأنه جاهز للمراجعة لدى المعلم.",
  };
}

export async function createHifzAssignmentAction(
  rawInput: unknown
): Promise<ActionResult<{ assignmentId: string }>> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const canWriteCourses = hasPermission(
    guard.ctx.effectiveUser,
    "courses.write"
  );
  if (!guard.ctx.effectiveUser.isTeacher && !canWriteCourses) {
    return {
      ok: false,
      error: "تعيين أوراد الحفظ والمراجعة مقتصر على المعلم أو الإدارة.",
    };
  }

  const parsed = createHifzAssignmentSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الورد غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const teacherId = guard.ctx.effectiveUser.userId;

  const { data: studentProfile } = await admin
    .from("profiles")
    .select("id")
    .eq("id", d.studentId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!studentProfile) {
    return { ok: false, error: "الطالب المختار غير موجود." };
  }

  // Teachers (admins excepted) can only assign to students actively enrolled in their courses
  // or explicitly assigned to them via teacher_student_assignments.
  if (!canWriteCourses) {
    const isAllowed = await hasActiveTeacherStudentRelationship(
      admin,
      teacherId,
      d.studentId
    );
    if (!isAllowed) {
      return {
        ok: false,
        error:
          "لا يمكنك تكليف طالب غير مسجّل تسجيلاً نشطاً في دوراتك أو غير مسند إليك إدارياً.",
      };
    }
  }

  if (d.courseId && !canWriteCourses) {
    const { data: course } = await admin
      .from("courses")
      .select("teacher_id")
      .eq("id", d.courseId)
      .maybeSingle();
    if (!course || course.teacher_id !== teacherId) {
      return {
        ok: false,
        error: "لا يمكنك ربط الورد بدورة لا تُدرّسها.",
      };
    }
  }

  const { data: inserted, error } = await admin
    .from("hifz_assignments")
    .insert({
      student_id: d.studentId,
      teacher_id: teacherId,
      course_id: d.courseId ?? null,
      assignment_type: d.assignmentType,
      from_surah: d.fromSurah,
      from_ayah: d.fromAyah,
      to_surah: d.toSurah,
      to_ayah: d.toAyah,
      due_date: d.dueDate ?? null,
      next_review_date: d.nextReviewDate ?? d.dueDate ?? null,
      status: "assigned",
      teacher_notes: d.teacherNotes || null,
    })
    .select("id")
    .single();

  if (error || !inserted) {
    return { ok: false, error: "تعذر إنشاء ورد الحفظ والمراجعة." };
  }

  await admin.from("notifications").insert({
    user_id: d.studentId,
    category: "hifz",
    title_ar:
      d.assignmentType === "murajaah" ? "تكليف جديد للمراجعة" : "ورد حفظ جديد",
    body_ar: `تم تكليفك بورد جديد من سورة رقم ${d.fromSurah} (آية ${d.fromAyah}) إلى سورة ${d.toSurah} (آية ${d.toAyah}).`,
    action_url: "/hifz",
  });

  void import("@/lib/email/mailer").then((m) =>
    m.notifyUserByEmailSafe({
      userId: d.studentId,
      templateKey: "new_assignment",
      templateVars: {
        assignmentSummaryAr: `سورة رقم ${d.fromSurah} (آية ${d.fromAyah}) إلى سورة ${d.toSurah} (آية ${d.toAyah})`,
      },
    })
  );

  await writeAuditLog({
    actorId: teacherId,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "hifz_assignment_created",
    entityType: "hifz_assignments",
    entityId: inserted.id,
    afterData: d,
  });

  revalidatePath("/hifz");
  revalidatePath("/teacher");
  return {
    ok: true,
    data: { assignmentId: inserted.id },
    message: "تم إسناد الورد للطالب بنجاح.",
  };
}

export async function updateHifzNextReviewAction(rawInput: {
  assignmentId: string;
  nextReviewDate: string | null;
}): Promise<ActionResult<null>> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const schema = z.object({
    assignmentId: z.string().uuid(),
    nextReviewDate: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable(),
  });
  const parsed = schema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "تاريخ المراجعة غير صالح." };
  }

  const canWriteCourses = hasPermission(
    guard.ctx.effectiveUser,
    "courses.write"
  );
  const teacherId = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const { data: row } = await admin
    .from("hifz_assignments")
    .select("id, student_id, teacher_id, next_review_date, deleted_at")
    .eq("id", parsed.data.assignmentId)
    .maybeSingle();

  if (!row || row.deleted_at) {
    return { ok: false, error: "الورد غير موجود." };
  }
  if (!canWriteCourses) {
    if (row.teacher_id !== teacherId) {
      return {
        ok: false,
        error: "غير مصرّح لك بتعديل جدول مراجعة معلم آخر.",
      };
    }
    const stillRelated = await hasActiveTeacherStudentRelationship(
      admin,
      teacherId,
      row.student_id
    );
    if (!stillRelated) {
      return { ok: false, error: "انتهى إسناد أو تسجيل هذا الطالب معك." };
    }
  }

  const { error } = await admin
    .from("hifz_assignments")
    .update({ next_review_date: parsed.data.nextReviewDate })
    .eq("id", row.id);

  if (error) {
    return { ok: false, error: "تعذر تحديث موعد المراجعة القادمة." };
  }

  await writeAuditLog({
    actorId: teacherId,
    action: "hifz_next_review_updated",
    entityType: "hifz_assignments",
    entityId: row.id,
    beforeData: { next_review_date: row.next_review_date },
    afterData: { next_review_date: parsed.data.nextReviewDate },
  });

  revalidatePath("/hifz");
  revalidatePath("/teacher");
  return {
    ok: true,
    data: null,
    message: "تم تعديل موعد المراجعة القادمة بنجاح.",
  };
}

export async function reviewRecitationAction(
  rawInput: unknown
): Promise<ActionResult<{ nextReviewDate: string; intervalDays: number }>> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const canWriteCourses = hasPermission(
    guard.ctx.effectiveUser,
    "courses.write"
  );
  if (!guard.ctx.effectiveUser.isTeacher && !canWriteCourses) {
    return {
      ok: false,
      error: "تقييم التلاوات مقتصر على المعلم البشري والإدارة فقط.",
    };
  }

  const parsed = reviewRecitationSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات التقييم غير صالحة.",
    };
  }

  const { submissionId, grade, teacherFeedback, overrideNextReviewDate } =
    parsed.data;
  const admin = createSupabaseAdminClient();
  const teacherId = guard.ctx.effectiveUser.userId;

  const { data: sub } = await admin
    .from("recitation_submissions")
    .select("id, assignment_id, student_id, teacher_id, status, deleted_at")
    .eq("id", submissionId)
    .maybeSingle();

  if (!sub || sub.deleted_at) {
    return { ok: false, error: "تسليم التلاوة غير موجود." };
  }
  if (!canWriteCourses) {
    if (sub.teacher_id !== teacherId) {
      return { ok: false, error: "لا يمكنك تقييم تلاوة تابعة لمعلم آخر." };
    }
    const stillRelated = await hasActiveTeacherStudentRelationship(
      admin,
      teacherId,
      sub.student_id
    );
    if (!stillRelated) {
      return {
        ok: false,
        error: "انتهت علاقة الإشراف أو التسجيل مع هذا الطالب.",
      };
    }
  }

  let prevConsecutive = 0;
  if (sub.assignment_id) {
    const { data: assignRow } = await admin
      .from("hifz_assignments")
      .select("consecutive_excellent")
      .eq("id", sub.assignment_id)
      .maybeSingle();
    prevConsecutive = assignRow?.consecutive_excellent ?? 0;
  }

  const schedule = computeSpacedReviewSchedule({
    grade,
    previousConsecutiveExcellent: prevConsecutive,
    overrideNextReviewDate: overrideNextReviewDate || null,
  });

  const nowIso = new Date().toISOString();
  const ratingValue = RECITATION_GRADE_META[grade].ratingValue;

  const { error: subUpdErr } = await admin
    .from("recitation_submissions")
    .update({
      grade,
      rating: ratingValue,
      teacher_feedback: teacherFeedback || null,
      status: schedule.submissionStatus,
      reviewed_at: nowIso,
    })
    .eq("id", sub.id);

  if (subUpdErr) {
    return { ok: false, error: "تعذر حفظ تقييم التلاوة." };
  }

  if (sub.assignment_id) {
    await admin
      .from("hifz_assignments")
      .update({
        status: schedule.assignmentStatus,
        consecutive_excellent: schedule.nextConsecutiveExcellent,
        next_review_date: schedule.nextReviewDate,
        completed_at: schedule.assignmentStatus === "approved" ? nowIso : null,
      })
      .eq("id", sub.assignment_id);
  }

  await admin.from("notifications").insert({
    user_id: sub.student_id,
    category: "hifz",
    title_ar: "تم تصحيح تلاوتك من المعلم",
    body_ar: `التقدير: ${RECITATION_GRADE_META[grade].labelAr} • المراجعة القادمة: ${schedule.nextReviewDate}`,
    action_url: "/hifz",
  });

  void import("@/lib/email/mailer").then((m) =>
    m.notifyUserByEmailSafe({
      userId: sub.student_id,
      templateKey: "recitation_reviewed",
      templateVars: {
        gradeLabelAr: RECITATION_GRADE_META[grade].labelAr,
        nextReviewDate: schedule.nextReviewDate,
      },
    })
  );

  await writeAuditLog({
    actorId: teacherId,
    impersonatorId: guard.ctx.isImpersonating
      ? guard.ctx.realUser.userId
      : null,
    action: "recitation_reviewed",
    entityType: "recitation_submissions",
    entityId: sub.id,
    beforeData: { status: sub.status },
    afterData: {
      grade,
      rating: ratingValue,
      next_review_date: schedule.nextReviewDate,
      consecutive_excellent: schedule.nextConsecutiveExcellent,
      assignment_status: schedule.assignmentStatus,
    },
  });

  revalidatePath("/hifz");
  revalidatePath("/teacher");
  return {
    ok: true,
    data: {
      nextReviewDate: schedule.nextReviewDate,
      intervalDays: schedule.intervalDays,
    },
    message: `تم حفظ التقييم (${RECITATION_GRADE_META[grade].labelAr}) وجدولة المراجعة القادمة في ${schedule.nextReviewDate}.`,
  };
}

export async function addTimestampTextNoteAction(rawInput: unknown): Promise<
  ActionResult<{
    id: string;
    type: "text";
    timestampSec: number;
    ayahNumber: number | null;
    text: string;
    createdAt: string;
  }>
> {
  const guard = await requireHifzUser();
  if (!guard.ok) return { ok: false, error: guard.error };

  const canWriteCourses = hasPermission(
    guard.ctx.effectiveUser,
    "courses.write"
  );
  if (!guard.ctx.effectiveUser.isTeacher && !canWriteCourses) {
    return {
      ok: false,
      error: "إضافة ملاحظات التصحيح مقتصرة على المعلم أو الإدارة.",
    };
  }

  const parsed = addTimestampNoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الملاحظة غير صالحة.",
    };
  }

  const teacherId = guard.ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();
  const { data: sub } = await admin
    .from("recitation_submissions")
    .select("id, student_id, teacher_id, teacher_feedback_notes, deleted_at")
    .eq("id", parsed.data.submissionId)
    .maybeSingle();

  if (!sub || sub.deleted_at) {
    return { ok: false, error: "التسليم غير موجود." };
  }
  if (!canWriteCourses) {
    if (sub.teacher_id !== teacherId) {
      return { ok: false, error: "لا يمكنك تعديل تسليم يخص معلماً آخر." };
    }
    const stillRelated = await hasActiveTeacherStudentRelationship(
      admin,
      teacherId,
      sub.student_id
    );
    if (!stillRelated) {
      return {
        ok: false,
        error: "انتهى إسناد أو تسجيل هذا الطالب معك.",
      };
    }
  }

  const existing = Array.isArray(sub.teacher_feedback_notes)
    ? sub.teacher_feedback_notes
    : [];
  const nextNote = {
    id: crypto.randomUUID(),
    type: "text" as const,
    timestampSec: parsed.data.timestampSec,
    ayahNumber: parsed.data.ayahNumber,
    text: parsed.data.text,
    createdAt: new Date().toISOString(),
  };

  const { error } = await admin
    .from("recitation_submissions")
    .update({ teacher_feedback_notes: [...existing, nextNote] as Json })
    .eq("id", sub.id);

  if (error) {
    return { ok: false, error: "تعذر إضافة الملاحظة الزمنية." };
  }

  await writeAuditLog({
    actorId: teacherId,
    action: "teacher_timestamp_note_added",
    entityType: "recitation_submissions",
    entityId: sub.id,
    afterData: nextNote,
  });

  revalidatePath("/hifz");
  revalidatePath("/teacher");
  return {
    ok: true,
    data: nextNote,
    message: "تمت إضافة الملاحظة المرتبطة بالوقت والآية.",
  };
}

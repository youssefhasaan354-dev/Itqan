"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "./rbac-actions";

const teacherProfileSchema = z.object({
  userId: z.string().uuid(),
  fullName: z.string().trim().min(2).max(120),
  teacherSlug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "المعرّف بالإنجليزية والشرطة فقط"),
  teacherTitleAr: z.string().trim().max(120).optional().default(""),
  teacherTitleEn: z.string().trim().max(120).optional().default(""),
  bioAr: z.string().trim().max(2500).optional().default(""),
  bioEn: z.string().trim().max(2500).optional().default(""),
  qualificationsAr: z.string().trim().max(1000).optional().default(""),
  qualificationsEn: z.string().trim().max(1000).optional().default(""),
  ijazahAr: z.string().trim().max(1000).optional().default(""),
  ijazahEn: z.string().trim().max(1000).optional().default(""),
  experienceYears: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? null : v),
    z.coerce.number().int().min(0).max(80).nullable().optional()
  ),
  experienceAr: z.string().trim().max(1500).optional().default(""),
  experienceEn: z.string().trim().max(1500).optional().default(""),
  riwayat: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  languages: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  teacherSortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  teacherPublicVisible: z.boolean().default(false),
});

export async function updateTeacherProfileAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = teacherProfileSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات ملف المعلم غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: before } = await admin
    .from("profiles")
    .select(
      "full_name, teacher_slug, teacher_title_ar, teacher_sort_order, teacher_public_visible"
    )
    .eq("id", d.userId)
    .maybeSingle();
  if (!before) return { ok: false, error: "المستخدم غير موجود." };

  const { error } = await admin
    .from("profiles")
    .update({
      is_teacher: true,
      full_name: d.fullName,
      teacher_slug: d.teacherSlug,
      teacher_title_ar: d.teacherTitleAr || null,
      teacher_title_en: d.teacherTitleEn || null,
      bio_ar: d.bioAr || null,
      bio_en: d.bioEn || null,
      qualifications_ar: d.qualificationsAr || null,
      qualifications_en: d.qualificationsEn || null,
      ijazah_ar: d.ijazahAr || null,
      ijazah_en: d.ijazahEn || null,
      experience_years: d.experienceYears ?? null,
      experience_ar: d.experienceAr || null,
      experience_en: d.experienceEn || null,
      riwayat: d.riwayat,
      languages: d.languages,
      teacher_sort_order: d.teacherSortOrder,
      teacher_public_visible: d.teacherPublicVisible,
    })
    .eq("id", d.userId);

  if (error) {
    return {
      ok: false,
      error: "تعذر تحديث ملف المعلم. تأكد من عدم تكرار المعرّف (slug).",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update_teacher_profile",
    entityType: "profiles",
    entityId: d.userId,
    beforeData: before,
    afterData: d,
  });

  revalidatePath("/teachers");
  revalidatePath(`/teachers/${d.teacherSlug}`);
  revalidatePath("/about");
  revalidatePath("/admin/users");
  return { ok: true, data: undefined, message: "تم حفظ ملف المعلم بنجاح." };
}

export async function uploadTeacherPhotoAction(
  formData: FormData
): Promise<ActionResult<{ photoPath: string }>> {
  const auth = await assertActionPermission("users.manage");
  if (!auth.ok) return { ok: false, error: auth.error };

  const userId = String(formData.get("userId") ?? "");
  if (!z.string().uuid().safeParse(userId).success) {
    return { ok: false, error: "معرّف المعلم غير صالح." };
  }

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "يُرجى اختيار صورة صالحة." };
  }
  if (file.size > 4 * 1024 * 1024) {
    return { ok: false, error: "حجم الصورة يجب ألا يتجاوز 4 ميجابايت." };
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  let ext = "";
  let mime = "";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    ext = ".jpg";
    mime = "image/jpeg";
  } else if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    ext = ".png";
    mime = "image/png";
  } else if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    ext = ".webp";
    mime = "image/webp";
  } else {
    return {
      ok: false,
      error: "الصيغة غير مدعومة. المسموح: JPG أو PNG أو WebP فقط.",
    };
  }

  const storagePath = `teachers/${crypto.randomUUID()}${ext}`;
  const admin = createSupabaseAdminClient();
  const { error: uploadErr } = await admin.storage
    .from("public-assets")
    .upload(storagePath, bytes, { contentType: mime, upsert: false });
  if (uploadErr) {
    return { ok: false, error: "تعذر رفع صورة المعلم." };
  }

  const { error: dbErr } = await admin
    .from("profiles")
    .update({ teacher_photo_path: storagePath })
    .eq("id", userId);
  if (dbErr) return { ok: false, error: "تعذر ربط الصورة بحساب المعلم." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "upload_teacher_photo",
    entityType: "profiles",
    entityId: userId,
    afterData: { teacher_photo_path: storagePath },
  });

  revalidatePath("/teachers");
  revalidatePath("/about");
  return {
    ok: true,
    data: { photoPath: storagePath },
    message: "تم رفع صورة المعلم بنجاح.",
  };
}

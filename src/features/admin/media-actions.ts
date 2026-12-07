"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteMediaAssetSchema,
  finalizeMediaUploadSchema,
  prepareMediaUploadSchema,
} from "@/features/admin/content-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { buildPublicAssetUrl } from "@/lib/media/signed-url";
import {
  BUCKET_UPLOAD_RULES,
  validateMediaHeaderBytes,
  validateMediaUploadDeclaration,
  type UploadBucket,
} from "@/lib/security/file-validation";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

function sanitizeFolderSegment(folderPath: string): string {
  const cleaned = folderPath
    .replace(/^\/+|\/+$/g, "")
    .replace(/[^a-zA-Z0-9/_-]/g, "");
  return cleaned || "library";
}

function parseTotalBytesFromHeaders(
  res: Response,
  fallbackLength: number
): number {
  const contentRange = res.headers.get("content-range");
  if (contentRange) {
    const slashIdx = contentRange.lastIndexOf("/");
    if (slashIdx !== -1) {
      const total = Number(contentRange.slice(slashIdx + 1).trim());
      if (Number.isFinite(total) && total > 0) return total;
    }
  }
  const contentLen = res.headers.get("content-length");
  if (contentLen) {
    const len = Number(contentLen);
    if (Number.isFinite(len) && len > 0) return len;
  }
  return fallbackLength;
}

const MEDIA_UPLOAD_RATE_LIMIT_PER_HOUR = 30;
const MEDIA_UPLOAD_RATE_LIMIT_WINDOW_SECONDS = 3600;

/**
 * Step 1 of unified upload: enforces per-user upload rate limits, validates
 * metadata + permission, inserts a 'pending' media_assets row with a random
 * UUID storage path, and returns a short-lived Signed Upload URL.
 */
export async function prepareMediaUploadAction(rawInput: unknown): Promise<
  ActionResult<{
    mediaId: string;
    bucket: UploadBucket;
    storagePath: string;
    signedUrl: string;
    token: string;
  }>
> {
  const auth = await assertActionPermission("media.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rate = await consumeRateLimit({
    bucketKey: `media-upload:${auth.ctx.realUser.userId}`,
    limit: MEDIA_UPLOAD_RATE_LIMIT_PER_HOUR,
    windowSeconds: MEDIA_UPLOAD_RATE_LIMIT_WINDOW_SECONDS,
  });

  if (!rate.allowed) {
    return {
      ok: false,
      error:
        "تجاوزت الحد المسموح به لرفع الملفات (٣٠ ملفاً في الساعة). يُرجى المحاولة لاحقاً.",
    };
  }

  const parsed = prepareMediaUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الملف غير صالحة.",
    };
  }

  const input = parsed.data;
  const check = validateMediaUploadDeclaration(
    input.bucket,
    input.mimeType,
    input.sizeBytes
  );
  if (!check.valid) {
    return { ok: false, error: check.error };
  }

  const folderSeg = sanitizeFolderSegment(input.folderPath);
  const storagePath = `${folderSeg}/${crypto.randomUUID()}.${check.extension}`;

  const admin = createSupabaseAdminClient();
  const { data: mediaRow, error: insErr } = await admin
    .from("media_assets")
    .insert({
      bucket: input.bucket,
      storage_path: storagePath,
      file_name: input.fileName.slice(0, 180),
      mime_type: input.mimeType.trim().toLowerCase(),
      size_bytes: input.sizeBytes,
      folder_path: input.folderPath || "/",
      tags: input.tags,
      alt_text_ar: input.altTextAr || null,
      status: "pending",
      uploaded_by: auth.ctx.realUser.userId,
    })
    .select("id")
    .single();

  if (insErr || !mediaRow) {
    return { ok: false, error: "تعذر حجز سجل الملف قبل الرفع." };
  }

  const { data: signedData, error: signErr } = await admin.storage
    .from(input.bucket)
    .createSignedUploadUrl(storagePath);

  if (signErr || !signedData?.signedUrl || !signedData?.token) {
    await admin
      .from("media_assets")
      .update({ status: "failed", deleted_at: new Date().toISOString() })
      .eq("id", mediaRow.id);
    return { ok: false, error: "تعذر إنشاء رابط الرفع الموقّع." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "media_upload_prepare",
    entityType: "media_assets",
    entityId: mediaRow.id,
    afterData: {
      bucket: input.bucket,
      storage_path: storagePath,
      mime_type: input.mimeType,
      declared_bytes: input.sizeBytes,
      status: "pending",
    },
  });

  return {
    ok: true,
    data: {
      mediaId: mediaRow.id,
      bucket: input.bucket,
      storagePath,
      signedUrl: signedData.signedUrl,
      token: signedData.token,
    },
    message: "تم تجهيز رابط الرفع.",
  };
}

/**
 * Step 2 of unified upload: verifies the actual uploaded bytes in Storage
 * (size bounds + magic bytes header), transitions media_assets from 'pending'
 * to 'ready', or removes the Storage object + marks 'failed' if invalid.
 */
export async function finalizeMediaUploadAction(rawInput: unknown): Promise<
  ActionResult<{
    id: string;
    bucket: string;
    storagePath: string;
    sizeBytes: number;
    previewUrl: string | null;
  }>
> {
  const auth = await assertActionPermission("media.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = finalizeMediaUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "معرّف الملف غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("media_assets")
    .select("*")
    .eq("id", parsed.data.mediaId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!row) {
    return { ok: false, error: "سجل الملف غير موجود." };
  }

  if (row.status === "ready") {
    return {
      ok: true,
      data: {
        id: row.id,
        bucket: row.bucket,
        storagePath: row.storage_path,
        sizeBytes: row.size_bytes,
        previewUrl:
          row.bucket === "public-assets"
            ? buildPublicAssetUrl(row.storage_path)
            : null,
      },
      message: "الملف جاهز بالفعل.",
    };
  }

  const rejectAndPurge = async (reason: string) => {
    await admin.storage.from(row.bucket).remove([row.storage_path]);
    const deletedAt = new Date().toISOString();
    await admin
      .from("media_assets")
      .update({ status: "failed", deleted_at: deletedAt })
      .eq("id", row.id);
    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "media_upload_rejected",
      entityType: "media_assets",
      entityId: row.id,
      beforeData: { status: row.status, storage_path: row.storage_path },
      afterData: { status: "failed", reason },
    });
    return { ok: false as const, error: reason };
  };

  if (row.bucket !== "public-assets" && row.bucket !== "lesson-media") {
    return rejectAndPurge("حاوية تخزين غير مسموح بها.");
  }

  const bucketRules = BUCKET_UPLOAD_RULES[row.bucket];
  const { data: signedRead, error: signErr } = await admin.storage
    .from(row.bucket)
    .createSignedUrl(row.storage_path, 60);

  if (signErr || !signedRead?.signedUrl) {
    return rejectAndPurge("لم يتم العثور على الملف المرفوع في مساحة التخزين.");
  }

  let headerRes: Response;
  try {
    headerRes = await fetch(signedRead.signedUrl, {
      headers: { Range: "bytes=0-4095" },
      cache: "no-store",
    });
  } catch {
    return rejectAndPurge("تعذر قراءة ترويسة الملف للتحقق الأمني.");
  }

  if (!headerRes.ok) {
    return rejectAndPurge("فشل التحقق من وجود الملف المرفوع.");
  }

  const headerBytes = new Uint8Array(await headerRes.arrayBuffer());
  const actualSize = parseTotalBytesFromHeaders(headerRes, headerBytes.length);

  if (actualSize <= 0 || actualSize > bucketRules.maxBytes) {
    return rejectAndPurge("حجم الملف الفعلي مرفوض أو يتجاوز الحد المسموح.");
  }

  const magicCheck = validateMediaHeaderBytes(headerBytes, row.mime_type);
  if (!magicCheck.valid) {
    return rejectAndPurge(magicCheck.error);
  }

  const { error: updErr } = await admin
    .from("media_assets")
    .update({ status: "ready", size_bytes: actualSize })
    .eq("id", row.id);

  if (updErr) {
    return rejectAndPurge("تعذر اعتماد حالة الملف في قاعدة البيانات.");
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "media_upload_ready",
    entityType: "media_assets",
    entityId: row.id,
    beforeData: { status: "pending" },
    afterData: {
      status: "ready",
      bucket: row.bucket,
      storage_path: row.storage_path,
      size_bytes: actualSize,
      mime_type: row.mime_type,
    },
  });

  revalidatePath("/admin/content");
  return {
    ok: true,
    data: {
      id: row.id,
      bucket: row.bucket,
      storagePath: row.storage_path,
      sizeBytes: actualSize,
      previewUrl:
        row.bucket === "public-assets"
          ? buildPublicAssetUrl(row.storage_path)
          : signedRead.signedUrl,
    },
    message: "تم التحقق من الملف واعتماده بنجاح.",
  };
}

export async function getAdminMediaPreviewUrlAction(
  rawId: unknown
): Promise<ActionResult<{ url: string }>> {
  const auth = await assertActionPermission("courses.read");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idParsed = z.string().uuid().safeParse(rawId);
  if (!idParsed.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: row } = await admin
    .from("media_assets")
    .select("bucket, storage_path, status")
    .eq("id", idParsed.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!row || row.status !== "ready") {
    return { ok: false, error: "الملف غير جاهز للمعاينة." };
  }

  if (row.bucket === "public-assets") {
    const pubUrl = buildPublicAssetUrl(row.storage_path);
    return pubUrl
      ? { ok: true, data: { url: pubUrl }, message: "" }
      : { ok: false, error: "تعذر إنشاء رابط المعاينة." };
  }

  const { data: signed, error } = await admin.storage
    .from(row.bucket)
    .createSignedUrl(row.storage_path, 120);

  if (error || !signed?.signedUrl) {
    return { ok: false, error: "تعذر توليد رابط معاينة مؤقت." };
  }

  return { ok: true, data: { url: signed.signedUrl }, message: "" };
}

export async function deleteMediaAssetAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("media.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = deleteMediaAssetSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: "معرّف الوسيط غير صالح." };

  const mediaId = parsed.data.mediaId;
  const admin = createSupabaseAdminClient();

  const { data: row } = await admin
    .from("media_assets")
    .select("*")
    .eq("id", mediaId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!row) return { ok: false, error: "الملف غير موجود." };

  // Safe delete: verify no active brand settings, courses, or lessons reference this asset
  const [settingsRef, coursesRef, lessonsRef, resourcesRef] = await Promise.all(
    [
      admin
        .from("site_settings")
        .select("id", { count: "exact", head: true })
        .or(
          `logo_light_media_id.eq.${mediaId},logo_dark_media_id.eq.${mediaId},favicon_media_id.eq.${mediaId}`
        ),
      admin
        .from("courses")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .or(
          `thumbnail_media_id.eq.${mediaId},promo_video_media_id.eq.${mediaId}`
        ),
      admin
        .from("lessons")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .or(`video_media_id.eq.${mediaId},audio_media_id.eq.${mediaId}`),
      admin
        .from("lesson_resources")
        .select("id", { count: "exact", head: true })
        .is("deleted_at", null)
        .eq("media_id", mediaId),
    ]
  );

  const usageCount =
    (settingsRef.count ?? 0) +
    (coursesRef.count ?? 0) +
    (lessonsRef.count ?? 0) +
    (resourcesRef.count ?? 0);

  if (usageCount > 0) {
    return {
      ok: false,
      error:
        "لا يمكن حذف الملف لأنه مرتبط حالياً بإعدادات المنصة أو إحدى الدورات أو الدروس.",
    };
  }

  await admin.storage.from(row.bucket).remove([row.storage_path]);
  const deletedAt = new Date().toISOString();
  const { error } = await admin
    .from("media_assets")
    .update({ deleted_at: deletedAt })
    .eq("id", mediaId);

  if (error) return { ok: false, error: "تعذر حذف سجل الوسيط." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "media_assets",
    entityId: mediaId,
    beforeData: row,
    afterData: { deleted_at: deletedAt },
  });

  revalidatePath("/admin/content");
  return { ok: true, data: undefined, message: "تم حذف الوسيط بأمان." };
}

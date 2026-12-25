"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  RECITATION_TIMING_ROW_SCHEMA,
  parseRecitationAudioFilename,
} from "@/lib/audio/recitation-importer";
import { getAudioStorageProvider } from "@/lib/audio/storage-provider";
import {
  buildStorageFileSizeExceededMessage,
  resolveAudioStorageMaxFileBytes,
  type AudioUploadProviderKind,
} from "@/lib/audio/storage-limits";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { isAllowedAudioHost } from "@/lib/quran/audio-security";
import { validateMediaHeaderBytes } from "@/lib/security/file-validation";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import {
  finalizeAudioUploadSchema,
  prepareAudioUploadSchema,
  recitationSetFormSchema,
  reciterFormSchema,
  uploadTimingsSchema,
} from "./reciters-schemas";

type ActionResult<T = undefined> =
  { ok: true; data: T; message: string } | { ok: false; error: string };

function revalidateRecitersRoutes() {
  revalidatePath("/admin/reciters");
  revalidatePath("/mushaf");
}

export async function upsertReciterAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("reciters.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = reciterFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات القارئ غير صالحة.",
    };
  }

  const input = parsed.data;
  try {
    const parsedHost = new URL(input.audioBaseUrl).hostname;
    if (!isAllowedAudioHost(parsedHost)) {
      return {
        ok: false,
        error:
          "نطاق رابط الصوت الأساسي خارج القائمة المعتمدة في إعدادات المنصة.",
      };
    }
  } catch {
    return { ok: false, error: "رابط الصوت الأساسي غير صالح." };
  }

  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("reciters")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "القارئ غير موجود." };

    const payload = {
      slug: input.slug,
      name_ar: input.nameAr,
      name_en: input.nameEn,
      style_ar: input.styleAr,
      bio_ar: input.bioAr,
      photo_path: input.photoPath,
      source_provider: input.sourceProvider,
      source_id: input.sourceId,
      audio_base_url: input.audioBaseUrl,
      supports_word_sync: input.supportsWordSync,
      is_active: input.isActive,
      status: input.status,
      sort_order: input.sortOrder,
    };

    const { error } = await admin
      .from("reciters")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "معرّف القارئ (Slug) مستخدم بالفعل."
          : "تعذر تحديث بيانات القارئ.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "reciters",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateRecitersRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث بيانات القارئ بنجاح.",
    };
  }

  const payload = {
    slug: input.slug,
    name_ar: input.nameAr,
    name_en: input.nameEn,
    style_ar: input.styleAr,
    bio_ar: input.bioAr,
    photo_path: input.photoPath,
    source_provider: input.sourceProvider,
    source_id: input.sourceId,
    audio_base_url: input.audioBaseUrl,
    supports_word_sync: input.supportsWordSync,
    is_active: input.isActive,
    status: input.status,
    sort_order: input.sortOrder,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("reciters")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("duplicate")
        ? "معرّف القارئ مستخدم بالفعل."
        : "تعذر إضافة القارئ.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "reciters",
    entityId: created.id,
    afterData: created,
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تمت إضافة القارئ بنجاح.",
  };
}

export async function toggleDeleteReciterAction(
  id: string,
  restore = false
): Promise<ActionResult> {
  const auth = await assertActionPermission("reciters.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const admin = createSupabaseAdminClient();
  const deletedAt = restore ? null : new Date().toISOString();
  const { error } = await admin
    .from("reciters")
    .update({ deleted_at: deletedAt })
    .eq("id", id);

  if (error) return { ok: false, error: "تعذر تحديث حالة حذف القارئ." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: restore ? "restore" : "soft_delete",
    entityType: "reciters",
    entityId: id,
    afterData: { deleted_at: deletedAt },
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: undefined,
    message: restore ? "تمت استعادة القارئ." : "تم حذف القارئ مؤقتاً.",
  };
}

export async function upsertRecitationSetAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("reciters.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = recitationSetFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ?? "بيانات مجموعة التلاوة غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("recitation_sets")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) {
      return { ok: false, error: "مجموعة التلاوة غير موجودة." };
    }

    const payload = {
      reciter_id: input.reciterId,
      riwaya_id: input.riwayaId,
      edition_id: input.editionId,
      title_ar: input.titleAr,
      style: input.style,
      granularity: input.granularity,
      storage_provider: input.storageProvider,
      storage_prefix: input.storagePrefix.replace(/^\/+|\/+$/g, ""),
      rights_source_text: input.rightsSourceText,
      offline_allowed: input.offlineAllowed ?? false,
      display_order: input.displayOrder ?? 0,
      status: input.status,
    };

    const { error } = await admin
      .from("recitation_sets")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return { ok: false, error: "تعذر تحديث مجموعة التلاوة." };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "recitation_sets",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateRecitersRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث مجموعة التلاوة بنجاح.",
    };
  }

  const payload = {
    reciter_id: input.reciterId,
    riwaya_id: input.riwayaId,
    edition_id: input.editionId,
    title_ar: input.titleAr,
    style: input.style,
    granularity: input.granularity,
    storage_provider: input.storageProvider,
    storage_prefix: input.storagePrefix.replace(/^\/+|\/+$/g, ""),
    rights_source_text: input.rightsSourceText,
    offline_allowed: input.offlineAllowed ?? false,
    display_order: input.displayOrder ?? 0,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("recitation_sets")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return { ok: false, error: "تعذر إنشاء مجموعة التلاوة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "recitation_sets",
    entityId: created.id,
    afterData: created,
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء مجموعة التلاوة بنجاح.",
  };
}

export async function bumpRecitationSetCacheVersionAction(
  setId: string
): Promise<ActionResult<{ cacheVersion: number }>> {
  const auth = await assertActionPermission("audio.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  if (!z.string().uuid().safeParse(setId).success) {
    return { ok: false, error: "معرّف المجموعة غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("recitation_sets")
    .select("id, cache_version")
    .eq("id", setId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "المجموعة غير موجودة." };

  const nextVersion = (beforeRow.cache_version ?? 1) + 1;
  const { error } = await admin
    .from("recitation_sets")
    .update({ cache_version: nextVersion })
    .eq("id", setId);
  if (error) return { ok: false, error: "تعذر ترقية نسخة الكاش." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "bump_cache_version",
    entityType: "recitation_sets",
    entityId: setId,
    beforeData: { cache_version: beforeRow.cache_version },
    afterData: { cache_version: nextVersion },
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: { cacheVersion: nextVersion },
    message: `تمت ترقية نسخة كاش التلاوة إلى v${nextVersion}.`,
  };
}

export async function prepareRecitationAudioUploadAction(
  rawInput: unknown
): Promise<
  ActionResult<{
    uploadUrl: string;
    token?: string;
    storagePath: string;
    resumableEndpoint?: string;
    surahNumber: number;
    ayahNumber: number | null;
  }>
> {
  const auth = await assertActionPermission("audio.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `audio-prepare:${auth.ctx.realUser.userId}`,
    limit: 600,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تجاوزت حد طلبات الرفع المؤقتة." };
  }

  const parsed = prepareAudioUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الملف غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: setRow } = await admin
    .from("recitation_sets")
    .select("id, granularity, storage_provider, storage_prefix")
    .eq("id", parsed.data.setId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!setRow) return { ok: false, error: "مجموعة التلاوة غير موجودة." };

  const providerKind: AudioUploadProviderKind =
    setRow.storage_provider === "r2" || setRow.storage_provider === "bunny"
      ? setRow.storage_provider
      : "supabase";
  const maxAllowedBytes = resolveAudioStorageMaxFileBytes(providerKind);
  if (parsed.data.sizeBytes > maxAllowedBytes) {
    return {
      ok: false,
      error: buildStorageFileSizeExceededMessage({
        fileSizeBytes: parsed.data.sizeBytes,
        maxAllowedBytes,
        provider: providerKind,
      }),
    };
  }

  const granularity =
    setRow.granularity === "surah_files" ? "surah_files" : "ayah_files";
  const parsedFile = parseRecitationAudioFilename(
    parsed.data.fileName,
    granularity
  );
  if (!parsedFile.ok) {
    return { ok: false, error: parsedFile.reason };
  }

  const coordTag =
    parsedFile.ayahNumber !== null
      ? `${String(parsedFile.surahNumber).padStart(3, "0")}${String(parsedFile.ayahNumber).padStart(3, "0")}`
      : String(parsedFile.surahNumber).padStart(3, "0");

  const safeObjectPath = `${setRow.storage_prefix}/${coordTag}-${crypto.randomUUID().slice(0, 8)}.${parsedFile.extension}`;

  const provider = getAudioStorageProvider(
    setRow.storage_provider === "r2" || setRow.storage_provider === "bunny"
      ? setRow.storage_provider
      : "supabase"
  );

  try {
    const target = await provider.createDirectUploadUrl({
      storagePath: safeObjectPath,
      contentType: parsed.data.mimeType,
    });

    return {
      ok: true,
      data: {
        uploadUrl: target.uploadUrl,
        token: target.token,
        storagePath: target.storagePath,
        resumableEndpoint: target.resumableEndpoint,
        surahNumber: parsedFile.surahNumber,
        ayahNumber: parsedFile.ayahNumber,
      },
      message: "تم تجهيز رابط الرفع المباشر.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "تعذر تجهيز رابط الرفع.",
    };
  }
}

export async function finalizeRecitationAudioUploadAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("audio.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = finalizeAudioUploadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات اعتماد الملف الصوتي غير صالحة." };
  }

  const {
    setId,
    surahNumber,
    ayahNumber,
    storagePath,
    durationMs,
    sizeBytes,
    checksumSha256,
  } = parsed.data;

  const admin = createSupabaseAdminClient();
  const { data: setRow } = await admin
    .from("recitation_sets")
    .select("id, granularity, storage_provider")
    .eq("id", setId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!setRow) return { ok: false, error: "المجموعة غير موجودة." };

  const providerKind: AudioUploadProviderKind =
    setRow.storage_provider === "r2" || setRow.storage_provider === "bunny"
      ? setRow.storage_provider
      : "supabase";
  const maxAllowedBytes = resolveAudioStorageMaxFileBytes(providerKind);
  if (sizeBytes > maxAllowedBytes) {
    if (providerKind === "supabase") {
      await admin.storage.from("recitation-audio").remove([storagePath]);
    }
    return {
      ok: false,
      error: buildStorageFileSizeExceededMessage({
        fileSizeBytes: sizeBytes,
        maxAllowedBytes,
        provider: providerKind,
      }),
    };
  }

  // Validate magic bytes cleanly using a tiny range read from the signed URL (no full buffering)
  try {
    const { data: signed } = await admin.storage
      .from("recitation-audio")
      .createSignedUrl(storagePath, 120);

    if (signed?.signedUrl) {
      const headRes = await fetch(signed.signedUrl, {
        headers: { Range: "bytes=0-31" },
      });
      if (headRes.ok || headRes.status === 206) {
        const buf = new Uint8Array(await headRes.arrayBuffer());
        const magic = validateMediaHeaderBytes(buf, "audio/mpeg");
        if (!magic.valid) {
          await admin.storage.from("recitation-audio").remove([storagePath]);
          return {
            ok: false,
            error:
              "توقيع البايتات الفعلي للملف لا يطابق ملفاً صوتياً سليماً (تم رفضه وحذفه).",
          };
        }
      }
    }
  } catch {
    // Allow non-blocking header fetch edge cases cleanly while preserving size/MIME gate
  }

  // Upsert manually matching partial unique index (surah vs ayah)
  const existingQuery = admin
    .from("recitation_files")
    .select("id, storage_path")
    .eq("set_id", setId)
    .eq("surah_number", surahNumber);

  const { data: existingFile } =
    ayahNumber === null
      ? await existingQuery.is("ayah_number", null).maybeSingle()
      : await existingQuery.eq("ayah_number", ayahNumber).maybeSingle();

  let savedId = "";
  if (existingFile) {
    const { error: updErr } = await admin
      .from("recitation_files")
      .update({
        storage_path: storagePath,
        duration_ms: durationMs ?? null,
        file_size_bytes: sizeBytes,
        checksum_sha256: checksumSha256 ?? null,
      })
      .eq("id", existingFile.id);
    if (updErr) return { ok: false, error: "تعذر استبدال الملف الصوتي." };
    savedId = existingFile.id;
    if (existingFile.storage_path !== storagePath) {
      await admin.storage
        .from("recitation-audio")
        .remove([existingFile.storage_path]);
    }
  } else {
    const { data: inserted, error: insErr } = await admin
      .from("recitation_files")
      .insert({
        set_id: setId,
        surah_number: surahNumber,
        ayah_number: ayahNumber,
        storage_path: storagePath,
        duration_ms: durationMs ?? null,
        file_size_bytes: sizeBytes,
        checksum_sha256: checksumSha256 ?? null,
        sort_order: surahNumber * 1000 + (ayahNumber ?? 0),
      })
      .select("id")
      .single();

    if (insErr || !inserted) {
      return { ok: false, error: "تعذر تسجيل الملف الصوتي في القاعدة." };
    }
    savedId = inserted.id;
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: existingFile ? "replace_audio" : "upload_audio",
    entityType: "recitation_files",
    entityId: savedId,
    afterData: {
      set_id: setId,
      surah_number: surahNumber,
      ayah_number: ayahNumber,
      storage_path: storagePath,
    },
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: { id: savedId },
    message: "تم رفع واعتماد الملف الصوتي بنجاح.",
  };
}

export async function importRecitationTimingsAction(
  rawInput: unknown
): Promise<ActionResult<{ count: number }>> {
  const auth = await assertActionPermission("audio.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = uploadTimingsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return { ok: false, error: "بيانات التوقيتات غير صالحة." };
  }

  let rows: unknown;
  try {
    rows = JSON.parse(parsed.data.timingsJson);
  } catch {
    return { ok: false, error: "تعذر قراءة JSON للتوقيتات." };
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "ملف التوقيتات يجب أن يكون مصفوفة غير فارغة." };
  }

  const validRows = [];
  for (let i = 0; i < rows.length; i++) {
    const check = RECITATION_TIMING_ROW_SCHEMA.safeParse(rows[i]);
    if (!check.success) {
      return {
        ok: false,
        error: `خطأ في توقيت رقم ${i + 1}: ${check.error.issues[0]?.message ?? "تنسيق غير صالح"}`,
      };
    }
    validRows.push(check.data);
  }

  const admin = createSupabaseAdminClient();
  const { error: delErr } = await admin
    .from("recitation_timings")
    .delete()
    .eq("file_id", parsed.data.fileId);

  if (delErr) return { ok: false, error: "تعذر تحديث التوقيتات السابقة." };

  const { error: insErr } = await admin.from("recitation_timings").insert(
    validRows.map((r) => ({
      file_id: parsed.data.fileId,
      ayah_number: r.ayah,
      start_ms: r.start_ms,
      end_ms: r.end_ms,
      word_segments: (r.segments ?? null) as Json | null,
    }))
  );

  if (insErr) {
    return { ok: false, error: `تعذر حفظ التوقيتات: ${insErr.message}` };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update_timings",
    entityType: "recitation_timings",
    entityId: parsed.data.fileId,
    afterData: { count: validRows.length },
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: { count: validRows.length },
    message: `تم ربط ${validRows.length} توقيت آية بنجاح.`,
  };
}

export async function deleteRecitationFileAction(
  fileId: string
): Promise<ActionResult> {
  const auth = await assertActionPermission("audio.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idOk = z.string().uuid().safeParse(fileId);
  if (!idOk.success) return { ok: false, error: "معرّف ملف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("recitation_files")
    .select("*")
    .eq("id", fileId)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الملف غير موجود." };

  await admin.from("recitation_files").delete().eq("id", fileId);
  await admin.storage.from("recitation-audio").remove([beforeRow.storage_path]);

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "delete_audio",
    entityType: "recitation_files",
    entityId: fileId,
    beforeData: beforeRow,
  });

  revalidateRecitersRoutes();
  return { ok: true, data: undefined, message: "تم حذف الملف الصوتي بنجاح." };
}

export async function toggleDeleteRecitationSetAction(
  id: string,
  restore = false
): Promise<ActionResult> {
  const auth = await assertActionPermission("reciters.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idOk = z.string().uuid().safeParse(id);
  if (!idOk.success) return { ok: false, error: "معرّف المجموعة غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("recitation_sets")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "مجموعة التلاوة غير موجودة." };

  const deletedAt = restore ? null : new Date().toISOString();
  const { error } = await admin
    .from("recitation_sets")
    .update({ deleted_at: deletedAt })
    .eq("id", id);

  if (error) return { ok: false, error: "تعذر تحديث حالة مجموعة التلاوة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: restore ? "restore" : "soft_delete",
    entityType: "recitation_sets",
    entityId: id,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateRecitersRoutes();
  return {
    ok: true,
    data: undefined,
    message: restore
      ? "تمت استعادة مجموعة التلاوة."
      : "تم نقل مجموعة التلاوة إلى سلة المحذوفات.",
  };
}

export async function reorderRecitationFilesAction(rawInput: {
  setId: string;
  orderedIds: string[];
}): Promise<ActionResult> {
  const auth = await assertActionPermission("audio.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      setId: z.string().uuid(),
      orderedIds: z.array(z.string().uuid()).min(1).max(200),
    })
    .safeParse(rawInput);

  if (!parsed.success) {
    return { ok: false, error: "بيانات إعادة الترتيب غير صالحة." };
  }

  const admin = createSupabaseAdminClient();
  for (let i = 0; i < parsed.data.orderedIds.length; i++) {
    const fileId = parsed.data.orderedIds[i]!;
    await admin
      .from("recitation_files")
      .update({ sort_order: i + 1 })
      .eq("id", fileId)
      .eq("set_id", parsed.data.setId);
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "reorder_audio",
    entityType: "recitation_files",
    entityId: parsed.data.setId,
    afterData: { count: parsed.data.orderedIds.length },
  });

  revalidateRecitersRoutes();
  return { ok: true, data: undefined, message: "تم تحديث ترتيب الملفات." };
}

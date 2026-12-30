"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import {
  parseEditionUploadContent,
  validateEditionImportRows,
  type EditionImportValidationSummary,
} from "@/lib/quran/edition-importer";
import { normalizeArabicQuranForSearch } from "@/lib/quran/search-normalize";
import {
  PROD_UNCLEARED_CONFIRM_PHRASE,
  type BookRightsStatus,
} from "@/lib/quran/rights-gate";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import {
  importEditionPayloadSchema,
  mushafEditionFormSchema,
  riwayaFormSchema,
  verifyEditionStatusSchema,
} from "./mushaf-schemas";

type ActionResult<T = undefined> =
  { ok: true; data: T; message: string } | { ok: false; error: string };

function revalidateMushafRoutes() {
  revalidatePath("/admin/mushaf");
  revalidatePath("/mushaf");
  revalidatePath("/mushaf/downloads");
  revalidatePath("/quran-sources");
}

/**
 * Explicit admin approve / unapprove action per riwaya (`status`: `'published'` <-> `'draft'`).
 * Unlocks or locks ONLY that single riwaya in production. Audited in `audit_log`.
 */
export async function setRiwayaApprovalAction(rawInput: {
  id: string;
  approved: boolean;
}): Promise<ActionResult<{ id: string; status: "published" | "draft" }>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .object({
      id: z.string().uuid("معرّف الرواية غير صالح."),
      approved: z.boolean(),
    })
    .safeParse(rawInput);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الاعتماد غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("riwayat")
    .select("id, slug, name_ar, status")
    .eq("id", parsed.data.id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) {
    return { ok: false, error: "الرواية غير موجودة." };
  }

  const nextStatus: "published" | "draft" = parsed.data.approved
    ? "published"
    : "draft";

  const { error } = await admin
    .from("riwayat")
    .update({ status: nextStatus })
    .eq("id", parsed.data.id);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة اعتماد الرواية." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: parsed.data.approved ? "approve_riwaya" : "unapprove_riwaya",
    entityType: "riwayat",
    entityId: parsed.data.id,
    beforeData: { slug: beforeRow.slug, status: beforeRow.status },
    afterData: { slug: beforeRow.slug, status: nextStatus },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: { id: parsed.data.id, status: nextStatus },
    message: parsed.data.approved
      ? `تم اعتماد ونشر رواية «${beforeRow.name_ar}» في الإنتاج.`
      : `تم إلغاء اعتماد رواية «${beforeRow.name_ar}» وإغلاقها في الإنتاج.`,
  };
}

export async function upsertRiwayaAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-admin:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تم تجاوز الحد المسموح لتعديلات المصاحف." };
  }

  const parsed = riwayaFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الرواية غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("riwayat")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الرواية غير موجودة." };

    const payload = {
      slug: input.slug,
      name_ar: input.nameAr,
      name_en: input.nameEn,
      imam_ar: input.imamAr,
      rawi_ar: input.rawiAr,
      ayah_count_system: input.ayahCountSystem,
      description_ar: input.descriptionAr || null,
      sort_order: input.sortOrder,
      status: input.status,
    };

    const { error } = await admin
      .from("riwayat")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "معرّف الرواية (Slug) مستخدم بالفعل."
          : "تعذر تحديث بيانات الرواية.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "riwayat",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateMushafRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث الرواية بنجاح.",
    };
  }

  const payload = {
    slug: input.slug,
    name_ar: input.nameAr,
    name_en: input.nameEn,
    imam_ar: input.imamAr,
    rawi_ar: input.rawiAr,
    ayah_count_system: input.ayahCountSystem,
    description_ar: input.descriptionAr || null,
    sort_order: input.sortOrder,
    status: input.status,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("riwayat")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("duplicate")
        ? "معرّف الرواية مستخدم بالفعل."
        : "تعذر إنشاء الرواية الجديدة.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "riwayat",
    entityId: created.id,
    afterData: created,
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تمت إضافة الرواية بحالة مسودة.",
  };
}

export async function toggleDeleteRiwayaAction(
  id: string,
  restore = false
): Promise<ActionResult> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const idOk = z.string().uuid().safeParse(id);
  if (!idOk.success) return { ok: false, error: "معرّف غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("riwayat")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الرواية غير موجودة." };

  const deletedAt = restore ? null : new Date().toISOString();
  const { error } = await admin
    .from("riwayat")
    .update({ deleted_at: deletedAt })
    .eq("id", id);

  if (error) return { ok: false, error: "تعذر تنفيذ العملية." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: restore ? "restore" : "soft_delete",
    entityType: "riwayat",
    entityId: id,
    beforeData: beforeRow,
    afterData: { deleted_at: deletedAt },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: undefined,
    message: restore
      ? "تمت استعادة الرواية."
      : "تم نقل الرواية إلى سلة المحذوفات.",
  };
}

export async function upsertMushafEditionAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = mushafEditionFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات طبعة المصحف غير صالحة.",
    };
  }

  const input = parsed.data;
  const admin = createSupabaseAdminClient();

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("mushaf_editions")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "الطبعة غير موجودة." };

    if (input.isDefault) {
      await admin
        .from("mushaf_editions")
        .update({ is_default: false })
        .neq("id", input.id);
    }

    const payload = {
      riwaya_id: input.riwayaId,
      slug: input.slug,
      name_ar: input.nameAr,
      name_en: input.nameEn,
      publisher_source: input.publisherSource,
      license_text: input.licenseText,
      layout_source: input.layoutSource,
      pages_count: input.pagesCount,
      lines_per_page: input.linesPerPage,
      expected_surah_count: input.expectedSurahCount,
      expected_ayah_count: input.expectedAyahCount,
      script_font_asset: input.scriptFontAsset,
      font_license_text: input.fontLicenseText ?? "",
      is_default: input.isDefault ?? false,
      display_order: input.displayOrder ?? 0,
    };

    const { error } = await admin
      .from("mushaf_editions")
      .update(payload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error: error.message.includes("duplicate")
          ? "معرّف الطبعة مستخدم بالفعل."
          : "تعذر تحديث طبعة المصحف.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "mushaf_editions",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: payload,
    });

    revalidateMushafRoutes();
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث بيانات الطبعة بنجاح.",
    };
  }

  if (input.isDefault) {
    await admin.from("mushaf_editions").update({ is_default: false });
  }

  const payload = {
    riwaya_id: input.riwayaId,
    slug: input.slug,
    name_ar: input.nameAr,
    name_en: input.nameEn,
    publisher_source: input.publisherSource,
    license_text: input.licenseText,
    layout_source: input.layoutSource,
    pages_count: input.pagesCount,
    lines_per_page: input.linesPerPage,
    expected_surah_count: input.expectedSurahCount,
    expected_ayah_count: input.expectedAyahCount,
    script_font_asset: input.scriptFontAsset,
    font_license_text: input.fontLicenseText ?? "",
    is_default: input.isDefault ?? false,
    display_order: input.displayOrder ?? 0,
    status: "draft" as const,
    created_by: auth.ctx.realUser.userId,
  };

  const { data: created, error } = await admin
    .from("mushaf_editions")
    .insert(payload)
    .select("*")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error: error?.message.includes("duplicate")
        ? "معرّف الطبعة مستخدم بالفعل."
        : "تعذر إنشاء طبعة المصحف.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "mushaf_editions",
    entityId: created.id,
    afterData: created,
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء طبعة المصحف كمسودة (بانتظار الاستيراد والمراجعة).",
  };
}

export async function verifyAndPublishEditionAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = verifyEditionStatusSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المراجعة غير صالحة.",
    };
  }

  const { editionId, targetStatus, verifiedBy, sampleVerifiedNote } =
    parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("mushaf_editions")
    .select("*")
    .eq("id", editionId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "الطبعة غير موجودة." };

  if (
    targetStatus !== "draft" &&
    beforeRow.script_font_asset === "custom-font"
  ) {
    if (!beforeRow.font_storage_path) {
      return {
        ok: false,
        error: "يجب رفع ملف خط (.woff2) للطبعة المخصصة قبل اعتمادها أو نشرها.",
      };
    }
    if ((beforeRow.font_license_text ?? "").trim().length < 5) {
      return {
        ok: false,
        error: "يجب تعبئة ترخيص الخط المخصص (٥ أحرف فأكثر) قبل الاعتماد.",
      };
    }
  }

  if (targetStatus === "published") {
    if (beforeRow.current_import_version < 1) {
      return {
        ok: false,
        error: "لا يمكن نشر الطبعة قبل استيراد نصها والتحقق منه.",
      };
    }
    const { count } = await admin
      .from("edition_ayahs")
      .select("id", { count: "exact", head: true })
      .eq("edition_id", editionId)
      .eq("import_version", beforeRow.current_import_version);

    if ((count ?? 0) !== beforeRow.expected_ayah_count) {
      return {
        ok: false,
        error: `عدد الآيات المستوردة (${count ?? 0}) لا يطابق المتوقع (${beforeRow.expected_ayah_count}).`,
      };
    }
  }

  const updatePayload =
    targetStatus === "draft"
      ? { status: "draft" as const }
      : {
          status: targetStatus,
          verified_by: verifiedBy.trim(),
          verified_at: new Date().toISOString(),
          sample_verified_note: sampleVerifiedNote.trim(),
        };

  const { error } = await admin
    .from("mushaf_editions")
    .update(updatePayload)
    .eq("id", editionId);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة الاعتماد للطبعة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "status_change",
    entityType: "mushaf_editions",
    entityId: editionId,
    beforeData: {
      status: beforeRow.status,
      verified_by: beforeRow.verified_by,
    },
    afterData: updatePayload,
  });

  revalidateMushafRoutes();
  return { ok: true, data: undefined, message: "تم تحديث حالة الطبعة بنجاح." };
}

export async function bumpEditionCacheVersionAction(
  editionId: string
): Promise<ActionResult<{ cacheVersion: number }>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };
  if (!z.string().uuid().safeParse(editionId).success) {
    return { ok: false, error: "معرّف الطبعة غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("mushaf_editions")
    .select("id, cache_version")
    .eq("id", editionId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!beforeRow) return { ok: false, error: "الطبعة غير موجودة." };

  const nextVersion = (beforeRow.cache_version ?? 1) + 1;
  const { error } = await admin
    .from("mushaf_editions")
    .update({ cache_version: nextVersion })
    .eq("id", editionId);
  if (error) return { ok: false, error: "تعذر تحديث رقم نسخة الكاش." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "bump_cache_version",
    entityType: "mushaf_editions",
    entityId: editionId,
    beforeData: { cache_version: beforeRow.cache_version },
    afterData: { cache_version: nextVersion },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: { cacheVersion: nextVersion },
    message: `تمت ترقية نسخة الكاش إلى v${nextVersion}.`,
  };
}

export async function dryRunImportEditionAction(
  rawInput: unknown
): Promise<ActionResult<EditionImportValidationSummary>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = importEditionPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الملف غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: edition } = await admin
    .from("mushaf_editions")
    .select("*")
    .eq("id", parsed.data.editionId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!edition) return { ok: false, error: "الطبعة المحددة غير موجودة." };

  const { rows, parseError } = parseEditionUploadContent({
    format: parsed.data.format,
    content: parsed.data.content,
  });

  if (parseError) {
    return { ok: false, error: parseError };
  }

  const declared =
    edition.per_surah_ayah_counts &&
    typeof edition.per_surah_ayah_counts === "object" &&
    !Array.isArray(edition.per_surah_ayah_counts)
      ? (edition.per_surah_ayah_counts as Record<string, number>)
      : {};

  const summary = validateEditionImportRows({
    rows,
    expectedSurahCount: edition.expected_surah_count,
    expectedAyahCount: edition.expected_ayah_count,
    pagesCount: edition.pages_count,
    linesPerPage: edition.lines_per_page,
    declaredPerSurahCounts: declared,
  });

  return {
    ok: true,
    data: summary,
    message: summary.valid
      ? "نجحت المعاينة التجريبية (Dry-Run) — الملف مطابق لشروط الطبعة."
      : "تم رصد ملاحظات في المعاينة التجريبية؛ يُرجى مراجعة الأخطاء قبل الاستيراد.",
  };
}

export async function commitImportEditionAction(
  rawInput: unknown
): Promise<ActionResult<{ versionNumber: number; checksum: string }>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-import:${auth.ctx.realUser.userId}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error: "تم تجاوز الحد المسموح لعمليات الاستيراد حالياً.",
    };
  }

  const parsed = importEditionPayloadSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات الاستيراد غير صالحة.",
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: edition } = await admin
    .from("mushaf_editions")
    .select("*")
    .eq("id", parsed.data.editionId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!edition) return { ok: false, error: "الطبعة المحددة غير موجودة." };

  const { rows, parseError } = parseEditionUploadContent({
    format: parsed.data.format,
    content: parsed.data.content,
  });
  if (parseError) return { ok: false, error: parseError };

  const declared =
    edition.per_surah_ayah_counts &&
    typeof edition.per_surah_ayah_counts === "object" &&
    !Array.isArray(edition.per_surah_ayah_counts)
      ? (edition.per_surah_ayah_counts as Record<string, number>)
      : {};

  const summary = validateEditionImportRows({
    rows,
    expectedSurahCount: edition.expected_surah_count,
    expectedAyahCount: edition.expected_ayah_count,
    pagesCount: edition.pages_count,
    linesPerPage: edition.lines_per_page,
    declaredPerSurahCounts: declared,
  });

  if (!summary.valid) {
    return {
      ok: false,
      error: summary.errors[0] ?? "فشل التحقق من الملف المستورد.",
    };
  }

  const nextVersion = (edition.current_import_version ?? 0) + 1;

  // Insert versioned ayah rows in batches
  const insertRows = rows.map((r) => ({
    edition_id: edition.id,
    import_version: nextVersion,
    surah_number: r.surah,
    ayah_number: r.ayah,
    verse_key: `${r.surah}:${r.ayah}`,
    text_script: r.text.trim(),
    normalized_search: normalizeArabicQuranForSearch(r.text),
    juz: r.juz,
    page: r.page,
    words_meta: r.line ? ({ line_number: r.line } as Json) : null,
  }));

  for (let i = 0; i < insertRows.length; i += 500) {
    const { error: insErr } = await admin
      .from("edition_ayahs")
      .insert(insertRows.slice(i, i + 500));
    if (insErr) {
      return {
        ok: false,
        error: `تعذر إدراج دفعة الآيات أثناء الاستيراد: ${insErr.message}`,
      };
    }
  }

  // Record versioned import manifest snapshot (for rollback & CI verification)
  await admin.from("mushaf_edition_imports").insert({
    edition_id: edition.id,
    version_number: nextVersion,
    ayah_count: rows.length,
    manifest_checksum: summary.manifestChecksum,
    manifest_payload: {
      surahCount: summary.surahCount,
      perSurahCounts: summary.perSurahCounts,
      minPage: summary.minPage,
      maxPage: summary.maxPage,
    } as Json,
    notes_ar: parsed.data.notesAr || null,
    imported_by: auth.ctx.realUser.userId,
  });

  // Never auto-publish imported text: reset status to draft until human reviewer marks verified
  await admin
    .from("mushaf_editions")
    .update({
      current_import_version: nextVersion,
      manifest_checksum: summary.manifestChecksum,
      status: "draft",
      verified_by: null,
      verified_at: null,
    })
    .eq("id", edition.id);

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "import",
    entityType: "mushaf_editions",
    entityId: edition.id,
    afterData: {
      import_version: nextVersion,
      ayah_count: rows.length,
      manifest_checksum: summary.manifestChecksum,
    },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: { versionNumber: nextVersion, checksum: summary.manifestChecksum },
    message: `تم استيراد الإصدار (${nextVersion}) بحالة مسودة؛ بانتظار المراجعة البشرية قبل النشر.`,
  };
}

export async function rollbackEditionImportAction(
  editionId: string,
  versionNumber: number
): Promise<ActionResult> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const admin = createSupabaseAdminClient();
  const { data: importRow } = await admin
    .from("mushaf_edition_imports")
    .select("*")
    .eq("edition_id", editionId)
    .eq("version_number", versionNumber)
    .maybeSingle();

  if (!importRow) {
    return { ok: false, error: "سجل الإصدار المحدد غير موجود." };
  }

  const { error } = await admin
    .from("mushaf_editions")
    .update({
      current_import_version: versionNumber,
      manifest_checksum: importRow.manifest_checksum,
      status: "draft",
      verified_by: null,
      verified_at: null,
    })
    .eq("id", editionId);

  if (error) return { ok: false, error: "تعذر التراجع إلى الإصدار المحدد." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "rollback",
    entityType: "mushaf_editions",
    entityId: editionId,
    afterData: {
      current_import_version: versionNumber,
      manifest_checksum: importRow.manifest_checksum,
    },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: undefined,
    message: `تم التراجع إلى الإصدار (${versionNumber})؛ يرجى مراجعة الطبعة قبل إعادة النشر.`,
  };
}

export async function toggleDeleteEditionAction(
  id: string,
  restore = false
): Promise<ActionResult> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) {
    return { ok: false, error: "معرّف الطبعة غير صالح." };
  }

  const admin = createSupabaseAdminClient();
  const { data: before } = await admin
    .from("mushaf_editions")
    .select("id, deleted_at, status")
    .eq("id", parsedId.data)
    .maybeSingle();

  if (!before) {
    return { ok: false, error: "الطبعة غير موجودة." };
  }

  const nextDeletedAt = restore ? null : new Date().toISOString();
  const nextStatus = restore
    ? before.status === "published"
      ? "verified"
      : before.status
    : "draft";

  const { error } = await admin
    .from("mushaf_editions")
    .update({
      deleted_at: nextDeletedAt,
      status: nextStatus,
    })
    .eq("id", parsedId.data);

  if (error) {
    return { ok: false, error: "تعذر تحديث حالة الطبعة." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: restore ? "restore" : "soft_delete",
    entityType: "mushaf_editions",
    entityId: parsedId.data,
    beforeData: before,
    afterData: { deleted_at: nextDeletedAt, status: nextStatus },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: undefined,
    message: restore ? "تمت استعادة الطبعة." : "تم نقل الطبعة إلى المحذوفات.",
  };
}

export async function toggleStudyBookPublishedAction(input: {
  bookId: string;
  isPublished: boolean;
}): Promise<
  ActionResult<{ id: string; isPublished: boolean; cacheVersion: number }>
> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const schema = z.object({
    bookId: z.string().trim().min(2).max(120),
    isPublished: z.boolean(),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "معرّف الكتاب غير صالح." };
  }

  const rl = await consumeRateLimit({
    bucketKey: `study-book-toggle:${auth.ctx.realUser.userId}`,
    limit: 120,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return { ok: false, error: "تم تجاوز الحد المسموح لتعديل حالة الكتب." };
  }

  const admin = createSupabaseAdminClient();
  const { data: beforeRow, error: readErr } = await admin
    .from("tafsir_sources")
    .select("id, title_ar, is_published, rights_status, cache_version")
    .eq("id", parsed.data.bookId)
    .maybeSingle();

  if (readErr || !beforeRow) {
    return { ok: false, error: "الكتاب غير موجود في قاعدة البيانات." };
  }

  if (
    parsed.data.isPublished &&
    (beforeRow.rights_status as BookRightsStatus) === "restricted"
  ) {
    return {
      ok: false,
      error: "لا يمكن نشر كتاب حالته مقيّدة (restricted).",
    };
  }

  const nextCacheVersion = (beforeRow.cache_version ?? 1) + 1;
  const { error: updErr } = await admin
    .from("tafsir_sources")
    .update({
      is_published: parsed.data.isPublished,
      cache_version: nextCacheVersion,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.bookId);

  if (updErr) {
    return { ok: false, error: "تعذر تحديث حالة نشر الكتاب." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: parsed.data.isPublished ? "publish_book" : "unpublish_book",
    entityType: "tafsir_sources",
    entityId: parsed.data.bookId,
    beforeData: {
      is_published: beforeRow.is_published,
      cache_version: beforeRow.cache_version ?? 1,
    },
    afterData: {
      is_published: parsed.data.isPublished,
      cache_version: nextCacheVersion,
    },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: {
      id: parsed.data.bookId,
      isPublished: parsed.data.isPublished,
      cacheVersion: nextCacheVersion,
    },
    message: parsed.data.isPublished
      ? `تم تفعيل «${beforeRow.title_ar}» وترقية نسخة الكاش إلى v${nextCacheVersion}.`
      : `تم إخفاء «${beforeRow.title_ar}» فوراً وترقية نسخة الكاش إلى v${nextCacheVersion}.`,
  };
}

export async function setPublishUnclearedBooksInProdAction(input: {
  enabled: boolean;
  confirmationText: string;
}): Promise<ActionResult<{ enabled: boolean }>> {
  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const schema = z.object({
    enabled: z.boolean(),
    confirmationText: z.string(),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "مدخلات غير صالحة." };
  }

  if (
    parsed.data.enabled &&
    parsed.data.confirmationText.trim() !== PROD_UNCLEARED_CONFIRM_PHRASE
  ) {
    return {
      ok: false,
      error: `يرجى كتابة عبارة التأكيد المطابقة تماماً: "${PROD_UNCLEARED_CONFIRM_PHRASE}"`,
    };
  }

  const admin = createSupabaseAdminClient();
  const { data: settingsRow } = await admin
    .from("site_settings")
    .select("id, publish_uncleared_books_in_production")
    .limit(1)
    .maybeSingle();

  if (!settingsRow) {
    return { ok: false, error: "إعدادات الموقع غير موجودة." };
  }

  const { error } = await admin
    .from("site_settings")
    .update({ publish_uncleared_books_in_production: parsed.data.enabled })
    .eq("id", settingsRow.id);

  if (error) {
    return { ok: false, error: "تعذر تحديث إعداد الإنتاج." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update_prod_book_gate",
    entityType: "site_settings",
    entityId: String(settingsRow.id),
    beforeData: {
      publish_uncleared_books_in_production:
        settingsRow.publish_uncleared_books_in_production,
    },
    afterData: {
      publish_uncleared_books_in_production: parsed.data.enabled,
      confirmation_provided: parsed.data.enabled,
    },
  });

  revalidateMushafRoutes();
  return {
    ok: true,
    data: { enabled: parsed.data.enabled },
    message: parsed.data.enabled
      ? "تم تفعيل نشر الكتب بحالة owner_decision_permission_pending في الإنتاج وتسجيل ذلك في سجل التدقيق."
      : "تم إغلاق نشر الكتب غير المرخصة في الإنتاج (ستظهر الكتب cleared فقط).",
  };
}

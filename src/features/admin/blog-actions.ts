"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { postFormSchema } from "@/features/admin/cms-schemas";
import type { ActionResult } from "@/features/admin/rbac-actions";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import {
  detectManualArabicQuranSnippet,
  type AyahReference,
} from "@/lib/quran/refs";
import {
  sanitizeRichHtml,
  stripHtmlToPlainText,
} from "@/lib/security/html-sanitizer";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

function revalidateBlog(slug?: string) {
  revalidatePath("/admin/blog");
  revalidatePath("/blog");
  if (slug) {
    revalidatePath(`/blog/${slug}`);
  }
}

async function verifyAyahRefsAgainstDb(
  refs: AyahReference[]
): Promise<{ ok: true; refs: AyahReference[] } | { ok: false; error: string }> {
  if (refs.length === 0) return { ok: true, refs: [] };
  const admin = createSupabaseAdminClient();
  const surahNums = Array.from(new Set(refs.map((r) => r.surah)));
  const { data: surahs, error } = await admin
    .from("surahs")
    .select("number, name_ar, ayah_count")
    .in("number", surahNums);

  if (error || !surahs) {
    return { ok: false, error: "تعذر التحقق من مراجع الآيات." };
  }

  const map = new Map(surahs.map((s) => [s.number, s]));
  const normalized: AyahReference[] = [];
  for (const r of refs) {
    const surah = map.get(r.surah);
    if (!surah) {
      return { ok: false, error: `رقم السورة (${r.surah}) غير صالح.` };
    }
    if (r.to_ayah > surah.ayah_count) {
      return {
        ok: false,
        error: `نطاق الآيات يتجاوز عدد آيات ${surah.name_ar} (${surah.ayah_count}).`,
      };
    }
    normalized.push({
      surah: r.surah,
      from_ayah: r.from_ayah,
      to_ayah: r.to_ayah,
      surah_name_ar: surah.name_ar,
      verse_key_range: `${r.surah}:${r.from_ayah}-${r.to_ayah}`,
    });
  }
  return { ok: true, refs: normalized };
}

export async function upsertPostAction(
  rawInput: unknown
): Promise<ActionResult<{ id: string }>> {
  const auth = await assertActionPermission("blog.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const rl = await consumeRateLimit({
    bucketKey: `blog-write:${auth.ctx.realUser.userId}`,
    limit: 80,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return {
      ok: false,
      error:
        "تجاوزت الحد المسموح لتعديلات المقالات حالياً. يُرجى المحاولة لاحقاً.",
    };
  }

  const parsed = postFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات المقال غير صالحة.",
    };
  }

  const input = parsed.data;
  const cleanHtml = sanitizeRichHtml(input.bodyHtml);
  const plainText = stripHtmlToPlainText(cleanHtml);
  if (plainText.length < 5) {
    return {
      ok: false,
      error: "يجب أن يحتوي المقال على نص صالح بعد إزالة أي وسوم غير مسموحة.",
    };
  }

  if (detectManualArabicQuranSnippet(plainText)) {
    return {
      ok: false,
      error:
        "يُمنع كتابة الآيات القرآنية يدوياً داخل المقال؛ يُرجى إدراج الاقتباسات القرآنية عبر منتقي الآيات الموثّق فقط.",
    };
  }

  const refCheck = await verifyAyahRefsAgainstDb(input.ayahRefs);
  if (!refCheck.ok) return { ok: false, error: refCheck.error };

  const admin = createSupabaseAdminClient();

  let publishedAt: string | null = null;
  if (input.publishedAt) {
    const dt = new Date(input.publishedAt);
    if (!Number.isNaN(dt.getTime())) {
      publishedAt = dt.toISOString();
    }
  } else if (input.status === "published") {
    publishedAt = new Date().toISOString();
  }

  if (input.id) {
    const { data: beforeRow } = await admin
      .from("posts")
      .select("*")
      .eq("id", input.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (!beforeRow) return { ok: false, error: "المقال غير موجود." };

    const updatePayload = {
      slug: input.slug,
      title_ar: input.titleAr,
      excerpt_ar: input.excerptAr || null,
      body_html: cleanHtml,
      ayah_refs: refCheck.refs as unknown as Json,
      cover_media_id: input.coverMediaId,
      category: input.category,
      tags: input.tags,
      seo_title_ar: input.seoTitleAr || null,
      seo_description_ar: input.seoDescriptionAr || null,
      status: input.status,
      published_at: publishedAt ?? beforeRow.published_at,
    };

    const { error } = await admin
      .from("posts")
      .update(updatePayload)
      .eq("id", input.id);

    if (error) {
      return {
        ok: false,
        error:
          error.code === "23505"
            ? "المعرّف المختصر (Slug) مستخدم لمقال آخر."
            : "تعذر تحديث المقال.",
      };
    }

    await writeAuditLog({
      actorId: auth.ctx.realUser.userId,
      impersonatorId: auth.ctx.isImpersonating
        ? auth.ctx.realUser.userId
        : null,
      action: "update",
      entityType: "posts",
      entityId: input.id,
      beforeData: beforeRow,
      afterData: updatePayload,
    });

    revalidateBlog(input.slug);
    return {
      ok: true,
      data: { id: input.id },
      message: "تم تحديث المقال بنجاح.",
    };
  }

  const insertPayload = {
    slug: input.slug,
    title_ar: input.titleAr,
    excerpt_ar: input.excerptAr || null,
    body_html: cleanHtml,
    ayah_refs: refCheck.refs as unknown as Json,
    cover_media_id: input.coverMediaId,
    author_id: auth.ctx.effectiveUser.userId,
    created_by: auth.ctx.realUser.userId,
    category: input.category,
    tags: input.tags,
    seo_title_ar: input.seoTitleAr || null,
    seo_description_ar: input.seoDescriptionAr || null,
    status: input.status,
    published_at: publishedAt,
  };

  const { data: created, error } = await admin
    .from("posts")
    .insert(insertPayload)
    .select("id")
    .single();

  if (error || !created) {
    return {
      ok: false,
      error:
        error?.code === "23505"
          ? "المعرّف المختصر (Slug) مستخدم بالفعل."
          : "تعذر إنشاء المقال.",
    };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "create",
    entityType: "posts",
    entityId: created.id,
    beforeData: null,
    afterData: insertPayload,
  });

  revalidateBlog(input.slug);
  return {
    ok: true,
    data: { id: created.id },
    message: "تم إنشاء المقال بنجاح.",
  };
}

export async function softDeletePostAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("blog.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "معرّف المقال غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("posts")
    .select("*")
    .eq("id", validId.data)
    .is("deleted_at", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "المقال غير موجود." };

  const now = new Date().toISOString();
  const { error } = await admin
    .from("posts")
    .update({ deleted_at: now })
    .eq("id", validId.data);

  if (error) return { ok: false, error: "تعذر حذف المقال." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "soft_delete",
    entityType: "posts",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: now },
  });

  revalidateBlog(beforeRow.slug);
  return { ok: true, data: null, message: "تم نقل المقال إلى المحذوفات." };
}

export async function restorePostAction(
  id: string
): Promise<ActionResult<null>> {
  const auth = await assertActionPermission("blog.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const validId = z.string().uuid().safeParse(id);
  if (!validId.success) return { ok: false, error: "معرّف المقال غير صالح." };

  const admin = createSupabaseAdminClient();
  const { data: beforeRow } = await admin
    .from("posts")
    .select("*")
    .eq("id", validId.data)
    .not("deleted_at", "is", null)
    .maybeSingle();

  if (!beforeRow) return { ok: false, error: "المقال غير موجود في المحذوفات." };

  const { error } = await admin
    .from("posts")
    .update({ deleted_at: null })
    .eq("id", validId.data);

  if (error) return { ok: false, error: "تعذر استعادة المقال." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "restore",
    entityType: "posts",
    entityId: validId.data,
    beforeData: beforeRow,
    afterData: { deleted_at: null },
  });

  revalidateBlog(beforeRow.slug);
  return { ok: true, data: null, message: "تمت استعادة المقال بنجاح." };
}

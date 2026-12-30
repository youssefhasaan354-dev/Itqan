"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import type { ActionResult } from "../rbac-actions";

const aboutItemSchema = z.object({
  title_ar: z.string().trim().max(200).default(""),
  title_en: z.string().trim().max(200).default(""),
  body_ar: z.string().trim().max(1000).default(""),
  body_en: z.string().trim().max(1000).default(""),
  image_url: z.string().trim().max(500).default(""),
});

const saveAboutSectionSchema = z.object({
  sectionKey: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9_]+$/),
  eyebrowAr: z.string().trim().max(150).default(""),
  eyebrowEn: z.string().trim().max(150).default(""),
  titleAr: z.string().trim().max(200).default(""),
  titleEn: z.string().trim().max(200).default(""),
  bodyAr: z.string().trim().max(4000).default(""),
  bodyEn: z.string().trim().max(4000).default(""),
  imageUrl: z.string().trim().max(500).default(""),
  videoUrl: z.string().trim().max(500).default(""),
  ctaLabelAr: z.string().trim().max(120).default(""),
  ctaLabelEn: z.string().trim().max(120).default(""),
  ctaHref: z.string().trim().max(300).default("/contact"),
  items: z.array(aboutItemSchema).max(20).default([]),
  status: z.enum(["draft", "published"]).default("draft"),
  isHidden: z.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).max(999).default(0),
});

export async function saveAboutSectionAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = saveAboutSectionSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "بيانات القسم غير صالحة.",
    };
  }

  const d = parsed.data;
  if (d.videoUrl && !d.videoUrl.startsWith("https://")) {
    return { ok: false, error: "رابط الفيديو يجب أن يبدأ بـ https://" };
  }
  if (
    d.imageUrl &&
    !d.imageUrl.startsWith("/") &&
    !d.imageUrl.startsWith("https://")
  ) {
    return {
      ok: false,
      error: "رابط الصورة يجب أن يكون مساراً محلياً أو https://",
    };
  }

  const contentPayload: Record<string, Json | undefined> = {
    eyebrow_ar: d.eyebrowAr,
    eyebrow_en: d.eyebrowEn,
    title_ar: d.titleAr,
    title_en: d.titleEn,
    body_ar: d.bodyAr,
    body_en: d.bodyEn,
    image_url: d.imageUrl,
    video_url: d.videoUrl,
    cta_label_ar: d.ctaLabelAr,
    cta_label_en: d.ctaLabelEn,
    cta_href: d.ctaHref.startsWith("/") ? d.ctaHref : "/contact",
    items: d.items,
  };

  const admin = createSupabaseAdminClient();
  const { error } = await admin.from("pages_content").upsert(
    {
      page_key: "about",
      section_key: d.sectionKey,
      content: contentPayload as Json,
      status: d.status,
      is_hidden: d.isHidden,
      sort_order: d.sortOrder,
      updated_at: new Date().toISOString(),
      deleted_at: null,
    },
    { onConflict: "page_key,section_key" }
  );

  if (error) {
    return { ok: false, error: "تعذر حفظ قسم صفحة عن الأكاديمية." };
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update",
    entityType: "pages_content",
    entityId: `about:${d.sectionKey}`,
    afterData: {
      status: d.status,
      isHidden: d.isHidden,
      sortOrder: d.sortOrder,
    },
  });

  revalidatePath("/about");
  revalidatePath("/");
  revalidatePath("/admin/cms");
  return { ok: true, data: undefined, message: "تم حفظ القسم بنجاح." };
}

export async function reorderAboutSectionsAction(
  orderedKeys: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = z
    .array(z.string().min(1).max(50))
    .min(1)
    .safeParse(orderedKeys);
  if (!parsed.success) return { ok: false, error: "ترتيب غير صالح." };

  const admin = createSupabaseAdminClient();
  for (let i = 0; i < parsed.data.length; i++) {
    const key = parsed.data[i];
    if (!key) continue;
    await admin
      .from("pages_content")
      .update({ sort_order: i + 1 })
      .eq("page_key", "about")
      .eq("section_key", key);
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "reorder_about_sections",
    entityType: "pages_content",
    entityId: "about",
    afterData: { order: parsed.data },
  });

  revalidatePath("/about");
  revalidatePath("/admin/cms");
  return { ok: true, data: undefined, message: "تم تحديث ترتيب الأقسام." };
}

export async function toggleAboutSectionVisibilityAction(
  sectionKey: string,
  isHidden: boolean
): Promise<ActionResult> {
  const auth = await assertActionPermission("cms.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("pages_content")
    .update({ is_hidden: isHidden })
    .eq("page_key", "about")
    .eq("section_key", sectionKey);

  if (error) return { ok: false, error: "تعذر تحديث ظهور القسم." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "toggle_about_section",
    entityType: "pages_content",
    entityId: `about:${sectionKey}`,
    afterData: { isHidden },
  });

  revalidatePath("/about");
  revalidatePath("/admin/cms");
  return {
    ok: true,
    data: undefined,
    message: isHidden ? "تم إخفاء القسم." : "تم إظهار القسم.",
  };
}

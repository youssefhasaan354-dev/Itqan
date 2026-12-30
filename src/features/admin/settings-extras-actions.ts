"use server";

import crypto from "node:crypto";
import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import type { ActionResult } from "./rbac-actions";

const navItemSchema = z.object({
  id: z.string().min(1).max(60),
  href: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine(
      (v) => v.startsWith("/") || v.startsWith("https://"),
      "الرابط يجب أن يبدأ بـ / أو https://"
    ),
  labelAr: z.string().trim().min(1).max(80),
  labelEn: z.string().trim().max(80).optional().default(""),
  sortOrder: z.number().int().min(0).max(999),
  hidden: z.boolean().default(false),
});

const hexColorOpt = z
  .string()
  .trim()
  .optional()
  .default("")
  .refine((v) => v === "" || /^#[0-9a-fA-F]{6}$/.test(v), "صيغة اللون #RRGGBB");

const extrasSchema = z.object({
  taglineEn: z.string().trim().max(160).default("Quran Learning Academy"),
  navConfig: z.array(navItemSchema).max(20).default([]),
  footerConfig: z.object({
    showAttribution: z.boolean().default(true),
    extraLinks: z.array(navItemSchema).max(20).default([]),
  }),
  siteImages: z.object({
    heroImage: z.string().trim().max(500).default(""),
    aboutImage: z.string().trim().max(500).default(""),
    nonArabImage: z.string().trim().max(500).default(""),
    domeImage: z.string().trim().max(500).default(""),
    ogImage: z.string().trim().max(500).default(""),
  }),
  customColors: z.object({
    primaryNavy: hexColorOpt,
    accentGold: hexColorOpt,
    accentGoldText: hexColorOpt,
  }),
});

export async function updateSettingsExtrasAction(
  rawInput: unknown
): Promise<ActionResult> {
  const auth = await assertActionPermission("settings.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const parsed = extrasSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      error:
        parsed.error.issues[0]?.message ??
        "بيانات الإعدادات المتقدمة غير صالحة.",
    };
  }

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("site_settings")
    .update({
      tagline_en: d.taglineEn || "Quran Learning Academy",
      nav_config: d.navConfig as unknown as Json,
      footer_config: d.footerConfig as unknown as Json,
      site_images: d.siteImages as unknown as Json,
      custom_colors: d.customColors as unknown as Json,
      updated_by: auth.ctx.effectiveUser.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  if (error) return { ok: false, error: "تعذر حفظ الإعدادات المتقدمة." };

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "update_settings_extras",
    entityType: "site_settings",
    entityId: "1",
    afterData: d,
  });

  revalidateTag("site-settings");
  revalidatePath("/", "layout");
  revalidatePath("/about");
  revalidatePath("/admin/settings");
  return {
    ok: true,
    data: undefined,
    message: "تم حفظ القوائم والصور والألوان بنجاح.",
  };
}

export async function uploadSiteImageSlotAction(
  formData: FormData
): Promise<ActionResult<{ url: string }>> {
  const auth = await assertActionPermission("settings.write");
  if (!auth.ok) return { ok: false, error: auth.error };

  const slot = String(formData.get("slot") ?? "");
  if (
    ![
      "heroImage",
      "aboutImage",
      "nonArabImage",
      "domeImage",
      "ogImage",
    ].includes(slot)
  ) {
    return { ok: false, error: "موضع الصورة غير صالح." };
  }

  const file = formData.get("image");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "يُرجى اختيار ملف صورة." };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { ok: false, error: "حجم الصورة يجب ألا يتجاوز 5 ميجابايت." };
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
    return { ok: false, error: "الصيغة غير مدعومة (JPG / PNG / WebP فقط)." };
  }

  const storagePath = `site-images/${slot}-${crypto.randomUUID()}${ext}`;
  const admin = createSupabaseAdminClient();
  const { error: uploadErr } = await admin.storage
    .from("public-assets")
    .upload(storagePath, bytes, { contentType: mime, upsert: false });
  if (uploadErr) return { ok: false, error: "تعذر رفع الصورة." };

  const baseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(
    /\/+$/,
    ""
  );
  const publicUrl = `${baseUrl}/storage/v1/object/public/public-assets/${storagePath}`;

  const { data: current } = await admin
    .from("site_settings")
    .select("site_images")
    .eq("id", 1)
    .single();
  const nextImages = {
    ...((current?.site_images as Record<string, string> | null) ?? {}),
    [slot]: publicUrl,
  };
  await admin
    .from("site_settings")
    .update({ site_images: nextImages as unknown as Json })
    .eq("id", 1);

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "upload_site_image",
    entityType: "site_settings",
    entityId: slot,
    afterData: { url: publicUrl },
  });

  revalidateTag("site-settings");
  revalidatePath("/", "layout");
  revalidatePath("/about");
  return {
    ok: true,
    data: { url: publicUrl },
    message: "تم رفع الصورة وتحديث الموقع.",
  };
}

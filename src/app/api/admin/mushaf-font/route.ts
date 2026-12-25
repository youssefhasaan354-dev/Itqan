import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import {
  MAX_WOFF2_FONT_BYTES,
  validateWoff2FontBytes,
} from "@/lib/security/file-validation";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { z } from "zod";

export async function POST(request: NextRequest) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "النظام في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const auth = await assertActionPermission("mushaf.write");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 403 });
  }

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-font-upload:${auth.ctx.realUser.userId}`,
    limit: 30,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لرفع خطوط المصاحف." },
      { status: 429 }
    );
  }

  const formData = await request.formData();
  const editionId = String(formData.get("editionId") ?? "");
  const fontLicenseText = String(formData.get("fontLicenseText") ?? "").trim();
  const file = formData.get("file");

  if (!z.string().uuid().safeParse(editionId).success) {
    return NextResponse.json(
      { error: "معرّف طبعة المصحف غير صالح." },
      { status: 400 }
    );
  }
  if (fontLicenseText.length < 5) {
    return NextResponse.json(
      { error: "يجب إدخال ترخيص الخط ومصدره (٥ أحرف فأكثر) قبل الرفع." },
      { status: 400 }
    );
  }
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "لم يتم إرفاق ملف خط (.woff2)." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_WOFF2_FONT_BYTES) {
    return NextResponse.json(
      { error: "حجم ملف الخط يجب أن لا يتجاوز ١٠ ميجابايت." },
      { status: 400 }
    );
  }

  const validation = validateWoff2FontBytes(bytes, file.type);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { data: editionRow } = await admin
    .from("mushaf_editions")
    .select("id, slug, font_storage_path, font_license_text, status")
    .eq("id", editionId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!editionRow) {
    return NextResponse.json(
      { error: "طبعة المصحف غير موجودة." },
      { status: 404 }
    );
  }

  const storagePath = `editions/${editionRow.slug}-${crypto.randomUUID()}.woff2`;
  const { error: uploadErr } = await admin.storage
    .from("mushaf-fonts")
    .upload(storagePath, bytes, {
      contentType: "font/woff2",
      upsert: false,
      cacheControl: "31536000",
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: "تعذر رفع ملف الخط إلى مساحة التخزين." },
      { status: 500 }
    );
  }

  const nextPayload = {
    script_font_asset: "custom-font",
    font_storage_path: storagePath,
    font_license_text: fontLicenseText,
    sample_verified_note: null,
    status: "draft" as const,
  };

  const { error: updateErr } = await admin
    .from("mushaf_editions")
    .update(nextPayload)
    .eq("id", editionId);

  if (updateErr) {
    await admin.storage.from("mushaf-fonts").remove([storagePath]);
    return NextResponse.json(
      { error: "تعذر ربط الخط بطبعة المصحف." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "upload_edition_font",
    entityType: "mushaf_editions",
    entityId: editionId,
    beforeData: {
      font_storage_path: editionRow.font_storage_path,
      font_license_text: editionRow.font_license_text,
    },
    afterData: nextPayload,
  });

  const pubUrl = `${getPublicEnv().NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "")}/storage/v1/object/public/mushaf-fonts/${storagePath}`;
  return NextResponse.json({
    storagePath,
    publicUrl: pubUrl,
    fontLicenseText,
  });
}

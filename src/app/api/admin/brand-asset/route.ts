import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { writeAuditLog } from "@/lib/audit";
import { assertActionPermission } from "@/lib/auth/session";
import { validateBrandImageBytes } from "@/lib/security/file-validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const ALLOWED_SLOTS = new Set(["logo_light", "logo_dark", "favicon"]);

export async function POST(request: NextRequest) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "النظام في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const auth = await assertActionPermission("settings.write");
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: 403 });
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const slot = String(formData.get("slot") ?? "");

  if (!ALLOWED_SLOTS.has(slot)) {
    return NextResponse.json(
      { error: "نوع الشعار غير صالح." },
      { status: 400 }
    );
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "لم يتم إرفاق ملف." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length === 0 || bytes.length > 2 * 1024 * 1024) {
    return NextResponse.json(
      { error: "حجم ملف الشعار أو الأيقونة يجب أن لا يتجاوز ٢ ميجابايت." },
      { status: 400 }
    );
  }
  const validation = validateBrandImageBytes(bytes, file.type);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const storagePath = `brand/${crypto.randomUUID()}.${validation.extension}`;
  const admin = createSupabaseAdminClient();

  const { error: uploadErr } = await admin.storage
    .from("public-assets")
    .upload(storagePath, bytes, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: "تعذر رفع الصورة إلى مساحة التخزين." },
      { status: 500 }
    );
  }

  const { data: mediaRow, error: mediaErr } = await admin
    .from("media_assets")
    .insert({
      bucket: "public-assets",
      storage_path: storagePath,
      file_name: file.name.slice(0, 120),
      mime_type: file.type,
      size_bytes: bytes.length,
      folder_path: "/brand",
      uploaded_by: auth.ctx.realUser.userId,
    })
    .select("id, storage_path")
    .single();

  if (mediaErr || !mediaRow) {
    return NextResponse.json(
      { error: "تعذر تسجيل الملف في مكتبة الوسائط." },
      { status: 500 }
    );
  }

  await writeAuditLog({
    actorId: auth.ctx.realUser.userId,
    impersonatorId: auth.ctx.isImpersonating ? auth.ctx.realUser.userId : null,
    action: "upload_brand_asset",
    entityType: "media_assets",
    entityId: mediaRow.id,
    afterData: { slot, storage_path: storagePath, mime_type: file.type },
  });

  const pubEnv = getPublicEnv();
  const publicUrl = `${pubEnv.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "")}/storage/v1/object/public/public-assets/${storagePath}`;

  return NextResponse.json({
    id: mediaRow.id,
    storagePath,
    publicUrl,
  });
}

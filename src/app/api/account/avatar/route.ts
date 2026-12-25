import crypto from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext } from "@/lib/auth/session";
import { validateAndStripAvatarMetadata } from "@/lib/security/image-strip";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const AVATAR_SIGNED_URL_TTL_SECONDS = 300;

export async function POST(request: NextRequest) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    return NextResponse.json(
      { error: "صفحة الملف الشخصي غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  if (!ctx) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول أولاً." },
      { status: 401 }
    );
  }

  const userId = ctx.effectiveUser.userId;
  const rl = await consumeRateLimit({
    bucketKey: `avatar-upload:${userId}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لتغيير الصورة الشخصية مؤقتاً." },
      { status: 429 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "لم يتم إرفاق ملف صورة." },
      { status: 400 }
    );
  }

  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const processed = validateAndStripAvatarMetadata(rawBytes, file.type);
  if (!processed.valid) {
    return NextResponse.json({ error: processed.error }, { status: 400 });
  }

  const storagePath = `${userId}/${crypto.randomUUID()}.${processed.extension}`;
  const admin = createSupabaseAdminClient();

  const { data: currentProfile } = await admin
    .from("profiles")
    .select("avatar_media_id")
    .eq("id", userId)
    .maybeSingle();

  const { error: uploadErr } = await admin.storage
    .from("user-avatars")
    .upload(storagePath, processed.strippedBytes, {
      contentType: processed.mime,
      upsert: false,
      cacheControl: "300",
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: "تعذر رفع الصورة الشخصية إلى الحاوية الآمنة." },
      { status: 500 }
    );
  }

  const { data: mediaRow, error: mediaErr } = await admin
    .from("media_assets")
    .insert({
      bucket: "user-avatars",
      storage_path: storagePath,
      file_name: `avatar.${processed.extension}`,
      mime_type: processed.mime,
      size_bytes: processed.strippedBytes.length,
      folder_path: `/avatars/${userId}`,
      status: "ready",
      uploaded_by: userId,
    })
    .select("id")
    .single();

  if (mediaErr || !mediaRow) {
    await admin.storage.from("user-avatars").remove([storagePath]);
    return NextResponse.json(
      { error: "تعذر تسجيل بيانات الصورة الشخصية." },
      { status: 500 }
    );
  }

  const { error: profErr } = await admin
    .from("profiles")
    .update({ avatar_media_id: mediaRow.id })
    .eq("id", userId);

  if (profErr) {
    await admin.storage.from("user-avatars").remove([storagePath]);
    return NextResponse.json(
      { error: "تعذر تحديث الصورة على الملف الشخصي." },
      { status: 500 }
    );
  }

  // Clean up previous avatar object if it lived in private user-avatars
  if (currentProfile?.avatar_media_id) {
    const { data: oldMedia } = await admin
      .from("media_assets")
      .select("id, bucket, storage_path")
      .eq("id", currentProfile.avatar_media_id)
      .maybeSingle();

    if (oldMedia?.bucket === "user-avatars") {
      await admin.storage.from("user-avatars").remove([oldMedia.storage_path]);
      await admin
        .from("media_assets")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", oldMedia.id);
    }
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "upload_private_avatar",
    entityType: "profiles",
    entityId: userId,
    afterData: {
      avatar_media_id: mediaRow.id,
      metadata_stripped: true,
      mime: processed.mime,
    },
  });

  const { data: signed } = await admin.storage
    .from("user-avatars")
    .createSignedUrl(storagePath, AVATAR_SIGNED_URL_TTL_SECONDS);

  return NextResponse.json(
    {
      mediaId: mediaRow.id,
      signedUrl: signed?.signedUrl ?? null,
    },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

export async function DELETE() {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    return NextResponse.json(
      { error: "صفحة الملف الشخصي غير مفعّلة." },
      { status: 404 }
    );
  }

  if (!ctx) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول أولاً." },
      { status: 401 }
    );
  }

  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();
  const { data: prof } = await admin
    .from("profiles")
    .select("avatar_media_id")
    .eq("id", userId)
    .maybeSingle();

  await admin
    .from("profiles")
    .update({ avatar_media_id: null })
    .eq("id", userId);

  if (prof?.avatar_media_id) {
    const { data: media } = await admin
      .from("media_assets")
      .select("id, bucket, storage_path")
      .eq("id", prof.avatar_media_id)
      .maybeSingle();
    if (media?.bucket === "user-avatars") {
      await admin.storage.from("user-avatars").remove([media.storage_path]);
      await admin
        .from("media_assets")
        .update({ deleted_at: new Date().toISOString() })
        .eq("id", media.id);
    }
  }

  await writeAuditLog({
    actorId: ctx.realUser.userId,
    impersonatorId: ctx.isImpersonating ? ctx.realUser.userId : null,
    action: "remove_private_avatar",
    entityType: "profiles",
    entityId: userId,
  });

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "private, no-store, max-age=0" } }
  );
}

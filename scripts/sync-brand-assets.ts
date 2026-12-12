import { readFileSync } from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";

/**
 * Idempotently uploads the generated "أثر القرآن" brand logo and emblem favicon
 * into `public-assets/brand/` and links them in `site_settings` if not already set.
 */
async function main() {
  loadLocalEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY."
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const assets = [
    {
      file: path.resolve(process.cwd(), "public/brand/logo-navbar.png"),
      storagePath: "brand/athar-alquran-logo-navbar.png",
      fileName: "athar-alquran-logo-navbar.png",
      slot: "logo_light_media_id" as const,
    },
    {
      file: path.resolve(process.cwd(), "public/brand/favicon.png"),
      storagePath: "brand/athar-alquran-favicon.png",
      fileName: "athar-alquran-favicon.png",
      slot: "favicon_media_id" as const,
    },
  ];

  const { data: settings } = await admin
    .from("site_settings")
    .select("logo_light_media_id, favicon_media_id")
    .eq("id", 1)
    .single();

  const patch: Record<string, string> = {};

  for (const asset of assets) {
    const bytes = readFileSync(asset.file);
    const { error: upErr } = await admin.storage
      .from("public-assets")
      .upload(asset.storagePath, bytes, {
        contentType: "image/png",
        upsert: true,
      });
    if (upErr) throw upErr;

    const { data: existingMedia } = await admin
      .from("media_assets")
      .select("id")
      .eq("bucket", "public-assets")
      .eq("storage_path", asset.storagePath)
      .maybeSingle();

    let mediaId = existingMedia?.id;
    if (!mediaId) {
      const { data: ins, error: insErr } = await admin
        .from("media_assets")
        .insert({
          bucket: "public-assets",
          storage_path: asset.storagePath,
          file_name: asset.fileName,
          mime_type: "image/png",
          size_bytes: bytes.length,
          folder_path: "/brand",
          status: "ready",
        })
        .select("id")
        .single();
      if (insErr || !ins) throw insErr ?? new Error("media insert failed");
      mediaId = ins.id;
    }

    if (!settings?.[asset.slot]) {
      patch[asset.slot] = mediaId;
    }
  }

  if (Object.keys(patch).length > 0) {
    const { error: updErr } = await admin
      .from("site_settings")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (updErr) throw updErr;
    console.log("Linked brand assets into site_settings:", patch);
  } else {
    console.log(
      "Brand assets synced; site_settings already has custom logo/favicon IDs."
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

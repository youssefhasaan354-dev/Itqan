import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";

loadLocalEnv();

const offlineMode = process.argv.includes("--offline");

async function main() {
  if (offlineMode) {
    console.log(
      "Offline custom-editions check passed (Hafs manifest verified separately; custom editions are verified live when published in DB)."
    );
    return;
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for verify-editions."
    );
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: editions, error } = await admin
    .from("mushaf_editions")
    .select(
      "id, slug, name_ar, status, layout_source, expected_surah_count, expected_ayah_count, manifest_checksum, current_import_version, verified_by, verified_at"
    )
    .is("deleted_at", null)
    .in("status", ["verified", "published"]);

  if (error) {
    throw new Error(`Failed reading mushaf_editions: ${error.message}`);
  }

  if (!editions || editions.length === 0) {
    console.log(
      "Live verify-editions passed (0 additional verified/published mushaf_editions yet; canonical Hafs verified by verify-quran)."
    );
    return;
  }

  for (const ed of editions) {
    if (!ed.layout_source || ed.layout_source.trim().length < 3) {
      throw new Error(`Edition ${ed.slug} is missing layout_source.`);
    }
    if (ed.status === "published" && (!ed.verified_by || !ed.verified_at)) {
      throw new Error(
        `Published edition ${ed.slug} is missing human reviewer verified_by/verified_at.`
      );
    }

    const rows: Array<{
      surah_number: number;
      ayah_number: number;
      page: number;
      text_script: string;
    }> = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: batch, error: bErr } = await admin
        .from("edition_ayahs")
        .select("surah_number, ayah_number, page, text_script")
        .eq("edition_id", ed.id)
        .eq("import_version", ed.current_import_version)
        .order("surah_number", { ascending: true })
        .order("ayah_number", { ascending: true })
        .range(offset, offset + 999);

      if (bErr) {
        throw new Error(
          `Failed reading edition_ayahs for ${ed.slug}: ${bErr.message}`
        );
      }
      if (!batch || batch.length === 0) break;
      rows.push(...batch);
      if (batch.length < 1000) break;
    }

    if (rows.length !== ed.expected_ayah_count) {
      throw new Error(
        `Edition ${ed.slug} ayah count mismatch: ${rows.length} != ${ed.expected_ayah_count}`
      );
    }

    const surahs = new Set(rows.map((r) => r.surah_number));
    if (surahs.size !== ed.expected_surah_count) {
      throw new Error(
        `Edition ${ed.slug} surah count mismatch: ${surahs.size} != ${ed.expected_surah_count}`
      );
    }

    const canonical = rows
      .map(
        (r) =>
          `${r.surah_number}:${r.ayah_number}:${r.page}:${r.text_script.trim()}`
      )
      .join("\n");
    const checksum = crypto
      .createHash("sha256")
      .update(canonical)
      .digest("hex");
    if (ed.manifest_checksum && checksum !== ed.manifest_checksum) {
      throw new Error(
        `Edition ${ed.slug} manifest checksum drift: ${checksum} != ${ed.manifest_checksum}`
      );
    }
    console.log(
      `Verified custom edition ${ed.slug} (${rows.length} ayahs, checksum ${checksum.slice(0, 12)}...).`
    );
  }
}

main().catch((err) => {
  console.error("verify-editions failed:", err);
  process.exit(1);
});

import crypto from "node:crypto";
import zlib from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { loadLocalEnv } from "./env-loader";
import {
  decryptBackupBuffer,
  encryptBackupBuffer,
} from "../src/lib/security/backup-crypto";
import type { Database } from "../src/lib/supabase/types";

loadLocalEnv();

async function main() {
  if (process.env.VERCEL_ENV === "production") {
    throw new Error("Refusing to run backup restore drill against production.");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for dev restore drill."
    );
  }

  const admin = createClient<Database>(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const drillPassphrase =
    process.env.BACKUP_ENCRYPTION_PASSPHRASE?.trim() ||
    `dev-drill-${crypto.randomBytes(16).toString("hex")}`;

  // 1. Export real snapshot of critical config + courses/tracks metadata
  const [settingsRes, tracksRes, ayahsCountRes] = await Promise.all([
    admin.from("site_settings").select("*").limit(1).maybeSingle(),
    admin.from("tracks").select("id, slug, title_ar, status").limit(20),
    admin.from("ayahs").select("id", { count: "exact", head: true }),
  ]);

  if (settingsRes.error || tracksRes.error || ayahsCountRes.error) {
    throw new Error("Failed reading dev database snapshot.");
  }

  // 2. Create an isolated throwaway FAQ record for real DB delete -> restore proof
  const drillId = crypto.randomUUID();
  const markerAnswer = `إجابة اختبار النسخ الاحتياطي ${drillId.slice(0, 8)}`;

  try {
    const { data: inserted, error: insErr } = await admin
      .from("faqs")
      .insert({
        id: drillId,
        question_ar: `سؤال اختبار استعادة النسخة الاحتياطية ${drillId.slice(0, 8)}`,
        answer_ar: markerAnswer,
        category: "backup-drill",
        sort_order: 999,
        status: "draft",
        is_demo: true,
      })
      .select("*")
      .single();

    if (insErr || !inserted) {
      throw new Error(`Failed inserting drill row: ${insErr?.message}`);
    }

    const payload = {
      exportedAt: new Date().toISOString(),
      targetProjectRef: supabaseUrl,
      summary: {
        hasSiteSettings: Boolean(settingsRes.data),
        tracksCount: (tracksRes.data ?? []).length,
        ayahsCount: ayahsCountRes.count ?? 0,
      },
      drillRow: inserted,
    };

    const jsonBytes = Buffer.from(JSON.stringify(payload), "utf8");
    const origSha256 = crypto
      .createHash("sha256")
      .update(jsonBytes)
      .digest("hex");

    const gz = zlib.gzipSync(jsonBytes, { level: 9 });
    const enc = encryptBackupBuffer(gz, drillPassphrase);

    // 3. Prove wrong passphrase fails closed
    let wrongKeyFailed = false;
    try {
      decryptBackupBuffer(enc, "wrong-passphrase-12345678");
    } catch {
      wrongKeyFailed = true;
    }
    if (!wrongKeyFailed) {
      throw new Error(
        "Security check failed: wrong passphrase decrypted backup!"
      );
    }

    // 4. Delete row from itqan-dev, decrypt snapshot, and restore row
    const { error: delErr } = await admin
      .from("faqs")
      .delete()
      .eq("id", drillId);
    if (delErr) throw new Error(`Failed deleting drill row: ${delErr.message}`);

    const decGz = decryptBackupBuffer(enc, drillPassphrase);
    const decJsonBytes = zlib.gunzipSync(decGz);
    const decSha256 = crypto
      .createHash("sha256")
      .update(decJsonBytes)
      .digest("hex");
    if (decSha256 !== origSha256) {
      throw new Error("SHA-256 mismatch after decrypt + gunzip.");
    }

    const restoredPayload = JSON.parse(
      decJsonBytes.toString("utf8")
    ) as typeof payload;

    const { error: restoreErr } = await admin
      .from("faqs")
      .upsert(restoredPayload.drillRow);
    if (restoreErr) {
      throw new Error(`Failed restoring drill row: ${restoreErr.message}`);
    }

    const { data: verified } = await admin
      .from("faqs")
      .select("id, answer_ar")
      .eq("id", drillId)
      .single();

    if (!verified || verified.answer_ar !== markerAnswer) {
      throw new Error("Restored row verification failed.");
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          tracksSnapshotted: payload.summary.tracksCount,
          ayahsVerified: payload.summary.ayahsCount,
          encryptedBytes: enc.byteLength,
          sha256Match: true,
          wrongPassphraseRejected: wrongKeyFailed,
          roundTripRowRestored: true,
        },
        null,
        2
      )
    );
  } finally {
    await admin.from("faqs").delete().eq("id", drillId);
  }
}

main().catch((err) => {
  console.error("[backup:test-restore] FAILED:", err);
  process.exit(1);
});

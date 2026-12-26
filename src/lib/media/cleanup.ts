import "server-only";

import crypto from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAuditLog } from "@/lib/audit";
import {
  DEFAULT_RETENTION_DAYS_REVIEWED,
  DEFAULT_RETENTION_DAYS_UNREVIEWED,
} from "@/lib/hifz/child-safety";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/lib/supabase/types";

export const STALE_MEDIA_MAX_AGE_HOURS = 24;
const CLEANUP_BATCH_SIZE = 100;
const MAX_CLEANUP_BATCHES = 100;

export function verifyCronAuthorization(
  authorizationHeader: string | null,
  expectedSecret: string | undefined
): boolean {
  if (!expectedSecret || !authorizationHeader) return false;
  const expectedHeader = `Bearer ${expectedSecret}`;
  const actualBuf = Buffer.from(authorizationHeader, "utf8");
  const expectedBuf = Buffer.from(expectedHeader, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Deletes Storage paths fail-closed with automatic retries.
 * Never returns ok=true if Storage removal reports an error or throws.
 */
export async function removeStoragePathsVerified(
  admin: SupabaseClient<Database>,
  bucket: string,
  paths: string[],
  maxRetries: number = 2
): Promise<{ ok: true } | { ok: false; error: string }> {
  const uniquePaths = Array.from(new Set(paths.filter(Boolean)));
  if (uniquePaths.length === 0) return { ok: true };

  let lastError = "تعذر حذف الملفات من حاوية التخزين.";
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const { error } = await admin.storage.from(bucket).remove(uniquePaths);
      if (!error) {
        return { ok: true };
      }
      lastError = error.message || lastError;
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError;
    }
  }
  console.error(
    `[storage-cleanup] Failed removing ${uniquePaths.length} object(s) from ${bucket}:`,
    lastError
  );
  return { ok: false, error: lastError };
}

export async function cleanupStaleMediaAssets(
  maxAgeHours: number = STALE_MEDIA_MAX_AGE_HOURS
): Promise<{
  scannedCount: number;
  deletedCount: number;
  deletedIds: string[];
  cutoff: string;
}> {
  const cutoff = new Date(
    Date.now() - maxAgeHours * 60 * 60 * 1000
  ).toISOString();
  const admin = createSupabaseAdminClient();

  const { data: staleRows, error: fetchErr } = await admin
    .from("media_assets")
    .select("id, bucket, storage_path, status, created_at")
    .in("status", ["pending", "failed"])
    .lt("created_at", cutoff)
    .order("created_at", { ascending: true })
    .limit(200);

  if (fetchErr || !staleRows || staleRows.length === 0) {
    return {
      scannedCount: 0,
      deletedCount: 0,
      deletedIds: [],
      cutoff,
    };
  }

  const deletedIds: string[] = [];
  for (const row of staleRows) {
    const rm = await removeStoragePathsVerified(admin, row.bucket, [
      row.storage_path,
    ]);
    if (!rm.ok) {
      continue;
    }
    const { error: delErr } = await admin
      .from("media_assets")
      .delete()
      .eq("id", row.id);
    if (!delErr) {
      deletedIds.push(row.id);
    }
  }

  if (deletedIds.length > 0) {
    await writeAuditLog({
      actorId: null,
      impersonatorId: null,
      action: "cron_cleanup_media",
      entityType: "media_assets",
      entityId: null,
      beforeData: {
        cutoff,
        scanned_count: staleRows.length,
      },
      afterData: {
        deleted_count: deletedIds.length,
        deleted_ids: deletedIds,
      },
    });
  }

  return {
    scannedCount: staleRows.length,
    deletedCount: deletedIds.length,
    deletedIds,
    cutoff,
  };
}

export async function cleanupExpiredRecitationAudio(): Promise<{
  scannedCount: number;
  purgedCount: number;
  failedCount: number;
  failedIds: string[];
  reviewedDays: number;
  unreviewedDays: number;
}> {
  const admin = createSupabaseAdminClient();
  const { data: settings } = await admin
    .from("site_settings")
    .select(
      "recitation_retention_days_reviewed, recitation_retention_days_unreviewed"
    )
    .eq("id", 1)
    .maybeSingle();

  const reviewedDays =
    typeof settings?.recitation_retention_days_reviewed === "number" &&
    settings.recitation_retention_days_reviewed >= 1
      ? settings.recitation_retention_days_reviewed
      : DEFAULT_RETENTION_DAYS_REVIEWED;
  const unreviewedDays =
    typeof settings?.recitation_retention_days_unreviewed === "number" &&
    settings.recitation_retention_days_unreviewed >= 1
      ? settings.recitation_retention_days_unreviewed
      : DEFAULT_RETENTION_DAYS_UNREVIEWED;

  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const reviewedCutoffIso = new Date(
    nowMs - reviewedDays * dayMs
  ).toISOString();
  const unreviewedCutoffIso = new Date(
    nowMs - unreviewedDays * dayMs
  ).toISOString();
  const filterExpr = `and(reviewed_at.not.is.null,reviewed_at.lte.${reviewedCutoffIso}),and(reviewed_at.is.null,created_at.lte.${unreviewedCutoffIso})`;

  let scannedCount = 0;
  const purgedIds: string[] = [];
  const failedIds: string[] = [];

  for (let batchIdx = 0; batchIdx < MAX_CLEANUP_BATCHES; batchIdx++) {
    let query = admin
      .from("recitation_submissions")
      .select(
        "id, audio_media_id, created_at, reviewed_at, teacher_feedback_notes"
      )
      .not("audio_media_id", "is", null)
      .is("audio_deleted_at", null)
      .is("deleted_at", null)
      .or(filterExpr)
      .order("created_at", { ascending: true })
      .limit(CLEANUP_BATCH_SIZE);

    if (failedIds.length > 0) {
      query = query.not("id", "in", `(${failedIds.join(",")})`);
    }

    const { data: rows, error } = await query;
    if (error) {
      console.error("[recitation-cleanup] Query error:", error.message);
      break;
    }
    if (!rows || rows.length === 0) {
      break;
    }

    scannedCount += rows.length;
    const nowIso = new Date().toISOString();

    for (const r of rows) {
      const targetMediaIds: string[] = [];
      if (r.audio_media_id) targetMediaIds.push(r.audio_media_id);
      if (Array.isArray(r.teacher_feedback_notes)) {
        for (const note of r.teacher_feedback_notes) {
          if (note && typeof note === "object" && !Array.isArray(note)) {
            const voiceId = (note as Record<string, unknown>).voiceMediaId;
            if (typeof voiceId === "string" && voiceId.length > 0) {
              targetMediaIds.push(voiceId);
            }
          }
        }
      }

      const uniqueMediaIds = Array.from(new Set(targetMediaIds));
      if (uniqueMediaIds.length > 0) {
        const { data: assets, error: assetQueryErr } = await admin
          .from("media_assets")
          .select("id, bucket, storage_path")
          .in("id", uniqueMediaIds);

        if (assetQueryErr) {
          console.error(
            `[recitation-cleanup] Failed reading media_assets for submission ${r.id}:`,
            assetQueryErr.message
          );
          failedIds.push(r.id);
          continue;
        }

        const recPaths = (assets ?? [])
          .filter((a) => a.bucket === "recitations" && Boolean(a.storage_path))
          .map((a) => a.storage_path);

        const rmRes = await removeStoragePathsVerified(
          admin,
          "recitations",
          recPaths
        );
        if (!rmRes.ok) {
          failedIds.push(r.id);
          continue;
        }

        const { error: mediaUpdErr } = await admin
          .from("media_assets")
          .update({ deleted_at: nowIso })
          .in("id", uniqueMediaIds);

        if (mediaUpdErr) {
          console.error(
            `[recitation-cleanup] Failed soft-deleting media_assets for submission ${r.id}:`,
            mediaUpdErr.message
          );
          failedIds.push(r.id);
          continue;
        }
      }

      const retainedNotes = Array.isArray(r.teacher_feedback_notes)
        ? r.teacher_feedback_notes.map((note) => {
            if (!note || typeof note !== "object" || Array.isArray(note)) {
              return note;
            }
            const copy = { ...(note as Record<string, unknown>) };
            delete copy.voiceMediaId;
            delete copy.voiceMediaPath;
            return copy;
          })
        : [];

      const { error: subUpdErr } = await admin
        .from("recitation_submissions")
        .update({
          audio_media_id: null,
          audio_deleted_at: nowIso,
          teacher_feedback_notes: retainedNotes as Json,
        })
        .eq("id", r.id);

      if (subUpdErr) {
        console.error(
          `[recitation-cleanup] Failed updating recitation_submissions ${r.id}:`,
          subUpdErr.message
        );
        failedIds.push(r.id);
        continue;
      }

      purgedIds.push(r.id);
    }
  }

  if (purgedIds.length > 0 || failedIds.length > 0) {
    await writeAuditLog({
      actorId: null,
      impersonatorId: null,
      action:
        failedIds.length > 0 && purgedIds.length === 0
          ? "cron_purge_expired_recitation_audio_failed"
          : "cron_purge_expired_recitation_audio",
      entityType: "recitation_submissions",
      entityId: null,
      beforeData: {
        reviewed_days: reviewedDays,
        unreviewed_days: unreviewedDays,
        scanned_count: scannedCount,
      },
      afterData: {
        purged_count: purgedIds.length,
        purged_ids: purgedIds,
        failed_count: failedIds.length,
        failed_ids: failedIds,
        retained_grades_and_notes: true,
      },
    });
  }

  return {
    scannedCount,
    purgedCount: purgedIds.length,
    failedCount: failedIds.length,
    failedIds,
    reviewedDays,
    unreviewedDays,
  };
}

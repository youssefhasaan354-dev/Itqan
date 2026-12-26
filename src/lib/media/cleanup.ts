import "server-only";

import crypto from "node:crypto";
import { writeAuditLog } from "@/lib/audit";
import {
  DEFAULT_RETENTION_DAYS_REVIEWED,
  DEFAULT_RETENTION_DAYS_UNREVIEWED,
  isRecitationAudioExpired,
} from "@/lib/hifz/child-safety";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const STALE_MEDIA_MAX_AGE_HOURS = 24;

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
    .limit(200);

  if (fetchErr || !staleRows || staleRows.length === 0) {
    return {
      scannedCount: 0,
      deletedCount: 0,
      deletedIds: [],
      cutoff,
    };
  }

  const pathsByBucket = new Map<string, string[]>();
  for (const row of staleRows) {
    const existing = pathsByBucket.get(row.bucket) ?? [];
    existing.push(row.storage_path);
    pathsByBucket.set(row.bucket, existing);
  }

  for (const [bucket, paths] of pathsByBucket.entries()) {
    if (paths.length > 0) {
      await admin.storage.from(bucket).remove(paths);
    }
  }

  const ids = staleRows.map((r) => r.id);
  const { error: delErr } = await admin
    .from("media_assets")
    .delete()
    .in("id", ids);

  if (delErr) {
    throw new Error(
      `Failed purging stale media_assets rows: ${delErr.message}`
    );
  }

  await writeAuditLog({
    actorId: null,
    impersonatorId: null,
    action: "cron_cleanup_media",
    entityType: "media_assets",
    entityId: null,
    beforeData: {
      cutoff,
      scanned_count: staleRows.length,
      statuses: staleRows.map((r) => ({ id: r.id, status: r.status })),
    },
    afterData: {
      deleted_count: ids.length,
      deleted_ids: ids,
      buckets: Array.from(pathsByBucket.keys()),
    },
  });

  return {
    scannedCount: staleRows.length,
    deletedCount: ids.length,
    deletedIds: ids,
    cutoff,
  };
}

export async function cleanupExpiredRecitationAudio(): Promise<{
  scannedCount: number;
  purgedCount: number;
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

  const { data: rows, error } = await admin
    .from("recitation_submissions")
    .select(
      "id, audio_media_id, created_at, reviewed_at, teacher_feedback_notes"
    )
    .not("audio_media_id", "is", null)
    .is("audio_deleted_at", null)
    .is("deleted_at", null)
    .limit(300);

  if (error || !rows || rows.length === 0) {
    return {
      scannedCount: 0,
      purgedCount: 0,
      reviewedDays,
      unreviewedDays,
    };
  }

  const nowMs = Date.now();
  const expired = rows.filter((r) =>
    isRecitationAudioExpired(r, { reviewedDays, unreviewedDays }, nowMs)
  );

  if (expired.length === 0) {
    return {
      scannedCount: rows.length,
      purgedCount: 0,
      reviewedDays,
      unreviewedDays,
    };
  }

  const mediaIds = expired
    .map((r) => r.audio_media_id)
    .filter((id): id is string => Boolean(id));

  const extraVoiceMediaIds: string[] = [];
  for (const r of expired) {
    if (Array.isArray(r.teacher_feedback_notes)) {
      for (const note of r.teacher_feedback_notes) {
        if (note && typeof note === "object" && !Array.isArray(note)) {
          const voiceId = (note as Record<string, unknown>).voiceMediaId;
          if (typeof voiceId === "string" && voiceId.length > 0) {
            extraVoiceMediaIds.push(voiceId);
          }
        }
      }
    }
  }

  const allMediaIds = Array.from(new Set([...mediaIds, ...extraVoiceMediaIds]));
  const nowIso = new Date(nowMs).toISOString();

  if (allMediaIds.length > 0) {
    const { data: assets } = await admin
      .from("media_assets")
      .select("id, bucket, storage_path")
      .in("id", allMediaIds);

    const paths = (assets ?? [])
      .filter((a) => a.bucket === "recitations" && Boolean(a.storage_path))
      .map((a) => a.storage_path);
    if (paths.length > 0) {
      await admin.storage.from("recitations").remove(paths);
    }

    await admin
      .from("media_assets")
      .update({ deleted_at: nowIso })
      .in("id", allMediaIds);
  }

  // Strip voiceMediaId/voiceMediaPath from voice notes while retaining all written notes, grades, and teacher feedback
  for (const r of expired) {
    const notes = Array.isArray(r.teacher_feedback_notes)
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

    await admin
      .from("recitation_submissions")
      .update({
        audio_media_id: null,
        audio_deleted_at: nowIso,
        teacher_feedback_notes: notes as import("@/lib/supabase/types").Json,
      })
      .eq("id", r.id);
  }

  await writeAuditLog({
    actorId: null,
    impersonatorId: null,
    action: "cron_purge_expired_recitation_audio",
    entityType: "recitation_submissions",
    entityId: null,
    beforeData: {
      reviewed_days: reviewedDays,
      unreviewed_days: unreviewedDays,
      scanned_count: rows.length,
    },
    afterData: {
      purged_count: expired.length,
      submission_ids: expired.map((r) => r.id),
      retained_grades_and_notes: true,
    },
  });

  return {
    scannedCount: rows.length,
    purgedCount: expired.length,
    reviewedDays,
    unreviewedDays,
  };
}

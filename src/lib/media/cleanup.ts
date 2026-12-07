import "server-only";

import crypto from "node:crypto";
import { writeAuditLog } from "@/lib/audit";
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

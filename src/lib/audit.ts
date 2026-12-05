import "server-only";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";

export interface WriteAuditLogInput {
  actorId: string | null;
  impersonatorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeData?: Json | null;
  afterData?: Json | null;
}

function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  return createHash("sha256").update(ip).digest("hex").slice(0, 32);
}

/**
 * Appends an immutable entry to `public.audit_log` via the Service Role client.
 * Captures hashed client IP and User-Agent automatically when called in a request context.
 */
export async function writeAuditLog(input: WriteAuditLogInput): Promise<void> {
  const admin = createSupabaseAdminClient();

  let ipHash: string | null = null;
  let userAgent: string | null = null;

  try {
    const reqHeaders = await headers();
    const forwardedFor = reqHeaders.get("x-forwarded-for");
    const ip =
      forwardedFor?.split(",")[0]?.trim() ?? reqHeaders.get("x-real-ip");
    ipHash = hashIp(ip);
    userAgent = reqHeaders.get("user-agent")?.slice(0, 250) ?? null;
  } catch {
    // Outside request context (e.g. CLI scripts)
  }

  const { error } = await admin.from("audit_log").insert({
    actor_id: input.actorId,
    impersonator_id: input.impersonatorId ?? null,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    before_data: input.beforeData ?? null,
    after_data: input.afterData ?? null,
    ip_hash: ipHash,
    user_agent: userAgent,
  });

  if (error) {
    throw new Error(`Failed writing audit_log: ${error.message}`);
  }
}

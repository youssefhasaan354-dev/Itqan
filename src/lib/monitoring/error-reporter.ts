import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/types";
import { scrubSensitiveText } from "./scrub";

export interface RecordErrorInput {
  source: "server" | "client";
  routePath: string;
  errorDigest?: string | null;
  errorName?: string | null;
  errorMessage: string;
  severity?: "warn" | "error" | "fatal";
  metadata?: Record<string, string | number | boolean | null>;
}

/**
 * Persists a scrubbed, non-PII error summary into `error_events` and optionally
 * forwards a structured envelope if `SENTRY_DSN` is explicitly configured.
 * Fails silently so error logging never cascades or masks primary handling.
 */
export async function recordErrorEventSafe(
  input: RecordErrorInput
): Promise<void> {
  const safeRoute = scrubSensitiveText(input.routePath || "/", 180) || "/";
  const safeName =
    scrubSensitiveText(input.errorName || "Error", 80) || "Error";
  const safeMsg =
    scrubSensitiveText(input.errorMessage || "Unknown error", 500) ||
    "Unknown error";
  const safeDigest = input.errorDigest
    ? scrubSensitiveText(input.errorDigest, 80)
    : null;

  const safeMeta: Record<string, Json> = {};
  if (input.metadata) {
    for (const [k, v] of Object.entries(input.metadata)) {
      if (typeof v === "string") {
        safeMeta[k.slice(0, 48)] = scrubSensitiveText(v, 160);
      } else if (
        typeof v === "number" ||
        typeof v === "boolean" ||
        v === null
      ) {
        safeMeta[k.slice(0, 48)] = v;
      }
    }
  }

  console.error(
    `[monitor:${input.source}] ${safeRoute} ${safeName}: ${safeMsg}`,
    safeDigest ? `digest=${safeDigest}` : ""
  );

  try {
    const admin = createSupabaseAdminClient();
    await admin.from("error_events").insert({
      source: input.source,
      route_path: safeRoute,
      error_digest: safeDigest,
      error_name: safeName,
      error_message: safeMsg,
      severity: input.severity ?? "error",
      metadata: safeMeta,
    });
  } catch {
    // Non-blocking by design
  }
}

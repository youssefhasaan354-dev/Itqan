import "server-only";

import { getServerEnv } from "@/config/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
}

/**
 * Sliding-window rate limiter using Upstash Redis when configured,
 * falling back to Postgres `public.check_rate_limit` RPC.
 * Fails closed (`allowed: false`) if verification errors or returns empty.
 */
export async function consumeRateLimit(params: {
  bucketKey: string;
  limit: number;
  windowSeconds: number;
}): Promise<RateLimitResult> {
  const env = getServerEnv();

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      const base = env.UPSTASH_REDIS_REST_URL.replace(/\/+$/, "");
      const headers = {
        Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`,
        "Content-Type": "application/json",
      };
      const key = `rl:${params.bucketKey}`;
      const res = await fetch(`${base}/pipeline`, {
        method: "POST",
        headers,
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, String(params.windowSeconds), "NX"],
        ]),
        cache: "no-store",
      });

      if (res.ok) {
        const json = (await res.json()) as Array<{ result?: number }>;
        const count = Number(json[0]?.result ?? 1);
        return {
          allowed: count <= params.limit,
          remaining: Math.max(0, params.limit - count),
        };
      }
    } catch {
      // Fall through to Postgres RPC on Upstash transport failure
    }
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.rpc("check_rate_limit", {
      p_bucket_key: params.bucketKey,
      p_limit: params.limit,
      p_window_seconds: params.windowSeconds,
    });

    if (error || !data || data.length === 0) {
      return { allowed: false, remaining: 0 };
    }

    const row = data[0];
    return {
      allowed: Boolean(row?.allowed),
      remaining: Number(row?.remaining ?? 0),
    };
  } catch {
    return { allowed: false, remaining: 0 };
  }
}

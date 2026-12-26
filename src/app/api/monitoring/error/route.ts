import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { recordErrorEventSafe } from "@/lib/monitoring/error-reporter";
import { consumeRateLimit } from "@/lib/security/rate-limit";

const clientErrorSchema = z.object({
  routePath: z.string().trim().min(1).max(200),
  errorName: z.string().trim().min(1).max(80).optional(),
  errorMessage: z.string().trim().min(1).max(600),
  digest: z.string().trim().max(80).optional(),
  severity: z.enum(["warn", "error", "fatal"]).optional(),
});

export async function POST(req: Request) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const parsed = clientErrorSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  const ua = req.headers.get("user-agent") ?? "";
  const identity = forwarded || realIp || ua.slice(0, 80) || "anon";
  const bucketSuffix = crypto
    .createHash("sha256")
    .update(identity)
    .digest("hex")
    .slice(0, 20);

  const rl = await consumeRateLimit({
    bucketKey: `client-error:${bucketSuffix}`,
    limit: 20,
    windowSeconds: 600,
  });

  if (!rl.allowed) {
    return NextResponse.json({ ok: false }, { status: 429 });
  }

  await recordErrorEventSafe({
    source: "client",
    routePath: parsed.data.routePath,
    errorDigest: parsed.data.digest ?? null,
    errorName: parsed.data.errorName ?? "ClientBoundaryError",
    errorMessage: parsed.data.errorMessage,
    severity: parsed.data.severity ?? "error",
  });

  return NextResponse.json({ ok: true }, { status: 202 });
}

import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isOnlinePaymentsEnabled } from "@/config/site";
import { applyVerifiedOrderTransition } from "@/lib/payments/order-service";
import { isMockPaymentRuntimeAllowed } from "@/lib/payments/mock-guard";
import { getPaymentProvider } from "@/lib/payments/registry";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export async function POST(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "النظام في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const siteConfig = await getSiteConfig();
  if (!isOnlinePaymentsEnabled(siteConfig)) {
    return NextResponse.json(
      { error: "بوابات الدفع الإلكتروني معطّلة حالياً." },
      { status: 404 }
    );
  }
  const { provider: providerParam } = await context.params;
  const providerId = providerParam.trim().toLowerCase();
  if (
    providerId !== "mock" &&
    providerId !== "paymob" &&
    providerId !== "stripe"
  ) {
    return NextResponse.json(
      { error: "مزوّد الدفع غير مدعوم لهذا المسار." },
      { status: 400 }
    );
  }

  const admin = createSupabaseAdminClient();
  if (providerId === "mock" && !(await isMockPaymentRuntimeAllowed(admin))) {
    return NextResponse.json(
      { error: "بوابة المحاكاة معطّلة في بيئة الإنتاج." },
      { status: 403 }
    );
  }

  const forwarded = request.headers.get("x-forwarded-for") ?? "unknown";
  const ipHash = crypto
    .createHash("sha256")
    .update(forwarded)
    .digest("hex")
    .slice(0, 16);

  const rl = await consumeRateLimit({
    bucketKey: `webhook:${providerId}:${ipHash}`,
    limit: 120,
    windowSeconds: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز حد طلبات Webhook المسموح." },
      { status: 429 }
    );
  }

  const rawBody = await request.text();
  const headersObj: Record<string, string | undefined> = {};
  request.headers.forEach((val, key) => {
    headersObj[key.toLowerCase()] = val;
  });

  const provider = getPaymentProvider(providerId);
  const verified = await provider.verifyWebhook({
    rawBody,
    headers: headersObj,
  });

  if (!verified.ok) {
    return NextResponse.json(
      { error: verified.error },
      { status: verified.statusCode }
    );
  }

  const payloadHash = crypto.createHash("sha256").update(rawBody).digest("hex");

  const { error: idempErr } = await admin.from("webhook_events").insert({
    provider: providerId,
    event_id: verified.event.eventId,
    payload_hash: payloadHash,
  });

  if (idempErr) {
    if (idempErr.code === "23505") {
      return NextResponse.json(
        { received: true, duplicate: true },
        { status: 200 }
      );
    }
    return NextResponse.json(
      { error: "تعذر تسجيل حدث Webhook في القاعدة." },
      { status: 500 }
    );
  }

  const transition = provider.handleEvent(verified.event);
  const result = await applyVerifiedOrderTransition({
    orderId: transition.orderId,
    targetOrderStatus: transition.targetOrderStatus,
    targetPaymentStatus: transition.targetPaymentStatus,
    refundedCents: transition.refundedCents,
    reason: transition.reason,
    actorId: null,
    providerPaymentId: transition.providerPaymentId,
    rawWebhookPayload: transition.rawPayload,
    auditAction: `webhook_${providerId}_${verified.event.eventType}`,
  });

  if (!result.ok) {
    if (result.conflict) {
      // Out-of-order / already-terminal transition safely ignored after recording idempotency
      return NextResponse.json(
        { received: true, ignored: true, reason: result.error },
        { status: 200 }
      );
    }
    return NextResponse.json({ error: result.error }, { status: 404 });
  }

  return NextResponse.json(
    {
      received: true,
      fromStatus: result.fromStatus,
      toStatus: result.toStatus,
      enrollmentGranted: result.enrollmentGranted,
    },
    { status: 200 }
  );
}

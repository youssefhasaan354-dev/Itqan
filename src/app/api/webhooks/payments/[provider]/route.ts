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

  let resolvedOrderId = verified.event.orderId;

  if (providerId === "paymob") {
    const providerOrderId = verified.event.providerOrderId?.trim() ?? "";
    if (!providerOrderId) {
      return NextResponse.json(
        { error: "معرّف طلب Paymob الموقّع مفقود." },
        { status: 400 }
      );
    }

    // SECURITY: Resolve internal order strictly from the HMAC-signed Paymob `order.id`
    // stored at checkout in `payments.provider_order_id` — NEVER from `merchant_order_id`.
    const { data: paymentRow, error: payLookupErr } = await admin
      .from("payments")
      .select("id, order_id, amount_cents, currency, provider_order_id")
      .eq("provider", "paymob")
      .eq("provider_order_id", providerOrderId)
      .maybeSingle();

    if (payLookupErr || !paymentRow) {
      return NextResponse.json(
        { error: "لم يتم العثور على طلب مطابق لمعرّف Paymob الموقّع." },
        { status: 404 }
      );
    }

    resolvedOrderId = paymentRow.order_id;
  }

  if (!resolvedOrderId) {
    return NextResponse.json(
      { error: "تعذر تحديد الطلب المرتبط بحدث الدفع." },
      { status: 400 }
    );
  }

  // Load internal order to verify signed amount and currency before any transition or enrollment
  const { data: internalOrder, error: orderLookupErr } = await admin
    .from("orders")
    .select("id, total_cents, currency, deleted_at")
    .eq("id", resolvedOrderId)
    .is("deleted_at", null)
    .maybeSingle();

  if (orderLookupErr || !internalOrder) {
    return NextResponse.json({ error: "الطلب غير موجود." }, { status: 404 });
  }

  const eventCurrency = verified.event.currency?.trim().toUpperCase() ?? "";
  const orderCurrency = (internalOrder.currency ?? "EGP").trim().toUpperCase();

  if (providerId === "paymob") {
    if (!eventCurrency || eventCurrency !== orderCurrency) {
      return NextResponse.json(
        { error: "عملة الدفع الموقّعة لا تطابق عملة الطلب." },
        { status: 400 }
      );
    }
    if (
      verified.event.eventType !== "payment.partially_refunded" &&
      verified.event.amountCents !== internalOrder.total_cents
    ) {
      return NextResponse.json(
        { error: "مبلغ الدفع الموقّع لا يطابق قيمة الطلب المسجلة." },
        { status: 400 }
      );
    }
  } else if (
    verified.event.eventType === "payment.succeeded" &&
    verified.event.amountCents !== internalOrder.total_cents
  ) {
    return NextResponse.json(
      { error: "مبلغ الدفع لا يطابق قيمة الطلب المسجلة." },
      { status: 400 }
    );
  } else if (eventCurrency && eventCurrency !== orderCurrency) {
    return NextResponse.json(
      { error: "عملة الدفع لا تطابق عملة الطلب." },
      { status: 400 }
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

  const transition = provider.handleEvent({
    ...verified.event,
    orderId: resolvedOrderId,
  });
  const result = await applyVerifiedOrderTransition({
    orderId: resolvedOrderId,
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

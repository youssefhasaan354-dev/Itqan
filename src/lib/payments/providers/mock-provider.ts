import crypto from "node:crypto";
import { isMockPaymentEnvAllowed } from "@/lib/payments/mock-guard";
import type {
  CreateCheckoutFailure,
  CreateCheckoutInput,
  CreateCheckoutOutput,
  GetStatusInput,
  NormalizedPaymentTransition,
  PaymentProvider,
  ProviderStatusResult,
  RefundInput,
  RefundResult,
  VerifiedPaymentEvent,
  VerifyWebhookInput,
  VerifyWebhookResult,
} from "@/lib/payments/provider";

const MAX_REPLAY_AGE_MS = 5 * 60 * 1000; // 5 minutes

export function resolveMockWebhookSecret(): string {
  const explicit = process.env.MOCK_WEBHOOK_SECRET?.trim();
  if (explicit) return explicit;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (serviceKey) {
    return crypto
      .createHmac("sha256", serviceKey)
      .update("itqan-mock-webhook-key-v1")
      .digest("hex");
  }
  return "itqan-dev-mock-webhook-secret-local-only";
}

export function signMockWebhookPayload(
  rawBody: string,
  timestampSec: number,
  secret = resolveMockWebhookSecret()
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(`${timestampSec}.${rawBody}`)
    .digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a.trim().toLowerCase(), "utf8");
  const bufB = Buffer.from(b.trim().toLowerCase(), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export class MockPaymentProvider implements PaymentProvider {
  readonly id = "mock" as const;
  readonly labelAr = "بوابة الدفع التجريبية (Mock)";

  isConfigured(): boolean {
    return isMockPaymentEnvAllowed();
  }

  async createCheckout(
    input: CreateCheckoutInput
  ): Promise<CreateCheckoutOutput | CreateCheckoutFailure> {
    const providerPaymentId = `mock_pay_${input.orderNumber}_${input.idempotencyKey.slice(0, 8)}`;
    const outcome = input.simulationOutcome ?? "pending";

    if (outcome === "success") {
      return {
        ok: true,
        providerPaymentId,
        initialOrderStatus: "paid",
        initialPaymentStatus: "succeeded",
        requiresReceipt: false,
      };
    }

    if (outcome === "failure") {
      return {
        ok: true,
        providerPaymentId,
        initialOrderStatus: "failed",
        initialPaymentStatus: "failed",
        requiresReceipt: false,
      };
    }

    return {
      ok: true,
      providerPaymentId,
      initialOrderStatus: "pending",
      initialPaymentStatus: "initiated",
      requiresReceipt: false,
    };
  }

  async verifyWebhook(input: VerifyWebhookInput): Promise<VerifyWebhookResult> {
    if (!isMockPaymentEnvAllowed()) {
      return {
        ok: false,
        statusCode: 403,
        error: "بوابة المحاكاة معطّلة نهائياً في بيئة الإنتاج.",
      };
    }

    const normalizedHeaders: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(input.headers)) {
      normalizedHeaders[k.toLowerCase()] = v;
    }

    const signature = normalizedHeaders["x-itqan-signature"] ?? "";
    const timestampHeader = normalizedHeaders["x-itqan-timestamp"] ?? "";
    const timestampSec = Number.parseInt(timestampHeader, 10);

    if (!signature || !Number.isFinite(timestampSec)) {
      return {
        ok: false,
        statusCode: 401,
        error: "توقيع Webhook أو الطابع الزمني مفقود.",
      };
    }

    const nowMs = input.nowMs ?? Date.now();
    const ageMs = Math.abs(nowMs - timestampSec * 1000);
    if (ageMs > MAX_REPLAY_AGE_MS) {
      return {
        ok: false,
        statusCode: 401,
        error: "انتهت صلاحية الطابع الزمني لطلب Webhook (حماية إعادة التشغيل).",
      };
    }

    const expected = signMockWebhookPayload(input.rawBody, timestampSec);
    if (!timingSafeHexEqual(signature, expected)) {
      return {
        ok: false,
        statusCode: 401,
        error: "توقيع Webhook غير صالح.",
      };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(input.rawBody) as Record<string, unknown>;
    } catch {
      return {
        ok: false,
        statusCode: 400,
        error: "صيغة JSON غير صالحة في حمولة Webhook.",
      };
    }

    const eventId =
      typeof parsed.eventId === "string" ? parsed.eventId.trim() : "";
    const orderId =
      typeof parsed.orderId === "string" ? parsed.orderId.trim() : "";
    const eventType = parsed.eventType;
    const validTypes = new Set([
      "payment.succeeded",
      "payment.failed",
      "payment.pending",
      "payment.refunded",
      "payment.partially_refunded",
    ]);

    if (
      !eventId ||
      !orderId ||
      typeof eventType !== "string" ||
      !validTypes.has(eventType)
    ) {
      return {
        ok: false,
        statusCode: 400,
        error: "حقول حدث Webhook غير مكتملة أو غير صالحة.",
      };
    }

    const event: VerifiedPaymentEvent = {
      eventId,
      provider: "mock",
      providerPaymentId:
        typeof parsed.providerPaymentId === "string"
          ? parsed.providerPaymentId
          : null,
      orderId,
      eventType: eventType as VerifiedPaymentEvent["eventType"],
      amountCents: Math.max(0, Math.trunc(Number(parsed.amountCents ?? 0))),
      refundedCents:
        parsed.refundedCents !== undefined
          ? Math.max(0, Math.trunc(Number(parsed.refundedCents)))
          : undefined,
      reason: typeof parsed.reason === "string" ? parsed.reason : undefined,
      rawPayload: parsed,
    };

    return { ok: true, event };
  }

  handleEvent(event: VerifiedPaymentEvent): NormalizedPaymentTransition {
    switch (event.eventType) {
      case "payment.succeeded":
        return {
          orderId: event.orderId,
          targetOrderStatus: "paid",
          targetPaymentStatus: "succeeded",
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      case "payment.failed":
        return {
          orderId: event.orderId,
          targetOrderStatus: "failed",
          targetPaymentStatus: "failed",
          reason: event.reason ?? "فشل الدفع عبر المحاكاة",
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      case "payment.pending":
        return {
          orderId: event.orderId,
          targetOrderStatus: "pending",
          targetPaymentStatus: "initiated",
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      case "payment.partially_refunded":
        return {
          orderId: event.orderId,
          targetOrderStatus: "partially_refunded",
          targetPaymentStatus: "partially_refunded",
          refundedCents: event.refundedCents,
          reason: event.reason ?? "استرداد جزئي",
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      case "payment.refunded":
        return {
          orderId: event.orderId,
          targetOrderStatus: "refunded",
          targetPaymentStatus: "refunded",
          refundedCents: event.refundedCents ?? event.amountCents,
          reason: event.reason ?? "استرداد كامل",
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
    }
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    const amount = Math.trunc(input.refundAmountCents);
    if (amount <= 0) {
      return { ok: false, error: "مبلغ الاسترداد يجب أن يكون أكبر من صفر." };
    }
    const nextTotalRefunded = input.alreadyRefundedCents + amount;
    if (nextTotalRefunded > input.totalAmountCents) {
      return {
        ok: false,
        error: "مبلغ الاسترداد يتجاوز قيمة الطلب المدفوعة.",
      };
    }
    const isFull = nextTotalRefunded === input.totalAmountCents;
    return {
      ok: true,
      nextOrderStatus: isFull ? "refunded" : "partially_refunded",
      nextPaymentStatus: isFull ? "refunded" : "partially_refunded",
      newRefundedCents: nextTotalRefunded,
    };
  }

  async getStatus(input: GetStatusInput): Promise<ProviderStatusResult> {
    return {
      ok: true,
      orderStatus: input.currentOrderStatus,
      paymentStatus: input.currentPaymentStatus,
      providerPaymentId: input.providerPaymentId,
    };
  }
}

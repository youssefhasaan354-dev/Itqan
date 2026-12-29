import crypto from "node:crypto";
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

/**
 * Pure Paymob Egypt Accept HMAC SHA-512 verification using Paymob's documented
 * 20-field exact concatenation order (never hashes raw JSON directly).
 */
export function computePaymobHmacSha512(
  payloadData: Record<string, unknown>,
  hmacSecret: string
): string {
  const obj = (
    payloadData.obj && typeof payloadData.obj === "object"
      ? payloadData.obj
      : payloadData
  ) as Record<string, unknown>;

  const orderObj =
    obj.order && typeof obj.order === "object"
      ? (obj.order as Record<string, unknown>)
      : null;
  const sourceObj =
    obj.source_data && typeof obj.source_data === "object"
      ? (obj.source_data as Record<string, unknown>)
      : null;

  const fields: unknown[] = [
    obj.amount_cents,
    obj.created_at,
    obj.currency,
    obj.error_occured,
    obj.has_parent_transaction,
    obj.id,
    obj.integration_id,
    obj.is_3d_secure,
    obj.is_auth,
    obj.is_capture,
    obj.is_refunded,
    obj.is_standalone_payment,
    obj.is_voided,
    orderObj ? orderObj.id : obj.order_id,
    obj.owner,
    obj.pending,
    sourceObj ? sourceObj.pan : obj.source_data_pan,
    sourceObj ? sourceObj.sub_type : obj.source_data_sub_type,
    sourceObj ? sourceObj.type : obj.source_data_type,
    obj.success,
  ];

  const concatenated = fields
    .map((f) => {
      if (typeof f === "boolean") return f ? "true" : "false";
      if (f === null || f === undefined) return "";
      return String(f);
    })
    .join("");

  return crypto
    .createHmac("sha512", hmacSecret)
    .update(concatenated)
    .digest("hex");
}

function timingSafeHexEqual(a: string, b: string): boolean {
  const cleanA = a.trim().toLowerCase();
  const cleanB = b.trim().toLowerCase();
  if (cleanA.length === 0 || cleanA.length !== cleanB.length) return false;
  if (!/^[0-9a-f]+$/.test(cleanA) || !/^[0-9a-f]+$/.test(cleanB)) return false;
  return crypto.timingSafeEqual(
    Buffer.from(cleanA, "hex"),
    Buffer.from(cleanB, "hex")
  );
}

/**
 * Paymob Egypt sandbox-ready PaymentProvider implementation.
 * - Server-side price calculation only (input.amountCents is computed by server DB lookup).
 * - Never stores or touches raw card numbers/CVVs (hosted iframe redirect only).
 * - Strict HMAC SHA-512 verification on webhooks.
 * - Kept dormant behind `online_payments_enabled = false`.
 */
export class PaymobSandboxProvider implements PaymentProvider {
  readonly id = "paymob" as const;
  readonly labelAr = "Paymob (مصر)";

  private getConfig() {
    return {
      apiKey: process.env.PAYMOB_API_KEY ?? "",
      integrationId: process.env.PAYMOB_INTEGRATION_ID ?? "",
      iframeId: process.env.PAYMOB_IFRAME_ID ?? "",
      hmacSecret: process.env.PAYMOB_HMAC_SECRET ?? "",
      baseUrl: (
        process.env.PAYMOB_BASE_URL ?? "https://accept.paymob.com"
      ).replace(/\/+$/, ""),
    };
  }

  isConfigured(): boolean {
    const cfg = this.getConfig();
    return Boolean(
      cfg.apiKey && cfg.integrationId && cfg.iframeId && cfg.hmacSecret
    );
  }

  async createCheckout(
    input: CreateCheckoutInput
  ): Promise<CreateCheckoutOutput | CreateCheckoutFailure> {
    if (!this.isConfigured()) {
      return {
        ok: false,
        error:
          "بوابة Paymob غير مهيأة بعد؛ يُرجى ضبط متغيرات البيئة (راجع docs/PAYMENTS.md).",
      };
    }

    const cfg = this.getConfig();
    try {
      // 1) Auth token
      const authRes = await fetch(`${cfg.baseUrl}/api/auth/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: cfg.apiKey }),
        cache: "no-store",
      });
      if (!authRes.ok) {
        return { ok: false, error: "تعذر المصادقة مع خادم Paymob." };
      }
      const authJson = (await authRes.json()) as { token?: string };
      if (!authJson.token) {
        return { ok: false, error: "لم يُرجع Paymob رمز مصادقة صالحاً." };
      }

      // 2) Order registration (server-calculated integer minor units ONLY)
      const orderRes = await fetch(`${cfg.baseUrl}/api/ecommerce/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auth_token: authJson.token,
          delivery_needed: "false",
          amount_cents: String(Math.max(0, Math.trunc(input.amountCents))),
          currency: input.currency || "EGP",
          merchant_order_id: input.orderId,
          items: [],
        }),
        cache: "no-store",
      });
      if (!orderRes.ok) {
        return { ok: false, error: "تعذر تسجيل الطلب لدى Paymob." };
      }
      const orderJson = (await orderRes.json()) as { id?: number | string };
      if (!orderJson.id) {
        return { ok: false, error: "معرّف طلب Paymob غير موجود." };
      }

      // 3) Payment key request (hosted iframe; no card data touches our server)
      const keyRes = await fetch(`${cfg.baseUrl}/api/acceptance/payment_keys`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          auth_token: authJson.token,
          amount_cents: String(Math.max(0, Math.trunc(input.amountCents))),
          expiration: 1800,
          order_id: orderJson.id,
          currency: input.currency || "EGP",
          integration_id: Number(cfg.integrationId),
          billing_data: {
            first_name: "Student",
            last_name: "Athar",
            email: "student@athar.local",
            phone_number: "+201000000000",
            apartment: "NA",
            floor: "NA",
            street: "NA",
            building: "NA",
            shipping_method: "NA",
            postal_code: "NA",
            city: "Cairo",
            country: "EG",
            state: "Cairo",
          },
        }),
        cache: "no-store",
      });
      if (!keyRes.ok) {
        return { ok: false, error: "تعذر إنشاء مفتاح الدفع لدى Paymob." };
      }
      const keyJson = (await keyRes.json()) as { token?: string };
      if (!keyJson.token) {
        return { ok: false, error: "مفتاح الدفع غير صالح." };
      }

      const redirectUrl = `${cfg.baseUrl}/api/acceptance/iframes/${encodeURIComponent(cfg.iframeId)}?payment_token=${encodeURIComponent(keyJson.token)}`;

      return {
        ok: true,
        providerOrderId: String(orderJson.id),
        providerPaymentId: "",
        initialOrderStatus: "pending",
        initialPaymentStatus: "initiated",
        redirectUrl,
        requiresReceipt: false,
      };
    } catch {
      return { ok: false, error: "تعذر الاتصال ببوابة Paymob مؤقتاً." };
    }
  }

  async verifyWebhook(input: VerifyWebhookInput): Promise<VerifyWebhookResult> {
    const cfg = this.getConfig();
    if (!cfg.hmacSecret) {
      return {
        ok: false,
        statusCode: 401,
        error: "مفتاح PAYMOB_HMAC_SECRET غير مضبوط.",
      };
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(input.rawBody) as Record<string, unknown>;
    } catch {
      return { ok: false, statusCode: 400, error: "جسم JSON غير صالح." };
    }

    const receivedHmac =
      input.headers["x-paymob-hmac"] ??
      input.headers["hmac"] ??
      (typeof parsed.hmac === "string" ? parsed.hmac : "");

    if (!receivedHmac) {
      return {
        ok: false,
        statusCode: 401,
        error: "توقيع Paymob HMAC مفقود.",
      };
    }

    const expected = computePaymobHmacSha512(parsed, cfg.hmacSecret);
    if (!timingSafeHexEqual(expected, receivedHmac)) {
      return {
        ok: false,
        statusCode: 401,
        error: "توقيع Paymob HMAC غير مطابق.",
      };
    }

    const obj = (
      parsed.obj && typeof parsed.obj === "object" ? parsed.obj : parsed
    ) as Record<string, unknown>;
    const orderObj = (
      obj.order && typeof obj.order === "object" ? obj.order : {}
    ) as Record<string, unknown>;

    // SECURITY: NEVER trust `order.merchant_order_id` — it is NOT covered by Paymob's
    // 20-field HMAC SHA-512 signature. Identify orders strictly by the HMAC-signed `order.id`.
    const signedOrderIdRaw = orderObj.id ?? obj.order_id;
    const providerOrderId =
      signedOrderIdRaw !== undefined &&
      signedOrderIdRaw !== null &&
      String(signedOrderIdRaw).trim() !== ""
        ? String(signedOrderIdRaw).trim()
        : "";

    if (!providerOrderId) {
      return {
        ok: false,
        statusCode: 400,
        error: "معرّف طلب Paymob الموقّع (order.id) مفقود.",
      };
    }

    const txId =
      obj.id !== undefined && obj.id !== null ? String(obj.id).trim() : "";
    const rawAmount = Number(obj.amount_cents);
    if (!Number.isFinite(rawAmount) || rawAmount < 0) {
      return {
        ok: false,
        statusCode: 400,
        error: "قيمة المبلغ الموقّعة (amount_cents) غير صالحة.",
      };
    }
    const amountCents = Math.trunc(rawAmount);
    const currency =
      typeof obj.currency === "string" && obj.currency.trim() !== ""
        ? obj.currency.trim().toUpperCase()
        : "";
    if (!currency) {
      return {
        ok: false,
        statusCode: 400,
        error: "العملة الموقّعة (currency) مفقودة.",
      };
    }

    const isRefunded = obj.is_refunded === true || obj.is_refunded === "true";
    const isVoided = obj.is_voided === true || obj.is_voided === "true";
    const isPending = obj.pending === true || obj.pending === "true";
    const isSuccess = obj.success === true || obj.success === "true";

    const eventType: VerifiedPaymentEvent["eventType"] =
      isRefunded || isVoided
        ? "payment.refunded"
        : isPending
          ? "payment.pending"
          : isSuccess
            ? "payment.succeeded"
            : "payment.failed";

    return {
      ok: true,
      event: {
        eventId: `paymob:${txId || providerOrderId}:${eventType}`,
        provider: "paymob",
        providerOrderId,
        providerPaymentId: txId || null,
        // Intentionally empty — webhook route resolves the internal order ONLY
        // via `payments.provider_order_id = providerOrderId`.
        orderId: "",
        eventType,
        amountCents,
        currency,
        refundedCents: isRefunded ? amountCents : undefined,
        rawPayload: parsed,
      },
    };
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
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      case "payment.refunded":
        return {
          orderId: event.orderId,
          targetOrderStatus: "refunded",
          targetPaymentStatus: "refunded",
          refundedCents: event.refundedCents ?? event.amountCents,
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      case "payment.partially_refunded":
        return {
          orderId: event.orderId,
          targetOrderStatus: "partially_refunded",
          targetPaymentStatus: "partially_refunded",
          refundedCents: event.refundedCents,
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
      default:
        return {
          orderId: event.orderId,
          targetOrderStatus: "pending",
          targetPaymentStatus: "initiated",
          providerPaymentId: event.providerPaymentId,
          rawPayload: event.rawPayload,
        };
    }
  }

  async refund(input: RefundInput): Promise<RefundResult> {
    if (!this.isConfigured() || !input.providerPaymentId) {
      return {
        ok: false,
        error: "الاسترداد عبر Paymob يتطلب تفعيل المفاتيح ومعرّف المعاملة.",
      };
    }
    const cfg = this.getConfig();
    const newRefunded = input.alreadyRefundedCents + input.refundAmountCents;
    if (newRefunded > input.totalAmountCents) {
      return { ok: false, error: "مبلغ الاسترداد يتجاوز إجمالي الطلب." };
    }

    try {
      const authRes = await fetch(`${cfg.baseUrl}/api/auth/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: cfg.apiKey }),
        cache: "no-store",
      });
      if (!authRes.ok) return { ok: false, error: "فشل مصادقة الاسترداد." };
      const authJson = (await authRes.json()) as { token?: string };

      const refRes = await fetch(
        `${cfg.baseUrl}/api/acceptance/void_refund/refund`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            auth_token: authJson.token,
            transaction_id: input.providerPaymentId,
            amount_cents: Math.trunc(input.refundAmountCents),
          }),
          cache: "no-store",
        }
      );
      if (!refRes.ok) {
        return { ok: false, error: "رفض Paymob طلب الاسترداد." };
      }

      const full = newRefunded >= input.totalAmountCents;
      return {
        ok: true,
        nextOrderStatus: full ? "refunded" : "partially_refunded",
        nextPaymentStatus: full ? "refunded" : "partially_refunded",
        newRefundedCents: newRefunded,
      };
    } catch {
      return { ok: false, error: "تعذر الاتصال بـ Paymob للاسترداد." };
    }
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

import { describe, expect, it } from "vitest";
import { CalculationMethod, Coordinates, PrayerTimes } from "adhan";
import {
  computePaymobHmacSha512,
  PaymobSandboxProvider,
} from "@/lib/payments/providers/paymob-provider";

describe("Stage 5B Paymob Egypt HMAC SHA-512 & Stage 4 adhan prayer times", () => {
  it("verifies valid Paymob webhook HMAC and rejects tampered payloads", async () => {
    const secret = "test-paymob-hmac-secret-12345";
    process.env.PAYMOB_HMAC_SECRET = secret;

    const payload = {
      obj: {
        id: 987654,
        pending: false,
        amount_cents: 25000,
        success: true,
        is_auth: false,
        is_capture: false,
        is_standalone_payment: true,
        is_voided: false,
        is_refunded: false,
        is_3d_secure: true,
        integration_id: 12345,
        error_occured: false,
        has_parent_transaction: false,
        owner: 111,
        created_at: "2026-12-27T12:00:00.000000",
        currency: "EGP",
        order: { id: 555666, merchant_order_id: "order-uuid-1" },
        source_data: { type: "card", pan: "2346", sub_type: "MasterCard" },
      },
    };

    const validHmac = computePaymobHmacSha512(payload, secret);
    const provider = new PaymobSandboxProvider();

    const okRes = await provider.verifyWebhook({
      rawBody: JSON.stringify(payload),
      headers: { "x-paymob-hmac": validHmac },
    });
    expect(okRes.ok).toBe(true);
    if (okRes.ok) {
      expect(okRes.event.eventType).toBe("payment.succeeded");
      // Strictly resolved from signed order.id, NEVER merchant_order_id
      expect(okRes.event.providerOrderId).toBe("555666");
      expect(okRes.event.providerPaymentId).toBe("987654");
      expect(okRes.event.orderId).toBe("");
      expect(okRes.event.amountCents).toBe(25000);
      expect(okRes.event.currency).toBe("EGP");
    }

    // Swapping unsigned merchant_order_id keeps valid HMAC, but verified event MUST
    // ignore merchant_order_id completely and keep only the signed order.id.
    const swappedMerchant = {
      obj: {
        ...payload.obj,
        order: { id: 555666, merchant_order_id: "victim-order-uuid" },
      },
    };
    const swappedRes = await provider.verifyWebhook({
      rawBody: JSON.stringify(swappedMerchant),
      headers: { "x-paymob-hmac": validHmac },
    });
    expect(swappedRes.ok).toBe(true);
    if (swappedRes.ok) {
      expect(swappedRes.event.providerOrderId).toBe("555666");
      expect(swappedRes.event.orderId).toBe("");
    }

    // Missing signed order.id must be rejected even if merchant_order_id exists
    const noSignedOrderPayload = {
      obj: {
        ...payload.obj,
        order: { merchant_order_id: "order-uuid-1" },
      },
    };
    const noSignedOrderHmac = computePaymobHmacSha512(
      noSignedOrderPayload,
      secret
    );
    const noSignedOrderRes = await provider.verifyWebhook({
      rawBody: JSON.stringify(noSignedOrderPayload),
      headers: { "x-paymob-hmac": noSignedOrderHmac },
    });
    expect(noSignedOrderRes.ok).toBe(false);
    if (!noSignedOrderRes.ok) {
      expect(noSignedOrderRes.statusCode).toBe(400);
    }

    // Tamper amount_cents — must fail with 401!
    const tampered = {
      obj: { ...payload.obj, amount_cents: 1 },
    };
    const badRes = await provider.verifyWebhook({
      rawBody: JSON.stringify(tampered),
      headers: { "x-paymob-hmac": validHmac },
    });
    expect(badRes.ok).toBe(false);
    if (!badRes.ok) {
      expect(badRes.statusCode).toBe(401);
    }

    // Missing HMAC header — must fail with 401!
    const missingRes = await provider.verifyWebhook({
      rawBody: JSON.stringify(payload),
      headers: {},
    });
    expect(missingRes.ok).toBe(false);
  });

  it("computes Cairo prayer times locally using Egyptian General Authority method", () => {
    const coords = new Coordinates(30.0444, 31.2357);
    const params = CalculationMethod.Egyptian();
    const pt = new PrayerTimes(
      coords,
      new Date("2026-12-27T08:00:00Z"),
      params
    );
    expect(pt.fajr.getTime()).toBeLessThan(pt.sunrise.getTime());
    expect(pt.sunrise.getTime()).toBeLessThan(pt.dhuhr.getTime());
    expect(pt.dhuhr.getTime()).toBeLessThan(pt.asr.getTime());
    expect(pt.asr.getTime()).toBeLessThan(pt.maghrib.getTime());
    expect(pt.maghrib.getTime()).toBeLessThan(pt.isha.getTime());
  });
});

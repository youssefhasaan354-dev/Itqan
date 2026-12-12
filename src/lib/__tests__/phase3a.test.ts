import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ManualPaymentProvider } from "@/lib/payments/providers/manual-provider";
import {
  MockPaymentProvider,
  signMockWebhookPayload,
} from "@/lib/payments/providers/mock-provider";
import {
  PaymobStubProvider,
  StripeStubProvider,
} from "@/lib/payments/providers/external-stubs";
import { getPaymentProvider } from "@/lib/payments/registry";
import {
  assertOrderTransition,
  canTransitionOrderStatus,
  computeServerOrderTotals,
  validateCouponForCourse,
} from "@/lib/payments/state-machine";

describe("Order state machine & server pricing", () => {
  it("enforces explicit allowed transitions and blocks invalid/terminal transitions", () => {
    expect(canTransitionOrderStatus("created", "pending")).toBe(true);
    expect(canTransitionOrderStatus("pending", "pending_review")).toBe(true);
    expect(canTransitionOrderStatus("pending_review", "paid")).toBe(true);
    expect(canTransitionOrderStatus("paid", "partially_refunded")).toBe(true);
    expect(canTransitionOrderStatus("partially_refunded", "refunded")).toBe(
      true
    );

    // Invalid regressions & terminal transitions must fail
    expect(assertOrderTransition("paid", "failed").ok).toBe(false);
    expect(assertOrderTransition("paid", "pending").ok).toBe(false);
    expect(assertOrderTransition("cancelled", "paid").ok).toBe(false);
    expect(assertOrderTransition("refunded", "paid").ok).toBe(false);
  });

  it("computes integer minor-unit totals and enforces coupon constraints", () => {
    expect(
      computeServerOrderTotals({
        priceCents: 25000,
        coupon: { discount_type: "percent", discount_value: 15 },
      })
    ).toEqual({
      subtotalCents: 25000,
      discountCents: 3750,
      totalCents: 21250,
    });

    // Fixed discount greater than price clamps to 0 without negative values
    expect(
      computeServerOrderTotals({
        priceCents: 10000,
        coupon: { discount_type: "fixed", discount_value: 25000 },
      })
    ).toEqual({
      subtotalCents: 10000,
      discountCents: 10000,
      totalCents: 0,
    });

    const baseCoupon = {
      id: "cpn-1",
      code: "QURAN10",
      discount_type: "percent" as const,
      discount_value: 10,
      max_uses: 5,
      used_count: 5,
      valid_from: null,
      valid_until: null,
      course_id: "course-a",
      is_active: true,
      deleted_at: null,
    };

    expect(
      validateCouponForCourse({ coupon: baseCoupon, courseId: "course-a" }).ok
    ).toBe(false);
    expect(
      validateCouponForCourse({
        coupon: { ...baseCoupon, used_count: 1 },
        courseId: "course-b",
      }).ok
    ).toBe(false);
  });
});

describe("PaymentProvider adapters (Mock, Manual, Paymob/Stripe stubs)", () => {
  it("MockPaymentProvider simulates outcomes, verifies HMAC signatures, and enforces replay window", async () => {
    const provider = new MockPaymentProvider();
    expect(provider.isConfigured()).toBe(true);

    const paidCheckout = await provider.createCheckout({
      orderId: "ord-1",
      orderNumber: "ITQ-1",
      amountCents: 15000,
      currency: "EGP",
      idempotencyKey: "idem-12345678",
      methodCode: "mock_gateway",
      userId: "user-1",
      simulationOutcome: "success",
    });
    expect(paidCheckout.ok).toBe(true);
    if (paidCheckout.ok) {
      expect(paidCheckout.initialOrderStatus).toBe("paid");
    }

    const body = JSON.stringify({
      eventId: "evt-1",
      orderId: "ord-1",
      eventType: "payment.succeeded",
      amountCents: 15000,
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = signMockWebhookPayload(body, ts);

    const okRes = await provider.verifyWebhook({
      rawBody: body,
      headers: { "x-itqan-signature": sig, "x-itqan-timestamp": String(ts) },
    });
    expect(okRes.ok).toBe(true);

    // Tampered payload fails with 401
    const tampered = await provider.verifyWebhook({
      rawBody: body.replace("15000", "1"),
      headers: { "x-itqan-signature": sig, "x-itqan-timestamp": String(ts) },
    });
    expect(tampered.ok).toBe(false);

    // Replay > 5 minutes old fails with 401
    const oldTs = ts - 600;
    const oldSig = signMockWebhookPayload(body, oldTs);
    const replay = await provider.verifyWebhook({
      rawBody: body,
      headers: {
        "x-itqan-signature": oldSig,
        "x-itqan-timestamp": String(oldTs),
      },
    });
    expect(replay.ok).toBe(false);
  });

  it("ManualPaymentProvider requires receipts and Paymob/Stripe stubs remain disabled until keys exist", async () => {
    const manual = new ManualPaymentProvider();
    const res = await manual.createCheckout({
      orderId: "ord-2",
      orderNumber: "ITQ-2",
      amountCents: 20000,
      currency: "EGP",
      idempotencyKey: "idem-manual-1",
      methodCode: "vodafone_cash",
      userId: "user-1",
    });
    expect(
      res.ok && res.requiresReceipt && res.initialOrderStatus === "pending"
    ).toBe(true);

    expect(PaymobStubProvider.isConfigured()).toBe(false);
    expect(StripeStubProvider.isConfigured()).toBe(false);
    const paymobFail = await getPaymentProvider("paymob").createCheckout({
      orderId: "ord-3",
      orderNumber: "ITQ-3",
      amountCents: 10000,
      currency: "EGP",
      idempotencyKey: "idem-pm-1",
      methodCode: "paymob",
      userId: "user-1",
    });
    expect(paymobFail.ok).toBe(false);
  });
});

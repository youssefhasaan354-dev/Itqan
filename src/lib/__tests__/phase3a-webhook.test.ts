import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/config/public-env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/config/public-env")>();
  return { ...actual, isDatabaseEnvReady: () => true };
});
vi.mock("@/lib/supabase/site-settings", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/supabase/site-settings")>();
  const { DEFAULT_SITE_CONFIG } = await import("@/config/site");
  return {
    ...actual,
    getSiteConfig: async () => ({
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: {
        ...DEFAULT_SITE_CONFIG.visibilityRegistry,
        online_payments_enabled: true,
        page_orders_checkout: true,
      },
    }),
  };
});

import { computePaymobHmacSha512 } from "@/lib/payments/providers/paymob-provider";
import { signMockWebhookPayload } from "@/lib/payments/providers/mock-provider";

type OrderRow = {
  id: string;
  order_number: string;
  user_id: string;
  course_id: string | null;
  coupon_id: string | null;
  status:
    | "created"
    | "pending"
    | "pending_review"
    | "paid"
    | "failed"
    | "cancelled"
    | "refunded"
    | "partially_refunded";
  total_cents: number;
  currency: string;
  refunded_cents: number;
  refund_reason: string | null;
  refunded_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  deleted_at: string | null;
};

type PaymentRow = {
  id: string;
  order_id: string;
  provider: string;
  provider_order_id: string | null;
  provider_payment_id: string | null;
  amount_cents: number;
  currency: string;
};

const state = {
  orders: new Map<string, OrderRow>(),
  payments: new Map<string, PaymentRow>(),
  webhookEvents: new Set<string>(),
  enrollments: new Map<
    string,
    { id: string; user_id: string; course_id: string; status: string }
  >(),
  rateLimited: false,
};

vi.mock("@/lib/security/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({
    allowed: !state.rateLimited,
    remaining: state.rateLimited ? 0 : 100,
  })),
}));

vi.mock("@/lib/audit", () => ({
  writeAuditLog: vi.fn(async () => undefined),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: async (
      fnName: string,
      args: {
        p_order_id: string;
        p_target_order_status: OrderRow["status"];
        p_refunded_cents?: number | null;
        p_provider_payment_id?: string | null;
      }
    ) => {
      if (fnName !== "apply_order_transition_atomic") {
        return { data: null, error: { message: "unknown rpc" } };
      }
      const order = state.orders.get(args.p_order_id);
      if (!order || order.deleted_at) {
        return {
          data: { ok: false, conflict: false, error: "الطلب غير موجود." },
          error: null,
        };
      }
      const allowed: Record<string, string[]> = {
        created: ["pending", "pending_review", "paid", "failed", "cancelled"],
        pending: ["pending_review", "paid", "failed", "cancelled"],
        pending_review: ["paid", "failed", "cancelled"],
        paid: ["partially_refunded", "refunded"],
        partially_refunded: ["refunded"],
        failed: ["pending", "pending_review", "paid", "cancelled"],
        refunded: [],
        cancelled: [],
      };
      const fromStatus = order.status;
      if (!allowed[fromStatus]?.includes(args.p_target_order_status)) {
        return {
          data: {
            ok: false,
            conflict: true,
            error: "الانتقال غير مسموح به.",
          },
          error: null,
        };
      }
      const nextRefunded =
        args.p_refunded_cents !== undefined && args.p_refunded_cents !== null
          ? Math.min(
              order.total_cents,
              Math.max(order.refunded_cents, args.p_refunded_cents)
            )
          : args.p_target_order_status === "refunded"
            ? order.total_cents
            : order.refunded_cents;
      state.orders.set(order.id, {
        ...order,
        status: args.p_target_order_status,
        refunded_cents: nextRefunded,
      });
      if (args.p_provider_payment_id) {
        for (const [k, pRow] of state.payments.entries()) {
          if (pRow.order_id === order.id) {
            state.payments.set(k, {
              ...pRow,
              provider_payment_id: args.p_provider_payment_id,
            });
          }
        }
      }
      let enrollmentGranted = false;
      if (args.p_target_order_status === "paid" && order.course_id) {
        state.enrollments.set(`${order.user_id}:${order.course_id}`, {
          id: `enr-${state.enrollments.size + 1}`,
          user_id: order.user_id,
          course_id: order.course_id,
          status: "active",
        });
        enrollmentGranted = true;
      } else if (args.p_target_order_status === "refunded" && order.course_id) {
        const cur = state.enrollments.get(
          `${order.user_id}:${order.course_id}`
        );
        if (cur) cur.status = "revoked";
      }
      return {
        data: {
          ok: true,
          fromStatus,
          toStatus: args.p_target_order_status,
          enrollmentGranted,
        },
        error: null,
      };
    },
    from: (table: string) => {
      if (table === "site_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: { project_environment: "development" },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === "webhook_events") {
        return {
          insert: async (payload: { provider: string; event_id: string }) => {
            const key = `${payload.provider}:${payload.event_id}`;
            if (state.webhookEvents.has(key)) {
              return { error: { code: "23505", message: "duplicate key" } };
            }
            state.webhookEvents.add(key);
            return { error: null };
          },
        };
      }

      if (table === "payments") {
        let fProvider = "";
        let fProviderOrderId = "";
        return {
          select: () => ({
            eq: (c1: string, v1: string) => {
              if (c1 === "provider") fProvider = v1;
              return {
                eq: (c2: string, v2: string) => {
                  if (c2 === "provider_order_id") fProviderOrderId = v2;
                  return {
                    maybeSingle: async () => {
                      const found =
                        Array.from(state.payments.values()).find(
                          (p) =>
                            p.provider === fProvider &&
                            p.provider_order_id === fProviderOrderId
                        ) ?? null;
                      return { data: found, error: null };
                    },
                  };
                },
              };
            },
          }),
        };
      }

      if (table === "orders") {
        let filterId = "";
        return {
          select: () => ({
            eq: (_col: string, val: string) => {
              filterId = val;
              return {
                is: () => ({
                  maybeSingle: async () => ({
                    data: state.orders.get(filterId) ?? null,
                    error: null,
                  }),
                }),
              };
            },
          }),
          update: (patch: Partial<OrderRow>) => ({
            eq: async (_col: string, val: string) => {
              const cur = state.orders.get(val);
              if (cur) state.orders.set(val, { ...cur, ...patch });
              return { error: null };
            },
          }),
        };
      }

      if (table === "enrollments") {
        let fUser = "";
        let fCourse = "";
        return {
          select: () => ({
            eq: (_c1: string, v1: string) => {
              fUser = v1;
              return {
                eq: (_c2: string, v2: string) => {
                  fCourse = v2;
                  return {
                    maybeSingle: async () => ({
                      data:
                        state.enrollments.get(`${fUser}:${fCourse}`) ?? null,
                      error: null,
                    }),
                  };
                },
              };
            },
          }),
          insert: async (payload: {
            user_id: string;
            course_id: string;
            status: string;
          }) => {
            state.enrollments.set(`${payload.user_id}:${payload.course_id}`, {
              id: `enr-${state.enrollments.size + 1}`,
              user_id: payload.user_id,
              course_id: payload.course_id,
              status: payload.status,
            });
            return { error: null };
          },
          update: () => ({
            eq: () => ({
              eq: async () => ({ error: null }),
            }),
          }),
        };
      }

      return {
        update: () => ({ eq: async () => ({ error: null }) }),
        insert: async () => ({ error: null }),
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    },
  }),
}));

import { POST } from "@/app/api/webhooks/payments/[provider]/route";

function makeSignedRequest(
  payload: Record<string, unknown>,
  sigOverride?: string,
  tsOverride?: number
) {
  const rawBody = JSON.stringify(payload);
  const ts = tsOverride ?? Math.floor(Date.now() / 1000);
  const sig = sigOverride ?? signMockWebhookPayload(rawBody, ts);
  return new Request("http://localhost:3100/api/webhooks/payments/mock", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-itqan-signature": sig,
      "x-itqan-timestamp": String(ts),
    },
    body: rawBody,
  });
}

describe("Webhook endpoint (/api/webhooks/payments/[provider])", () => {
  beforeEach(() => {
    state.orders.clear();
    state.payments.clear();
    state.webhookEvents.clear();
    state.enrollments.clear();
    state.rateLimited = false;

    state.orders.set("ord-100", {
      id: "ord-100",
      order_number: "ITQ-100",
      user_id: "student-1",
      course_id: "course-1",
      coupon_id: null,
      status: "pending",
      total_cents: 15000,
      currency: "EGP",
      refunded_cents: 0,
      refund_reason: null,
      refunded_at: null,
      reviewed_by: null,
      reviewed_at: null,
      review_note: null,
      deleted_at: null,
    });
  });

  it("rejects tampered signatures with 401 and leaves order pending", async () => {
    const req = makeSignedRequest(
      {
        eventId: "evt-tampered",
        orderId: "ord-100",
        eventType: "payment.succeeded",
        amountCents: 15000,
      },
      "0".repeat(64)
    );
    const res = await POST(req, {
      params: Promise.resolve({ provider: "mock" }),
    });
    expect(res.status).toBe(401);
    expect(state.orders.get("ord-100")?.status).toBe("pending");
    expect(state.enrollments.size).toBe(0);
  });

  it("processes valid signed payment.succeeded webhook -> paid + grants enrollment, and ignores duplicate eventId", async () => {
    const payload = {
      eventId: "evt-valid-1",
      orderId: "ord-100",
      eventType: "payment.succeeded",
      amountCents: 15000,
    };

    const res1 = await POST(makeSignedRequest(payload), {
      params: Promise.resolve({ provider: "mock" }),
    });
    expect(res1.status).toBe(200);
    const json1 = (await res1.json()) as {
      toStatus: string;
      enrollmentGranted: boolean;
    };
    expect(json1.toStatus).toBe("paid");
    expect(json1.enrollmentGranted).toBe(true);
    expect(state.orders.get("ord-100")?.status).toBe("paid");
    expect(state.enrollments.get("student-1:course-1")?.status).toBe("active");

    // Duplicate delivery with same eventId -> 200 duplicate:true without double execution
    const res2 = await POST(makeSignedRequest(payload), {
      params: Promise.resolve({ provider: "mock" }),
    });
    expect(res2.status).toBe(200);
    const json2 = (await res2.json()) as { duplicate?: boolean };
    expect(json2.duplicate).toBe(true);
  });

  it("ignores out-of-order payment.failed arriving after order is already paid", async () => {
    state.orders.set("ord-100", {
      ...state.orders.get("ord-100")!,
      status: "paid",
    });

    const req = makeSignedRequest({
      eventId: "evt-stale-fail",
      orderId: "ord-100",
      eventType: "payment.failed",
      amountCents: 15000,
    });
    const res = await POST(req, {
      params: Promise.resolve({ provider: "mock" }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ignored?: boolean };
    expect(json.ignored).toBe(true);
    expect(state.orders.get("ord-100")?.status).toBe("paid");
  });

  it("enforces rate limiting (429)", async () => {
    state.rateLimited = true;
    const req = makeSignedRequest({
      eventId: "evt-rl",
      orderId: "ord-100",
      eventType: "payment.succeeded",
      amountCents: 15000,
    });
    const res = await POST(req, {
      params: Promise.resolve({ provider: "mock" }),
    });
    expect(res.status).toBe(429);
  });

  it("rejects mock webhooks with 403 in production even with a valid signature", async () => {
    const prevAppEnv = process.env.APP_ENV;
    process.env.APP_ENV = "production";
    try {
      const req = makeSignedRequest({
        eventId: "evt-prod-blocked",
        orderId: "ord-100",
        eventType: "payment.succeeded",
        amountCents: 15000,
      });
      const res = await POST(req, {
        params: Promise.resolve({ provider: "mock" }),
      });
      expect(res.status).toBe(403);
      expect(state.orders.get("ord-100")?.status).toBe("pending");
    } finally {
      if (prevAppEnv === undefined) {
        delete process.env.APP_ENV;
      } else {
        process.env.APP_ENV = prevAppEnv;
      }
    }
  });

  it("Paymob webhook: binds strictly by signed order.id, verifies amount & currency, and ignores swapped merchant_order_id", async () => {
    const prevSecret = process.env.PAYMOB_HMAC_SECRET;
    process.env.PAYMOB_HMAC_SECRET = "paymob-webhook-test-secret";

    try {
      // Two orders: cheap order (1000 cents, Paymob order 7001) & victim expensive order (50000 cents, Paymob order 7002)
      state.orders.set("ord-cheap", {
        id: "ord-cheap",
        order_number: "ITQ-CHEAP",
        user_id: "attacker",
        course_id: "course-cheap",
        coupon_id: null,
        status: "pending",
        total_cents: 1000,
        currency: "EGP",
        refunded_cents: 0,
        refund_reason: null,
        refunded_at: null,
        reviewed_by: null,
        reviewed_at: null,
        review_note: null,
        deleted_at: null,
      });
      state.orders.set("ord-victim", {
        id: "ord-victim",
        order_number: "ITQ-VICTIM",
        user_id: "victim",
        course_id: "course-expensive",
        coupon_id: null,
        status: "pending",
        total_cents: 50000,
        currency: "EGP",
        refunded_cents: 0,
        refund_reason: null,
        refunded_at: null,
        reviewed_by: null,
        reviewed_at: null,
        review_note: null,
        deleted_at: null,
      });
      state.payments.set("pay-cheap", {
        id: "pay-cheap",
        order_id: "ord-cheap",
        provider: "paymob",
        provider_order_id: "7001",
        provider_payment_id: null,
        amount_cents: 1000,
        currency: "EGP",
      });
      state.payments.set("pay-victim", {
        id: "pay-victim",
        order_id: "ord-victim",
        provider: "paymob",
        provider_order_id: "7002",
        provider_payment_id: null,
        amount_cents: 50000,
        currency: "EGP",
      });

      const makePaymobReq = (overrides: Record<string, unknown>) => {
        const payload = {
          obj: {
            id: 900001,
            pending: false,
            amount_cents: 1000,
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
            created_at: "2026-12-29T12:00:00.000000",
            currency: "EGP",
            order: { id: 7001, merchant_order_id: "ord-victim" },
            source_data: { type: "card", pan: "2346", sub_type: "MasterCard" },
            ...overrides,
          },
        };
        const sig = computePaymobHmacSha512(
          payload,
          process.env.PAYMOB_HMAC_SECRET!
        );
        return new Request(
          "http://localhost:3100/api/webhooks/payments/paymob",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-paymob-hmac": sig,
            },
            body: JSON.stringify(payload),
          }
        );
      };

      // 1) Wrong signed amount (999 instead of 1000) -> 400, grants nothing
      const badAmtRes = await POST(
        makePaymobReq({ id: 900001, amount_cents: 999 }),
        { params: Promise.resolve({ provider: "paymob" }) }
      );
      expect(badAmtRes.status).toBe(400);
      expect(state.orders.get("ord-cheap")?.status).toBe("pending");
      expect(state.orders.get("ord-victim")?.status).toBe("pending");
      expect(state.enrollments.size).toBe(0);

      // 2) Wrong signed currency (USD instead of EGP) -> 400, grants nothing
      const badCurrRes = await POST(
        makePaymobReq({ id: 900002, currency: "USD" }),
        { params: Promise.resolve({ provider: "paymob" }) }
      );
      expect(badCurrRes.status).toBe(400);
      expect(state.orders.get("ord-cheap")?.status).toBe("pending");
      expect(state.enrollments.size).toBe(0);

      // 3) Unknown signed order.id even with merchant_order_id = ord-victim -> 404, grants nothing
      const unknownOrderRes = await POST(
        makePaymobReq({
          id: 900003,
          order: { id: 999999, merchant_order_id: "ord-victim" },
        }),
        { params: Promise.resolve({ provider: "paymob" }) }
      );
      expect(unknownOrderRes.status).toBe(404);
      expect(state.orders.get("ord-victim")?.status).toBe("pending");
      expect(state.enrollments.size).toBe(0);

      // 4) Valid signed payload with swapped merchant_order_id ("ord-victim") ->
      //    settles ONLY ord-cheap (from signed order.id = 7001), NEVER ord-victim,
      //    and keeps provider_order_id ("7001") separate from provider_payment_id ("900004").
      const swapRes = await POST(
        makePaymobReq({
          id: 900004,
          amount_cents: 1000,
          currency: "EGP",
          order: { id: 7001, merchant_order_id: "ord-victim" },
        }),
        { params: Promise.resolve({ provider: "paymob" }) }
      );
      expect(swapRes.status).toBe(200);
      expect(state.orders.get("ord-victim")?.status).toBe("pending");
      expect(state.enrollments.get("victim:course-expensive")).toBeUndefined();
      expect(state.orders.get("ord-cheap")?.status).toBe("paid");
      expect(state.enrollments.get("attacker:course-cheap")?.status).toBe(
        "active"
      );
      expect(state.payments.get("pay-cheap")?.provider_order_id).toBe("7001");
      expect(state.payments.get("pay-cheap")?.provider_payment_id).toBe(
        "900004"
      );
    } finally {
      if (prevSecret === undefined) {
        delete process.env.PAYMOB_HMAC_SECRET;
      } else {
        process.env.PAYMOB_HMAC_SECRET = prevSecret;
      }
    }
  });
});

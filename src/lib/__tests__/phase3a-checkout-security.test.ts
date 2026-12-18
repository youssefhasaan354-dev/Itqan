import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));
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
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(async () => undefined) }));
vi.mock("@/lib/security/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true, remaining: 10 })),
}));
vi.mock("@/lib/auth/session", () => ({
  getAuthSessionContext: vi.fn(async () => ({
    realUser: { userId: "11111111-1111-4111-8111-111111111111" },
    effectiveUser: { userId: "11111111-1111-4111-8111-111111111111" },
    isImpersonating: false,
  })),
}));

const dbMock = {
  enrollments: null as null | { id: string; expires_at: string | null },
  openOrder: null as null | Record<string, unknown>,
  course: null as null | Record<string, unknown>,
  method: null as null | Record<string, unknown>,
  orderForReceipt: null as null | {
    id: string;
    user_id: string;
    payment_method_id: string | null;
    status: string;
  },
  receiptRow: null as null | {
    id: string;
    order_id: string;
    user_id: string;
    storage_path: string;
    mime_type: string;
    bucket: string;
  },
  capturedStoragePath: "",
};

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    storage: {
      from: () => ({
        createSignedUploadUrl: async (path: string) => {
          dbMock.capturedStoragePath = path;
          return {
            data: { signedUrl: "https://storage.local/signed", token: "tok" },
            error: null,
          };
        },
        remove: async () => ({ error: null }),
      }),
    },
    from: (table: string) => {
      if (table === "enrollments") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                eq: () => ({
                  is: () => ({
                    maybeSingle: async () => ({
                      data: dbMock.enrollments,
                      error: null,
                    }),
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "orders") {
        let eqCalls = 0;
        let idFilter = "";
        const chain: Record<string, unknown> = {
          eq: (_col: string, val: string) => {
            eqCalls += 1;
            if (eqCalls === 1) idFilter = val;
            return chain;
          },
          in: () => chain,
          is: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => {
            if (
              eqCalls === 1 &&
              idFilter === "22222222-2222-4222-8222-222222222222"
            ) {
              return { data: dbMock.orderForReceipt, error: null };
            }
            if (eqCalls >= 2) {
              return { data: dbMock.openOrder, error: null };
            }
            return { data: null, error: null };
          },
        };
        return { select: () => chain };
      }
      if (table === "courses") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: dbMock.course,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "payment_methods") {
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                is: () => ({
                  maybeSingle: async () => ({
                    data: dbMock.method,
                    error: null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      if (table === "manual_payment_receipts") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: { id: "33333333-3333-4333-8333-333333333333" },
                error: null,
              }),
            }),
          }),
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: dbMock.receiptRow,
                error: null,
              }),
            }),
          }),
          update: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      return {
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      };
    },
  }),
}));

import {
  createCheckoutOrderAction,
  enrollFreeCourseAction,
  finalizeReceiptUploadAction,
  prepareReceiptUploadAction,
} from "@/features/checkout/checkout-actions";

describe("Phase 3a Checkout & Receipt Action Security", () => {
  beforeEach(() => {
    dbMock.enrollments = null;
    dbMock.openOrder = null;
    dbMock.course = null;
    dbMock.method = {
      id: "44444444-4444-4444-8444-444444444444",
      provider: "manual",
      currency: "EGP",
      is_enabled: true,
    };
    dbMock.orderForReceipt = null;
    dbMock.receiptRow = null;
    dbMock.capturedStoragePath = "";
  });

  it("blocks free enrollment and checkout when course is draft/archived (not published)", async () => {
    dbMock.course = null; // query filters status = 'published' & deleted_at IS NULL
    const freeRes = await enrollFreeCourseAction({
      courseId: "55555555-5555-4555-8555-555555555555",
    });
    expect(freeRes.ok).toBe(false);

    const paidRes = await createCheckoutOrderAction({
      courseId: "55555555-5555-4555-8555-555555555555",
      paymentMethodId: "44444444-4444-4444-8444-444444444444",
      idempotencyKey: "key-12345678",
    });
    expect(paidRes.ok).toBe(false);
  });

  it("returns existing open order when user clicks buy again with a fresh idempotencyKey", async () => {
    dbMock.openOrder = {
      id: "66666666-6666-4666-8666-666666666666",
      order_number: "ITQ-OPEN-1",
      user_id: "11111111-1111-4111-8111-111111111111",
      status: "pending",
      total_cents: 15000,
      currency: "EGP",
      payment_provider: "manual",
    };

    const res = await createCheckoutOrderAction({
      courseId: "55555555-5555-4555-8555-555555555555",
      paymentMethodId: "44444444-4444-4444-8444-444444444444",
      idempotencyKey: "fresh-second-click-key",
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.orderId).toBe("66666666-6666-4666-8666-666666666666");
    }
  });

  it("rejects receipt preparation & finalization on paid/cancelled orders and enforces random non-guessable paths", async () => {
    dbMock.orderForReceipt = {
      id: "22222222-2222-4222-8222-222222222222",
      user_id: "11111111-1111-4111-8111-111111111111",
      payment_method_id: "44444444-4444-4444-8444-444444444444",
      status: "paid",
    };
    const prepPaid = await prepareReceiptUploadAction({
      orderId: "22222222-2222-4222-8222-222222222222",
      fileName: "hack.png",
      mimeType: "image/png",
      sizeBytes: 1024,
    });
    expect(prepPaid.ok).toBe(false);

    dbMock.orderForReceipt.status = "cancelled";
    const prepCancelled = await prepareReceiptUploadAction({
      orderId: "22222222-2222-4222-8222-222222222222",
      fileName: "hack.png",
      mimeType: "image/png",
      sizeBytes: 1024,
    });
    expect(prepCancelled.ok).toBe(false);

    // Valid pending order -> creates purely random path without userId/orderId/filename
    dbMock.orderForReceipt.status = "pending";
    const prepOk = await prepareReceiptUploadAction({
      orderId: "22222222-2222-4222-8222-222222222222",
      fileName: "../../../secret-receipt-name.png",
      mimeType: "image/png",
      sizeBytes: 1024,
    });
    expect(prepOk.ok).toBe(true);
    expect(dbMock.capturedStoragePath).toMatch(
      /^receipts\/[0-9a-f-]{36}-[0-9a-f]{16}\.png$/
    );
    expect(dbMock.capturedStoragePath).not.toContain("11111111");
    expect(dbMock.capturedStoragePath).not.toContain("22222222");
    expect(dbMock.capturedStoragePath).not.toContain("secret-receipt-name");

    // Finalizing receipt after order became paid must reject
    dbMock.receiptRow = {
      id: "33333333-3333-4333-8333-333333333333",
      order_id: "22222222-2222-4222-8222-222222222222",
      user_id: "11111111-1111-4111-8111-111111111111",
      storage_path: dbMock.capturedStoragePath,
      mime_type: "image/png",
      bucket: "payment-receipts",
    };
    dbMock.orderForReceipt.status = "paid";
    const finPaid = await finalizeReceiptUploadAction({
      receiptId: "33333333-3333-4333-8333-333333333333",
    });
    expect(finPaid.ok).toBe(false);
  });
});

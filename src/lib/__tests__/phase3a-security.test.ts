import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  assertProductionBootSafety,
  isMockPaymentEnvAllowed,
  isMockPaymentRuntimeAllowed,
} from "@/lib/payments/mock-guard";
import { MockPaymentProvider } from "@/lib/payments/providers/mock-provider";
import type { Database } from "@/lib/supabase/types";

function makeFakeAdmin(opts: {
  projectEnvironment?: string;
  enabledMockMethods?: Array<{ id: string; code: string }>;
}) {
  return {
    from: (table: string) => {
      if (table === "site_settings") {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  project_environment: opts.projectEnvironment ?? "development",
                },
                error: null,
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
                is: async () => ({
                  data: opts.enabledMockMethods ?? [],
                  error: null,
                }),
              }),
            }),
          }),
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  } as unknown as SupabaseClient<Database>;
}

describe("Phase 3a Security Follow-ups (Mock Production Guard)", () => {
  it("blocks mock provider via APP_ENV / VERCEL_ENV / NODE_ENV / PROJECT_REF even when ENABLE_MOCK_PAYMENTS=true", async () => {
    expect(
      isMockPaymentEnvAllowed({
        NODE_ENV: "production",
        ENABLE_MOCK_PAYMENTS: "false",
      })
    ).toBe(false);

    expect(
      isMockPaymentEnvAllowed({
        NODE_ENV: "production",
      })
    ).toBe(false);

    expect(
      isMockPaymentEnvAllowed({
        NODE_ENV: "production",
        APP_ENV: "production",
        ENABLE_MOCK_PAYMENTS: "true",
      })
    ).toBe(false);

    expect(
      isMockPaymentEnvAllowed({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        ENABLE_MOCK_PAYMENTS: "true",
      })
    ).toBe(false);

    expect(
      isMockPaymentEnvAllowed({
        NODE_ENV: "development",
        PRODUCTION_SUPABASE_PROJECT_REF: "prodref123",
        NEXT_PUBLIC_SUPABASE_URL: "https://prodref123.supabase.co",
        ENABLE_MOCK_PAYMENTS: "true",
      })
    ).toBe(false);

    // Explicitly allowed only in non-production with deploy flag when NODE_ENV=production (e.g., staging/local preview)
    expect(
      isMockPaymentEnvAllowed({
        NODE_ENV: "production",
        APP_ENV: "staging",
        ENABLE_MOCK_PAYMENTS: "true",
      })
    ).toBe(true);
  });

  it("rejects mock runtime and webhook verification when DB project_environment=production or NODE_ENV=production without deploy flag", async () => {
    const prodDbAdmin = makeFakeAdmin({ projectEnvironment: "production" });
    expect(
      await isMockPaymentRuntimeAllowed(prodDbAdmin, {
        NODE_ENV: "development",
      })
    ).toBe(false);

    const prevAppEnv = process.env.APP_ENV;
    process.env.APP_ENV = "production";
    try {
      const provider = new MockPaymentProvider();
      expect(provider.isConfigured()).toBe(false);
      const webhookRes = await provider.verifyWebhook({
        rawBody: "{}",
        headers: {},
      });
      expect(webhookRes.ok).toBe(false);
      if (!webhookRes.ok) {
        expect(webhookRes.statusCode).toBe(403);
      }
    } finally {
      if (prevAppEnv === undefined) {
        delete process.env.APP_ENV;
      } else {
        process.env.APP_ENV = prevAppEnv;
      }
    }
  });

  it("fails startup/build assertion if mock_gateway is enabled or ENABLE_MOCK_PAYMENTS=true in production", async () => {
    // Safe dev environment passes even with mock_gateway enabled
    await expect(
      assertProductionBootSafety(
        makeFakeAdmin({
          projectEnvironment: "development",
          enabledMockMethods: [{ id: "pm-1", code: "mock_gateway" }],
        }),
        { NODE_ENV: "development" }
      )
    ).resolves.toBeUndefined();

    // Production DB marker with enabled mock_gateway MUST throw fatal boot/build error
    await expect(
      assertProductionBootSafety(
        makeFakeAdmin({
          projectEnvironment: "production",
          enabledMockMethods: [{ id: "pm-1", code: "mock_gateway" }],
        }),
        { NODE_ENV: "production" }
      )
    ).rejects.toThrow(/SECURITY FATAL/i);

    // Production env marker with ENABLE_MOCK_PAYMENTS=true MUST throw fatal boot/build error
    await expect(
      assertProductionBootSafety(
        makeFakeAdmin({ projectEnvironment: "development" }),
        {
          NODE_ENV: "production",
          VERCEL_ENV: "production",
          ENABLE_MOCK_PAYMENTS: "true",
        }
      )
    ).rejects.toThrow(/SECURITY FATAL/i);

    // Production deploy pointing at a DEV DB (even without mock_gateway enabled) MUST fail
    await expect(
      assertProductionBootSafety(
        makeFakeAdmin({ projectEnvironment: "development" }),
        {
          NODE_ENV: "production",
          VERCEL_ENV: "production",
        }
      )
    ).rejects.toThrow(/SECURITY FATAL/i);

    // Preview deploy pointing at a DEV DB MUST pass the production-safety guard
    await expect(
      assertProductionBootSafety(
        makeFakeAdmin({
          projectEnvironment: "development",
          enabledMockMethods: [{ id: "pm-1", code: "mock_gateway" }],
        }),
        {
          NODE_ENV: "production",
          VERCEL_ENV: "preview",
        }
      )
    ).resolves.toBeUndefined();

    // Preview deploy accidentally pointing at a PRODUCTION DB MUST fail
    await expect(
      assertProductionBootSafety(
        makeFakeAdmin({ projectEnvironment: "production" }),
        {
          NODE_ENV: "production",
          VERCEL_ENV: "preview",
        }
      )
    ).rejects.toThrow(/SECURITY FATAL/i);
  });
});

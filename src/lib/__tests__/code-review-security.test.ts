import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  unstable_cache: (fn: unknown) => fn,
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
}));
vi.mock("@/lib/audit", () => ({ writeAuditLog: vi.fn(async () => undefined) }));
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
        page_events: true,
        page_placement_test: true,
      },
    }),
  };
});

const mockState = {
  userId: "teacher-1",
  isTeacher: true,
  permissions: [] as string[],
  assigned: false,
  storedAttempt: null as {
    id: string;
    user_id: string;
    quiz_id: string;
    score_percentage: number;
    submitted_at: string | null;
  } | null,
  rpcResult: {
    ok: true,
    alreadyRegistered: false,
    message: "تم تسجيلك في الفعالية بنجاح.",
  } as Record<string, unknown>,
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  upserts: [] as Array<Record<string, unknown>>,
  inserts: [] as Array<{ table: string; row: Record<string, unknown> }>,
};

vi.mock("@/lib/auth/session", () => ({
  getAuthSessionContext: async () => ({
    realUser: {
      userId: mockState.userId,
      isTeacher: mockState.isTeacher,
      roleSlug: mockState.permissions.includes("courses.write")
        ? "admin"
        : "student",
      permissions: mockState.permissions,
      isSuspended: false,
    },
    effectiveUser: {
      userId: mockState.userId,
      isTeacher: mockState.isTeacher,
      roleSlug: mockState.permissions.includes("courses.write")
        ? "admin"
        : "student",
      permissions: mockState.permissions,
      isSuspended: false,
    },
    isImpersonating: false,
  }),
  hasPermission: (p: { permissions: string[] }, key: string) =>
    p.permissions.includes(key),
  assertActionPermission: async (key: string) =>
    mockState.permissions.includes(key)
      ? {
          ok: true,
          ctx: {
            realUser: { userId: mockState.userId },
            effectiveUser: { userId: mockState.userId },
            isImpersonating: false,
          },
        }
      : { ok: false, error: "ليست لديك صلاحية." },
}));

vi.mock("@/lib/hifz/teacher-access", () => ({
  hasActiveTeacherStudentRelationship: vi.fn(async () => mockState.assigned),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: async (fn: string, args: Record<string, unknown>) => {
      mockState.rpcCalls.push({ fn, args });
      return { data: mockState.rpcResult, error: null };
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: table === "attempts" ? mockState.storedAttempt : null,
              error: null,
            }),
          }),
        }),
      }),
      upsert: (row: Record<string, unknown>) => {
        mockState.upserts.push(row);
        return {
          select: () => ({
            single: async () => ({ data: { id: "plan-1" }, error: null }),
          }),
        };
      },
      insert: (row: Record<string, unknown>) => {
        mockState.inserts.push({ table, row });
        return {
          select: () => ({
            single: async () => ({ data: { id: "plc-1" }, error: null }),
          }),
        };
      },
    }),
  }),
}));

import {
  recordManualFeePaymentAction,
  registerForEventAction,
  suggestPlacementFromAttemptAction,
  upsertMemorisationPlanAction,
} from "@/features/extensions/extensions-actions";

const STUDENT_UUID = "11111111-1111-4111-8111-111111111111";
const EVENT_UUID = "22222222-2222-4222-8222-222222222222";
const ATTEMPT_UUID = "33333333-3333-4333-8333-333333333333";
const QUIZ_UUID = "44444444-4444-4444-8444-444444444444";
const INVOICE_UUID = "55555555-5555-4555-8555-555555555555";

describe("Code Review Security Fixes — Memorisation plans, atomic events, placement & fee ledger", () => {
  beforeEach(() => {
    mockState.userId = "teacher-1";
    mockState.isTeacher = true;
    mockState.permissions = [];
    mockState.assigned = false;
    mockState.storedAttempt = null;
    mockState.rpcCalls = [];
    mockState.upserts = [];
    mockState.inserts = [];
    mockState.rpcResult = {
      ok: true,
      alreadyRegistered: false,
      message: "تم تسجيلك في الفعالية بنجاح.",
    };
  });

  it("blocks an unassigned teacher from writing a memorisation plan for another student", async () => {
    mockState.assigned = false;
    const res = await upsertMemorisationPlanAction({
      studentId: STUDENT_UUID,
      planDate: "2026-12-29",
      newHifzTarget: "وجه واحد",
    });
    expect(res.ok).toBe(false);
    expect(mockState.upserts).toHaveLength(0);
  });

  it("allows an assigned teacher to upsert a memorisation plan", async () => {
    mockState.assigned = true;
    const res = await upsertMemorisationPlanAction({
      studentId: STUDENT_UUID,
      planDate: "2026-12-29",
      newHifzTarget: "وجه واحد",
    });
    expect(res.ok).toBe(true);
    expect(mockState.upserts).toHaveLength(1);
  });

  it("allows an admin with courses.write without needing explicit teacher assignment", async () => {
    mockState.isTeacher = false;
    mockState.permissions = ["courses.write"];
    mockState.assigned = false;
    const res = await upsertMemorisationPlanAction({
      studentId: STUDENT_UUID,
      planDate: "2026-12-29",
      newHifzTarget: "نصف وجه",
    });
    expect(res.ok).toBe(true);
    expect(mockState.upserts).toHaveLength(1);
  });

  it("uses register_for_event_atomic RPC for event registration", async () => {
    const res = await registerForEventAction(EVENT_UUID);
    expect(res.ok).toBe(true);
    expect(mockState.rpcCalls).toHaveLength(1);
    expect(mockState.rpcCalls[0]?.fn).toBe("register_for_event_atomic");
    expect(mockState.rpcCalls[0]?.args).toEqual({
      p_event_id: EVENT_UUID,
      p_user_id: "teacher-1",
    });
  });

  it("returns error when register_for_event_atomic rejects full capacity", async () => {
    mockState.rpcResult = {
      ok: false,
      error: "اكتملت السعة المحددة لهذه الفعالية.",
    };
    const res = await registerForEventAction(EVENT_UUID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("اكتملت السعة");
    }
  });

  it("suggestPlacementFromAttemptAction ignores client score and reads stored submitted attempt", async () => {
    // Missing/unsubmitted attempt -> rejected
    const missRes = await suggestPlacementFromAttemptAction({
      attemptId: ATTEMPT_UUID,
    });
    expect(missRes.ok).toBe(false);

    // Client tries to spoof scorePercentage: 100 while DB attempt has 35%
    mockState.storedAttempt = {
      id: ATTEMPT_UUID,
      user_id: "teacher-1",
      quiz_id: QUIZ_UUID,
      score_percentage: 35,
      submitted_at: "2026-12-29T12:00:00Z",
    };
    const res = await suggestPlacementFromAttemptAction({
      attemptId: ATTEMPT_UUID,
      scorePercentage: 100,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.suggestedLevel).toBe("beginner");
    }
    expect(mockState.inserts[0]?.row.score_percentage).toBe(35);
    expect(mockState.inserts[0]?.row.quiz_id).toBe(QUIZ_UUID);
    expect(mockState.inserts[0]?.row.attempt_id).toBe(ATTEMPT_UUID);
  });

  it("recordManualFeePaymentAction delegates atomically to record_manual_fee_payment_atomic RPC", async () => {
    mockState.permissions = ["commerce.write"];
    mockState.rpcResult = {
      ok: true,
      nextPaidCents: 20000,
      nextStatus: "paid",
    };
    const res = await recordManualFeePaymentAction({
      invoiceId: INVOICE_UUID,
      amountEgp: 200,
      method: "cash",
    });
    expect(res.ok).toBe(true);
    expect(mockState.rpcCalls).toHaveLength(1);
    expect(mockState.rpcCalls[0]?.fn).toBe("record_manual_fee_payment_atomic");
    expect(mockState.rpcCalls[0]?.args.p_pay_cents).toBe(20000);
    expect(mockState.rpcCalls[0]?.args.p_invoice_id).toBe(INVOICE_UUID);
  });
});

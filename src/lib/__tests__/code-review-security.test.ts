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
      },
    }),
  };
});

const mockState = {
  userId: "teacher-1",
  isTeacher: true,
  permissions: [] as string[],
  assigned: false,
  rpcResult: {
    ok: true,
    alreadyRegistered: false,
    message: "تم تسجيلك في الفعالية بنجاح.",
  },
  rpcCalls: [] as Array<{ fn: string; args: Record<string, unknown> }>,
  upserts: [] as Array<Record<string, unknown>>,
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
    from: () => ({
      upsert: (row: Record<string, unknown>) => {
        mockState.upserts.push(row);
        return {
          select: () => ({
            single: async () => ({ data: { id: "plan-1" }, error: null }),
          }),
        };
      },
    }),
  }),
}));

import {
  registerForEventAction,
  upsertMemorisationPlanAction,
} from "@/features/extensions/extensions-actions";

const STUDENT_UUID = "11111111-1111-4111-8111-111111111111";
const EVENT_UUID = "22222222-2222-4222-8222-222222222222";

describe("Code Review Security Fixes — Memorisation plans & atomic events", () => {
  beforeEach(() => {
    mockState.userId = "teacher-1";
    mockState.isTeacher = true;
    mockState.permissions = [];
    mockState.assigned = false;
    mockState.rpcCalls = [];
    mockState.upserts = [];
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
      alreadyRegistered: false,
      message: "",
      // @ts-expect-error testing rpc error branch
      error: "اكتملت السعة المحددة لهذه الفعالية.",
    };
    const res = await registerForEventAction(EVENT_UUID);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toContain("اكتملت السعة");
    }
  });
});

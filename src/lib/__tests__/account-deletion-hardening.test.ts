import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  failSearchHistoryDelete: false,
  failAuthUpdate: false,
  calls: [] as Array<{ table: string; op: string; payload?: unknown }>,
  authUpdatePayloads: [] as Array<{ userId: string; attributes: unknown }>,
  requestRow: {
    id: "11111111-1111-4111-8111-111111111111",
    user_id: "22222222-2222-4222-8222-222222222222",
    reason: "طلب حذف شخصي",
    retention_acknowledged: true,
    status: "pending",
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() })),
}));

vi.mock("@/lib/audit", () => ({
  writeAuditLog: vi.fn(async () => undefined),
}));

vi.mock("@/lib/auth/session", () => ({
  assertActionPermission: vi.fn(async () => ({
    ok: true,
    ctx: {
      realUser: {
        userId: "99999999-9999-4999-8999-999999999999",
        roleSlug: "super_admin",
      },
      effectiveUser: {
        userId: "99999999-9999-4999-8999-999999999999",
        roleSlug: "super_admin",
      },
      isImpersonating: false,
    },
  })),
  assertRealSuperAdminAction: vi.fn(),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => {
    const makeChain = (table: string, op: string, payload?: unknown) => {
      state.calls.push({ table, op, payload });
      const errResult =
        table === "user_search_history" &&
        op === "delete" &&
        state.failSearchHistoryDelete
          ? { error: { message: "search_history delete failed" }, data: null }
          : { error: null, data: null };

      const builder: Record<string, unknown> = {
        eq: () => builder,
        is: () => builder,
        select: () => builder,
        maybeSingle: async () => {
          if (table === "account_deletion_requests") {
            return { data: state.requestRow, error: null };
          }
          if (table === "profiles") {
            return {
              data: {
                id: state.requestRow.user_id,
                full_name: "طالب",
                role_id: "33333333-3333-4333-8333-333333333333",
                avatar_media_id: null,
              },
              error: null,
            };
          }
          if (table === "roles") {
            return { data: { slug: "student" }, error: null };
          }
          return { data: null, error: null };
        },
        then: (
          resolve: (val: unknown) => unknown,
          reject?: (err: unknown) => unknown
        ) => {
          if (table === "media_assets" && op === "select") {
            return Promise.resolve({ data: [], error: null }).then(
              resolve,
              reject
            );
          }
          return Promise.resolve(errResult).then(resolve, reject);
        },
      };
      return builder;
    };

    return {
      from: (table: string) => ({
        select: () => makeChain(table, "select"),
        delete: () => makeChain(table, "delete"),
        update: (payload: unknown) => makeChain(table, "update", payload),
      }),
      storage: {
        from: () => ({
          remove: async () => ({ data: [], error: null }),
        }),
      },
      auth: {
        admin: {
          updateUserById: async (userId: string, attributes: unknown) => {
            state.authUpdatePayloads.push({ userId, attributes });
            if (state.failAuthUpdate) {
              return { data: null, error: { message: "auth update failed" } };
            }
            return { data: { user: { id: userId } }, error: null };
          },
        },
      },
    };
  },
}));

import { reviewAccountDeletionAction } from "@/features/admin/rbac-actions";

describe("Prompt 3.0 Phase 1 Fix B — Account Deletion Completeness & Fail-Closed Guard", () => {
  beforeEach(() => {
    state.failSearchHistoryDelete = false;
    state.failAuthUpdate = false;
    state.calls = [];
    state.authUpdatePayloads = [];
  });

  it("deletes user_search_history and anonymizes auth email + user_metadata alongside banning login", async () => {
    const res = await reviewAccountDeletionAction({
      requestId: state.requestRow.id,
      decision: "approved",
      adminNotes: "تم تنفيذ الحذف",
    });

    expect(res.ok).toBe(true);
    expect(
      state.calls.some(
        (c) => c.table === "user_search_history" && c.op === "delete"
      )
    ).toBe(true);
    expect(state.authUpdatePayloads).toHaveLength(1);
    const attrs = state.authUpdatePayloads[0]?.attributes as Record<
      string,
      unknown
    >;
    expect(attrs.ban_duration).toBe("876000h");
    expect(typeof attrs.email).toBe("string");
    expect(String(attrs.email)).toMatch(/^deleted-.*@deleted\.invalid$/);
    expect(attrs.user_metadata).toEqual({ full_name: "حساب محذوف" });
  });

  it("does NOT mark account_deletion_requests as approved when deleting user_search_history fails", async () => {
    state.failSearchHistoryDelete = true;
    const res = await reviewAccountDeletionAction({
      requestId: state.requestRow.id,
      decision: "approved",
      adminNotes: "",
    });

    expect(res.ok).toBe(false);
    const markedApproved = state.calls.some(
      (c) =>
        c.table === "account_deletion_requests" &&
        c.op === "update" &&
        (c.payload as Record<string, unknown>)?.status === "approved"
    );
    expect(markedApproved).toBe(false);
  });

  it("does NOT mark account_deletion_requests as approved when auth user anonymization fails", async () => {
    state.failAuthUpdate = true;
    const res = await reviewAccountDeletionAction({
      requestId: state.requestRow.id,
      decision: "approved",
      adminNotes: "",
    });

    expect(res.ok).toBe(false);
    const markedApproved = state.calls.some(
      (c) =>
        c.table === "account_deletion_requests" &&
        c.op === "update" &&
        (c.payload as Record<string, unknown>)?.status === "approved"
    );
    expect(markedApproved).toBe(false);
  });
});

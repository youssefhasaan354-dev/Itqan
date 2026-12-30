import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const state = {
  canWrite: true,
  riwayaRow: {
    id: "3c57c55a-cac6-4f59-9b93-aaca4248a664",
    slug: "warsh-an-nafi",
    name_ar: "ورش عن نافع",
    status: "draft",
  } as {
    id: string;
    slug: string;
    name_ar: string;
    status: string;
  } | null,
  audits: [] as Array<Record<string, unknown>>,
};

vi.mock("@/lib/auth/session", () => ({
  assertActionPermission: async () =>
    state.canWrite
      ? {
          ok: true,
          ctx: {
            realUser: { userId: "admin-1" },
            effectiveUser: { userId: "admin-1" },
            isImpersonating: false,
          },
        }
      : { ok: false, error: "ليست لديك صلاحية." },
}));

vi.mock("@/lib/audit", () => ({
  writeAuditLog: vi.fn(async (entry: Record<string, unknown>) => {
    state.audits.push(entry);
  }),
}));

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          is: () => ({
            maybeSingle: async () => ({ data: state.riwayaRow, error: null }),
          }),
        }),
      }),
      update: (patch: { status: string }) => ({
        eq: async () => {
          if (state.riwayaRow) state.riwayaRow.status = patch.status;
          return { error: null };
        },
      }),
    }),
  }),
}));

import { setRiwayaApprovalAction } from "@/features/admin/mushaf-actions";
import {
  ALL_CATALOG_RIWAYA_SLUGS,
  CATALOG_TO_DB_RIWAYA_SLUG,
  DB_TO_CATALOG_RIWAYA_SLUG,
  resolveAllowedCatalogRiwayaSlugs,
  toCatalogRiwayaSlug,
  toDbRiwayaSlug,
} from "@/lib/quran/riwaya-slugs";

describe("Single riwaya slug mapping, production lock & admin approval", () => {
  beforeEach(() => {
    state.canWrite = true;
    state.audits = [];
    state.riwayaRow = {
      id: "3c57c55a-cac6-4f59-9b93-aaca4248a664",
      slug: "warsh-an-nafi",
      name_ar: "ورش عن نافع",
      status: "draft",
    };
  });

  it("maps every catalog slug <-> DB slug bijectively in one place", () => {
    for (const cat of ALL_CATALOG_RIWAYA_SLUGS) {
      const db = CATALOG_TO_DB_RIWAYA_SLUG[cat];
      expect(db).toBeTruthy();
      expect(DB_TO_CATALOG_RIWAYA_SLUG[db]).toBe(cat);
      expect(toDbRiwayaSlug(cat)).toBe(db);
      expect(toDbRiwayaSlug(db)).toBe(db);
      expect(toCatalogRiwayaSlug(db)).toBe(cat);
      expect(toCatalogRiwayaSlug(cat)).toBe(cat);
    }
    expect(toCatalogRiwayaSlug("warsh")).toBe("warsh");
    expect(toCatalogRiwayaSlug("warsh-an-nafi")).toBe("warsh");
    expect(toDbRiwayaSlug("warsh")).toBe("warsh-an-nafi");
    expect(toCatalogRiwayaSlug("unknown-riwaya")).toBeNull();
  });

  it("production lock: only Hafs by default; approving warsh-an-nafi unlocks ONLY warsh; unapproving locks it again", () => {
    // Default production (all non-Hafs drafts)
    const initial = resolveAllowedCatalogRiwayaSlugs({
      publishedDbRiwayaSlugs: [],
      isProductionEnv: true,
    });
    expect(initial.allowedCatalogSlugs).toEqual(["hafs"]);

    // Approve ONLY warsh-an-nafi
    const approvedWarsh = resolveAllowedCatalogRiwayaSlugs({
      publishedDbRiwayaSlugs: ["warsh-an-nafi"],
      isProductionEnv: true,
    });
    expect(approvedWarsh.allowedCatalogSlugs).toEqual(["hafs", "warsh"]);
    expect(approvedWarsh.allowedCatalogSlugs).not.toContain("qalun");
    expect(approvedWarsh.allowedCatalogSlugs).not.toContain("shubah");

    // Unapprove warsh-an-nafi -> locked again
    const unapproved = resolveAllowedCatalogRiwayaSlugs({
      publishedDbRiwayaSlugs: [],
      isProductionEnv: true,
    });
    expect(unapproved.allowedCatalogSlugs).toEqual(["hafs"]);

    // Preview/dev: all 8 readable, approved list reflects only approved ones
    const preview = resolveAllowedCatalogRiwayaSlugs({
      publishedDbRiwayaSlugs: ["warsh-an-nafi"],
      isProductionEnv: false,
    });
    expect(preview.allowedCatalogSlugs).toHaveLength(8);
    expect(preview.approvedCatalogSlugs).toEqual(["hafs", "warsh"]);
  });

  it("setRiwayaApprovalAction checks permission, toggles status, and writes audit_log", async () => {
    state.canWrite = false;
    const denied = await setRiwayaApprovalAction({
      id: "3c57c55a-cac6-4f59-9b93-aaca4248a664",
      approved: true,
    });
    expect(denied.ok).toBe(false);
    expect(state.audits).toHaveLength(0);

    state.canWrite = true;
    const approveRes = await setRiwayaApprovalAction({
      id: "3c57c55a-cac6-4f59-9b93-aaca4248a664",
      approved: true,
    });
    expect(approveRes.ok).toBe(true);
    expect(state.riwayaRow?.status).toBe("published");
    expect(state.audits[0]?.action).toBe("approve_riwaya");

    const unapproveRes = await setRiwayaApprovalAction({
      id: "3c57c55a-cac6-4f59-9b93-aaca4248a664",
      approved: false,
    });
    expect(unapproveRes.ok).toBe(true);
    expect(state.riwayaRow?.status).toBe("draft");
    expect(state.audits[1]?.action).toBe("unapprove_riwaya");
  });
});

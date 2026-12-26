import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SITE_CONFIG } from "@/config/site";
import * as childSafety from "@/lib/hifz/child-safety";

vi.mock("server-only", () => ({}));

const {
  mockGetAuthSessionContext,
  mockHasPermission,
  mockGetSiteConfig,
  mockWriteAuditLog,
  state,
} = vi.hoisted(() => ({
  mockGetAuthSessionContext: vi.fn(),
  mockHasPermission: vi.fn(() => false),
  mockGetSiteConfig: vi.fn(),
  mockWriteAuditLog: vi.fn(),
  state: {
    profiles: new Map<string, Record<string, unknown>>(),
    enrollments: [] as Array<Record<string, unknown>>,
    courses: [] as Array<Record<string, unknown>>,
    teacherStudentAssignments: [] as Array<Record<string, unknown>>,
    hifzAssignments: [] as Array<Record<string, unknown>>,
    recitationSubmissions: [] as Array<Record<string, unknown>>,
    guardianConsents: [] as Array<Record<string, unknown>>,
    mediaAssets: [] as Array<Record<string, unknown>>,
    storageRemoveError: null as { message: string } | null,
    storageRemoveCalls: 0,
    queryLog: [] as Array<{ table: string; ops: string[] }>,
    siteSettingsRow: {
      recitation_retention_days_reviewed: 90,
      recitation_retention_days_unreviewed: 180,
    },
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

vi.mock("@/lib/audit", () => ({
  writeAuditLog: mockWriteAuditLog,
}));

vi.mock("@/lib/auth/session", () => ({
  getAuthSessionContext: mockGetAuthSessionContext,
  hasPermission: mockHasPermission,
}));

vi.mock("@/config/public-env", () => ({
  isDatabaseEnvReady: vi.fn(() => true),
}));

vi.mock("@/lib/supabase/site-settings", () => ({
  getSiteConfig: mockGetSiteConfig,
}));

vi.mock("@/lib/security/rate-limit", () => ({
  consumeRateLimit: vi.fn(async () => ({ allowed: true })),
}));

vi.mock("@/lib/supabase/admin", () => {
  function makeBuilder(table: string) {
    const ops: string[] = [];
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let isUpdate = false;
    let updatePayload: Record<string, unknown> | null = null;
    let isInsert = false;
    let insertPayload:
      Record<string, unknown> | Array<Record<string, unknown>> | null = null;
    let limitNum = 1000;
    let orderAsc = true;
    let orderField: string | null = null;

    function getRows(): Array<Record<string, unknown>> {
      switch (table) {
        case "profiles":
          return Array.from(state.profiles.values());
        case "enrollments":
          return state.enrollments;
        case "courses":
          return state.courses;
        case "teacher_student_assignments":
          return state.teacherStudentAssignments;
        case "hifz_assignments":
          return state.hifzAssignments;
        case "recitation_submissions":
          return state.recitationSubmissions;
        case "guardian_consents":
          return state.guardianConsents;
        case "media_assets":
          return state.mediaAssets;
        case "site_settings":
          return [{ id: 1, ...state.siteSettingsRow }];
        default:
          return [];
      }
    }

    const builder: Record<string, unknown> = {
      select() {
        ops.push("select");
        return builder;
      },
      insert(
        payload: Record<string, unknown> | Array<Record<string, unknown>>
      ) {
        isInsert = true;
        insertPayload = payload;
        ops.push("insert");
        return builder;
      },
      update(payload: Record<string, unknown>) {
        isUpdate = true;
        updatePayload = payload;
        ops.push("update");
        return builder;
      },
      delete() {
        ops.push("delete");
        return builder;
      },
      eq(col: string, val: unknown) {
        ops.push(`eq:${col}`);
        filters.push((r) => r[col] === val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        ops.push(`in:${col}`);
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      not(col: string, op: string, val: unknown) {
        ops.push(`not:${col}:${op}`);
        if (op === "is" && val === null) {
          filters.push((r) => r[col] !== null && r[col] !== undefined);
        } else if (op === "in" && Array.isArray(val)) {
          filters.push((r) => !val.includes(r[col]));
        } else if (op === "in" && typeof val === "string") {
          const inner = val
            .replace(/^\(|\)$/g, "")
            .split(",")
            .map((s) => s.replace(/^"|"$/g, ""));
          filters.push((r) => !inner.includes(String(r[col])));
        }
        return builder;
      },
      is(col: string, val: unknown) {
        ops.push(`is:${col}:${String(val)}`);
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      or(expr: string) {
        ops.push(`or:${expr}`);
        // Minimal parser for expiration OR condition in cleanup tests
        filters.push((r) => {
          const revCutoffMatch = expr.match(/reviewed_at\.lte\.([^,)]+)/);
          const creCutoffMatch = expr.match(/created_at\.lte\.([^,)]+)/);
          if (revCutoffMatch && creCutoffMatch) {
            if (r.reviewed_at) {
              return String(r.reviewed_at) <= revCutoffMatch[1]!;
            }
            return String(r.created_at) <= creCutoffMatch[1]!;
          }
          return true;
        });
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        orderField = col;
        orderAsc = opts?.ascending !== false;
        ops.push(`order:${col}:${orderAsc ? "asc" : "desc"}`);
        return builder;
      },
      limit(n: number) {
        limitNum = n;
        ops.push(`limit:${n}`);
        return builder;
      },
      maybeSingle() {
        return exec(true);
      },
      single() {
        return exec(true);
      },
      then(resolve: (val: unknown) => void) {
        resolve(exec(false));
      },
    };

    function exec(singleRow: boolean) {
      state.queryLog.push({ table, ops });
      if (isInsert && insertPayload) {
        const arr = Array.isArray(insertPayload)
          ? insertPayload
          : [insertPayload];
        const inserted = arr.map((item) => {
          const row = {
            id: `gen-${Math.random().toString(36).slice(2, 10)}`,
            ...item,
          };
          getRows().push(row);
          return row;
        });
        return Promise.resolve({
          data: singleRow ? (inserted[0] ?? null) : inserted,
          error: null,
        });
      }

      let matched = getRows().filter((r) => filters.every((fn) => fn(r)));
      if (isUpdate && updatePayload) {
        for (const r of matched) {
          Object.assign(r, updatePayload);
        }
        return Promise.resolve({
          data: singleRow ? (matched[0] ?? null) : matched,
          error: null,
        });
      }

      if (orderField) {
        const f = orderField;
        matched = [...matched].sort((a, b) => {
          const av = String(a[f] ?? "");
          const bv = String(b[f] ?? "");
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      matched = matched.slice(0, limitNum);
      return Promise.resolve({
        data: singleRow ? (matched[0] ?? null) : matched,
        error: null,
      });
    }

    return builder;
  }

  return {
    createSupabaseAdminClient: () => ({
      from: (table: string) => makeBuilder(table),
      storage: {
        from: () => ({
          remove: async () => {
            state.storageRemoveCalls += 1;
            if (state.storageRemoveError) {
              return { data: null, error: state.storageRemoveError };
            }
            return { data: [], error: null };
          },
          createSignedUrl: async (path: string) => ({
            data: { signedUrl: `https://signed.example.test/${path}` },
            error: null,
          }),
        }),
      },
    }),
  };
});

import { NextRequest } from "next/server";
import { GET as getRecitationUrl } from "@/app/api/hifz/recitation-url/route";
import {
  createHifzAssignmentAction,
  deleteMyRecitationRecordingAction,
  withdrawGuardianConsentAction,
} from "@/features/hifz/hifz-actions";
import { cleanupExpiredRecitationAudio } from "@/lib/media/cleanup";

const TEACHER_ID = "11111111-1111-4111-8111-111111111111";
const STUDENT_ID = "22222222-2222-4222-8222-222222222222";
const COURSE_ID = "33333333-3333-4333-8333-333333333333";
const SUB_ID = "44444444-4444-4444-8444-444444444444";
const MEDIA_ID = "55555555-5555-4555-8555-555555555555";
const CONSENT_ID = "66666666-6666-4666-8666-666666666666";

describe("Phase 2 Fixes Verification (TDD pre/post)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.profiles.clear();
    state.enrollments = [];
    state.courses = [];
    state.teacherStudentAssignments = [];
    state.hifzAssignments = [];
    state.recitationSubmissions = [];
    state.guardianConsents = [];
    state.mediaAssets = [];
    state.storageRemoveError = null;
    state.storageRemoveCalls = 0;
    state.queryLog = [];
    state.siteSettingsRow = {
      recitation_retention_days_reviewed: 90,
      recitation_retention_days_unreviewed: 180,
    };

    mockHasPermission.mockReturnValue(false);
    mockGetSiteConfig.mockResolvedValue({
      ...DEFAULT_SITE_CONFIG,
      recitationRecordingLegalApproved: true,
      recitationRetentionDaysReviewed: 90,
      recitationRetentionDaysUnreviewed: 180,
      visibilityRegistry: {
        ...DEFAULT_SITE_CONFIG.visibilityRegistry,
        module_hifz_tracker: true,
        module_recitation_submissions: true,
      },
    });
  });

  it("Fix 1a: rejects createHifzAssignmentAction when teacher has NO active enrollment or explicit assignment for student", async () => {
    mockGetAuthSessionContext.mockResolvedValue({
      realUser: {
        userId: TEACHER_ID,
        isTeacher: true,
        isSuspended: false,
        roleSlug: "teacher",
      },
      effectiveUser: {
        userId: TEACHER_ID,
        isTeacher: true,
        isSuspended: false,
        roleSlug: "teacher",
      },
      isImpersonating: false,
    });
    state.profiles.set(STUDENT_ID, { id: STUDENT_ID, deleted_at: null });

    const res = await createHifzAssignmentAction({
      studentId: STUDENT_ID,
      assignmentType: "hifz",
      fromSurah: 1,
      fromAyah: 1,
      toSurah: 1,
      toAyah: 7,
    });

    expect(res.ok).toBe(false);
  });

  it("Fix 1b: revokes teacher audio URL access once student enrollment ends", async () => {
    mockGetAuthSessionContext.mockResolvedValue({
      realUser: {
        userId: TEACHER_ID,
        isTeacher: true,
        isSuspended: false,
        roleSlug: "teacher",
      },
      effectiveUser: {
        userId: TEACHER_ID,
        isTeacher: true,
        isSuspended: false,
        roleSlug: "teacher",
      },
      isImpersonating: false,
    });
    state.courses.push({
      id: COURSE_ID,
      teacher_id: TEACHER_ID,
      deleted_at: null,
    });
    state.enrollments.push({
      id: "enr-1",
      course_id: COURSE_ID,
      user_id: STUDENT_ID,
      status: "revoked", // Relationship ended!
      expires_at: null,
      deleted_at: null,
    });
    state.mediaAssets.push({
      id: MEDIA_ID,
      bucket: "recitations",
      storage_path: `${STUDENT_ID}/audio.webm`,
      deleted_at: null,
    });
    state.recitationSubmissions.push({
      id: SUB_ID,
      student_id: STUDENT_ID,
      teacher_id: TEACHER_ID,
      audio_media_id: MEDIA_ID,
      audio_deleted_at: null,
      teacher_feedback_notes: [],
      deleted_at: null,
    });

    const req = new NextRequest(
      `http://localhost/api/hifz/recitation-url?submissionId=${SUB_ID}`
    );
    const res = await getRecitationUrl(req);
    expect(res.status).toBe(403);
  });

  it("Fix 2: treats currentYear - birthYear <= 18 (e.g. 2008 in 2026) as a minor", () => {
    expect(childSafety.isMinorBirthYear(2008, 2026)).toBe(true);
    expect(childSafety.isMinorBirthYear(2007, 2026)).toBe(false);
  });

  it("Fix 3: filters expired recitations in DB query ordered oldest-first and loops in batches until none remain", async () => {
    state.siteSettingsRow = {
      recitation_retention_days_reviewed: 90,
      recitation_retention_days_unreviewed: 180,
    };
    const expiredDate = "2026-01-01T00:00:00.000Z";
    for (let i = 0; i < 150; i++) {
      const mId = `m-${i}`;
      state.mediaAssets.push({
        id: mId,
        bucket: "recitations",
        storage_path: `u/${i}.webm`,
        deleted_at: null,
      });
      state.recitationSubmissions.push({
        id: `s-${i}`,
        audio_media_id: mId,
        audio_deleted_at: null,
        deleted_at: null,
        reviewed_at: expiredDate,
        created_at: expiredDate,
        teacher_feedback_notes: [],
      });
    }

    const summary = await cleanupExpiredRecitationAudio();
    const recQueries = state.queryLog.filter(
      (q) => q.table === "recitation_submissions" && q.ops.includes("select")
    );
    expect(recQueries[0]?.ops.some((op) => op.startsWith("or:"))).toBe(true);
    expect(
      recQueries[0]?.ops.some((op) => op.startsWith("order:created_at:asc"))
    ).toBe(true);
    // Must loop past single batch size and purge all 150 expired recordings
    expect(recQueries.length).toBeGreaterThanOrEqual(2);
    expect(summary.purgedCount).toBe(150);
  });

  it("Fix 4: withdrawal, student delete, and cleanup fail closed without marking deleted when storage removal fails", async () => {
    mockGetAuthSessionContext.mockResolvedValue({
      realUser: {
        userId: STUDENT_ID,
        isTeacher: false,
        isSuspended: false,
        roleSlug: "student",
      },
      effectiveUser: {
        userId: STUDENT_ID,
        isTeacher: false,
        isSuspended: false,
        roleSlug: "student",
      },
      isImpersonating: false,
    });
    state.storageRemoveError = { message: "Storage unreachable" };
    state.mediaAssets.push({
      id: MEDIA_ID,
      bucket: "recitations",
      storage_path: `${STUDENT_ID}/clip.webm`,
      uploaded_by: STUDENT_ID,
      deleted_at: null,
    });
    state.guardianConsents.push({
      id: CONSENT_ID,
      student_id: STUDENT_ID,
      status: "approved",
      created_at: "2026-12-01T00:00:00.000Z",
    });
    state.recitationSubmissions.push({
      id: SUB_ID,
      student_id: STUDENT_ID,
      teacher_id: TEACHER_ID,
      audio_media_id: MEDIA_ID,
      audio_deleted_at: null,
      deleted_at: null,
      reviewed_at: "2026-01-01T00:00:00.000Z",
      created_at: "2026-01-01T00:00:00.000Z",
      teacher_feedback_notes: [],
    });

    const delRes = await deleteMyRecitationRecordingAction(SUB_ID);
    expect(delRes.ok).toBe(false);
    expect(state.recitationSubmissions[0]!.audio_deleted_at).toBeNull();
    expect(state.recitationSubmissions[0]!.audio_media_id).toBe(MEDIA_ID);

    const wRes = await withdrawGuardianConsentAction();
    expect(wRes.ok).toBe(false);
    expect(state.guardianConsents[0]!.status).toBe("approved");
    expect(state.recitationSubmissions[0]!.audio_deleted_at).toBeNull();

    const cleanSummary = await cleanupExpiredRecitationAudio();
    expect(cleanSummary.purgedCount).toBe(0);
    expect(state.recitationSubmissions[0]!.audio_deleted_at).toBeNull();
    expect(state.storageRemoveCalls).toBeGreaterThanOrEqual(4); // verifies retries ran
  });

  it("Fix 5: withdrawGuardianConsentAction and deleteMyRecitationRecordingAction still succeed when hifz & recording modules are disabled", async () => {
    mockGetSiteConfig.mockResolvedValue({
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: {
        ...DEFAULT_SITE_CONFIG.visibilityRegistry,
        module_hifz_tracker: false,
        module_recitation_submissions: false,
      },
    });
    mockGetAuthSessionContext.mockResolvedValue({
      realUser: {
        userId: STUDENT_ID,
        isTeacher: false,
        isSuspended: false,
        roleSlug: "student",
      },
      effectiveUser: {
        userId: STUDENT_ID,
        isTeacher: false,
        isSuspended: false,
        roleSlug: "student",
      },
      isImpersonating: false,
    });
    state.mediaAssets.push({
      id: MEDIA_ID,
      bucket: "recitations",
      storage_path: `${STUDENT_ID}/clip.webm`,
      uploaded_by: STUDENT_ID,
      deleted_at: null,
    });
    state.recitationSubmissions.push({
      id: SUB_ID,
      student_id: STUDENT_ID,
      teacher_id: TEACHER_ID,
      audio_media_id: MEDIA_ID,
      audio_deleted_at: null,
      deleted_at: null,
    });
    state.guardianConsents.push({
      id: CONSENT_ID,
      student_id: STUDENT_ID,
      status: "approved",
      created_at: "2026-12-01T00:00:00.000Z",
    });

    const delRes = await deleteMyRecitationRecordingAction(SUB_ID);
    expect(delRes.ok).toBe(true);

    const wRes = await withdrawGuardianConsentAction();
    expect(wRes.ok).toBe(true);
  });

  it("Fix 6: generates consent text dynamically from retention settings, bumps version, and requires new consent when retention increases", () => {
    const fn = (childSafety as Record<string, unknown>)
      .buildGuardianConsentText;
    expect(typeof fn).toBe("function");
    const generated = (fn as (r: number, u: number) => string)(120, 365);
    expect(generated).toContain("١٢٠");
    expect(generated).toContain("٣٦٥");
    expect(generated).not.toContain("٩٠");

    const verFn = (childSafety as Record<string, unknown>)
      .buildGuardianConsentVersion;
    expect(typeof verFn).toBe("function");
    const ver1 = (verFn as (r: number, u: number) => string)(90, 180);
    const ver2 = (verFn as (r: number, u: number) => string)(120, 180);
    expect(ver1).not.toBe(ver2);

    const extendedEval = childSafety.evaluateRecitationRecordingEligibility({
      legalApproved: true,
      birthYear: 2014,
      consentStatus: "approved",
      currentYear: 2026,
      configuredRetentionReviewed: 120,
      configuredRetentionUnreviewed: 180,
      consentRetentionReviewedSnapshot: 90,
      consentRetentionUnreviewedSnapshot: 180,
    } as Parameters<
      typeof childSafety.evaluateRecitationRecordingEligibility
    >[0]);

    expect(extendedEval.allowed).toBe(false);
  });
});

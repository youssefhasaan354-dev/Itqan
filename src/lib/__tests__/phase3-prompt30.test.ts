import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SITE_CONFIG } from "@/config/site";

vi.mock("server-only", () => ({}));

const {
  mockGetAuthSessionContext,
  mockHasPermission,
  mockGetSiteConfig,
  mockWriteAuditLog,
  mockHasActiveTeacherStudentRelationship,
  state,
} = vi.hoisted(() => ({
  mockGetAuthSessionContext: vi.fn(),
  mockHasPermission: vi.fn(() => false),
  mockGetSiteConfig: vi.fn(),
  mockWriteAuditLog: vi.fn(),
  mockHasActiveTeacherStudentRelationship: vi.fn(async () => true),
  state: {
    liveSessions: [] as Array<Record<string, unknown>>,
    bookings: [] as Array<Record<string, unknown>>,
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

vi.mock("@/lib/supabase/site-settings", () => ({
  getSiteConfig: mockGetSiteConfig,
}));

vi.mock("@/lib/hifz/teacher-access", () => ({
  hasActiveTeacherStudentRelationship: mockHasActiveTeacherStudentRelationship,
}));

vi.mock("@/lib/supabase/admin", () => {
  function makeBuilder(table: string) {
    const filters: Array<(row: Record<string, unknown>) => boolean> = [];
    let isUpdate = false;
    let updatePayload: Record<string, unknown> | null = null;

    function getRows(): Array<Record<string, unknown>> {
      if (table === "live_sessions") return state.liveSessions;
      if (table === "bookings") return state.bookings;
      return [];
    }

    const builder: Record<string, unknown> = {
      select: () => builder,
      update: (payload: Record<string, unknown>) => {
        isUpdate = true;
        updatePayload = payload;
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      is: (col: string, val: unknown) => {
        filters.push((r) => (r[col] ?? null) === val);
        return builder;
      },
      maybeSingle: async () => {
        const matched = getRows().filter((r) => filters.every((f) => f(r)));
        return { data: matched[0] ?? null, error: null };
      },
      then: (resolve: (val: unknown) => void) => {
        const rows = getRows();
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        if (isUpdate && updatePayload) {
          for (const row of matched) {
            Object.assign(row, updatePayload);
          }
        }
        resolve({ data: matched, error: null });
      },
    };
    return builder;
  }

  return {
    createSupabaseAdminClient: () => ({
      from: (table: string) => makeBuilder(table),
    }),
  };
});

import {
  markSessionAttendanceAction,
  updateSessionNotesAction,
} from "@/features/teacher/teacher-actions";

const TEACHER_A_ID = "11111111-1111-4111-8111-111111111111";
const TEACHER_B_ID = "22222222-2222-4222-8222-222222222222";
const STUDENT_A_ID = "33333333-3333-4333-8333-333333333333";
const SESSION_A_ID = "44444444-4444-4444-8444-444444444444";
const BOOKING_A_ID = "55555555-5555-4555-8555-555555555555";
const COURSE_A_ID = "66666666-6666-4666-8666-666666666666";

function setTeacherContext(userId: string, isTeacher = true) {
  mockGetAuthSessionContext.mockResolvedValue({
    isImpersonating: false,
    realUser: {
      userId,
      fullName: "معلم",
      roleSlug: isTeacher ? "teacher" : "student",
      isTeacher,
      isSuspended: false,
      permissions: [],
    },
    effectiveUser: {
      userId,
      fullName: "معلم",
      roleSlug: isTeacher ? "teacher" : "student",
      isTeacher,
      isSuspended: false,
      permissions: [],
    },
  });
}

describe("Prompt 3.0 Phase 3 — Teacher Area Actions & Isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.liveSessions = [
      {
        id: SESSION_A_ID,
        teacher_id: TEACHER_A_ID,
        course_id: COURSE_A_ID,
        teacher_session_notes: null,
        deleted_at: null,
      },
    ];
    state.bookings = [
      {
        id: BOOKING_A_ID,
        session_id: SESSION_A_ID,
        user_id: STUDENT_A_ID,
        status: "confirmed",
        attendance_status: "pending",
        attendance_notes: null,
        attendance_marked_by: null,
        attendance_marked_at: null,
      },
    ];

    mockHasPermission.mockReturnValue(false);
    mockHasActiveTeacherStudentRelationship.mockResolvedValue(true);
    mockGetSiteConfig.mockResolvedValue({
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: {
        ...DEFAULT_SITE_CONFIG.visibilityRegistry,
        module_teacher_area: true,
      },
    });
  });

  it("rejects teacher session notes & attendance actions when module_teacher_area flag is OFF", async () => {
    setTeacherContext(TEACHER_A_ID, true);
    mockGetSiteConfig.mockResolvedValue({
      ...DEFAULT_SITE_CONFIG,
      visibilityRegistry: {
        ...DEFAULT_SITE_CONFIG.visibilityRegistry,
        module_teacher_area: false,
      },
    });

    const notesRes = await updateSessionNotesAction({
      sessionId: SESSION_A_ID,
      teacherSessionNotes: "ملخص الحلقة",
    });
    expect(notesRes.ok).toBe(false);

    const attRes = await markSessionAttendanceAction({
      sessionId: SESSION_A_ID,
      bookingId: BOOKING_A_ID,
      attendanceStatus: "present",
    });
    expect(attRes.ok).toBe(false);
  });

  it("blocks a student and blocks teacherB from modifying teacherA's session notes or attendance", async () => {
    setTeacherContext(STUDENT_A_ID, false);
    const studentRes = await updateSessionNotesAction({
      sessionId: SESSION_A_ID,
      teacherSessionNotes: "حاول الطالب التعديل",
    });
    expect(studentRes.ok).toBe(false);

    setTeacherContext(TEACHER_B_ID, true);
    const otherTeacherNotes = await updateSessionNotesAction({
      sessionId: SESSION_A_ID,
      teacherSessionNotes: "تعديل من معلم آخر",
    });
    expect(otherTeacherNotes.ok).toBe(false);

    const otherTeacherAtt = await markSessionAttendanceAction({
      sessionId: SESSION_A_ID,
      bookingId: BOOKING_A_ID,
      attendanceStatus: "present",
    });
    expect(otherTeacherAtt.ok).toBe(false);
    expect(state.bookings[0]?.attendance_status).toBe("pending");
  });

  it("rejects marking attendance for cancelled bookings or ended student relationships", async () => {
    setTeacherContext(TEACHER_A_ID, true);

    state.bookings[0]!.status = "cancelled";
    const cancelledRes = await markSessionAttendanceAction({
      sessionId: SESSION_A_ID,
      bookingId: BOOKING_A_ID,
      attendanceStatus: "present",
    });
    expect(cancelledRes.ok).toBe(false);

    state.bookings[0]!.status = "confirmed";
    mockHasActiveTeacherStudentRelationship.mockResolvedValue(false);
    const endedRelRes = await markSessionAttendanceAction({
      sessionId: SESSION_A_ID,
      bookingId: BOOKING_A_ID,
      attendanceStatus: "absent",
    });
    expect(endedRelRes.ok).toBe(false);
  });

  it("allows teacherA to update session notes and mark student attendance with audit logging", async () => {
    setTeacherContext(TEACHER_A_ID, true);

    const notesRes = await updateSessionNotesAction({
      sessionId: SESSION_A_ID,
      teacherSessionNotes: "تمت مراجعة سورة الملك حتى الآية 15",
    });
    expect(notesRes.ok).toBe(true);
    expect(state.liveSessions[0]?.teacher_session_notes).toBe(
      "تمت مراجعة سورة الملك حتى الآية 15"
    );

    const attRes = await markSessionAttendanceAction({
      sessionId: SESSION_A_ID,
      bookingId: BOOKING_A_ID,
      attendanceStatus: "present",
      attendanceNotes: "مشاركة ممتازة",
    });
    expect(attRes.ok).toBe(true);
    expect(state.bookings[0]?.attendance_status).toBe("present");
    expect(state.bookings[0]?.attendance_notes).toBe("مشاركة ممتازة");
    expect(state.bookings[0]?.attendance_marked_by).toBe(TEACHER_A_ID);
    expect(mockWriteAuditLog).toHaveBeenCalledTimes(2);
  });
});

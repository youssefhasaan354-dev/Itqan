import {
  SessionsClient,
  type AdminSessionRow,
} from "@/features/admin/sessions-client";
import { hasPermission, requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminSessionsPage() {
  const ctx = await requireAdminPageAccess("sessions.write");
  const admin = createSupabaseAdminClient();
  const isAdminMgr = hasPermission(ctx.effectiveUser, "sessions.write");

  const sessionsQuery = admin
    .from("live_sessions")
    .select("*")
    .order("starts_at", { ascending: false })
    .limit(200);

  if (!isAdminMgr) {
    sessionsQuery.eq("teacher_id", ctx.effectiveUser.userId);
  }

  const [sessionsRes, teachersRes, coursesRes] = await Promise.all([
    sessionsQuery,
    admin
      .from("profiles")
      .select("id, full_name")
      .is("deleted_at", null)
      .order("full_name", { ascending: true })
      .limit(100),
    admin
      .from("courses")
      .select("id, title_ar")
      .is("deleted_at", null)
      .order("title_ar", { ascending: true }),
  ]);

  const teacherMap = new Map(
    (teachersRes.data ?? []).map((t) => [t.id, t.full_name])
  );

  const initialSessions: AdminSessionRow[] = (sessionsRes.data ?? []).map(
    (s) => ({
      id: s.id,
      courseId: s.course_id,
      teacherId: s.teacher_id,
      teacherName: teacherMap.get(s.teacher_id) ?? "المعلم",
      titleAr: s.title_ar,
      descriptionAr: s.description_ar ?? "",
      startsAt: s.starts_at,
      endsAt: s.ends_at,
      maxCapacity: s.max_capacity,
      meetingProvider: s.meeting_provider,
      hasMeetingUrl: Boolean(s.meeting_url_encrypted),
      recordingMediaId: s.recording_media_id,
      recordingUrl: s.recording_url ?? "",
      isPublicPreview: s.is_public_preview,
      status: s.status,
      deletedAt: s.deleted_at,
    })
  );

  return (
    <SessionsClient
      initialSessions={initialSessions}
      teachers={(teachersRes.data ?? []).map((t) => ({
        id: t.id,
        fullName: t.full_name,
      }))}
      courses={(coursesRes.data ?? []).map((c) => ({
        id: c.id,
        titleAr: c.title_ar,
      }))}
      defaultTeacherId={ctx.effectiveUser.userId}
    />
  );
}

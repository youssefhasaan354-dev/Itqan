import type { Metadata } from "next";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { TeacherSessionsClient } from "@/features/teacher/teacher-sessions-client";
import {
  loadTeacherSessionsDetail,
  requireTeacherRouteContext,
} from "@/lib/teacher/teacher-data";

export const metadata: Metadata = {
  title: "الحلقات والحضور | بوابة المعلم",
};

export const dynamic = "force-dynamic";

export default async function TeacherSessionsPage() {
  const { ctx, teacherId, moduleTeacherAreaEnabled, liveSessionsEnabled } =
    await requireTeacherRouteContext("/teacher/sessions", true);

  const sessions = await loadTeacherSessionsDetail(teacherId);

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <TeacherShell
        teacherName={ctx.effectiveUser.fullName}
        activeTab="sessions"
        moduleTeacherAreaEnabled={moduleTeacherAreaEnabled}
        subtitle="إدارة ملاحظات الحلقات وتسجيل حضور الطلاب المشاركين في حلقاتك."
      />

      <TeacherSessionsClient
        sessions={sessions}
        liveSessionsEnabled={liveSessionsEnabled}
      />
    </div>
  );
}

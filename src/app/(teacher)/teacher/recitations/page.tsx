import type { Metadata } from "next";
import { TeacherShell } from "@/components/teacher/teacher-shell";
import { TeacherHifzSection } from "@/features/hifz/teacher-hifz-section";
import {
  loadTeacherRecitationsWorkspace,
  requireTeacherRouteContext,
} from "@/lib/teacher/teacher-data";

export const metadata: Metadata = {
  title: "مراجعة التلاوات | بوابة المعلم",
};

export const dynamic = "force-dynamic";

export default async function TeacherRecitationsPage() {
  const { ctx, teacherId, hifzTrackerEnabled, moduleTeacherAreaEnabled } =
    await requireTeacherRouteContext("/teacher/recitations", true);

  const workspace = await loadTeacherRecitationsWorkspace(
    teacherId,
    ctx.effectiveUser.fullName
  );

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      <TeacherShell
        teacherName={ctx.effectiveUser.fullName}
        activeTab="recitations"
        moduleTeacherAreaEnabled={moduleTeacherAreaEnabled}
        subtitle="طابور مراجعة التلاوات مرتب حسب الأقدم انتظاراً، مع تقييم الحفظ وجدولة المراجعة وتكليف الأوراد."
      />

      {!hifzTrackerEnabled && (
        <div
          role="status"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-4 text-xs text-[var(--text-secondary)]"
        >
          وحدة متابعة الحفظ للطلاب مخفية في الواجهة العامة حالياً؛ يمكنك من هنا
          متابعة التسجيلات والأوراد المرتبطة بطلابك مباشرة.
        </div>
      )}

      <TeacherHifzSection
        students={workspace.students}
        assignments={workspace.assignments}
        submissions={workspace.submissions}
      />
    </div>
  );
}

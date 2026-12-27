import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Award, BookOpen, ShieldCheck, Users } from "lucide-react";
import { ParentLinksAdminPanel } from "@/features/admin/parent-links-panel";
import { formatCairoDate } from "@/lib/academy/timezone";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminUserDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireAdminPageAccess("users.read");
  const { id } = await params;

  const admin = createSupabaseAdminClient();
  const { data: profile } = await admin
    .from("profiles")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!profile) notFound();

  const [
    enrollmentsRes,
    progressRes,
    ordersRes,
    certsRes,
    ijazahRes,
    membershipsRes,
    attendanceRes,
    parentLinksRes,
    teacherHalaqatRes,
    teacherSessionsRes,
  ] = await Promise.all([
    admin
      .from("enrollments")
      .select("id, course_id, status, created_at, expires_at")
      .eq("user_id", id)
      .is("deleted_at", null),
    admin.from("progress").select("id, completed").eq("user_id", id),
    admin
      .from("orders")
      .select("id, total_cents, currency, status, created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    admin
      .from("certificates")
      .select("id, verification_code, course_title_snapshot, issued_at")
      .eq("user_id", id),
    admin
      .from("ijazah_records")
      .select("id, verification_code, riwaya_label_ar, issued_at")
      .eq("user_id", id),
    admin
      .from("halaqa_members")
      .select("halaqa_id, status, joined_at")
      .eq("user_id", id),
    admin.from("halaqa_attendance").select("status").eq("user_id", id),
    admin
      .from("parent_child_links")
      .select("id, parent_id, status")
      .eq("child_id", id),
    profile.is_teacher
      ? admin
          .from("halaqat")
          .select("id, title_ar, status, schedule_ar")
          .eq("teacher_id", id)
          .is("deleted_at", null)
      : Promise.resolve({ data: [] }),
    profile.is_teacher
      ? admin
          .from("live_sessions")
          .select("id, title_ar, starts_at, status")
          .eq("teacher_id", id)
          .is("deleted_at", null)
          .order("starts_at", { ascending: false })
          .limit(10)
      : Promise.resolve({ data: [] }),
  ]);

  const completedLessons = (progressRes.data ?? []).filter(
    (p) => p.completed
  ).length;
  const totalAttendance = attendanceRes.data ?? [];
  const presentCount = totalAttendance.filter(
    (a) => a.status === "present"
  ).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link
            href="/admin/users"
            className="mb-2 inline-flex items-center gap-1 text-xs text-[var(--accent-gold)]"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            <span>العودة للمستخدمين</span>
          </Link>
          <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
            {profile.full_name || "مستخدم بدون اسم"}
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            انضم في: {formatCairoDate(profile.created_at)} ·{" "}
            {profile.is_teacher ? "معلم" : "طالب"} ·{" "}
            {profile.is_suspended ? "معلّق" : "نشط"}
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">التسجيلات النشطة</p>
          <p className="font-display mt-1 text-2xl font-bold">
            {
              (enrollmentsRes.data ?? []).filter((e) => e.status === "active")
                .length
            }
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">الدروس المكتملة</p>
          <p className="font-display mt-1 text-2xl font-bold">
            {completedLessons}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">سجل الحضور</p>
          <p className="font-display mt-1 text-2xl font-bold">
            {presentCount} / {totalAttendance.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <p className="text-xs text-[var(--text-muted)]">الشهادات والإجازات</p>
          <p className="font-display mt-1 text-2xl font-bold">
            {(certsRes.data ?? []).length + (ijazahRes.data ?? []).length}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display flex items-center gap-2 text-base font-bold">
            <BookOpen className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>الطلبات والمدفوعات ({(ordersRes.data ?? []).length})</span>
          </h2>
          {(ordersRes.data ?? []).length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              لا توجد طلبات مسجلة.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {(ordersRes.data ?? []).map((o) => (
                <div
                  key={o.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  <span>
                    {(o.total_cents / 100).toFixed(2)} {o.currency}
                  </span>
                  <span className="text-[var(--text-muted)]">
                    {o.status} · {formatCairoDate(o.created_at)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display flex items-center gap-2 text-base font-bold">
            <Award className="h-4 w-4 text-[var(--accent-gold)]" />
            <span>الشهادات والإجازات</span>
          </h2>
          {(certsRes.data ?? []).length === 0 &&
          (ijazahRes.data ?? []).length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">
              لا توجد شهادات بعد.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {(certsRes.data ?? []).map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  <span className="font-medium">{c.course_title_snapshot}</span>
                  <span className="font-mono text-[11px]">
                    {c.verification_code}
                  </span>
                </div>
              ))}
              {(ijazahRes.data ?? []).map((ij) => (
                <div
                  key={ij.id}
                  className="flex items-center justify-between rounded-xl border border-[var(--border-gold)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  <span className="inline-flex items-center gap-1 font-medium">
                    <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                    <span>إجازة: {ij.riwaya_label_ar}</span>
                  </span>
                  <span className="font-mono text-[11px]">
                    {ij.verification_code}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5">
        <h2 className="font-display flex items-center gap-2 text-base font-bold">
          <Users className="h-4 w-4 text-[var(--accent-gold)]" />
          <span>عضوية الحلقات ({(membershipsRes.data ?? []).length})</span>
        </h2>
        {(membershipsRes.data ?? []).length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            غير مضاف لحلقة حالياً.
          </p>
        ) : (
          <div className="space-y-2 text-xs">
            {(membershipsRes.data ?? []).map((m) => (
              <div
                key={m.halaqa_id}
                className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
              >
                <span className="font-mono">{m.halaqa_id.slice(0, 8)}</span>
                <span>
                  {m.status} · {formatCairoDate(m.joined_at)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <ParentLinksAdminPanel childId={id} links={parentLinksRes.data ?? []} />

      {profile.is_teacher && (
        <section className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
          <h2 className="font-display text-base font-bold text-[var(--accent-gold)]">
            ملف المعلم: الحلقات والجلسات
          </h2>
          <div className="grid gap-4 text-xs sm:grid-cols-2">
            <div className="space-y-2">
              <p className="font-bold">
                الحلقات المسندة ({(teacherHalaqatRes.data ?? []).length})
              </p>
              {(teacherHalaqatRes.data ?? []).map((h) => (
                <div
                  key={h.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  {h.title_ar} — {h.status}
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <p className="font-bold">
                الجلسات ({(teacherSessionsRes.data ?? []).length})
              </p>
              {(teacherSessionsRes.data ?? []).map((s) => (
                <div
                  key={s.id}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-3 py-2"
                >
                  {s.title_ar} — {s.status}
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

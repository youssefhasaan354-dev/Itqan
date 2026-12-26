import { NextResponse } from "next/server";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { writeAuditLog } from "@/lib/audit";
import { getAuthSessionContext } from "@/lib/auth/session";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    return NextResponse.json(
      { error: "صفحة الملف الشخصي غير مفعّلة حالياً." },
      { status: 404 }
    );
  }

  if (!ctx) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول لتصدير بياناتك الشخصية." },
      { status: 401 }
    );
  }

  // Always scope export strictly to the real signed-in session user (not impersonation target unless desired; use real auth user + RLS client)
  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "تعذر الاتصال بقاعدة البيانات." },
      { status: 503 }
    );
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json(
      { error: "الجلسة منتهية؛ يُرجى إعادة تسجيل الدخول." },
      { status: 401 }
    );
  }

  const rl = await consumeRateLimit({
    bucketKey: `account-export:${user.id}`,
    limit: 5,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لطلبات تصدير البيانات مؤقتاً." },
      { status: 429 }
    );
  }

  // Every query executes on the user's RLS-enforced Supabase client with explicit user_id filtering
  const [
    profileRes,
    enrollmentsRes,
    progressRes,
    attemptsRes,
    bookmarksRes,
    notesRes,
    certificatesRes,
    bookingsRes,
    ordersRes,
    notificationsRes,
    searchHistoryRes,
    dailyStatsRes,
    deletionRequestsRes,
    guardianConsentsRes,
    hifzAssignmentsRes,
    recitationSubmissionsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, full_name, bio_ar, birth_year, daily_goal_minutes, streak_count, last_active_date, preferred_locale, preferred_reciter_id, hide_name_on_certificates, created_at, updated_at"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("enrollments")
      .select("id, course_id, source, status, enrolled_at, expires_at")
      .eq("user_id", user.id),
    supabase
      .from("progress")
      .select(
        "course_id, lesson_id, watched_seconds, completed, completed_at, updated_at"
      )
      .eq("user_id", user.id),
    supabase
      .from("attempts")
      .select("id, quiz_id, score_percentage, passed, started_at, submitted_at")
      .eq("user_id", user.id),
    supabase
      .from("bookmarks")
      .select(
        "id, target_type, surah_number, ayah_number, mushaf_page, label_ar, created_at"
      )
      .eq("user_id", user.id),
    supabase
      .from("notes")
      .select("id, lesson_id, ayah_id, body_text, created_at, updated_at")
      .eq("user_id", user.id)
      .is("deleted_at", null),
    supabase
      .from("certificates")
      .select(
        "id, verification_code, course_id, course_title_snapshot, issued_at, hide_student_name"
      )
      .eq("user_id", user.id),
    supabase
      .from("bookings")
      .select("id, session_id, status, created_at")
      .eq("user_id", user.id),
    supabase
      .from("orders")
      .select(
        "id, order_number, course_id, total_cents, currency, status, created_at"
      )
      .eq("user_id", user.id),
    supabase
      .from("notifications")
      .select("id, title_ar, body_ar, category, is_read, created_at")
      .eq("user_id", user.id)
      .is("deleted_at", null),
    supabase
      .from("user_search_history")
      .select("query_text, edition_slug, created_at")
      .eq("user_id", user.id),
    supabase
      .from("learning_daily_stats")
      .select(
        "activity_date, seconds_studied, lessons_completed, quizzes_submitted"
      )
      .eq("user_id", user.id),
    supabase
      .from("account_deletion_requests")
      .select("id, reason, status, retention_acknowledged, created_at")
      .eq("user_id", user.id),
    supabase
      .from("guardian_consents")
      .select(
        "id, guardian_name, guardian_relation, consent_text_version, status, recorded_at, approved_at, withdrawn_at"
      )
      .eq("student_id", user.id),
    supabase
      .from("hifz_assignments")
      .select(
        "id, assignment_type, from_surah, from_ayah, to_surah, to_ayah, due_date, next_review_date, status, teacher_notes, created_at"
      )
      .eq("student_id", user.id)
      .is("deleted_at", null),
    supabase
      .from("recitation_submissions")
      .select(
        "id, assignment_id, surah_number, from_ayah, to_ayah, grade, rating, teacher_feedback, status, reviewed_at, audio_deleted_at, created_at"
      )
      .eq("student_id", user.id)
      .is("deleted_at", null),
  ]);

  await writeAuditLog({
    actorId: user.id,
    action: "export_personal_data",
    entityType: "profiles",
    entityId: user.id,
  });

  const payload = {
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email ?? null,
    },
    profile: profileRes.data ?? null,
    enrollments: enrollmentsRes.data ?? [],
    progress: progressRes.data ?? [],
    quizAttempts: attemptsRes.data ?? [],
    bookmarks: bookmarksRes.data ?? [],
    notes: notesRes.data ?? [],
    certificates: certificatesRes.data ?? [],
    sessionBookings: bookingsRes.data ?? [],
    orders: ordersRes.data ?? [],
    notifications: notificationsRes.data ?? [],
    searchHistory: searchHistoryRes.data ?? [],
    dailyStats: dailyStatsRes.data ?? [],
    deletionRequests: deletionRequestsRes.data ?? [],
    guardianConsents: guardianConsentsRes.data ?? [],
    hifzAssignments: hifzAssignmentsRes.data ?? [],
    recitationSubmissions: recitationSubmissionsRes.data ?? [],
  };

  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="athar-account-export-${user.id.slice(0, 8)}.json"`,
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}

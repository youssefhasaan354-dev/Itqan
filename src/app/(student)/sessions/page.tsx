import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { StudentSessionsClient } from "@/features/account/sessions-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "حلقاتي المباشرة",
};

export const dynamic = "force-dynamic";

export default async function StudentSessionsPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_student_sessions")) {
    notFound();
  }
  if (!ctx) {
    redirect("/login?redirect=/sessions");
  }

  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const [sessionsRes, myBookingsRes, allBookingsRes, enrollRes] =
    await Promise.all([
      admin
        .from("live_sessions")
        .select(
          "id, course_id, title_ar, description_ar, starts_at, ends_at, max_capacity, status, recording_media_id"
        )
        .is("deleted_at", null)
        .neq("status", "cancelled")
        .order("starts_at", { ascending: true })
        .limit(60),
      admin.from("bookings").select("session_id, status").eq("user_id", userId),
      admin.from("bookings").select("session_id").eq("status", "confirmed"),
      admin
        .from("enrollments")
        .select("course_id, expires_at")
        .eq("user_id", userId)
        .eq("status", "active")
        .is("deleted_at", null),
    ]);

  const activeCourseIds = new Set(
    (enrollRes.data ?? [])
      .filter(
        (e) => !e.expires_at || new Date(e.expires_at).getTime() > Date.now()
      )
      .map((e) => e.course_id)
  );
  const myConfirmed = new Set(
    (myBookingsRes.data ?? [])
      .filter((b) => b.status === "confirmed")
      .map((b) => b.session_id)
  );
  const countsBySession = new Map<string, number>();
  for (const b of allBookingsRes.data ?? []) {
    countsBySession.set(
      b.session_id,
      (countsBySession.get(b.session_id) ?? 0) + 1
    );
  }

  const visibleSessions = (sessionsRes.data ?? []).filter(
    (s) =>
      myConfirmed.has(s.id) || !s.course_id || activeCourseIds.has(s.course_id)
  );

  // Resolve short-lived recording signed URLs ONLY for booked completed sessions
  const recordingUrlMap = new Map<string, string>();
  const recMediaIds = Array.from(
    new Set(
      visibleSessions
        .filter(
          (s) =>
            myConfirmed.has(s.id) &&
            s.status === "completed" &&
            s.recording_media_id
        )
        .map((s) => s.recording_media_id!)
    )
  );
  if (recMediaIds.length > 0) {
    const { data: assets } = await admin
      .from("media_assets")
      .select("id, bucket, storage_path")
      .in("id", recMediaIds);
    for (const a of assets ?? []) {
      const { data: signed } = await admin.storage
        .from(a.bucket)
        .createSignedUrl(a.storage_path, 3600);
      if (signed?.signedUrl) {
        recordingUrlMap.set(a.id, signed.signedUrl);
      }
    }
  }

  return (
    <StudentSessionsClient
      sessions={visibleSessions.map((s) => ({
        id: s.id,
        titleAr: s.title_ar,
        descriptionAr: s.description_ar,
        startsAt: s.starts_at,
        endsAt: s.ends_at,
        status: s.status,
        maxCapacity: s.max_capacity,
        bookedCount: countsBySession.get(s.id) ?? 0,
        isBookedByMe: myConfirmed.has(s.id),
        recordingUrl: s.recording_media_id
          ? (recordingUrlMap.get(s.recording_media_id) ?? null)
          : null,
      }))}
    />
  );
}

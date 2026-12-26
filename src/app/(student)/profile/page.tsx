import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { ProfileClient } from "@/features/account/profile-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "الملف الشخصي",
};

export const dynamic = "force-dynamic";

export default async function StudentProfilePage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_profile")) {
    notFound();
  }
  if (!ctx) {
    redirect("/login?redirect=/profile");
  }

  const userId = ctx.effectiveUser.userId;
  const admin = createSupabaseAdminClient();

  const [
    profileRes,
    recitersRes,
    deletionRes,
    guardianConsentRes,
    recordingsRes,
    surahsRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "full_name, avatar_media_id, birth_year, daily_goal_minutes, preferred_reciter_id, hide_name_on_certificates, email_opt_in_reminders"
      )
      .eq("id", userId)
      .maybeSingle(),
    admin
      .from("reciters")
      .select("id, name_ar, style_ar")
      .eq("is_active", true)
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    admin
      .from("account_deletion_requests")
      .select("id, reason, created_at")
      .eq("user_id", userId)
      .eq("status", "pending")
      .maybeSingle(),
    admin
      .from("guardian_consents")
      .select("id, guardian_name, status, consent_text_version")
      .eq("student_id", userId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("recitation_submissions")
      .select(
        "id, surah_number, from_ayah, to_ayah, audio_media_id, audio_deleted_at, grade, created_at"
      )
      .eq("student_id", userId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(50),
    admin.from("surahs").select("number, name_ar"),
  ]);

  const surahMap = new Map(
    (surahsRes.data ?? []).map((s) => [s.number, s.name_ar])
  );

  let avatarSignedUrl: string | null = null;
  if (profileRes.data?.avatar_media_id) {
    const { data: mediaRow } = await admin
      .from("media_assets")
      .select("bucket, storage_path")
      .eq("id", profileRes.data.avatar_media_id)
      .is("deleted_at", null)
      .maybeSingle();

    if (mediaRow?.bucket === "user-avatars") {
      const { data: signed } = await admin.storage
        .from("user-avatars")
        .createSignedUrl(mediaRow.storage_path, 300);
      avatarSignedUrl = signed?.signedUrl ?? null;
    }
  }

  return (
    <ProfileClient
      initialProfile={{
        fullName: profileRes.data?.full_name ?? ctx.effectiveUser.fullName,
        email: ctx.effectiveUser.email,
        dailyGoalMinutes: profileRes.data?.daily_goal_minutes ?? 15,
        preferredReciterId: profileRes.data?.preferred_reciter_id ?? null,
        hideNameOnCertificates:
          profileRes.data?.hide_name_on_certificates === true,
        emailOptInReminders: profileRes.data?.email_opt_in_reminders !== false,
        avatarSignedUrl,
        birthYear: profileRes.data?.birth_year ?? null,
      }}
      reciters={(recitersRes.data ?? []).map((r) => ({
        id: r.id,
        nameAr: r.name_ar,
        styleAr: r.style_ar,
      }))}
      pendingDeletionRequest={
        deletionRes.data
          ? {
              id: deletionRes.data.id,
              reason: deletionRes.data.reason,
              createdAt: deletionRes.data.created_at,
            }
          : null
      }
      guardianConsent={
        guardianConsentRes.data
          ? {
              id: guardianConsentRes.data.id,
              guardianName: guardianConsentRes.data.guardian_name,
              status: guardianConsentRes.data.status,
              version: guardianConsentRes.data.consent_text_version,
            }
          : null
      }
      recitationRecordings={(recordingsRes.data ?? []).map((r) => ({
        id: r.id,
        surahNameAr: surahMap.get(r.surah_number) ?? `سورة ${r.surah_number}`,
        fromAyah: r.from_ayah,
        toAyah: r.to_ayah,
        hasAudio: Boolean(r.audio_media_id) && !r.audio_deleted_at,
        createdAt: r.created_at,
      }))}
    />
  );
}

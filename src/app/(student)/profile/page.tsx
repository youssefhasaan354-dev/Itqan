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

  const [profileRes, recitersRes, deletionRes] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "full_name, avatar_media_id, daily_goal_minutes, preferred_reciter_id, hide_name_on_certificates"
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
  ]);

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
        avatarSignedUrl,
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
    />
  );
}

import "server-only";

import { getPublicEnv, getServerEnv } from "@/config/env";
import { getAuthSessionContext, hasPermission } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const DEFAULT_LESSON_MEDIA_SIGNED_URL_SECONDS = 7200; // 2 hours
export const DEFAULT_VIDEO_SIGNED_URL_SECONDS = 900; // 15 minutes (short-lived for video)

export function getLessonMediaSignedUrlTtlSeconds(
  purpose: "video" | "audio" | "resource" | "quiz_audio" = "audio"
): number {
  const env = getServerEnv();
  if (purpose === "video") {
    return env.VIDEO_SIGNED_URL_TTL_SECONDS ?? DEFAULT_VIDEO_SIGNED_URL_SECONDS;
  }
  return (
    env.LESSON_SIGNED_URL_TTL_SECONDS ?? DEFAULT_LESSON_MEDIA_SIGNED_URL_SECONDS
  );
}

export function buildPublicAssetUrl(storagePath: string): string | null {
  const pubEnv = getPublicEnv();
  if (!pubEnv.NEXT_PUBLIC_SUPABASE_URL || !storagePath) return null;
  const base = pubEnv.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, "");
  const clean = storagePath.replace(/^\/+/, "");
  return `${base}/storage/v1/object/public/public-assets/${clean}`;
}

/**
 * Generates a configurable Signed URL (default 2 hours / 7200s) for a private
 * lesson media asset ONLY after confirming the caller is enrolled (via `auth_is_enrolled`),
 * accessing a published free preview lesson, teaching the course, or holding
 * `courses.read` / `media.write`.
 */
export async function getAuthorizedLessonMediaUrl(params: {
  lessonId: string;
  mediaId: string;
  purpose?: "video" | "audio" | "resource" | "quiz_audio";
  quizId?: string;
}): Promise<
  | { ok: true; url: string; expiresInSeconds: number }
  | { ok: false; error: string }
> {
  const admin = createSupabaseAdminClient();
  const { data: lesson } = await admin
    .from("lessons")
    .select(
      "id, course_id, status, is_free_preview, deleted_at, audio_media_id, video_media_id"
    )
    .eq("id", params.lessonId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!lesson) {
    return { ok: false, error: "الدرس غير موجود." };
  }

  const { data: media } = await admin
    .from("media_assets")
    .select("id, bucket, storage_path, status, deleted_at")
    .eq("id", params.mediaId)
    .is("deleted_at", null)
    .maybeSingle();

  if (!media || media.status !== "ready") {
    return { ok: false, error: "الملف غير متاح حالياً." };
  }

  // Verify the requested media actually belongs to the lesson, its resources, or a linked quiz question
  const isDirectLessonMedia =
    lesson.audio_media_id === media.id || lesson.video_media_id === media.id;
  let isLessonResource = false;
  let isQuizQuestionAudio = false;
  if (!isDirectLessonMedia) {
    const { data: resRow } = await admin
      .from("lesson_resources")
      .select("id")
      .eq("lesson_id", lesson.id)
      .eq("media_id", media.id)
      .is("deleted_at", null)
      .maybeSingle();
    isLessonResource = Boolean(resRow);
  }

  if (!isDirectLessonMedia && !isLessonResource && params.quizId) {
    const { data: qRow } = await admin
      .from("quizzes")
      .select("id, course_id, deleted_at")
      .eq("id", params.quizId)
      .eq("course_id", lesson.course_id)
      .is("deleted_at", null)
      .maybeSingle();
    if (qRow) {
      const { data: quesRow } = await admin
        .from("questions")
        .select("id")
        .eq("quiz_id", qRow.id)
        .eq("audio_media_id", media.id)
        .is("deleted_at", null)
        .maybeSingle();
      isQuizQuestionAudio = Boolean(quesRow);
    }
  }

  if (!isDirectLessonMedia && !isLessonResource && !isQuizQuestionAudio) {
    return { ok: false, error: "الملف غير مرتبط بهذا الدرس." };
  }

  const { data: course } = await admin
    .from("courses")
    .select("id, teacher_id, status, deleted_at")
    .eq("id", lesson.course_id)
    .is("deleted_at", null)
    .maybeSingle();

  if (!course) {
    return { ok: false, error: "الدورة غير موجودة." };
  }

  const authCtx = await getAuthSessionContext();
  const effectiveUser = authCtx?.effectiveUser ?? null;

  const isPrivileged =
    effectiveUser !== null &&
    (hasPermission(effectiveUser, "courses.read") ||
      hasPermission(effectiveUser, "media.write") ||
      course.teacher_id === effectiveUser.userId);

  let isAuthorized = isPrivileged;

  if (!isAuthorized) {
    // Public / student callers can ONLY access published lessons inside published courses
    if (lesson.status !== "published" || course.status !== "published") {
      return { ok: false, error: "هذا الدرس غير منشور حالياً." };
    }

    if (lesson.is_free_preview && !isQuizQuestionAudio) {
      isAuthorized = true;
    } else if (effectiveUser) {
      // Check enrollment using user-scoped RPC auth_is_enrolled when not impersonating,
      // or direct active enrollment match for the effective user (supports impersonation safely).
      if (authCtx && !authCtx.isImpersonating) {
        const userClient = await createSupabaseServerClient();
        if (userClient) {
          const { data: enrolled } = await userClient.rpc("auth_is_enrolled", {
            p_course_id: course.id,
          });
          isAuthorized = Boolean(enrolled);
        }
      } else {
        const { data: enrollment } = await admin
          .from("enrollments")
          .select("id, expires_at")
          .eq("user_id", effectiveUser.userId)
          .eq("course_id", course.id)
          .eq("status", "active")
          .is("deleted_at", null)
          .maybeSingle();

        isAuthorized =
          Boolean(enrollment) &&
          (!enrollment?.expires_at ||
            new Date(enrollment.expires_at).getTime() > Date.now());
      }
    }
  }

  if (!isAuthorized) {
    return { ok: false, error: "يجب الاشتراك في الدورة للوصول إلى هذا الملف." };
  }

  const ttlSeconds = getLessonMediaSignedUrlTtlSeconds(
    params.purpose ?? (lesson.video_media_id === media.id ? "video" : "audio")
  );

  if (media.bucket === "public-assets") {
    const pubUrl = buildPublicAssetUrl(media.storage_path);
    return pubUrl
      ? {
          ok: true,
          url: pubUrl,
          expiresInSeconds: ttlSeconds,
        }
      : { ok: false, error: "تعذر إنشاء رابط الملف." };
  }

  const { data: signed, error: signErr } = await admin.storage
    .from(media.bucket)
    .createSignedUrl(media.storage_path, ttlSeconds);

  if (signErr || !signed?.signedUrl) {
    return { ok: false, error: "تعذر توليد رابط التشغيل المؤقت." };
  }

  return {
    ok: true,
    url: signed.signedUrl,
    expiresInSeconds: ttlSeconds,
  };
}

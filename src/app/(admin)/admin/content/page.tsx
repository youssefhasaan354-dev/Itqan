import { getPublicEnv } from "@/config/env";
import { ContentLibraryClient } from "@/features/admin/content-client";
import { hasPermission, requireAdminPageAccess } from "@/lib/auth/session";
import { ayahRefsArraySchema, type AyahReference } from "@/lib/quran/refs";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export default async function AdminContentPage() {
  const [authCtx, siteConfig] = await Promise.all([
    requireAdminPageAccess("courses.read"),
    getSiteConfig(),
  ]);

  const admin = createSupabaseAdminClient();
  const pubEnv = getPublicEnv();
  const supabaseBase =
    pubEnv.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "") ?? "";

  const [
    tracksRes,
    coursesRes,
    modulesRes,
    lessonsRes,
    resourcesRes,
    mediaRes,
    teachersRes,
    brokenLinksRes,
  ] = await Promise.all([
    admin
      .from("tracks")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("courses")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("modules")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("lessons")
      .select("*")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    admin
      .from("lesson_resources")
      .select(
        "id, lesson_id, title_ar, external_url, provider, resource_kind, sort_order"
      )
      .is("deleted_at", null)
      .not("external_url", "is", null)
      .order("sort_order", { ascending: true }),
    admin
      .from("media_assets")
      .select("*")
      .is("deleted_at", null)
      .eq("status", "ready")
      .order("created_at", { ascending: false })
      .limit(120),
    admin
      .from("profiles")
      .select("id, full_name, is_teacher, teacher_title_ar")
      .is("deleted_at", null)
      .eq("is_suspended", false)
      .order("created_at", { ascending: true }),
    admin
      .from("broken_link_checks")
      .select("*")
      .order("checked_at", { ascending: false })
      .limit(60),
  ]);

  const tracks = (tracksRes.data ?? []).map((t) => ({
    id: t.id,
    slug: t.slug,
    titleAr: t.title_ar,
    subtitleAr: t.subtitle_ar ?? "",
    descriptionAr: t.description_ar ?? "",
    iconName: t.icon_name,
    accentToken:
      t.accent_token === "gold" ? ("gold" as const) : ("emerald" as const),
    sortOrder: t.sort_order,
    status: t.status,
    requiresScholarReview: t.requires_scholar_review,
  }));

  const courses = (coursesRes.data ?? []).map((c) => ({
    id: c.id,
    trackId: c.track_id,
    teacherId: c.teacher_id,
    slug: c.slug,
    titleAr: c.title_ar,
    subtitleAr: c.subtitle_ar ?? "",
    descriptionHtml: c.description_html,
    level: c.level,
    priceCents: c.price_cents,
    currency: c.currency,
    isFree: c.is_free,
    thumbnailMediaId: c.thumbnail_media_id,
    estimatedHours: Number(c.estimated_hours),
    sortOrder: c.sort_order,
    status: c.status,
    isFeatured: c.is_featured,
    videoOpenMode: c.video_open_mode ?? null,
  }));

  const modules = (modulesRes.data ?? []).map((m) => ({
    id: m.id,
    courseId: m.course_id,
    titleAr: m.title_ar,
    descriptionAr: m.description_ar ?? "",
    sortOrder: m.sort_order,
  }));

  const lessons = (lessonsRes.data ?? []).map((l) => ({
    id: l.id,
    courseId: l.course_id,
    moduleId: l.module_id,
    slug: l.slug,
    titleAr: l.title_ar,
    descriptionAr: l.description_ar ?? "",
    lessonType: l.lesson_type,
    contentHtml: l.content_html,
    externalVideoUrl: l.external_video_url ?? "",
    externalAudioUrl: l.external_audio_url ?? "",
    audioMediaId: l.audio_media_id,
    durationSeconds: l.duration_seconds,
    isFreePreview: l.is_free_preview,
    ayahRefs: ((): AyahReference[] => {
      const parsed = ayahRefsArraySchema.safeParse(l.ayah_refs);
      return parsed.success ? parsed.data : [];
    })(),
    sortOrder: l.sort_order,
    status: l.status,
  }));

  const mediaAssets = (mediaRes.data ?? []).map((m) => ({
    id: m.id,
    bucket: m.bucket,
    storagePath: m.storage_path,
    fileName: m.file_name,
    mimeType: m.mime_type,
    sizeBytes: m.size_bytes,
    folderPath: m.folder_path,
    altTextAr: m.alt_text_ar ?? "",
    tags: m.tags,
    publicUrl:
      m.bucket === "public-assets" && supabaseBase
        ? `${supabaseBase}/storage/v1/object/public/public-assets/${m.storage_path.replace(/^\/+/, "")}`
        : null,
    createdAt: m.created_at,
  }));

  const teachers = (teachersRes.data ?? []).map((p) => ({
    id: p.id,
    label: p.full_name || p.id.slice(0, 8),
    isTeacher: p.is_teacher,
  }));

  const lessonExternalResources = (resourcesRes.data ?? [])
    .filter((r) => Boolean(r.external_url))
    .map((r) => ({
      id: r.id,
      lessonId: r.lesson_id,
      titleAr: r.title_ar,
      externalUrl: r.external_url ?? "",
      provider: r.provider ?? "link",
      resourceKind: r.resource_kind,
      sortOrder: r.sort_order,
    }));

  const brokenLinkChecks = (brokenLinksRes.data ?? []).map((b) => ({
    id: b.id,
    sourceTable: b.source_table,
    sourceTitleAr: b.source_title_ar,
    fieldName: b.field_name,
    url: b.url,
    provider: b.provider,
    httpStatus: b.http_status,
    ok: b.ok,
    errorMessage: b.error_message,
    checkedAt: b.checked_at,
  }));

  const canWriteCourses = hasPermission(authCtx.effectiveUser, "courses.write");
  const canWriteMedia = hasPermission(authCtx.effectiveUser, "media.write");

  return (
    <ContentLibraryClient
      initialTracks={tracks}
      initialCourses={courses}
      initialModules={modules}
      initialLessons={lessons}
      initialExternalResources={lessonExternalResources}
      initialMedia={mediaAssets}
      initialBrokenLinks={brokenLinkChecks}
      teachers={teachers}
      canWriteCourses={canWriteCourses}
      canWriteMedia={canWriteMedia}
      numeralStyle={siteConfig.numeralStyle}
    />
  );
}

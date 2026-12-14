import "server-only";

import { DEFAULT_SITE_CONFIG } from "@/config/site";
import { sanitizeRichHtml } from "@/lib/security/html-sanitizer";
import { createSupabaseServerClient } from "./server";

export interface CatalogCourseCard {
  id: string;
  slug: string;
  titleAr: string;
  subtitleAr: string | null;
  trackId: string | null;
  trackSlug: string | null;
  trackTitleAr: string | null;
  teacherId: string;
  teacherName: string;
  level: "beginner" | "intermediate" | "advanced" | "all";
  isFree: boolean;
  priceCents: number;
  currency: string;
  estimatedHours: number;
}

export interface CatalogTrackFilter {
  id: string;
  slug: string;
  titleAr: string;
}

export interface CourseSyllabusLesson {
  id: string;
  moduleId: string;
  slug: string;
  titleAr: string;
  lessonType: "video" | "audio" | "article" | "quiz";
  durationSeconds: number | null;
  isFreePreview: boolean;
  sortOrder: number;
}

export interface CourseSyllabusModule {
  id: string;
  titleAr: string;
  sortOrder: number;
  lessons: CourseSyllabusLesson[];
}

export interface EnabledPaymentMethodInfo {
  id: string;
  code: string;
  provider: "mock" | "manual" | "paymob" | "stripe" | "free";
  nameAr: string;
  instructionsAr: string;
  accountIdentifier: string | null;
  currency: string;
  requiresReceipt: boolean;
}

export interface PublicCourseDetail {
  id: string;
  slug: string;
  titleAr: string;
  subtitleAr: string | null;
  descriptionHtml: string;
  level: "beginner" | "intermediate" | "advanced" | "all";
  isFree: boolean;
  priceCents: number;
  currency: string;
  estimatedHours: number;
  track: CatalogTrackFilter | null;
  teacher: {
    id: string;
    fullName: string;
    titleAr: string | null;
    bioAr: string | null;
    specialties: string[];
  };
  modules: CourseSyllabusModule[];
}

export async function getPublishedCoursesCatalog(): Promise<{
  courses: CatalogCourseCard[];
  tracks: CatalogTrackFilter[];
}> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return { courses: [], tracks: [] };

  const [coursesRes, tracksRes, teachersRes] = await Promise.all([
    supabase
      .from("courses")
      .select(
        "id, slug, title_ar, subtitle_ar, track_id, teacher_id, level, is_free, price_cents, currency, estimated_hours"
      )
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false }),
    supabase
      .from("tracks")
      .select("id, slug, title_ar")
      .eq("status", "published")
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    supabase.from("public_teachers_view").select("id, full_name"),
  ]);

  const trackMap = new Map((tracksRes.data ?? []).map((t) => [t.id, t]));
  const teacherMap = new Map(
    (teachersRes.data ?? []).map((t) => [t.id, t.full_name])
  );

  const courses: CatalogCourseCard[] = (coursesRes.data ?? []).map((c) => {
    const tr = c.track_id ? trackMap.get(c.track_id) : undefined;
    return {
      id: c.id,
      slug: c.slug,
      titleAr: c.title_ar,
      subtitleAr: c.subtitle_ar,
      trackId: c.track_id,
      trackSlug: tr?.slug ?? null,
      trackTitleAr: tr?.title_ar ?? null,
      teacherId: c.teacher_id,
      teacherName:
        teacherMap.get(c.teacher_id) ??
        `معلم ${DEFAULT_SITE_CONFIG.platformNameAr}`,
      level: c.level,
      isFree: c.is_free,
      priceCents: c.price_cents,
      currency: c.currency,
      estimatedHours: Number(c.estimated_hours ?? 0),
    };
  });

  return {
    courses,
    tracks: (tracksRes.data ?? []).map((t) => ({
      id: t.id,
      slug: t.slug,
      titleAr: t.title_ar,
    })),
  };
}

export async function getPublishedCourseDetail(
  slug: string
): Promise<PublicCourseDetail | null> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return null;

  const { data: courseRow } = await supabase
    .from("courses")
    .select("*")
    .eq("slug", slug)
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();

  if (!courseRow) return null;

  const [trackRes, teacherRes, modulesRes, syllabusRes] = await Promise.all([
    courseRow.track_id
      ? supabase
          .from("tracks")
          .select("id, slug, title_ar")
          .eq("id", courseRow.track_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("public_teachers_view")
      .select("id, full_name, bio_ar, teacher_title_ar, teacher_specialties")
      .eq("id", courseRow.teacher_id)
      .maybeSingle(),
    supabase
      .from("modules")
      .select("id, title_ar, sort_order")
      .eq("course_id", courseRow.id)
      .is("deleted_at", null)
      .order("sort_order", { ascending: true }),
    supabase
      .from("public_course_syllabus_view")
      .select("*")
      .eq("course_id", courseRow.id)
      .order("sort_order", { ascending: true }),
  ]);

  const lessonsByModule = new Map<string, CourseSyllabusLesson[]>();
  for (const l of syllabusRes.data ?? []) {
    const arr = lessonsByModule.get(l.module_id) ?? [];
    arr.push({
      id: l.id,
      moduleId: l.module_id,
      slug: l.slug,
      titleAr: l.title_ar,
      lessonType: l.lesson_type,
      durationSeconds: l.duration_seconds,
      isFreePreview: l.is_free_preview,
      sortOrder: l.sort_order,
    });
    lessonsByModule.set(l.module_id, arr);
  }

  return {
    id: courseRow.id,
    slug: courseRow.slug,
    titleAr: courseRow.title_ar,
    subtitleAr: courseRow.subtitle_ar,
    descriptionHtml: sanitizeRichHtml(courseRow.description_html ?? ""),
    level: courseRow.level,
    isFree: courseRow.is_free,
    priceCents: courseRow.price_cents,
    currency: courseRow.currency,
    estimatedHours: Number(courseRow.estimated_hours ?? 0),
    track: trackRes.data
      ? {
          id: trackRes.data.id,
          slug: trackRes.data.slug,
          titleAr: trackRes.data.title_ar,
        }
      : null,
    teacher: {
      id: courseRow.teacher_id,
      fullName:
        teacherRes.data?.full_name ??
        `معلم ${DEFAULT_SITE_CONFIG.platformNameAr}`,
      titleAr: teacherRes.data?.teacher_title_ar ?? null,
      bioAr: teacherRes.data?.bio_ar ?? null,
      specialties: teacherRes.data?.teacher_specialties ?? [],
    },
    modules: (modulesRes.data ?? []).map((m) => ({
      id: m.id,
      titleAr: m.title_ar,
      sortOrder: m.sort_order,
      lessons: lessonsByModule.get(m.id) ?? [],
    })),
  };
}

import { isManualMethodReadyForCheckout } from "@/lib/payments/method-validation";

export async function getEnabledPaymentMethods(): Promise<
  EnabledPaymentMethodInfo[]
> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) return [];

  const { data } = await supabase
    .from("payment_methods")
    .select(
      "id, code, provider, name_ar, instructions_ar, account_identifier, currency, requires_receipt, is_enabled"
    )
    .eq("is_enabled", true)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true });

  return (data ?? [])
    .filter((m) =>
      isManualMethodReadyForCheckout({
        provider: m.provider,
        isEnabled: m.is_enabled,
        instructionsAr: m.instructions_ar,
        accountIdentifier: m.account_identifier,
      })
    )
    .map((m) => ({
      id: m.id,
      code: m.code,
      provider: m.provider,
      nameAr: m.name_ar,
      instructionsAr: m.instructions_ar,
      accountIdentifier: m.account_identifier,
      currency: m.currency,
      requiresReceipt: m.requires_receipt,
    }));
}

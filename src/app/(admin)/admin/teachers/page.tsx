import { getPublicEnv } from "@/config/env";
import {
  TeachersAdminClient,
  type AdminTeacherAppRow,
  type AdminTeacherRow,
} from "@/features/admin/teachers-admin-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminTeachersPage() {
  await requireAdminPageAccess("users.manage");
  const admin = createSupabaseAdminClient();
  const supaUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");

  const [teachersRes, appsRes] = await Promise.all([
    admin
      .from("profiles")
      .select(
        "id, full_name, teacher_slug, teacher_title_ar, teacher_title_en, bio_ar, bio_en, qualifications_ar, qualifications_en, ijazah_ar, ijazah_en, experience_years, experience_ar, experience_en, riwayat, languages, teacher_photo_path, teacher_sort_order, teacher_public_visible"
      )
      .eq("is_teacher", true)
      .is("deleted_at", null)
      .order("teacher_sort_order", { ascending: true }),
    admin
      .from("teacher_applications")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  const initialTeachers: AdminTeacherRow[] = (teachersRes.data ?? []).map(
    (p) => ({
      userId: p.id,
      fullName: p.full_name,
      email: "",
      teacherSlug: p.teacher_slug ?? `teacher-${p.id.slice(0, 8)}`,
      teacherTitleAr: p.teacher_title_ar ?? "",
      teacherTitleEn: p.teacher_title_en ?? "",
      bioAr: p.bio_ar ?? "",
      bioEn: p.bio_en ?? "",
      qualificationsAr: p.qualifications_ar ?? "",
      qualificationsEn: p.qualifications_en ?? "",
      ijazahAr: p.ijazah_ar ?? "",
      ijazahEn: p.ijazah_en ?? "",
      experienceYears: p.experience_years ?? null,
      experienceAr: p.experience_ar ?? "",
      experienceEn: p.experience_en ?? "",
      riwayat: p.riwayat ?? [],
      languages: p.languages ?? [],
      teacherPhotoUrl:
        p.teacher_photo_path && supaUrl
          ? `${supaUrl}/storage/v1/object/public/public-assets/${p.teacher_photo_path.replace(/^\/+/, "")}`
          : null,
      teacherSortOrder: p.teacher_sort_order ?? 0,
      teacherPublicVisible: p.teacher_public_visible === true,
    })
  );

  const initialApplications: AdminTeacherAppRow[] = (appsRes.data ?? []).map(
    (a) => ({
      id: a.id,
      userId: a.user_id ?? null,
      fullName: a.full_name,
      email: a.email,
      qualificationsAr: a.qualifications_ar ?? a.specialties_ar ?? "",
      ijazahAr: a.ijazah_ar ?? "",
      experienceYears: a.experience_years ?? null,
      experienceAr: a.experience_ar ?? "",
      riwayat: a.riwayat ?? [],
      languages: a.languages ?? [],
      hasCv: Boolean(a.cv_storage_path),
      status: a.status,
      reviewNotes: a.review_notes ?? a.rejection_reason ?? "",
      createdAt: a.created_at,
    })
  );

  return (
    <TeachersAdminClient
      initialTeachers={initialTeachers}
      initialApplications={initialApplications}
    />
  );
}

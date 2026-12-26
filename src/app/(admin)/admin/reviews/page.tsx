import {
  AdminReviewsClient,
  type AdminReviewItem,
} from "@/features/admin/reviews-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminReviewsPage() {
  await requireAdminPageAccess("courses.write");
  const admin = createSupabaseAdminClient();

  const { data: rows } = await admin
    .from("course_reviews")
    .select(
      "id, course_id, user_id, rating, comment_ar, status, moderation_note, created_at"
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(100);

  const reviewRows = rows ?? [];
  const courseIds = [...new Set(reviewRows.map((r) => r.course_id))];
  const userIds = [...new Set(reviewRows.map((r) => r.user_id))];

  const [coursesRes, profilesRes] = await Promise.all([
    courseIds.length > 0
      ? admin.from("courses").select("id, title_ar").in("id", courseIds)
      : Promise.resolve({ data: [] }),
    userIds.length > 0
      ? admin.from("profiles").select("id, full_name").in("id", userIds)
      : Promise.resolve({ data: [] }),
  ]);

  const courseMap = new Map(
    (coursesRes.data ?? []).map((c) => [c.id, c.title_ar])
  );
  const profileMap = new Map(
    (profilesRes.data ?? []).map((p) => [p.id, p.full_name || "طالب"])
  );

  const initialReviews: AdminReviewItem[] = reviewRows.map((r) => ({
    id: r.id,
    courseTitleAr: courseMap.get(r.course_id) ?? "دورة",
    studentName: profileMap.get(r.user_id) ?? "طالب",
    rating: r.rating,
    commentAr: r.comment_ar,
    status: r.status,
    moderationNote: r.moderation_note,
    createdAt: r.created_at,
  }));

  return <AdminReviewsClient initialReviews={initialReviews} />;
}

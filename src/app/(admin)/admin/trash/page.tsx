import {
  TRASH_ENTITY_META,
  type TrashEntityType,
  type TrashItemRecord,
} from "@/features/admin/trash-meta";
import { AdminTrashClient } from "@/features/admin/trash-client";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AdminTrashPage() {
  const ctx = await requireAdminPageAccess();
  const perms = new Set(ctx.effectiveUser.permissions);
  const isSuper = ctx.effectiveUser.roleSlug === "super_admin";
  const canSee = (perm: string) => isSuper || perms.has(perm);

  const admin = createSupabaseAdminClient();
  const items: TrashItemRecord[] = [];

  async function collect<T extends { id: string; deleted_at: string | null }>(
    entityType: TrashEntityType,
    query: PromiseLike<{ data: T[] | null }>,
    getTitle: (row: T) => string
  ) {
    if (!canSee(TRASH_ENTITY_META[entityType].perm)) return;
    const { data } = await query;
    for (const row of data ?? []) {
      if (!row.deleted_at) continue;
      items.push({
        id: row.id,
        entityType,
        entityLabelAr: TRASH_ENTITY_META[entityType].labelAr,
        titleAr: getTitle(row),
        deletedAt: row.deleted_at,
      });
    }
  }

  await Promise.all([
    collect(
      "tracks",
      admin
        .from("tracks")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "courses",
      admin
        .from("courses")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "modules",
      admin
        .from("modules")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "lessons",
      admin
        .from("lessons")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "quizzes",
      admin
        .from("quizzes")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "pricing_plans",
      admin
        .from("pricing_plans")
        .select("id, name_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.name_ar
    ),
    collect(
      "posts",
      admin
        .from("posts")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "faqs",
      admin
        .from("faqs")
        .select("id, question_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.question_ar
    ),
    collect(
      "testimonials",
      admin
        .from("testimonials")
        .select("id, author_name_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.author_name_ar
    ),
    collect(
      "course_reviews",
      admin
        .from("course_reviews")
        .select("id, comment_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.comment_ar.slice(0, 72)
    ),
    collect(
      "coupons",
      admin
        .from("coupons")
        .select("id, code, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.code
    ),
    collect(
      "payment_methods",
      admin
        .from("payment_methods")
        .select("id, name_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.name_ar
    ),
    collect(
      "live_sessions",
      admin
        .from("live_sessions")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "contact_messages",
      admin
        .from("contact_messages")
        .select("id, subject, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.subject
    ),
    collect(
      "announcements",
      admin
        .from("announcements")
        .select("id, title_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.title_ar
    ),
    collect(
      "reciters",
      admin
        .from("reciters")
        .select("id, name_ar, deleted_at")
        .not("deleted_at", "is", null)
        .limit(40),
      (r) => r.name_ar
    ),
  ]);

  items.sort(
    (a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime()
  );

  return <AdminTrashClient initialItems={items} />;
}

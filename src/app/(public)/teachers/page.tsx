import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserCheck } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "المعلمون",
  description: "نخبة المعلمين والمجيزين القائمين على الدورات والحلقات.",
};

export const dynamic = "force-dynamic";

export default async function TeachersPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_teachers")) {
    notFound();
  }

  const admin = createSupabaseAdminClient();
  const [teachersRes, coursesRes] = await Promise.all([
    admin.from("public_teachers_view").select("*"),
    admin
      .from("courses")
      .select("teacher_id")
      .eq("status", "published")
      .is("deleted_at", null),
  ]);

  const rawTeachers = (teachersRes.data ?? []).filter(
    (t) => Boolean(t.id) && Boolean(t.full_name?.trim())
  );

  // Only resolve public-assets avatars (never touch private user-avatars on a public route)
  const avatarMediaIds = rawTeachers
    .map((t) => t.avatar_media_id)
    .filter((id): id is string => Boolean(id));
  const publicAvatarMap = new Map<string, string>();
  const supaUrl = getPublicEnv().NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");

  if (avatarMediaIds.length > 0 && supaUrl) {
    const { data: assets } = await admin
      .from("media_assets")
      .select("id, bucket, storage_path")
      .in("id", avatarMediaIds)
      .eq("bucket", "public-assets")
      .eq("status", "ready")
      .is("deleted_at", null);
    for (const a of assets ?? []) {
      publicAvatarMap.set(
        a.id,
        `${supaUrl}/storage/v1/object/public/public-assets/${a.storage_path.replace(/^\/+/, "")}`
      );
    }
  }

  const courseCounts = new Map<string, number>();
  for (const c of coursesRes.data ?? []) {
    courseCounts.set(c.teacher_id, (courseCounts.get(c.teacher_id) ?? 0) + 1);
  }

  return (
    <div dir="rtl" className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6">
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
          هيئة المعلمين
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          المعلمون المعتمدون لتدريس المقررات وتصحيح التلاوة والمتابعة.
        </p>
      </header>

      {rawTeachers.length === 0 ? (
        <EmptyState
          title="لم تُنشر ملفات المعلمين بعد"
          description="تُعرض بيانات المعلمين المعتمدين فور تفعيلها من الإدارة."
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {rawTeachers.map((teacher) => {
            const avatarUrl = teacher.avatar_media_id
              ? publicAvatarMap.get(teacher.avatar_media_id)
              : null;
            const pubCount = courseCounts.get(teacher.id ?? "") ?? 0;

            return (
              <article
                key={teacher.id}
                className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-sm"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)]">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt={teacher.full_name ?? "معلم"}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <UserCheck
                        className="h-6 w-6 text-[var(--accent-gold)]"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div>
                    <h2 className="font-display text-lg font-bold text-[var(--text-primary)]">
                      {teacher.full_name}
                    </h2>
                    {teacher.teacher_title_ar && (
                      <p className="text-xs font-medium text-[var(--accent-gold)]">
                        {teacher.teacher_title_ar}
                      </p>
                    )}
                  </div>
                </div>

                {teacher.bio_ar && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    {teacher.bio_ar}
                  </p>
                )}

                {teacher.teacher_specialties &&
                  teacher.teacher_specialties.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {teacher.teacher_specialties.map((sp) => (
                        <span
                          key={sp}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-2.5 py-0.5 text-[11px] text-[var(--text-muted)]"
                        >
                          {sp}
                        </span>
                      ))}
                    </div>
                  )}

                {pubCount > 0 && (
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    الدورات المنشورة: {pubCount}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

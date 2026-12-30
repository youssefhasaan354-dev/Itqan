import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Award, Globe2, UserCheck } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { EmptyState } from "@/components/shared/empty-state";
import { getPublicEnv } from "@/config/env";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { pickLocalized, resolveLocale } from "@/i18n/config";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("teachers");
  return {
    title: t("title"),
    description: t("subtitle"),
  };
}

export default async function TeachersPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }

  const [siteConfig, rawLocale, t] = await Promise.all([
    getSiteConfig(),
    getLocale(),
    getTranslations("teachers"),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_teachers")) {
    notFound();
  }

  const locale = resolveLocale(rawLocale);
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
    (tr) => Boolean(tr.id) && Boolean(tr.full_name?.trim())
  );

  const avatarMediaIds = rawTeachers
    .map((tr) => tr.avatar_media_id)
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
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <header className="space-y-2 text-center sm:text-start">
        <h1 className="font-display text-3xl font-bold text-[var(--text-primary)] sm:text-4xl">
          {t("title")}
        </h1>
        <p className="text-sm text-[var(--text-muted)]">{t("subtitle")}</p>
      </header>

      {rawTeachers.length === 0 ? (
        <EmptyState
          title={t("emptyTitle")}
          description={t("emptyDescription")}
        />
      ) : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {rawTeachers.map((teacher) => {
            const directPhoto =
              teacher.teacher_photo_path && supaUrl
                ? `${supaUrl}/storage/v1/object/public/public-assets/${teacher.teacher_photo_path.replace(/^\/+/, "")}`
                : null;
            const avatarUrl =
              directPhoto ??
              (teacher.avatar_media_id
                ? publicAvatarMap.get(teacher.avatar_media_id)
                : null);
            const pubCount = courseCounts.get(teacher.id ?? "") ?? 0;
            const title = pickLocalized(
              locale,
              teacher.teacher_title_ar,
              teacher.teacher_title_en
            );
            const bio = pickLocalized(locale, teacher.bio_ar, teacher.bio_en);
            const ijazah = pickLocalized(
              locale,
              teacher.ijazah_ar,
              teacher.ijazah_en
            );
            const slug = teacher.teacher_slug || teacher.id;

            return (
              <article
                key={teacher.id}
                className="sacred-card flex flex-col justify-between space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 hover:border-[var(--border-gold)]"
              >
                <div className="space-y-3">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)]">
                      {avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={avatarUrl}
                          alt={teacher.full_name ?? ""}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <UserCheck
                          className="h-7 w-7 text-[var(--accent-gold)]"
                          aria-hidden="true"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display truncate text-lg font-bold text-[var(--text-primary)]">
                        {teacher.full_name}
                      </h2>
                      {title && (
                        <p className="truncate text-xs font-medium text-[var(--accent-gold)]">
                          {title}
                        </p>
                      )}
                    </div>
                  </div>

                  {bio && (
                    <p className="line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {bio}
                    </p>
                  )}

                  {ijazah && (
                    <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--accent-gold)]">
                      <Award
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate">{ijazah}</span>
                    </p>
                  )}

                  {(teacher.riwayat?.length ?? 0) > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {teacher.riwayat?.map((rw) => (
                        <span
                          key={rw}
                          className="rounded-full border border-[var(--border-gold)]/50 bg-[var(--bg-secondary)] px-2.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                        >
                          {rw}
                        </span>
                      ))}
                    </div>
                  )}

                  {(teacher.languages?.length ?? 0) > 0 && (
                    <p className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                      <Globe2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{teacher.languages?.join(" · ")}</span>
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs">
                  {pubCount > 0 ? (
                    <span className="text-[var(--text-muted)]">
                      {t("publishedCourses")}: {pubCount}
                    </span>
                  ) : (
                    <span />
                  )}
                  <Link
                    href={`/teachers/${slug}`}
                    className="font-semibold text-[var(--accent-gold)] hover:underline"
                  >
                    {t("viewProfile")}
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

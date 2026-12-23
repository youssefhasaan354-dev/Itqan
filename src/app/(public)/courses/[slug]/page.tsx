import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen, Eye, Lock, User } from "lucide-react";
import { AyahMedallion } from "@/components/shared/ayah-medallion";
import { GoldHairline } from "@/components/shared/gold-hairline";
import { getPublicEnv } from "@/config/env";
import { isOnlinePaymentsEnabled, isVisibilityEnabled } from "@/config/site";
import { CourseCheckoutCard } from "@/features/checkout/course-checkout-card";
import { getAuthSessionContext } from "@/lib/auth/session";
import {
  getEnabledPaymentMethods,
  getPublishedCourseDetail,
} from "@/lib/supabase/courses";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const course = await getPublishedCourseDetail(slug);
  if (!course) return { title: "دورة تعليمية" };
  return {
    title: course.titleAr,
    description: course.subtitleAr ?? undefined,
  };
}

export default async function PublicCourseDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_courses")) {
    notFound();
  }

  const onlinePaymentsEnabled = isOnlinePaymentsEnabled(siteConfig);
  const [course, ctx, methods] = await Promise.all([
    getPublishedCourseDetail(slug),
    getAuthSessionContext(),
    onlinePaymentsEnabled ? getEnabledPaymentMethods() : Promise.resolve([]),
  ]);

  if (!course) notFound();

  const baseUrl =
    getPublicEnv().NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000";
  const coursePublicUrl = `${baseUrl}/courses/${course.slug}`;

  let isAlreadyEnrolled = false;
  if (ctx) {
    const supabase = await createSupabaseServerClient();
    if (supabase) {
      const { data: enr } = await supabase
        .from("enrollments")
        .select("id")
        .eq("user_id", ctx.effectiveUser.userId)
        .eq("course_id", course.id)
        .eq("status", "active")
        .is("deleted_at", null)
        .maybeSingle();
      isAlreadyEnrolled = Boolean(enr);
    }
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--accent-gold)]">
        <Link href="/courses" className="hover:underline">
          ← دليل الدورات
        </Link>
        {course.track && (
          <>
            <span>/</span>
            <Link
              href={`/tracks/${course.track.slug}`}
              className="hover:underline"
            >
              {course.track.titleAr}
            </Link>
          </>
        )}
      </div>

      <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <div className="space-y-3">
            <h1 className="font-display text-3xl font-bold text-[var(--text-primary)]">
              {course.titleAr}
            </h1>
            {course.subtitleAr && (
              <p className="text-base text-[var(--text-secondary)]">
                {course.subtitleAr}
              </p>
            )}
            {course.descriptionHtml && (
              <div
                className="space-y-2 text-sm leading-relaxed text-[var(--text-muted)]"
                dangerouslySetInnerHTML={{ __html: course.descriptionHtml }}
              />
            )}
          </div>

          <GoldHairline />

          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <BookOpen
                className="h-5 w-5 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <h2 className="font-display text-xl font-bold">
                {course.modules.length > 0
                  ? `المنهج الدراسي (${course.modules.length} وحدات)`
                  : "المنهج الدراسي"}
              </h2>
            </div>

            {course.modules.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center text-sm text-[var(--text-muted)]">
                سيتم إضافة وحدات ودروس هذه الدورة قريباً بإذن الله.
              </p>
            ) : (
              <div className="space-y-4">
                {course.modules.map((mod, modIdx) => (
                  <div
                    key={mod.id}
                    className="sacred-card rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5"
                  >
                    <h3 className="font-display flex items-center gap-2.5 text-base font-bold text-[var(--text-primary)]">
                      <AyahMedallion
                        number={modIdx + 1}
                        numeralStyle={siteConfig.numeralStyle}
                        size="sm"
                      />
                      <span>{mod.titleAr}</span>
                    </h3>
                    {mod.lessons.length === 0 ? (
                      <p className="mt-2 text-xs text-[var(--text-muted)]">
                        لا توجد دروس منشورة في هذه الوحدة بعد.
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-[var(--border-subtle)] text-xs">
                        {mod.lessons.map((lesson) => {
                          const canOpen =
                            lesson.isFreePreview || isAlreadyEnrolled;
                          return (
                            <li
                              key={lesson.id}
                              className="flex items-center justify-between gap-2 py-2.5"
                            >
                              <div className="flex items-center gap-2">
                                {canOpen ? (
                                  <Eye
                                    className="h-3.5 w-3.5 text-[var(--accent-gold)]"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Lock
                                    className="h-3.5 w-3.5 text-[var(--text-muted)]"
                                    aria-hidden="true"
                                  />
                                )}
                                {canOpen ? (
                                  <Link
                                    href={`/learn/${course.slug}/${lesson.id}`}
                                    className="font-medium hover:text-[var(--accent-gold)] hover:underline"
                                  >
                                    {lesson.titleAr}
                                  </Link>
                                ) : (
                                  <span>{lesson.titleAr}</span>
                                )}
                              </div>
                              <span className="text-[11px] text-[var(--accent-gold)]">
                                {lesson.isFreePreview
                                  ? "معاينة مجانية"
                                  : lesson.lessonType}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="space-y-6">
          <CourseCheckoutCard
            courseId={course.id}
            courseSlug={course.slug}
            courseTitle={course.titleAr}
            courseUrl={coursePublicUrl}
            isFree={course.isFree}
            priceCents={course.priceCents}
            isAuthenticated={Boolean(ctx)}
            isAlreadyEnrolled={isAlreadyEnrolled}
            paymentMethods={methods}
            onlinePaymentsEnabled={onlinePaymentsEnabled}
            whatsappNumber={siteConfig.whatsappNumber}
            whatsappMessageTemplate={siteConfig.whatsappMessageTemplate}
          />

          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6">
            <div className="flex items-center gap-2.5">
              <User
                className="h-5 w-5 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <div>
                <h2 className="font-display text-base font-bold">
                  {course.teacher.fullName}
                </h2>
                {course.teacher.titleAr && (
                  <p className="text-xs text-[var(--accent-gold)]">
                    {course.teacher.titleAr}
                  </p>
                )}
              </div>
            </div>
            {course.teacher.bioAr && (
              <p className="mt-3 text-xs leading-relaxed text-[var(--text-muted)]">
                {course.teacher.bioAr}
              </p>
            )}
            {course.teacher.specialties.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {course.teacher.specialties.map((sp) => (
                  <span
                    key={sp}
                    className="rounded-lg bg-[var(--bg-primary)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                  >
                    {sp}
                  </span>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

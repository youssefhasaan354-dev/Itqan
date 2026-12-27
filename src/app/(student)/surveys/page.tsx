import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MessageSquareHeart } from "lucide-react";
import { ComingSoonScreen } from "@/components/shared/coming-soon-screen";
import { isDatabaseEnvReady } from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import {
  OptInTestimonialForm,
  SurveyAnswerCard,
} from "@/features/academy/academy-student-clients";
import { getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "الاستبيانات وتزكيات الطلاب",
};

export default async function StudentSurveysPage() {
  if (!isDatabaseEnvReady()) {
    return <ComingSoonScreen siteConfig={DEFAULT_SITE_CONFIG} />;
  }
  const [siteConfig, ctx] = await Promise.all([
    getSiteConfig(),
    getAuthSessionContext(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "module_surveys")) {
    notFound();
  }
  if (!ctx) redirect("/login?redirect=/surveys");

  const admin = createSupabaseAdminClient();
  const { data: surveys } = await admin
    .from("surveys")
    .select("*")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("created_at", { ascending: false });

  return (
    <section
      dir="rtl"
      className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6"
    >
      <div className="space-y-1">
        <h1 className="font-display flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
          <MessageSquareHeart className="h-6 w-6 text-[var(--accent-gold)]" />
          <span>الاستبيانات ومشاركة التجربة</span>
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          رأيك يساعدنا على تطوير الأكاديمية. لا تُنشَر أي شهادة رأي إلا بموافقتك
          الصريحة وبعد مراجعة الإدارة.
        </p>
      </div>

      <OptInTestimonialForm />

      {(surveys ?? []).length > 0 && (
        <div className="space-y-4">
          <h2 className="font-display text-lg font-bold">
            الاستبيانات المتاحة
          </h2>
          {(surveys ?? []).map((s) => {
            const rawQs = Array.isArray(s.questions_json)
              ? (s.questions_json as Array<{ id: string; labelAr: string }>)
              : [];
            return (
              <SurveyAnswerCard
                key={s.id}
                surveyId={s.id}
                titleAr={s.title_ar}
                descriptionAr={s.description_ar ?? ""}
                questions={rawQs}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

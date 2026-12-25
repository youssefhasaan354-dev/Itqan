import { CmsClient } from "@/features/admin/cms-client";
import type {
  AdminFaqRow,
  AdminTestimonialRow,
} from "@/features/admin/cms/faq-testimonials-tabs";
import type { LegalPageData } from "@/features/admin/cms/legal-pages-tab";
import type { EditableAboutPageData } from "@/features/admin/cms/about-page-tab";
import type { EditableHomeSection } from "@/features/admin/cms/home-sections-tab";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminCmsPage() {
  await requireAdminPageAccess("cms.write");
  const admin = createSupabaseAdminClient();

  const [
    faqsRes,
    testimonialsRes,
    pagesRes,
    homeSectionsRes,
    aboutPageRes,
    versionsRes,
    coursesRes,
  ] = await Promise.all([
    admin
      .from("faqs")
      .select("*")
      .order("sort_order", { ascending: true })
      .limit(200),
    admin
      .from("testimonials")
      .select("*")
      .order("sort_order", { ascending: true })
      .limit(200),
    admin
      .from("pages_content")
      .select("*")
      .in("page_key", ["privacy", "terms"])
      .eq("section_key", "main"),
    admin
      .from("pages_content")
      .select("*")
      .eq("page_key", "home")
      .is("deleted_at", null),
    admin
      .from("pages_content")
      .select("*")
      .eq("page_key", "about")
      .eq("section_key", "main")
      .is("deleted_at", null)
      .maybeSingle(),
    admin
      .from("pages_content_versions")
      .select("*")
      .in("page_key", ["privacy", "terms"])
      .order("version_number", { ascending: false })
      .limit(100),
    admin
      .from("courses")
      .select("id, title_ar")
      .is("deleted_at", null)
      .order("title_ar", { ascending: true }),
  ]);

  const initialFaqs: AdminFaqRow[] = (faqsRes.data ?? []).map((f) => ({
    id: f.id,
    questionAr: f.question_ar,
    answerAr: f.answer_ar,
    category: f.category,
    sortOrder: f.sort_order,
    status: f.status,
    deletedAt: f.deleted_at,
  }));

  const initialTestimonials: AdminTestimonialRow[] = (
    testimonialsRes.data ?? []
  ).map((t) => ({
    id: t.id,
    authorNameAr: t.author_name_ar,
    authorRoleAr: t.author_role_ar ?? "",
    quoteAr: t.quote_ar,
    rating: t.rating,
    avatarMediaId: t.avatar_media_id,
    courseId: t.course_id,
    sortOrder: t.sort_order,
    status: t.status,
    approvalStatus:
      t.approval_status === "approved" || t.approval_status === "rejected"
        ? t.approval_status
        : "pending",
    deletedAt: t.deleted_at,
  }));

  const defaultLegalTitles: Record<"privacy" | "terms", string> = {
    privacy: "سياسة الخصوصية",
    terms: "الشروط والأحكام",
  };

  const initialLegalPages: LegalPageData[] = (
    ["privacy", "terms"] as const
  ).map((key) => {
    const pageRow = (pagesRes.data ?? []).find((p) => p.page_key === key);
    const rawContent = (pageRow?.content ?? {}) as Record<string, unknown>;
    const pageVersions = (versionsRes.data ?? [])
      .filter((v) => v.page_key === key)
      .map((v) => {
        const vc = (v.content ?? {}) as Record<string, unknown>;
        return {
          id: v.id,
          pageContentId: v.page_content_id,
          versionNumber: v.version_number,
          titleAr:
            typeof vc.title_ar === "string"
              ? vc.title_ar
              : defaultLegalTitles[key],
          bodyHtml: typeof vc.body_html === "string" ? vc.body_html : "<p></p>",
          seoTitleAr: v.seo_title_ar ?? "",
          seoDescriptionAr: v.seo_description_ar ?? "",
          noteAr: v.note_ar ?? "",
          createdAt: v.created_at,
        };
      });

    return {
      id: pageRow?.id ?? null,
      pageKey: key,
      titleAr:
        typeof rawContent.title_ar === "string"
          ? rawContent.title_ar
          : defaultLegalTitles[key],
      bodyHtml:
        typeof rawContent.body_html === "string"
          ? rawContent.body_html
          : "<p>يُرجى تحرير نص الصفحة القانونية هنا وحفظه لإنشاء أول إصدار موثّق.</p>",
      seoTitleAr: pageRow?.seo_title_ar ?? "",
      seoDescriptionAr: pageRow?.seo_description_ar ?? "",
      status: pageRow?.status ?? "published",
      versions: pageVersions,
    };
  });

  const courses = (coursesRes.data ?? []).map((c) => ({
    id: c.id,
    titleAr: c.title_ar,
  }));

  const homeLabels: Record<EditableHomeSection["sectionKey"], string> = {
    about: "عن المنصة",
    what_you_study: "ماذا ستدرس؟",
    how_it_works: "كيف تسير الدراسة؟",
    final_cta: "الدعوة الختامية (CTA)",
  };

  const initialHomeSections: EditableHomeSection[] = (
    ["about", "what_you_study", "how_it_works", "final_cta"] as const
  ).map((sectionKey) => {
    const row = (homeSectionsRes.data ?? []).find(
      (r) => r.section_key === sectionKey
    );
    const c = (row?.content ?? {}) as Record<string, unknown>;
    const rawArr =
      sectionKey === "what_you_study"
        ? c.items
        : sectionKey === "how_it_works"
          ? c.steps
          : [];
    const items = Array.isArray(rawArr)
      ? rawArr.map((it) => {
          const obj = (it ?? {}) as Record<string, unknown>;
          return {
            titleAr: typeof obj.title_ar === "string" ? obj.title_ar : "",
            descriptionAr:
              typeof obj.description_ar === "string" ? obj.description_ar : "",
          };
        })
      : [];

    return {
      sectionKey,
      labelAr: homeLabels[sectionKey],
      eyebrowAr: typeof c.eyebrow_ar === "string" ? c.eyebrow_ar : "عن المنصة",
      titleAr: typeof c.title_ar === "string" ? c.title_ar : "",
      subtitleOrBodyAr:
        typeof c.body_ar === "string"
          ? c.body_ar
          : typeof c.subtitle_ar === "string"
            ? c.subtitle_ar
            : "",
      items,
      ctaLabelAr: typeof c.cta_label_ar === "string" ? c.cta_label_ar : "",
      ctaHref: typeof c.cta_href === "string" ? c.cta_href : "/register",
      secondaryLabelAr:
        typeof c.secondary_label_ar === "string" ? c.secondary_label_ar : "",
      secondaryHref:
        typeof c.secondary_href === "string" ? c.secondary_href : "/mushaf",
      status: row?.status ?? "published",
      reviewedBy: typeof c.reviewed_by === "string" ? c.reviewed_by : "",
      reviewedConfirmed:
        typeof c.reviewed_by === "string" && c.reviewed_by.trim().length >= 2,
    };
  });

  const aboutRow = aboutPageRes.data;
  const ac = (aboutRow?.content ?? {}) as Record<string, unknown>;
  const initialAboutPage: EditableAboutPageData = {
    titleAr: typeof ac.title_ar === "string" ? ac.title_ar : "عن المنصة",
    bodyAr: typeof ac.body_ar === "string" ? ac.body_ar : "",
    items: Array.isArray(ac.items)
      ? ac.items.map((it) => {
          const obj = (it ?? {}) as Record<string, unknown>;
          return {
            titleAr: typeof obj.title_ar === "string" ? obj.title_ar : "",
            descriptionAr:
              typeof obj.description_ar === "string" ? obj.description_ar : "",
          };
        })
      : [],
    status: aboutRow?.status ?? "draft",
    reviewedBy: typeof ac.reviewed_by === "string" ? ac.reviewed_by : "",
    reviewedConfirmed:
      typeof ac.reviewed_by === "string" && ac.reviewed_by.trim().length >= 2,
  };

  return (
    <CmsClient
      initialFaqs={initialFaqs}
      initialTestimonials={initialTestimonials}
      initialLegalPages={initialLegalPages}
      initialHomeSections={initialHomeSections}
      initialAboutPage={initialAboutPage}
      courses={courses}
    />
  );
}

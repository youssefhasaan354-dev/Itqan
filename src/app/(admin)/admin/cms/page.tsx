import { CmsClient } from "@/features/admin/cms-client";
import type {
  AdminFaqRow,
  AdminTestimonialRow,
} from "@/features/admin/cms/faq-testimonials-tabs";
import type { LegalPageData } from "@/features/admin/cms/legal-pages-tab";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export default async function AdminCmsPage() {
  await requireAdminPageAccess("cms.write");
  const admin = createSupabaseAdminClient();

  const [faqsRes, testimonialsRes, pagesRes, versionsRes, coursesRes] =
    await Promise.all([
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

  return (
    <CmsClient
      initialFaqs={initialFaqs}
      initialTestimonials={initialTestimonials}
      initialLegalPages={initialLegalPages}
      courses={courses}
    />
  );
}

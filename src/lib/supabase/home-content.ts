import "server-only";

import { createSupabaseServerClient } from "./server";

export interface HomeCardItem {
  titleAr: string;
  descriptionAr: string;
}

export interface HomeSectionsContent {
  about: {
    eyebrowAr: string;
    titleAr: string;
    bodyAr: string;
  } | null;
  whatYouStudy: {
    titleAr: string;
    subtitleAr: string;
    items: HomeCardItem[];
  } | null;
  howItWorks: {
    titleAr: string;
    subtitleAr: string;
    steps: HomeCardItem[];
  } | null;
  finalCta: {
    titleAr: string;
    bodyAr: string;
    ctaLabelAr: string;
    ctaHref: string;
    secondaryLabelAr: string;
    secondaryHref: string;
  } | null;
}

export interface PublicFaqItem {
  id: string;
  questionAr: string;
  answerAr: string;
}

export interface PublicTestimonialItem {
  id: string;
  authorNameAr: string;
  authorRoleAr: string | null;
  quoteAr: string;
  rating: number;
}

function asObj(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

function asStr(val: unknown, fallback = ""): string {
  return typeof val === "string" && val.trim().length > 0 ? val : fallback;
}

function asItems(raw: unknown): HomeCardItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      const obj = asObj(entry);
      const titleAr = asStr(obj.title_ar);
      const descriptionAr = asStr(obj.description_ar);
      return titleAr ? { titleAr, descriptionAr } : null;
    })
    .filter((x): x is HomeCardItem => x !== null);
}

export async function getPublicHomeContent(): Promise<{
  sections: HomeSectionsContent;
  faqs: PublicFaqItem[];
  testimonials: PublicTestimonialItem[];
}> {
  const emptySections: HomeSectionsContent = {
    about: null,
    whatYouStudy: null,
    howItWorks: null,
    finalCta: null,
  };

  try {
    const supabase = await createSupabaseServerClient();
    if (!supabase) {
      return { sections: emptySections, faqs: [], testimonials: [] };
    }

    const [pagesRes, faqsRes, testimonialsRes] = await Promise.all([
      supabase
        .from("pages_content")
        .select("section_key, content")
        .eq("page_key", "home")
        .eq("status", "published")
        .is("deleted_at", null)
        .in("section_key", [
          "about",
          "what_you_study",
          "how_it_works",
          "final_cta",
        ]),
      supabase
        .from("faqs")
        .select("id, question_ar, answer_ar")
        .eq("status", "published")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .limit(8),
      supabase
        .from("testimonials")
        .select("id, author_name_ar, author_role_ar, quote_ar, rating")
        .eq("status", "published")
        .eq("approval_status", "approved")
        .is("deleted_at", null)
        .order("sort_order", { ascending: true })
        .limit(6),
    ]);

    const byKey = new Map(
      (pagesRes.data ?? []).map((r) => [r.section_key, asObj(r.content)])
    );

    const aboutRaw = byKey.get("about");
    const studyRaw = byKey.get("what_you_study");
    const howRaw = byKey.get("how_it_works");
    const ctaRaw = byKey.get("final_cta");

    return {
      sections: {
        about: aboutRaw
          ? {
              eyebrowAr: asStr(aboutRaw.eyebrow_ar, "عن المنصة"),
              titleAr: asStr(aboutRaw.title_ar),
              bodyAr: asStr(aboutRaw.body_ar),
            }
          : null,
        whatYouStudy: studyRaw
          ? {
              titleAr: asStr(studyRaw.title_ar),
              subtitleAr: asStr(studyRaw.subtitle_ar),
              items: asItems(studyRaw.items),
            }
          : null,
        howItWorks: howRaw
          ? {
              titleAr: asStr(howRaw.title_ar),
              subtitleAr: asStr(howRaw.subtitle_ar),
              steps: asItems(howRaw.steps),
            }
          : null,
        finalCta: ctaRaw
          ? {
              titleAr: asStr(ctaRaw.title_ar),
              bodyAr: asStr(ctaRaw.body_ar),
              ctaLabelAr: asStr(ctaRaw.cta_label_ar, "إنشاء حساب طالب"),
              ctaHref: asStr(ctaRaw.cta_href, "/register"),
              secondaryLabelAr: asStr(
                ctaRaw.secondary_label_ar,
                "افتح المصحف الشريف"
              ),
              secondaryHref: asStr(ctaRaw.secondary_href, "/mushaf"),
            }
          : null,
      },
      faqs: (faqsRes.data ?? []).map((f) => ({
        id: f.id,
        questionAr: f.question_ar,
        answerAr: f.answer_ar,
      })),
      testimonials: (testimonialsRes.data ?? []).map((t) => ({
        id: t.id,
        authorNameAr: t.author_name_ar,
        authorRoleAr: t.author_role_ar,
        quoteAr: t.quote_ar,
        rating: t.rating,
      })),
    };
  } catch {
    return { sections: emptySections, faqs: [], testimonials: [] };
  }
}

export const TRASH_ENTITY_META = {
  tracks: {
    labelAr: "مسار تعليمي",
    perm: "courses.write",
    revalidate: ["/admin/content", "/courses", "/"],
  },
  courses: {
    labelAr: "دورة تعليمية",
    perm: "courses.write",
    revalidate: ["/admin/content", "/courses"],
  },
  modules: {
    labelAr: "وحدة دراسية",
    perm: "courses.write",
    revalidate: ["/admin/content"],
  },
  lessons: {
    labelAr: "درس",
    perm: "courses.write",
    revalidate: ["/admin/content"],
  },
  quizzes: {
    labelAr: "اختبار",
    perm: "quizzes.write",
    revalidate: ["/admin/quizzes"],
  },
  pricing_plans: {
    labelAr: "باقة اشتراك",
    perm: "commerce.write",
    revalidate: ["/admin/commerce", "/pricing"],
  },
  posts: {
    labelAr: "مقال",
    perm: "blog.write",
    revalidate: ["/admin/blog", "/blog"],
  },
  faqs: {
    labelAr: "سؤال شائع",
    perm: "cms.write",
    revalidate: ["/admin/cms", "/faq"],
  },
  testimonials: {
    labelAr: "رأي طالب (CMS)",
    perm: "cms.write",
    revalidate: ["/admin/cms", "/"],
  },
  course_reviews: {
    labelAr: "مراجعة دورة",
    perm: "courses.write",
    revalidate: ["/admin/reviews"],
  },
  coupons: {
    labelAr: "قسيمة خصم",
    perm: "commerce.write",
    revalidate: ["/admin/commerce"],
  },
  payment_methods: {
    labelAr: "وسيلة دفع",
    perm: "commerce.write",
    revalidate: ["/admin/commerce"],
  },
  live_sessions: {
    labelAr: "حلقة مباشرة",
    perm: "sessions.write",
    revalidate: ["/admin/sessions"],
  },
  contact_messages: {
    labelAr: "رسالة تواصل",
    perm: "communication.write",
    revalidate: ["/admin/communication"],
  },
  announcements: {
    labelAr: "إعلان",
    perm: "communication.write",
    revalidate: ["/admin/communication"],
  },
  reciters: {
    labelAr: "قارئ",
    perm: "reciters.write",
    revalidate: ["/admin/reciters"],
  },
} as const;

export type TrashEntityType = keyof typeof TRASH_ENTITY_META;

export interface TrashItemRecord {
  id: string;
  entityType: TrashEntityType;
  entityLabelAr: string;
  titleAr: string;
  deletedAt: string;
}

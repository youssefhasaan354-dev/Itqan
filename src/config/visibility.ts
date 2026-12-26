export type VisibilityKey =
  | "page_home"
  | "page_courses"
  | "page_mushaf"
  | "page_quran_sources"
  | "page_privacy_terms"
  | "page_auth"
  | "page_student_dashboard"
  | "page_certificates"
  | "page_blog"
  | "page_live_sessions"
  | "page_orders_checkout"
  | "page_profile"
  | "page_notifications"
  | "page_student_certificates"
  | "page_student_sessions"
  | "page_contact"
  | "page_about"
  | "page_faq"
  | "page_teachers"
  | "page_pricing"
  | "home_about"
  | "home_what_you_study"
  | "home_how_it_works"
  | "home_tracks"
  | "home_faq"
  | "home_testimonials"
  | "home_final_cta"
  | "mushaf_riwaya_selectors"
  | "module_recitation_submissions"
  | "module_hifz_tracker"
  | "module_teacher_area"
  | "module_khatma_plans"
  | "module_study_tools"
  | "module_course_reviews"
  | "online_payments_enabled"
  | "live_sessions_enabled";

export type VisibilityRegistry = Record<VisibilityKey, boolean>;

export const LAUNCH_MODE_VISIBILITY_DEFAULTS: VisibilityRegistry = {
  page_home: true,
  page_courses: true,
  page_mushaf: true,
  page_quran_sources: true,
  page_privacy_terms: true,
  page_auth: true,
  page_student_dashboard: true,
  page_certificates: true,
  page_blog: false,
  page_live_sessions: false,
  page_orders_checkout: false,
  page_profile: false,
  page_notifications: false,
  page_student_certificates: false,
  page_student_sessions: false,
  page_contact: false,
  page_about: false,
  page_faq: false,
  page_teachers: false,
  page_pricing: false,
  home_about: true,
  home_what_you_study: true,
  home_how_it_works: true,
  home_tracks: true,
  home_faq: false,
  home_testimonials: false,
  home_final_cta: true,
  mushaf_riwaya_selectors: false,
  module_recitation_submissions: false,
  module_hifz_tracker: false,
  module_teacher_area: false,
  module_khatma_plans: false,
  module_study_tools: false,
  module_course_reviews: false,
  online_payments_enabled: false,
  live_sessions_enabled: false,
};

export interface VisibilityItemDefinition {
  key: VisibilityKey;
  group: "pages" | "home" | "modules" | "commerce";
  groupLabelAr: string;
  labelAr: string;
  descriptionAr: string;
}

export const VISIBILITY_DEFINITIONS: VisibilityItemDefinition[] = [
  {
    key: "page_home",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "الصفحة الرئيسية",
    descriptionAr: "إظهار الصفحة الرئيسية التعريفية للمنصة.",
  },
  {
    key: "page_courses",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "دليل الدورات والمسارات",
    descriptionAr: "صفحات /courses و /courses/[slug] و /tracks/[slug].",
  },
  {
    key: "page_mushaf",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "قارئ المصحف الشريف",
    descriptionAr: "صفحة /mushaf للقراءة والتلاوة العامة.",
  },
  {
    key: "page_quran_sources",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة المصادر والاعتمادات",
    descriptionAr: "توثيق مصادر النص القرآني والتلاوات (/quran-sources).",
  },
  {
    key: "page_privacy_terms",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "الصفحات القانونية (الخصوصية والشروط)",
    descriptionAr: "صفحتا /privacy و /terms في التذييل وخريطة الموقع.",
  },
  {
    key: "page_auth",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحات الدخول والتسجيل",
    descriptionAr: "تفعيل /login و /register للزوار والطلاب.",
  },
  {
    key: "page_student_dashboard",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "لوحة الطالب ومشغّل الدروس",
    descriptionAr: "صفحة /dashboard ومشغّل الدروس /learn.",
  },
  {
    key: "page_certificates",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "التحقق من الشهادات",
    descriptionAr: "صفحة التحقق العامة /certificates/[code].",
  },
  {
    key: "page_blog",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "المدونة والمقالات",
    descriptionAr: "تُفعّل عند جاهزية ونشر المقالات العلمية (/blog).",
  },
  {
    key: "page_live_sessions",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة الحلقات المباشرة للعامة",
    descriptionAr: "تتطلب تفعيل وحدة الحلقات المباشرة أيضاً.",
  },
  {
    key: "page_orders_checkout",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة طلباتي والفواتير",
    descriptionAr: "صفحة /orders الخاصة بالمدفوعات الإلكترونية واليدوية.",
  },
  {
    key: "page_profile",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة ملف الطالب الشخصي (/profile)",
    descriptionAr:
      "تعديل الاسم، الصورة الشخصية الآمنة، الهدف اليومي، وتصدير أو حذف الحساب.",
  },
  {
    key: "page_notifications",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة الإشعارات (/notifications)",
    descriptionAr: "مركز إشعارات الطالب وشارة التنبيهات غير المقروءة.",
  },
  {
    key: "page_student_certificates",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "بوابة شهادات الطالب (/certificates)",
    descriptionAr: "عرض شهادات الطالب المكتسبة ونسخ رمز التحقق والطباعة.",
  },
  {
    key: "page_student_sessions",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "حلقات الطالب المحجوزة (/sessions)",
    descriptionAr: "تتطلب تفعيل وحدة الحلقات المباشرة أيضاً.",
  },
  {
    key: "page_contact",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة تواصل معنا (/contact)",
    descriptionAr: "نموذج التواصل العام المرتبط بصندوق الرسائل الإداري.",
  },
  {
    key: "page_about",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة عن المنصة (/about)",
    descriptionAr: "صفحة التعريف والمنهجية العامة من إدارة المحتوى.",
  },
  {
    key: "page_faq",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة الأسئلة الشائعة (/faq)",
    descriptionAr: "عرض الأسئلة الشائعة المنشورة مع تصفية حسب التصنيف.",
  },
  {
    key: "page_teachers",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة المعلمين (/teachers)",
    descriptionAr: "عرض قائمة المعلمين المنشورين دون كشف أي بيانات خاصة.",
  },
  {
    key: "page_pricing",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة الباقات والأسعار (/pricing)",
    descriptionAr: "عرض باقات الاشتراك المنشورة في الإدارة.",
  },
  {
    key: "home_about",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم نبذة عن المنصة",
    descriptionAr: "بطاقة التعريف العامة في الصفحة الرئيسية.",
  },
  {
    key: "home_what_you_study",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم ماذا ستدرس",
    descriptionAr: "بطاقات محاور الدراسة المعتمدة في الصفحة الرئيسية.",
  },
  {
    key: "home_how_it_works",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم خطوات التعلم",
    descriptionAr: "عرض خطوات التسجيل والدراسة المتسلسلة.",
  },
  {
    key: "home_tracks",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم المسارات التعليمية",
    descriptionAr: "شبكة المسارات المنشورة في الصفحة الرئيسية.",
  },
  {
    key: "home_faq",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم الأسئلة الشائعة",
    descriptionAr: "إظهار الأسئلة الشائعة المنشورة في الرئيسية.",
  },
  {
    key: "home_testimonials",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم آراء الطلاب",
    descriptionAr: "إظهار الآراء المعتمدة والمنشورة في الرئيسية.",
  },
  {
    key: "home_final_cta",
    group: "home",
    groupLabelAr: "أقسام الصفحة الرئيسية",
    labelAr: "قسم الدعوة الختامية للبدء",
    descriptionAr: "الشريط الختامي للتسجيل وتصفح المصحف أو الدورات.",
  },
  {
    key: "mushaf_riwaya_selectors",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "اختيار الروايات المتعددة والقراء في المصحف",
    descriptionAr:
      "يُترك معطّلاً حتى يتم نشر رواية أو قارئ ثانٍ موثق في لوحة الإدارة.",
  },
  {
    key: "module_recitation_submissions",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "وحدة تسليم التلاوات الصوتية",
    descriptionAr: "تسجيل وتصحيح التلاوات الصوتية في لوحة الطالب.",
  },
  {
    key: "module_hifz_tracker",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "وحدة متابعة الحفظ والمراجعة",
    descriptionAr: "مقررات الحفظ والجدول المتباعد في المرحلة اللاحقة.",
  },
  {
    key: "module_teacher_area",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "بوابة المعلم الموسّعة (/teacher/*)",
    descriptionAr:
      "صفحات طلاب المعلم، طابور التلاوات، الحضور وملاحظات الحلقات، ودورات المعلم.",
  },
  {
    key: "module_khatma_plans",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "خطط الختمة وتقدم المصحف",
    descriptionAr:
      "إتاحة إنشاء خطط الختمة وتتبع الصفحات اليومية في قارئ المصحف الشريف.",
  },
  {
    key: "module_study_tools",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "أدوات دراسة الآيات والبحث المتقدم",
    descriptionAr:
      "إتاحة التفسير التراثي الموثق ومقارنة التفاسير والإعراب والصرف والغريب والقراءات وأسباب النزول والبحث بالجذر والتفسير.",
  },
  {
    key: "module_course_reviews",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "تقييمات ومراجعات الدورات",
    descriptionAr:
      "إتاحة تقييمات الطلاب المسجلين فعلياً بعد اعتمادها من الإدارة في صفحات الدورات.",
  },
  {
    key: "online_payments_enabled",
    group: "commerce",
    groupLabelAr: "المدفوعات والحلقات",
    labelAr: "تفعيل الدفع الإلكتروني وبوابة الطلبات",
    descriptionAr:
      "عند الإيقاف يظهر زر الاشتراك عبر واتساب + التفعيل اليدوي من الإدارة.",
  },
  {
    key: "live_sessions_enabled",
    group: "commerce",
    groupLabelAr: "المدفوعات والحلقات",
    labelAr: "تفعيل الحلقات المباشرة",
    descriptionAr:
      "إتاحة الحلقات المباشرة في القوائم ولوحة الطالب وروابط الانضمام.",
  },
];

export function mergeVisibilityRegistry(raw: unknown): VisibilityRegistry {
  const result: VisibilityRegistry = { ...LAUNCH_MODE_VISIBILITY_DEFAULTS };
  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    for (const key of Object.keys(
      LAUNCH_MODE_VISIBILITY_DEFAULTS
    ) as VisibilityKey[]) {
      if (typeof obj[key] === "boolean") {
        result[key] = obj[key] as boolean;
      }
    }
  }
  return result;
}

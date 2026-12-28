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
  | "page_admissions"
  | "page_library"
  | "page_ijazah"
  | "page_parent_portal"
  | "page_placement_test"
  | "page_events"
  | "page_competitions"
  | "page_join_teacher"
  | "page_prayer_times"
  | "page_kids_corner"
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
  | "module_halaqat"
  | "module_timetable"
  | "module_assignments"
  | "module_support_tickets"
  | "module_surveys"
  | "module_memorisation_plan"
  | "module_fees_ledger"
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
  page_admissions: false,
  page_library: false,
  page_ijazah: false,
  page_parent_portal: false,
  page_placement_test: false,
  page_events: false,
  page_competitions: false,
  page_join_teacher: false,
  page_prayer_times: false,
  page_kids_corner: false,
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
  module_halaqat: false,
  module_timetable: false,
  module_assignments: false,
  module_support_tickets: false,
  module_surveys: false,
  module_memorisation_plan: false,
  module_fees_ledger: false,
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
    key: "page_admissions",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "صفحة الالتحاق والتقديم (/admissions)",
    descriptionAr:
      "استقبال طلبات الالتحاق ومقابلات تحديد المستوى مع موافقة ولي الأمر للقاصرين.",
  },
  {
    key: "page_library",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "المكتبة الرقمية الخارجية (/library)",
    descriptionAr:
      "الكتب والمتون وملفات التجويد والصوتيات عبر روابط خارجية فقط.",
  },
  {
    key: "page_ijazah",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "طلبات والتحقق من الإجازة (/ijazah)",
    descriptionAr: "تقديم طلبات الإجازة والتحقق العام برمز عشوائي آمن.",
  },
  {
    key: "page_parent_portal",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "بوابة ولي الأمر (/parent)",
    descriptionAr:
      "عرض للقراءة فقط لحضور وواجبات وحفظ وإعلانات ورسوم الأبناء المرتبطين بموافقة الإدارة أو رمز دعوة.",
  },
  {
    key: "page_placement_test",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "اختبار تحديد المستوى (/placement)",
    descriptionAr: "ربط اختبار قائم لاقتراح مستوى وحلقة مع اعتماد الإدارة.",
  },
  {
    key: "page_events",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "الفعاليات والندوات (/events)",
    descriptionAr: "فعاليات بسعة محددة وروابط خارجية آمنة.",
  },
  {
    key: "page_competitions",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "المسابقات (/competitions)",
    descriptionAr:
      "نتائج خاصة بالمتسابق والإدارة فقط دون ترتيب عام بين الطلاب.",
  },
  {
    key: "page_join_teacher",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "انضم كمعلم (/join-teacher)",
    descriptionAr: "نموذج تقديم المعلمين دون منح أي صلاحية قبل موافقة الإدارة.",
  },
  {
    key: "page_prayer_times",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "مواقيت الصلاة والتاريخ الهجري (/prayer-times)",
    descriptionAr:
      "حساب محلي على الجهاز بطريقة الهيئة المصرية العامة للمساحة دون تخزين الموقع.",
  },
  {
    key: "page_kids_corner",
    group: "pages",
    groupLabelAr: "الصفحات العامة",
    labelAr: "ركن الأطفال (/kids)",
    descriptionAr:
      "روابط خارجية مختارة من الإدارة دون حسابات أطفال أو تعليقات أو إعلانات.",
  },
  {
    key: "module_memorisation_plan",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "خطة الحفظ والورد اليومي (/plan)",
    descriptionAr: "جديد + مراجعة + ورد يومي مع تأشير الإنجاز وملاحظات المعلم.",
  },
  {
    key: "module_fees_ledger",
    group: "commerce",
    groupLabelAr: "المدفوعات والحلقات",
    labelAr: "دفتر الرسوم والمدفوعات اليدوية (/admin/fees)",
    descriptionAr:
      "تسجيل النقد والمحافظ والتحويلات وإيصالات الطباعة والتقارير الشهرية.",
  },
  {
    key: "module_halaqat",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "الحلقات والمجموعات والحضور",
    descriptionAr:
      "إدارة الحلقات وروابط Zoom/Meet المحمية للأعضاء وسجل الحضور.",
  },
  {
    key: "module_timetable",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "الجدول الأكاديمي والتقويم (/schedule)",
    descriptionAr: "عرض جدول الحلقات والجلسات ومواعيد الواجبات بتوقيت القاهرة.",
  },
  {
    key: "module_assignments",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "الواجبات والمتابعة (/assignments)",
    descriptionAr: "تسليم الواجبات نصاً أو برابط خارجي فقط وتقييم المعلم.",
  },
  {
    key: "module_support_tickets",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "تذاكر الدعم للإدارة (/support)",
    descriptionAr:
      "التواصل المباشر مع إدارة الأكاديمية فقط (لا محادثة خاصة بين الطالب والمعلم).",
  },
  {
    key: "module_surveys",
    group: "modules",
    groupLabelAr: "الوحدات المتقدمة",
    labelAr: "الاستبيانات وتزكيات الطلاب الاختيارية (/surveys)",
    descriptionAr: "جمع آراء الطلاب وموافقتهم الصريحة قبل نشر أي شهادة رأي.",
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

import { isVisibilityEnabled, type SiteConfig } from "@/config/site";
import type { VisibilityKey } from "@/config/visibility";

export type SectionIconKey =
  | "courses"
  | "mushaf"
  | "downloads"
  | "events"
  | "competitions"
  | "kids"
  | "prayer"
  | "placement"
  | "joinTeacher"
  | "parent"
  | "plan"
  | "blog"
  | "faq"
  | "schedule"
  | "assignments"
  | "support"
  | "surveys"
  | "teachers"
  | "admissions"
  | "library"
  | "ijazah"
  | "pricing"
  | "about"
  | "contact"
  | "hifz"
  | "sources";

export interface PlatformSectionLink {
  href: string;
  labelAr: string;
  descriptionAr: string;
  flag: VisibilityKey;
  group: "academy" | "mushaf" | "community" | "workspace";
  icon: SectionIconKey;
  requiresAuth?: boolean;
  showOnHomeGrid?: boolean;
}

export interface PlatformSectionGroup {
  id: "academy" | "mushaf" | "community" | "workspace";
  labelAr: string;
  links: PlatformSectionLink[];
}

export const ALL_PLATFORM_SECTIONS: PlatformSectionLink[] = [
  // Academy & Learning
  {
    href: "/courses",
    labelAr: "الدورات والمسارات",
    descriptionAr: "برامج مسجّلة ومرتبطة بمتابعة التقدم والآيات الموثّقة.",
    flag: "page_courses",
    group: "academy",
    icon: "courses",
    showOnHomeGrid: true,
  },
  {
    href: "/admissions",
    labelAr: "الالتحاق والتقديم",
    descriptionAr: "قدّم طلبك للانضمام إلى الحلقات المناسبة لمستواك.",
    flag: "page_admissions",
    group: "academy",
    icon: "admissions",
  },
  {
    href: "/placement",
    labelAr: "تحديد المستوى",
    descriptionAr: "اختبار تقييم لاقتراح المستوى والحلقة واعتماد الإدارة.",
    flag: "page_placement_test",
    group: "academy",
    icon: "placement",
    showOnHomeGrid: true,
  },
  {
    href: "/teachers",
    labelAr: "المعلمون",
    descriptionAr: "تعرّف على الهيئة التعليمية في الأكاديمية.",
    flag: "page_teachers",
    group: "academy",
    icon: "teachers",
  },
  {
    href: "/library",
    labelAr: "المكتبة الرقمية",
    descriptionAr: "كتب ومتون ومرئيات عبر روابط خارجية منتقاة.",
    flag: "page_library",
    group: "academy",
    icon: "library",
  },
  {
    href: "/ijazah",
    labelAr: "الإجازة القرآنية",
    descriptionAr: "طلبات الإجازة والتحقق العام برمز عشوائي آمن.",
    flag: "page_ijazah",
    group: "academy",
    icon: "ijazah",
  },
  {
    href: "/pricing",
    labelAr: "الباقات والأسعار",
    descriptionAr: "تفاصيل باقات الاشتراك والتواصل للتفعيل.",
    flag: "page_pricing",
    group: "academy",
    icon: "pricing",
  },

  // Mushaf & Activities
  {
    href: "/mushaf",
    labelAr: "المصحف الشريف",
    descriptionAr: "فهرس المصاحف (حفص والروايات السبع) والتفسير والدراسة.",
    flag: "page_mushaf",
    group: "mushaf",
    icon: "mushaf",
    showOnHomeGrid: true,
  },
  {
    href: "/mushaf/downloads",
    labelAr: "التحميلات والعمل دون إنترنت",
    descriptionAr: "مصاحف PDF موثّقة وحفظ الروايات والكتب محلياً.",
    flag: "page_mushaf",
    group: "mushaf",
    icon: "downloads",
  },
  {
    href: "/events",
    labelAr: "الفعاليات والندوات",
    descriptionAr: "لقاءات وفعاليات بسعة محددة وروابط خارجية آمنة.",
    flag: "page_events",
    group: "mushaf",
    icon: "events",
    showOnHomeGrid: true,
  },
  {
    href: "/competitions",
    labelAr: "المسابقات",
    descriptionAr: "مسابقات قرآنية بنتائج خاصة لكل متسابق دون ترتيب عام.",
    flag: "page_competitions",
    group: "mushaf",
    icon: "competitions",
    showOnHomeGrid: true,
  },
  {
    href: "/kids",
    labelAr: "ركن الأطفال",
    descriptionAr: "محتوى خارجي مختار وآمن دون حسابات أطفال أو إعلانات.",
    flag: "page_kids_corner",
    group: "mushaf",
    icon: "kids",
    showOnHomeGrid: true,
  },
  {
    href: "/prayer-times",
    labelAr: "مواقيت الصلاة والتاريخ الهجري",
    descriptionAr: "حساب محلي على الجهاز بطريقة الهيئة المصرية العامة للمساحة.",
    flag: "page_prayer_times",
    group: "mushaf",
    icon: "prayer",
    showOnHomeGrid: true,
  },
  {
    href: "/quran-sources",
    labelAr: "المصادر والاعتمادات",
    descriptionAr: "توثيق مصادر النص العثماني والخطوط والتلاوات والتراخيص.",
    flag: "page_quran_sources",
    group: "mushaf",
    icon: "sources",
  },

  // Community & Info
  {
    href: "/blog",
    labelAr: "المدونة والمقالات",
    descriptionAr: "مقالات وفوائد منشورة في علوم القرآن والتلاوة.",
    flag: "page_blog",
    group: "community",
    icon: "blog",
    showOnHomeGrid: true,
  },
  {
    href: "/faq",
    labelAr: "الأسئلة الشائعة",
    descriptionAr: "إجابات واضحة حول الدراسة والتسجيل والمنصة.",
    flag: "page_faq",
    group: "community",
    icon: "faq",
    showOnHomeGrid: true,
  },
  {
    href: "/join-teacher",
    labelAr: "انضم كمعلم",
    descriptionAr: "نموذج تقديم للمعلمين دون منح صلاحيات قبل موافقة الإدارة.",
    flag: "page_join_teacher",
    group: "community",
    icon: "joinTeacher",
    showOnHomeGrid: true,
  },
  {
    href: "/about",
    labelAr: "عن المنصة",
    descriptionAr: "رؤيتنا ومنهجيتنا في تعليم كتاب الله.",
    flag: "page_about",
    group: "community",
    icon: "about",
  },
  {
    href: "/contact",
    labelAr: "تواصل معنا",
    descriptionAr: "أرسل استفسارك مباشرة إلى إدارة الأكاديمية.",
    flag: "page_contact",
    group: "community",
    icon: "contact",
  },

  // Signed-in Workspace (Student / Parent / Teacher)
  {
    href: "/plan",
    labelAr: "خطة الحفظ اليومية",
    descriptionAr: "الجديد والمراجعة والورد اليومي مع تأشير الإنجاز.",
    flag: "module_memorisation_plan",
    group: "workspace",
    icon: "plan",
    requiresAuth: true,
    showOnHomeGrid: true,
  },
  {
    href: "/hifz",
    labelAr: "متابعة الحفظ والمراجعة",
    descriptionAr: "المقررات وجدول المراجعة المتباعد.",
    flag: "module_hifz_tracker",
    group: "workspace",
    icon: "hifz",
    requiresAuth: true,
  },
  {
    href: "/schedule",
    labelAr: "الجدول الأكاديمي",
    descriptionAr: "مواعيد الحلقات والواجبات بتوقيت القاهرة.",
    flag: "module_timetable",
    group: "workspace",
    icon: "schedule",
    requiresAuth: true,
    showOnHomeGrid: true,
  },
  {
    href: "/assignments",
    labelAr: "الواجبات والمتابعة",
    descriptionAr: "تسليم الواجبات وملاحظات المعلم.",
    flag: "module_assignments",
    group: "workspace",
    icon: "assignments",
    requiresAuth: true,
    showOnHomeGrid: true,
  },
  {
    href: "/parent",
    labelAr: "بوابة ولي الأمر",
    descriptionAr: "متابعة الأبناء المرتبطين للقراءة فقط بعد اعتماد الإدارة.",
    flag: "page_parent_portal",
    group: "workspace",
    icon: "parent",
    requiresAuth: true,
    showOnHomeGrid: true,
  },
  {
    href: "/support",
    labelAr: "الدعم الفني والإدارة",
    descriptionAr: "تذاكر تواصل مباشرة مع إدارة الأكاديمية فقط.",
    flag: "module_support_tickets",
    group: "workspace",
    icon: "support",
    requiresAuth: true,
    showOnHomeGrid: true,
  },
  {
    href: "/surveys",
    labelAr: "الاستبيانات والتزكيات",
    descriptionAr: "شارك رأيك لتحسين تجربة التعلم.",
    flag: "module_surveys",
    group: "workspace",
    icon: "surveys",
    requiresAuth: true,
    showOnHomeGrid: true,
  },
];

const GROUP_LABELS: Record<PlatformSectionGroup["id"], string> = {
  academy: "الأكاديمية",
  mushaf: "المصحف والأنشطة",
  community: "المجتمع",
  workspace: "مساحتي",
};

export function getVisibleSectionGroups(
  siteConfig: SiteConfig,
  isAuthenticated: boolean
): PlatformSectionGroup[] {
  const order: PlatformSectionGroup["id"][] = [
    "mushaf",
    "academy",
    "community",
    "workspace",
  ];
  return order
    .map((id) => ({
      id,
      labelAr: GROUP_LABELS[id],
      links: ALL_PLATFORM_SECTIONS.filter(
        (s) =>
          s.group === id &&
          isVisibilityEnabled(siteConfig, s.flag) &&
          (!s.requiresAuth || isAuthenticated)
      ),
    }))
    .filter((g) => g.links.length > 0);
}

export function getHomeSectionsGridItems(
  siteConfig: SiteConfig,
  isAuthenticated: boolean
): PlatformSectionLink[] {
  return ALL_PLATFORM_SECTIONS.filter(
    (s) =>
      s.showOnHomeGrid &&
      isVisibilityEnabled(siteConfig, s.flag) &&
      (!s.requiresAuth || isAuthenticated)
  );
}

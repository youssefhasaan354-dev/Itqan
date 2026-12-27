import Link from "next/link";
import { AlertCircle, ArrowLeft, CheckCircle2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { requireAdminPageAccess } from "@/lib/auth/session";
import { formatDigits } from "@/lib/numerals";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export default async function AdminOverviewPage() {
  const [, siteConfig] = await Promise.all([
    requireAdminPageAccess(),
    getSiteConfig(),
  ]);

  const t = await getTranslations("admin.overview");
  const navT = await getTranslations("admin.nav");
  const admin = createSupabaseAdminClient();

  const [
    usersRes,
    rolesRes,
    auditRes,
    coursesRes,
    pendingAppsRes,
    pendingOrdersRes,
    pendingReviewsRes,
    openTicketsRes,
    brokenLinksRes,
  ] = await Promise.all([
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null),
    admin
      .from("roles")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null),
    admin.from("audit_log").select("id", { count: "exact", head: true }),
    admin
      .from("courses")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .is("deleted_at", null),
    admin
      .from("admission_applications")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .is("deleted_at", null),
    admin
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .is("deleted_at", null),
    admin
      .from("course_reviews")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .is("deleted_at", null),
    admin
      .from("support_tickets")
      .select("id", { count: "exact", head: true })
      .in("status", ["open", "in_progress"])
      .is("deleted_at", null),
    admin
      .from("broken_link_checks")
      .select("id", { count: "exact", head: true })
      .eq("ok", false),
  ]);

  const cards = [
    {
      label: t("totalUsers"),
      value: formatDigits(usersRes.count ?? 0, siteConfig.numeralStyle),
      href: "/admin/users",
    },
    {
      label: "الدورات المنشورة",
      value: formatDigits(coursesRes.count ?? 0, siteConfig.numeralStyle),
      href: "/admin/content",
    },
    {
      label: t("activeRoles"),
      value: formatDigits(rolesRes.count ?? 0, siteConfig.numeralStyle),
      href: "/admin/users",
    },
    {
      label: t("auditEvents"),
      value: formatDigits(auditRes.count ?? 0, siteConfig.numeralStyle),
      href: "/admin/audit-log",
    },
    {
      label: t("platformStatus"),
      value: siteConfig.maintenanceMode
        ? t("statusMaintenance")
        : t("statusLive"),
      href: "/admin/settings",
    },
  ];

  const pendingItems = [
    {
      label: "طلبات التحاق قيد المراجعة",
      count: pendingAppsRes.count ?? 0,
      href: "/admin/academy?tab=admissions",
    },
    {
      label: "طلبات / إيصالات دفع معلقة",
      count: pendingOrdersRes.count ?? 0,
      href: "/admin/commerce",
    },
    {
      label: "تقييمات دورات تنتظر الاعتماد",
      count: pendingReviewsRes.count ?? 0,
      href: "/admin/reviews",
    },
    {
      label: "تذاكر دعم مفتوحة",
      count: openTicketsRes.count ?? 0,
      href: "/admin/academy?tab=tickets",
    },
    {
      label: "روابط خارجية معطلة مرصودة",
      count: brokenLinksRes.count ?? 0,
      href: "/admin/content",
    },
  ];

  const totalPending = pendingItems.reduce((sum, i) => sum + i.count, 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("heading")}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{t("subtitle")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => (
          <Link
            key={card.label}
            href={card.href}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 transition-colors hover:border-[var(--border-gold)]"
          >
            <p className="text-xs font-medium text-[var(--text-muted)]">
              {card.label}
            </p>
            <p className="font-display mt-2 text-2xl font-bold text-[var(--text-primary)]">
              {card.value}
            </p>
          </Link>
        ))}
      </div>

      {/* Pending Actions Queue */}
      <section className="space-y-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
            {totalPending > 0 ? (
              <AlertCircle className="h-5 w-5 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-[var(--status-success-text)]" />
            )}
            <span>قائمة الإجراءات المعلقة ({totalPending})</span>
          </h2>
        </div>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {pendingItems.map((item) => (
            <Link
              key={item.label}
              href={item.href}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-primary)] px-4 py-3 text-xs transition-colors hover:border-[var(--border-gold)]"
            >
              <span className="font-medium text-[var(--text-primary)]">
                {item.label}
              </span>
              <span className="inline-flex items-center gap-1 font-bold text-[var(--accent-gold)]">
                <span>{formatDigits(item.count, siteConfig.numeralStyle)}</span>
                <ArrowLeft className="h-3 w-3" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/admin/academy"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("academy")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            الالتحاق، الحلقات والحضور، الواجبات، المكتبة، الإجازة، تذاكر الدعم،
            والاستبيانات.
          </p>
        </Link>
        <Link
          href="/admin/content"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("content")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            إدارة المسارات والدورات والوحدات والدروس والروابط الخارجية وفحص
            الأعطال.
          </p>
        </Link>
        <Link
          href="/admin/quizzes"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("quizzes")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            إعداد الاختبارات وبنك الأسئلة وربطها بمنتقي الآيات الموثّق.
          </p>
        </Link>
        <Link
          href="/admin/blog"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("blog")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            إدارة المقالات العلمية والجدولة مع التعقيم الآمن ومنتقي الآيات.
          </p>
        </Link>
        <Link
          href="/admin/cms"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("cms")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            الصفحة الرئيسية، الأسئلة الشائعة، آراء الطلاب، وإصدارات الصفحات
            القانونية.
          </p>
        </Link>
        <Link
          href="/admin/commerce"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("commerce")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            الرسوم والاشتراكات والطلبات اليدوية والكوبونات ومنح التسجيل.
          </p>
        </Link>
        <Link
          href="/admin/communication"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("communication")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            صندوق التواصل، الإعلانات والإشعارات، وقوالب البريد بالإصدارات.
          </p>
        </Link>
        <Link
          href="/admin/analytics"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("analytics")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            التحليلات والتقارير الشهرية المجمعة دون بيانات شخصية.
          </p>
        </Link>
        <Link
          href="/admin/users"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("usersAndRoles")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            البحث، تعديل الأدوار، تعليق الحسابات، ومصفوفة الصلاحيات.
          </p>
        </Link>
        <Link
          href="/admin/settings"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("settings")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            اسم المنصة، الشعارات، الروابط الاجتماعية، وترتيب وظهور الأقسام.
          </p>
        </Link>
        <Link
          href="/admin/audit-log"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("auditLog")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            مراجعة جميع التعديلات الإدارية وحالة البيانات قبل وبعد التغيير.
          </p>
        </Link>
        <Link
          href="/admin/trash"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("trash")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            استعادة المسارات والدورات والمقالات والعناصر المحذوفة مؤقتاً.
          </p>
        </Link>
      </div>
    </div>
  );
}

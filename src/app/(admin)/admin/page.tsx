import Link from "next/link";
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

  const [usersRes, rolesRes, auditRes] = await Promise.all([
    admin
      .from("profiles")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null),
    admin
      .from("roles")
      .select("id", { count: "exact", head: true })
      .is("deleted_at", null),
    admin.from("audit_log").select("id", { count: "exact", head: true }),
  ]);

  const cards = [
    {
      label: t("totalUsers"),
      value: formatDigits(usersRes.count ?? 0, siteConfig.numeralStyle),
      href: "/admin/users",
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

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[var(--text-primary)]">
          {t("heading")}
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">{t("subtitle")}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Link
          href="/admin/content"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("content")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            إدارة المسارات الستة والدورات والوحدات والدروس ومكتبة الوسائط.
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
            الأسئلة الشائعة واعتماد آراء الطلاب وإصدارات الصفحات القانونية.
          </p>
        </Link>
        <Link
          href="/admin/sessions"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("sessions")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            جدولة الحلقات المباشرة وتعيين المعلمين وحماية روابط الدخول.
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
            الطلبات والاسترداد، القسائم، ومنح التسجيل اليدوي الموثّق.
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
            تحليلات التسجيل، التفاعل، الإيرادات، ونقاط التسرب دون بيانات شخصية.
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
            تعديل اسم المنصة، الشعارات، الروابط الاجتماعية، وبوابات الدفع.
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
          href="/admin/reviews"
          className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 transition-opacity hover:opacity-90"
        >
          <h2 className="font-display text-lg font-bold text-[var(--accent-gold)]">
            {navT("reviews")}
          </h2>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            اعتماد أو رفض تقييمات الطلاب المسجلين قبل ظهورها للعامة.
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

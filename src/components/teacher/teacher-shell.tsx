import Link from "next/link";

interface TeacherShellProps {
  teacherName: string;
  activeTab: "overview" | "students" | "recitations" | "sessions" | "courses";
  moduleTeacherAreaEnabled: boolean;
  subtitle?: string;
}

const TEACHER_TABS: Array<{
  key: TeacherShellProps["activeTab"];
  href: string;
  label: string;
}> = [
  { key: "overview", href: "/teacher", label: "نظرة عامة" },
  { key: "students", href: "/teacher/students", label: "طلابي" },
  {
    key: "recitations",
    href: "/teacher/recitations",
    label: "مراجعة التلاوات",
  },
  { key: "sessions", href: "/teacher/sessions", label: "الحلقات والحضور" },
  { key: "courses", href: "/teacher/courses", label: "دوراتي" },
];

export function TeacherShell({
  teacherName,
  activeTab,
  moduleTeacherAreaEnabled,
  subtitle = "تعرض هذه المساحة دوراتك وحلقاتك وطلابك المرتبطين بك فقط.",
}: TeacherShellProps) {
  const visibleTabs = moduleTeacherAreaEnabled
    ? TEACHER_TABS
    : [TEACHER_TABS[0]!];

  return (
    <header className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-[var(--accent-gold)]">
            بوابة المعلم
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-bold text-[var(--text-primary)]">
            أهلاً بك، {teacherName}
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">{subtitle}</p>
        </div>

        <Link
          href="/"
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-medium hover:border-[var(--border-gold)]"
        >
          العودة للموقع
        </Link>
      </div>

      <nav
        aria-label="أقسام بوابة المعلم"
        className="flex flex-wrap gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2 text-xs"
      >
        {visibleTabs.map((tab) => {
          const active = tab.key === activeTab;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`rounded-xl px-4 py-2 font-semibold transition-colors ${
                active
                  ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-secondary)]"
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

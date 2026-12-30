"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowRight,
  BarChart3,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckSquare,
  CreditCard,
  FileClock,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Mail,
  Menu,
  MessageSquareQuote,
  Mic,
  Newspaper,
  Receipt,
  Search,
  Settings,
  Trash2,
  Users,
  Video,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type ReactNode } from "react";

interface AdminShellProps {
  children: ReactNode;
  platformNameAr: string;
  actorName: string;
  actorRoleAr: string;
  permissions: string[];
  isSuperAdmin: boolean;
  liveSessionsEnabled?: boolean;
  onlinePaymentsEnabled?: boolean;
}

interface NavItem {
  href: string;
  labelKey:
    | "overview"
    | "academy"
    | "teachers"
    | "extensions"
    | "mushafEditions"
    | "recitersAudio"
    | "content"
    | "quizzes"
    | "reviews"
    | "blog"
    | "cms"
    | "sessions"
    | "commerce"
    | "fees"
    | "communication"
    | "analytics"
    | "usersAndRoles"
    | "settings"
    | "auditLog"
    | "trash";
  icon: typeof LayoutDashboard;
  requiredPerm?: string;
}

const ADMIN_NAV_ITEMS: NavItem[] = [
  { href: "/admin", labelKey: "overview", icon: LayoutDashboard },
  {
    href: "/admin/academy",
    labelKey: "academy",
    icon: GraduationCap,
  },
  {
    href: "/admin/teachers",
    labelKey: "teachers",
    icon: Users,
    requiredPerm: "users.manage",
  },
  {
    href: "/admin/extensions",
    labelKey: "extensions",
    icon: CalendarDays,
  },
  {
    href: "/admin/mushaf",
    labelKey: "mushafEditions",
    icon: BookMarked,
    requiredPerm: "mushaf.write",
  },
  {
    href: "/admin/reciters",
    labelKey: "recitersAudio",
    icon: Mic,
    requiredPerm: "reciters.write",
  },
  {
    href: "/admin/content",
    labelKey: "content",
    icon: BookOpen,
    requiredPerm: "courses.read",
  },
  {
    href: "/admin/quizzes",
    labelKey: "quizzes",
    icon: CheckSquare,
    requiredPerm: "quizzes.read",
  },
  {
    href: "/admin/reviews",
    labelKey: "reviews",
    icon: MessageSquareQuote,
    requiredPerm: "courses.write",
  },
  {
    href: "/admin/blog",
    labelKey: "blog",
    icon: Newspaper,
    requiredPerm: "blog.write",
  },
  {
    href: "/admin/cms",
    labelKey: "cms",
    icon: FileText,
    requiredPerm: "cms.write",
  },
  {
    href: "/admin/sessions",
    labelKey: "sessions",
    icon: Video,
    requiredPerm: "sessions.write",
  },
  {
    href: "/admin/commerce",
    labelKey: "commerce",
    icon: CreditCard,
    requiredPerm: "commerce.read",
  },
  {
    href: "/admin/fees",
    labelKey: "fees",
    icon: Receipt,
    requiredPerm: "commerce.read",
  },
  {
    href: "/admin/communication",
    labelKey: "communication",
    icon: Mail,
    requiredPerm: "communication.write",
  },
  {
    href: "/admin/analytics",
    labelKey: "analytics",
    icon: BarChart3,
    requiredPerm: "analytics.read",
  },
  {
    href: "/admin/users",
    labelKey: "usersAndRoles",
    icon: Users,
    requiredPerm: "users.read",
  },
  {
    href: "/admin/settings",
    labelKey: "settings",
    icon: Settings,
    requiredPerm: "settings.write",
  },
  {
    href: "/admin/audit-log",
    labelKey: "auditLog",
    icon: FileClock,
    requiredPerm: "audit.read",
  },
  {
    href: "/admin/trash",
    labelKey: "trash",
    icon: Trash2,
  },
];

export function AdminShell({
  children,
  platformNameAr,
  actorName,
  actorRoleAr,
  permissions,
  isSuperAdmin,
  liveSessionsEnabled = false,
  onlinePaymentsEnabled = false,
}: AdminShellProps) {
  const t = useTranslations("admin");
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");

  const visibleItems = useMemo(
    () =>
      ADMIN_NAV_ITEMS.filter((item) => {
        if (item.href === "/admin/sessions" && !liveSessionsEnabled) {
          return false;
        }
        if (item.href === "/admin/extensions") {
          return (
            isSuperAdmin ||
            permissions.includes("sessions.write") ||
            permissions.includes("courses.write") ||
            permissions.includes("users.manage")
          );
        }
        void onlinePaymentsEnabled;
        return (
          !item.requiredPerm ||
          isSuperAdmin ||
          permissions.includes(item.requiredPerm)
        );
      }),
    [isSuperAdmin, liveSessionsEnabled, onlinePaymentsEnabled, permissions]
  );

  const filteredPaletteItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = visibleItems.map((item) => ({
      ...item,
      label: t(`nav.${item.labelKey}`),
    }));
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.href.includes(q)
    );
  }, [query, t, visibleItems]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setPaletteOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between p-4">
      <div className="space-y-6">
        <div className="rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-primary)] p-4">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-emblem.png"
              alt={platformNameAr}
              className="h-9 w-9 shrink-0 object-contain dark:hidden"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-emblem-light.png"
              alt={platformNameAr}
              className="hidden h-9 w-9 shrink-0 object-contain dark:block"
            />
            <p className="font-display text-lg font-bold text-[var(--text-primary)]">
              {platformNameAr}
            </p>
          </div>
          <p className="mt-0.5 text-xs text-[var(--accent-gold)]">
            {t("title")}
          </p>
        </div>

        <nav aria-label={t("title")} className="space-y-1.5">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{t(`nav.${item.labelKey}`)}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
        <div className="rounded-xl bg-[var(--bg-primary)] px-3 py-2.5">
          <p className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {actorName}
          </p>
          <p className="text-[11px] text-[var(--accent-gold)]">{actorRoleAr}</p>
        </div>
        <Link
          href="/"
          className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--border-gold)] hover:text-[var(--text-primary)]"
        >
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("nav.backToSite")}</span>
        </Link>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-[var(--bg-primary)]">
      <div className="mx-auto flex max-w-7xl flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden w-64 shrink-0 border-e border-[var(--border-subtle)] bg-[var(--bg-elevated)] lg:block">
          {SidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 w-72 bg-[var(--bg-elevated)] shadow-xl">
              <div className="flex justify-end p-2">
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label={t("command.close")}
                  className="rounded-lg p-2 text-[var(--text-muted)]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              {SidebarContent}
            </aside>
          </div>
        )}

        {/* Main Content */}
        <div className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label={t("title")}
              className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
              <span>{t("title")}</span>
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-2 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--gold)] hover:text-[var(--text-primary)]"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("command.trigger")}</span>
            </button>
          </div>

          {children}
        </div>
      </div>

      {/* Command Palette Modal */}
      {paletteOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t("command.trigger")}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-24 backdrop-blur-xs"
          onClick={() => setPaletteOpen(false)}
        >
          <div
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
              <Search
                className="h-4 w-4 text-[var(--accent-gold)]"
                aria-hidden="true"
              />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("command.placeholder")}
                className="w-full bg-transparent text-sm text-[var(--text-primary)] outline-none"
              />
              <button
                type="button"
                onClick={() => setPaletteOpen(false)}
                className="rounded-md px-2 py-1 text-xs text-[var(--text-muted)] hover:bg-[var(--bg-muted)]"
              >
                Esc
              </button>
            </div>
            <ul className="max-h-72 overflow-y-auto p-2">
              {filteredPaletteItems.length === 0 ? (
                <li className="px-3 py-6 text-center text-xs text-[var(--text-muted)]">
                  {t("command.empty")}
                </li>
              ) : (
                filteredPaletteItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <button
                        type="button"
                        onClick={() => {
                          setPaletteOpen(false);
                          setQuery("");
                          router.push(item.href);
                        }}
                        className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start text-sm text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
                      >
                        <Icon
                          className="h-4 w-4 text-[var(--accent-gold)]"
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

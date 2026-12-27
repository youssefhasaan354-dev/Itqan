"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  GraduationCap,
  Home,
  LayoutDashboard,
  User,
} from "lucide-react";

export interface MobileBottomNavItem {
  href: string;
  label: string;
  icon: "home" | "courses" | "mushaf" | "dashboard" | "login";
}

const ICONS = {
  home: Home,
  courses: GraduationCap,
  mushaf: BookOpen,
  dashboard: LayoutDashboard,
  login: User,
} as const;

/**
 * Calm, mobile-first bottom navigation bar (`md:hidden`).
 * Automatically hidden on `/admin`, `/teacher`, and `/mushaf` (which owns its
 * dedicated fixed bottom book page-turning bar). Uses transform/opacity only.
 */
export function MobileBottomNav({ items }: { items: MobileBottomNavItem[] }) {
  const pathname = usePathname();

  if (
    items.length === 0 ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/teacher") ||
    pathname.startsWith("/mushaf") ||
    pathname.startsWith("/learn/")
  ) {
    return null;
  }

  return (
    <nav
      aria-label="التنقل السفلي للجوال"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border-subtle)] bg-[var(--bg-primary)]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto flex h-16 max-w-lg items-center justify-around px-2">
        {items.slice(0, 5).map((item) => {
          const Icon = ICONS[item.icon];
          const active =
            item.href === "/"
              ? pathname === "/"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-[56px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition-transform active:scale-95 ${
                active
                  ? "text-[var(--accent-gold)]"
                  : "text-[var(--text-muted)]"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span className="leading-tight">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

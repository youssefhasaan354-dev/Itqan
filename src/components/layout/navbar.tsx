import Link from "next/link";
import { Bell, User } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/shared/brand-logo";
import { PwaInstallButton } from "@/components/pwa/pwa-manager";
import { getVisibleSectionGroups } from "@/config/sections-nav";
import { isVisibilityEnabled, type SiteConfig } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import { DesktopNavMenu } from "./desktop-nav-menu";
import {
  MobileNavDrawer,
  type MobileNavGroup,
  type NavLinkItem,
} from "./mobile-nav-drawer";
import { MotionToggle } from "./motion-toggle";
import { ThemeToggle } from "./theme-toggle";

interface NavbarProps {
  siteConfig: SiteConfig;
  isAuthenticated: boolean;
  canAccessAdmin?: boolean;
  unreadNotificationsCount?: number;
  envReady?: boolean;
}

export async function Navbar({
  siteConfig,
  isAuthenticated,
  canAccessAdmin = false,
  unreadNotificationsCount = 0,
  envReady = true,
}: NavbarProps) {
  const t = await getTranslations("nav");
  const adminT = await getTranslations("admin");

  const showHome = envReady && isVisibilityEnabled(siteConfig, "page_home");
  const showCourses =
    envReady && isVisibilityEnabled(siteConfig, "page_courses");
  const showMushaf = envReady && isVisibilityEnabled(siteConfig, "page_mushaf");
  const showDashboard =
    envReady && isVisibilityEnabled(siteConfig, "page_student_dashboard");
  const showProfile =
    envReady && isVisibilityEnabled(siteConfig, "page_profile");
  const showNotifications =
    envReady && isVisibilityEnabled(siteConfig, "page_notifications");
  const showAuth = envReady && isVisibilityEnabled(siteConfig, "page_auth");

  const sectionGroups = envReady
    ? getVisibleSectionGroups(siteConfig, isAuthenticated)
    : [];

  const mobileGroups: MobileNavGroup[] = sectionGroups.map((g) => ({
    id: g.id,
    labelAr: g.labelAr,
    links: g.links.map((l) => ({ href: l.href, label: l.labelAr })),
  }));

  const flatLinks: NavLinkItem[] = [];
  if (showHome) flatLinks.push({ href: "/", label: t("home") });
  if (showCourses) flatLinks.push({ href: "/courses", label: t("courses") });
  if (showMushaf) flatLinks.push({ href: "/mushaf", label: t("mushaf") });
  if (canAccessAdmin) {
    flatLinks.push({
      href: "/admin",
      label: adminT("title"),
      highlight: true,
    });
  }

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/92 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label={`${siteConfig.platformNameAr} — ${t("home")}`}
          className="flex items-center transition-opacity hover:opacity-85"
        >
          <BrandLogo siteConfig={siteConfig} />
        </Link>

        {envReady && (
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden items-center gap-1 lg:flex"
          >
            {showHome && (
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center rounded-xl px-3 text-sm font-medium whitespace-nowrap text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-secondary)]/70 hover:text-[var(--accent-gold)]"
              >
                {t("home")}
              </Link>
            )}
            <DesktopNavMenu
              groups={sectionGroups.map((g) => ({
                id: g.id,
                labelAr: g.labelAr,
                links: g.links.map((l) => ({
                  href: l.href,
                  labelAr: l.labelAr,
                  descriptionAr: l.descriptionAr,
                })),
              }))}
              adminLink={
                canAccessAdmin
                  ? { href: "/admin", label: adminT("title") }
                  : null
              }
            />
          </nav>
        )}

        <div className="flex items-center gap-2 sm:gap-3">
          {envReady && <PwaInstallButton compact />}
          <span className="hidden md:inline-flex">
            <MotionToggle compact />
          </span>
          <ThemeToggle />
          {envReady &&
            (isAuthenticated ? (
              <div className="flex items-center gap-2">
                {showNotifications && (
                  <Link
                    href="/notifications"
                    aria-label={t("notifications")}
                    title={t("notifications")}
                    className="relative inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-gold)]"
                  >
                    <Bell className="h-4 w-4" aria-hidden="true" />
                    {unreadNotificationsCount > 0 && (
                      <span className="absolute -end-1 -top-1 inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--accent-gold)] px-1 text-[10px] font-bold text-[#001A45]">
                        {formatDigits(
                          unreadNotificationsCount > 99
                            ? 99
                            : unreadNotificationsCount
                        )}
                      </span>
                    )}
                  </Link>
                )}
                {showProfile && (
                  <Link
                    href="/profile"
                    aria-label={t("profile")}
                    title={t("profile")}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition-colors hover:border-[var(--border-gold)]"
                  >
                    <User className="h-4 w-4" aria-hidden="true" />
                  </Link>
                )}
                {showDashboard && (
                  <Link
                    href="/dashboard"
                    className="inline-flex h-11 items-center rounded-full bg-[var(--accent-primary)] px-3.5 text-xs font-medium whitespace-nowrap text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 sm:px-4 sm:text-sm"
                  >
                    {t("dashboard")}
                  </Link>
                )}
              </div>
            ) : showAuth ? (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center rounded-full border border-[var(--border-subtle)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-gold)]"
                >
                  {t("login")}
                </Link>
                <Link
                  href="/register"
                  className="hidden h-11 items-center rounded-full bg-[var(--accent-primary)] px-4 text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 sm:inline-flex"
                >
                  {t("register")}
                </Link>
              </>
            ) : null)}
          {envReady && (
            <MobileNavDrawer
              links={flatLinks}
              groups={mobileGroups}
              registerHref={!isAuthenticated && showAuth ? "/register" : null}
              registerLabel={t("register")}
            />
          )}
        </div>
      </div>
    </header>
  );
}

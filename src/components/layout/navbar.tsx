import Link from "next/link";
import { Bell, User } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/shared/brand-logo";
import { PwaInstallButton } from "@/components/pwa/pwa-manager";
import { isVisibilityEnabled, type SiteConfig } from "@/config/site";
import { formatDigits } from "@/lib/numerals";
import { MobileNavDrawer, type NavLinkItem } from "./mobile-nav-drawer";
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
  const showSources =
    envReady && isVisibilityEnabled(siteConfig, "page_quran_sources");
  const showAbout = envReady && isVisibilityEnabled(siteConfig, "page_about");
  const showTeachers =
    envReady && isVisibilityEnabled(siteConfig, "page_teachers");
  const showPricing =
    envReady && isVisibilityEnabled(siteConfig, "page_pricing");
  const showContact =
    envReady && isVisibilityEnabled(siteConfig, "page_contact");
  const showAdmissions =
    envReady && isVisibilityEnabled(siteConfig, "page_admissions");
  const showLibrary =
    envReady && isVisibilityEnabled(siteConfig, "page_library");
  const showIjazah = envReady && isVisibilityEnabled(siteConfig, "page_ijazah");
  const showDashboard =
    envReady && isVisibilityEnabled(siteConfig, "page_student_dashboard");
  const showHifz =
    envReady && isVisibilityEnabled(siteConfig, "module_hifz_tracker");
  const showProfile =
    envReady && isVisibilityEnabled(siteConfig, "page_profile");
  const showNotifications =
    envReady && isVisibilityEnabled(siteConfig, "page_notifications");
  const showAuth = envReady && isVisibilityEnabled(siteConfig, "page_auth");

  const navLinks: NavLinkItem[] = [];
  if (showHome) navLinks.push({ href: "/", label: t("home") });
  if (showCourses) navLinks.push({ href: "/courses", label: t("courses") });
  if (showMushaf) navLinks.push({ href: "/mushaf", label: t("mushaf") });
  if (showTeachers) navLinks.push({ href: "/teachers", label: t("teachers") });
  if (showPricing) navLinks.push({ href: "/pricing", label: t("pricing") });
  if (showAbout) navLinks.push({ href: "/about", label: t("about") });
  if (showAdmissions) {
    navLinks.push({ href: "/admissions", label: t("admissions") });
  }
  if (showLibrary) {
    navLinks.push({ href: "/library", label: t("library") });
  }
  if (showIjazah) {
    navLinks.push({ href: "/ijazah", label: t("ijazah") });
  }
  if (showContact) navLinks.push({ href: "/contact", label: t("contact") });
  if (showSources) {
    navLinks.push({ href: "/quran-sources", label: t("quranSources") });
  }
  if (isAuthenticated && showHifz) {
    navLinks.push({ href: "/hifz", label: t("hifz") });
  }
  if (canAccessAdmin) {
    navLinks.push({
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

        {envReady && navLinks.length > 0 && (
          <nav
            aria-label="التنقل الرئيسي"
            className="hidden items-center gap-4 text-sm font-medium whitespace-nowrap text-[var(--text-secondary)] lg:flex xl:gap-5"
          >
            {navLinks.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={
                  item.highlight
                    ? "font-semibold text-[var(--accent-gold)] transition-opacity hover:opacity-85"
                    : "transition-colors hover:text-[var(--accent-gold)]"
                }
              >
                {item.label}
              </Link>
            ))}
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
              links={navLinks}
              registerHref={!isAuthenticated && showAuth ? "/register" : null}
              registerLabel={t("register")}
            />
          )}
        </div>
      </div>
    </header>
  );
}

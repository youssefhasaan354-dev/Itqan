import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { BrandLogo } from "@/components/shared/brand-logo";
import { PwaInstallButton } from "@/components/pwa/pwa-manager";
import { isVisibilityEnabled, type SiteConfig } from "@/config/site";
import { MobileNavDrawer, type NavLinkItem } from "./mobile-nav-drawer";
import { ThemeToggle } from "./theme-toggle";

interface NavbarProps {
  siteConfig: SiteConfig;
  isAuthenticated: boolean;
  canAccessAdmin?: boolean;
  envReady?: boolean;
}

export async function Navbar({
  siteConfig,
  isAuthenticated,
  canAccessAdmin = false,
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
  const showDashboard =
    envReady && isVisibilityEnabled(siteConfig, "page_student_dashboard");
  const showAuth = envReady && isVisibilityEnabled(siteConfig, "page_auth");

  const navLinks: NavLinkItem[] = [];
  if (showHome) navLinks.push({ href: "/", label: t("home") });
  if (showCourses) navLinks.push({ href: "/courses", label: t("courses") });
  if (showMushaf) navLinks.push({ href: "/mushaf", label: t("mushaf") });
  if (showSources) {
    navLinks.push({ href: "/quran-sources", label: t("quranSources") });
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
            className="hidden items-center gap-6 text-sm font-medium text-[var(--text-secondary)] md:flex"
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
          <ThemeToggle />
          {envReady &&
            (isAuthenticated ? (
              showDashboard && (
                <Link
                  href="/dashboard"
                  className="inline-flex h-9 items-center rounded-full bg-[var(--accent-primary)] px-4 text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90"
                >
                  {t("dashboard")}
                </Link>
              )
            ) : showAuth ? (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center rounded-full border border-[var(--border-subtle)] px-3.5 text-sm font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-gold)]"
                >
                  {t("login")}
                </Link>
                <Link
                  href="/register"
                  className="hidden h-9 items-center rounded-full bg-[var(--accent-primary)] px-4 text-sm font-medium text-[var(--accent-primary-fg)] transition-opacity hover:opacity-90 sm:inline-flex"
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

import type { Metadata } from "next";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Footer } from "@/components/layout/footer";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import {
  MobileBottomNav,
  type MobileBottomNavItem,
} from "@/components/layout/mobile-bottom-nav";
import { Navbar } from "@/components/layout/navbar";
import { MotionProvider } from "@/components/providers/motion-provider";
import { RouteTransitionShell } from "@/components/motion/sacred-motion";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { PwaProvider } from "@/components/pwa/pwa-manager";
import {
  getPublicEnv,
  isDatabaseEnvReady,
  isPreviewDeployEnv,
} from "@/config/public-env";
import { DEFAULT_SITE_CONFIG, isVisibilityEnabled } from "@/config/site";
import { LOCALE_META, pickLocalized, resolveLocale } from "@/i18n/config";
import { canAccessAdminArea, getAuthSessionContext } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import "./globals.css";

export const dynamic = "force-dynamic";

const tajawal = localFont({
  src: [
    {
      path: "../../public/fonts/tajawal-arabic-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/tajawal-latin-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/tajawal-arabic-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../public/fonts/tajawal-latin-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../public/fonts/tajawal-arabic-700.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../../public/fonts/tajawal-latin-700.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-tajawal",
  display: "swap",
});

const amiri = localFont({
  src: [
    {
      path: "../../public/fonts/amiri-arabic-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/amiri-latin-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/amiri-arabic-700.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../../public/fonts/amiri-latin-700.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-amiri",
  display: "swap",
});

const uthmaniHafs = localFont({
  src: [
    {
      path: "../../public/fonts/uthmanic-hafs.woff2",
      weight: "400",
      style: "normal",
    },
  ],
  variable: "--font-uthmani-hafs",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  fallback: [],
});

export async function generateMetadata(): Promise<Metadata> {
  const locale = resolveLocale(await getLocale());
  const envReady = isDatabaseEnvReady();
  const isPreview = isPreviewDeployEnv();
  const siteConfig = envReady ? await getSiteConfig() : DEFAULT_SITE_CONFIG;
  const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
  const displayName = pickLocalized(
    locale,
    siteConfig.platformNameAr,
    siteConfig.platformNameEn
  );
  const displayTagline = pickLocalized(
    locale,
    siteConfig.taglineAr,
    siteConfig.taglineEn
  );
  const ogVersion = encodeURIComponent(
    `${displayName}:${siteConfig.logoLightUrl ?? "default"}:${siteConfig.siteImages?.ogImage ?? "og"}`
  );
  const fullHomeTitle = `${displayName} — ${displayTagline}`;

  return {
    metadataBase: new URL(appUrl),
    robots:
      !envReady || isPreview ? { index: false, follow: false } : undefined,
    title: {
      default: fullHomeTitle,
      template: `%s | ${displayName}`,
    },
    description: `${displayTagline} — ${siteConfig.platformNameEn}`,
    openGraph: {
      title: fullHomeTitle,
      description: displayTagline,
      siteName: displayName,
      locale: locale === "en" ? "en_US" : "ar_EG",
      images: [
        {
          url: `/api/og?v=${ogVersion}`,
          width: 1200,
          height: 630,
          alt:
            locale === "en"
              ? `${displayName} logo`
              : `شعار ${siteConfig.platformNameAr}`,
        },
      ],
    },
    icons: {
      icon: siteConfig.faviconUrl ?? "/brand/favicon.png",
      apple: siteConfig.faviconUrl ?? "/brand/icon-192.png",
    },
  };
}

const ANTI_FOUC_THEME_SCRIPT = `
(function() {
  try {
    var pref = localStorage.getItem('itqan-theme') || 'light';
    var isDark = pref === 'dark';
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  } catch (_) {}
})();
`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  const locale = resolveLocale(await getLocale());
  const localeMeta = LOCALE_META[locale];
  const messages = await getMessages();
  const tCommon = await getTranslations("common");
  const tNav = await getTranslations("nav");
  const envReady = isDatabaseEnvReady();
  const siteConfig = envReady ? await getSiteConfig() : DEFAULT_SITE_CONFIG;

  // Validate optional admin hex color overrides strictly (no CSS injection)
  const hexRe = /^#[0-9a-fA-F]{6}$/;
  const customStyleVars: Record<string, string> = {};
  if (
    siteConfig.customColors?.primaryNavy &&
    hexRe.test(siteConfig.customColors.primaryNavy)
  ) {
    customStyleVars["--navy"] = siteConfig.customColors.primaryNavy;
  }
  if (
    siteConfig.customColors?.accentGold &&
    hexRe.test(siteConfig.customColors.accentGold)
  ) {
    customStyleVars["--gold"] = siteConfig.customColors.accentGold;
  }
  if (
    siteConfig.customColors?.accentGoldText &&
    hexRe.test(siteConfig.customColors.accentGoldText)
  ) {
    customStyleVars["--gold-deep"] = siteConfig.customColors.accentGoldText;
  }

  const authCtx = envReady ? await getAuthSessionContext() : null;
  const isAuthenticated = Boolean(authCtx);
  const canAccessAdmin = Boolean(
    authCtx && canAccessAdminArea(authCtx.effectiveUser)
  );

  let unreadNotificationsCount = 0;
  if (
    envReady &&
    authCtx &&
    isVisibilityEnabled(siteConfig, "page_notifications")
  ) {
    const admin = createSupabaseAdminClient();
    const { count } = await admin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", authCtx.effectiveUser.userId)
      .eq("is_read", false);
    unreadNotificationsCount = count ?? 0;
  }

  const mobileNavItems: MobileBottomNavItem[] = [];
  if (envReady) {
    if (isVisibilityEnabled(siteConfig, "page_home")) {
      mobileNavItems.push({ href: "/", label: tNav("home"), icon: "home" });
    }
    if (isVisibilityEnabled(siteConfig, "page_courses")) {
      mobileNavItems.push({
        href: "/courses",
        label: tNav("courses"),
        icon: "courses",
      });
    }
    if (isVisibilityEnabled(siteConfig, "page_mushaf")) {
      mobileNavItems.push({
        href: "/mushaf",
        label: tNav("mushaf"),
        icon: "mushaf",
      });
    }
    if (
      isAuthenticated &&
      isVisibilityEnabled(siteConfig, "page_student_dashboard")
    ) {
      mobileNavItems.push({
        href: "/dashboard",
        label: tNav("dashboard"),
        icon: "dashboard",
      });
    } else if (isVisibilityEnabled(siteConfig, "page_auth")) {
      mobileNavItems.push({
        href: "/login",
        label: tNav("login"),
        icon: "login",
      });
    }
  }

  return (
    <html
      lang={localeMeta.htmlLang}
      dir={localeMeta.dir}
      style={customStyleVars as React.CSSProperties}
      suppressHydrationWarning
      className={`${tajawal.variable} ${amiri.variable} ${uthmaniHafs.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: ANTI_FOUC_THEME_SCRIPT }} />
      </head>
      <body className="bg-sacred-grain flex min-h-dvh flex-col antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[var(--accent-primary)] focus:px-4 focus:py-2 focus:text-sm focus:text-[var(--accent-primary-fg)]"
        >
          {tCommon("skipToContent")}
        </a>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <ThemeProvider>
            <QueryProvider>
              <PwaProvider
                pwaEnabled={envReady && siteConfig.pwaEnabled}
                pwaKillSwitch={!envReady || siteConfig.pwaKillSwitch}
                pwaInstallPromptEnabled={
                  envReady && siteConfig.pwaInstallPromptEnabled
                }
              >
                <MotionProvider motionLevel={siteConfig.motionLevel}>
                  {authCtx?.isImpersonating && (
                    <ImpersonationBanner
                      targetName={authCtx.effectiveUser.fullName}
                      targetEmail={authCtx.effectiveUser.email}
                      targetRoleAr={authCtx.effectiveUser.roleNameAr}
                    />
                  )}
                  <Navbar
                    siteConfig={siteConfig}
                    isAuthenticated={isAuthenticated}
                    canAccessAdmin={canAccessAdmin}
                    unreadNotificationsCount={unreadNotificationsCount}
                    envReady={envReady}
                  />
                  <main id="main-content" className="flex-1">
                    <RouteTransitionShell>{children}</RouteTransitionShell>
                  </main>
                  <div className="pb-16 md:pb-0">
                    <Footer siteConfig={siteConfig} envReady={envReady} />
                  </div>
                  <MobileBottomNav items={mobileNavItems} />
                </MotionProvider>
              </PwaProvider>
            </QueryProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

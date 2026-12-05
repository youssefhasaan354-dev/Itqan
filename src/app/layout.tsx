import type { Metadata } from "next";
import localFont from "next/font/local";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Footer } from "@/components/layout/footer";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { Navbar } from "@/components/layout/navbar";
import { MotionProvider } from "@/components/providers/motion-provider";
import { QueryProvider } from "@/components/providers/query-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { canAccessAdminArea, getAuthSessionContext } from "@/lib/auth/session";
import { getSiteConfig } from "@/lib/supabase/site-settings";
import "./globals.css";

const ibmPlexArabic = localFont({
  src: [
    {
      path: "../../public/fonts/ibm-plex-sans-arabic-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/ibm-plex-sans-arabic-latin-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../../public/fonts/ibm-plex-sans-arabic-500.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../../public/fonts/ibm-plex-sans-arabic-700.woff2",
      weight: "700",
      style: "normal",
    },
    {
      path: "../../public/fonts/ibm-plex-sans-arabic-latin-700.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
});

const reemKufi = localFont({
  src: [
    {
      path: "../../public/fonts/reem-kufi-600.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../../public/fonts/reem-kufi-700.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-reem-kufi",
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
  adjustFontFallback: false,
  fallback: [],
});

export async function generateMetadata(): Promise<Metadata> {
  const siteConfig = await getSiteConfig();
  return {
    title: {
      default: `${siteConfig.platformNameAr} — ${siteConfig.taglineAr}`,
      template: `%s | ${siteConfig.platformNameAr}`,
    },
    description: siteConfig.taglineAr,
    openGraph: {
      title: siteConfig.platformNameAr,
      description: siteConfig.taglineAr,
      siteName: siteConfig.platformNameAr,
    },
    icons: siteConfig.faviconUrl ? { icon: siteConfig.faviconUrl } : undefined,
  };
}

const ANTI_FOUC_THEME_SCRIPT = `
(function() {
  try {
    var pref = localStorage.getItem('itqan-theme') || 'system';
    var isDark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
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
  const locale = await getLocale();
  const messages = await getMessages();
  const tCommon = await getTranslations("common");
  const siteConfig = await getSiteConfig();

  const authCtx = await getAuthSessionContext();
  const isAuthenticated = Boolean(authCtx);
  const canAccessAdmin = Boolean(
    authCtx && canAccessAdminArea(authCtx.effectiveUser)
  );

  return (
    <html
      lang={locale}
      dir={locale === "ar" ? "rtl" : "ltr"}
      suppressHydrationWarning
      className={`${ibmPlexArabic.variable} ${reemKufi.variable} ${uthmaniHafs.variable}`}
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
              <MotionProvider>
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
                />
                <main id="main-content" className="flex-1">
                  {children}
                </main>
                <Footer siteConfig={siteConfig} />
              </MotionProvider>
            </QueryProvider>
          </ThemeProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

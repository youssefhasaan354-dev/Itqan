import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv, isPreviewDeployEnv } from "@/config/public-env";

function applyPreviewRobotsHeader(response: NextResponse): NextResponse {
  if (isPreviewDeployEnv()) {
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return response;
}

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const env = getPublicEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return applyPreviewRobotsHeader(response);
  }

  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(
          cookiesToSet: Array<{
            name: string;
            value: string;
            options: CookieOptions;
          }>
        ) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Refresh session cookies if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;
  const matchesPrefix = (prefix: string) =>
    pathname === prefix || pathname.startsWith(`${prefix}/`);
  const redirectProtectedPrefixes = ["/dashboard", "/teacher", "/admin"];
  const isProtected = redirectProtectedPrefixes.some(matchesPrefix);
  const isPrivateStudentRoute =
    pathname === "/certificates" ||
    matchesPrefix("/hifz") ||
    matchesPrefix("/profile") ||
    matchesPrefix("/notifications") ||
    matchesPrefix("/sessions") ||
    matchesPrefix("/orders");

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    loginUrl.searchParams.set("redirect", pathname);
    return applyPreviewRobotsHeader(NextResponse.redirect(loginUrl));
  }

  const hasSupabaseSessionCookie = request.cookies
    .getAll()
    .some((c) => c.name.startsWith("sb-"));

  if (
    user ||
    hasSupabaseSessionCookie ||
    isProtected ||
    isPrivateStudentRoute
  ) {
    response.headers.set("X-Athar-Auth", "1");
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
  } else {
    response.headers.set("X-Athar-Auth", "0");
  }

  return applyPreviewRobotsHeader(response);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)",
  ],
};

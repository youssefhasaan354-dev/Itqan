import { ImageResponse } from "next/og";
import { BRAND_HEX } from "@/lib/brand-tokens";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function fetchAsDataUri(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(4000),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") ?? "image/png";
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${contentType};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

export async function GET() {
  const siteConfig = await getSiteConfig();
  const customLogoSrc =
    siteConfig.logoLightUrl &&
    siteConfig.logoLightUrl !== "/brand/logo-navbar.png" &&
    siteConfig.logoLightUrl !== "/brand/logo-emblem.png"
      ? siteConfig.logoLightUrl
      : null;
  const logoSrc = customLogoSrc ?? "/brand/logo.png";

  const embeddedLogo = logoSrc
    ? logoSrc.startsWith("/")
      ? null
      : await fetchAsDataUri(logoSrc)
    : null;

  let localLogoDataUri: string | null = embeddedLogo;
  if (!localLogoDataUri && logoSrc?.startsWith("/")) {
    try {
      const { readFile } = await import("node:fs/promises");
      const path = await import("node:path");
      const buf = await readFile(
        path.join(process.cwd(), "public", logoSrc.replace(/^\/+/, ""))
      );
      localLogoDataUri = `data:image/png;base64,${buf.toString("base64")}`;
    } catch {
      localLogoDataUri = null;
    }
  }

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: BRAND_HEX.white,
        border: `8px solid ${BRAND_HEX.goldBorderLight}`,
      }}
    >
      {localLogoDataUri ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={localLogoDataUri}
          alt={`شعار ${siteConfig.platformNameAr}`}
          width={490}
          height={490}
          style={{ objectFit: "contain", borderRadius: 24 }}
        />
      ) : (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 20,
            color: BRAND_HEX.navy,
            textAlign: "center",
            padding: 40,
          }}
        >
          <div style={{ fontSize: 82, fontWeight: 700 }}>
            {siteConfig.platformNameAr}
          </div>
          <div
            style={{
              fontSize: 38,
              color: BRAND_HEX.goldText,
              fontWeight: 600,
            }}
          >
            {siteConfig.taglineAr}
          </div>
        </div>
      )}
    </div>,
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
      },
    }
  );
}

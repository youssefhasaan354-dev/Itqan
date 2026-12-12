import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { DEFAULT_SITE_CONFIG } from "@/config/site";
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
  const logoSrc = siteConfig.logoLightUrl ?? siteConfig.logoDarkUrl;

  const isDefaultBrand =
    siteConfig.platformNameAr === DEFAULT_SITE_CONFIG.platformNameAr &&
    siteConfig.taglineAr === DEFAULT_SITE_CONFIG.taglineAr &&
    (!logoSrc || logoSrc.endsWith("/brand/athar-alquran-logo-navbar.png"));

  if (isDefaultBrand && logoSrc) {
    try {
      const staticOg = await readFile(
        path.join(process.cwd(), "public/brand/og-default.png")
      );
      return new Response(staticOg, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
        },
      });
    } catch {
      // Fall through to dynamic ImageResponse
    }
  }

  const embeddedLogo = logoSrc ? await fetchAsDataUri(logoSrc) : null;

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#F8F3E6",
        border: "8px solid rgba(202, 142, 43, 0.35)",
      }}
    >
      {embeddedLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={embeddedLogo}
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
            color: "#002057",
            textAlign: "center",
            padding: 40,
          }}
        >
          <div style={{ fontSize: 82, fontWeight: 700 }}>
            {siteConfig.platformNameAr}
          </div>
          <div style={{ fontSize: 38, color: "#8A5C12", fontWeight: 600 }}>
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

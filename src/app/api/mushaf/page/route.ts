import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import { getMushafPageData } from "@/lib/quran/mushaf";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const querySchema = z.object({
  edition: z.string().trim().min(2).max(90).default("hafs-default"),
  page: z.coerce.number().int().min(1).max(2000),
});

export async function GET(request: Request) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_mushaf")) {
    return NextResponse.json(
      { error: "المصحف غير مفعّل حالياً." },
      { status: 404 }
    );
  }

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-page:${hashClientIpFromRequest(request)}`,
    limit: 180,
    windowSeconds: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تجاوزت الحد المسموح مؤقتاً." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    edition: searchParams.get("edition") || "hafs-default",
    page: searchParams.get("page") || "1",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "رقم الصفحة أو الطبعة غير صالح." },
      { status: 400 }
    );
  }

  const pageData = await getMushafPageData(
    parsed.data.page,
    parsed.data.edition
  );
  if (pageData.loadError && pageData.ayahs.length === 0) {
    return NextResponse.json({ error: pageData.loadError }, { status: 404 });
  }

  return NextResponse.json(
    {
      edition: parsed.data.edition,
      page: pageData.page,
      ayahs: pageData.ayahs,
      madaniLines: pageData.madaniLines,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=86400",
        "X-Athar-Cacheable": "public",
      },
    }
  );
}

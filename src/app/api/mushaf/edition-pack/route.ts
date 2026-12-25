import { NextResponse } from "next/server";
import { z } from "zod";
import { isDatabaseEnvReady } from "@/config/public-env";
import { isVisibilityEnabled } from "@/config/site";
import {
  computeOfflinePackSha256,
  type OfflinePackAyahItem,
} from "@/lib/pwa/offline-pack-crypto";
import { hashClientIpFromRequest } from "@/lib/quran/audio-security";
import {
  BUILTIN_HAFS_EDITION,
  getMushafCatalogData,
  getPublishedMultiRiwayaCatalog,
} from "@/lib/quran/mushaf";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteConfig } from "@/lib/supabase/site-settings";

const querySchema = z.object({
  edition: z.string().trim().min(2).max(90).default("hafs-default"),
});

export async function GET(request: Request) {
  if (!isDatabaseEnvReady()) {
    return NextResponse.json(
      { error: "الخدمة في وضع التجهيز حالياً." },
      { status: 503 }
    );
  }

  const siteConfig = await getSiteConfig();
  if (
    !isVisibilityEnabled(siteConfig, "page_mushaf") ||
    !siteConfig.pwaEnabled ||
    !siteConfig.pwaOfflinePacksEnabled ||
    siteConfig.pwaKillSwitch
  ) {
    return NextResponse.json(
      { error: "خدمة تنزيل المصحف للقراءة دون إنترنت معطّلة من الإدارة حالياً." },
      { status: 403 }
    );
  }

  const rl = await consumeRateLimit({
    bucketKey: `mushaf-pack:${hashClientIpFromRequest(request)}`,
    limit: 20,
    windowSeconds: 3600,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "تم تجاوز الحد المسموح لتحميل حزم المصحف، حاول بعد قليل." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    edition: searchParams.get("edition") || "hafs-default",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "معرّف الطبعة غير صالح." },
      { status: 400 }
    );
  }

  const [catalog, multiCatalog] = await Promise.all([
    getMushafCatalogData(),
    getPublishedMultiRiwayaCatalog(),
  ]);
  const surahMap = new Map(catalog.surahs.map((s) => [s.number, s.nameAr]));
  const editionMeta = multiCatalog.editions.find(
    (e) => e.slug === parsed.data.edition
  );

  if (!editionMeta) {
    return NextResponse.json(
      { error: "طبعة المصحف المطلوبة غير منشورة." },
      { status: 404 }
    );
  }

  const admin = createSupabaseAdminClient();
  const ayahs: OfflinePackAyahItem[] = [];

  if (editionMeta.slug === BUILTIN_HAFS_EDITION.slug) {
    const ranges: Array<[number, number]> = [
      [0, 999],
      [1000, 1999],
      [2000, 2999],
      [3000, 3999],
      [4000, 4999],
      [5000, 5999],
      [6000, 6999],
    ];
    const batches = await Promise.all(
      ranges.map(([from, to]) =>
        admin
          .from("ayahs")
          .select(
            "id, surah_number, ayah_number, verse_key, text_uthmani, juz, hizb, page, sajdah"
          )
          .order("id", { ascending: true })
          .range(from, to)
      )
    );
    for (const b of batches) {
      for (const r of b.data ?? []) {
        ayahs.push({
          id: r.id,
          surahNumber: r.surah_number,
          surahNameAr: surahMap.get(r.surah_number) ?? `سورة ${r.surah_number}`,
          ayahNumber: r.ayah_number,
          verseKey: r.verse_key,
          textUthmani: r.text_uthmani,
          juz: r.juz,
          hizb: r.hizb,
          page: r.page,
          sajdah: r.sajdah,
        });
      }
    }
  } else {
    const { data: edRow } = await admin
      .from("mushaf_editions")
      .select("id, current_import_version, status")
      .eq("slug", editionMeta.slug)
      .eq("status", "published")
      .is("deleted_at", null)
      .maybeSingle();

    if (!edRow) {
      return NextResponse.json(
        { error: "طبعة المصحف غير متاحة." },
        { status: 404 }
      );
    }

    const pageSize = 1000;
    for (let offset = 0; offset < 7000; offset += pageSize) {
      const { data: chunk } = await admin
        .from("edition_ayahs")
        .select(
          "id, surah_number, ayah_number, verse_key, text_script, juz, page"
        )
        .eq("edition_id", edRow.id)
        .eq("import_version", edRow.current_import_version)
        .order("surah_number", { ascending: true })
        .order("ayah_number", { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (!chunk || chunk.length === 0) break;
      for (const r of chunk) {
        ayahs.push({
          id: r.id,
          surahNumber: r.surah_number,
          surahNameAr: surahMap.get(r.surah_number) ?? `سورة ${r.surah_number}`,
          ayahNumber: r.ayah_number,
          verseKey: r.verse_key,
          textUthmani: r.text_script,
          juz: r.juz,
          hizb: 1,
          page: r.page,
          sajdah: null,
        });
      }
      if (chunk.length < pageSize) break;
    }
  }

  const packSha256 = await computeOfflinePackSha256(
    editionMeta.slug,
    editionMeta.cacheVersion,
    ayahs
  );

  return NextResponse.json(
    {
      edition: {
        slug: editionMeta.slug,
        nameAr: editionMeta.nameAr,
        riwayaSlug: editionMeta.riwayaSlug,
        pagesCount: editionMeta.pagesCount,
        cacheVersion: editionMeta.cacheVersion,
        manifestChecksum: editionMeta.manifestChecksum,
        layoutSource: editionMeta.layoutSource,
        fontUrl: editionMeta.fontUrl,
      },
      packSha256,
      ayahsCount: ayahs.length,
      surahs: catalog.surahs,
      ayahs,
    },
    {
      headers: {
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        "X-Athar-Cacheable": "public",
      },
    }
  );
}

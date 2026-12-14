import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MushafReaderClient } from "@/features/mushaf/mushaf-reader-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import {
  clampMushafPage,
  getMushafCatalogData,
  getMushafPageData,
  getMushafUserState,
  resolveSurahAyahPage,
  type MushafUserState,
} from "@/lib/quran/mushaf";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "المصحف الشريف",
  description:
    "تلاوة المصحف الشريف بالرسم العثماني العالي الدقة وتخطيط المصحف المدني مع التجويد والاستماع للآيات.",
};

export const dynamic = "force-dynamic";

export default async function MushafPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    surah?: string;
    ayah?: string;
    juz?: string;
    verse?: string;
  }>;
}) {
  const [params, siteConfig, ctx, catalog] = await Promise.all([
    searchParams,
    getSiteConfig(),
    getAuthSessionContext(),
    getMushafCatalogData(),
  ]);

  if (!siteConfig.publicMushafEnabled && !ctx) {
    redirect("/login?redirect=/mushaf");
  }

  let targetPage = clampMushafPage(params.page ?? 1);
  let highlightVerse = params.verse ?? null;

  if (!params.page && params.surah) {
    const surahNum = Number.parseInt(params.surah, 10);
    const ayahNum = Number.parseInt(params.ayah ?? "1", 10) || 1;
    if (surahNum >= 1 && surahNum <= 114) {
      targetPage = await resolveSurahAyahPage(surahNum, ayahNum);
      highlightVerse = `${surahNum}:${ayahNum}`;
    }
  } else if (!params.page && params.juz) {
    const juzNum = Number.parseInt(params.juz, 10);
    const juzEntry = catalog.juzStarts.find((j) => j.juz === juzNum);
    if (juzEntry) {
      targetPage = juzEntry.page;
      highlightVerse = juzEntry.verseKey;
    }
  }

  const pageData = await getMushafPageData(targetPage);
  const pageAyahIds = pageData.ayahs.map((a) => a.id);

  let userState: MushafUserState = {
    bookmarks: [],
    lastReadPage: null,
    notesByAyahId: {},
    preferredReciterId: null,
  };

  if (ctx) {
    userState = await getMushafUserState(ctx.realUser.userId, pageAyahIds);
  }

  return (
    <MushafReaderClient
      page={pageData.page}
      ayahs={pageData.ayahs}
      madaniLines={pageData.madaniLines}
      surahs={catalog.surahs}
      juzStarts={catalog.juzStarts}
      bismillahText={catalog.bismillahText}
      reciters={catalog.reciters}
      isAuthenticated={Boolean(ctx)}
      initialUserState={userState}
      highlightVerseKey={highlightVerse}
      numeralStyle={siteConfig.numeralStyle}
    />
  );
}

import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import { MushafReaderClient } from "@/features/mushaf/mushaf-reader-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import {
  BUILTIN_HAFS_EDITION,
  BUILTIN_HAFS_RIWAYA,
  clampMushafPage,
  getMushafCatalogData,
  getMushafPageData,
  getMushafUserState,
  getPublishedMultiRiwayaCatalog,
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
    riwaya?: string;
    edition?: string;
  }>;
}) {
  const [params, siteConfig, ctx, catalog, multiCatalog] = await Promise.all([
    searchParams,
    getSiteConfig(),
    getAuthSessionContext(),
    getMushafCatalogData(),
    getPublishedMultiRiwayaCatalog(),
  ]);

  if (!isVisibilityEnabled(siteConfig, "page_mushaf")) {
    notFound();
  }

  if (!siteConfig.publicMushafEnabled && !ctx) {
    redirect("/login?redirect=/mushaf");
  }

  const requestedRiwaya = params.riwaya?.trim() || "hafs-default";
  const activeRiwaya =
    multiCatalog.riwayat.find((r) => r.slug === requestedRiwaya) ??
    BUILTIN_HAFS_RIWAYA;

  const editionsForRiwaya = multiCatalog.editions.filter(
    (e) => e.riwayaSlug === activeRiwaya.slug
  );
  const requestedEdition = params.edition?.trim() || "";
  const activeEdition =
    editionsForRiwaya.find((e) => e.slug === requestedEdition) ??
    editionsForRiwaya[0] ??
    BUILTIN_HAFS_EDITION;

  let targetPage =
    activeEdition.slug === "hafs-default"
      ? clampMushafPage(params.page ?? 1)
      : Math.max(
          1,
          Math.min(
            activeEdition.pagesCount,
            Number.parseInt(String(params.page ?? "1"), 10) || 1
          )
        );
  let highlightVerse = params.verse ?? null;

  if (!params.page && params.surah && activeEdition.slug === "hafs-default") {
    const surahNum = Number.parseInt(params.surah, 10);
    const ayahNum = Number.parseInt(params.ayah ?? "1", 10) || 1;
    if (surahNum >= 1 && surahNum <= 114) {
      targetPage = await resolveSurahAyahPage(surahNum, ayahNum);
      highlightVerse = `${surahNum}:${ayahNum}`;
    }
  } else if (
    !params.page &&
    params.juz &&
    activeEdition.slug === "hafs-default"
  ) {
    const juzNum = Number.parseInt(params.juz, 10);
    const juzEntry = catalog.juzStarts.find((j) => j.juz === juzNum);
    if (juzEntry) {
      targetPage = juzEntry.page;
      highlightVerse = juzEntry.verseKey;
    }
  }

  const pageData = await getMushafPageData(targetPage, activeEdition.slug);
  const pageAyahIds =
    activeEdition.slug === "hafs-default"
      ? pageData.ayahs.map((a) => a.id)
      : [];

  let userState: MushafUserState = {
    bookmarks: [],
    lastReadPage: null,
    notesByAyahId: {},
    preferredReciterId: null,
  };

  if (ctx) {
    userState = await getMushafUserState(ctx.realUser.userId, pageAyahIds);
  }

  const recitersForRiwaya =
    multiCatalog.recitersByRiwayaSlug[activeRiwaya.slug] ?? [];

  return (
    <MushafReaderClient
      page={pageData.page}
      ayahs={pageData.ayahs}
      madaniLines={pageData.madaniLines}
      surahs={catalog.surahs}
      juzStarts={catalog.juzStarts}
      bismillahText={catalog.bismillahText}
      reciters={recitersForRiwaya}
      riwayat={multiCatalog.riwayat}
      editions={editionsForRiwaya}
      activeRiwayaSlug={activeRiwaya.slug}
      activeEdition={activeEdition}
      isAuthenticated={Boolean(ctx)}
      initialUserState={userState}
      highlightVerseKey={highlightVerse}
      numeralStyle={siteConfig.numeralStyle}
      showRiwayaSelectors={isVisibilityEnabled(
        siteConfig,
        "mushaf_riwaya_selectors"
      )}
      loadError={pageData.loadError ?? catalog.loadError}
    />
  );
}

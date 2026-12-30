import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import { MushafReaderClient } from "@/features/mushaf/mushaf-reader-client";
import { getAuthSessionContext } from "@/lib/auth/session";
import {
  BUILTIN_HAFS_EDITION,
  BUILTIN_HAFS_RIWAYA,
  clampMushafPage,
  getHafsPageFontBaseUrl,
  getMushafCatalogData,
  getMushafPageData,
  getMushafUserState,
  getPublishedMultiRiwayaCatalog,
  resolveSurahAyahPage,
  type MushafUserState,
} from "@/lib/quran/mushaf";
import { getServerRiwayaAccess } from "@/lib/quran/riwaya-access.server";
import { toCatalogRiwayaSlug } from "@/lib/quran/riwaya-slugs";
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
    word?: string;
    juz?: string;
    hizb?: string;
    verse?: string;
    riwaya?: string;
    edition?: string;
    mode?: string;
  }>;
}) {
  const [params, siteConfig, ctx, catalog, multiCatalog, riwayaAccess] =
    await Promise.all([
      searchParams,
      getSiteConfig(),
      getAuthSessionContext(),
      getMushafCatalogData(),
      getPublishedMultiRiwayaCatalog(),
      getServerRiwayaAccess(),
    ]);

  if (!isVisibilityEnabled(siteConfig, "page_mushaf")) {
    notFound();
  }

  if (!siteConfig.publicMushafEnabled && !ctx) {
    redirect("/login?redirect=/mushaf");
  }

  const defaultEdition =
    multiCatalog.editions.find((e) => e.isDefault) ?? BUILTIN_HAFS_EDITION;
  const requestedEdition = params.edition?.trim() || "";
  const requestedRiwaya = params.riwaya?.trim() || "";

  // STRICT SERVER LOCK: In production, reject unapproved non-Hafs ?riwaya= URLs with 404.
  const requestedCatalogSlug = requestedRiwaya
    ? toCatalogRiwayaSlug(requestedRiwaya)
    : null;
  if (
    requestedRiwaya &&
    requestedCatalogSlug &&
    !riwayaAccess.allowedCatalogSlugs.includes(requestedCatalogSlug)
  ) {
    notFound();
  }
  if (
    riwayaAccess.isProductionEnv &&
    requestedRiwaya &&
    !requestedCatalogSlug &&
    !multiCatalog.riwayat.some((r) => r.slug === requestedRiwaya)
  ) {
    notFound();
  }

  let activeEdition =
    (requestedEdition
      ? multiCatalog.editions.find((e) => e.slug === requestedEdition)
      : undefined) ?? null;

  const activeRiwaya =
    (requestedRiwaya
      ? multiCatalog.riwayat.find((r) => r.slug === requestedRiwaya)
      : activeEdition
        ? multiCatalog.riwayat.find((r) => r.slug === activeEdition?.riwayaSlug)
        : undefined) ??
    multiCatalog.riwayat.find((r) => r.slug === defaultEdition.riwayaSlug) ??
    BUILTIN_HAFS_RIWAYA;

  const editionsForRiwaya = multiCatalog.editions.filter(
    (e) => e.riwayaSlug === activeRiwaya.slug
  );
  if (!activeEdition || activeEdition.riwayaSlug !== activeRiwaya.slug) {
    activeEdition =
      editionsForRiwaya.find((e) => e.isDefault) ??
      editionsForRiwaya[0] ??
      BUILTIN_HAFS_EDITION;
  }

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
  let highlightVerse: string | null = params.verse ?? null;
  let highlightAyahNum: number | null = null;

  if (params.ayah) {
    const rawAyah = params.ayah.trim();
    if (rawAyah.includes(":")) {
      const [sStr, aStr] = rawAyah.split(":");
      const sNum = Number.parseInt(sStr ?? "", 10);
      const aNum = Number.parseInt(aStr ?? "", 10);
      if (sNum >= 1 && sNum <= 114 && aNum >= 1) {
        highlightVerse = `${sNum}:${aNum}`;
        if (!params.page) {
          targetPage = await resolveSurahAyahPage(
            sNum,
            aNum,
            activeEdition.slug
          );
        }
      }
    } else if (/^\d+$/.test(rawAyah)) {
      const n = Number.parseInt(rawAyah, 10);
      if (params.surah && !params.page) {
        const sNum = Number.parseInt(params.surah, 10);
        if (sNum >= 1 && sNum <= 114) {
          targetPage = await resolveSurahAyahPage(sNum, n, activeEdition.slug);
          highlightVerse = `${sNum}:${n}`;
        }
      } else {
        highlightAyahNum = n;
      }
    }
  } else if (!params.page && params.surah) {
    const surahNum = Number.parseInt(params.surah, 10);
    if (surahNum >= 1 && surahNum <= 114) {
      targetPage = await resolveSurahAyahPage(surahNum, 1, activeEdition.slug);
      highlightVerse = `${surahNum}:1`;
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
  } else if (
    !params.page &&
    params.hizb &&
    activeEdition.slug === "hafs-default"
  ) {
    const hizbNum = Number.parseInt(params.hizb, 10);
    const hizbEntry = catalog.hizbStarts.find((h) => h.hizb === hizbNum);
    if (hizbEntry) {
      targetPage = hizbEntry.page;
      highlightVerse = hizbEntry.verseKey;
    }
  }

  const companionPageNumber =
    targetPage % 2 === 1
      ? targetPage + 1 <= activeEdition.pagesCount
        ? targetPage + 1
        : null
      : targetPage - 1 >= 1
        ? targetPage - 1
        : null;

  const [pageData, companionPageData] = await Promise.all([
    getMushafPageData(targetPage, activeEdition.slug),
    companionPageNumber !== null
      ? getMushafPageData(companionPageNumber, activeEdition.slug)
      : Promise.resolve(null),
  ]);

  if (!highlightVerse && highlightAyahNum !== null) {
    const matched = pageData.ayahs.find(
      (a) => a.ayahNumber === highlightAyahNum
    );
    if (matched) highlightVerse = matched.verseKey;
  }

  const pageAyahIds =
    activeEdition.slug === "hafs-default"
      ? pageData.ayahs.map((a) => a.id)
      : [];

  let userState: MushafUserState = {
    bookmarks: [],
    lastReadPage: null,
    notesByAyahId: {},
    preferredReciterId: null,
    khatmaPlans: [],
  };

  if (ctx) {
    userState = await getMushafUserState(ctx.realUser.userId, pageAyahIds);
  }

  const pageFontBaseUrl =
    activeEdition.slug === "hafs-default" ? getHafsPageFontBaseUrl() : null;

  const recitersForRiwaya =
    multiCatalog.recitersByRiwayaSlug[activeRiwaya.slug] ?? [];

  const showSelectors =
    isVisibilityEnabled(siteConfig, "mushaf_riwaya_selectors") ||
    multiCatalog.riwayat.length > 1 ||
    multiCatalog.editions.length > 1;

  return (
    <MushafReaderClient
      isProductionEnv={riwayaAccess.isProductionEnv}
      approvedRiwayaSlugs={riwayaAccess.approvedCatalogSlugs}
      serverAllowedRiwayat={riwayaAccess.allowedRiwayat}
      lockedRiwayatCards={riwayaAccess.lockedRiwayatCards}
      initialRequestedCatalogSlug={requestedCatalogSlug}
      page={pageData.page}
      ayahs={pageData.ayahs}
      madaniLines={pageData.madaniLines}
      initialCompanionPage={
        companionPageData
          ? {
              page: companionPageData.page,
              ayahs: companionPageData.ayahs,
              madaniLines: companionPageData.madaniLines,
            }
          : null
      }
      pageFontBaseUrl={pageFontBaseUrl}
      khatmaEnabled={isVisibilityEnabled(siteConfig, "module_khatma_plans")}
      studyToolsEnabled={isVisibilityEnabled(siteConfig, "module_study_tools")}
      highlightWordNumber={
        params.word && /^\d+$/.test(params.word.trim())
          ? Number.parseInt(params.word.trim(), 10)
          : null
      }
      surahs={catalog.surahs}
      juzStarts={catalog.juzStarts}
      hizbStarts={catalog.hizbStarts}
      bismillahText={catalog.bismillahText}
      reciters={recitersForRiwaya}
      riwayat={multiCatalog.riwayat}
      editions={editionsForRiwaya}
      activeRiwayaSlug={activeRiwaya.slug}
      activeEdition={activeEdition}
      isAuthenticated={Boolean(ctx)}
      initialUserState={userState}
      highlightVerseKey={highlightVerse}
      initialReadingMode={params.mode === "continuous" ? "continuous" : "page"}
      hasExplicitQuery={Boolean(
        params.page ||
        params.edition ||
        params.riwaya ||
        params.surah ||
        params.ayah ||
        params.juz ||
        params.hizb ||
        params.verse
      )}
      numeralStyle={siteConfig.numeralStyle}
      showRiwayaSelectors={showSelectors}
      hasPublishedTafsir={catalog.hasPublishedTafsir}
      pwaEnabled={siteConfig.pwaEnabled && !siteConfig.pwaKillSwitch}
      pwaOfflinePacksEnabled={
        siteConfig.pwaEnabled &&
        !siteConfig.pwaKillSwitch &&
        siteConfig.pwaOfflinePacksEnabled
      }
      pwaAudioOfflineEnabled={
        siteConfig.pwaEnabled &&
        !siteConfig.pwaKillSwitch &&
        siteConfig.pwaAudioOfflineEnabled
      }
      loadError={pageData.loadError ?? catalog.loadError}
    />
  );
}

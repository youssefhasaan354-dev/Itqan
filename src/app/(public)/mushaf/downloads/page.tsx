import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { readFileSync } from "node:fs";
import path from "node:path";
import { isVisibilityEnabled } from "@/config/site";
import { MushafDownloadsClient } from "@/features/mushaf/mushaf-downloads-client";
import { VERIFIED_MUSHAF_PDFS } from "@/lib/quran/mushaf-downloads";
import type { RiwayaCatalogMeta } from "@/lib/quran/study-chunks";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "تحميل المصاحف",
  description:
    "روابط خارجية موثَّقة لتحميل المصحف الشريف بصيغة PDF بروايات متعددة، وحفظ الروايات الثماني داخل التطبيق دون إنترنت.",
};

export const dynamic = "force-dynamic";

function readRiwayatCatalog(): RiwayaCatalogMeta[] {
  try {
    const file = path.join(
      process.cwd(),
      "public",
      "data",
      "study",
      "catalog.json"
    );
    const json = JSON.parse(readFileSync(file, "utf8")) as {
      riwayat?: RiwayaCatalogMeta[];
    };
    return Array.isArray(json.riwayat) ? json.riwayat : [];
  } catch {
    return [];
  }
}

export default async function MushafDownloadsPage() {
  const siteConfig = await getSiteConfig();
  if (!isVisibilityEnabled(siteConfig, "page_mushaf")) {
    notFound();
  }

  const riwayat = readRiwayatCatalog();

  return (
    <MushafDownloadsClient riwayat={riwayat} pdfs={VERIFIED_MUSHAF_PDFS} />
  );
}

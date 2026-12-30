import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isVisibilityEnabled } from "@/config/site";
import { MushafDownloadsClient } from "@/features/mushaf/mushaf-downloads-client";
import { VERIFIED_MUSHAF_PDFS } from "@/lib/quran/mushaf-downloads";
import { getServerRiwayaAccess } from "@/lib/quran/riwaya-access.server";
import { getSiteConfig } from "@/lib/supabase/site-settings";

export const metadata: Metadata = {
  title: "تحميل المصاحف",
  description:
    "روابط خارجية موثَّقة لتحميل المصحف الشريف بصيغة PDF بروايات متعددة، وحفظ الروايات المعتمدة داخل التطبيق دون إنترنت.",
};

export const dynamic = "force-dynamic";

export default async function MushafDownloadsPage() {
  const [siteConfig, riwayaAccess] = await Promise.all([
    getSiteConfig(),
    getServerRiwayaAccess(),
  ]);
  if (!isVisibilityEnabled(siteConfig, "page_mushaf")) {
    notFound();
  }

  const allowedSet = new Set<string>(riwayaAccess.allowedCatalogSlugs);
  const filteredPdfs = VERIFIED_MUSHAF_PDFS.filter(
    (p) => p.riwayaSlug === "multi" || allowedSet.has(p.riwayaSlug)
  );

  return (
    <MushafDownloadsClient
      riwayat={riwayaAccess.allowedRiwayat}
      pdfs={filteredPdfs}
    />
  );
}

import type { Metadata } from "next";
import { LegalPageView } from "@/features/cms/legal-page-view";

export const metadata: Metadata = {
  title: "الشروط والأحكام",
  description: "شروط وأحكام الانتفاع والتسجيل في المنصة.",
};

export const dynamic = "force-dynamic";

export default function TermsPage() {
  return <LegalPageView pageKey="terms" fallbackTitle="الشروط والأحكام" />;
}

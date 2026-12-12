import type { Metadata } from "next";
import { LegalPageView } from "@/features/cms/legal-page-view";

export const metadata: Metadata = {
  title: "سياسة الخصوصية",
  description: "سياسة حماية البيانات والخصوصية في المنصة.",
};

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return <LegalPageView pageKey="privacy" fallbackTitle="سياسة الخصوصية" />;
}

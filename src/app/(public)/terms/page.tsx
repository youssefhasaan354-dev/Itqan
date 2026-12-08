import { LegalPageView } from "@/features/cms/legal-page-view";

export const dynamic = "force-dynamic";

export default function TermsPage() {
  return <LegalPageView pageKey="terms" fallbackTitle="الشروط والأحكام" />;
}

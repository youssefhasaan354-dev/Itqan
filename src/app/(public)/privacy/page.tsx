import { LegalPageView } from "@/features/cms/legal-page-view";

export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return <LegalPageView pageKey="privacy" fallbackTitle="سياسة الخصوصية" />;
}

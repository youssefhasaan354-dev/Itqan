import type { Metadata } from "next";
import { OfflineReaderFallback } from "@/features/mushaf/offline-reader-fallback";

export const metadata: Metadata = {
  title: "القراءة دون إنترنت",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return <OfflineReaderFallback />;
}

"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/error-state";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Unhandled route error:", error.digest ?? error.message);
  }, [error]);

  return (
    <section className="flex min-h-[65dvh] items-center justify-center px-4 py-16">
      <ErrorState onRetry={reset} />
    </section>
  );
}

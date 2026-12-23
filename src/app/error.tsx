"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/error-state";
import { GeometricPattern } from "@/components/shared/geometric-pattern";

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
    <section className="relative flex min-h-[65dvh] items-center justify-center overflow-hidden px-4 py-16">
      <GeometricPattern className="pointer-events-none absolute h-[400px] w-[400px] opacity-65" />
      <div className="relative z-10 w-full max-w-lg">
        <ErrorState onRetry={reset} />
      </div>
    </section>
  );
}

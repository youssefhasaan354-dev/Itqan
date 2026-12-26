"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/shared/error-state";
import { GeometricPattern } from "@/components/shared/geometric-pattern";

export default function RouteErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    const routePath =
      typeof window !== "undefined" ? window.location.pathname : "/";
    console.error("Unhandled route error:", error.digest ?? error.message);
    void fetch("/api/monitoring/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        routePath,
        errorName: error.name || "RouteError",
        errorMessage: error.message || "Unhandled route error",
        digest: error.digest,
        severity: "error",
      }),
    }).catch(() => undefined);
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

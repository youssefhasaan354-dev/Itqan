"use client";

import { useEffect } from "react";

export default function RootGlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    const routePath =
      typeof window !== "undefined" ? window.location.pathname : "/";
    console.error("Global root error:", error.digest ?? error.message);
    void fetch("/api/monitoring/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        routePath,
        errorName: error.name || "GlobalError",
        errorMessage: error.message || "Critical application error",
        digest: error.digest,
        severity: "fatal",
      }),
    }).catch(() => undefined);
  }, [error]);

  return (
    <html lang="ar" dir="rtl">
      <body className="flex min-h-screen items-center justify-center bg-white px-4 text-[#002057]">
        <main className="w-full max-w-md space-y-4 rounded-3xl border border-[#ca8e2b]/40 bg-[#f4f7fb] p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold">تعذر تحميل الصفحة مؤقتاً</h1>
          <p className="text-sm text-[#3b527a]">
            نعتذر عن هذا الخلل غير المتوقع، وقد تم تسجيل تفاصيله التقنية
            لمراجعته.
          </p>
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center justify-center rounded-full bg-[#002057] px-6 text-sm font-semibold text-white"
          >
            إعادة المحاولة
          </button>
        </main>
      </body>
    </html>
  );
}

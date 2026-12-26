"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { Download, RefreshCw, Share, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface PwaContextValue {
  pwaEnabled: boolean;
  installPromptEnabled: boolean;
  isStandalone: boolean;
  canPromptInstall: boolean;
  isIosSafari: boolean;
  isDismissed: boolean;
  triggerInstall: () => Promise<void>;
  openIosInstructions: () => void;
  dismissInstallBanner: () => void;
}

const PwaContext = createContext<PwaContextValue>({
  pwaEnabled: false,
  installPromptEnabled: false,
  isStandalone: false,
  canPromptInstall: false,
  isIosSafari: false,
  isDismissed: false,
  triggerInstall: async () => {},
  openIosInstructions: () => {},
  dismissInstallBanner: () => {},
});

const INSTALL_DISMISSED_KEY = "athar-pwa-install-dismissed-v1";

export function usePwaInstall() {
  return useContext(PwaContext);
}

export async function unregisterAllPwaCachesAndWorkers() {
  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations();
      for (const reg of regs) {
        reg.active?.postMessage({ type: "KILL_SWITCH" });
        await reg.unregister();
      }
    } catch {
      // Ignore cleanup errors cleanly
    }
  }
  if (typeof caches !== "undefined") {
    try {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    } catch {
      // Ignore cleanup errors cleanly
    }
  }
}

export function PwaProvider({
  children,
  pwaEnabled,
  pwaKillSwitch,
  pwaInstallPromptEnabled,
}: {
  children: ReactNode;
  pwaEnabled: boolean;
  pwaKillSwitch: boolean;
  pwaInstallPromptEnabled: boolean;
}) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(
    null
  );
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIosSafari, setIsIosSafari] = useState(false);
  const [showIosSheet, setShowIosSheet] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);

  useEffect(() => {
    try {
      setIsDismissed(localStorage.getItem(INSTALL_DISMISSED_KEY) === "1");
    } catch {
      setIsDismissed(false);
    }

    const navStandalone =
      typeof navigator !== "undefined" &&
      "standalone" in navigator &&
      Boolean((navigator as unknown as { standalone?: boolean }).standalone);
    const mqStandalone =
      typeof window !== "undefined" &&
      window.matchMedia("(display-mode: standalone)").matches;
    setIsStandalone(navStandalone || mqStandalone);

    const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
    const ios =
      /iphone|ipad|ipod/i.test(ua) &&
      /safari/i.test(ua) &&
      !/crios|fxios|edgios/i.test(ua);
    setIsIosSafari(ios);
  }, []);

  useEffect(() => {
    if (!pwaEnabled || pwaKillSwitch) {
      void unregisterAllPwaCachesAndWorkers();
      return;
    }

    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    let cancelled = false;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        if (cancelled) return;
        if (reg.waiting) {
          setWaitingWorker(reg.waiting);
        }
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setWaitingWorker(installing);
            }
          });
        });
      })
      .catch(() => {});

    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "PWA_KILLED") {
        setWaitingWorker(null);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [pwaEnabled, pwaKillSwitch]);

  useEffect(() => {
    if (!pwaEnabled || pwaKillSwitch) return;
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsStandalone(true);
      setDeferredPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, [pwaEnabled, pwaKillSwitch]);

  const dismissInstallBanner = useCallback(() => {
    setIsDismissed(true);
    setShowIosSheet(false);
    try {
      localStorage.setItem(INSTALL_DISMISSED_KEY, "1");
    } catch {
      // Ignore storage failure
    }
  }, []);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsStandalone(true);
      }
      setDeferredPrompt(null);
      return;
    }
    if (isIosSafari) {
      setShowIosSheet(true);
    }
  }, [deferredPrompt, isIosSafari]);

  const applyWaitingUpdate = () => {
    if (!waitingWorker) return;
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
    setWaitingWorker(null);
    window.location.reload();
  };

  return (
    <PwaContext.Provider
      value={{
        pwaEnabled: pwaEnabled && !pwaKillSwitch,
        installPromptEnabled:
          pwaEnabled && !pwaKillSwitch && pwaInstallPromptEnabled,
        isStandalone,
        canPromptInstall: Boolean(deferredPrompt),
        isIosSafari,
        isDismissed,
        triggerInstall,
        openIosInstructions: () => setShowIosSheet(true),
        dismissInstallBanner,
      }}
    >
      {children}

      {/* Update Available Prompt */}
      {waitingWorker && pwaEnabled && !pwaKillSwitch && (
        <div
          role="status"
          dir="rtl"
          className="fixed start-4 bottom-4 z-50 flex items-center gap-3 rounded-2xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] px-4 py-3 text-xs shadow-lg"
        >
          <span className="font-semibold text-[var(--text-primary)]">
            تحديث متاح للنسخة الجديدة
          </span>
          <button
            type="button"
            onClick={applyWaitingUpdate}
            className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 font-semibold text-[var(--accent-primary-fg)]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>تحديث الآن</span>
          </button>
          <button
            type="button"
            aria-label="إغلاق إشعار التحديث"
            onClick={() => setWaitingWorker(null)}
            className="rounded-lg p-1 text-[var(--text-muted)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* iOS Safari Add to Home Screen Modal */}
      {showIosSheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ios-install-title"
          dir="rtl"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
        >
          <div className="w-full max-w-md space-y-4 rounded-3xl border border-[var(--border-gold)] bg-[var(--bg-elevated)] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <h2
                id="ios-install-title"
                className="font-display text-base font-bold text-[var(--text-primary)]"
              >
                تثبيت تطبيق أثر القرآن على آيفون وآيباد
              </h2>
              <button
                type="button"
                aria-label="إغلاق دليل التثبيت"
                onClick={() => setShowIosSheet(false)}
                className="rounded-lg p-1 text-[var(--text-muted)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <ol className="space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              <li className="flex items-center gap-2">
                <Share
                  className="h-4 w-4 shrink-0 text-[var(--accent-gold)]"
                  aria-hidden="true"
                />
                <span>
                  ١. اضغط على زر <strong>المشاركة (Share)</strong> في أسفل متصفح
                  Safari.
                </span>
              </li>
              <li>
                ٢. مرّر القائمة واختر{" "}
                <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
              </li>
              <li>٣. اضغط على «إضافة» ليفتح المصحف كتطبيق مستقل.</li>
            </ol>
            <div className="rounded-xl bg-[var(--bg-secondary)] p-3 text-[11px] text-[var(--text-muted)]">
              ملاحظة لأنظمة iOS: قد يفرض النظام حدوداً على مساحة التخزين المؤقتة
              أو يحذفها بعد فترات عدم الاستخدام الطويلة، لذا يُنصح بالاحتفاظ
              بالباقة المنزّلة عند الحاجة للقراءة المستمرة.
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={dismissInstallBanner}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)]"
              >
                عدم الإظهار مجدداً
              </button>
              <button
                type="button"
                onClick={() => setShowIosSheet(false)}
                className="rounded-xl bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)]"
              >
                فهمت
              </button>
            </div>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}

export function PwaInstallButton({ compact = false }: { compact?: boolean }) {
  const {
    installPromptEnabled,
    isStandalone,
    canPromptInstall,
    isIosSafari,
    isDismissed,
    triggerInstall,
  } = usePwaInstall();

  if (
    !installPromptEnabled ||
    isStandalone ||
    isDismissed ||
    (!canPromptInstall && !isIosSafari)
  ) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() => void triggerInstall()}
      aria-label="تثبيت التطبيق"
      className={
        compact
          ? "inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 text-xs font-semibold text-[var(--text-primary)] hover:opacity-90"
          : "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-gold)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-gold)] hover:opacity-90"
      }
    >
      <Download className="h-3.5 w-3.5" aria-hidden="true" />
      <span>تثبيت التطبيق</span>
    </button>
  );
}

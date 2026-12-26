import React, { useState, useEffect } from "react";
import {
  Download,
  Smartphone,
  CheckCircle2,
  X,
  Sparkles,
  ArrowRight,
  ShieldCheck,
} from "lucide-react";
import { PWAInstallButton } from "./PWAInstallButton";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const PWAInstallBanner: React.FC = () => {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);

  useEffect(() => {
    // Check if running as installed standalone PWA
    if (
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        (window.navigator as any).standalone === true)
    ) {
      setIsStandalone(true);
      return;
    }

    // Check dismissal status
    const dismissedTime = localStorage.getItem("bmt26_pwa_banner_dismissed");
    if (dismissedTime) {
      const elapsed = Date.now() - parseInt(dismissedTime, 10);
      if (elapsed < 86400000) { // Dismissed within 24h
        setIsDismissed(true);
      }
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      // Send installation telemetry
      fetch("/api/stats/pwa-install", { method: "POST" }).catch(() => {});
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const handleDismiss = () => {
    setIsDismissed(true);
    localStorage.setItem("bmt26_pwa_banner_dismissed", Date.now().toString());
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === "accepted") {
        setIsInstalled(true);
        fetch("/api/stats/pwa-install", { method: "POST" }).catch(() => {});
      }
      setDeferredPrompt(null);
    }
  };

  if (isStandalone || isDismissed || isInstalled) return null;

  return (
    <div className="bg-gradient-to-r from-stone-950 via-stone-900 to-stone-950 text-white border-b border-stone-800 px-2.5 sm:px-3 py-1.5 sm:py-2 relative z-30 animate-in slide-in-from-top-3 duration-300">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Icon & Pitch */}
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-stone-900 border-2 border-[#FCD116] p-0.5 flex-shrink-0 flex items-center justify-center relative overflow-hidden shadow-xs">
            <div className="absolute top-0 left-0 right-0 h-1/2 bg-[#EF2B2D]" />
            <div className="absolute bottom-0 left-0 right-0 h-1/2 bg-[#009E49]" />
            <span className="relative z-10 text-xs sm:text-sm font-black text-[#FCD116]">★</span>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-black text-xs sm:text-sm tracking-tight text-white truncate">
                Installer l'app Veenem
              </span>
              <span className="hidden xs:inline-block shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#EF2B2D] text-white uppercase tracking-wider font-mono">
                Android / PWA
              </span>
            </div>
            <p className="text-[11px] text-stone-300 truncate hidden sm:block">
              Installation rapide sur votre écran d'accueil avec icône officielle, notifications d'alertes instantanées et mode hors-ligne.
            </p>
          </div>
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {deferredPrompt ? (
            <button
              type="button"
              onClick={handleInstallClick}
              className="px-3 sm:px-4 min-h-[40px] bg-gradient-to-r from-[#EF2B2D] to-[#d82224] hover:opacity-95 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#FCD116]" />
              <span>Installer</span>
            </button>
          ) : (
            <PWAInstallButton compact={false} className="min-h-[40px] py-1.5 px-3 text-xs" />
          )}

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Masquer la bannière"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 transition cursor-pointer"
            title="Masquer la bannière"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from "react";
import {
  Download,
  CheckCircle2,
  Smartphone,
  Share,
  Laptop,
  Sparkles,
  Info,
  Layers,
  ArrowDownToLine,
} from "lucide-react";
import { SupportedLanguage, TRANSLATIONS } from "../i18n";
import { MEDO_CONFIG } from "../constants";

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface PWAInstallButtonProps {
  className?: string;
  language?: SupportedLanguage;
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  className = "",
  language = "fr",
  compact = false,
}) => {
  const t = TRANSLATIONS[language] || TRANSLATIONS.fr;

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [activeGuideTab, setActiveGuideTab] = useState<"android" | "ios" | "desktop">("android");
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    // Check if already running in standalone PWA mode
    if (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as any).standalone === true
    ) {
      setIsInstalled(true);
    }

    if ((window as any).deferredPrompt) {
      setDeferredPrompt((window as any).deferredPrompt);
    }

    // Device detection
    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent);
    setIsIOS(isIosDevice);
    if (isIosDevice) {
      setActiveGuideTab("ios");
    } else if (!/android|mobile/.test(userAgent)) {
      setActiveGuideTab("desktop");
    } else {
      setActiveGuideTab("android");
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const isIframe = typeof window !== "undefined" && window.self !== window.top;

  const handleOpenStandalone = () => {
    if (typeof window !== "undefined") {
      window.open(window.location.href, "_blank");
    }
  };

  const handleDownloadManifest = () => {
    const link = document.createElement("a");
    link.href = "/manifest.webmanifest";
    link.download = "veenem-blocmondetv26.webmanifest";
    link.click();
  };

  const handleInstallClick = async () => {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const { outcome } = await deferredPrompt.userChoice;
        if (outcome === "accepted") {
          setIsInstalled(true);
        }
        setDeferredPrompt(null);
        return;
      } catch (e) {
        console.warn("Install prompt notice:", e);
      }
    }
    setShowGuide(true);
  };

  if (isInstalled) {
    return (
      <div
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 ${className}`}
        title="Application BlocMonde TV 26 IA installée"
      >
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
        <span className="hidden md:inline font-bold">{t.actions.installed}</span>
        <span className="text-[10px] font-mono text-emerald-600 md:hidden">PWA</span>
      </div>
    );
  }

  return (
    <>
      <button
        onClick={handleInstallClick}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-lg transition active:scale-95 cursor-pointer ${
          compact
            ? "bg-stone-100 hover:bg-stone-200/90 text-stone-800 border border-stone-200"
            : "bg-gradient-to-r from-[#EF2B2D] to-[#b81d1f] hover:from-[#d82224] hover:to-[#9c181a] text-white shadow-xs"
        } ${className}`}
        title="Télécharger et installer l'application BlocMonde TV 26 IA"
      >
        <ArrowDownToLine className={`w-3.5 h-3.5 ${compact ? "text-[#EF2B2D]" : "text-[#FCD116]"}`} />
        <span className={compact ? "hidden sm:inline text-xs font-medium" : ""}>
          {compact ? "Installer Veenem" : "Installer Veenem"}
        </span>
        <span className={`text-[10px] px-1 py-0.2 rounded font-mono ${compact ? "bg-stone-200 text-stone-700 font-bold" : "bg-white/20"}`}>
          PWA
        </span>
      </button>

      {/* Enhanced Universal Installation Modal */}
      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-5 border border-stone-200 shadow-2xl space-y-4 my-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#EF2B2D] flex items-center justify-center text-white font-bold text-sm shadow-xs">
                  ★
                </div>
                <div>
                  <h3 className="font-black text-stone-900 text-sm">
                    Installer Veenem — BlocMonde TV 26
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Application mobile responsive Android & PWA installable
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowGuide(false)}
                className="w-7 h-7 flex items-center justify-center text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Direct PWA Action */}
            <div className="p-3.5 rounded-xl bg-gradient-to-r from-red-500/10 via-amber-500/10 to-emerald-500/10 border border-stone-200 space-y-2">
              <div className="text-xs font-bold text-stone-900 flex items-center justify-between">
                <span>⚡ Installation Directe PWA :</span>
                <span className="text-[10px] font-mono text-[#009E49] bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 font-bold">
                  Veenem Officiel
                </span>
              </div>
              <p className="text-[11px] text-stone-600 leading-relaxed">
                Cette option installe directement l'application souveraine <strong>Veenem</strong> sur votre écran d'accueil avec son icône dédiée et son affichage autonome (sans interface hôte).
              </p>
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                {isIframe ? (
                  <button
                    onClick={handleOpenStandalone}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>Installer en fenêtre autonome</span>
                  </button>
                ) : (
                  <button
                    onClick={handleInstallClick}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <ArrowDownToLine className="w-3.5 h-3.5" />
                    <span>Lancer l'installation directe</span>
                  </button>
                )}
                <button
                  onClick={handleDownloadManifest}
                  className="py-2 px-3 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold transition flex items-center justify-center gap-1 cursor-pointer border border-stone-200"
                  title="Télécharger le manifeste de l'application"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Manifeste PWA</span>
                </button>
              </div>
            </div>

            {/* Device Selector Tabs */}
            <div className="flex rounded-xl bg-stone-100 p-1 text-xs font-semibold">
              <button
                onClick={() => setActiveGuideTab("android")}
                className={`flex-1 py-1.5 text-center rounded-lg transition cursor-pointer ${
                  activeGuideTab === "android"
                    ? "bg-white text-stone-900 shadow-xs"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                📱 Android
              </button>
              <button
                onClick={() => setActiveGuideTab("ios")}
                className={`flex-1 py-1.5 text-center rounded-lg transition cursor-pointer ${
                  activeGuideTab === "ios"
                    ? "bg-white text-stone-900 shadow-xs"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                🍏 iPhone / iPad
              </button>
              <button
                onClick={() => setActiveGuideTab("desktop")}
                className={`flex-1 py-1.5 text-center rounded-lg transition cursor-pointer ${
                  activeGuideTab === "desktop"
                    ? "bg-white text-stone-900 shadow-xs"
                    : "text-stone-500 hover:text-stone-900"
                }`}
              >
                💻 PC / Mac
              </button>
            </div>

            {/* Step-by-Step Instructions by Device */}
            {activeGuideTab === "android" && (
              <div className="space-y-3 bg-stone-50 p-4 rounded-xl border border-stone-200 text-xs text-stone-700">
                <div className="font-bold text-stone-900 flex items-center gap-1.5 text-xs">
                  <Smartphone className="w-4 h-4 text-[#009E49]" />
                  Installation sur Android (Chrome, Edge, Samsung Internet)
                </div>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#009E49]">1.</span>
                    <span>Ouvrez le menu du navigateur (les 3 points <strong>⋮</strong> en haut à droite).</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#009E49]">2.</span>
                    <span>
                      Appuyez sur <strong>« Installer l'application »</strong> ou <strong>« Ajouter à l'écran d'accueil »</strong>.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#009E49]">3.</span>
                    <span>
                      Confirmez l'installation. L'icône <strong>Veenem</strong> apparaît directement sur votre écran d'accueil avec accès plein écran instantané.
                    </span>
                  </li>
                </ol>
              </div>
            )}

            {activeGuideTab === "ios" && (
              <div className="space-y-3 bg-stone-50 p-4 rounded-xl border border-stone-200 text-xs text-stone-700">
                <div className="font-bold text-stone-900 flex items-center gap-1.5 text-xs">
                  <Smartphone className="w-4 h-4 text-blue-600" />
                  Installation sur iPhone & iPad (Safari)
                </div>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#EF2B2D]">1.</span>
                    <span>
                      Dans Safari, appuyez sur l'icône de partage <Share className="w-3.5 h-3.5 inline mx-0.5 text-blue-600" /> en bas au centre.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#EF2B2D]">2.</span>
                    <span>Faites défiler le menu et sélectionnez <strong>« Sur l'écran d'accueil »</strong>.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-[#EF2B2D]">3.</span>
                    <span>Appuyez sur <strong>Ajouter</strong> en haut à droite.</span>
                  </li>
                </ol>
              </div>
            )}

            {activeGuideTab === "desktop" && (
              <div className="space-y-3 bg-stone-50 p-4 rounded-xl border border-stone-200 text-xs text-stone-700">
                <div className="font-bold text-stone-900 flex items-center gap-1.5 text-xs">
                  <Laptop className="w-4 h-4 text-stone-700" />
                  Installation sur PC Windows, Mac & Linux
                </div>
                <ol className="space-y-2">
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-stone-900">1.</span>
                    <span>
                      Dans Google Chrome ou Microsoft Edge, cliquez sur la petite icône d'ordinateur avec une flèche <Download className="w-3.5 h-3.5 inline mx-0.5 text-stone-900" /> située à droite dans la barre d'adresse URL.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="font-bold text-stone-900">2.</span>
                    <span>Cliquez sur <strong>« Installer »</strong> pour lancer Veenem dans sa fenêtre dédiée.</span>
                  </li>
                </ol>
              </div>
            )}

            {/* PWA Benefits */}
            <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-600 pt-1">
              <div className="flex items-center gap-1.5 bg-stone-50 p-2 rounded-lg border border-stone-100">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] flex-shrink-0" />
                <span>Plein écran sans barre URL</span>
              </div>
              <div className="flex items-center gap-1.5 bg-stone-50 p-2 rounded-lg border border-stone-100">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] flex-shrink-0" />
                <span>Démarrage ultra-rapide</span>
              </div>
            </div>

            <button
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-stone-800 transition cursor-pointer"
            >
              {t.actions.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
};

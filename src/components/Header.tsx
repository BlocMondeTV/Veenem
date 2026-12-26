import React, { useState, useRef, useEffect, useCallback } from "react";
import {
  Menu,
  Bell,
  Share2,
  Check,
  Globe,
  ChevronUp,
  ChevronDown,
  MessageSquarePlus,
  Star,
  CreditCard,
  Home,
  BarChart3,
  Bot,
  Radio,
  MoreHorizontal,
  User,
  Languages,
} from "lucide-react";
import { SupportedLanguage, SUPPORTED_LANGUAGES } from "../i18n";
import { useAuth } from "../firebase/AuthContext";
import { NotificationHelper } from "../utils/notifications";
import { PWAInstallButton } from "./PWAInstallButton";
import { getAppPublicUrl } from "../utils/shareUtils";
import { NotificationCenter } from "./NotificationCenter";
import { cachedFetchJson, invalidateApiCache } from "../utils/apiCache";

interface HeaderProps {
  language: SupportedLanguage;
  setLanguage: (lang: SupportedLanguage) => void;
  onToggleMobileMenu: () => void;
  onOpenAuth: () => void;
  onOpenSuggestion?: () => void;
  onOpenRating?: () => void;
  onOpenSubscription?: () => void;
  onOpenShare?: () => void;
  activeTab?: string;
  onSelectTab?: (tab: string) => void;
  isRetracted?: boolean;
  onToggleRetract?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  language,
  setLanguage,
  onToggleMobileMenu,
  onOpenAuth,
  onOpenSuggestion,
  onOpenRating,
  onOpenSubscription,
  onOpenShare,
  activeTab = "home",
  onSelectTab,
  isRetracted = false,
  onToggleRetract,
}) => {
  const { user } = useAuth();
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showLangSubmenu, setShowLangSubmenu] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pushStatus, setPushStatus] = useState<string>(() => NotificationHelper.getPermission());
  const [copiedLink, setCopiedLink] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const currentLangObj =
    SUPPORTED_LANGUAGES.find((l) => l.code === language) || SUPPORTED_LANGUAGES[0];
  const userId = user?.uid || "anonymous_user";

  const fetchUnread = useCallback(
    async (forceRefresh = false) => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      try {
        const data = await cachedFetchJson<{ unreadCount?: number }>(
          `/api/user/notifications?userId=${encodeURIComponent(userId)}`,
          { ttlMs: 12000, forceRefresh }
        );
        if (data && typeof data.unreadCount === "number") {
          setUnreadCount(data.unreadCount);
        }
      } catch {}
    },
    [userId]
  );

  useEffect(() => {
    let isMounted = true;
    let eventSource: EventSource | null = null;

    fetchUnread(false);

    if (typeof window !== "undefined" && "EventSource" in window) {
      try {
        eventSource = new EventSource(
          `/api/user/notifications/stream?userId=${encodeURIComponent(userId)}`
        );
        eventSource.addEventListener("notifications", (evt: MessageEvent) => {
          if (!isMounted) return;
          try {
            const payload = JSON.parse(evt.data);
            if (typeof payload.unreadCount === "number") {
              setUnreadCount(payload.unreadCount);
              invalidateApiCache("/api/user/notifications");
              window.dispatchEvent(new CustomEvent("veenem-notifications-stream-ping"));
            }
          } catch {}
        });
        eventSource.addEventListener("news_updated", (evt: MessageEvent) => {
          if (!isMounted) return;
          try {
            const payload = JSON.parse(evt.data);
            invalidateApiCache("/api/news");
            invalidateApiCache("/api/alerts");
            invalidateApiCache("/api/bmt/contents");
            window.dispatchEvent(new CustomEvent("veenem-news-updated", { detail: payload }));
          } catch {}
        });
      } catch {}
    }

    const onLocalSync = (evt: Event) => {
      const detail = (evt as CustomEvent<{ unreadCount?: number }>).detail;
      if (detail && typeof detail.unreadCount === "number") {
        setUnreadCount(detail.unreadCount);
      } else {
        fetchUnread(true);
      }
    };

    const handleVis = () => {
      if (document.visibilityState === "visible") {
        fetchUnread(true);
      }
    };

    window.addEventListener("veenem-notifications-updated", onLocalSync);
    document.addEventListener("visibilitychange", handleVis);

    // Light safety fallback every 60s if SSE temporarily drops on mobile networks
    const interval = setInterval(() => {
      if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
        fetchUnread(true);
      }
    }, 60000);

    return () => {
      isMounted = false;
      clearInterval(interval);
      if (eventSource) {
        eventSource.close();
      }
      window.removeEventListener("veenem-notifications-updated", onLocalSync);
      document.removeEventListener("visibilitychange", handleVis);
    };
  }, [userId, fetchUnread]);

  const handleTogglePush = async () => {
    if (NotificationHelper.isEnabled()) {
      NotificationHelper.sendNotification(
        "Veenem • Test d'Alerte Réussi 🇧🇫",
        "Votre appareil reçoit convenablement les alertes officielles de BlocMonde TV 26."
      );
      return;
    }
    const granted = await NotificationHelper.requestPermission();
    setPushStatus(NotificationHelper.getPermission());
    if (granted) {
      NotificationHelper.sendNotification(
        "Alertes Veenem Activées 🇧🇫",
        "Vous serez désormais alerté des dépêches prioritaires et flash info."
      );
    }
  };

  const handleShareApp = async () => {
    if (onOpenShare) {
      setShowMoreMenu(false);
      onOpenShare();
      return;
    }
    const shareUrl = getAppPublicUrl();
    const shareData = {
      title: "VEENEM — L'intelligence au service de l'information.",
      text: "VEENEM, assistant intelligent d'information, de recherche et d'analyse géopolitique de BlocMonde TV 26. Une plateforme internationale au service de l'information, du Burkina Faso, de la Confédération de l'AES et du monde.",
      url: shareUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {}
  };

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setShowMoreMenu(false);
        setShowLangSubmenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  if (isRetracted) {
    return (
      <div className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md">
        <div className="h-0.5 w-full flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>
      </div>
    );
  }

  return (
    <div className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-stone-200/80">
      {/* Slim Faso Tri-Color Accent Line */}
      <div className="h-0.5 w-full flex">
        <div className="h-full w-1/2 bg-[#EF2B2D]" />
        <div className="h-full w-1/2 bg-[#009E49]" />
      </div>

      <header className="h-12 px-1.5 sm:px-5 flex items-center justify-between gap-1 sm:gap-4 max-w-[1440px] mx-auto w-full">
        {/* Zone 1: Menu toggle + Compact Official Brand */}
        <div className="flex items-center gap-0.5 sm:gap-2.5 min-w-0">
          <button
            onClick={onToggleMobileMenu}
            className="min-w-[42px] min-h-[42px] rounded-xl text-stone-800 hover:text-stone-950 hover:bg-stone-100 active:bg-stone-200/70 md:hidden transition cursor-pointer flex items-center justify-center shrink-0"
            title="Ouvrir le menu de navigation"
            aria-label="Ouvrir le menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            onClick={() => onSelectTab?.("home")}
            className="flex items-center gap-1.5 sm:gap-2 min-w-0 min-h-[42px] px-1 rounded-xl text-left transition hover:opacity-85 cursor-pointer"
            title="Revenir à l'accueil VEENEM"
          >
            <img
              src="/logo-bmt26.png"
              alt="Logo Officiel BlocMonde TV 26"
              className="w-7 h-7 object-contain rounded-lg shrink-0"
              width="28"
              height="28"
            />
            <span className="flex items-baseline gap-1.5 min-w-0">
              <strong className="text-[13px] sm:text-[15px] font-black tracking-tight text-stone-900 uppercase whitespace-nowrap">
                VEENEM
              </strong>
              <span className="text-stone-300 font-semibold hidden sm:inline select-none">·</span>
              <span className="text-xs font-bold tracking-tight text-[#EF2B2D] hidden sm:inline whitespace-nowrap">
                BlocMonde TV 26
              </span>
            </span>
          </button>
        </div>

        {/* Zone 2: Clean single-line Top Navigation (Desktop >= 768px) */}
        <nav className="hidden md:flex items-center gap-1 min-w-0">
          <button
            onClick={() => onSelectTab?.("home")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "home"
                ? "bg-stone-900 text-white"
                : "text-stone-600 hover:text-stone-950 hover:bg-stone-100"
            }`}
          >
            <Home className="w-3.5 h-3.5" />
            <span>Accueil</span>
          </button>

          <button
            onClick={() => onSelectTab?.("chat")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "chat" || activeTab === "pure" || activeTab === "archives"
                ? "bg-stone-900 text-white"
                : "text-stone-600 hover:text-stone-950 hover:bg-stone-100"
            }`}
          >
            <Bot className="w-3.5 h-3.5 text-[#EF2B2D]" />
            <span>VEENEM</span>
          </button>

          <button
            onClick={() => onSelectTab?.(activeTab === "dashboard" ? "home" : "dashboard")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "dashboard"
                ? "bg-amber-500 text-stone-950 font-bold"
                : "text-stone-600 hover:text-stone-950 hover:bg-stone-100"
            }`}
            title={activeTab === "dashboard" ? "Revenir à l'accueil" : "Ouvrir le Tableau de bord"}
          >
            <BarChart3 className="w-3.5 h-3.5 text-amber-600" />
            <span>Tableau de bord</span>
          </button>

          <button
            onClick={() => onSelectTab?.("translation")}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "translation"
                ? "bg-[#009E49] text-white font-bold"
                : "text-stone-600 hover:text-stone-950 hover:bg-stone-100"
            }`}
            title="Ouvrir TRADUCTION MULTILINGUE"
          >
            <Languages className={`w-3.5 h-3.5 ${activeTab === "translation" ? "text-white" : "text-[#009E49]"}`} />
            <span className="lg:hidden">Traduction</span>
            <span className="hidden lg:inline">TRADUCTION MULTILINGUE</span>
          </button>
        </nav>

        {/* Zone 3: Essential Right Actions + Overflow Menu */}
        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          {/* Raccourci mobile 1 clic vers TRADUCTION MULTILINGUE */}
          <button
            onClick={() => onSelectTab?.("translation")}
            className={`md:hidden flex items-center justify-center gap-1 px-2 sm:px-2.5 min-w-[38px] min-h-[40px] rounded-xl text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "translation"
                ? "bg-[#009E49] text-white"
                : "bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200/80"
            }`}
            title="TRADUCTION MULTILINGUE"
            aria-label="TRADUCTION MULTILINGUE"
          >
            <Languages className={`w-4 h-4 shrink-0 ${activeTab === "translation" ? "text-white" : "text-[#009E49]"}`} />
            <span className="hidden min-[360px]:inline">Traduire</span>
          </button>

          {/* Quick Tableau de bord trigger on mobile (>=40px touch hitbox, zero overlap on 320px) */}
          <button
            onClick={() => onSelectTab?.(activeTab === "dashboard" ? "home" : "dashboard")}
            className={`md:hidden flex items-center justify-center gap-1 px-1.5 sm:px-2.5 min-w-[38px] min-h-[40px] rounded-xl text-[11px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "dashboard"
                ? "bg-stone-900 text-white"
                : "bg-stone-100 hover:bg-stone-200 text-stone-800"
            }`}
            title={activeTab === "dashboard" ? "Revenir à l'accueil" : "Ouvrir le Tableau de bord"}
            aria-label="Tableau de bord"
          >
            <BarChart3 className={`w-4 h-4 shrink-0 ${activeTab === "dashboard" ? "text-[#FCD116]" : "text-amber-600"}`} />
            <span className="hidden min-[430px]:inline">Tableau</span>
          </button>

          {/* Prominent PARTAGER VEENEM button (desktop & tablet) */}
          <button
            type="button"
            onClick={handleShareApp}
            className="hidden sm:inline-flex items-center justify-center gap-1.5 px-3 min-h-[36px] rounded-xl bg-[#009E49] hover:bg-[#00853e] text-white text-[11px] font-black tracking-wide uppercase transition cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
            title="PARTAGER VEENEM — Facebook, WhatsApp, Messenger, Telegram, SMS, QR Code"
            aria-label="PARTAGER VEENEM"
          >
            <Share2 className="w-3.5 h-3.5 shrink-0" />
            <span className="lg:hidden">Partager</span>
            <span className="hidden lg:inline">PARTAGER VEENEM</span>
          </button>

          {/* Notification Center Bell Button */}
          <div className="relative">
            <button
              onClick={() => setIsNotificationsOpen((prev) => !prev)}
              aria-label="Centre de notifications"
              title={
                unreadCount > 0
                  ? `${unreadCount} notification(s) non lue(s)`
                  : "Centre de notifications"
              }
              className={`rounded-xl transition cursor-pointer flex items-center justify-center min-h-[42px] min-w-[42px] relative ${
                isNotificationsOpen
                  ? "bg-red-50 text-[#EF2B2D]"
                  : unreadCount > 0
                  ? "bg-amber-50 text-stone-900 hover:bg-amber-100"
                  : "text-stone-700 hover:text-stone-950 hover:bg-stone-100"
              }`}
            >
              <Bell className={`w-4.5 h-4.5 ${unreadCount > 0 ? "text-[#EF2B2D]" : ""}`} />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 flex h-4 min-w-[16px] px-1 items-center justify-center rounded-full bg-[#EF2B2D] text-white text-[9px] font-black tabular-nums ring-1 ring-white">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>

            <NotificationCenter
              isOpen={isNotificationsOpen}
              onClose={() => setIsNotificationsOpen(false)}
              userId={userId}
              unreadCount={unreadCount}
              onUnreadCountChange={setUnreadCount}
              onNavigateTab={(tab) => {
                setIsNotificationsOpen(false);
                onSelectTab?.(tab);
              }}
            />
          </div>

          {/* Secondary Actions Overflow Menu */}
          <div className="relative" ref={moreMenuRef}>
            <button
              type="button"
              onClick={() => {
                setShowMoreMenu((prev) => !prev);
                setShowLangSubmenu(false);
              }}
              aria-label="Options supplémentaires"
              aria-expanded={showMoreMenu}
              title="Partager, Langue, Forfaits, Suggestions & Avis"
              className="rounded-xl text-stone-700 hover:text-stone-950 hover:bg-stone-100 transition cursor-pointer flex items-center justify-center min-h-[42px] min-w-[40px]"
            >
              <MoreHorizontal className="w-4.5 h-4.5" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 mt-1.5 w-64 rounded-2xl bg-white border border-stone-200 shadow-2xl py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
                <button
                  type="button"
                  onClick={() => {
                    handleShareApp();
                  }}
                  className="w-full min-h-[40px] flex items-center justify-between px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5 font-medium">
                    {copiedLink ? (
                      <Check className="w-4 h-4 text-emerald-600" />
                    ) : (
                      <Share2 className="w-4 h-4 text-[#EF2B2D]" />
                    )}
                    <span>{copiedLink ? "Lien copié !" : "Partager VEENEM"}</span>
                  </span>
                </button>

                {onOpenSubscription && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onOpenSubscription();
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <CreditCard className="w-4 h-4 text-indigo-600" />
                    <span>Forfaits & VEENEM Pro</span>
                  </button>
                )}

                {onOpenSuggestion && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onOpenSuggestion();
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <MessageSquarePlus className="w-4 h-4 text-[#009E49]" />
                    <span>Boîte à suggestions</span>
                  </button>
                )}

                {onOpenRating && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreMenu(false);
                      onOpenRating();
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <Star className="w-4 h-4 text-amber-500" />
                    <span>Donner mon avis</span>
                  </button>
                )}

                {pushStatus !== "granted" && (
                  <button
                    type="button"
                    onClick={() => {
                      handleTogglePush();
                      setShowMoreMenu(false);
                    }}
                    className="w-full min-h-[40px] flex items-center gap-2.5 px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <Radio className="w-4 h-4 text-[#009E49]" />
                    <span>Activer les alertes push</span>
                  </button>
                )}

                <div className="my-1 border-t border-stone-100" />

                <button
                  type="button"
                  onClick={() => setShowLangSubmenu((prev) => !prev)}
                  className="w-full min-h-[40px] flex items-center justify-between px-3.5 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-stone-500" />
                    <span>
                      Langue : {currentLangObj.flag} {currentLangObj.nativeLabel}
                    </span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-stone-400 transition-transform ${
                      showLangSubmenu ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showLangSubmenu && (
                  <div className="bg-stone-50 py-1 border-y border-stone-100">
                    {SUPPORTED_LANGUAGES.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => {
                          setLanguage(lang.code);
                          setShowMoreMenu(false);
                          setShowLangSubmenu(false);
                        }}
                        className={`w-full min-h-[38px] flex items-center justify-between px-5 py-1.5 text-left hover:bg-stone-100 transition cursor-pointer ${
                          language === lang.code ? "font-bold text-[#009E49]" : "text-stone-700"
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <span>{lang.flag}</span>
                          <span>{lang.nativeLabel}</span>
                        </span>
                        {language === lang.code && <Check className="w-3.5 h-3.5 text-[#009E49]" />}
                      </button>
                    ))}
                  </div>
                )}

                <div className="px-3 pt-1.5 pb-1">
                  <PWAInstallButton
                    language={language}
                    compact={false}
                    className="w-full justify-center py-2 text-xs min-h-[40px]"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Profile / Connexion (icon-compact below 360px, text pill above) */}
          <button
            onClick={() => {
              if (user) {
                if (activeTab === "dashboard") {
                  onOpenAuth();
                } else if (onSelectTab) {
                  onSelectTab("dashboard");
                } else {
                  onOpenAuth();
                }
              } else {
                onOpenAuth();
              }
            }}
            className={`flex items-center justify-center gap-1.5 px-2.5 min-w-[40px] min-h-[40px] rounded-xl text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
              user
                ? "bg-stone-900 text-white border-stone-800 hover:bg-stone-800"
                : "bg-white hover:bg-stone-50 text-stone-800 border-stone-200"
            }`}
            title={
              user
                ? `Connecté (${user.displayName || user.email || "Citoyen"})`
                : "Se connecter ou créer un compte"
            }
            aria-label={user ? "Mon compte" : "Connexion"}
          >
            <User className="w-3.5 h-3.5 shrink-0 min-[360px]:hidden" />
            <span className="hidden min-[360px]:inline max-w-[72px] sm:max-w-[110px] truncate">
              {user ? user.displayName?.split(" ")[0] || "Compte" : "Connexion"}
            </span>
          </button>

          {/* Retract Header Button (only in viewport-pinned chat tabs) */}
          {onToggleRetract && (
            <button
              type="button"
              onClick={onToggleRetract}
              className="rounded-xl text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition cursor-pointer flex items-center justify-center min-h-[40px] min-w-[40px]"
              title="Masquer l'en-tête pour agrandir la conversation"
              aria-label="Réduire l'en-tête"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>
    </div>
  );
};

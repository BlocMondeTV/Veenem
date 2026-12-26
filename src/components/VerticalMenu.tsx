import React, { useState, useMemo, useEffect } from "react";
import {
  Home,
  Bot,
  MessageSquare,
  Phone,
  FileText,
  Film,
  Tv,
  Radio,
  BookOpen,
  BarChart3,
  User,
  Settings,
  HelpCircle,
  X,
  Lock,
  Flame,
  Bell,
  Download,
  Globe,
  Archive,
  MessageSquarePlus,
  Star,
  CreditCard,
  Palette,
  Sparkles,
  Search,
  Handshake,
  ChevronDown,
  RefreshCw,
  Headphones,
  Languages,
  ShieldCheck,
  Eye,
  Satellite,
  AlertTriangle,
  BrainCircuit,
  Network,
  Command,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import { isAdminSessionUnlocked, subscribeAdminSession } from "../utils/adminSession";
import { VEENEM_DISPLAY_VERSION } from "../utils/veenemMigration";

export type VerticalNavTab =
  | "home"
  | "chat"
  | "pure"
  | "translation"
  | "image_ai"
  | "studio"
  | "archives"
  | "actualites"
  | "derniere_minute"
  | "alerts"
  | "messaging"
  | "calls"
  | "articles"
  | "videos"
  | "tv"
  | "live"
  | "podcasts"
  | "publications"
  | "aes_media"
  | "download"
  | "dashboard"
  | "recherche_alertes"
  | "profile"
  | "settings"
  | "updates"
  | "help"
  | "admin"
  | "bdi"
  | "bdi_command"
  | "bdi_watch"
  | "bdi_sat"
  | "bdi_shield"
  | "bdi_alert"
  | "bdi_intelligence"
  | "bdi_connect";

interface VerticalMenuProps {
  activeTab: string;
  onSelectTab: (tab: string) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onOpenAuth: () => void;
  onOpenSuggestion?: () => void;
  onOpenRating?: () => void;
  onOpenSubscription?: () => void;
  onOpenCommunity?: (tab?: "follow" | "collaborator") => void;
  hasUpdateAvailable?: boolean;
}

type CategoryKey = "principal" | "medias" | "direct" | "bdi" | "services" | "compte";

interface MenuItemDef {
  id: string;
  label: string;
  keywords?: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string | null;
  action?: () => void;
  accentClass?: string;
}

interface MenuCategoryDef {
  key: CategoryKey;
  title: string;
  items: MenuItemDef[];
}

export const VerticalMenu: React.FC<VerticalMenuProps> = ({
  activeTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
  onOpenAuth,
  onOpenSuggestion,
  onOpenRating,
  onOpenSubscription,
  onOpenCommunity,
  hasUpdateAvailable = false,
}) => {
  const { user, profile } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");

  const [hasAdminSession, setHasAdminSession] = useState<boolean>(() => isAdminSessionUnlocked());

  useEffect(() => {
    return subscribeAdminSession(() => {
      setHasAdminSession(isAdminSessionUnlocked());
    });
  }, []);

  const isAdmin = Boolean(
    user &&
      (user.email === "alasslcrking@gmail.com" ||
        profile?.role === "admin" ||
        profile?.role === "supervisor")
  );
  const showAdminTab = isAdmin || hasAdminSession;

  const categories: MenuCategoryDef[] = useMemo(() => {
    const servicesItems: MenuItemDef[] = [
      {
        id: "recherche_alertes",
        label: "Recherche & Objets Perdus",
        keywords: "radar ocr objets perdus alerte recherche",
        icon: Search,
        badge: "RADAR",
      },
      {
        id: "image_ai",
        label: "Générateur d'images VEENEM",
        keywords: "ia art studio image affiche",
        icon: Palette,
        badge: "IA",
      },
      {
        id: "download",
        label: "Télécharger VEENEM",
        keywords: "app pwa android apk installer",
        icon: Download,
        badge: "PWA",
      },
    ];

    if (onOpenSubscription) {
      servicesItems.push({
        id: "modal_subscription",
        label: "Forfaits & Accès",
        keywords: "abonnement pass paiement veenem pro",
        icon: CreditCard,
        badge: "Pass",
        accentClass: "text-indigo-400",
        action: () => {
          onOpenSubscription();
          onCloseMobile();
        },
      });
    }

    if (onOpenSuggestion) {
      servicesItems.push({
        id: "modal_suggestion",
        label: "Suggestions Rédaction",
        keywords: "boite idee citoyen suggestion",
        icon: MessageSquarePlus,
        badge: "Citoyen",
        accentClass: "text-emerald-400",
        action: () => {
          onOpenSuggestion();
          onCloseMobile();
        },
      });
    }

    if (onOpenRating) {
      servicesItems.push({
        id: "modal_rating",
        label: "Évaluer VEENEM",
        keywords: "note avis etoiles feedback",
        icon: Star,
        badge: "Avis",
        accentClass: "text-amber-400",
        action: () => {
          onOpenRating();
          onCloseMobile();
        },
      });
    }

    if (onOpenCommunity) {
      servicesItems.push({
        id: "modal_community",
        label: "Suivre & Collaborer",
        keywords: "abonner partenaire collaborateur reseau",
        icon: Handshake,
        badge: "Réseau",
        accentClass: "text-teal-400",
        action: () => {
          onOpenCommunity("follow");
          onCloseMobile();
        },
      });
    }

    const compteItems: MenuItemDef[] = [
      {
        id: "profile",
        label: "Profil",
        keywords: "compte utilisateur connexion identifiant",
        icon: User,
        badge: user ? "Actif" : "Invité",
      },
      {
        id: "updates",
        label: "Mises à jour VEENEM",
        keywords: "mise a jour version actualiser nouveautes veenem",
        icon: RefreshCw,
        badge: hasUpdateAvailable ? "MAJ" : "À jour",
        accentClass: hasUpdateAvailable ? "text-emerald-400" : undefined,
      },
      {
        id: "settings",
        label: "Paramètres",
        keywords: "langue push notifications cache son configuration",
        icon: Settings,
        badge: null,
      },
      {
        id: "help",
        label: "Aide & À propos",
        keywords: "support charte blocmonde aide",
        icon: HelpCircle,
        badge: null,
      },
    ];

    if (showAdminTab) {
      compteItems.push({
        id: "admin",
        label: "Admin BMT26",
        keywords: "administration supervision communaute bmt26",
        icon: Lock,
        badge: "BMT26",
        accentClass: "text-[#FCD116]",
      });
    }

    return [
      {
        key: "principal",
        title: "Principal",
        items: [
          {
            id: "home",
            label: "Accueil",
            keywords: "portail depart bienvenue",
            icon: Home,
            badge: null,
          },
          {
            id: "dashboard",
            label: "Tableau de bord",
            keywords: "hub statistiques supervision",
            icon: BarChart3,
            badge: "HUB",
          },
          {
            id: "chat",
            label: "Veenem Studio",
            keywords: "ia chat question expose redaction dialogue",
            icon: Bot,
            badge: "IA",
          },
          {
            id: "pure",
            label: "Veenem Express",
            keywords: "rapide epure chat",
            icon: Sparkles,
            badge: "ÉPURÉ",
          },
          {
            id: "translation",
            label: "TRADUCTION MULTILINGUE",
            keywords: "traduction multilingue traduire langue moore dioula fulfulde baoule francais anglais arabe chinois espagnol conversation vocale",
            icon: Languages,
            badge: "9 LANG",
          },
          {
            id: "archives",
            label: "Archives",
            keywords: "historique conversations sauvegardes",
            icon: Archive,
            badge: "20 min",
          },
        ],
      },
      {
        key: "medias",
        title: "Médias",
        items: [
          {
            id: "actualites",
            label: "Actualités",
            keywords: "info burkina aes monde presse",
            icon: Globe,
            badge: "DIRECT",
          },
          {
            id: "aes_media",
            label: "Veille Médiatique AES",
            keywords: "aes rtb ortm telesahel bf1 savane 3tv bonferey dounia jt communiques radio tv burkina mali niger",
            icon: Tv,
            badge: "24/7",
          },
          {
            id: "derniere_minute",
            label: "Dernière minute",
            keywords: "flash urgent depeche breaking",
            icon: Flame,
            badge: "FLASH",
          },
          {
            id: "alerts",
            label: "Alertes",
            keywords: "notifications push alertes certifiees",
            icon: Bell,
            badge: "PUSH",
          },
          {
            id: "articles",
            label: "Articles",
            keywords: "dossier geopolitique synthese lecture",
            icon: FileText,
            badge: null,
          },
          {
            id: "videos",
            label: "Vidéos",
            keywords: "emissions reportages blocmonde tv",
            icon: Film,
            badge: null,
          },
          {
            id: "publications",
            label: "Publications",
            keywords: "veille aes realisations communiques",
            icon: BookOpen,
            badge: null,
          },
        ],
      },
      {
        key: "direct",
        title: "Direct",
        items: [
          {
            id: "live",
            label: "Radio Direct",
            keywords: "antenne studio live direct ecoute audio",
            icon: Radio,
            badge: "DIRECT",
          },
          {
            id: "podcasts",
            label: "Podcasts & Replays",
            keywords: "podcasts replays emissions bmt26 reecouter audio mp3 archives",
            icon: Headphones,
            badge: "REPLAY",
          },
          {
            id: "tv",
            label: "TV/Direct",
            keywords: "television signalement citoyen blocmonde",
            icon: Tv,
            badge: null,
          },
          {
            id: "calls",
            label: "Appels",
            keywords: "duplex audio telephone emission",
            icon: Phone,
            badge: null,
          },
          {
            id: "messaging",
            label: "Conversations/Messages",
            keywords: "messagerie echanges canaux citoyens",
            icon: MessageSquare,
            badge: null,
          },
        ],
      },
      {
        key: "bdi",
        title: "BMT26 DEFENSE INTELLIGENCE (BDI)",
        items: [
          {
            id: "bdi_command",
            label: "Commandement",
            keywords: "bdi commandement tableau bord supervision burkina faso carte pdf audit",
            icon: Command,
            badge: showAdminTab ? "HABILITÉ" : "ACCÈS",
            accentClass: "text-amber-300",
          },
          {
            id: "bdi_watch",
            label: "Veille",
            keywords: "bdi veille watch infrastructures incidents risques terrains surveillance",
            icon: Eye,
            badge: "INFRA",
          },
          {
            id: "bdi_sat",
            label: "Carte & Satellite",
            keywords: "bdi sat geospatial carte satellite sig meteo open meteo observation terre",
            icon: Satellite,
            badge: "SIG",
          },
          {
            id: "bdi_shield",
            label: "Sécurité & Intégrité",
            keywords: "bdi shield cyber securite integrite sha256 sauvegarde telemetrie",
            icon: ShieldCheck,
            badge: "CYBER",
          },
          {
            id: "bdi_alert",
            label: "Alertes & Incidents",
            keywords: "bdi alert alertes incidents urgence protection civile verification hors ligne archives",
            icon: AlertTriangle,
            badge: "ALERTE",
          },
          {
            id: "bdi_intelligence",
            label: "Analyse IA",
            keywords: "bdi intelligence ia analyse synthese traduction verification sources aide decision",
            icon: BrainCircuit,
            badge: "AIDE IA",
          },
          {
            id: "bdi_connect",
            label: "Liaison chiffrée",
            keywords: "bdi connect liaison chiffree messagerie aes256 canaux institutionnels transfert",
            icon: Network,
            badge: "CHIFFRÉ",
          },
        ],
      },
      {
        key: "services",
        title: "Services",
        items: servicesItems,
      },
      {
        key: "compte",
        title: "Compte",
        items: compteItems,
      },
    ];
  }, [
    user,
    showAdminTab,
    onOpenSubscription,
    onOpenSuggestion,
    onOpenRating,
    onOpenCommunity,
    onCloseMobile,
    hasUpdateAvailable,
  ]);

  const [expandedGroups, setExpandedGroups] = useState<Record<CategoryKey, boolean>>({
    principal: true,
    medias: true,
    direct: true,
    bdi: true,
    services: false,
    compte: true,
  });

  // Automatically ensure the group containing activeTab is expanded
  useEffect(() => {
    const activeGroup = categories.find((cat) =>
      cat.items.some((item) => item.id === activeTab)
    );
    if (activeGroup) {
      setExpandedGroups((prev) =>
        prev[activeGroup.key] ? prev : { ...prev, [activeGroup.key]: true }
      );
    }
  }, [activeTab, categories]);

  const toggleGroup = (key: CategoryKey) => {
    setExpandedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleItemClick = (item: MenuItemDef) => {
    if (item.action) {
      item.action();
      return;
    }
    if (item.id === "profile") {
      onOpenAuth();
    } else {
      onSelectTab(item.id);
    }
    onCloseMobile();
  };

  const normalizedQuery = searchQuery
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const visibleCategories = useMemo(() => {
    if (!normalizedQuery) return categories;
    return categories
      .map((cat) => {
        const matchedItems = cat.items.filter((item) => {
          const hay = `${item.label} ${item.keywords || ""} ${item.badge || ""}`
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
          return hay.includes(normalizedQuery);
        });
        return { ...cat, items: matchedItems };
      })
      .filter((cat) => cat.items.length > 0);
  }, [categories, normalizedQuery]);

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-2xs md:hidden animate-in fade-in"
          aria-hidden="true"
        />
      )}

      {/* Sidebar Container */}
      <aside
        aria-label="Menu de navigation VEENEM"
        className={`fixed top-0 bottom-0 left-0 z-50 w-72 max-w-[88vw] bg-stone-950 text-white flex flex-col border-r border-stone-800 transition-transform duration-250 md:sticky md:top-[50px] md:h-[calc(100dvh-50px)] md:self-start md:shrink-0 md:translate-x-0 md:pointer-events-auto ${
          isOpenMobile
            ? "translate-x-0 shadow-2xl pointer-events-auto"
            : "-translate-x-full pointer-events-none"
        }`}
      >
        {/* Sidebar Brand Header */}
        <div className="px-4 py-3.5 border-b border-stone-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-bmt26.png"
              alt="Logo Officiel BlocMonde TV 26"
              className="w-9 h-9 rounded-xl object-contain shadow-xs shrink-0"
              width="36"
              height="36"
            />
            <div className="min-w-0">
              <strong className="font-black text-sm tracking-wide text-white uppercase block leading-tight truncate">
                VEENEM
              </strong>
              <strong className="font-black text-[11px] text-[#FCD116] tracking-tight uppercase block leading-tight truncate">
                BlocMonde TV 26
              </strong>
            </div>
          </div>

          <button
            onClick={onCloseMobile}
            aria-label="Fermer le menu"
            className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-900 hover:bg-stone-800 text-stone-300 hover:text-white flex items-center justify-center md:hidden transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Live Function Search Bar */}
        <div className="px-3 pt-2.5 pb-2 border-b border-stone-800/80 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un outil..."
              aria-label="Rechercher une fonction dans le menu"
              className="w-full min-h-[40px] pl-8 pr-8 py-1.5 rounded-xl bg-stone-900 border border-stone-800 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-[#FCD116]/70"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Effacer la recherche"
                className="min-w-[32px] min-h-[32px] absolute right-1 flex items-center justify-center text-stone-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Scrollable Accordion Categories */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] px-2.5 py-2.5 space-y-2">
          {visibleCategories.length === 0 ? (
            <div className="py-8 px-3 text-center space-y-2">
              <p className="text-xs font-semibold text-stone-400">
                Aucune rubrique trouvée pour « {searchQuery} »
              </p>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-xs text-[#FCD116] font-bold hover:underline cursor-pointer"
              >
                Afficher tout le menu
              </button>
            </div>
          ) : (
            visibleCategories.map((cat) => {
              const isExpanded = normalizedQuery ? true : expandedGroups[cat.key];
              return (
                <div
                  key={cat.key}
                  className="rounded-xl bg-stone-900/40 border border-stone-800/60 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => toggleGroup(cat.key)}
                    aria-expanded={isExpanded}
                    className="w-full min-h-[42px] px-3 py-2 flex items-center justify-between text-left hover:bg-stone-900/80 transition cursor-pointer"
                  >
                    <span className="text-[11px] font-black font-mono uppercase tracking-wider text-stone-300">
                      {cat.title}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-mono text-stone-500">
                        {cat.items.length}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-stone-400 transition-transform duration-200 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="px-1.5 pb-1.5 space-y-0.5">
                      {cat.items.map((item) => {
                        const Icon = item.icon;
                        const isSelected = activeTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleItemClick(item)}
                            className={`w-full min-h-[42px] flex items-center justify-between px-3 py-2 rounded-lg text-xs sm:text-[13px] transition cursor-pointer ${
                              isSelected
                                ? item.id === "admin"
                                  ? "bg-stone-900 text-[#FCD116] border border-[#FCD116] font-black"
                                  : "bg-[#EF2B2D] text-white font-black shadow-sm"
                                : item.accentClass
                                ? `${item.accentClass} font-bold hover:bg-stone-900`
                                : "text-stone-200 font-semibold hover:text-white hover:bg-stone-900/90"
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`w-4 h-4 shrink-0 ${
                                  isSelected
                                    ? "text-white"
                                    : item.id === "live"
                                    ? "text-[#EF2B2D]"
                                    : item.id === "chat"
                                    ? "text-[#FCD116]"
                                    : item.id === "dashboard"
                                    ? "text-amber-400"
                                    : item.accentClass
                                    ? item.accentClass
                                    : "text-stone-400"
                                }`}
                              />
                              <span className="truncate">{item.label}</span>
                            </div>

                            {item.badge && (
                              <span
                                className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold uppercase shrink-0 ml-2 ${
                                  isSelected
                                    ? "bg-white/20 text-white"
                                    : item.badge === "DIRECT" || item.badge === "FLASH"
                                    ? "bg-red-500/20 text-red-300"
                                    : item.badge === "IA"
                                    ? "bg-amber-400/15 text-[#FCD116]"
                                    : "bg-stone-800 text-stone-400"
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Sidebar Footer */}
        <div className="px-3.5 py-3 border-t border-stone-800 bg-stone-900/50 space-y-1.5 shrink-0">
          <div className="flex items-center justify-between text-[11px] text-stone-400 gap-2">
            <span className="truncate">
              {user ? user.displayName || user.email || "Utilisateur" : "Mode Invité libre"}
            </span>
            <button
              onClick={onOpenAuth}
              className="min-h-[34px] px-2 text-[#FCD116] hover:underline font-bold cursor-pointer shrink-0"
            >
              {user ? "Gérer" : "Connexion"}
            </button>
          </div>
          <div className="text-[10px] text-stone-500 font-mono text-center">
            VEENEM v{VEENEM_DISPLAY_VERSION} • BlocMonde TV 26
          </div>
        </div>
      </aside>
    </>
  );
};

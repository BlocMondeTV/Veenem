import React, { useState, useEffect } from "react";
import {
  BarChart3,
  TrendingUp,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Users,
  Smartphone,
  Radio,
  ExternalLink,
  Flame,
  Globe,
  Lock,
  Home,
  Bot,
  Phone,
  MessageSquare,
  FileText,
  Bell,
  User,
  CreditCard,
  Sparkles,
  ChevronRight,
  ArrowRight,
  RefreshCw,
  Zap,
  Shield,
  Activity,
  Layers,
  Search,
  Languages,
} from "lucide-react";
import { AdminStats, AggregatedNewsItem, BroadcastAlert, NewsSyncStatus } from "../types";
import { useAuth } from "../firebase/AuthContext";
import { cachedFetchJson, invalidateApiCache } from "../utils/apiCache";
import { isAdminSessionUnlocked, subscribeAdminSession } from "../utils/adminSession";

interface DashboardViewProps {
  onNavigate: (tab: string) => void;
  onOpenAdmin: () => void;
  onOpenAuth: () => void;
  onOpenSubscription?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigate,
  onOpenAdmin,
  onOpenAuth,
  onOpenSubscription,
}) => {
  const { user, profile } = useAuth();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [supervisionData, setSupervisionData] = useState<any | null>(null);
  const [recentAlerts, setRecentAlerts] = useState<BroadcastAlert[]>([]);
  const [liveNews, setLiveNews] = useState<AggregatedNewsItem[]>([]);
  const [syncStatus, setSyncStatus] = useState<NewsSyncStatus | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const fetchDashboardData = async (force = false) => {
    try {
      const [resPublicStats, alertsData, newsRes] = await Promise.all([
        fetch("/api/public/stats").catch(() => null),
        cachedFetchJson<{ success: boolean; alerts: BroadcastAlert[] }>(
          "/api/broadcast/alerts",
          { ttlMs: 15000, forceRefresh: force }
        ).catch(() => null),
        fetch("/api/news/aggregated?limit=6").catch(() => null),
      ]);

      if (resPublicStats && resPublicStats.ok) {
        const d = await resPublicStats.json();
        if (d.success && d.stats) {
          setStats(d.stats);
          setSupervisionData({
            metrics: {
              totalVerifications: d.stats.totalVerifications ?? 0,
              totalArticlesGenerated: d.stats.totalArticlesGenerated ?? 0,
            },
          });
        }
      }

      if (alertsData?.success && Array.isArray(alertsData.alerts)) {
        setRecentAlerts(alertsData.alerts.slice(0, 3));
      }

      if (newsRes && newsRes.ok) {
        const dNews = await newsRes.json();
        if (dNews.success && Array.isArray(dNews.news)) {
          setLiveNews(dNews.news.slice(0, 6));
          if (dNews.syncStatus) setSyncStatus(dNews.syncStatus);
        }
      }
    } catch (e) {
      console.warn("Notice chargement métriques tableau de bord:", e);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchDashboardData(true);
  }, []);

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    invalidateApiCache("/api/broadcast/alerts");
    try {
      await fetch("/api/news/sync/run", { method: "POST" }).catch(() => null);
    } catch {}
    await fetchDashboardData(true);
  };

  const [hasAdminSession, setHasAdminSession] = useState<boolean>(() => isAdminSessionUnlocked());

  useEffect(() => {
    return subscribeAdminSession(() => {
      setHasAdminSession(isAdminSessionUnlocked());
    });
  }, []);

  // Règle stricte des rôles : administrateur ou superviseur uniquement
  const isAdmin = Boolean(
    user &&
      (user.email === "alasslcrking@gmail.com" ||
        profile?.role === "admin" ||
        profile?.role === "supervisor")
  );
  const showAdminButton = isAdmin || hasAdminSession;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6 sm:space-y-8 animate-in fade-in duration-200">
      {/* =========================================================
          1. BANDEAU OFFICIEL D'ACCUEIL & STATUT DU COMPTE
         ========================================================= */}
      <section className="bg-stone-950 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        {/* Liseré Faso tricolore au sommet */}
        <div className="absolute top-0 left-0 right-0 h-1.5 sm:h-2 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-black uppercase tracking-widest text-[#FCD116] bg-white/10 px-2.5 py-0.5 rounded-full inline-flex items-center gap-1 border border-[#FCD116]/30">
                <span>★</span>
                <span>TABLEAU DE BORD PRINCIPAL</span>
              </span>

              {user ? (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>
                    {isAdmin
                      ? "Session Administrateur BMT26"
                      : profile?.role === "journalist"
                      ? "Session Rédaction Certifiée"
                      : "Session Citoyen Souverain"}
                  </span>
                </span>
              ) : (
                <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-stone-800 text-stone-300 border border-stone-700 inline-flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  <span>Mode Invité Libre</span>
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-black text-white tracking-tight">
              Tableau de bord — BlocMonde TV 26
            </h1>

            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
              Console centrale de gestion, d'analyse géopolitique, de télémétrie citoyenne et d'accès direct aux services officiels de VEENEM et de BlocMonde TV 26.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-mono text-[#FCD116]">
              <span>Devise : « Patriotisme à vie 🇧🇫 »</span>
              <span className="hidden sm:inline">•</span>
              <span className="text-stone-400">Ouagadougou, Burkina Faso</span>
            </div>
          </div>

          {/* Boutons d'action en haut du tableau de bord */}
          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center">
            <button
              onClick={handleManualRefresh}
              disabled={isRefreshing}
              className="min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-850 text-stone-300 hover:text-white border border-stone-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              title="Actualiser les indicateurs en direct"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin text-[#FCD116]" : ""}`} />
              <span>Actualiser</span>
            </button>

            {/* Accès direct VEENEM / BLOC Mind Fast */}
            <button
              onClick={() => onNavigate("chat")}
              className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-[#EF2B2D] to-[#d82224] hover:opacity-95 text-white rounded-xl text-xs font-black flex items-center gap-2 shadow-md transition active:scale-95 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
              <span>Ouvrir VEENEM</span>
            </button>

            {/* Bouton Espace Admin BMT26 — Accès réservé aux administrateurs autorisés */}
            {showAdminButton && (
              <button
                onClick={onOpenAdmin}
                className="min-h-[42px] px-4 py-2 bg-gradient-to-r from-amber-600 to-amber-700 hover:opacity-95 text-white rounded-xl text-xs font-black flex items-center gap-2 border border-amber-400/40 shadow-md transition active:scale-95 cursor-pointer"
                title="Accéder à la console d'administration centrale BlocMonde TV 26"
              >
                <Lock className="w-3.5 h-3.5 text-[#FCD116]" />
                <span>Administration</span>
              </button>
            )}

            {!user && (
              <button
                onClick={onOpenAuth}
                className="min-h-[42px] px-4 py-2 bg-stone-850 hover:bg-stone-800 text-stone-200 hover:text-white rounded-xl text-xs font-bold border border-stone-700 transition cursor-pointer flex items-center gap-1.5"
              >
                <User className="w-3.5 h-3.5 text-emerald-400" />
                <span>Connexion</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* =========================================================
          ESPACE CITOYEN & COMPTE UTILISATEUR PERSONNEL
         ========================================================= */}
      <section className="bg-white rounded-2xl p-4 sm:p-6 border border-stone-200 shadow-xs">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-950 text-white flex items-center justify-center font-black text-lg border border-stone-800 shadow-xs">
              {user ? (user.displayName?.[0] || user.email?.[0] || "C").toUpperCase() : "★"}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-stone-900">
                  {user ? (user.displayName || user.email?.split("@")[0] || "Citoyen Souverain") : "Espace Citoyen BMT26"}
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full font-bold uppercase bg-emerald-100 text-emerald-800">
                  {user ? (isAdmin ? "Administrateur" : profile?.role === "journalist" ? "Journaliste" : "Compte Actif") : "Accès Libre"}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                {user ? (
                  <span>Email : <strong className="text-stone-700">{user.email}</strong> • Session synchronisée</span>
                ) : (
                  <span>Naviguez librement ou créez votre compte pour sauvegarder vos échanges et alertes.</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
            {user ? (
              <>
                <button
                  onClick={() => onNavigate("chat")}
                  className="px-3.5 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Bot className="w-3.5 h-3.5 text-[#FCD116]" />
                  <span>Consulter VEENEM</span>
                </button>
                <button
                  onClick={() => onNavigate("messaging")}
                  className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-stone-200"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                  <span>Messages</span>
                </button>
                <button
                  onClick={onOpenAuth}
                  className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer border border-stone-200"
                >
                  <User className="w-3.5 h-3.5 text-stone-600" />
                  <span>Mon Profil</span>
                </button>
              </>
            ) : (
              <button
                onClick={onOpenAuth}
                className="w-full md:w-auto px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#EF2B2D] to-[#d82224] hover:opacity-95 text-white text-xs font-black transition flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <User className="w-4 h-4 text-[#FCD116]" />
                <span>Se connecter / Créer un compte citoyen</span>
              </button>
            )}
          </div>
        </div>

        {/* Quotas & Indicateurs de session personnelle */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-stone-100 text-xs">
          <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
            <span className="text-[11px] font-bold text-stone-500 uppercase font-mono block">Quota Quotidien VEENEM</span>
            <div className="text-base font-black text-stone-900 mt-1">20 questions / 21h</div>
            <p className="text-[10px] text-stone-400 mt-0.5">Renouvellement automatique</p>
          </div>
          <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
            <span className="text-[11px] font-bold text-stone-500 uppercase font-mono block">Écoute Radio Live 26</span>
            <div className="text-base font-black text-emerald-700 mt-1">Accès Direct Illimité</div>
            <p className="text-[10px] text-stone-400 mt-0.5">Flux audio souverain 24h/24</p>
          </div>
          <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80">
            <span className="text-[11px] font-bold text-stone-500 uppercase font-mono block">Statut de la Connexion</span>
            <div className="text-base font-black text-stone-900 mt-1 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Opérationnel</span>
            </div>
            <p className="text-[10px] text-stone-400 mt-0.5">Serveur BMT26 • Ouagadougou</p>
          </div>
        </div>
      </section>

      {/* =========================================================
          2. MODULES D'ACCÈS RAPIDE (EXIGENCES OBLIGATOIRES N°4)
         ========================================================= */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#EF2B2D]" />
            <h2 className="text-base sm:text-lg font-black text-stone-900 tracking-tight">
              Pôles & Modules de Navigation
            </h2>
          </div>
          <span className="text-[11px] text-stone-500 font-medium">
            Accès instantané aux fonctionnalités officielles
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* 1. ACCUEIL */}
          <button
            onClick={() => onNavigate("home")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-[#EF2B2D]/10 flex items-center justify-center transition">
                <Home className="w-4 h-4 text-stone-700 group-hover:text-[#EF2B2D] transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Accueil</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Vitrine & portail officiel</span>
            </div>
          </button>

          {/* 2. TABLEAU DE BORD (ACTIF) */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-950 text-white border-2 border-[#009E49] shadow-xs flex flex-col justify-between relative overflow-hidden">
            <span className="absolute top-2 right-2 text-[9px] font-mono font-bold uppercase bg-[#009E49] text-white px-1.5 py-0.5 rounded">
              ACTIF
            </span>
            <div className="w-9 h-9 rounded-xl bg-white/10 flex items-center justify-center mb-2">
              <BarChart3 className="w-4 h-4 text-[#FCD116]" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-white block">Tableau de bord</span>
              <span className="text-[11px] text-stone-300 line-clamp-1">Supervision & métriques</span>
            </div>
          </div>

          {/* 3. VEENEM */}
          <button
            onClick={() => onNavigate("chat")}
            className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-red-50 to-orange-50 hover:from-red-100 hover:to-orange-100 border border-red-200 hover:border-red-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-[#EF2B2D] flex items-center justify-center shadow-xs">
                <Bot className="w-4 h-4 text-white" />
              </div>
              <span className="text-[9px] font-mono font-bold uppercase bg-[#EF2B2D] text-white px-1.5 py-0.5 rounded">
                IA 24/7
              </span>
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">
                VEENEM
              </span>
              <span className="text-[11px] text-stone-600 line-clamp-1">Intelligence souveraine</span>
            </div>
          </button>

          {/* 4. APPELS */}
          <button
            onClick={() => onNavigate("calls")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-blue-50 flex items-center justify-center transition">
                <Phone className="w-4 h-4 text-blue-600 group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Appels</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Duplex & liaisons audio</span>
            </div>
          </button>

          {/* 5. MESSAGERIE */}
          <button
            onClick={() => onNavigate("messaging")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-emerald-50 flex items-center justify-center transition">
                <MessageSquare className="w-4 h-4 text-emerald-600 group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Messagerie</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Canaux citoyens BMT26</span>
            </div>
          </button>

          {/* 6. ARTICLES */}
          <button
            onClick={() => onNavigate("articles")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-amber-50 flex items-center justify-center transition">
                <FileText className="w-4 h-4 text-amber-600 group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Articles</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Dépêches & géopolitique</span>
            </div>
          </button>

          {/* 7. NOTIFICATIONS & ALERTES */}
          <button
            onClick={() => onNavigate("alerts")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-red-50 flex items-center justify-center transition">
                <Bell className="w-4 h-4 text-[#EF2B2D] group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Notifications</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Alertes push & urgences</span>
            </div>
          </button>

          {/* 8. RECHERCHE & OBJETS PERDUS */}
          <button
            onClick={() => onNavigate("recherche_alertes")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-emerald-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-emerald-50 flex items-center justify-center transition">
                <Search className="w-4 h-4 text-emerald-600 group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Recherche & Alertes</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Objets perdus, OCR & radar</span>
            </div>
          </button>

          {/* 8.b TRADUCTION MULTILINGUE */}
          <button
            onClick={() => onNavigate("translation")}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-emerald-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 group-hover:bg-emerald-100 flex items-center justify-center transition">
                <Languages className="w-4 h-4 text-[#009E49] group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">TRADUCTION MULTILINGUE</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Texte, voix & dialogue 9 langues</span>
            </div>
          </button>

          {/* 9. PROFIL */}
          <button
            onClick={onOpenAuth}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-purple-50 flex items-center justify-center transition">
                <User className="w-4 h-4 text-purple-600 group-hover:scale-110 transition" />
              </div>
              <span className="text-[9px] font-mono font-bold uppercase bg-stone-100 text-stone-700 px-1.5 py-0.5 rounded">
                {user ? "Actif" : "Invité"}
              </span>
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">Profil</span>
              <span className="text-[11px] text-stone-500 line-clamp-1">
                {user ? user.displayName?.split(" ")[0] || "Compte" : "Connexion"}
              </span>
            </div>
          </button>

          {/* 9. PAIEMENTS & PORTEFEUILLE */}
          <button
            onClick={() => {
              if (onOpenSubscription) onOpenSubscription();
              else onNavigate("settings");
            }}
            className="p-3.5 sm:p-4 rounded-2xl bg-white hover:bg-stone-50 border border-stone-200 hover:border-stone-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
          >
            <div className="flex items-center justify-between w-full mb-2">
              <div className="w-9 h-9 rounded-xl bg-stone-100 group-hover:bg-indigo-50 flex items-center justify-center transition">
                <CreditCard className="w-4 h-4 text-indigo-600 group-hover:scale-110 transition" />
              </div>
              <ChevronRight className="w-4 h-4 text-stone-300 group-hover:text-stone-700 group-hover:translate-x-0.5 transition" />
            </div>
            <div>
              <span className="font-black text-xs sm:text-sm text-stone-900 block">
                Paiements & Pass
              </span>
              <span className="text-[11px] text-stone-500 line-clamp-1">Forfaits VEENEM Pro</span>
            </div>
          </button>

          {/* 10. ADMINISTRATION — Console officielle réservée aux administrateurs autorisés */}
          {showAdminButton && (
            <button
              onClick={onOpenAdmin}
              className="p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-amber-50 to-amber-100 hover:from-amber-100 hover:to-amber-200 border border-amber-300 shadow-2xs hover:shadow-xs transition text-left flex flex-col justify-between group cursor-pointer"
            >
              <div className="flex items-center justify-between w-full mb-2">
                <div className="w-9 h-9 rounded-xl bg-amber-600 flex items-center justify-center shadow-xs">
                  <Lock className="w-4 h-4 text-white" />
                </div>
                <span className="text-[9px] font-mono font-bold uppercase bg-amber-600 text-white px-1.5 py-0.5 rounded">
                  BMT26
                </span>
              </div>
              <div>
                <span className="font-black text-xs sm:text-sm text-stone-900 block">
                  Administration
                </span>
                <span className="text-[11px] text-amber-900 line-clamp-1">Console & diffusion officielle</span>
              </div>
            </button>
          )}
        </div>
      </section>

      {/* =========================================================
          3. INDICATEURS & MÉTRIQUES RÉELLES DU PROJET
         ========================================================= */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-[#009E49]" />
            <h2 className="text-base sm:text-lg font-black text-stone-900 tracking-tight">
              Indicateurs de Performance & de Transparence
            </h2>
          </div>
          <span className="text-[11px] text-stone-500 font-medium">Données réelles certifiées</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Audience Active */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-1">
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider block">
              Audience Active
            </span>
            <div className="text-2xl sm:text-3xl font-black text-stone-900 tabular-nums">
              {isLoading ? "…" : (stats?.activeUsersCount ?? 0)}
            </div>
            <p className="text-[11px] text-stone-400">
              Dont {isLoading ? "…" : (stats?.guestUsersCount ?? 0)} en accès invité libre
            </p>
          </div>

          {/* Installations PWA */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-1">
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider block">
              Installations PWA
            </span>
            <div className="text-2xl sm:text-3xl font-black text-[#009E49] tabular-nums">
              {isLoading ? "…" : (stats?.pwaInstallCount ?? 0)}
            </div>
            <p className="text-[11px] text-stone-400">Smartphones Android, iOS & PC</p>
          </div>

          {/* Analyses & Fact-Checks */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-1">
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider block">
              Analyses & Fact-Checks
            </span>
            <div className="text-2xl sm:text-3xl font-black text-[#EF2B2D] tabular-nums">
              {isLoading ? "…" : (supervisionData?.metrics?.totalVerifications ?? 0)}
            </div>
            <p className="text-[11px] text-stone-400">Démentis & certifications d'infox</p>
          </div>

          {/* Dépêches & Sources en Direct */}
          <div className="bg-white p-4 sm:p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-1">
            <span className="text-xs font-bold text-stone-500 uppercase tracking-wider block">
              Sources & Dépêches
            </span>
            <div className="text-2xl sm:text-3xl font-black text-emerald-600 tabular-nums">
              {isLoading
                ? "…"
                : syncStatus?.lastRunStats?.feedsSucceeded
                ? `${syncStatus.lastRunStats.feedsSucceeded}/${syncStatus.lastRunStats.feedsTotal}`
                : liveNews.length}
            </div>
            <p className="text-[11px] text-stone-400">Flux d'information synchronisés</p>
          </div>
        </div>
      </section>

      {/* =========================================================
          4. FLUX DES DERNIÈRES ALERTES & ACTUALITÉS EN DIRECT
         ========================================================= */}
      {liveNews.length > 0 && (
        <section className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#009E49]" />
              <div>
                <h3 className="font-black text-stone-900 text-sm sm:text-base">
                  Actualités en Direct (AES, Afrique & International)
                </h3>
                {syncStatus?.lastSuccessAt && (
                  <p className="text-[11px] text-stone-500 font-mono">
                    Synchro auto : {new Date(syncStatus.lastSuccessAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                    {syncStatus.lastRunStats?.feedsSucceeded ? ` • ${syncStatus.lastRunStats.feedsSucceeded}/${syncStatus.lastRunStats.feedsTotal} sources actives` : ""}
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={() => onNavigate("articles")}
              className="text-xs font-bold text-[#009E49] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Toutes les actualités</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {liveNews.map((item) => {
              const badge = item.verification_badge || "EN COURS DE VÉRIFICATION";
              const badgeCls =
                badge === "VÉRIFIÉ"
                  ? "bg-emerald-100 text-emerald-800"
                  : badge === "INFOX OU FAUX"
                  ? "bg-red-100 text-red-800"
                  : "bg-amber-100 text-amber-800";
              return (
                <div
                  key={item.id}
                  onClick={() => onNavigate("articles")}
                  className="p-3.5 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 transition cursor-pointer flex flex-col justify-between gap-2 group"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                      <span className={`px-1.5 py-0.5 rounded font-bold uppercase ${badgeCls}`}>
                        {badge}
                      </span>
                      <span className="text-stone-400 whitespace-nowrap">
                        {item.published_at ? new Date(item.published_at).toLocaleDateString("fr-FR") : "En direct"}
                      </span>
                    </div>
                    <h4 className="font-bold text-xs text-stone-900 group-hover:text-[#009E49] transition line-clamp-2">
                      {item.title}
                    </h4>
                    <p className="text-[11px] text-stone-600 line-clamp-2">
                      {item.summary}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-stone-200/60 flex items-center justify-between text-[10px] text-stone-500">
                    <span className="truncate font-semibold">{item.source_name}</span>
                    <span className="font-bold text-[#009E49] flex items-center gap-0.5 shrink-0">
                      <span>Lire</span>
                      <ArrowRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {recentAlerts.length > 0 && (
        <section className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Flame className="w-5 h-5 text-[#EF2B2D]" />
              <h3 className="font-black text-stone-900 text-sm sm:text-base">
                Dernières Dépêches & Alertes Certifiées
              </h3>
            </div>
            <button
              onClick={() => onNavigate("alerts")}
              className="text-xs font-bold text-[#EF2B2D] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>Voir tout</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {recentAlerts.map((alert) => (
              <div
                key={alert.id}
                onClick={() => {
                  const targetTab = alert.url && alert.url.startsWith("/?tab=")
                    ? alert.url.replace("/?tab=", "").split("&")[0]
                    : "alerts";
                  onNavigate(targetTab);
                }}
                className="p-3.5 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 transition cursor-pointer flex flex-col justify-between gap-2 group"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="px-1.5 py-0.5 rounded font-bold uppercase bg-red-100 text-[#EF2B2D]">
                      {(alert.type || "ALERTE").toUpperCase()}
                    </span>
                    <span className="text-stone-400">{alert.createdAt ? new Date(alert.createdAt).toLocaleDateString("fr-FR") : "En direct"}</span>
                  </div>
                  <h4 className="font-bold text-xs text-stone-900 group-hover:text-[#EF2B2D] transition line-clamp-2">
                    {alert.title}
                  </h4>
                  <p className="text-[11px] text-stone-600 line-clamp-2">
                    {alert.message}
                  </p>
                </div>

                <div className="pt-2 border-t border-stone-200/60 flex items-center justify-between text-[10px] text-stone-500">
                  <span className="truncate">{alert.category || "Burkina Faso"}</span>
                  <span className="font-bold text-[#EF2B2D] flex items-center gap-0.5 group-hover:translate-x-0.5 transition-transform">
                    <span>Consulter l'alerte</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* =========================================================
          5. BAROMÈTRE DE FIABILITÉ DES SOURCES
         ========================================================= */}
      <section className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200 shadow-xs space-y-4">
        <h3 className="font-black text-stone-900 text-sm sm:text-base flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#009E49]" />
          <span>Baromètre de Vérification des Faits & Traçabilité des Sources</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 text-xs">
          <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 space-y-2">
            <div className="flex items-center justify-between font-bold text-emerald-900">
              <span>Niveau 1 : Sources Officielles</span>
              <span className="text-sm font-black">68%</span>
            </div>
            <p className="text-[11px] text-emerald-700 leading-relaxed">
              Décrets officiels, communiqués des FDS, ministères et présidences du Burkina Faso et de la Confédération de l'AES.
            </p>
          </div>

          <div className="p-4 bg-blue-50 rounded-xl border border-blue-200 space-y-2">
            <div className="flex items-center justify-between font-bold text-blue-900">
              <span>Niveau 2 : Médias Reconnus</span>
              <span className="text-sm font-black">24%</span>
            </div>
            <p className="text-[11px] text-blue-700 leading-relaxed">
              Agences de presse nationales (AIB), correspondants de presse assermentés et confrères certifiés.
            </p>
          </div>

          <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
            <div className="flex items-center justify-between font-bold text-amber-900">
              <span>Niveaux 3 & 4 : Alertes Réseaux</span>
              <span className="text-sm font-black">8%</span>
            </div>
            <p className="text-[11px] text-amber-700 leading-relaxed">
              Signaux faibles et témoignages citoyens systématiquement passés au crible du protocole de contre-vérification.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
};

import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Globe,
  RefreshCw,
  Search,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  Newspaper,
  Sparkles,
  Share2,
  Check,
  CheckCircle2,
  Star,
  Clock,
  Send,
  Archive,
  MapPin,
  Tag,
  X,
  ChevronRight,
} from "lucide-react";
import {
  AggregatedNewsItem,
  AggregatedSourceType,
  NewsSyncStatus,
  VerificationBadgeLabel,
} from "../types";
import { SupportedLanguage } from "../i18n";
import { cachedFetchJson, invalidateApiCache, isLowBandwidthConnection } from "../utils/apiCache";

interface VeenemNewsAggregatorProps {
  language?: SupportedLanguage;
  onAskVeenem?: (prompt: string) => void;
  className?: string;
  initialTypeFilter?: string;
}

const REGIONS_LIST = [
  "TOUTES",
  "Burkina Faso",
  "Mali",
  "Niger",
  "Confédération AES",
  "Afrique",
  "Europe",
  "Amériques",
  "Asie",
  "Moyen-Orient",
  "International",
];

const TOPICS_LIST = [
  "TOUTES",
  "Politique",
  "Diplomatie",
  "Économie",
  "Sécurité",
  "Culture",
  "Sport",
  "Science",
  "Technologies",
];

export const VeenemNewsAggregator: React.FC<VeenemNewsAggregatorProps> = ({
  onAskVeenem,
  className = "",
  initialTypeFilter = "TOUS",
}) => {
  const [news, setNews] = useState<AggregatedNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<"live" | "archives">("live");
  const [selectedType, setSelectedType] = useState<string>(initialTypeFilter);
  const [selectedRegion, setSelectedRegion] = useState<string>("TOUTES");
  const [selectedCategory, setSelectedCategory] = useState<string>("TOUTES");
  const [selectedVerification, setSelectedVerification] = useState<string>("TOUS");
  const [topOnly, setTopOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [archivesCount, setArchivesCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<NewsSyncStatus | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Modal qualification à la volée + Modal consultation complète
  const [consultedItem, setConsultedItem] = useState<AggregatedNewsItem | null>(null);
  const [showQualifyModal, setShowQualifyModal] = useState(false);
  const [qualifyTitle, setQualifyTitle] = useState("");
  const [qualifySummary, setQualifySummary] = useState("");
  const [qualifySourceName, setQualifySourceName] = useState("");
  const [qualifySourceUrl, setQualifySourceUrl] = useState("");
  const [qualifyOrigin, setQualifyOrigin] = useState("RSS Presse");
  const [qualifying, setQualifying] = useState(false);

  const hasLoadedOnceRef = useRef(false);

  const fetchNews = useCallback(
    async (forceFresh = false) => {
      if (!hasLoadedOnceRef.current) {
        setLoading(true);
      }
      try {
        const params = new URLSearchParams();
        if (selectedType && selectedType !== "TOUS") params.set("type", selectedType);
        if (selectedRegion && selectedRegion !== "TOUTES") params.set("region", selectedRegion);
        if (selectedCategory && selectedCategory !== "TOUTES") params.set("category", selectedCategory);
        if (selectedVerification && selectedVerification !== "TOUS") {
          params.set("verification", selectedVerification);
        }
        if (topOnly && viewMode === "live") params.set("topOnly", "true");
        if (searchQuery.trim()) params.set("search", searchQuery.trim());
        const lowBw = isLowBandwidthConnection();
        if (lowBw) params.set("compact", "1");
        params.set("limit", lowBw ? "50" : "100");

        const basePath = viewMode === "archives" ? "/api/news/archives" : "/api/news/aggregated";
        const data = await cachedFetchJson<{
          success: boolean;
          news: AggregatedNewsItem[];
          archivesCount?: number;
          syncStatus?: NewsSyncStatus;
        }>(`${basePath}?${params.toString()}`, {
          ttlMs: 20000,
          forceRefresh: forceFresh,
        });

        if (data?.success && Array.isArray(data.news)) {
          hasLoadedOnceRef.current = true;
          setNews(data.news);
          if (typeof data.archivesCount === "number") setArchivesCount(data.archivesCount);
          if (data.syncStatus) setSyncStatus(data.syncStatus);
        }
      } catch (err) {
        console.warn("Erreur chargement Veenem News Aggregator:", err);
      } finally {
        setLoading(false);
      }
    },
    [selectedType, selectedRegion, selectedCategory, selectedVerification, topOnly, viewMode, searchQuery]
  );

  useEffect(() => {
    fetchNews();
  }, [selectedType, selectedRegion, selectedCategory, selectedVerification, topOnly, viewMode]);

  // Synchronisation silencieuse côté client (SSE news_updated + repli 90s)
  useEffect(() => {
    const onNewsUpdated = () => {
      if (viewMode === "live") {
        void fetchNews(true);
      }
    };
    window.addEventListener("veenem-news-updated", onNewsUpdated);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && viewMode === "live") {
        fetchNews(true);
      }
    }, 90000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("veenem-news-updated", onNewsUpdated);
    };
  }, [fetchNews, viewMode]);

  const handleRefreshPipeline = async () => {
    setRefreshing(true);
    setSyncNotice(null);
    try {
      const res = await fetch("/api/news/sync/run", {
        method: "POST",
      });
      if (res.ok) {
        const data = await res.json();
        invalidateApiCache("/api/news");
        if (data.status) setSyncStatus(data.status);
        if (data.message) {
          setSyncNotice(data.message);
          setTimeout(() => setSyncNotice(null), 5000);
        }
      } else {
        setSyncNotice("Échec temporaire de l'actualisation manuelle.");
      }
    } catch (err) {
      console.warn("Erreur actualisation pipeline:", err);
      setSyncNotice("Erreur réseau lors de la synchronisation.");
    } finally {
      setRefreshing(false);
      await fetchNews(true);
    }
  };

  const handleQualifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qualifyTitle.trim()) return;
    setQualifying(true);
    try {
      const { auth } = await import("../firebase");
      const token = await auth.currentUser?.getIdToken().catch(() => "");
      const res = await fetch("/api/news/aggregated/qualify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          title: qualifyTitle.trim(),
          summary: qualifySummary.trim(),
          source_name: qualifySourceName.trim() || "Source Soumise",
          source_url: qualifySourceUrl.trim() || "https://lefaso.net",
          raw_feed_origin: qualifyOrigin,
        }),
      });
      if (res.status === 401 || res.status === 403) {
        setSyncNotice("Accès réservé à la rédaction ou aux administrateurs autorisés.");
        setTimeout(() => setSyncNotice(null), 5000);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.item) {
          invalidateApiCache("/api/news");
          setNews((prev) => [data.item, ...prev]);
          setShowQualifyModal(false);
          setQualifyTitle("");
          setQualifySummary("");
          setQualifySourceName("");
          setQualifySourceUrl("");
        }
      }
    } catch (err) {
      console.warn("Erreur qualification à la volée:", err);
    } finally {
      setQualifying(false);
    }
  };

  const handleShareArticle = async (item: AggregatedNewsItem) => {
    const verif = item.verification_badge || "EN COURS DE VÉRIFICATION";
    const shareText = `[${verif}] ${item.title}\nSource : ${item.source_name} (${item.source_url})\n\nVeenem — BlocMonde TV 26.`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: item.title,
          text: shareText,
          url: item.source_url,
        });
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(shareText);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 2500);
    } catch {}
  };

  const getVerificationStyle = (badge?: VerificationBadgeLabel, sourceType?: AggregatedSourceType) => {
    const resolved: VerificationBadgeLabel =
      badge ||
      (sourceType === "RUMEUR"
        ? "INFOX OU FAUX"
        : sourceType === "OFFICIEL"
        ? "VÉRIFIÉ"
        : "EN COURS DE VÉRIFICATION");

    switch (resolved) {
      case "VÉRIFIÉ":
        return {
          label: "[VÉRIFIÉ]",
          bg: "bg-emerald-50 dark:bg-emerald-950/40",
          text: "text-emerald-700 dark:text-emerald-300",
          border: "border-emerald-500/40",
          hex: "#10B981",
          icon: CheckCircle2,
        };
      case "NON CONFIRMÉ":
        return {
          label: "[NON CONFIRMÉ]",
          bg: "bg-stone-100 dark:bg-stone-800/60",
          text: "text-stone-700 dark:text-stone-300",
          border: "border-stone-400/50",
          hex: "#78716C",
          icon: AlertTriangle,
        };
      case "INFOX OU FAUX":
        return {
          label: "[INFOX OU FAUX]",
          bg: "bg-red-50 dark:bg-red-950/40",
          text: "text-red-700 dark:text-red-300",
          border: "border-red-500/40",
          hex: "#EF4444",
          icon: ShieldAlert,
        };
      default:
        return {
          label: "[EN COURS DE VÉRIFICATION]",
          bg: "bg-amber-50 dark:bg-amber-950/40",
          text: "text-amber-700 dark:text-amber-300",
          border: "border-amber-500/40",
          hex: "#F59E0B",
          icon: AlertTriangle,
        };
    }
  };

  const getBadgePresentation = (type: AggregatedSourceType) => {
    switch (type) {
      case "OFFICIEL":
        return {
          code: "[OFFICIEL]",
          colorHex: "#10B981",
          bgColor: "bg-emerald-50 dark:bg-emerald-950/40",
          textColor: "text-emerald-700 dark:text-emerald-300",
          borderColor: "border-emerald-500/40",
          icon: ShieldCheck,
        };
      case "PRESSE":
        return {
          code: "[PRESSE]",
          colorHex: "#2563EB",
          bgColor: "bg-blue-50 dark:bg-blue-950/40",
          textColor: "text-blue-700 dark:text-blue-300",
          borderColor: "border-blue-500/40",
          icon: Newspaper,
        };
      case "SOURCE_SOCIALE":
        return {
          code: "[RÉSEAU SOCIAL]",
          colorHex: "#F59E0B",
          bgColor: "bg-amber-50 dark:bg-amber-950/40",
          textColor: "text-amber-700 dark:text-amber-300",
          borderColor: "border-amber-500/40",
          icon: AlertTriangle,
        };
      case "RUMEUR":
        return {
          code: "[FACT-CHECK / INFOX]",
          colorHex: "#EF4444",
          bgColor: "bg-red-50 dark:bg-red-950/40",
          textColor: "text-red-700 dark:text-red-300",
          borderColor: "border-red-500/40",
          icon: ShieldAlert,
        };
    }
  };

  const filteredNews = news.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      item.title.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      item.source_name.toLowerCase().includes(q) ||
      (item.region && item.region.toLowerCase().includes(q)) ||
      (item.country && item.country.toLowerCase().includes(q)) ||
      (item.category && item.category.toLowerCase().includes(q))
    );
  });

  const countByType = {
    OFFICIEL: news.filter((i) => i.source_type === "OFFICIEL").length,
    PRESSE: news.filter((i) => i.source_type === "PRESSE").length,
    SOURCE_SOCIALE: news.filter((i) => i.source_type === "SOURCE_SOCIALE").length,
    RUMEUR: news.filter((i) => i.source_type === "RUMEUR").length,
  };

  const lastSyncFormatted = syncStatus?.lastSuccessAt
    ? new Date(syncStatus.lastSuccessAt).toLocaleString("fr-FR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "En attente";

  return (
    <div className={`space-y-5 ${className}`}>
      {/* 1. Header & Sync Status */}
      <div className="rounded-3xl bg-stone-950 text-white p-5 sm:p-6 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-white/10 text-[#FCD116] border border-[#FCD116]/30">
                <span>★</span>
                <span>Veenem Info Permanente</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono bg-emerald-950 text-emerald-400 border border-emerald-800">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Auto-Synchro {syncStatus?.intervalMinutes || 10} min •{" "}
                {syncStatus?.lastRunStats?.feedsSucceeded || 0}/
                {syncStatus?.lastRunStats?.feedsTotal || 37} sources
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Actualités en Direct, Recoupement & Archives
            </h2>
            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed font-normal">
              Synchronisation automatique permanente (Burkina Faso, Mali, Niger, Confédération AES,
              Afrique, Europe, Amériques, Asie, Moyen-Orient & International) avec vérification
              croisée multi-sources.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
            <button
              onClick={handleRefreshPipeline}
              disabled={refreshing}
              className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold transition flex items-center gap-1.5 border border-white/20 active:scale-95 cursor-pointer disabled:opacity-50 shadow-xs"
              title="Lancer une synchronisation multi-sources immédiate"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#FCD116] ${refreshing ? "animate-spin" : ""}`} />
              <span>{refreshing ? "Synchronisation..." : "Actualiser maintenant"}</span>
            </button>

            <button
              onClick={() => setShowQualifyModal(true)}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#EF2B2D] to-[#b81d1f] hover:from-[#d82224] text-white text-xs font-black transition flex items-center gap-1.5 shadow-xs active:scale-95 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
              <span>Qualifier une source</span>
            </button>
          </div>
        </div>

        {/* Barre de statut de synchronisation */}
        <div className="mt-4 pt-3 border-t border-stone-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
          <div className="flex items-center gap-3 flex-wrap text-stone-300">
            <span>
              Dernière synchro réussie : <strong className="text-white">{lastSyncFormatted}</strong>
            </span>
            {syncStatus?.lastError && (
              <span className="text-amber-300 bg-amber-950/60 border border-amber-700/50 px-2 py-0.5 rounded-md">
                ⚠ {syncStatus.lastError}
              </span>
            )}
          </div>

          {/* Toggle Fil en direct / Archives */}
          <div className="flex items-center gap-1 bg-stone-900 p-1 rounded-xl border border-stone-800">
            <button
              onClick={() => setViewMode("live")}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                viewMode === "live"
                  ? "bg-[#EF2B2D] text-white"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              Fil en direct
            </button>
            <button
              onClick={() => setViewMode("archives")}
              className={`px-3 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
                viewMode === "archives"
                  ? "bg-[#009E49] text-white"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Archive className="w-3 h-3" />
              <span>Archives ({archivesCount})</span>
            </button>
          </div>
        </div>

        {syncNotice && (
          <div className="mt-3 px-3 py-2 rounded-xl bg-stone-900 border border-emerald-700/50 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{syncNotice}</span>
          </div>
        )}
      </div>

      {/* 2. Interactive Filters & Controls */}
      <div className="space-y-3 bg-white dark:bg-stone-900 p-4 rounded-2xl border border-stone-200 dark:border-stone-800 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          {/* Search bar */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher un fait, une source, un pays ou un sujet..."
              className="w-full pl-9 pr-8 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border-none focus:ring-2 focus:ring-[#EF2B2D] text-stone-900 dark:text-white placeholder-stone-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400 hover:text-stone-600 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 xs:grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            {/* Region selector */}
            <div className="flex items-center gap-1.5 bg-stone-100 dark:bg-stone-800 rounded-xl px-3 min-h-[42px]">
              <MapPin className="w-3.5 h-3.5 text-[#EF2B2D] flex-shrink-0" />
              <select
                aria-label="Filtrer par région"
                value={selectedRegion}
                onChange={(e) => setSelectedRegion(e.target.value)}
                className="bg-transparent text-xs font-bold text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer w-full py-2"
              >
                {REGIONS_LIST.map((r) => (
                  <option key={r} value={r} className="bg-white dark:bg-stone-900">
                    {r === "TOUTES" ? "Toutes régions" : r}
                  </option>
                ))}
              </select>
            </div>

            {/* Topic selector */}
            <div className="flex items-center gap-1.5 bg-stone-100 dark:bg-stone-800 rounded-xl px-3 min-h-[42px]">
              <Tag className="w-3.5 h-3.5 text-[#009E49] flex-shrink-0" />
              <select
                aria-label="Filtrer par thématique"
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="bg-transparent text-xs font-bold text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer w-full py-2"
              >
                {TOPICS_LIST.map((t) => (
                  <option key={t} value={t} className="bg-white dark:bg-stone-900">
                    {t === "TOUTES" ? "Tous thèmes" : t}
                  </option>
                ))}
              </select>
            </div>

            {/* Verification selector */}
            <select
              aria-label="Filtrer par statut de vérification"
              value={selectedVerification}
              onChange={(e) => setSelectedVerification(e.target.value)}
              className="bg-stone-100 dark:bg-stone-800 rounded-xl px-3 min-h-[42px] text-xs font-bold text-stone-800 dark:text-stone-200 focus:outline-none cursor-pointer"
            >
              <option value="TOUS">Tous statuts</option>
              <option value="VÉRIFIÉ">[VÉRIFIÉ]</option>
              <option value="EN COURS DE VÉRIFICATION">[EN COURS DE VÉRIFICATION]</option>
              <option value="INFOX OU FAUX">[INFOX OU FAUX]</option>
            </select>

            {viewMode === "live" && (
              <button
                onClick={() => setTopOnly(!topOnly)}
                className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 flex-shrink-0 cursor-pointer border ${
                  topOnly
                    ? "bg-amber-500 text-stone-950 border-amber-400 shadow-xs"
                    : "bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 border-stone-200 dark:border-stone-700 hover:bg-stone-200"
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${topOnly ? "fill-current" : "text-amber-500"}`} />
                <span>À la Une</span>
              </button>
            )}
          </div>
        </div>

        {/* Source qualification filter pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
          <button
            onClick={() => setSelectedType("TOUS")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 flex-shrink-0 cursor-pointer border ${
              selectedType === "TOUS"
                ? "bg-stone-900 dark:bg-white text-white dark:text-stone-900 border-transparent shadow-xs"
                : "bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border-stone-200 dark:border-stone-700 hover:bg-stone-200"
            }`}
          >
            <span>Tous les flux</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-white/20 dark:bg-black/20 font-mono">
              {news.length}
            </span>
          </button>

          <button
            onClick={() => setSelectedType("OFFICIEL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 flex-shrink-0 cursor-pointer border ${
              selectedType === "OFFICIEL"
                ? "bg-emerald-600 text-white border-emerald-500 shadow-xs"
                : "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-100"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>[OFFICIEL]</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-200/50 dark:bg-emerald-900/50 font-mono">
              {countByType.OFFICIEL}
            </span>
          </button>

          <button
            onClick={() => setSelectedType("PRESSE")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 flex-shrink-0 cursor-pointer border ${
              selectedType === "PRESSE"
                ? "bg-blue-600 text-white border-blue-500 shadow-xs"
                : "bg-blue-50 dark:bg-blue-950/30 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-800 hover:bg-blue-100"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-blue-500" />
            <span>[PRESSE]</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-blue-200/50 dark:bg-blue-900/50 font-mono">
              {countByType.PRESSE}
            </span>
          </button>

          <button
            onClick={() => setSelectedType("SOURCE_SOCIALE")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 flex-shrink-0 cursor-pointer border ${
              selectedType === "SOURCE_SOCIALE"
                ? "bg-amber-600 text-white border-amber-500 shadow-xs"
                : "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-100"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            <span>[SOURCES SOCIALES]</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-amber-200/50 dark:bg-amber-900/50 font-mono">
              {countByType.SOURCE_SOCIALE}
            </span>
          </button>

          <button
            onClick={() => setSelectedType("RUMEUR")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 flex-shrink-0 cursor-pointer border ${
              selectedType === "RUMEUR"
                ? "bg-red-600 text-white border-red-500 shadow-xs"
                : "bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 border-red-300 dark:border-red-800 hover:bg-red-100"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-red-500" />
            <span>[INFOX / FACT-CHECK]</span>
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-red-200/50 dark:bg-red-900/50 font-mono">
              {countByType.RUMEUR}
            </span>
          </button>
        </div>
      </div>

      {/* 3. Articles Feed Grid */}
      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-3 text-stone-500">
          <RefreshCw className="w-6 h-6 animate-spin text-[#EF2B2D]" />
          <p className="text-xs font-mono">Chargement des dépêches vérifiées...</p>
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="py-12 text-center rounded-2xl bg-stone-50 dark:bg-stone-900/50 border border-stone-200 dark:border-stone-800 p-8 space-y-3">
          <Globe className="w-8 h-8 mx-auto text-stone-400" />
          <h4 className="text-sm font-bold text-stone-700 dark:text-stone-300">
            {viewMode === "archives"
              ? "Aucune archive ne correspond aux critères sélectionnés"
              : "Aucune actualité ne correspond aux critères sélectionnés"}
          </h4>
          <p className="text-xs text-stone-500 max-w-md mx-auto">
            Modifiez vos filtres (région, thématique, statut) ou lancez une synchronisation manuelle.
          </p>
          <button
            onClick={() => {
              setSelectedType("TOUS");
              setSelectedRegion("TOUTES");
              setSelectedCategory("TOUTES");
              setSelectedVerification("TOUS");
              setTopOnly(false);
              setSearchQuery("");
            }}
            className="px-4 py-2 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-bold cursor-pointer"
          >
            Réinitialiser les filtres
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredNews.map((item) => {
            const badge = getBadgePresentation(item.source_type);
            const verif = getVerificationStyle(item.verification_badge, item.source_type);
            const VerifIcon = verif.icon;
            const dateObj = new Date(item.published_at);
            const dateFormatted = isNaN(dateObj.getTime())
              ? "Date non précisée"
              : dateObj.toLocaleString("fr-FR", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                });

            return (
              <article
                key={item.id}
                className="bg-white dark:bg-stone-900 rounded-2xl border border-stone-200 dark:border-stone-800 p-5 shadow-xs hover:shadow-md transition flex flex-col justify-between space-y-3 relative group"
              >
                <div className="space-y-2">
                  {/* Verification & Source Badges */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[10px] font-black tracking-wide border ${verif.bg} ${verif.text} ${verif.border}`}
                      >
                        <VerifIcon className="w-3 h-3 flex-shrink-0" />
                        <span>{verif.label}</span>
                      </span>

                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${badge.bgColor} ${badge.textColor} ${badge.borderColor}`}
                      >
                        {badge.code}
                      </span>
                    </div>

                    {item.is_daily_top && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">
                        <Star className="w-3 h-3 fill-current text-amber-500" />
                        <span>À LA UNE</span>
                      </span>
                    )}
                  </div>

                  {/* Region & Topic */}
                  <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono text-stone-500 dark:text-stone-400">
                    <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold">
                      {item.region || item.country || "International"}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300 font-bold">
                      {item.topic || item.category || "Politique"}
                    </span>
                    {(item.corroboration_count || 1) >= 2 && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 font-bold">
                        Recoupée : {item.corroboration_count} sources
                      </span>
                    )}
                  </div>

                  {/* Title */}
                  <h3 className="text-sm sm:text-base font-black text-stone-900 dark:text-white leading-snug group-hover:text-[#EF2B2D] transition">
                    {item.title}
                  </h3>

                  {/* Summary */}
                  <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed font-normal line-clamp-3">
                    {item.summary}
                  </p>

                  {item.verification_reason && (
                    <p className="text-[10px] font-mono text-stone-500 dark:text-stone-400 italic">
                      {item.verification_reason}
                    </p>
                  )}
                </div>

                {/* Metadata & Action Buttons */}
                <div className="space-y-2.5 pt-2 border-t border-stone-100 dark:border-stone-800/80">
                  <div className="flex items-center justify-between text-[11px] text-stone-500 dark:text-stone-400 gap-2">
                    <span className="font-bold truncate">Source : {item.source_name}</span>
                    <span className="flex items-center gap-1 font-mono text-[10px] flex-shrink-0">
                      <Clock className="w-3 h-3 text-stone-400" />
                      <span>{dateFormatted}</span>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConsultedItem(item)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold transition shadow-xs cursor-pointer flex-1 justify-center"
                    >
                      <span>Consulter</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {item.source_url && (
                      <a
                        href={item.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 dark:bg-white dark:hover:bg-stone-100 text-white dark:text-stone-900 text-xs font-bold transition flex items-center justify-center gap-1"
                        title={`Ouvrir la source originale (${item.source_name})`}
                        aria-label={`Ouvrir la source originale (${item.source_name})`}
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-[#FCD116]" />
                      </a>
                    )}

                    {onAskVeenem && (
                      <button
                        type="button"
                        onClick={() =>
                          onAskVeenem(
                            `Analyse et vérifie cette information ${verif.label} : « ${item.title} » (Source : ${item.source_name}, ${dateFormatted}).`
                          )
                        }
                        className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-300 transition cursor-pointer flex items-center justify-center"
                        title="Analyser cette information avec VEENEM"
                        aria-label="Analyser avec VEENEM"
                      >
                        <Sparkles className="w-4 h-4 text-[#EF2B2D]" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleShareArticle(item)}
                      className="min-h-[40px] min-w-[40px] p-2 rounded-xl bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-300 transition cursor-pointer flex items-center justify-center"
                      title="Partager cette actualité"
                      aria-label="Partager cette actualité"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-emerald-600" />
                      ) : (
                        <Share2 className="w-4 h-4 text-stone-500" />
                      )}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal de consultation complète d'une actualité */}
      {consultedItem && (() => {
        const verif = getVerificationStyle(consultedItem.verification_badge, consultedItem.source_type);
        const dt = new Date(consultedItem.published_at);
        const formatted = isNaN(dt.getTime())
          ? "Date non précisée"
          : dt.toLocaleString("fr-FR", {
              day: "2-digit",
              month: "short",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            });
        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setConsultedItem(null)}
          >
            <div
              role="dialog"
              aria-label="Détail de l'actualité"
              onClick={(e) => e.stopPropagation()}
              className="bg-white dark:bg-stone-900 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 dark:border-stone-800 animate-in fade-in slide-in-from-bottom-4 duration-200"
            >
              <div className="h-1.5 w-full flex shrink-0">
                <div className="h-full w-1/2 bg-[#EF2B2D]" />
                <div className="h-full w-1/2 bg-[#009E49]" />
              </div>

              <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between gap-3 bg-stone-50 dark:bg-stone-950">
                <div className="min-w-0">
                  <span className={`text-[11px] font-black font-mono uppercase ${verif.text}`}>
                    {verif.label} · {consultedItem.region || consultedItem.country || "International"}
                  </span>
                  <p className="text-xs text-stone-500 font-mono mt-0.5 truncate">
                    {formatted} · {consultedItem.source_name}
                  </p>
                </div>
                <button
                  onClick={() => setConsultedItem(null)}
                  aria-label="Fermer"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-200/70 dark:bg-stone-800 hover:bg-stone-200 text-stone-700 dark:text-stone-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto overscroll-y-contain space-y-4">
                <h3 className="text-base sm:text-lg font-black text-stone-900 dark:text-white leading-snug">
                  {consultedItem.title}
                </h3>
                <p className="text-sm text-stone-700 dark:text-stone-300 leading-relaxed whitespace-pre-line">
                  {consultedItem.summary}
                </p>

                <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 text-xs text-stone-600 dark:text-stone-300 space-y-1.5">
                  <div>
                    <strong className="text-stone-900 dark:text-white">Source :</strong>{" "}
                    {consultedItem.source_name}
                  </div>
                  <div>
                    <strong className="text-stone-900 dark:text-white">Date & heure :</strong>{" "}
                    {formatted}
                  </div>
                  <div>
                    <strong className="text-stone-900 dark:text-white">Statut :</strong>{" "}
                    {verif.label}
                  </div>
                  {consultedItem.verification_reason && (
                    <div className="text-[11px] text-stone-500 italic">
                      {consultedItem.verification_reason}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 flex flex-wrap items-center gap-2 justify-end">
                {onAskVeenem && (
                  <button
                    onClick={() => {
                      const prompt = `Analyse et vérifie cette information ${verif.label} : « ${consultedItem.title} » (Source : ${consultedItem.source_name}, ${formatted}).`;
                      setConsultedItem(null);
                      onAskVeenem(prompt);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-200/70 dark:bg-stone-800 hover:bg-stone-200 text-stone-900 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#EF2B2D]" />
                    <span>Analyser avec VEENEM</span>
                  </button>
                )}

                {consultedItem.source_url && (
                  <a
                    href={consultedItem.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <span>Lire l'article original</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* 4. Modal: Qualifier une source à la volée */}
      {showQualifyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-lg w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 border border-stone-200 dark:border-stone-800 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[#EF2B2D] text-white flex items-center justify-center font-bold text-xs">
                  ★
                </div>
                <div>
                  <h3 className="text-sm font-black text-stone-900 dark:text-white">
                    Qualifier & Ingestion d'une Nouvelle Source
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Veenem News Aggregator • Moteur de Qualification
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowQualifyModal(false)}
                className="w-7 h-7 flex items-center justify-center text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleQualifySubmit} className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Titre de l'information / dépêche *
                </label>
                <input
                  type="text"
                  required
                  value={qualifyTitle}
                  onChange={(e) => setQualifyTitle(e.target.value)}
                  placeholder="Ex: Communiqué officiel du conseil des ministres..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border-none text-stone-900 dark:text-white focus:ring-2 focus:ring-[#EF2B2D]"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Résumé factuel
                </label>
                <textarea
                  rows={3}
                  value={qualifySummary}
                  onChange={(e) => setQualifySummary(e.target.value)}
                  placeholder="Éléments factuels, citations, mesures annoncées..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border-none text-stone-900 dark:text-white focus:ring-2 focus:ring-[#EF2B2D]"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Nom de la source
                  </label>
                  <input
                    type="text"
                    value={qualifySourceName}
                    onChange={(e) => setQualifySourceName(e.target.value)}
                    placeholder="Ex: LeFaso.net, AIB, RFI..."
                    className="w-full px-3 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border-none text-stone-900 dark:text-white focus:ring-2 focus:ring-[#EF2B2D]"
                  />
                </div>

                <div>
                  <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                    Origine du flux
                  </label>
                  <select
                    value={qualifyOrigin}
                    onChange={(e) => setQualifyOrigin(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border-none text-stone-900 dark:text-white focus:ring-2 focus:ring-[#EF2B2D]"
                  >
                    <option value="Sources Institutionnelles">Sources Institutionnelles</option>
                    <option value="RSS Presse">RSS Presse</option>
                    <option value="APIs Réseaux">APIs Réseaux</option>
                    <option value="Signalements Citoyens">Signalements Citoyens</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-stone-700 dark:text-stone-300 block mb-1">
                  Lien web d'origine (URL vérifiable) *
                </label>
                <input
                  type="url"
                  required
                  value={qualifySourceUrl}
                  onChange={(e) => setQualifySourceUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border-none text-stone-900 dark:text-white focus:ring-2 focus:ring-[#EF2B2D]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQualifyModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={qualifying}
                  className="px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold transition flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {qualifying ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Qualifier et publier</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

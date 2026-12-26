import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Clock,
  ExternalLink,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  RefreshCw,
  Archive,
  CheckCircle2,
  X,
  Sparkles,
  ChevronRight,
  Radio,
  History,
} from "lucide-react";
import {
  NewsSourcePublicStatus,
  NewsSyncStatus,
  VerificationBadgeLabel,
} from "../types";
import { isLowBandwidthConnection } from "../utils/apiCache";

interface DerniereMinuteViewProps {
  onOpenAlert?: (alert: any) => void;
}

interface SourcesSummary {
  total: number;
  online: number;
  error: number;
  inactive: number;
  disabled: number;
  idle: number;
}

const REGIONS = [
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

export const DerniereMinuteView: React.FC<DerniereMinuteViewProps> = ({ onOpenAlert }) => {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selectedLevel, setSelectedLevel] = useState<string>("TOUS");
  const [selectedRegion, setSelectedRegion] = useState<string>("TOUTES");
  const [viewMode, setViewMode] = useState<"live" | "archives">("live");
  const [archivesCount, setArchivesCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<NewsSyncStatus | null>(null);
  const [syncNotice, setSyncNotice] = useState<{
    type: "success" | "partial" | "error";
    text: string;
  } | null>(null);
  const [consultedItem, setConsultedItem] = useState<any | null>(null);

  const [sourcesList, setSourcesList] = useState<NewsSourcePublicStatus[]>([]);
  const [sourcesSummary, setSourcesSummary] = useState<SourcesSummary | null>(null);
  const [showSourcesModal, setShowSourcesModal] = useState(false);
  const [sourcesModalTab, setSourcesModalTab] = useState<"sources" | "history">("sources");
  const [sourceStatusFilter, setSourceStatusFilter] = useState<"all" | "online" | "error" | "inactive">("all");

  const hasLoadedOnceRef = useRef(false);
  const syncNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showTimedNotice = useCallback(
    (type: "success" | "partial" | "error", text: string) => {
      if (syncNoticeTimerRef.current) {
        clearTimeout(syncNoticeTimerRef.current);
      }
      setSyncNotice({ type, text });
      syncNoticeTimerRef.current = setTimeout(() => {
        setSyncNotice(null);
      }, 6500);
    },
    []
  );

  const fetchSourcesStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/news/sources/status");
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.sources)) {
        setSourcesList(data.sources);
        if (data.summary) setSourcesSummary(data.summary);
        if (data.syncStatus) setSyncStatus(data.syncStatus);
      }
    } catch {
      // Silencieux en cas de coupure réseau temporaire sur Android/3G
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    if (!hasLoadedOnceRef.current) {
      setIsLoading(true);
    }
    try {
      const params = new URLSearchParams();
      if (viewMode === "archives") params.set("archived", "true");
      if (selectedLevel !== "TOUS") params.set("level", selectedLevel);
      if (selectedRegion !== "TOUTES") params.set("country", selectedRegion);
      const lowBw = isLowBandwidthConnection();
      if (lowBw) params.set("compact", "1");
      params.set("limit", lowBw ? "35" : "60");

      const res = await fetch(`/api/alerts/real?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.alerts)) {
          hasLoadedOnceRef.current = true;
          setAlerts(data.alerts);
          if (typeof data.archivesCount === "number") setArchivesCount(data.archivesCount);
          if (data.syncStatus) setSyncStatus(data.syncStatus);
        }
      }
    } catch (e) {
      console.warn("Failed to load alerts:", e);
    } finally {
      setIsLoading(false);
    }
  }, [viewMode, selectedLevel, selectedRegion]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  useEffect(() => {
    void fetchSourcesStatus();
  }, [fetchSourcesStatus]);

  useEffect(() => {
    const onNewsUpdated = () => {
      if (viewMode === "live") {
        void fetchAlerts();
      }
      void fetchSourcesStatus();
    };
    window.addEventListener("veenem-news-updated", onNewsUpdated);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && viewMode === "live") {
        void fetchAlerts();
        void fetchSourcesStatus();
      }
    }, 60000);
    return () => {
      clearInterval(timer);
      if (syncNoticeTimerRef.current) clearTimeout(syncNoticeTimerRef.current);
      window.removeEventListener("veenem-news-updated", onNewsUpdated);
    };
  }, [fetchAlerts, fetchSourcesStatus, viewMode]);

  const handleManualSync = async () => {
    setIsRefreshing(true);
    setSyncNotice(null);
    try {
      const res = await fetch("/api/news/sync/run", { method: "POST" });
      const data = await res.json().catch(() => null);

      if (data?.status) setSyncStatus(data.status);
      if (Array.isArray(data?.sources)) setSourcesList(data.sources);
      if (data?.sourcesSummary) setSourcesSummary(data.sourcesSummary);

      if (!res.ok || !data?.success) {
        showTimedNotice(
          "error",
          data?.message || data?.error || "Échec de synchronisation : aucune source distante n'a répondu."
        );
      } else {
        const failedCount = data.status?.lastRunStats?.feedsFailed || 0;
        const inactiveCount = data.status?.lastRunStats?.feedsInactive || 0;
        if (failedCount > 0 || inactiveCount > 0) {
          showTimedNotice(
            "partial",
            data.message || `Synchronisation partielle (${failedCount} source(s) en erreur).`
          );
        } else {
          showTimedNotice(
            "success",
            data.message || "Synchronisation des sources réussie."
          );
        }
      }
    } catch {
      showTimedNotice("error", "Erreur réseau lors de la tentative de synchronisation.");
    } finally {
      setIsRefreshing(false);
      await Promise.all([fetchAlerts(), fetchSourcesStatus()]);
    }
  };

  const getLevelStyle = (level: string) => {
    switch (level) {
      case "DERNIERE_MINUTE":
        return {
          badge: "bg-red-600 text-white font-black",
          label: "DERNIÈRE MINUTE",
          border: "border-red-500/50 ring-1 ring-red-500/20",
        };
      case "URGENT":
        return {
          badge: "bg-[#EF2B2D] text-white font-bold",
          label: "URGENT",
          border: "border-[#EF2B2D]/40",
        };
      case "IMPORTANT":
        return {
          badge: "bg-amber-400 text-stone-950 font-bold",
          label: "IMPORTANT",
          border: "border-amber-300/40",
        };
      default:
        return {
          badge: "bg-stone-200 text-stone-800 font-medium",
          label: "NORMAL",
          border: "border-stone-200",
        };
    }
  };

  const getVerificationBadgeStyle = (badge?: VerificationBadgeLabel, status?: string) => {
    const resolved: VerificationBadgeLabel =
      badge ||
      (status === "disputed"
        ? "INFOX OU FAUX"
        : status === "verified"
        ? "VÉRIFIÉ"
        : "EN COURS DE VÉRIFICATION");

    if (resolved === "VÉRIFIÉ") {
      return {
        label: "[VÉRIFIÉ]",
        classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: CheckCircle2,
      };
    }
    if (resolved === "NON CONFIRMÉ") {
      return {
        label: "[NON CONFIRMÉ]",
        classes: "bg-stone-100 text-stone-700 border-stone-300",
        icon: AlertTriangle,
      };
    }
    if (resolved === "INFOX OU FAUX") {
      return {
        label: "[INFOX OU FAUX]",
        classes: "bg-red-50 text-red-700 border-red-200",
        icon: ShieldAlert,
      };
    }
    return {
      label: "[EN COURS DE VÉRIFICATION]",
      classes: "bg-amber-50 text-amber-800 border-amber-200",
      icon: AlertTriangle,
    };
  };

  const formatDateAndTime = (iso: string) => {
    const dateObj = new Date(iso);
    if (isNaN(dateObj.getTime())) {
      return { formattedDate: "Date non précisée", formattedTime: "" };
    }
    return {
      formattedDate: dateObj.toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
      formattedTime: dateObj.toLocaleTimeString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
  };

  const formatShortDateTime = (iso?: string | null) => {
    if (!iso) return "En attente";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "Inconnue";
    return d.toLocaleString("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const lastSyncFormatted = formatShortDateTime(syncStatus?.lastSuccessAt);
  const totalSources = sourcesSummary?.total || syncStatus?.lastRunStats?.feedsTotal || 50;
  const onlineSources =
    sourcesSummary?.online ?? syncStatus?.lastRunStats?.feedsSucceeded ?? 0;
  const errorSources =
    sourcesSummary?.error ?? syncStatus?.lastRunStats?.feedsFailed ?? 0;
  const inactiveSources =
    sourcesSummary?.inactive ?? syncStatus?.lastRunStats?.feedsInactive ?? 0;
  const hasAnySourceIssue = errorSources > 0 || inactiveSources > 0;
  const allSourcesFailed =
    (syncStatus?.lastRunStats?.feedsTotal || 0) > 0 &&
    (syncStatus?.lastRunStats?.feedsSucceeded || 0) === 0;

  const filteredSources = sourcesList.filter((s) => {
    if (sourceStatusFilter === "all") return true;
    return s.status === sourceStatusFilter;
  });

  const errorHistory = syncStatus?.errorHistory || [];
  const syncHistory = syncStatus?.syncHistory || [];

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 w-full animate-in fade-in duration-200">
      {/* Banner */}
      <div className="bg-stone-950 text-white rounded-2xl sm:rounded-3xl p-4 sm:p-7 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="h-1.5 absolute top-0 left-0 right-0 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-[#EF2B2D] shrink-0" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#FCD116] font-bold">
                Fil Prioritaire · Synchro {syncStatus?.intervalMinutes || 10} min
              </span>
            </div>
            <h1 className="text-xl sm:text-3xl font-black text-white leading-tight">
              Dernière Minute — BlocMonde TV 26
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
              Dépêches urgentes, communiqués officiels et événements régionaux ou mondiaux classés du
              plus récent au plus ancien.
            </p>
          </div>

          <button
            onClick={handleManualSync}
            disabled={isRefreshing}
            className="min-h-[42px] px-4 py-2 bg-stone-900 hover:bg-stone-800 text-stone-100 border border-stone-700 rounded-xl transition cursor-pointer self-stretch sm:self-auto flex items-center justify-center gap-2 text-xs font-bold disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 text-[#FCD116] ${isRefreshing ? "animate-spin" : ""}`} />
            <span>{isRefreshing ? "Synchronisation..." : "Actualiser"}</span>
          </button>
        </div>

        <div className="mt-4 pt-3 border-t border-stone-800 flex flex-wrap items-center justify-between gap-2.5 text-[11px] font-mono">
          <div className="flex items-center gap-2 flex-wrap text-stone-300 min-w-0">
            <span>
              Dernière synchro : <strong className="text-white">{lastSyncFormatted}</strong>
            </span>

            <button
              type="button"
              onClick={() => {
                setSourcesModalTab("sources");
                setShowSourcesModal(true);
                void fetchSourcesStatus();
              }}
              className={`min-h-[30px] px-2.5 py-1 rounded-lg border inline-flex items-center gap-1.5 font-bold transition cursor-pointer ${
                allSourcesFailed
                  ? "bg-red-950/70 border-red-700/60 text-red-200 hover:bg-red-900/70"
                  : hasAnySourceIssue
                  ? "bg-amber-950/60 border-amber-700/50 text-amber-200 hover:bg-amber-900/60"
                  : "bg-stone-900 border-stone-700 text-emerald-300 hover:bg-stone-800"
              }`}
            >
              <Radio className="w-3 h-3 shrink-0" />
              <span>
                Sources : {onlineSources}/{totalSources}
                {errorSources > 0 ? ` · ${errorSources} err.` : ""}
                {inactiveSources > 0 ? ` · ${inactiveSources} inact.` : ""}
              </span>
            </button>

            {syncStatus?.lastError && (
              <button
                type="button"
                onClick={() => {
                  setSourcesModalTab("history");
                  setShowSourcesModal(true);
                  void fetchSourcesStatus();
                }}
                className={`px-2 py-0.5 rounded-md border text-left cursor-pointer transition ${
                  allSourcesFailed
                    ? "text-red-200 bg-red-950/70 border-red-700/60 hover:bg-red-900/70"
                    : "text-amber-300 bg-amber-950/60 border-amber-700/50 hover:bg-amber-900/60"
                }`}
              >
                ⚠ {syncStatus.lastError}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1 bg-stone-900 p-1 rounded-xl border border-stone-800">
            <button
              onClick={() => setViewMode("live")}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                viewMode === "live" ? "bg-[#EF2B2D] text-white" : "text-stone-400 hover:text-white"
              }`}
            >
              En direct
            </button>
            <button
              onClick={() => setViewMode("archives")}
              className={`min-h-[34px] px-3 py-1 rounded-lg text-[11px] font-bold transition flex items-center gap-1 cursor-pointer ${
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
          <div
            className={`mt-3 px-3 py-2 rounded-xl bg-stone-900 border text-xs flex items-center gap-2 ${
              syncNotice.type === "error"
                ? "border-red-700/60 text-red-300"
                : syncNotice.type === "partial"
                ? "border-amber-700/60 text-amber-300"
                : "border-emerald-700/50 text-emerald-300"
            }`}
          >
            {syncNotice.type === "error" ? (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            ) : syncNotice.type === "partial" ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="break-words">{syncNotice.text}</span>
          </div>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
          {["TOUS", "DERNIERE_MINUTE", "URGENT", "IMPORTANT", "NORMAL"].map((lvl) => (
            <button
              key={lvl}
              onClick={() => setSelectedLevel(lvl)}
              className={`min-h-[40px] px-3.5 py-2 rounded-xl font-bold whitespace-nowrap transition cursor-pointer shrink-0 ${
                selectedLevel === lvl
                  ? "bg-[#EF2B2D] text-white shadow-xs"
                  : "bg-white text-stone-700 hover:bg-stone-100 border border-stone-200"
              }`}
            >
              {lvl === "DERNIERE_MINUTE" ? "Dernière Minute" : lvl}
            </button>
          ))}
        </div>

        <select
          aria-label="Filtrer par région"
          value={selectedRegion}
          onChange={(e) => setSelectedRegion(e.target.value)}
          className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold bg-white border border-stone-200 text-stone-800 cursor-pointer w-full sm:w-auto"
        >
          {REGIONS.map((r) => (
            <option key={r} value={r}>
              {r === "TOUTES" ? "Toutes régions" : r}
            </option>
          ))}
        </select>
      </div>

      {/* List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="text-center py-12 text-stone-400 text-xs font-mono">
            Chargement des dépêches en direct...
          </div>
        ) : alerts.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 border border-stone-200 text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-emerald-600 mx-auto" />
            <h3 className="font-black text-stone-800 text-sm">Aucune dépêche pour ce filtre</h3>
            <p className="text-xs text-stone-500">
              Changez de filtre ou consultez les archives pour retrouver les dépêches antérieures.
            </p>
          </div>
        ) : (
          alerts.map((item) => {
            const style = getLevelStyle(item.level);
            const verif = getVerificationBadgeStyle(item.verification_badge, item.verification_status);
            const VerifIcon = verif.icon;
            const { formattedDate, formattedTime } = formatDateAndTime(item.published_at);

            return (
              <article
                key={item.id}
                className={`bg-white rounded-2xl p-4 sm:p-5 border shadow-2xs space-y-3 transition ${style.border}`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap text-[11px]">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] uppercase ${style.badge}`}>
                      {style.label}
                    </span>
                    <span className="text-stone-500 font-mono flex items-center gap-1">
                      <Clock className="w-3 h-3 text-stone-400 shrink-0" />
                      <span>
                        {formattedDate}
                        {formattedTime ? ` à ${formattedTime}` : ""}
                      </span>
                    </span>
                    <span className="text-stone-300">·</span>
                    <span className="text-[11px] text-stone-600 font-bold uppercase font-mono">
                      {item.country} · {item.category}
                    </span>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded-lg font-black border ${verif.classes}`}
                  >
                    <VerifIcon className="w-3 h-3 shrink-0" />
                    <span>{verif.label}</span>
                  </span>
                </div>

                <div className="space-y-1">
                  <h3 className="font-black text-stone-900 text-base sm:text-lg leading-snug break-words">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed break-words">
                    {item.summary}
                  </p>
                  {item.verification_reason && (
                    <p className="text-[11px] font-mono text-stone-400 italic">
                      {item.verification_reason}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="text-[11px] text-stone-500 flex items-center gap-1 flex-wrap min-w-0">
                    <span className="font-bold text-stone-700">Source :</span>
                    <span className="text-stone-700 truncate">{item.source_name || "Source identifiée"}</span>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setConsultedItem(item)}
                      className="min-h-[40px] px-3.5 py-2 bg-[#EF2B2D] hover:bg-red-700 text-white rounded-xl font-bold text-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer flex-1 sm:flex-initial"
                    >
                      <span>Consulter</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {(item.source_url || item.article_url) && (
                      <a
                        href={item.source_url || item.article_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl font-bold text-xs transition inline-flex items-center justify-center gap-1"
                      >
                        <span>Source originale</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Sources Status & Error History Transparency Modal */}
      {showSourcesModal && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSourcesModal(false)}
        >
          <div
            role="dialog"
            aria-label="Transparence des sources et historique des erreurs"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-3xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 animate-in fade-in slide-in-from-bottom-4 duration-200"
          >
            <div className="h-1.5 w-full flex shrink-0">
              <div className="h-full w-1/2 bg-[#EF2B2D]" />
              <div className="h-full w-1/2 bg-[#009E49]" />
            </div>

            <div className="px-4 sm:px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-3 bg-stone-50">
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-stone-900">
                  État réel des sources ({totalSources} configurées)
                </h2>
                <p className="text-[11px] font-mono text-stone-500 mt-0.5">
                  En ligne : {onlineSources} · Erreur : {errorSources} · Inactives : {inactiveSources} · Prochaine synchro :{" "}
                  {formatShortDateTime(syncStatus?.nextScheduledSyncAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSourcesModal(false)}
                aria-label="Fermer"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-200/70 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 sm:px-6 pt-3 pb-2 border-b border-stone-200 flex items-center justify-between gap-2 flex-wrap bg-white">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSourcesModalTab("sources")}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    sourcesModalTab === "sources"
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Sources ({sourcesList.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSourcesModalTab("history")}
                  className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition ${
                    sourcesModalTab === "history"
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Historique des erreurs ({errorHistory.length})</span>
                </button>
              </div>

              {sourcesModalTab === "sources" && (
                <div className="flex items-center gap-1 text-[11px] flex-wrap">
                  {(
                    [
                      { id: "all", label: `Toutes (${sourcesList.length})` },
                      { id: "online", label: `En ligne (${onlineSources})` },
                      { id: "error", label: `Erreurs (${errorSources})` },
                      { id: "inactive", label: `Inactives (${inactiveSources})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSourceStatusFilter(tab.id)}
                      className={`min-h-[32px] px-2.5 py-1 rounded-lg font-bold cursor-pointer transition ${
                        sourceStatusFilter === tab.id
                          ? "bg-[#EF2B2D] text-white"
                          : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto overscroll-y-contain space-y-2.5 flex-1 bg-stone-50/50">
              {sourcesModalTab === "sources" ? (
                filteredSources.length === 0 ? (
                  <div className="text-center py-8 text-xs text-stone-500 font-mono">
                    Aucune source dans cette catégorie.
                  </div>
                ) : (
                  filteredSources.map((src) => {
                    const statusBadge =
                      src.status === "online"
                        ? { label: "En ligne", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" }
                        : src.status === "inactive"
                        ? { label: "Inactif", cls: "bg-amber-50 text-amber-800 border-amber-200" }
                        : src.status === "error"
                        ? { label: "Erreur", cls: "bg-red-50 text-red-700 border-red-200" }
                        : src.status === "disabled"
                        ? { label: "Désactivée", cls: "bg-stone-100 text-stone-600 border-stone-300" }
                        : { label: "En attente", cls: "bg-stone-100 text-stone-600 border-stone-200" };

                    return (
                      <div
                        key={src.id}
                        className="bg-white rounded-xl p-3 border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-xs text-stone-900 break-words">
                              {src.name}
                            </span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                              {src.region}
                            </span>
                            {src.sourceLevel === 1 && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                                OFFICIEL
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-stone-500 flex items-center gap-2 flex-wrap">
                            <span>{src.itemsFetched} article(s)</span>
                            <span>·</span>
                            <span>{src.latencyMs} ms</span>
                            {src.lastCheckedAt && (
                              <>
                                <span>·</span>
                                <span>Vérifiée : {formatShortDateTime(src.lastCheckedAt)}</span>
                              </>
                            )}
                          </div>
                          {(src.inactiveReason || src.lastError) && (
                            <p className="text-[11px] text-red-600 font-mono break-words">
                              {src.inactiveReason || src.lastError}
                            </p>
                          )}
                        </div>

                        <span
                          className={`self-start sm:self-center shrink-0 text-[10px] font-black px-2.5 py-1 rounded-lg border ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>
                    );
                  })
                )
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <h3 className="text-xs font-black uppercase tracking-wide text-stone-700">
                      Erreurs de sources enregistrées ({errorHistory.length})
                    </h3>
                    {errorHistory.length === 0 ? (
                      <div className="bg-white rounded-xl p-4 border border-stone-200 text-xs text-emerald-700 font-medium flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>Aucune erreur récente enregistrée sur les 50 flux.</span>
                      </div>
                    ) : (
                      errorHistory.map((err, idx) => (
                        <div
                          key={`${err.sourceId}-${err.timestamp}-${idx}`}
                          className="bg-white rounded-xl p-3 border border-red-200/70 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-bold text-stone-900">
                              {err.sourceName}
                            </span>
                            <span className="text-[10px] font-mono text-stone-500">
                              {formatShortDateTime(err.timestamp)}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-red-700 break-words">
                            {err.error} (échecs consécutifs : {err.consecutiveErrors})
                          </p>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="space-y-2">
                    <h3 className="text-xs font-black uppercase tracking-wide text-stone-700">
                      Historique des cycles de synchronisation ({syncHistory.length})
                    </h3>
                    {syncHistory.map((run, idx) => (
                      <div
                        key={`${run.timestamp}-${idx}`}
                        className="bg-white rounded-xl p-3 border border-stone-200 space-y-1 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-stone-900">
                            Cycle {run.trigger === "manual" ? "manuel" : run.trigger === "startup" ? "démarrage" : "automatique"} ·{" "}
                            {run.feedsSucceeded}/{run.feedsTotal} sources OK
                          </span>
                          <span className="text-[10px] font-mono text-stone-500">
                            {formatShortDateTime(run.timestamp)} · {run.durationMs} ms
                          </span>
                        </div>
                        <p className="text-[11px] font-mono text-stone-600">
                          {run.itemsFetched} récupérés · {run.itemsAdded} ajoutés · {run.itemsArchived} archivés
                          {run.errorMessage ? ` · ⚠ ${run.errorMessage}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* In-app Consultation Modal */}
      {consultedItem && (() => {
        const verif = getVerificationBadgeStyle(
          consultedItem.verification_badge,
          consultedItem.verification_status
        );
        const { formattedDate, formattedTime } = formatDateAndTime(consultedItem.published_at);
        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setConsultedItem(null)}
          >
            <div
              role="dialog"
              aria-label="Consultation dépêche"
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 animate-in fade-in slide-in-from-bottom-4 duration-200"
            >
              <div className="h-1.5 w-full flex shrink-0">
                <div className="h-full w-1/2 bg-[#EF2B2D]" />
                <div className="h-full w-1/2 bg-[#009E49]" />
              </div>

              <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 bg-stone-50">
                <div className="min-w-0">
                  <span className="text-[11px] font-black font-mono uppercase text-[#EF2B2D]">
                    {getLevelStyle(consultedItem.level).label} · {verif.label}
                  </span>
                  <p className="text-xs text-stone-500 font-mono mt-0.5">
                    {formattedDate}
                    {formattedTime ? ` à ${formattedTime}` : ""} · {consultedItem.source_name}
                  </p>
                </div>
                <button
                  onClick={() => setConsultedItem(null)}
                  aria-label="Fermer"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-200/70 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto overscroll-y-contain space-y-4">
                <h3 className="text-base sm:text-lg font-black text-stone-900 leading-snug">
                  {consultedItem.title}
                </h3>
                <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                  {consultedItem.summary}
                </p>

                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600 space-y-1.5">
                  <div>
                    <strong className="text-stone-900">Source :</strong> {consultedItem.source_name}
                  </div>
                  <div>
                    <strong className="text-stone-900">Zone / Thème :</strong> {consultedItem.country} ·{" "}
                    {consultedItem.category}
                  </div>
                  <div>
                    <strong className="text-stone-900">Vérification :</strong> {verif.label}
                  </div>
                  {consultedItem.verification_reason && (
                    <div className="text-[11px] text-stone-500 italic">
                      {consultedItem.verification_reason}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 border-t border-stone-200 bg-stone-50 flex flex-wrap items-center gap-2 justify-end">
                {onOpenAlert && (
                  <button
                    onClick={() => {
                      const target = consultedItem;
                      setConsultedItem(null);
                      onOpenAlert(target);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#EF2B2D]" />
                    <span>Analyser avec VEENEM</span>
                  </button>
                )}

                {(consultedItem.source_url || consultedItem.article_url) && (
                  <a
                    href={consultedItem.source_url || consultedItem.article_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <span>Lire la source</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

import React, { useState, useEffect, useCallback, useMemo } from "react";
import {
  Clock,
  ExternalLink,
  Check,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  RefreshCw,
  WifiOff,
  X,
  Sparkles,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import {
  sanitizeTitleForDisplay,
  sanitizeSummaryForDisplay,
  sanitizeText,
} from "../utils/contentSanitizer";
import { NewsSyncStatus, VerificationBadgeLabel } from "../types";
import { invalidateApiCache } from "../utils/apiCache";

interface AlertRecord {
  id: string;
  user_id: string;
  alert_id: string;
  title: string;
  summary: string;
  level: "NORMAL" | "IMPORTANT" | "URGENT" | "DERNIERE_MINUTE";
  country?: string;
  category?: string;
  source_name: string;
  source_url: string;
  article_url?: string;
  verification_badge?: VerificationBadgeLabel;
  verification_reason?: string;
  corroboration_count?: number;
  sent_at: string;
  opened_at?: string;
  status: "pending" | "sent" | "opened" | "reminded" | "expired";
}

interface CategoryCounts {
  TOUS: number;
  DERNIERE_MINUTE: number;
  URGENT: number;
  IMPORTANT: number;
  NORMAL: number;
  unread: number;
}

interface UserAlertsViewProps {
  onOpenArticle?: (alertId: string) => void;
}

function formatExactAndRelativeTime(isoString: string): string {
  try {
    const timestamp = new Date(isoString).getTime();
    if (isNaN(timestamp)) return "Date non précisée";
    const diffMs = Date.now() - timestamp;
    const diffMinutes = Math.floor(diffMs / (60 * 1000));
    const diffHours = Math.floor(diffMs / (3600 * 1000));

    const exact = new Date(isoString).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

    if (diffMinutes >= 0 && diffMinutes < 60) {
      return `Il y a ${Math.max(1, diffMinutes)} min (${exact})`;
    }
    if (diffHours >= 1 && diffHours < 24) {
      return `Il y a ${diffHours} h (${exact})`;
    }
    return exact;
  } catch {
    return "Date non précisée";
  }
}

export const UserAlertsView: React.FC<UserAlertsViewProps> = ({ onOpenArticle }) => {
  const { user } = useAuth();
  const [alerts, setAlerts] = useState<AlertRecord[]>([]);
  const [counts, setCounts] = useState<CategoryCounts>({
    TOUS: 0,
    DERNIERE_MINUTE: 0,
    URGENT: 0,
    IMPORTANT: 0,
    NORMAL: 0,
    unread: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncStatus, setSyncStatus] = useState<NewsSyncStatus | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);
  const [selectedLevel, setSelectedLevel] = useState<string>("TOUS");
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [consultedAlert, setConsultedAlert] = useState<AlertRecord | null>(null);

  const userId = user?.uid || "anonymous_user";

  const fetchAlerts = useCallback(
    async (isManualRefresh = false) => {
      if (isManualRefresh) {
        setIsRefreshing(true);
      }
      setNetworkError(null);
      try {
        if (isManualRefresh) {
          await fetch("/api/news/sync/run", { method: "POST" });
        }

        const res = await fetch(`/api/user/alerts?userId=${encodeURIComponent(userId)}`, {
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success && Array.isArray(data.records)) {
            const uniqueRecords: AlertRecord[] = [];
            const seen = new Set<string>();

            for (const r of data.records) {
              const key = r.alert_id || r.id;
              if (!seen.has(key)) {
                seen.add(key);
                uniqueRecords.push(r);
              }
            }

            setAlerts(uniqueRecords);
            if (data.syncStatus) setSyncStatus(data.syncStatus);

            if (data.counts) {
              setCounts(data.counts);
            } else {
              setCounts({
                TOUS: uniqueRecords.length,
                DERNIERE_MINUTE: uniqueRecords.filter((a) => a.level === "DERNIERE_MINUTE").length,
                URGENT: uniqueRecords.filter((a) => a.level === "URGENT").length,
                IMPORTANT: uniqueRecords.filter((a) => a.level === "IMPORTANT").length,
                NORMAL: uniqueRecords.filter((a) => a.level === "NORMAL").length,
                unread: uniqueRecords.filter((a) => !a.opened_at && a.status !== "opened").length,
              });
            }

            const syncIso = data.syncStatus?.lastSuccessAt || data.lastUpdated;
            setLastSyncTime(
              syncIso
                ? new Date(syncIso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
                : new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
            );
          }
        } else {
          setNetworkError("Impossible de synchroniser les dernières alertes.");
        }
      } catch {
        setNetworkError("Connexion au flux en direct temporairement inaccessible.");
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [userId]
  );

  useEffect(() => {
    fetchAlerts(false);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchAlerts(false);
      }
    }, 60000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchAlerts(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [fetchAlerts]);

  const handleMarkAsRead = async (alertId: string) => {
    try {
      await fetch(`/api/user/alerts/${encodeURIComponent(alertId)}/mark-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      setAlerts((prev) =>
        prev.map((a) =>
          a.alert_id === alertId ? { ...a, opened_at: new Date().toISOString(), status: "opened" } : a
        )
      );
      setCounts((prev) => ({
        ...prev,
        unread: Math.max(0, prev.unread - 1),
      }));
      invalidateApiCache("/api/user/notifications");
      window.dispatchEvent(new CustomEvent("veenem-notifications-updated"));
    } catch {}
  };

  const handleMarkAllAsRead = async () => {
    try {
      await fetch(`/api/user/alerts/mark-all-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      const now = new Date().toISOString();
      setAlerts((prev) => prev.map((a) => ({ ...a, opened_at: now, status: "opened" })));
      setCounts((prev) => ({ ...prev, unread: 0 }));
      invalidateApiCache("/api/user/notifications");
      window.dispatchEvent(new CustomEvent("veenem-notifications-updated", { detail: { unreadCount: 0 } }));
    } catch {}
  };

  const handleConsultAlert = (alert: AlertRecord) => {
    const isAlreadyRead = Boolean(alert.opened_at || alert.status === "opened");
    if (!isAlreadyRead) {
      handleMarkAsRead(alert.alert_id);
    }
    setConsultedAlert(alert);
  };

  const filteredAlerts = useMemo(() => {
    if (selectedLevel === "TOUS") return alerts;
    return alerts.filter((a) => a.level === selectedLevel);
  }, [alerts, selectedLevel]);

  const getLevelBadge = (level: string) => {
    switch (level) {
      case "DERNIERE_MINUTE":
        return {
          bg: "bg-red-600 text-white shadow-xs",
          label: "DERNIÈRE MINUTE",
        };
      case "URGENT":
        return {
          bg: "bg-[#EF2B2D] text-white",
          label: "URGENT",
        };
      case "IMPORTANT":
        return {
          bg: "bg-amber-500 text-stone-950 font-black",
          label: "IMPORTANT",
        };
      default:
        return {
          bg: "bg-stone-200 text-stone-800",
          label: "NORMAL",
        };
    }
  };

  const getVerifBadge = (badge?: VerificationBadgeLabel) => {
    if (badge === "VÉRIFIÉ") {
      return {
        label: "[VÉRIFIÉ]",
        classes: "bg-emerald-50 text-emerald-700 border-emerald-200",
        icon: CheckCircle2,
      };
    }
    if (badge === "INFOX OU FAUX") {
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

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-5 w-full animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-stone-950 text-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="w-2 h-2 rounded-full bg-[#009E49] shrink-0" />
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#FCD116] font-bold">
                SYNCHRO ({syncStatus?.intervalMinutes || 10} MIN)
              </span>
              {lastSyncTime && (
                <span className="text-[11px] font-mono text-stone-300">
                  · Dernière synchro : {lastSyncTime}
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-3xl font-black text-white leading-tight">
              Mes Alertes & Flashs Info
            </h1>
            <p className="text-xs sm:text-sm text-stone-300">
              Flux continu d'informations réelles collectées et recoupées par VEENEM — BlocMonde TV 26.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {counts.unread > 0 && (
              <button
                onClick={handleMarkAllAsRead}
                className="min-h-[42px] px-3.5 py-2 bg-stone-900 hover:bg-stone-800 text-stone-200 border border-stone-700 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-2xs"
              >
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Tout marquer lu ({counts.unread})</span>
              </button>
            )}
            <button
              onClick={() => fetchAlerts(true)}
              disabled={isRefreshing}
              className="min-h-[42px] px-3.5 py-2 bg-stone-900 hover:bg-stone-800 text-stone-200 border border-stone-700 rounded-xl transition cursor-pointer flex items-center gap-1.5 text-xs font-bold disabled:opacity-50"
              title="Synchroniser immédiatement les dépêches"
            >
              <RefreshCw className={`w-4 h-4 text-[#FCD116] ${isRefreshing ? "animate-spin" : ""}`} />
              <span>{isRefreshing ? "Actualisation..." : "Actualiser"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Network Alert / Sync Error Banner */}
      {(networkError || syncStatus?.lastError) && (
        <div className="p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl text-xs flex items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-4 h-4 text-amber-700 flex-shrink-0" />
            <span className="break-words">{networkError || syncStatus?.lastError}</span>
          </div>
          <button
            onClick={() => fetchAlerts(true)}
            className="min-h-[36px] px-3 py-1 bg-amber-200/80 hover:bg-amber-300 rounded-lg text-amber-950 font-bold text-[11px] transition cursor-pointer shrink-0"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* Dynamic Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
        {[
          { key: "TOUS", label: "TOUS", count: counts.TOUS },
          { key: "DERNIERE_MINUTE", label: "DERNIÈRE MINUTE", count: counts.DERNIERE_MINUTE },
          { key: "URGENT", label: "URGENT", count: counts.URGENT },
          { key: "IMPORTANT", label: "IMPORTANT", count: counts.IMPORTANT },
          { key: "NORMAL", label: "NORMAL", count: counts.NORMAL },
        ].map((tab) => (
          <button
            key={tab.key}
            onClick={() => setSelectedLevel(tab.key)}
            className={`min-h-[40px] px-3 py-1.5 rounded-xl font-bold whitespace-nowrap transition cursor-pointer flex items-center gap-1.5 shrink-0 ${
              selectedLevel === tab.key
                ? "bg-[#EF2B2D] text-white shadow-xs"
                : "bg-white text-stone-700 hover:bg-stone-100 border border-stone-200"
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`text-[10px] px-1.5 py-0.5 rounded-md font-mono ${
                selectedLevel === tab.key ? "bg-white/20 text-white" : "bg-stone-100 text-stone-600"
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Alerts List */}
      <div className="space-y-3">
        {isLoading ? (
          <div className="bg-white rounded-2xl p-12 border border-stone-200 text-center space-y-3">
            <RefreshCw className="w-8 h-8 text-[#009E49] animate-spin mx-auto" />
            <div className="text-sm font-black text-stone-800">
              Récupération des dépêches en temps réel...
            </div>
            <p className="text-xs text-stone-500">
              VEENEM interroge les sources connectées et agences de presse.
            </p>
          </div>
        ) : filteredAlerts.length === 0 ? (
          <div className="bg-white rounded-2xl p-8 border border-stone-200 text-center space-y-2">
            <ShieldCheck className="w-10 h-10 text-emerald-600 mx-auto" />
            <h3 className="font-black text-stone-800 text-sm">Aucune dépêche dans cette catégorie</h3>
            <p className="text-xs text-stone-500">
              Les nouvelles alertes apparaîtront automatiquement dès leur publication.
            </p>
            <button
              onClick={() => fetchAlerts(true)}
              className="min-h-[42px] mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold rounded-xl transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#FCD116]" />
              <span>Synchroniser maintenant</span>
            </button>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const badge = getLevelBadge(alert.level);
            const verif = getVerifBadge(alert.verification_badge);
            const VerifIcon = verif.icon;
            const isRead = Boolean(alert.opened_at || alert.status === "opened");
            const timeLabel = formatExactAndRelativeTime(alert.sent_at);

            return (
              <article
                key={alert.id || alert.alert_id}
                className={`bg-white rounded-2xl p-4 sm:p-5 border transition shadow-2xs space-y-3 ${
                  isRead ? "border-stone-200 opacity-95" : "border-[#EF2B2D]/40 ring-1 ring-[#EF2B2D]/20"
                }`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${badge.bg}`}>
                      {badge.label}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black border ${verif.classes}`}
                    >
                      <VerifIcon className="w-3 h-3 shrink-0" />
                      <span>{verif.label}</span>
                    </span>
                    <span className="text-[11px] text-stone-500 flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{timeLabel}</span>
                    </span>
                    {isRead ? (
                      <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        <span>Lu</span>
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#EF2B2D] font-black uppercase font-mono">
                        · Nouveau
                      </span>
                    )}
                  </div>

                  {!isRead && (
                    <button
                      onClick={() => handleMarkAsRead(alert.alert_id)}
                      className="min-h-[34px] px-3 py-1 text-[11px] text-stone-700 hover:text-stone-950 bg-stone-100 hover:bg-stone-200 rounded-lg font-bold transition cursor-pointer"
                    >
                      Marquer lu
                    </button>
                  )}
                </div>

                <div className="space-y-1">
                  <h3 className="font-black text-stone-900 text-sm sm:text-base leading-snug break-words">
                    {sanitizeTitleForDisplay(alert.title)}
                  </h3>
                  <p className="text-xs text-stone-600 leading-relaxed break-words">
                    {sanitizeSummaryForDisplay(alert.summary, alert.title)}
                  </p>
                  {alert.verification_reason && (
                    <p className="text-[11px] font-mono text-stone-400 italic">
                      {alert.verification_reason}
                    </p>
                  )}
                </div>

                <div className="pt-2.5 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                  <div className="text-[11px] text-stone-500 flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="font-bold text-stone-700">Source :</span>
                    <span className="text-stone-700 font-medium truncate max-w-[210px]">
                      {sanitizeText(alert.source_name) || "Source identifiée"}
                    </span>
                    {alert.country && (
                      <>
                        <span className="text-stone-300">·</span>
                        <span className="text-stone-600 text-[10px] font-mono font-bold">
                          {alert.country}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      onClick={() => handleConsultAlert(alert)}
                      className="min-h-[40px] px-3.5 py-2 bg-[#EF2B2D] hover:bg-red-700 text-white rounded-xl font-bold text-xs transition cursor-pointer flex items-center justify-center gap-1.5 flex-1 sm:flex-initial"
                      title="Consulter l'alerte complète"
                    >
                      <span>Consulter</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>

                    {(alert.source_url || alert.article_url) && (
                      <a
                        href={alert.source_url || alert.article_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleMarkAsRead(alert.alert_id)}
                        className="min-h-[40px] px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                        title="Ouvrir la source originale"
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

      {/* Modal de consultation complète */}
      {consultedAlert && (() => {
        const verif = getVerifBadge(consultedAlert.verification_badge);
        const timeLabel = formatExactAndRelativeTime(consultedAlert.sent_at);
        const targetUrl = consultedAlert.article_url || consultedAlert.source_url;
        return (
          <div
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setConsultedAlert(null)}
          >
            <div
              role="dialog"
              aria-label="Détail de l'alerte"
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
                    {getLevelBadge(consultedAlert.level).label} · {verif.label}
                  </span>
                  <p className="text-xs text-stone-500 font-mono mt-0.5">
                    {timeLabel} · {sanitizeText(consultedAlert.source_name) || "Source identifiée"}
                  </p>
                </div>
                <button
                  onClick={() => setConsultedAlert(null)}
                  aria-label="Fermer"
                  className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-200/70 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 overflow-y-auto overscroll-y-contain space-y-4">
                <h3 className="text-base sm:text-lg font-black text-stone-900 leading-snug">
                  {sanitizeTitleForDisplay(consultedAlert.title)}
                </h3>
                <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                  {sanitizeSummaryForDisplay(consultedAlert.summary, consultedAlert.title)}
                </p>

                <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600 space-y-1.5">
                  <div>
                    <strong className="text-stone-900">Source :</strong>{" "}
                    {sanitizeText(consultedAlert.source_name) || "Source identifiée"}
                  </div>
                  {consultedAlert.country && (
                    <div>
                      <strong className="text-stone-900">Zone :</strong> {consultedAlert.country}
                    </div>
                  )}
                  <div>
                    <strong className="text-stone-900">Statut :</strong> {verif.label}
                  </div>
                  {consultedAlert.verification_reason && (
                    <div className="text-[11px] text-stone-500 italic">
                      {consultedAlert.verification_reason}
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 border-t border-stone-200 bg-stone-50 flex flex-wrap items-center gap-2 justify-end">
                {onOpenArticle && (
                  <button
                    onClick={() => {
                      const alertId = consultedAlert.alert_id;
                      setConsultedAlert(null);
                      onOpenArticle(alertId);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#EF2B2D]" />
                    <span>Analyser avec VEENEM</span>
                  </button>
                )}

                {targetUrl && (
                  <a
                    href={targetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <span>Ouvrir la source</span>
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

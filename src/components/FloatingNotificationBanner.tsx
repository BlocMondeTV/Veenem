import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Bell,
  X,
  ExternalLink,
  ChevronRight,
  Volume2,
  VolumeX,
  Clock,
} from "lucide-react";
import { BroadcastAlert } from "../types";
import { NotificationHelper } from "../utils/notifications";
import { cachedFetchJson, invalidateApiCache } from "../utils/apiCache";

interface FloatingNotificationBannerProps {
  onNavigateTab?: (tab: string) => void;
  hideFloatingBell?: boolean;
}

const AUTO_DISMISS_MS = 10000;
const EXIT_ANIMATION_MS = 280;

function getAlertPriorityWeight(alert: BroadcastAlert): number {
  switch (alert.type) {
    case "breaking":
      return 4;
    case "urgent":
      return 3;
    case "info":
      return 2;
    case "event":
    default:
      return 1;
  }
}

function getCreatedAtMs(alert: BroadcastAlert): number {
  const ts = new Date(alert.createdAt).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

export const FloatingNotificationBanner: React.FC<FloatingNotificationBannerProps> = ({
  onNavigateTab,
  hideFloatingBell = false,
}) => {
  const [alerts, setAlerts] = useState<BroadcastAlert[]>([]);
  const [currentAlert, setCurrentAlert] = useState<BroadcastAlert | null>(null);
  const [alertSeq, setAlertSeq] = useState<number>(0);
  const [remainingMs, setRemainingMs] = useState<number>(AUTO_DISMISS_MS);
  const [isClosing, setIsClosing] = useState<boolean>(false);

  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const stored = localStorage.getItem("bmt26_dismissed_alerts");
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem("bmt26_alert_sound") !== "false";
  });
  const [showDrawer, setShowDrawer] = useState(false);

  const dismissedIdsRef = useRef<string[]>(dismissedIds);
  const currentAlertRef = useRef<BroadcastAlert | null>(currentAlert);
  const isClosingRef = useRef<boolean>(isClosing);
  const previousAlertIdRef = useRef<string | null>(null);
  const exitTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    dismissedIdsRef.current = dismissedIds;
  }, [dismissedIds]);

  useEffect(() => {
    currentAlertRef.current = currentAlert;
  }, [currentAlert]);

  useEffect(() => {
    isClosingRef.current = isClosing;
  }, [isClosing]);

  const markAlertClosedInPopup = useCallback((id: string) => {
    if (dismissedIdsRef.current.includes(id)) return;
    const updated = [...dismissedIdsRef.current, id];
    dismissedIdsRef.current = updated;
    setDismissedIds(updated);
    try {
      localStorage.setItem("bmt26_dismissed_alerts", JSON.stringify(updated));
    } catch {}
  }, []);

  const closePopupSmoothly = useCallback(
    (id: string) => {
      markAlertClosedInPopup(id);

      // Si une autre alerte prioritaire a déjà remplacé celle-ci, ne pas fermer la nouvelle
      if (currentAlertRef.current?.id !== id) return;

      setIsClosing(true);
      isClosingRef.current = true;

      if (exitTimeoutRef.current !== null) {
        window.clearTimeout(exitTimeoutRef.current);
      }
      exitTimeoutRef.current = window.setTimeout(() => {
        exitTimeoutRef.current = null;
        if (currentAlertRef.current?.id === id) {
          setCurrentAlert(null);
          currentAlertRef.current = null;
          setIsClosing(false);
          isClosingRef.current = false;
        }
      }, EXIT_ANIMATION_MS);
    },
    [markAlertClosedInPopup]
  );

  // Play subtle patriotic alert chime using Web Audio API
  const playAlertChime = useCallback(() => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      // Faso chime chord: F#5 (740Hz) then A5 (880Hz)
      osc.frequency.setValueAtTime(740, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.12);

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.36);
    } catch {
      // AudioContext may be restricted before user gesture
    }
  }, [soundEnabled]);

  const showAlertImmediately = useCallback(
    (alert: BroadcastAlert) => {
      if (exitTimeoutRef.current !== null) {
        window.clearTimeout(exitTimeoutRef.current);
        exitTimeoutRef.current = null;
      }

      const prev = currentAlertRef.current;
      if (prev && prev.id !== alert.id) {
        // Conserver l'alerte précédente dans l'historique et le centre de notifications tout en fermant son popup
        markAlertClosedInPopup(prev.id);
      }

      previousAlertIdRef.current = alert.id;
      currentAlertRef.current = alert;
      isClosingRef.current = false;
      setIsClosing(false);
      setRemainingMs(AUTO_DISMISS_MS);
      setCurrentAlert(alert);
      setAlertSeq((n) => n + 1);
      playAlertChime();

      // Notify via Web Push if authorized
      if (NotificationHelper.isEnabled()) {
        NotificationHelper.sendNotification(
          `📢 ${alert.title} — BlocMonde TV 26`,
          alert.message.slice(0, 120)
        );
      }

      // Register view in background
      fetch(`/api/broadcast/alerts/${alert.id}/view`, { method: "POST" }).catch(() => {});
    },
    [markAlertClosedInPopup, playAlertChime]
  );

  // Pull active alerts from backend with deduplication and priority preemption
  const fetchAlerts = useCallback(
    async (forceRefresh = false) => {
      try {
        if (forceRefresh) {
          invalidateApiCache("/api/broadcast/alerts");
        }
        const data = await cachedFetchJson<{ success: boolean; alerts: BroadcastAlert[] }>(
          "/api/broadcast/alerts",
          { ttlMs: 15000, forceRefresh }
        );
        if (data?.success && Array.isArray(data.alerts)) {
          setAlerts(data.alerts);

          const unseen = data.alerts
            .filter(
              (a: BroadcastAlert) => a.active && !dismissedIdsRef.current.includes(a.id)
            )
            .sort((a, b) => {
              const weightDiff = getAlertPriorityWeight(b) - getAlertPriorityWeight(a);
              if (weightDiff !== 0) return weightDiff;
              return getCreatedAtMs(b) - getCreatedAtMs(a);
            });

          const topCandidate = unseen[0];
          const activeNow = currentAlertRef.current;

          if (topCandidate) {
            if (!activeNow || isClosingRef.current) {
              if (topCandidate.id !== previousAlertIdRef.current || !activeNow) {
                showAlertImmediately(topCandidate);
              }
            } else if (topCandidate.id !== activeNow.id) {
              // Si une nouvelle alerte prioritaire (ou plus récente) arrive, l'afficher immédiatement sans attendre la fin du délai
              const candidateWeight = getAlertPriorityWeight(topCandidate);
              const activeWeight = getAlertPriorityWeight(activeNow);
              const isNewerPriority =
                candidateWeight > activeWeight ||
                (candidateWeight >= 3 && getCreatedAtMs(topCandidate) >= getCreatedAtMs(activeNow)) ||
                getCreatedAtMs(topCandidate) > getCreatedAtMs(activeNow);

              if (isNewerPriority) {
                showAlertImmediately(topCandidate);
              }
            }
          } else if (!activeNow) {
            setCurrentAlert(null);
          }
        }
      } catch {
        // Silent network fallback
      }
    },
    [showAlertImmediately]
  );

  // Déclenchement automatique du compte à rebours de 10 secondes dès l'affichage d'une alerte
  useEffect(() => {
    if (!currentAlert) return;

    const activeId = currentAlert.id;
    const deadline = Date.now() + AUTO_DISMISS_MS;
    setRemainingMs(AUTO_DISMISS_MS);

    const tickInterval = window.setInterval(() => {
      const left = Math.max(0, deadline - Date.now());
      setRemainingMs(left);
    }, 100);

    const autoCloseTimer = window.setTimeout(() => {
      setRemainingMs(0);
      closePopupSmoothly(activeId);
    }, AUTO_DISMISS_MS);

    return () => {
      window.clearInterval(tickInterval);
      window.clearTimeout(autoCloseTimer);
    };
  }, [currentAlert?.id, alertSeq, closePopupSmoothly]);

  // Initial pull deferred by 2.5s, periodic pull, and immediate real-time SSE / visibility sync
  useEffect(() => {
    const initialTimer = window.setTimeout(() => fetchAlerts(false), 2500);
    const interval = window.setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        fetchAlerts(false);
      }
    }, 30000);

    const onRealtimeAlert = () => {
      fetchAlerts(true);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchAlerts(true);
      }
    };

    window.addEventListener("veenem-notifications-stream-ping", onRealtimeAlert);
    window.addEventListener("veenem-broadcast-alert-created", onRealtimeAlert);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      window.removeEventListener("veenem-notifications-stream-ping", onRealtimeAlert);
      window.removeEventListener("veenem-broadcast-alert-created", onRealtimeAlert);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [fetchAlerts]);

  useEffect(() => {
    return () => {
      if (exitTimeoutRef.current !== null) {
        window.clearTimeout(exitTimeoutRef.current);
      }
    };
  }, []);

  // Fermeture manuelle (bouton X ou "Fermer") — conserve l'alerte dans le centre de notifications & historique
  const handleDismiss = (id: string) => {
    closePopupSmoothly(id);
  };

  const handleSoundToggle = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem("bmt26_alert_sound", String(next));
  };

  const handleActionClick = (alert: BroadcastAlert) => {
    if (alert.url) {
      if (alert.url.startsWith("/?tab=") && onNavigateTab) {
        const tab = alert.url.replace("/?tab=", "");
        onNavigateTab(tab);
      } else if (alert.url.startsWith("http") && onNavigateTab) {
        onNavigateTab("alerts");
      }
    }
    handleDismiss(alert.id);
  };

  // Nombre total d'alertes actives conservées accessibles dans l'historique (y compris après fermeture auto du popup)
  const totalActiveAlertsCount = alerts.filter((a) => a.active).length;
  const remainingSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const progressPercent = Math.max(0, Math.min(100, (remainingMs / AUTO_DISMISS_MS) * 100));

  return (
    <>
      {/* 1. Floating Banner / Toast for Current Alert (suppressed in chat tabs to never cover answers or toolbar) */}
      {currentAlert && !hideFloatingBell && (
        <div
          role="alert"
          aria-live="assertive"
          className={`fixed left-3 right-3 sm:left-auto sm:right-6 sm:max-w-md z-50 bottom-[max(1rem,env(safe-area-inset-bottom))] transition-all duration-300 ease-out ${
            isClosing
              ? "opacity-0 translate-y-3 scale-[0.98] pointer-events-none"
              : "opacity-100 translate-y-0 scale-100 animate-in slide-in-from-bottom-5"
          }`}
        >
          <div className="bg-stone-950 text-white rounded-2xl shadow-2xl border-2 border-[#EF2B2D] overflow-hidden flex flex-col">
            {/* Top Tri-Color Accent */}
            <div className="h-1.5 w-full flex">
              <div className="h-full w-1/2 bg-[#EF2B2D]" />
              <div className="h-full w-1/2 bg-[#009E49]" />
            </div>

            {/* Banner Header */}
            <div className="px-3.5 pt-3 pb-2 flex items-center justify-between gap-2 border-b border-stone-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-2.5 w-2.5 relative shrink-0">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#EF2B2D] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#EF2B2D]" />
                </span>
                <span className="text-[11px] font-black tracking-wider uppercase text-[#FCD116] flex items-center gap-1 truncate">
                  🔴 ALERTE VEENEM
                </span>
                <span className="text-[10px] text-stone-400 font-bold hidden xs:inline">•</span>
                <strong className="text-[11px] font-black text-white hidden xs:inline truncate">
                  BlocMonde TV 26
                </strong>
              </div>

              {/* Controls + Compte à rebours 10s */}
              <div className="flex items-center gap-1 shrink-0">
                <span
                  aria-label={`Fermeture automatique dans ${remainingSeconds} secondes`}
                  title={`Fermeture automatique dans ${remainingSeconds}s (reste disponible dans le centre de notifications)`}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-900 border border-stone-800 text-[10px] font-mono font-bold text-[#FCD116] tabular-nums"
                >
                  <Clock className="w-3 h-3" />
                  <span>{remainingSeconds}s</span>
                </span>
                <button
                  type="button"
                  onClick={handleSoundToggle}
                  className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 flex items-center justify-center transition cursor-pointer"
                  title={soundEnabled ? "Couper le son des alertes" : "Activer le son des alertes"}
                  aria-label={soundEnabled ? "Couper le son des alertes" : "Activer le son des alertes"}
                >
                  {soundEnabled ? (
                    <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <VolumeX className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDismiss(currentAlert.id)}
                  className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 flex items-center justify-center transition cursor-pointer"
                  title="Fermer la fenêtre d'alerte"
                  aria-label="Fermer la fenêtre d'alerte"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Banner Body */}
            <div className="p-3.5 space-y-2">
              <h4 className="text-sm font-black text-stone-100 leading-snug">
                {currentAlert.title}
              </h4>
              <p className="text-xs text-stone-300 leading-relaxed line-clamp-3">
                {currentAlert.message}
              </p>
              <div className="text-[10px] text-stone-400 flex items-center justify-between pt-1">
                <span className="truncate pr-2">Source : {currentAlert.author}</span>
                <span className="shrink-0">
                  {new Date(currentAlert.createdAt).toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </div>

            {/* Banner Footer Actions */}
            <div className="px-3.5 pb-3 pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleActionClick(currentAlert)}
                className="flex-1 min-h-[40px] py-2 px-3 bg-[#EF2B2D] hover:bg-red-700 text-white text-xs font-black rounded-xl flex items-center justify-center gap-1.5 shadow-md transition cursor-pointer"
              >
                <span>OUVRIR L'ALERTE</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleDismiss(currentAlert.id)}
                className="min-h-[40px] py-2 px-3 bg-stone-900 hover:bg-stone-800 text-stone-300 hover:text-white rounded-xl text-xs font-bold border border-stone-800 transition cursor-pointer"
              >
                Fermer
              </button>
            </div>

            {/* Barre de progression fluide du compte à rebours de 10 secondes */}
            <div className="h-1 w-full bg-stone-900 overflow-hidden" aria-hidden="true">
              <div
                className="h-full bg-[#FCD116] transition-[width] duration-100 ease-linear"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. Floating Bell Widget Trigger Button (Desktop/tablet only; mobile uses Header Bell to prevent overlap) */}
      {!hideFloatingBell && totalActiveAlertsCount > 0 && (
        <div className="hidden md:block fixed bottom-4 right-4 z-40">
          <button
            type="button"
            onClick={() => setShowDrawer(!showDrawer)}
            className="relative w-11 h-11 rounded-full bg-stone-950 text-white shadow-xl border-2 border-stone-800 hover:border-[#EF2B2D] flex items-center justify-center transition-transform active:scale-95 hover:scale-105 cursor-pointer"
            title="Consulter les alertes et annonces officielles"
          >
            <Bell className="w-5 h-5 text-[#FCD116]" />
            <span className="absolute -top-1 -right-1 flex h-5 min-w-[20px] px-1 items-center justify-center rounded-full bg-[#EF2B2D] text-white text-[10px] font-black shadow-xs ring-2 ring-white tabular-nums">
              {totalActiveAlertsCount}
            </span>
          </button>
        </div>
      )}

      {/* 3. Alerts History Drawer Modal */}
      {showDrawer && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:justify-end sm:p-6 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[85vh] flex flex-col shadow-2xl border border-stone-200 overflow-hidden">
            {/* Drawer Header */}
            <div className="p-4 bg-stone-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-[#EF2B2D] flex items-center justify-center text-white font-bold text-xs">
                  ★
                </div>
                <div>
                  <h3 className="font-black text-sm">Fil d'Alertes — BlocMonde TV 26</h3>
                  <p className="text-[11px] text-stone-400">Diffusion officielle et notifications d'urgence</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowDrawer(false)}
                className="w-7 h-7 rounded-full bg-stone-800 hover:bg-stone-700 flex items-center justify-center text-stone-400 hover:text-white transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Drawer List */}
            <div className="p-3 overflow-y-auto space-y-2.5 flex-1">
              {alerts.length === 0 ? (
                <div className="text-center py-8 text-stone-500 text-xs">
                  Aucune alerte active pour le moment.
                </div>
              ) : (
                alerts.map((a) => (
                  <div
                    key={a.id}
                    className={`p-3 rounded-xl border text-xs transition ${
                      a.active
                        ? "bg-stone-50 border-stone-300/80 hover:border-[#EF2B2D]/50 shadow-2xs"
                        : "bg-stone-100/50 border-stone-200 opacity-60"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="font-bold text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#EF2B2D]/10 text-[#EF2B2D] font-mono">
                        {a.type} • {a.category}
                      </span>
                      <span className="text-[10px] text-stone-500">
                        {new Date(a.createdAt).toLocaleDateString([], {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <h5 className="font-bold text-stone-900 text-xs mb-1">{a.title}</h5>
                    <p className="text-stone-600 text-[11px] leading-relaxed mb-2">{a.message}</p>

                    {a.url && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowDrawer(false);
                          handleActionClick(a);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#009E49] hover:underline cursor-pointer"
                      >
                        <span>Accéder à l'information</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Drawer Footer */}
            <div className="p-3 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-xs text-stone-500">
              <span className="text-[11px]">Veenem • Push-Pull Automatique</span>
              <button
                type="button"
                onClick={() => {
                  dismissedIdsRef.current = [];
                  setDismissedIds([]);
                  localStorage.removeItem("bmt26_dismissed_alerts");
                  fetchAlerts(true);
                }}
                className="text-[11px] text-[#EF2B2D] font-bold hover:underline cursor-pointer"
              >
                Réafficher les alertes masquées
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

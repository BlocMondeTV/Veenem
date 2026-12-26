import React, { useState, useEffect, useCallback } from "react";
import { Download, RefreshCw, X, CheckCircle2, Sparkles, ChevronRight } from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import { getAdminAuthHeaders } from "../utils/adminSession";
import type { VeenemReleaseRecord } from "../types";
import { PWA_UPDATE_EVENT } from "../pwaUpdate";
import { markVeenemVersionSynced } from "../utils/veenemMigration";
import {
  consumeJustAppliedUpdateNotice,
  fetchVeenemUpdateStatus,
  performOneClickVeenemUpdate,
  refreshAppAssetsWithoutDataLoss,
  type AppliedUpdateBannerInfo,
  type UpdateProgressEvent,
} from "../utils/veenemUpdater";

interface UpdateNotificationBannerProps {
  onOpenUpdatesCenter: () => void;
  onUpdateAvailabilityChange?: (available: boolean, release: VeenemReleaseRecord | null) => void;
  compact?: boolean;
}

export const UpdateNotificationBanner: React.FC<UpdateNotificationBannerProps> = ({
  onOpenUpdatesCenter,
  onUpdateAvailabilityChange,
  compact = false,
}) => {
  const { user, profile } = useAuth();
  const [availableRelease, setAvailableRelease] = useState<VeenemReleaseRecord | null>(null);
  const [serverBuildId, setServerBuildId] = useState<string | undefined>(undefined);
  const [serverReleaseDate, setServerReleaseDate] = useState<string | undefined>(undefined);
  const [pwaWaiting, setPwaWaiting] = useState(false);
  const [dismissedReleaseId, setDismissedReleaseId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem("veenem_dismissed_update_banner_id");
    } catch {
      return null;
    }
  });
  const [isUpdating, setIsUpdating] = useState(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [appliedToast, setAppliedToast] = useState<AppliedUpdateBannerInfo | null>(() =>
    consumeJustAppliedUpdateNotice()
  );

  const checkForUpdate = useCallback(async () => {
    try {
      const authHeaders = getAdminAuthHeaders();
      const status = await fetchVeenemUpdateStatus({
        userId: user?.uid || undefined,
        email: user?.email || undefined,
        country: profile?.country || undefined,
        authHeaders,
      });
      setServerBuildId(status.buildId);
      setServerReleaseDate(status.releaseDate);

      if (status.updateAvailable && status.latestRelease) {
        setAvailableRelease(status.latestRelease);
        onUpdateAvailabilityChange?.(true, status.latestRelease);
      } else {
        // S'assurer que l'empreinte locale correspond bien à la version officielle active
        if (status.currentRunningVersion) {
          markVeenemVersionSynced(status.currentRunningVersion, status.buildId);
        }
        setAvailableRelease(null);
        onUpdateAvailabilityChange?.(pwaWaiting, null);
      }
    } catch {
      // Silencieux si hors-ligne
    }
  }, [user?.uid, user?.email, profile?.country, onUpdateAvailabilityChange, pwaWaiting]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void checkForUpdate(), 600);
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    }, 120000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkForUpdate();
      }
    };
    const onFocus = () => void checkForUpdate();
    const onOnline = () => void checkForUpdate();
    const onPwaRefresh = () => {
      setPwaWaiting(true);
      onUpdateAvailabilityChange?.(true, availableRelease);
      void checkForUpdate();
    };
    const onRealtimePing = () => void checkForUpdate();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    window.addEventListener(PWA_UPDATE_EVENT, onPwaRefresh);
    window.addEventListener("veenem-notifications-stream-ping", onRealtimePing);
    window.addEventListener("veenem-update-completed", onRealtimePing);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      window.removeEventListener(PWA_UPDATE_EVENT, onPwaRefresh);
      window.removeEventListener("veenem-notifications-stream-ping", onRealtimePing);
      window.removeEventListener("veenem-update-completed", onRealtimePing);
    };
  }, [checkForUpdate, onUpdateAvailabilityChange, availableRelease]);

  useEffect(() => {
    if (!appliedToast) return;
    const t = window.setTimeout(() => setAppliedToast(null), 9000);
    return () => window.clearTimeout(t);
  }, [appliedToast]);

  const handleQuickUpdate = async () => {
    if (isUpdating) return;
    setIsUpdating(true);
    setErrorMsg(null);
    setProgress({ percent: 10, stepLabel: "Initialisation..." });

    if (!availableRelease && pwaWaiting) {
      await refreshAppAssetsWithoutDataLoss({
        autoReload: true,
        targetBuildId: serverBuildId,
      });
      return;
    }

    if (!availableRelease) {
      setIsUpdating(false);
      return;
    }

    const res = await performOneClickVeenemUpdate(
      availableRelease,
      {
        userId: user?.uid || undefined,
        email: user?.email || undefined,
        country: profile?.country || undefined,
        authHeaders: getAdminAuthHeaders(),
      },
      (ev) => setProgress(ev),
      { autoReload: true, targetBuildId: serverBuildId }
    );

    if (!res.success) {
      setErrorMsg(res.error || "Erreur lors de l'actualisation.");
      setIsUpdating(false);
    }
  };

  const handleDismiss = () => {
    const key = availableRelease?.id || (pwaWaiting ? "pwa-waiting" : "");
    if (!key || availableRelease?.mandatory) return;
    setDismissedReleaseId(key);
    try {
      sessionStorage.setItem("veenem_dismissed_update_banner_id", key);
    } catch {}
  };

  const hasVisibleUpdate = Boolean(availableRelease || pwaWaiting);
  const dismissKey = availableRelease?.id || "pwa-waiting";

  // 1. Confirmation verte après mise à jour réussie
  if (appliedToast && !compact) {
    return (
      <div className="bg-emerald-950 text-white border-b border-emerald-700/70 px-4 py-2.5 text-xs flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="truncate font-semibold">
            <strong>VEENEM v{appliedToast.version} activée</strong> — Votre compte, vos
            discussions, votre historique et vos paramètres ont été conservés.
          </span>
        </div>
        <button
          type="button"
          onClick={() => setAppliedToast(null)}
          aria-label="Fermer la confirmation de mise à jour"
          className="p-1 rounded-lg hover:bg-emerald-900 text-emerald-200 cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const shouldHide =
    !hasVisibleUpdate ||
    (!availableRelease?.mandatory && dismissedReleaseId === dismissKey);

  if (shouldHide) {
    return null;
  }

  // 2. Mode compact (pendant un échange IA actif) : pastille discrète non bloquante
  if (compact) {
    return (
      <div className="fixed bottom-20 right-4 z-40">
        <button
          type="button"
          onClick={handleQuickUpdate}
          disabled={isUpdating}
          className="px-3.5 py-2 rounded-full bg-stone-950 hover:bg-stone-900 border border-[#009E49] text-white text-[11px] font-black shadow-xl inline-flex items-center gap-2 cursor-pointer transition"
        >
          {isUpdating ? (
            <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#FCD116]" />
          ) : (
            <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
          )}
          <span>
            {availableRelease
              ? `Mise à jour v${availableRelease.version} prête`
              : "Nouvelle version prête"}
          </span>
        </button>
      </div>
    );
  }

  const shortHighlight =
    availableRelease?.novelties?.[0] ||
    availableRelease?.summary ||
    "Une version plus récente de VEENEM est prête. Actualisez pour en profiter sans perdre vos données.";

  const formattedDate = (() => {
    if (!serverReleaseDate) return null;
    const d = new Date(serverReleaseDate);
    return isNaN(d.getTime())
      ? serverReleaseDate
      : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
  })();

  return (
    <div
      role="region"
      aria-label="Notification de mise à jour VEENEM"
      className="bg-stone-950 text-white border-b-2 border-[#009E49] px-3.5 sm:px-6 py-2.5 z-30 shadow-md"
    >
      <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#009E49]/20 border border-[#009E49]/50 text-[#FCD116] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#FCD116]">
                {availableRelease
                  ? `Mise à jour VEENEM v${availableRelease.version}`
                  : "Nouvelle version VEENEM disponible"}
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-stone-200">
                {availableRelease?.mandatory ? "Recommandée" : "Disponible"}
              </span>
              {formattedDate && (
                <span className="text-[10px] font-mono text-stone-400">
                  {formattedDate}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-200 truncate max-w-2xl">
              {isUpdating && progress ? progress.stepLabel : shortHighlight}
            </p>
            {errorMsg && <p className="text-[11px] text-red-400 font-semibold">{errorMsg}</p>}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button
            type="button"
            onClick={handleQuickUpdate}
            disabled={isUpdating}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#009E49] hover:bg-emerald-700 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
          >
            {isUpdating ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>{progress ? `${progress.percent}%` : "..."}</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>ACTUALISER VEENEM</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenUpdatesCenter}
            className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition"
          >
            <span>Détails</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          {!availableRelease?.mandatory && (
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Masquer cette notification de mise à jour"
              className="min-w-[34px] min-h-[34px] rounded-xl text-stone-400 hover:text-white hover:bg-stone-800 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

import { useState, useEffect } from "react";
import { OfflineCache } from "../utils/offlineCache";

export interface NetworkStatus {
  isOnline: boolean;
  isOffline: boolean;
  effectiveType: string;
  isLowBandwidth: boolean;
  saveData: boolean;
  lastUpdated: string | null;
  newsCount: number;
  chatCount: number;
  veilleCount: number;
  refreshCacheStats: () => void;
}

function readConnectionQuality(): { effectiveType: string; isLowBandwidth: boolean; saveData: boolean } {
  if (typeof navigator === "undefined") {
    return { effectiveType: "4g", isLowBandwidth: false, saveData: false };
  }
  const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
  if (!conn) {
    return { effectiveType: "4g", isLowBandwidth: false, saveData: false };
  }
  const effectiveType = String(conn.effectiveType || "4g").toLowerCase();
  const saveData = Boolean(conn.saveData);
  const isLowBandwidth = saveData || effectiveType === "slow-2g" || effectiveType === "2g" || effectiveType === "3g";
  return { effectiveType, isLowBandwidth, saveData };
}

export function useNetworkStatus(): NetworkStatus {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== "undefined" ? navigator.onLine : true;
  });
  const [connQuality, setConnQuality] = useState(() => readConnectionQuality());
  const [cacheStats, setCacheStats] = useState(() => OfflineCache.getCacheStatus());

  const refreshCacheStats = () => {
    setCacheStats(OfflineCache.getCacheStatus());
  };

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setConnQuality(readConnectionQuality());
      refreshCacheStats();
    };

    const handleOffline = () => {
      setIsOnline(false);
      refreshCacheStats();
    };

    const handleConnChange = () => {
      setConnQuality(readConnectionQuality());
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const conn = typeof navigator !== "undefined"
      ? (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection
      : null;
    if (conn?.addEventListener) {
      conn.addEventListener("change", handleConnChange);
    }

    // Periodic check or on mount
    refreshCacheStats();

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (conn?.removeEventListener) {
        conn.removeEventListener("change", handleConnChange);
      }
    };
  }, []);

  return {
    isOnline,
    isOffline: !isOnline,
    effectiveType: connQuality.effectiveType,
    isLowBandwidth: connQuality.isLowBandwidth,
    saveData: connQuality.saveData,
    lastUpdated: cacheStats.lastUpdated,
    newsCount: cacheStats.newsCount,
    chatCount: cacheStats.chatCount,
    veilleCount: cacheStats.veilleCount,
    refreshCacheStats,
  };
}

import React, { useState } from "react";
import { WifiOff, Database, RefreshCw, CheckCircle2, ChevronRight, Info } from "lucide-react";
import { useNetworkStatus } from "../hooks/useNetworkStatus";

interface OfflineBannerProps {
  onOpenNewsCache?: () => void;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({ onOpenNewsCache }) => {
  const { isOffline, newsCount, chatCount, lastUpdated, refreshCacheStats } = useNetworkStatus();
  const [checking, setChecking] = useState(false);

  if (!isOffline) {
    return null;
  }

  const handleTestConnection = async () => {
    setChecking(true);
    try {
      // Ping local server or internet
      await fetch("/manifest.json", { method: "HEAD", cache: "no-store" });
      if (navigator.onLine) {
        window.location.reload();
      }
    } catch (e) {
      // Still offline
    } finally {
      refreshCacheStats();
      setChecking(false);
    }
  };

  const formattedDate = lastUpdated
    ? new Date(lastUpdated).toLocaleDateString("fr-FR", {
        hour: "2-digit",
        minute: "2-digit",
        day: "numeric",
        month: "short",
      })
    : "Prêt";

  return (
    <div className="bg-amber-500 text-stone-950 px-3 sm:px-4 py-2 text-xs font-medium border-b border-amber-600/30 flex flex-wrap items-center justify-between gap-2 shadow-xs transition-all">
      <div className="flex items-center gap-2">
        <span className="flex h-2.5 w-2.5 relative">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-950 opacity-50" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amber-900" />
        </span>
        <div className="flex items-center gap-1.5 flex-wrap">
          <WifiOff className="w-3.5 h-3.5" />
          <strong className="font-bold">Mode Hors-ligne Actif :</strong>
          <span className="text-stone-900">
            Consultation de la mémoire cache locale (actualités AES & réponses du chatbot).
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <span className="inline-flex items-center gap-1 bg-amber-600/20 px-2 py-0.5 rounded text-[11px] font-semibold border border-amber-600/30">
          <Database className="w-3 h-3 text-stone-950" />
          {newsCount} actualités • {chatCount} messages en cache
        </span>
        <span className="text-[10px] text-stone-800 hidden md:inline">
          Dernier sync : {formattedDate}
        </span>

        {onOpenNewsCache && (
          <button
            onClick={onOpenNewsCache}
            className="px-2 py-1 bg-stone-950 hover:bg-stone-850 text-amber-300 font-bold rounded text-[11px] transition cursor-pointer flex items-center gap-1"
          >
            <span>Voir actualités en cache</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        )}

        <button
          onClick={handleTestConnection}
          disabled={checking}
          className="p-1 hover:bg-amber-600/30 rounded transition cursor-pointer"
          title="Vérifier la connexion internet"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? "animate-spin" : ""}`} />
        </button>
      </div>
    </div>
  );
};

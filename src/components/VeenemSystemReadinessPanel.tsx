import React, { useEffect, useState, useCallback } from "react";
import { CheckCircle2, Clock, KeyRound, RefreshCw, ShieldCheck, AlertTriangle } from "lucide-react";

interface ReadinessItem {
  id: string;
  label: string;
  detail: string;
}

interface ConfigItem extends ReadinessItem {
  envVars: string[];
}

interface AiConnectorItem {
  id: string;
  name: string;
  vendor: string;
  envVar: string;
  isConfigured: boolean;
  isOperational: boolean;
  status: string;
  preferredModel: string;
  latencyMs: number;
  quotaInfo: string;
  cooldownSeconds: number;
}

interface ReadinessPayload {
  checkedAt: string;
  summary: {
    operationalCount: number;
    pendingCount: number;
    needsApiConfigCount: number;
  };
  operational: ReadinessItem[];
  pending: ReadinessItem[];
  needsApiConfig: ConfigItem[];
  aiConnectors: AiConnectorItem[];
}

const STATUS_BADGE: Record<string, string> = {
  online: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  rate_limited: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  not_configured: "bg-stone-500/10 text-stone-600 dark:text-stone-400",
  auth_failed: "bg-red-500/10 text-red-700 dark:text-red-400",
  unavailable: "bg-amber-500/10 text-amber-700 dark:text-amber-400",
  unverified: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
  error: "bg-red-500/10 text-red-700 dark:text-red-400",
};

export function VeenemSystemReadinessPanel({
  getAuthHeaders,
}: {
  getAuthHeaders: () => Record<string, string>;
}) {
  const [data, setData] = useState<ReadinessPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/system/readiness", {
        headers: getAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(json.error || "Impossible de charger l'état système.");
        return;
      }
      setData(json);
    } catch (err: any) {
      setError(err?.message || "Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-stone-900 dark:text-white">
              Tableau de bord de conformité & disponibilité réelle
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              État vérifié en direct — aucune donnée simulée ni transaction fictive
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 transition cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Actualiser
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50">
              <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Opérationnelles
              </div>
              <div className="text-2xl font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">
                {data.summary.operationalCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50">
              <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                En attente / à vérifier
              </div>
              <div className="text-2xl font-bold text-amber-800 dark:text-amber-300 mt-0.5">
                {data.summary.pendingCount}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-stone-100 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
              <div className="text-[11px] font-medium text-stone-600 dark:text-stone-300 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5" />
                Configuration API requise
              </div>
              <div className="text-2xl font-bold text-stone-900 dark:text-white mt-0.5">
                {data.summary.needsApiConfigCount}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 space-y-2">
              <div className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
                Opérationnelles ({data.operational.length})
              </div>
              <ul className="space-y-2">
                {data.operational.map((item) => (
                  <li key={item.id} className="text-xs border-b border-stone-100 dark:border-stone-800 pb-1.5 last:border-0 last:pb-0">
                    <div className="font-semibold text-stone-800 dark:text-stone-200">{item.label}</div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">{item.detail}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 space-y-2">
              <div className="text-xs font-bold text-amber-700 dark:text-amber-400">
                En attente de test ou quota ({data.pending.length})
              </div>
              <ul className="space-y-2">
                {data.pending.map((item) => (
                  <li key={item.id} className="text-xs border-b border-stone-100 dark:border-stone-800 pb-1.5 last:border-0 last:pb-0">
                    <div className="font-semibold text-stone-800 dark:text-stone-200">{item.label}</div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">{item.detail}</div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 space-y-2">
              <div className="text-xs font-bold text-stone-700 dark:text-stone-300">
                Nécessitent une configuration API ({data.needsApiConfig.length})
              </div>
              <ul className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {data.needsApiConfig.map((item) => (
                  <li key={item.id} className="text-xs border-b border-stone-100 dark:border-stone-800 pb-1.5 last:border-0 last:pb-0">
                    <div className="font-semibold text-stone-800 dark:text-stone-200">{item.label}</div>
                    <div className="text-[10px] font-mono text-amber-700 dark:text-amber-400 break-all">
                      {item.envVars.join(", ")}
                    </div>
                    <div className="text-[11px] text-stone-500 dark:text-stone-400">{item.detail}</div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-stone-800 dark:text-stone-200">
              Connecteurs IA & gestion automatique des quotas (7 moteurs)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
              {data.aiConnectors.map((conn) => (
                <div
                  key={conn.id}
                  className="p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/30 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">{conn.name}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${STATUS_BADGE[conn.status] || STATUS_BADGE.unverified}`}>
                      {conn.status}
                    </span>
                  </div>
                  <div className="text-[10px] text-stone-500 dark:text-stone-400 font-mono">{conn.preferredModel}</div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                    {conn.quotaInfo}
                    {conn.cooldownSeconds > 0 ? ` • pause ${conn.cooldownSeconds}s` : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="text-[11px] text-stone-400">
            Vérifié le {new Date(data.checkedAt).toLocaleString("fr-FR")} • Aucune clé secrète n'est transmise au navigateur.
          </div>
        </div>
      )}
    </div>
  );
}

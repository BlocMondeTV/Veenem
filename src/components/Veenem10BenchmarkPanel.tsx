import React, { useEffect, useState, useCallback } from "react";
import { ShieldCheck, Play, RefreshCw, AlertTriangle, CheckCircle2, XCircle, Clock, Layers, Globe2 } from "lucide-react";

interface BenchmarkCategorySummary {
  id: string;
  label: string;
  total: number;
  passed: number;
  failed: number;
  scorePercent: number;
  targetPercent: number;
  meetsTarget: boolean;
}

interface BenchmarkRunReport {
  runId: string;
  executedAt: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  overallScorePercent: number;
  targetPercent: number;
  totalDurationMs: number;
  regressionDetected: boolean;
  previousScorePercent: number | null;
  categories: BenchmarkCategorySummary[];
  failures: Array<{ id: string; category: string; name: string; detail: string }>;
}

interface ComparativeDomain {
  id: string;
  label: string;
  veenemInternalScorePercent: number | null;
  veenemStatus: "MESURE_INTERNE" | "PARTIELLEMENT_MESURE" | "NON_MESURE_AUTOMATIQUEMENT";
  methodNote: string;
  externalAIsStatus: string;
}

interface ComparativeMatrix {
  generatedAt: string;
  referenceRunId: string | null;
  disclaimer: string;
  domains: ComparativeDomain[];
  externalComparisonPolicy: {
    competitorsMeasured: string[];
    status: string;
    reason: string;
  };
}

interface MultimodalCapability {
  id: string;
  label: string;
  status: "OPERATIONNEL" | "PARTIELLEMENT_VERIFIE" | "DEPEND_NAVIGATEUR" | "NON_VERIFIE" | "INDISPONIBLE";
  engine: string;
  note: string;
}

interface MultimodalReport {
  activeRoutingMode: string;
  configuredProviders: Array<{
    id: string;
    name: string;
    vendor?: string;
    preferredModel?: string;
    isOperational?: boolean;
  }>;
  unconfiguredCount: number;
  capabilities: MultimodalCapability[];
}

const MULTIMODAL_STATUS_LABELS: Record<MultimodalCapability["status"], { label: string; cls: string }> = {
  OPERATIONNEL: { label: "Opérationnel", cls: "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10" },
  PARTIELLEMENT_VERIFIE: { label: "Partiellement vérifié", cls: "text-amber-700 dark:text-amber-400 bg-amber-500/10" },
  DEPEND_NAVIGATEUR: { label: "Dépend du navigateur", cls: "text-sky-700 dark:text-sky-400 bg-sky-500/10" },
  NON_VERIFIE: { label: "Non vérifié", cls: "text-stone-600 dark:text-stone-300 bg-stone-500/10" },
  INDISPONIBLE: { label: "Indisponible", cls: "text-red-700 dark:text-red-400 bg-red-500/10" },
};

export function Veenem10BenchmarkPanel({
  getAuthHeaders,
}: {
  getAuthHeaders: () => Record<string, string>;
}) {
  const [report, setReport] = useState<BenchmarkRunReport | null>(null);
  const [matrix, setMatrix] = useState<ComparativeMatrix | null>(null);
  const [multimodal, setMultimodal] = useState<MultimodalReport | null>(null);
  const [suiteSize, setSuiteSize] = useState<number>(220);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLatest = useCallback(async () => {
    const headers = getAuthHeaders();
    try {
      const [suiteRes, compRes, mmRes] = await Promise.allSettled([
        fetch("/api/admin/benchmark/suite", { headers }),
        fetch("/api/admin/benchmark/comparative", { headers }),
        fetch("/api/admin/multimodal/capabilities", { headers }),
      ]);

      if (suiteRes.status === "fulfilled" && suiteRes.value.ok) {
        const data = await suiteRes.value.json();
        if (data.success) {
          if (typeof data.totalTests === "number") setSuiteSize(data.totalTests);
          if (data.lastReport) setReport(data.lastReport);
        }
      }
      if (compRes.status === "fulfilled" && compRes.value.ok) {
        const data = await compRes.value.json();
        if (data.success && data.matrix) setMatrix(data.matrix);
      }
      if (mmRes.status === "fulfilled" && mmRes.value.ok) {
        const data = await mmRes.value.json();
        if (data.success) {
          setMultimodal({
            activeRoutingMode: data.activeRoutingMode,
            configuredProviders: data.configuredProviders || [],
            unconfiguredCount: data.unconfiguredCount || 0,
            capabilities: data.capabilities || [],
          });
        }
      }
    } catch {
      // Non-blocking initial load
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    void loadLatest();
  }, [loadLatest]);

  const handleRun = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/benchmark/run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setError(data.error || "Impossible d'exécuter la batterie de tests.");
        return;
      }
      setReport(data.report);
      void loadLatest();
    } catch (err: any) {
      setError(err?.message || "Erreur réseau lors du lancement des tests.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                Autoévaluation VEENEM 10/10 — Batterie de {suiteSize} tests réels
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                10 catégories évaluées sans score simulé • Détection automatique de régression • Objectif ≥ 95 %
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRun}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-900 dark:bg-amber-500 text-white dark:text-stone-950 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
          >
            {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            {loading ? "Exécution en cours..." : `Lancer les ${suiteSize} tests`}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {!report && !loading && (
          <p className="text-xs text-stone-500 dark:text-stone-400 py-2">
            Aucun rapport d'autoévaluation exécuté depuis le démarrage. Cliquez sur « Lancer les {suiteSize} tests » pour obtenir une mesure réelle.
          </p>
        )}

        {report && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Score interne réel</div>
                <div className={`text-xl font-bold ${report.overallScorePercent >= 95 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                  {report.overallScorePercent.toFixed(1)} %
                </div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Réussis / Total</div>
                <div className="text-xl font-bold text-stone-900 dark:text-white">
                  {report.passedTests} / {report.totalTests}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Durée d'exécution</div>
                <div className="text-xl font-bold text-stone-900 dark:text-white inline-flex items-center gap-1">
                  <Clock className="w-4 h-4 text-stone-400" />
                  {report.totalDurationMs.toFixed(1)} ms
                </div>
              </div>
              <div className="p-3 rounded-xl bg-stone-50 dark:bg-stone-800/60 border border-stone-200 dark:border-stone-700">
                <div className="text-[11px] text-stone-500 dark:text-stone-400">Régression</div>
                <div className={`text-sm font-bold mt-1 flex items-center gap-1.5 ${report.regressionDetected ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                  {report.regressionDetected ? (
                    <>
                      <XCircle className="w-4 h-4" />
                      Détectée ({report.previousScorePercent?.toFixed(1)}% → {report.overallScorePercent.toFixed(1)}%)
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Aucune régression
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {report.categories.map((cat) => (
                <div
                  key={cat.id}
                  className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/30 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-stone-800 dark:text-stone-200">{cat.label}</span>
                    <span className={`font-bold ${cat.meetsTarget ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                      {cat.passed}/{cat.total} ({cat.scorePercent.toFixed(1)} %)
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${cat.meetsTarget ? "bg-emerald-500" : "bg-amber-500"}`}
                      style={{ width: `${Math.min(100, cat.scorePercent)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {report.failures.length > 0 && (
              <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/20 space-y-1">
                <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                  Points à corriger ({report.failures.length})
                </div>
                <ul className="text-[11px] text-amber-700 dark:text-amber-200 space-y-0.5 max-h-40 overflow-y-auto">
                  {report.failures.slice(0, 20).map((f) => (
                    <li key={f.id}>
                      • <strong>[{f.category}]</strong> {f.name} — {f.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="text-[11px] text-stone-400">
              Exécuté le {new Date(report.executedAt).toLocaleString("fr-FR")} • ID : {report.runId}
            </div>
          </div>
        )}
      </div>

      {matrix && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Globe2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                Évaluation comparative internationale (9 domaines)
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                IA concurrentes externes : <strong>NON MESURÉ</strong> (aucun score concurrent fabriqué sans test direct simultané)
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {matrix.domains.map((dom) => (
              <div
                key={dom.id}
                className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/30 space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">{dom.label}</span>
                  <span className="text-xs font-bold text-stone-700 dark:text-stone-300">
                    {dom.veenemInternalScorePercent !== null ? `${dom.veenemInternalScorePercent.toFixed(1)} %` : "NON MESURÉ"}
                  </span>
                </div>
                <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-snug">{dom.methodNote}</p>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">{matrix.disclaimer}</p>
        </div>
      )}

      {multimodal && (
        <div className="bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Layers className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-stone-900 dark:text-white">
                  État réel des compétences multimodales & routage IA
                </h3>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  Moteur(s) configuré(s) : {multimodal.configuredProviders.map((p) => p.name).join(", ") || "Aucun"} • Non configurés : {multimodal.unconfiguredCount}
                </p>
              </div>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {multimodal.capabilities.map((cap) => {
              const badge = MULTIMODAL_STATUS_LABELS[cap.status];
              return (
                <div
                  key={cap.id}
                  className="p-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/50 dark:bg-stone-950/30 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-stone-800 dark:text-stone-200">{cap.label}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-600 dark:text-stone-300">{cap.engine}</div>
                  <p className="text-[11px] text-stone-500 dark:text-stone-400">{cap.note}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}


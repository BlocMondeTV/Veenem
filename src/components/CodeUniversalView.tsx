import React, { useState } from "react";
import { Copy, Check, Terminal, Globe, Share2, Layers, CheckCircle2, Play } from "lucide-react";
import { MEDO_CONFIG, UNIVERSAL_CODE_SNIPPET } from "../constants";

export const CodeUniversalView: React.FC = () => {
  const [copied, setCopied] = useState(false);
  const [simulatedPlatform, setSimulatedPlatform] = useState<"base44" | "veenem" | "facebook">("base44");
  const [simulationResult, setSimulationResult] = useState<string | null>(null);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(UNIVERSAL_CODE_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRunSimulation = () => {
    if (simulatedPlatform === "base44") {
      setSimulationResult(`[Simulation Widget Officiel]\nPlateforme détectée : ${MEDO_CONFIG.site}\nRôle actif : VEENEM Officiel — Widget flottant & recherche de faits\nCharte : "${MEDO_CONFIG.slogan}"\nSignature : "${MEDO_CONFIG.signature}"`);
    } else if (simulatedPlatform === "veenem") {
      (window as any).VEENEM = { config: MEDO_CONFIG, ready: true };
      setSimulationResult(`[Simulation App Agent Veenem]\nObjet window.VEENEM initialisé avec succès.\nAccès aux endpoints API et au système de prompt BMT26 débloqué.`);
    } else {
      (window as any).BMF_FB = { page: MEDO_CONFIG.facebook };
      setSimulationResult(`[Simulation Facebook Bot]\nBot Messenger lié à la page officielle "${MEDO_CONFIG.facebook}".\nFiltre anti-hallucination et protocole de signature BMT26 activés.`);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 w-full space-y-6">
      {/* Intro Header */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-md bg-[#009E49]/10 text-[#009E49] text-xs font-bold mb-2">
              <Terminal className="w-3.5 h-3.5" />
              Code Unique Universel v1.0
            </div>
            <h2 className="text-xl font-bold text-stone-900">
              Déploiement Multi-Plateforme Veenem
            </h2>
            <p className="text-sm text-stone-600 mt-1">
              Un seul script JavaScript universel auto-adaptatif pour Base44, applications et Facebook Messenger.
            </p>
          </div>

          <button
            onClick={handleCopyCode}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-semibold text-sm shadow-xs transition"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#009E49]" />
                <span>Code copié !</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#FCD116]" />
                <span>Copier le script complet</span>
              </>
            )}
          </button>
        </div>

        {/* 3 Platforms Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#EF2B2D]" />
              <h4 className="font-bold text-sm text-stone-900">1. Base44 Widget</h4>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Injecte automatiquement le bouton flottant <code className="text-[11px] font-mono bg-stone-200 px-1 py-0.5 rounded">🇧🇫 Veenem</code> sur le site officiel de BlocMonde TV 26.
            </p>
            <div className="mt-3 text-[11px] font-mono text-stone-500 truncate">
              {MEDO_CONFIG.site}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FCD116]" />
              <h4 className="font-bold text-sm text-stone-900">2. Veenem Agent</h4>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Active le contrôleur d'application <code className="text-[11px] font-mono bg-stone-200 px-1 py-0.5 rounded">window.VEENEM</code> avec configuration, prompt et état prêt.
            </p>
            <div className="mt-3 text-[11px] font-mono text-stone-500 truncate">
              {MEDO_CONFIG.app}
            </div>
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#009E49]" />
              <h4 className="font-bold text-sm text-stone-900">3. Facebook Bot</h4>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Lie l'assistant Veenem au canal de messagerie officiel de la page <code className="text-[11px] font-mono bg-stone-200 px-1 py-0.5 rounded">{MEDO_CONFIG.facebook}</code>.
            </p>
            <div className="mt-3 text-[11px] font-mono text-stone-500 truncate">
              facebook.com/{MEDO_CONFIG.facebook}
            </div>
          </div>
        </div>
      </div>

      {/* Code Editor Box */}
      <div className="bg-stone-950 rounded-2xl overflow-hidden border border-stone-800 shadow-md">
        <div className="flex items-center justify-between px-4 py-3 bg-stone-900 border-b border-stone-800 text-xs text-stone-300">
          <div className="flex items-center gap-2">
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-[#EF2B2D]" />
              <div className="w-3 h-3 rounded-full bg-[#FCD116]" />
              <div className="w-3 h-3 rounded-full bg-[#009E49]" />
            </div>
            <span className="font-mono text-stone-300 ml-2">veenem-universal-v1.0.js</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] text-stone-400 font-mono">Auteur: Ouedraogo Alassane</span>
            <button
              onClick={handleCopyCode}
              className="text-stone-300 hover:text-white flex items-center gap-1 font-semibold"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copier</span>
            </button>
          </div>
        </div>

        <pre className="p-4 text-xs font-mono text-emerald-400 overflow-x-auto max-h-[420px] leading-relaxed select-all">
          <code>{UNIVERSAL_CODE_SNIPPET}</code>
        </pre>
      </div>

      {/* Interactive Platform Tester */}
      <div className="bg-stone-900 text-white rounded-2xl p-5 border border-stone-800">
        <h3 className="text-sm font-bold text-stone-200 flex items-center gap-2 mb-3">
          <Play className="w-4 h-4 text-[#009E49]" />
          Tester l'auto-détection en direct
        </h3>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 bg-stone-950 rounded-lg p-1 border border-stone-800 text-xs">
            <button
              onClick={() => setSimulatedPlatform("base44")}
              className={`px-3 py-1.5 rounded-md transition ${
                simulatedPlatform === "base44"
                  ? "bg-[#EF2B2D] text-white font-bold"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              Base44 (Site)
            </button>
            <button
              onClick={() => setSimulatedPlatform("veenem")}
              className={`px-3 py-1.5 rounded-md transition ${
                simulatedPlatform === "veenem"
                  ? "bg-[#009E49] text-white font-bold"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              VEENEM (App)
            </button>
            <button
              onClick={() => setSimulatedPlatform("facebook")}
              className={`px-3 py-1.5 rounded-md transition ${
                simulatedPlatform === "facebook"
                  ? "bg-blue-600 text-white font-bold"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              Facebook Bot
            </button>
          </div>

          <button
            onClick={handleRunSimulation}
            className="px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-white font-semibold text-xs transition border border-stone-700 flex items-center gap-1.5 cursor-pointer"
          >
            <span>Exécuter la détection</span>
          </button>
        </div>

        {simulationResult && (
          <div className="mt-4 p-4 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-emerald-300 whitespace-pre-line animate-in fade-in duration-150">
            {simulationResult}
          </div>
        )}
      </div>
    </div>
  );
};

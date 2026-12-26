import React, { useState } from "react";
import {
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Search,
  Sparkles,
  Send,
  FileText,
  ArrowRight,
  ShieldCheck,
  Layers,
  ChevronDown,
  ChevronUp,
  Share2,
  Download,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { MEDO_CONFIG } from "../constants";
import { SupportedLanguage, TRANSLATIONS } from "../i18n";

interface FactCheckViewProps {
  initialQuery?: string;
  onVerifyClaim: (claim: string) => void;
  isLoading: boolean;
  lastVerificationResult?: {
    claim: string;
    analysis: string;
  } | null;
  onSendToRedaction?: (text: string) => void;
  language?: SupportedLanguage;
}

interface PrecedentFactCheck {
  id: string;
  title: string;
  verdict: "FAUSSE / DÉMENTIE" | "CONFIRMÉE" | "CONTESTÉE" | "PROBABLE";
  badgeColor: string;
  confidence: "Élevée" | "Moyenne" | "Faible";
  date: string;
  summary: string;
  source: string;
  sourceLevel: 1 | 2 | 3 | 4;
}

const PRECEDENT_FACT_CHECKS: PrecedentFactCheck[] = [
  {
    id: "fc-1",
    title: "Prétendue pénurie de carburant ou de denrées à Ouagadougou",
    verdict: "FAUSSE / DÉMENTIE",
    badgeColor: "bg-red-100 text-red-800 border-red-300",
    confidence: "Élevée",
    date: "Septembre 2026",
    summary:
      "Rumeur virale sur WhatsApp destinée à créer la panique chez les ménages. La SONABHY et les services du commerce confirment des stocks réguliers et continus.",
    source: "SONABHY (Source Officielle Niveau 1) / Rédaction BMT26",
    sourceLevel: 1,
  },
  {
    id: "fc-2",
    title: "Faux communiqué attribué à l'État-Major Général des Armées",
    verdict: "FAUSSE / DÉMENTIE",
    badgeColor: "bg-red-100 text-red-800 border-red-300",
    confidence: "Élevée",
    date: "Août 2026",
    summary:
      "Document scanné avec faux en-tête et signatures falsifiées. L'armée rappelle que ses seuls canaux officiels sont la RTB, l'AIB et les communiqués certifiés.",
    source: "État-Major Général des Armées (EMGA - Niveau 1)",
    sourceLevel: 1,
  },
  {
    id: "fc-3",
    title: "Renforcement des corridors commerciaux sécurisés au sein de l'AES",
    verdict: "CONFIRMÉE",
    badgeColor: "bg-emerald-100 text-emerald-800 border-emerald-300",
    confidence: "Élevée",
    date: "Juillet 2026",
    summary:
      "Mise en place conjointe des escortes et tarifs douaniers préférentiels entre le Burkina Faso, le Mali et le Niger pour dynamiser le commerce endogène.",
    source: "Secrétariat Permanent AES (Niveau 1) / BMT26",
    sourceLevel: 1,
  },
];

const ANALYSIS_QUESTIONS = [
  "1. Quelle est l’affirmation exacte ?",
  "2. Qui affirme cette information ?",
  "3. Quand l'information aurait-elle eu lieu ?",
  "4. Existe-t-il une source primaire ?",
  "5. Existe-t-il plusieurs sources indépendantes ?",
  "6. Les sources se contredisent-elles ?",
  "7. L’information peut-elle être confirmée ?",
  "8. L’information peut-elle être démentie ?",
  "9. Quel est le niveau de confiance ?",
];

export const FactCheckView: React.FC<FactCheckViewProps> = ({
  initialQuery = "",
  onVerifyClaim,
  isLoading,
  lastVerificationResult,
  onSendToRedaction,
  language = "fr",
}) => {
  const t = TRANSLATIONS[language] || TRANSLATIONS.fr;
  const [claimInput, setClaimInput] = useState(initialQuery);
  const [platform, setPlatform] = useState("Facebook / TikTok");
  const [showCriteria, setShowCriteria] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimInput.trim() || isLoading) return;
    const fullQuery = `[VÉRIFICATION INFOX / FACT-CHECK MONDIAL] Plateforme signalée: ${platform}. Affirmation à analyser: "${claimInput.trim()}". Applique rigoureusement les 9 questions d'analyse de BlocMonde TV 26, indique le STATUT (CONFIRMÉE, PROBABLE, NON CONFIRMÉE, CONTESTÉE, FAUSSE / DÉMENTIE, INFORMATION INSUFFISANTE), le NIVEAU DE CONFIANCE, les SOURCES (Niveau 1 à 4), les ÉLÉMENTS DE PREUVE, ÉLÉMENTS MANQUANTS et CONCLUSION.`;
    onVerifyClaim(fullQuery);
  };

  const handleSelectSample = (sampleText: string) => {
    setClaimInput(sampleText);
  };

  const handleDownloadReport = () => {
    if (!lastVerificationResult) return;
    const header = `==================================================\nBLOCMONDE TV 26 IA — RAPPORT DE VÉRIFICATION OFFICIEL\nDate : ${new Date().toLocaleDateString()}\nAffirmation analysée : ${lastVerificationResult.claim}\n« ${MEDO_CONFIG.signature} »\n==================================================\n\n`;
    const fullText = header + lastVerificationResult.analysis;
    const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Veenem-FactCheck-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 w-full space-y-6">
      {/* Banner */}
      <div className="bg-gradient-to-br from-stone-900 via-stone-850 to-stone-900 rounded-2xl p-6 text-white border border-stone-800 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EF2B2D]/20 text-[#EF2B2D] border border-[#EF2B2D]/30 text-xs font-bold mb-2">
              <ShieldAlert className="w-3.5 h-3.5" />
              Traqueur d'Infox & Fact-Checking Patriotique BMT26
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-stone-50">
              Vérificateur Officiel BlocMonde TV 26
            </h2>
            <p className="text-sm text-stone-300 mt-1 max-w-2xl">
              Soumettez une rumeur, une capture d'écran, un message vocal WhatsApp ou une publication virale. Veenem applique la méthode des 9 critères journalistiques et classe les sources du Niveau 1 au Niveau 4.
            </p>
          </div>

          <div className="flex-shrink-0 bg-stone-800/80 rounded-xl p-3 border border-stone-700 text-center">
            <span className="text-[10px] text-stone-400 block uppercase tracking-wider">Règle d'or</span>
            <span className="text-xs font-bold text-[#FCD116] block mt-0.5">
              "Ne jamais inventer"
            </span>
            <span className="text-[10px] text-stone-400 mt-1 block">
              — Veenem, BlocMonde TV 26
            </span>
          </div>
        </div>

        {/* Verification Form */}
        <form onSubmit={handleSubmit} className="mt-6 bg-stone-950/60 rounded-xl p-4 border border-stone-700/60 space-y-3">
          <div>
            <label htmlFor="claim-input" className="block text-xs font-semibold text-stone-300 mb-1">
              Affirmation, message ou rumeur à analyser : <span className="text-[#EF2B2D]">*</span>
            </label>
            <textarea
              id="claim-input"
              rows={3}
              value={claimInput}
              onChange={(e) => setClaimInput(e.target.value)}
              placeholder="Exemple : Une rumeur affirme sur les réseaux sociaux qu'un mouvement militaire inhabituel aurait été signalé ce matin... Est-ce confirmé par les canaux officiels du Faso ?"
              className="w-full rounded-xl bg-stone-900 border border-stone-700 text-sm text-white placeholder-stone-500 p-3 focus:outline-hidden focus:border-[#009E49] focus:ring-1 focus:ring-[#009E49]"
              disabled={isLoading}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex flex-col xs:flex-row xs:items-center gap-2 w-full sm:w-auto">
              <span className="text-xs text-stone-400 shrink-0">Canal d'origine :</span>
              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="w-full sm:w-auto min-h-[42px] bg-stone-900 text-xs text-stone-200 border border-stone-700 rounded-xl px-3 py-2 focus:outline-hidden"
              >
                <option value="Facebook / TikTok">Facebook / TikTok</option>
                <option value="WhatsApp / Groupes vocaux">WhatsApp / Messages Vocaux</option>
                <option value="X (Twitter) / Telegram">X (Twitter) / Telegram</option>
                <option value="Média international étranger">Média international étranger</option>
                <option value="Bouche-à-oreille / Rue">Bouche-à-oreille / Rue</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={!claimInput.trim() || isLoading}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EF2B2D] hover:bg-[#d92224] text-white font-bold text-sm shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isLoading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Vérification selon les 9 critères...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Vérifier avec Veenem</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Clean VEENEM Verification Status */}
        <div className="mt-4 p-2.5 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between text-xs text-stone-300">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="font-semibold text-white text-[11px]">Vérification Factuelle VEENEM</span>
          </div>
          <span className="text-[10px] text-stone-400 italic">Analyse déontologique & Sources certifiées BMT26</span>
        </div>

        {/* Expandable 9 Criteria Guide */}
        <div className="mt-4 pt-3 border-t border-stone-800">
          <button
            type="button"
            onClick={() => setShowCriteria(!showCriteria)}
            className="flex items-center justify-between w-full text-xs text-stone-400 hover:text-stone-200 transition"
          >
            <span className="flex items-center gap-1.5 font-semibold">
              <Layers className="w-3.5 h-3.5 text-[#FCD116]" />
              Consulter le protocole déontologique des 9 questions d'analyse BMT26
            </span>
            {showCriteria ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>

          {showCriteria && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 bg-stone-900/90 rounded-xl p-3 border border-stone-800 text-[11px] text-stone-300">
              {ANALYSIS_QUESTIONS.map((q, idx) => (
                <div key={idx} className="flex items-start gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#009E49] mt-1.5 flex-shrink-0" />
                  <span>{q}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Verification Result Card if available */}
      {lastVerificationResult && (
        <div className="bg-white border-2 border-[#009E49]/40 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#009E49]" />
              <h3 className="font-bold text-stone-900 text-base">
                Rapport de Vérification Officiel BMT26
              </h3>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                title="Télécharger le rapport de vérification complet"
              >
                <Download className="w-3.5 h-3.5 text-white" />
                <span>Télécharger (.txt)</span>
              </button>

              {onSendToRedaction && (
                <button
                  onClick={() => onSendToRedaction(lastVerificationResult.analysis)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-800 transition cursor-pointer"
                  title="Transformer cette vérification en article ou script dans l'atelier Rédaction"
                >
                  <FileText className="w-3.5 h-3.5 text-[#EF2B2D]" />
                  <span>Rédiger un article / script</span>
                </button>
              )}
            </div>
          </div>

          <div className="bg-stone-50 rounded-xl p-3.5 text-xs text-stone-700 border border-stone-200">
            <span className="font-bold text-stone-900">Affirmation soumise : </span>
            {lastVerificationResult.claim}
          </div>

          <div className="prose prose-sm max-w-none text-stone-800 whitespace-pre-line leading-relaxed selection:bg-[#EF2B2D] selection:text-white">
            <ReactMarkdown>{lastVerificationResult.analysis}</ReactMarkdown>
          </div>
        </div>
      )}

      {/* Precedent Bulletins Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-stone-900 flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#009E49]" />
            Bulletins de vérification archivés (Burkina Faso & AES)
          </h3>
          <span className="text-xs text-stone-500">Archives officielles BMT26</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {PRECEDENT_FACT_CHECKS.map((fc) => (
            <div
              key={fc.id}
              className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between hover:border-stone-400 transition"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded border ${fc.badgeColor}`}>
                    {fc.verdict}
                  </span>
                  <span className="text-[10px] text-stone-500 font-medium">
                    Confiance {fc.confidence}
                  </span>
                </div>

                <h4 className="font-bold text-stone-900 text-sm leading-snug">
                  {fc.title}
                </h4>

                <p className="text-xs text-stone-600 mt-2 line-clamp-3 leading-relaxed">
                  {fc.summary}
                </p>
              </div>

              <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
                <span className="truncate max-w-[170px]" title={fc.source}>
                  {fc.source}
                </span>
                <button
                  onClick={() => handleSelectSample(`Vérifie cette allégation : "${fc.title}"`)}
                  className="text-[#EF2B2D] font-bold hover:underline flex items-center gap-1"
                >
                  Analyser <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};


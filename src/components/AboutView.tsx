import React from "react";
import {
  Shield,
  Tv,
  Award,
  MapPin,
  User,
  CheckCircle,
  ExternalLink,
  Layers,
  FileCheck,
  AlertTriangle,
  Scale,
} from "lucide-react";
import { MEDO_CONFIG, MEDO_SYSTEM_PROMPT } from "../constants";

export const AboutView: React.FC = () => {
  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
      {/* Hero Badge */}
      <div className="text-center space-y-3">
        <div className="flex justify-center mb-2">
          <img
            src="/logo-bmt26.png"
            alt="Logo Officiel VEENEM BlocMonde TV 26"
            className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-contain bg-stone-900 border-2 border-[#FCD116] p-1.5 shadow-lg"
            width="96"
            height="96"
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-stone-100 border border-stone-200 text-xs font-semibold text-stone-700">
          <MapPin className="w-3.5 h-3.5 text-[#EF2B2D]" />
          Ouagadougou, Burkina Faso • Alliance des États du Sahel (AES)
        </div>
        <h2 className="text-3xl font-black text-stone-900 tracking-tight">
          Veenem — Intelligence Artificielle de BlocMonde TV 26
        </h2>
        <p className="text-stone-700 max-w-xl mx-auto text-sm font-medium leading-relaxed italic">
          « {MEDO_CONFIG.signature} »
        </p>
        <p className="text-stone-500 max-w-2xl mx-auto text-xs leading-relaxed">
          Assistant virtuel d'information et d'analyse géopolitique propulsé par BlocMonde TV 26, dédié à l'actualité du Burkina Faso, de la Confédération de l'AES et des enjeux géopolitiques mondiaux.
        </p>
      </div>

      {/* Author & Brand Card */}
      <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className="space-y-3 border-b sm:border-b-0 sm:border-r border-stone-100 sm:pr-6 pb-6 sm:pb-0">
          <div className="flex items-center gap-2 text-stone-900 font-bold">
            <Tv className="w-5 h-5 text-[#009E49]" />
            <h3>{MEDO_CONFIG.brand}</h3>
          </div>
          <p className="text-xs text-stone-600 leading-relaxed">
            Média panafricain patriotique basé à Ouagadougou, engagé dans la transmission fidèle des réalités du Burkina Faso, du Mali, du Niger et de tout l'espace sahélien.
          </p>
          <div className="pt-2 text-xs font-semibold text-[#EF2B2D]">
            Slogan : {MEDO_CONFIG.slogan}
          </div>
        </div>

        <div className="space-y-3 sm:pl-2">
          <div className="flex items-center gap-2 text-stone-900 font-bold">
            <User className="w-5 h-5 text-[#EF2B2D]" />
            <h3>Auteur & Concepteur</h3>
          </div>
          <p className="text-xs text-stone-700 leading-relaxed font-semibold">
            {MEDO_CONFIG.author}
          </p>
          <p className="text-xs text-stone-500 leading-relaxed">
            Concepteur et promoteur du projet Veenem, conçu pour une compatibilité universelle sur Base44, Web PWA et les réseaux sociaux officiels de BlocMonde TV 26.
          </p>
        </div>
      </div>

      {/* Classification des 4 Niveaux de Sources */}
      <div className="bg-stone-50 rounded-2xl p-6 border border-stone-200 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-stone-900 text-base flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#009E49]" />
            Hiérarchie Déontologique des Sources (4 Niveaux)
          </h3>
          <span className="text-xs font-semibold text-stone-500">Charte BMT26</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="bg-white p-4 rounded-xl border border-stone-200 space-y-1">
            <span className="font-bold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-[#009E49]" />
              Niveau 1 : Sources Officielles (Priorité absolue)
            </span>
            <p className="text-stone-600 leading-relaxed">
              Présidence du Faso, Gouvernement, État-Major Général des Armées (EMGA), AIB, RTB, ministères et institutions des pays membres de l'AES.
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-stone-200 space-y-1">
            <span className="font-bold text-blue-800 flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-blue-600" />
              Niveau 2 : Médias Reconnus
            </span>
            <p className="text-stone-600 leading-relaxed">
              Organes de presse établis avec journalistes identifiables, signatures reconnues et respect avéré des règles déontologiques.
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-stone-200 space-y-1">
            <span className="font-bold text-purple-800 flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-purple-600" />
              Niveau 3 : Sources Spécialisées & Experts
            </span>
            <p className="text-stone-600 leading-relaxed">
              Analystes identifiés, centres de recherche économique/agronomique et rapports techniques spécialisés.
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-stone-200 space-y-1">
            <span className="font-bold text-amber-800 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Niveau 4 : Réseaux Sociaux & Signalements
            </span>
            <p className="text-stone-600 leading-relaxed">
              Facebook, TikTok, X, messages WhatsApp. Traités comme des alertes ou objets d'analyse, <strong>jamais comme une preuve en soi</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* 6 Statuts d'Information */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 space-y-4 shadow-xs">
        <h3 className="font-bold text-stone-900 text-base flex items-center gap-2">
          <Scale className="w-4 h-4 text-[#EF2B2D]" />
          Les 6 Statuts Officiels de l'Information selon Veenem
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <span className="font-bold text-emerald-800 block">1. CONFIRMÉE</span>
            <span className="text-[11px] text-emerald-700 mt-0.5 block leading-tight">
              Source officielle ou multiples sources de Niveau 1/2 concordantes.
            </span>
          </div>

          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
            <span className="font-bold text-blue-800 block">2. PROBABLE</span>
            <span className="text-[11px] text-blue-700 mt-0.5 block leading-tight">
              Forte convergence mais attente de la formalisation officielle.
            </span>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
            <span className="font-bold text-amber-900 block">3. NON CONFIRMÉE</span>
            <span className="text-[11px] text-amber-700 mt-0.5 block leading-tight">
              Allégation circulant sans preuve tangible suffisante.
            </span>
          </div>

          <div className="p-3 rounded-xl bg-orange-50 border border-orange-200">
            <span className="font-bold text-orange-900 block">4. CONTESTÉE</span>
            <span className="text-[11px] text-orange-800 mt-0.5 block leading-tight">
              Divergences ou contradictions explicites entre les acteurs.
            </span>
          </div>

          <div className="p-3 rounded-xl bg-red-50 border border-red-200">
            <span className="font-bold text-red-900 block">5. FAUSSE / DÉMENTIE</span>
            <span className="text-[11px] text-red-700 mt-0.5 block leading-tight">
              Démenti formel des autorités ou incohérence factuelle démontrée.
            </span>
          </div>

          <div className="p-3 rounded-xl bg-stone-100 border border-stone-300">
            <span className="font-bold text-stone-800 block">6. INSUFFISANTE</span>
            <span className="text-[11px] text-stone-600 mt-0.5 block leading-tight">
              Données trop lacunaires pour conclure sans risque déontologique.
            </span>
          </div>
        </div>
      </div>

      {/* Official System Prompt Card */}
      <div className="bg-stone-900 text-stone-200 rounded-2xl p-6 border border-stone-800 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-mono uppercase text-[#FCD116] tracking-wider">
            Instruction Système Officielle Veenem v2.0
          </span>
          <span className="text-[11px] text-stone-400 font-mono">BlocMonde TV 26</span>
        </div>
        <pre className="font-mono text-xs text-stone-300 bg-stone-950 p-4 rounded-xl border border-stone-800 whitespace-pre-wrap leading-relaxed max-h-96 overflow-y-auto">
          {MEDO_SYSTEM_PROMPT}
        </pre>
      </div>
    </div>
  );
};


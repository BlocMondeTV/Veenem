import React, { useState } from "react";
import { ShieldCheck, Mail, MapPin, X, ExternalLink, HelpCircle } from "lucide-react";
import { MEDO_CONFIG } from "../constants";

interface FooterProps {
  onOpenSuggestion?: () => void;
  onOpenRating?: () => void;
  onOpenSubscription?: () => void;
  onOpenCommunity?: (tab?: "follow" | "collaborator") => void;
}

export const Footer: React.FC<FooterProps> = ({
  onOpenSuggestion,
  onOpenRating,
  onOpenSubscription,
  onOpenCommunity,
}) => {
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [supportModalOpen, setSupportModalOpen] = useState(false);

  return (
    <>
      <footer className="w-full border-t border-stone-200 dark:border-stone-800 bg-white/90 dark:bg-stone-900/90 backdrop-blur-xs py-4 px-4 text-center text-xs text-stone-600 dark:text-stone-400 mt-auto transition-colors duration-200">
        <div className="max-w-4xl mx-auto space-y-1.5">
          <div className="font-bold text-stone-900 dark:text-stone-100 tracking-tight flex items-center justify-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#EF2B2D]" />
            <span>BlocMonde TV 26 — Plateforme d'Information Officielle</span>
            <span className="w-2 h-2 rounded-full bg-[#009E49]" />
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Les analyses fournies sont générées par intelligence artificielle à titre informatif.
          </p>
          <div className="pt-1 flex flex-wrap items-center justify-center gap-2 sm:gap-3 text-[11px] text-stone-600 dark:text-stone-400 font-medium">
            <button
              onClick={() => setLegalModalOpen(true)}
              className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition"
            >
              Mentions légales & Confidentialité
            </button>
            <span className="text-stone-300 dark:text-stone-700">|</span>
            <button
              onClick={() => setSupportModalOpen(true)}
              className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition text-[#009E49] dark:text-[#00c95d] font-semibold"
            >
              Contact Support
            </button>
            {onOpenSuggestion && (
              <>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <button
                  onClick={onOpenSuggestion}
                  className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition text-emerald-600 dark:text-emerald-400 font-bold"
                >
                  Boîte à suggestions
                </button>
              </>
            )}
            {onOpenRating && (
              <>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <button
                  onClick={onOpenRating}
                  className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition text-amber-600 dark:text-amber-400 font-bold"
                >
                  Évaluer VEENEM ★
                </button>
              </>
            )}
            {onOpenSubscription && (
              <>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <button
                  onClick={onOpenSubscription}
                  className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition text-indigo-600 dark:text-indigo-400 font-bold"
                >
                  Forfaits & Accès
                </button>
              </>
            )}
            {onOpenCommunity && (
              <>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <button
                  onClick={() => onOpenCommunity("follow")}
                  className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition text-[#009E49] dark:text-[#00c95d] font-bold"
                >
                  Suivre VEENEM
                </button>
                <span className="text-stone-300 dark:text-stone-700">|</span>
                <button
                  onClick={() => onOpenCommunity("collaborator")}
                  className="hover:text-stone-900 dark:hover:text-stone-200 hover:underline cursor-pointer transition text-[#EF2B2D] font-bold"
                >
                  Devenir Collaborateur
                </button>
              </>
            )}
          </div>
        </div>
      </footer>

      {/* Modal Mentions Légales & Confidentialité */}
      {legalModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in">
          <div className="relative w-full max-w-lg bg-white dark:bg-stone-900 rounded-2xl shadow-2xl border border-stone-200 dark:border-stone-800 p-6 space-y-4 max-h-[88dvh] overflow-y-auto overscroll-y-contain touch-pan-y text-stone-900 dark:text-stone-100 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#009E49]" />
                <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm">Mentions légales & Confidentialité</h3>
              </div>
              <button
                onClick={() => setLegalModalOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-stone-600 dark:text-stone-300 space-y-3 leading-relaxed">
              <p>
                <strong>Éditeur officiel :</strong> BlocMonde TV 26 — Média panafricain patriotique basé à Ouagadougou, Burkina Faso. Slogan officiel : <em>« Patriotisme à vie 🇧🇫 »</em>.
              </p>
              <p>
                <strong>Concepteur & Auteur :</strong> Ouedraogo Alassane.
              </p>
              <p>
                <strong>Nature des analyses :</strong> Veenem est un assistant virtuel d'information et d'analyse géopolitique propulsé par BlocMonde TV 26. Les analyses fournies sont générées par intelligence artificielle à titre informatif et s'appuient sur une méthodologie rigoureuse de classification des sources en 4 niveaux.
              </p>
              <p>
                <strong>Protection des données :</strong> Les données échangées sont protégées selon les normes de confidentialité. Aucun échange n'est cédé à des tiers.
              </p>
              <div className="pt-2">
                <a
                  href="/privacy.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[#009E49] dark:text-[#00c95d] font-bold hover:underline"
                >
                  <span>Consulter la politique de confidentialité complète</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setLegalModalOpen(false)}
                className="px-4 py-1.5 bg-stone-900 dark:bg-stone-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-stone-900 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Contact Support */}
      {supportModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in">
          <div className="relative w-full max-w-md bg-white dark:bg-stone-900 rounded-2xl shadow-2xl border border-stone-200 dark:border-stone-800 p-6 space-y-4 max-h-[88dvh] overflow-y-auto overscroll-y-contain touch-pan-y text-stone-900 dark:text-stone-100 my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-[#EF2B2D]" />
                <h3 className="font-bold text-stone-900 dark:text-stone-100 text-sm">Contact Support — BlocMonde TV 26</h3>
              </div>
              <button
                onClick={() => setSupportModalOpen(false)}
                className="p-1 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-lg hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
                aria-label="Fermer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-stone-600 dark:text-stone-300 space-y-3 leading-relaxed">
              <p className="text-stone-700 dark:text-stone-300">
                Pour toute assistance technique, signalement déontologique ou contact avec la rédaction de BlocMonde TV 26 :
              </p>
              <div className="bg-stone-50 dark:bg-stone-800/80 border border-stone-200 dark:border-stone-700 rounded-xl p-3 space-y-2">
                <div className="flex items-center gap-2 text-stone-800 dark:text-stone-200 font-semibold">
                  <MapPin className="w-4 h-4 text-[#EF2B2D] flex-shrink-0" />
                  <span>Desk Rédaction BMT26 — Ouagadougou, Burkina Faso</span>
                </div>
                <div className="flex items-center gap-2 text-stone-800 dark:text-stone-200 font-semibold">
                  <Mail className="w-4 h-4 text-[#009E49] dark:text-[#00c95d] flex-shrink-0" />
                  <a href="mailto:alasslcrking@gmail.com" className="hover:underline text-emerald-700 dark:text-emerald-400">
                    alasslcrking@gmail.com
                  </a>
                </div>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Site officiel : <a href={MEDO_CONFIG.site} target="_blank" rel="noopener noreferrer" className="text-[#009E49] dark:text-[#00c95d] underline">{MEDO_CONFIG.site}</a> • Page Facebook : <strong>{MEDO_CONFIG.facebook}</strong>
              </p>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSupportModalOpen(false)}
                className="px-4 py-1.5 bg-stone-900 dark:bg-stone-100 hover:bg-stone-800 dark:hover:bg-white text-white dark:text-stone-900 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

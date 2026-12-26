import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  Zap,
  User,
  LogIn,
  CheckCircle2,
  X,
  Sparkles,
  ArrowRight,
  Globe,
  Radio,
  Lock,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import { MEDO_CONFIG } from "../constants";

interface WelcomeOnboardingModalProps {
  onOpenAuth: () => void;
}

export const WelcomeOnboardingModal: React.FC<WelcomeOnboardingModalProps> = ({
  onOpenAuth,
}) => {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    // Only prompt for first-time visitors who haven't chosen and aren't already authenticated
    if (typeof window !== "undefined") {
      const alreadyAnswered = localStorage.getItem("bmt26_onboarding_chosen");
      if (!alreadyAnswered && !user) {
        // Small delay for clean entrance
        const timer = setTimeout(() => {
          setIsOpen(true);
        }, 800);
        return () => clearTimeout(timer);
      }
    }
  }, [user]);

  const handleGuestChoice = () => {
    localStorage.setItem("bmt26_onboarding_chosen", "guest");
    setIsOpen(false);
  };

  const handleAuthChoice = () => {
    localStorage.setItem("bmt26_onboarding_chosen", "auth_prompted");
    setIsOpen(false);
    onOpenAuth();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs overflow-y-auto overscroll-contain animate-in fade-in duration-300">
      <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92dvh] overflow-y-auto overscroll-contain touch-pan-y shadow-2xl border border-stone-200 flex flex-col my-auto">
        {/* Top Flag Tri-Color Header Bar */}
        <div className="h-2 w-full flex flex-shrink-0">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        {/* Modal Banner */}
        <div className="bg-stone-950 p-6 text-white text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-10 font-black text-8xl pointer-events-none select-none text-[#FCD116]">
            ★
          </div>
          
          <button
            onClick={handleGuestChoice}
            className="absolute top-3 right-3 text-stone-400 hover:text-white p-1.5 rounded-full hover:bg-stone-850 transition"
            title="Passer et continuer sans compte"
          >
            <X className="w-5 h-5" />
          </button>

          {/* Official Emblem */}
          <div className="mx-auto w-14 h-14 rounded-2xl bg-gradient-to-br from-stone-900 to-stone-950 border-2 border-[#FCD116] p-1 flex items-center justify-center shadow-lg relative mb-3">
            <div className="absolute top-0 left-0 right-0 h-1/2 bg-[#EF2B2D] rounded-t-xl" />
            <div className="absolute bottom-0 left-0 right-0 h-1/2 bg-[#009E49] rounded-b-xl" />
            <span className="relative z-10 text-2xl font-black text-[#FCD116] drop-shadow-md">★</span>
          </div>

          <span className="text-[11px] font-bold uppercase tracking-widest text-[#FCD116] px-2.5 py-0.5 rounded-full bg-white/10 inline-block mb-1">
            BlocMonde TV 26 • Média Officiel
          </span>
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
            Bienvenue sur Veenem
          </h2>
          <p className="text-xs text-stone-300 max-w-sm mx-auto mt-1 font-light">
            L'intelligence artificielle souveraine au service de l'information certifiée et de la géopolitique sahélienne.
          </p>
        </div>

        {/* Body Selection Cards */}
        <div className="p-5 sm:p-6 space-y-4 bg-stone-50/70">
          <p className="text-xs font-semibold text-stone-600 text-center uppercase tracking-wider">
            Choisissez votre mode d'accès
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* 1. Mode Invité (Continuer sans compte) */}
            <div
              onClick={handleGuestChoice}
              className="bg-white p-4 rounded-2xl border-2 border-stone-200 hover:border-[#009E49] hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
            >
              <div>
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#009E49] flex items-center justify-center font-bold mb-3 border border-emerald-100 group-hover:scale-105 transition-transform">
                  <Zap className="w-5 h-5 text-[#009E49]" />
                </div>
                <h3 className="font-black text-sm text-stone-900 group-hover:text-[#009E49] transition-colors">
                  Continuer sans compte
                </h3>
                <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                  Accès public direct, immédiat et 100% gratuit. Zéro inscription, aucun mot de passe requis.
                </p>
                <ul className="mt-3 space-y-1 text-[11px] text-stone-600">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] flex-shrink-0" />
                    <span>Chat & Fact-checking direct</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] flex-shrink-0" />
                    <span>Veille Burkina & AES</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] flex-shrink-0" />
                    <span>Dépêches et alertes en direct</span>
                  </li>
                </ul>
              </div>

              <button className="mt-4 w-full py-2 bg-stone-100 group-hover:bg-[#009E49] group-hover:text-white text-stone-800 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1">
                <span>Accès Invité Direct</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* 2. Créer un compte / Se connecter */}
            <div
              onClick={handleAuthChoice}
              className="bg-white p-4 rounded-2xl border-2 border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition-all cursor-pointer flex flex-col justify-between group"
            >
              <div>
                <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center font-bold mb-3 border border-red-100 group-hover:scale-105 transition-transform">
                  <User className="w-5 h-5 text-[#EF2B2D]" />
                </div>
                <h3 className="font-black text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                  Compte / Connexion
                </h3>
                <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                  Sauvegarde de vos favoris, synchronisation cloud multi-écrans et accès aux rôles presse & admin.
                </p>
                <ul className="mt-3 space-y-1 text-[11px] text-stone-600">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#EF2B2D] flex-shrink-0" />
                    <span>Synchronisation Cloud Firestore</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#EF2B2D] flex-shrink-0" />
                    <span>Sauvegarde des vérifications</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#EF2B2D] flex-shrink-0" />
                    <span>Outils Journalistes & Admin</span>
                  </li>
                </ul>
              </div>

              <button className="mt-4 w-full py-2 bg-stone-900 group-hover:bg-[#EF2B2D] text-white rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 shadow-xs">
                <span>Créer ou Se connecter</span>
                <LogIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-3.5 bg-white border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-500">
          <span>{MEDO_CONFIG.slogan}</span>
          <button
            onClick={handleGuestChoice}
            className="text-stone-400 hover:text-stone-700 underline cursor-pointer"
          >
            Ne plus afficher au démarrage
          </button>
        </div>
      </div>
    </div>
  );
};

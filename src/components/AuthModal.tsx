import React, { useState } from "react";
import {
  X,
  ShieldCheck,
  User,
  Mail,
  Lock,
  LogIn,
  UserPlus,
  Zap,
  Globe,
  CheckCircle2,
  AlertCircle,
  Database,
  Radio,
  LogOut,
  PenTool,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import { AppUserRole } from "../firebase/index";

export interface AuthModalProps {
  onLoginSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({ onLoginSuccess }) => {
  const {
    user,
    profile,
    role,
    authModalOpen,
    setAuthModalOpen,
    loginGuest,
    loginGoogle,
    loginWithPassword,
    registerWithPassword,
    logout,
    setUserRoleState,
    isCloudConnected,
  } = useAuth();

  const [tab, setTab] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [country, setCountry] = useState("");
  const [city, setCity] = useState("");
  const [selectedRole, setSelectedRole] = useState<AppUserRole>(role || "public");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!authModalOpen) return null;

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginGoogle(selectedRole);
      setSuccess("Connecté avec succès via Google ! Redirection vers votre Tableau de bord...");
      onLoginSuccess?.();
      setTimeout(() => setAuthModalOpen(false), 900);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Erreur de connexion avec Google.");
    } finally {
      setLoading(false);
    }
  };

  const handleGuestSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await loginGuest(selectedRole);
      setSuccess("Connecté en tant que Citoyen Souverain ! Redirection vers votre Tableau de bord...");
      onLoginSuccess?.();
      setTimeout(() => setAuthModalOpen(false), 800);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Impossible de démarrer la session anonyme.");
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      if (tab === "login") {
        await loginWithPassword(email, password);
        setSuccess("Connexion réussie ! Redirection vers votre Tableau de bord...");
      } else {
        if (!displayName.trim()) {
          throw new Error("Veuillez renseigner votre nom complet.");
        }
        const nameParts = displayName.trim().split(/\s+/).filter(Boolean);
        await registerWithPassword(email, password, displayName.trim(), selectedRole, {
          firstName: nameParts[0] || displayName.trim(),
          lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
          country: country.trim() || undefined,
          city: city.trim() || undefined,
        });
        setSuccess("Compte créé avec succès ! Bienvenue sur le Tableau de bord BlocMonde TV 26...");
      }
      onLoginSuccess?.();
      setTimeout(() => setAuthModalOpen(false), 900);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Une erreur est survenue lors de l'authentification.");
    } finally {
      setLoading(false);
    }
  };

  const handleRoleChange = async (newRole: AppUserRole) => {
    setSelectedRole(newRole);
    if (user) {
      try {
        await setUserRoleState(newRole);
        setSuccess(`Rôle mis à jour : ${newRole === "journalist" ? "Journaliste Rédaction" : newRole === "supervisor" ? "Superviseur BMT26" : "Grand Public"}`);
      } catch (err: any) {
        setError(err.message);
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-md max-h-[92dvh] overflow-hidden flex flex-col relative my-auto">
        {/* Tricolor Header Bar */}
        <div className="h-1.5 w-full flex flex-shrink-0">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        {/* Modal Top Bar */}
        <div className="p-5 pb-3 border-b border-stone-100 flex items-center justify-between bg-stone-50/50 flex-shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-stone-900 text-amber-400 flex items-center justify-center font-bold shadow-xs">
              <ShieldCheck className="w-5 h-5 text-[#FCD116]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-stone-900 flex items-center gap-1.5">
                Authentification & Firestore
              </h2>
              <p className="text-xs text-stone-500 flex items-center gap-1">
                <Database className="w-3 h-3 text-emerald-600" />
                Base de données en nuage sécurisée
              </p>
            </div>
          </div>
          <button
            onClick={() => setAuthModalOpen(false)}
            className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cloud Status Indicator */}
        <div className="px-5 py-2 bg-emerald-50/80 border-b border-emerald-100 flex items-center justify-between text-xs text-emerald-800 flex-shrink-0">
          <div className="flex items-center gap-1.5 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Cloud Firestore : {isCloudConnected ? "Connecté en direct" : "Actif (Région Europe-West)"}</span>
          </div>
          <span className="text-[10px] font-mono bg-emerald-100/60 px-1.5 py-0.5 rounded border border-emerald-200">
            gen-lang-client-0743142625
          </span>
        </div>

        {/* Body Content */}
        <div className="p-5 flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-600" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-emerald-600" />
              <span>{success}</span>
            </div>
          )}

          {/* User Already Logged In View */}
          {user ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                    Compte connecté
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full font-bold bg-stone-900 text-amber-300">
                    {user.isAnonymous ? "Anonyme Souverain" : "Identifié"}
                  </span>
                </div>
                <div className="flex items-center gap-3 pt-1">
                  <div className="w-11 h-11 rounded-full bg-red-600 text-white font-bold flex items-center justify-center text-base shadow-xs">
                    {user.displayName ? user.displayName.slice(0, 2).toUpperCase() : "BF"}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-stone-900 truncate">
                      {user.displayName || "Citoyen Souverain"}
                    </p>
                    <p className="text-xs text-stone-500 truncate">
                      {user.email || `ID: ${user.uid.slice(0, 16)}...`}
                    </p>
                  </div>
                </div>
              </div>

              {/* Role Selection */}
              <div className="space-y-2">
                <label className="text-xs font-bold text-stone-700 block">
                  Rôle applicatif et privilèges :
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleRoleChange("public")}
                    className={`p-2.5 rounded-xl border text-xs text-left font-medium transition-all cursor-pointer ${
                      role === "public"
                        ? "border-emerald-600 bg-emerald-50/70 text-emerald-900 font-bold shadow-2xs"
                        : "border-stone-200 hover:border-stone-300 text-stone-700 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Grand Public</span>
                      {role === "public" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />}
                    </div>
                    <span className="text-[10px] text-stone-500 block mt-0.5">
                      Consultation & signalement
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRoleChange("journalist")}
                    className={`p-2.5 rounded-xl border text-xs text-left font-medium transition-all cursor-pointer ${
                      role === "journalist"
                        ? "border-[#EF2B2D] bg-red-50/70 text-red-900 font-bold shadow-2xs"
                        : "border-stone-200 hover:border-stone-300 text-stone-700 bg-white"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold">Journaliste BMT26</span>
                      {role === "journalist" && <CheckCircle2 className="w-3.5 h-3.5 text-[#EF2B2D]" />}
                    </div>
                    <span className="text-[10px] text-stone-500 block mt-0.5">
                      Rédaction & dépêches
                    </span>
                  </button>
                </div>
              </div>

              {/* Logout Button */}
              <button
                type="button"
                onClick={logout}
                className="w-full py-2.5 px-4 rounded-xl border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4 text-stone-500" />
                Se déconnecter
              </button>
            </div>
          ) : (
            <>
              {/* Instant Guest / Anonymous Access */}
              <button
                type="button"
                onClick={handleGuestSignIn}
                disabled={loading}
                className="w-full py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Zap className="w-4 h-4 text-[#FCD116]" />
                Accès Immédiat Souverain (Session Anonyme)
              </button>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-stone-200"></div>
                <span className="flex-shrink mx-3 text-[11px] font-semibold text-stone-400 uppercase tracking-wider">
                  ou avec un compte
                </span>
                <div className="flex-grow border-t border-stone-200"></div>
              </div>

              {/* Google Sign In */}
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full py-2.5 px-4 border border-stone-300 hover:border-stone-400 bg-white hover:bg-stone-50 rounded-xl text-xs font-semibold text-stone-700 flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                Continuer avec Google
              </button>

              {/* Login / Register Tabs */}
              <div className="flex border-b border-stone-200 pt-2">
                <button
                  type="button"
                  onClick={() => setTab("login")}
                  className={`flex-1 pb-2 text-xs font-bold border-b-2 text-center transition-colors cursor-pointer ${
                    tab === "login"
                      ? "border-[#EF2B2D] text-[#EF2B2D]"
                      : "border-transparent text-stone-500 hover:text-stone-800"
                  }`}
                >
                  Connexion Email
                </button>
                <button
                  type="button"
                  onClick={() => setTab("register")}
                  className={`flex-1 pb-2 text-xs font-bold border-b-2 text-center transition-colors cursor-pointer ${
                    tab === "register"
                      ? "border-[#EF2B2D] text-[#EF2B2D]"
                      : "border-transparent text-stone-500 hover:text-stone-800"
                  }`}
                >
                  Créer un compte
                </button>
              </div>

              {/* Email Form */}
              <form onSubmit={handleEmailAuth} className="space-y-3 pt-1">
                {tab === "register" && (
                  <div>
                    <label className="text-xs font-semibold text-stone-700 block mb-1">
                      Nom complet ou Indicatif
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        required
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="Ex: Ouedraogo Souverain"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-hidden focus:ring-2 focus:ring-[#EF2B2D] bg-stone-50/50"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="text-xs font-semibold text-stone-700 block mb-1">
                    Adresse Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="votre.email@exemple.bf"
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-hidden focus:ring-2 focus:ring-[#EF2B2D] bg-stone-50/50"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold text-stone-700 block mb-1">
                    Mot de passe
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      minLength={6}
                      className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-hidden focus:ring-2 focus:ring-[#EF2B2D] bg-stone-50/50"
                    />
                  </div>
                </div>

                {tab === "register" && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Pays (optionnel)
                        </label>
                        <input
                          type="text"
                          value={country}
                          onChange={(e) => setCountry(e.target.value)}
                          placeholder="Ex: Burkina Faso"
                          className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-hidden focus:ring-2 focus:ring-[#EF2B2D] bg-stone-50/50"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-stone-700 block mb-1">
                          Ville (optionnel)
                        </label>
                        <input
                          type="text"
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="Ex: Ouagadougou"
                          className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-hidden focus:ring-2 focus:ring-[#EF2B2D] bg-stone-50/50"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-stone-700 block mb-1">
                        Rôle souhaité
                      </label>
                      <select
                        value={selectedRole}
                        onChange={(e) => setSelectedRole(e.target.value as AppUserRole)}
                        className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 focus:outline-hidden focus:ring-2 focus:ring-[#EF2B2D] bg-stone-50/50"
                      >
                        <option value="public">Grand Public & Citoyen</option>
                        <option value="journalist">Journaliste Rédaction BMT26</option>
                        <option value="supervisor">Superviseur Éditorial</option>
                      </select>
                    </div>
                  </>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 bg-[#EF2B2D] hover:bg-[#c91e20] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer mt-2"
                >
                  {tab === "login" ? (
                    <>
                      <LogIn className="w-4 h-4" />
                      Se connecter
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" />
                      Créer mon compte
                    </>
                  )}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

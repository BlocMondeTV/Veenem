import React, { useState, useEffect } from "react";
import {
  X,
  Bell,
  Users,
  Handshake,
  CheckCircle2,
  AlertTriangle,
  MapPin,
  Mail,
  Phone,
  Building2,
  Briefcase,
  UserCheck,
  UserMinus,
  Loader2,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";

interface CommunityEngageModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: "follow" | "collaborator";
}

const CHANNEL_OPTIONS = [
  { id: "actualites", label: "Actualités quotidiennes" },
  { id: "alertes", label: "Alertes & Dernière minute" },
  { id: "direct", label: "Direct Radio & TV" },
  { id: "analyses", label: "Analyses AES & Internationales" },
];

export const CommunityEngageModal: React.FC<CommunityEngageModalProps> = ({
  isOpen,
  onClose,
  initialTab = "follow",
}) => {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<"follow" | "collaborator">(initialTab);

  // Suivre VEENEM state
  const [followName, setFollowName] = useState("");
  const [followEmail, setFollowEmail] = useState("");
  const [followCountry, setFollowCountry] = useState("");
  const [followCity, setFollowCity] = useState("");
  const [selectedChannels, setSelectedChannels] = useState<string[]>(["actualites", "alertes"]);
  const [followLoading, setFollowLoading] = useState(false);
  const [followFeedback, setFollowFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [isFollowingConfirmed, setIsFollowingConfirmed] = useState(false);

  // Collaborateur & Partenaire state
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [country, setCountry] = useState("");
  const [skillDomain, setSkillDomain] = useState("");
  const [desiredRole, setDesiredRole] = useState("");
  const [collabEmail, setCollabEmail] = useState("");
  const [collabPhone, setCollabPhone] = useState("");
  const [organization, setOrganization] = useState("");
  const [motivation, setMotivation] = useState("");
  const [collabLoading, setCollabLoading] = useState(false);
  const [collabFeedback, setCollabFeedback] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (profile || user) {
      const display = profile?.displayName || user?.displayName || "";
      const parts = display.trim().split(/\s+/).filter(Boolean);
      if (!followName && display) setFollowName(display);
      if (!followEmail && (profile?.email || user?.email)) setFollowEmail(profile?.email || user?.email || "");
      if (!followCountry && profile?.country) setFollowCountry(profile.country);
      if (!followCity && profile?.city) setFollowCity(profile.city);

      if (!firstName) setFirstName(profile?.firstName || parts[0] || "");
      if (!lastName) setLastName(profile?.lastName || (parts.length > 1 ? parts.slice(1).join(" ") : ""));
      if (!country && profile?.country) setCountry(profile.country);
      if (!collabEmail && (profile?.email || user?.email)) setCollabEmail(profile?.email || user?.email || "");
    }
  }, [isOpen, user, profile]);

  if (!isOpen) return null;

  const toggleChannel = (id: string) => {
    setSelectedChannels((prev) =>
      prev.includes(id) ? (prev.length > 1 ? prev.filter((c) => c !== id) : prev) : [...prev, id]
    );
  };

  const handleFollowSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFollowLoading(true);
    setFollowFeedback(null);
    try {
      const res = await fetch("/api/community/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user && !user.isAnonymous ? user.uid : undefined,
          name: followName.trim(),
          email: followEmail.trim() || undefined,
          country: followCountry.trim() || undefined,
          city: followCity.trim() || undefined,
          source: "web",
          channels: selectedChannels,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Impossible d'enregistrer votre abonnement.");
      }
      setIsFollowingConfirmed(true);
      setFollowFeedback({
        success: true,
        message: "Vous suivez désormais VEENEM — BlocMonde TV 26. Votre inscription est enregistrée dans notre base officielle.",
      });
    } catch (err: any) {
      setFollowFeedback({
        success: false,
        message: err.message || "Erreur lors de l'enregistrement.",
      });
    } finally {
      setFollowLoading(false);
    }
  };

  const handleUnfollow = async () => {
    if (!followEmail.trim() && !(user && !user.isAnonymous)) {
      setFollowFeedback({
        success: false,
        message: "Veuillez renseigner l'adresse e-mail utilisée lors de votre abonnement pour vous désabonner.",
      });
      return;
    }
    setFollowLoading(true);
    setFollowFeedback(null);
    try {
      const res = await fetch("/api/community/unfollow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user && !user.isAnonymous ? user.uid : undefined,
          email: followEmail.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Aucun abonnement actif trouvé pour ces coordonnées.");
      }
      setIsFollowingConfirmed(false);
      setFollowFeedback({
        success: true,
        message: "Votre désabonnement a bien été pris en compte.",
      });
    } catch (err: any) {
      setFollowFeedback({
        success: false,
        message: err.message || "Erreur lors du désabonnement.",
      });
    } finally {
      setFollowLoading(false);
    }
  };

  const handleCollaboratorSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCollabLoading(true);
    setCollabFeedback(null);
    try {
      const res = await fetch("/api/community/collaborators", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user && !user.isAnonymous ? user.uid : undefined,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          country: country.trim(),
          skillDomain: skillDomain.trim(),
          desiredRole: desiredRole.trim(),
          email: collabEmail.trim() || undefined,
          phone: collabPhone.trim() || undefined,
          organization: organization.trim() || undefined,
          motivation: motivation.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Impossible d'envoyer votre candidature.");
      }
      setCollabFeedback({
        success: true,
        message: `Candidature transmise avec succès à la Direction Générale de VEENEM (statut : En attente d'examen).`,
      });
      setSkillDomain("");
      setDesiredRole("");
      setMotivation("");
    } catch (err: any) {
      setCollabFeedback({
        success: false,
        message: err.message || "Erreur lors de l'envoi de votre candidature.",
      });
    } finally {
      setCollabLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs overflow-y-auto animate-in fade-in">
      <div className="relative w-full max-w-xl bg-white dark:bg-stone-900 rounded-2xl sm:rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden max-h-[90dvh] flex flex-col my-auto">
        {/* Liseré tricolore */}
        <div className="h-1.5 w-full flex shrink-0">
          <div className="w-1/2 bg-[#EF2B2D]" />
          <div className="w-1/2 bg-[#009E49]" />
        </div>

        {/* En-tête compact */}
        <div className="px-5 py-4 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-stone-950 text-[#FCD116] flex items-center justify-center">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-stone-900 dark:text-stone-100 leading-tight">
                Communauté VEENEM — BlocMonde TV 26
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Abonnements officiels & candidatures collaborateurs
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sélecteur d'onglets */}
        <div className="grid grid-cols-2 border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950/60 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab("follow")}
            className={`py-3 px-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === "follow"
                ? "border-[#009E49] text-[#009E49] bg-white dark:bg-stone-900"
                : "border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
            }`}
          >
            <Bell className="w-4 h-4" />
            <span>Suivre VEENEM</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("collaborator")}
            className={`py-3 px-3 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 border-b-2 transition cursor-pointer ${
              activeTab === "collaborator"
                ? "border-[#EF2B2D] text-[#EF2B2D] bg-white dark:bg-stone-900"
                : "border-transparent text-stone-500 hover:text-stone-800 dark:hover:text-stone-200"
            }`}
          >
            <Handshake className="w-4 h-4" />
            <span>Collaborer / Partenaire</span>
          </button>
        </div>

        {/* Contenu défilant */}
        <div className="p-5 overflow-y-auto overscroll-y-contain touch-pan-y space-y-4">
          {activeTab === "follow" ? (
            <form onSubmit={handleFollowSubmit} className="space-y-4">
              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                Rejoignez les abonnés officiels de <strong>VEENEM — BlocMonde TV 26</strong> pour recevoir nos actualités vérifiées, alertes AES et éditions spéciales.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Nom complet *
                  </label>
                  <input
                    type="text"
                    required
                    value={followName}
                    onChange={(e) => setFollowName(e.target.value)}
                    placeholder="Ex: Aminata Ouédraogo"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#009E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Adresse e-mail
                  </label>
                  <input
                    type="email"
                    value={followEmail}
                    onChange={(e) => setFollowEmail(e.target.value)}
                    placeholder="exemple@domaine.com"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#009E49]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Pays (optionnel)
                  </label>
                  <input
                    type="text"
                    value={followCountry}
                    onChange={(e) => setFollowCountry(e.target.value)}
                    placeholder="Ex: Burkina Faso"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#009E49]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Ville (optionnel)
                  </label>
                  <input
                    type="text"
                    value={followCity}
                    onChange={(e) => setFollowCity(e.target.value)}
                    placeholder="Ex: Ouagadougou"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#009E49]"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1.5">
                  Thématiques suivies
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CHANNEL_OPTIONS.map((ch) => {
                    const checked = selectedChannels.includes(ch.id);
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => toggleChannel(ch.id)}
                        className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold transition flex items-center justify-between cursor-pointer ${
                          checked
                            ? "border-[#009E49] bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300"
                            : "border-stone-200 dark:border-stone-800 text-stone-600 dark:text-stone-400"
                        }`}
                      >
                        <span>{ch.label}</span>
                        {checked && <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {followFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    followFeedback.success
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
                      : "bg-red-50 border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300"
                  }`}
                >
                  {followFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{followFeedback.message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleUnfollow}
                  disabled={followLoading}
                  className="px-3.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  <span>Se désabonner</span>
                </button>
                <button
                  type="submit"
                  disabled={followLoading}
                  className="px-5 py-2.5 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {followLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                  <span>{isFollowingConfirmed ? "Mettre à jour mon suivi" : "Suivre VEENEM"}</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleCollaboratorSubmit} className="space-y-3.5">
              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                Vous souhaitez collaborer avec <strong>VEENEM — BlocMonde TV 26</strong> (journaliste, correspondant, analyste, technicien ou partenaire) ? Soumettez votre profil à la Direction Générale.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Prénom *
                  </label>
                  <input
                    type="text"
                    required
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Votre prénom"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Nom *
                  </label>
                  <input
                    type="text"
                    required
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Votre nom"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    <MapPin className="w-3 h-3 inline mr-1" />
                    Pays *
                  </label>
                  <input
                    type="text"
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="Ex: Burkina Faso, Mali, Niger..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    <Briefcase className="w-3 h-3 inline mr-1" />
                    Domaine de compétence *
                  </label>
                  <input
                    type="text"
                    required
                    value={skillDomain}
                    onChange={(e) => setSkillDomain(e.target.value)}
                    placeholder="Ex: Journalisme, Fact-Checking, Tech IA..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    Fonction souhaitée *
                  </label>
                  <input
                    type="text"
                    required
                    value={desiredRole}
                    onChange={(e) => setDesiredRole(e.target.value)}
                    placeholder="Ex: Correspondant régional, Partenaire média"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    <Building2 className="w-3 h-3 inline mr-1" />
                    Organisation (optionnel)
                  </label>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Média, collectif ou indépendant"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    <Mail className="w-3 h-3 inline mr-1" />
                    E-mail professionnel (volontaire)
                  </label>
                  <input
                    type="email"
                    value={collabEmail}
                    onChange={(e) => setCollabEmail(e.target.value)}
                    placeholder="contact@exemple.org"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                    <Phone className="w-3 h-3 inline mr-1" />
                    Téléphone / WhatsApp (volontaire)
                  </label>
                  <input
                    type="tel"
                    value={collabPhone}
                    onChange={(e) => setCollabPhone(e.target.value)}
                    placeholder="+226 XX XX XX XX"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-700 dark:text-stone-300 mb-1">
                  Présentation & proposition de collaboration (optionnel)
                </label>
                <textarea
                  rows={3}
                  value={motivation}
                  onChange={(e) => setMotivation(e.target.value)}
                  placeholder="Décrivez brièvement votre expérience et comment vous souhaitez contribuer à VEENEM..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 text-stone-900 dark:text-stone-100 outline-none focus:border-[#EF2B2D] resize-y"
                />
              </div>

              {collabFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
                    collabFeedback.success
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
                      : "bg-red-50 border-red-200 text-red-700 dark:bg-red-950/40 dark:border-red-800 dark:text-red-300"
                  }`}
                >
                  {collabFeedback.success ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{collabFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={collabLoading}
                  className="px-5 py-2.5 rounded-xl bg-[#EF2B2D] hover:bg-[#d32224] text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {collabLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Handshake className="w-4 h-4" />}
                  <span>Envoyer ma candidature</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

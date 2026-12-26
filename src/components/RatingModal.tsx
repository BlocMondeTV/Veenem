import React, { useState, useEffect } from "react";
import {
  X,
  Star,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  Send,
  ThumbsUp,
  Award,
} from "lucide-react";
import { VeenemRating, VeenemRatingStats } from "../types";
import { useAuth } from "../firebase/AuthContext";

interface RatingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRatingSubmitted?: () => void;
}

export const RatingModal: React.FC<RatingModalProps> = ({ isOpen, onClose, onRatingSubmitted }) => {
  const { user, profile } = useAuth();
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [accuracy, setAccuracy] = useState<number>(5);
  const [speed, setSpeed] = useState<number>(5);
  const [aesCoverage, setAesCoverage] = useState<number>(5);
  const [clarity, setClarity] = useState<number>(5);
  const [comment, setComment] = useState<string>("");
  const [userName, setUserName] = useState<string>("");
  const [userContact, setUserContact] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [stats, setStats] = useState<VeenemRatingStats | null>(null);

  useEffect(() => {
    if (user || profile) {
      setUserName((profile as any)?.name || profile?.displayName || user?.displayName || "");
      setUserContact(user?.email || profile?.email || "");
    }
  }, [user, profile]);

  useEffect(() => {
    if (isOpen) {
      fetch("/api/ratings")
        .then((res) => res.json())
        .then((data) => {
          if (data.success) {
            setStats({
              ratings: data.ratings || [],
              average: data.average || 5.0,
              count: data.count || 0,
              breakdown: data.breakdown || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 },
            });
          }
        })
        .catch((err) => console.warn("Failed to load ratings:", err));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!comment.trim() || comment.trim().length < 5) {
      setErrorMessage("Veuillez rédiger un court avis (au moins 5 caractères).");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user?.uid || `guest_${Date.now()}`,
          userName: userName.trim() || "Auditeur BMT26",
          userContact: userContact.trim() || undefined,
          rating,
          criteria: {
            accuracy,
            speed,
            aesCoverage,
            clarity,
          },
          comment: comment.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erreur lors de l'enregistrement de votre avis.");
      }

      setSuccessMessage(data.message || "Votre avis a été enregistré avec succès !");
      if (onRatingSubmitted) onRatingSubmitted();

      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
      }, 2500);
    } catch (err: any) {
      setErrorMessage(err.message || "Une erreur est survenue.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const starLabels: Record<number, string> = {
    1: "Médiocre — Réponses insatisfaisantes",
    2: "Passable — Nombreuses imprécisions",
    3: "Bien — Réponses correctes mais perfectibles",
    4: "Très bien — Précis, rapide et documenté",
    5: "Excellent — Outil indispensable et rigoureux",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-xs animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rating-modal-title"
    >
      <div className="relative w-full max-w-xl bg-white dark:bg-stone-900 rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden text-stone-900 dark:text-stone-100 flex flex-col max-h-[92vh]">
        {/* Top Flag Stripe */}
        <div className="h-1.5 w-full flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        {/* Modal Header */}
        <div className="p-4 sm:p-6 pb-3 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/logo-bmt26.png"
              alt="Logo Officiel VEENEM BlocMonde TV 26"
              className="w-10 h-10 rounded-xl object-contain bg-stone-950 p-1 border border-stone-800 flex-shrink-0"
              width="40"
              height="40"
            />
            <div>
              <div className="flex items-center gap-2">
                <h2 id="rating-modal-title" className="text-base sm:text-lg font-black tracking-tight uppercase">
                  Noter VEENEM
                </h2>
                <span className="text-[10px] bg-[#009E49]/10 text-[#009E49] font-bold px-2 py-0.5 rounded-full border border-[#009E49]/20">
                  RETOUR CITOYEN
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Administration VEENEM — BlocMonde TV 26
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-stone-400 hover:text-stone-600 dark:hover:text-stone-200 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Global Community Rating Header */}
          {stats && (
            <div className="bg-amber-50 dark:bg-amber-950/20 p-3.5 rounded-2xl border border-amber-200 dark:border-amber-800/40 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="text-2xl font-black text-amber-600 dark:text-amber-400">
                  {stats.average}
                  <span className="text-xs font-normal text-stone-500">/5</span>
                </div>
                <div>
                  <div className="flex items-center gap-1 text-amber-500">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= Math.round(stats.average) ? "fill-amber-400 text-amber-500" : "text-stone-300 dark:text-stone-700"
                        }`}
                      />
                    ))}
                  </div>
                  <div className="text-[11px] text-stone-500 dark:text-stone-400">
                    Moyenne certifiée sur {stats.count} avis auditeurs
                  </div>
                </div>
              </div>
              <span className="text-[10px] uppercase font-bold text-stone-500 bg-white dark:bg-stone-900 px-2 py-1 rounded-lg border border-stone-200 dark:border-stone-800">
                BlocMonde TV 26
              </span>
            </div>
          )}

          {successMessage ? (
            <div className="bg-[#009E49]/10 border border-[#009E49]/30 rounded-2xl p-6 text-center space-y-2 animate-in zoom-in-95">
              <CheckCircle2 className="w-12 h-12 text-[#009E49] mx-auto" />
              <h3 className="text-base font-bold text-[#009E49]">Merci pour votre évaluation !</h3>
              <p className="text-xs text-stone-600 dark:text-stone-300">{successMessage}</p>
              <p className="text-[11px] text-stone-500">
                Votre avis a été transmis à la direction de BlocMonde TV 26 pour perfectionner VEENEM.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Star Rating Selector */}
              <div className="text-center py-2 bg-stone-50 dark:bg-stone-850 rounded-2xl border border-stone-200 dark:border-stone-800">
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider block mb-2">
                  Votre appréciation générale
                </label>
                <div className="flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((starVal) => {
                    const activeVal = hoverRating || rating;
                    return (
                      <button
                        type="button"
                        key={starVal}
                        onMouseEnter={() => setHoverRating(starVal)}
                        onMouseLeave={() => setHoverRating(0)}
                        onClick={() => setRating(starVal)}
                        className="p-1 focus:outline-hidden transition-transform hover:scale-115 cursor-pointer"
                        aria-label={`Noter ${starVal} sur 5`}
                      >
                        <Star
                          className={`w-8 h-8 transition ${
                            starVal <= activeVal
                              ? "fill-amber-400 text-amber-500 filter drop-shadow-xs"
                              : "text-stone-300 dark:text-stone-700 hover:text-amber-300"
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs font-medium text-stone-600 dark:text-stone-300 mt-2">
                  {starLabels[hoverRating || rating]}
                </p>
              </div>

              {/* 4 Detailed Criteria */}
              <div>
                <label className="text-xs font-bold text-stone-700 dark:text-stone-300 uppercase tracking-wider block mb-2">
                  Critères d'évaluation détaillés
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-2.5 bg-stone-50 dark:bg-stone-850 rounded-xl border border-stone-200 dark:border-stone-800">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold">Fiabilité des faits</span>
                      <span className="font-bold text-amber-500">{accuracy}/5</span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={accuracy}
                      onChange={(e) => setAccuracy(Number(e.target.value))}
                      className="w-full accent-[#009E49] cursor-pointer"
                    />
                  </div>

                  <div className="p-2.5 bg-stone-50 dark:bg-stone-850 rounded-xl border border-stone-200 dark:border-stone-800">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold">Rapidité des réponses</span>
                      <span className="font-bold text-amber-500">{speed}/5</span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={speed}
                      onChange={(e) => setSpeed(Number(e.target.value))}
                      className="w-full accent-[#009E49] cursor-pointer"
                    />
                  </div>

                  <div className="p-2.5 bg-stone-50 dark:bg-stone-850 rounded-xl border border-stone-200 dark:border-stone-800">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold">Couverture AES & Burkina</span>
                      <span className="font-bold text-amber-500">{aesCoverage}/5</span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={aesCoverage}
                      onChange={(e) => setAesCoverage(Number(e.target.value))}
                      className="w-full accent-[#009E49] cursor-pointer"
                    />
                  </div>

                  <div className="p-2.5 bg-stone-50 dark:bg-stone-850 rounded-xl border border-stone-200 dark:border-stone-800">
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold">Clarté journalistique</span>
                      <span className="font-bold text-amber-500">{clarity}/5</span>
                    </div>
                    <input
                      type="range"
                      min="1"
                      max="5"
                      value={clarity}
                      onChange={(e) => setClarity(Number(e.target.value))}
                      className="w-full accent-[#009E49] cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              {/* Comment Textarea */}
              <div>
                <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                  Votre avis ou commentaire libre *
                </label>
                <textarea
                  rows={3}
                  placeholder="Partagez votre retour d'expérience avec VEENEM, ce qui vous a plu et vos pistes d'amélioration..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#009E49]"
                />
              </div>

              {/* Name & Contact */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    Votre nom ou prénom
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Ousmane Ouédraogo"
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#009E49]"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-stone-700 dark:text-stone-300 block mb-1">
                    Contact ou téléphone (optionnel)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: +226 70 00 00 00 ou email"
                    value={userContact}
                    onChange={(e) => setUserContact(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-[#009E49]"
                  />
                </div>
              </div>

              {errorMessage && (
                <div className="bg-[#EF2B2D]/10 border border-[#EF2B2D]/30 p-2.5 rounded-xl text-xs text-[#EF2B2D] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-3">
                <span className="text-[11px] text-stone-500">
                  Transmis directement à la direction de BlocMonde TV 26.
                </span>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-6 py-2.5 bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold rounded-xl transition shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? "Transmission..." : "Envoyer mon avis"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

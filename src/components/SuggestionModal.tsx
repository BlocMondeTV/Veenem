import React, { useState } from "react";
import { X, Send, Sparkles, CheckCircle2, AlertCircle, MessageSquarePlus } from "lucide-react";

interface SuggestionModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const SuggestionModal: React.FC<SuggestionModalProps> = ({ isOpen, onClose }) => {
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [category, setCategory] = useState<
    "Amélioration des réponses" | "Signalement de source" | "Fonctionnalité souhaitée" | "Partenariat / Rédaction" | "Autre"
  >("Amélioration des réponses");
  const [suggestion, setSuggestion] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage("Veuillez renseigner votre nom ou pseudonyme.");
      return;
    }
    if (!suggestion.trim() || suggestion.trim().length < 10) {
      setErrorMessage("Veuillez détailler votre suggestion (au moins 10 caractères).");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          contact: contact.trim() || undefined,
          category,
          suggestion: suggestion.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok || !data.success) {
        throw new Error(data.error || "Erreur lors de la transmission de la suggestion.");
      }

      setSuccessMessage(data.message || "Votre suggestion a bien été transmise à l'administration de VEENEM.");
      setName("");
      setContact("");
      setSuggestion("");
      setTimeout(() => {
        setSuccessMessage(null);
        onClose();
      }, 2500);
    } catch (err: any) {
      setErrorMessage(err.message || "Une erreur inattendue est survenue.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="suggestion-modal-title"
    >
      <div className="relative w-full max-w-lg bg-white dark:bg-stone-900 rounded-3xl shadow-2xl border border-stone-200 dark:border-stone-800 overflow-hidden text-stone-900 dark:text-stone-100 flex flex-col max-h-[90vh]">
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
              <h2 id="suggestion-modal-title" className="text-sm sm:text-base font-black tracking-tight uppercase">
                Boîte à Suggestions
              </h2>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Administration VEENEM — BlocMonde TV 26
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 rounded-xl hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer"
            aria-label="Fermer la boîte de suggestions"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4">
          <div className="bg-stone-50 dark:bg-stone-800/60 p-3 rounded-2xl border border-stone-200/80 dark:border-stone-700/80 text-xs text-stone-600 dark:text-stone-300 leading-relaxed flex items-start gap-2.5">
            <MessageSquarePlus className="w-4 h-4 text-[#009E49] flex-shrink-0 mt-0.5" />
            <span>
              Vos retours façonnent directement l'évolution de VEENEM. Vos remarques et suggestions sont lues avec rigueur par la rédaction et les équipes techniques de BlocMonde TV 26.
            </span>
          </div>

          {successMessage ? (
            <div className="py-8 px-4 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <h3 className="font-black text-sm text-stone-900 dark:text-white">
                Suggestion reçue avec succès !
              </h3>
              <p className="text-xs text-stone-500 dark:text-stone-400 max-w-sm mx-auto leading-relaxed">
                {successMessage}
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Nom / Pseudonyme */}
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                  Nom ou Pseudonyme <span className="text-[#EF2B2D]">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex : Citoyen Ouedraogo, Journaliste BMT, Auditeur..."
                  required
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 focus:outline-hidden focus:ring-2 focus:ring-[#009E49] text-stone-900 dark:text-stone-100"
                />
              </div>

              {/* Contact (optionnel) */}
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                  Email ou Téléphone (optionnel)
                </label>
                <input
                  type="text"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Pour vous tenir informé de la suite donnée..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 focus:outline-hidden focus:ring-2 focus:ring-[#009E49] text-stone-900 dark:text-stone-100"
                />
              </div>

              {/* Catégorie */}
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                  Domaine de la proposition
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 focus:outline-hidden focus:ring-2 focus:ring-[#009E49] text-stone-900 dark:text-stone-100 cursor-pointer"
                >
                  <option value="Amélioration des réponses">Amélioration des réponses & analyses IA</option>
                  <option value="Signalement de source">Signalement d'une nouvelle source fiable ou officielle</option>
                  <option value="Fonctionnalité souhaitée">Nouvelle fonctionnalité souhaitée</option>
                  <option value="Partenariat / Rédaction">Partenariat, Presse ou Rédaction</option>
                  <option value="Autre">Autre remarque pour l'administration</option>
                </select>
              </div>

              {/* Message / Suggestion */}
              <div>
                <label className="block text-xs font-bold text-stone-700 dark:text-stone-300 mb-1">
                  Votre proposition détaillée <span className="text-[#EF2B2D]">*</span>
                </label>
                <textarea
                  value={suggestion}
                  onChange={(e) => setSuggestion(e.target.value)}
                  rows={4}
                  placeholder="Décrivez votre idée, ce que vous appréciez ou ce qui pourrait être amélioré dans VEENEM..."
                  required
                  className="w-full px-3 py-2 rounded-xl text-xs bg-stone-50 dark:bg-stone-800 border border-stone-300 dark:border-stone-700 focus:outline-hidden focus:ring-2 focus:ring-[#009E49] text-stone-900 dark:text-stone-100 resize-none leading-relaxed"
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-[#009E49] hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-2 shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Transmission en cours...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>Transmettre à l'administration</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

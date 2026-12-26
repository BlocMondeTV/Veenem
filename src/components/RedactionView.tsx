import React, { useState, useEffect } from "react";
import {
  PenTool,
  Copy,
  Check,
  Tv,
  Share2,
  FileText,
  Video,
  Radio,
  Bell,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  Flame,
  Download,
  UploadCloud,
  Send,
  CheckCircle2,
  AlertTriangle,
  Clock,
  UserCheck,
  Image as ImageIcon,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { EditorialFormat, EditorialWorkflow, SocialPlatform } from "../types";
import { MEDO_CONFIG } from "../constants";

interface RedactionViewProps {
  onSendMessage?: (text: string) => void;
  onOpenImageAi?: (prompt: string, context?: { title?: string; category?: string }) => void;
}

interface FormatOption {
  id: EditorialFormat;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
}

const FORMAT_OPTIONS: FormatOption[] = [
  {
    id: "article_court",
    label: "Article Court (Brève)",
    desc: "Synthèse directe en 150-250 mots, idéale pour le fil d'actualité en continu.",
    icon: FileText,
    badge: "Web / Brève",
  },
  {
    id: "article_detaille",
    label: "Article Détaillé (Dossier)",
    desc: "Analyse approfondie avec contexte géopolitique, déclarations officielles et mise en perspective.",
    icon: PenTool,
    badge: "Presse / Enquête",
  },
  {
    id: "script_journal_tv",
    label: "Script Journal TV",
    desc: "Format présentateur BlocMonde TV 26 prêt pour l'antenne : [OUVERTURE], [TEXTE], [TRANSITION].",
    icon: Tv,
    badge: "Télévision",
  },
  {
    id: "post_facebook",
    label: "Publication Facebook",
    desc: "Accroche forte, ton patriotique mobilisateur, structure aérée et hashtags officiels.",
    icon: Share2,
    badge: "Réseaux Sociaux",
  },
  {
    id: "texte_video",
    label: "Texte pour Vidéo / TikTok",
    desc: "Phrases courtes et percutantes, rythme soutenu adapté au format vertical.",
    icon: Video,
    badge: "Vidéo Courte",
  },
  {
    id: "flash_info",
    label: "Flash d'Information (Radio/TV)",
    desc: "Alerte de 45 secondes chrono à lire avec solennité et autorité journalistique.",
    icon: Radio,
    badge: "Antenne Direct",
  },
  {
    id: "notification_urgente",
    label: "Notification Urgente (Push)",
    desc: "Message concis de moins de 120 caractères pour avertir immédiatement l'auditoire.",
    icon: Bell,
    badge: "Alerte Push",
  },
  {
    id: "description_youtube",
    label: "Description YouTube",
    desc: "Résumé optimisé, chapitrage suggéré, crédits et liens officiels vers le site BMT26.",
    icon: Sparkles,
    badge: "Diffusion",
  },
];

export const RedactionView: React.FC<RedactionViewProps> = ({ onSendMessage, onOpenImageAi }) => {
  const [activeSubTab, setActiveSubTab] = useState<"atelier" | "workflow" | "reseaux">("atelier");
  const [selectedFormat, setSelectedFormat] = useState<EditorialFormat>("article_court");
  const [subjectInput, setSubjectInput] = useState("");
  const [sourceNotes, setSourceNotes] = useState("");
  const [generatedOutput, setGeneratedOutput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  const handleGenerateIllustration = () => {
    if (!onOpenImageAi) return;
    const title = subjectInput.trim() || "Article d'actualité BlocMonde TV 26";
    const excerpt = generatedOutput
      ? generatedOutput.replace(/[#*`_]/g, "").trim().slice(0, 160)
      : title;
    const prompt = `Crée une illustration journalistique officielle et soignée pour cet article : "${title}". Contexte : ${excerpt}. Style documentaire professionnel, ambiance information souveraine.`;
    onOpenImageAi(prompt, { title, category: selectedFormat });
  };

  // Workflow items and social status
  const [workflowItems, setWorkflowItems] = useState<EditorialWorkflow[]>([]);
  const [socialPlatforms, setSocialPlatforms] = useState<SocialPlatform[]>([]);
  const [publishModalItem, setPublishModalItem] = useState<{ platform: string; content: string } | null>(null);
  const [channelNotice, setChannelNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchWorkflow();
    fetchSocial();
  }, []);

  const fetchWorkflow = async () => {
    try {
      const res = await fetch("/api/editorial/workflow");
      const data = await res.json();
      if (data.success) {
        setWorkflowItems(data.items);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const fetchSocial = async () => {
    try {
      const res = await fetch("/api/social/integrations");
      const data = await res.json();
      if (data.success) {
        setSocialPlatforms(data.integrations);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subjectInput.trim() || isGenerating) return;

    setIsGenerating(true);
    setGeneratedOutput("");

    try {
      const prompt = `[RÉDACTION BMT26]
Format requis : ${selectedFormat}
Sujet / Fait vérifié : ${subjectInput.trim()}
${sourceNotes.trim() ? `Notes de source / Éléments certifiés : ${sourceNotes.trim()}` : ""}

Rédige ce contenu journalistique selon les exigences déontologiques de BlocMonde TV 26, sans sensationnalisme ni fausses déclarations.`;

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: prompt,
          mode: "redaction",
          editorialFormat: selectedFormat,
        }),
      });

      if (!res.ok) {
        throw new Error(`Erreur réseau: ${res.status}`);
      }

      const data = await res.json();
      setGeneratedOutput(data.reply || "Contenu généré par Veenem.");
    } catch (err) {
      console.error("Erreur génération éditoriale:", err);
      setGeneratedOutput(
        "Une erreur s'est produite lors de la transmission avec le serveur éditorial. Veuillez vérifier votre connexion ou votre clé API."
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopy = () => {
    if (!generatedOutput) return;
    navigator.clipboard.writeText(generatedOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleShare = async () => {
    if (!generatedOutput) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Veenem — BlocMonde TV 26 (${selectedFormat})`,
          text: generatedOutput,
          url: window.location.href,
        });
      } catch (err) {
        handleCopy();
      }
    } else {
      handleCopy();
    }
  };

  const handleDownload = () => {
    if (!generatedOutput) return;
    const blob = new Blob([generatedOutput], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Veenem_BMT26_${selectedFormat}_${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveToWorkflow = async () => {
    if (!generatedOutput) return;
    try {
      const res = await fetch("/api/editorial/workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: subjectInput.slice(0, 80) || `Production Veenem (${selectedFormat})`,
          content: generatedOutput,
          format: selectedFormat,
          targetPlatforms: [selectedFormat === "post_facebook" ? "Facebook" : "Web BMT26"],
          author: "Journaliste Rédaction BMT26",
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 2500);
        fetchWorkflow();
      }
    } catch (e) {
      console.error("Erreur lors de l'enregistrement dans le workflow:", e);
    }
  };

  const handleStatusChange = async (id: string, newStatus: "BROUILLON" | "VÉRIFICATION" | "VALIDATION" | "PUBLIÉ") => {
    try {
      const res = await fetch(`/api/editorial/workflow/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: newStatus,
          validatedBy: newStatus === "VALIDATION" || newStatus === "PUBLIÉ" ? "Rédacteur en Chef BMT26" : undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        fetchWorkflow();
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 w-full space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-850 to-stone-900 rounded-2xl p-6 text-white border border-stone-800 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#009E49]/20 text-[#009E49] border border-[#009E49]/30 text-xs font-bold mb-2">
              <PenTool className="w-3.5 h-3.5" />
              Rédaction & Production Journalistique BMT26 v2.0
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-stone-50">
              Atelier Éditorial & Workflow Multiplateforme
            </h2>
            <p className="text-sm text-stone-300 mt-1 max-w-2xl">
              Chaîne de publication rigoureuse : <strong>BROUILLON → VÉRIFICATION → VALIDATION → PUBLICATION</strong>. Chaque contenu généré est soumis à la déontologie patriotique.
            </p>
          </div>

          {/* Sub Navigation */}
          <div className="flex gap-1.5 p-1 bg-stone-950 rounded-xl border border-stone-800 self-start sm:self-auto">
            <button
              onClick={() => setActiveSubTab("atelier")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeSubTab === "atelier"
                  ? "bg-[#EF2B2D] text-white shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <PenTool className="w-3.5 h-3.5" />
              <span>Atelier Rédaction</span>
            </button>
            <button
              onClick={() => setActiveSubTab("workflow")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeSubTab === "workflow"
                  ? "bg-[#009E49] text-white shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Workflow ({workflowItems.length})</span>
            </button>
            <button
              onClick={() => setActiveSubTab("reseaux")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeSubTab === "reseaux"
                  ? "bg-[#FCD116] text-stone-950 shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Canaux Sociaux</span>
            </button>
          </div>
        </div>
      </div>

      {/* SUB-TAB 1: ATELIER RÉDACTION */}
      {activeSubTab === "atelier" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Form: Choice of Format and Input */}
          <div className="lg:col-span-6 space-y-5">
            <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs">
              <h3 className="text-sm font-bold text-stone-900 mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#EF2B2D]" />
                1. Choisissez le format journalistique souhaité
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {FORMAT_OPTIONS.map((fmt) => {
                  const Icon = fmt.icon;
                  const isSelected = selectedFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      onClick={() => setSelectedFormat(fmt.id)}
                      className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                        isSelected
                          ? "bg-stone-900 text-white border-stone-900 shadow-xs"
                          : "bg-stone-50/80 hover:bg-stone-100 text-stone-800 border-stone-200"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <Icon className={`w-4 h-4 ${isSelected ? "text-[#FCD116]" : "text-stone-600"}`} />
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                              isSelected
                                ? "bg-stone-800 text-stone-200"
                                : "bg-stone-200/70 text-stone-700"
                            }`}
                          >
                            {fmt.badge}
                          </span>
                        </div>
                        <h4 className="font-bold text-xs leading-snug">{fmt.label}</h4>
                        <p
                          className={`text-[11px] mt-1 line-clamp-2 leading-relaxed ${
                            isSelected ? "text-stone-300" : "text-stone-500"
                          }`}
                        >
                          {fmt.desc}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <form onSubmit={handleGenerate} className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
              <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                <PenTool className="w-4 h-4 text-[#009E49]" />
                2. Informations et faits à rédiger
              </h3>

              <div>
                <label htmlFor="redaction-subject" className="block text-xs font-semibold text-stone-700 mb-1">
                  Sujet / Fait principal : <span className="text-[#EF2B2D]">*</span>
                </label>
                <textarea
                  id="redaction-subject"
                  rows={4}
                  value={subjectInput}
                  onChange={(e) => setSubjectInput(e.target.value)}
                  placeholder="Exemple : Lancement officiel de la campagne agricole communautaire au Faso sous la direction des coopératives paysannes de Koudougou. Objectif : autosuffisance céréalière..."
                  className="w-full rounded-xl border border-stone-300 p-3 text-sm focus:outline-hidden focus:border-stone-900 focus:ring-1 focus:ring-stone-900 placeholder:text-stone-400"
                  disabled={isGenerating}
                />
              </div>

              <div>
                <label htmlFor="redaction-sources" className="block text-xs font-semibold text-stone-700 mb-1">
                  Sources citées ou précisions du terrain (facultatif) :
                </label>
                <input
                  id="redaction-sources"
                  type="text"
                  value={sourceNotes}
                  onChange={(e) => setSourceNotes(e.target.value)}
                  placeholder="Exemple : Communiqué Ministère de l'Agriculture (Niveau 1), correspondants AIB sur place"
                  className="w-full rounded-xl border border-stone-300 p-2.5 text-xs focus:outline-hidden focus:border-stone-900 focus:ring-1 focus:ring-stone-900 placeholder:text-stone-400"
                  disabled={isGenerating}
                />
              </div>

              <button
                type="submit"
                disabled={!subjectInput.trim() || isGenerating}
                className="w-full py-3 rounded-xl bg-[#EF2B2D] hover:bg-[#d92224] text-white font-bold text-sm shadow-xs transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Veenem rédige votre sujet selon la ligne BMT26...</span>
                  </>
                ) : (
                  <>
                    <PenTool className="w-4 h-4" />
                    <span>Générer le contenu ({FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.label})</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Right Preview Card */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs min-h-[500px] flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-stone-200">
                  <div className="flex items-center gap-2">
                    <div className="w-2.5 h-2.5 rounded-full bg-[#009E49]" />
                    <h3 className="font-bold text-stone-900 text-sm">
                      Aperçu du contenu rédigé
                    </h3>
                    <span className="text-[10px] font-semibold bg-stone-100 text-stone-600 px-2 py-0.5 rounded border border-stone-200">
                      {FORMAT_OPTIONS.find((f) => f.id === selectedFormat)?.label}
                    </span>
                  </div>

                  {/* Actions: Copy, Share, Download, Save to Workflow */}
                  {generatedOutput && (
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={handleCopy}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-800 transition"
                        title="Copier le texte"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-[#009E49]" /> : <Copy className="w-3.5 h-3.5" />}
                        <span className="hidden sm:inline">{copied ? "Copié !" : "Copier"}</span>
                      </button>

                      <button
                        onClick={handleShare}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-800 transition"
                        title="Partager"
                      >
                        <Share2 className="w-3.5 h-3.5 text-blue-600" />
                        <span className="hidden sm:inline">Partager</span>
                      </button>

                      <button
                        onClick={handleDownload}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-800 transition"
                        title="Télécharger (.md)"
                      >
                        <Download className="w-3.5 h-3.5 text-stone-700" />
                        <span className="hidden sm:inline">Exporter</span>
                      </button>

                      <button
                        onClick={handleSaveToWorkflow}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition"
                        title="Enregistrer comme Brouillon dans le Workflow"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>{savedSuccess ? "Enregistré !" : "Workflow"}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Output Content */}
                <div className="mt-4">
                  {isGenerating ? (
                    <div className="py-20 flex flex-col items-center justify-center text-center space-y-3">
                      <div className="flex space-x-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#EF2B2D] animate-bounce" style={{ animationDelay: "0ms" }} />
                        <div className="w-2.5 h-2.5 rounded-full bg-[#FCD116] animate-bounce" style={{ animationDelay: "150ms" }} />
                        <div className="w-2.5 h-2.5 rounded-full bg-[#009E49] animate-bounce" style={{ animationDelay: "300ms" }} />
                      </div>
                      <p className="text-xs text-stone-500 font-medium">
                        Rédaction en cours selon les protocoles de vérité patriotique...
                      </p>
                    </div>
                  ) : generatedOutput ? (
                    <div className="prose prose-sm max-w-none text-stone-800 whitespace-pre-line leading-relaxed selection:bg-[#EF2B2D] selection:text-white">
                      <ReactMarkdown>{generatedOutput}</ReactMarkdown>
                    </div>
                  ) : (
                    <div className="py-24 text-center text-stone-400 space-y-3">
                      <PenTool className="w-10 h-10 mx-auto stroke-[1.5] text-stone-300" />
                      <p className="text-xs max-w-xs mx-auto">
                        Sélectionnez un format, saisissez les faits à traiter, puis cliquez sur <strong>Générer le contenu</strong> pour obtenir un texte immédiatement exploitable.
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {generatedOutput && (
                <div className="mt-4 p-3.5 rounded-xl bg-gradient-to-r from-amber-500/10 via-red-500/5 to-emerald-500/10 border border-stone-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-stone-900">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>Illustration officielle pour cet article</span>
                      <span className="text-[10px] bg-amber-100 text-amber-800 font-mono px-1.5 py-0.5 rounded font-semibold">
                        Générateur VEENEM
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-600">
                      Générez une image cohérente avec le sujet. Mention obligatoire : <em>« Image générée par intelligence artificielle — illustration. »</em>
                    </p>
                  </div>
                  <button
                    onClick={handleGenerateIllustration}
                    className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-[#EF2B2D] text-white text-xs font-bold transition flex items-center gap-2 whitespace-nowrap shadow-xs cursor-pointer flex-shrink-0"
                    title="Générer une illustration pour cet article"
                  >
                    <ImageIcon className="w-4 h-4 text-[#FCD116]" />
                    <span>🖼️ Générer une illustration pour cet article</span>
                  </button>
                </div>
              )}

              {generatedOutput && (
                <div className="mt-6 pt-3 border-t border-stone-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-stone-500">
                  <span>Signé : « {MEDO_CONFIG.signature} »</span>
                  <div className="flex items-center gap-3">
                    <span>{generatedOutput.length} caractères</span>
                    <button
                      onClick={() => setPublishModalItem({ platform: "Facebook / Web", content: generatedOutput })}
                      className="px-2.5 py-1 bg-stone-900 hover:bg-stone-800 text-white font-bold rounded text-[10px] flex items-center gap-1 transition"
                    >
                      <Send className="w-3 h-3 text-[#FCD116]" />
                      Demander Publication
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: WORKFLOW ÉDITORIAL (BROUILLON -> VÉRIFICATION -> VALIDATION -> PUBLIÉ) */}
      {activeSubTab === "workflow" && (
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <div>
              <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#009E49]" />
                Chaîne Déontologique de Validation (BlocMonde TV 26)
              </h3>
              <p className="text-xs text-stone-500">
                Règle absolue BMT26 : Aucun contenu généré par Veenem n'est diffusé sans validation humaine formelle.
              </p>
            </div>
            <div className="text-xs font-bold px-3 py-1 bg-stone-100 rounded-lg text-stone-700">
              {workflowItems.length} article(s) en circuit
            </div>
          </div>

          {workflowItems.length === 0 ? (
            <div className="py-16 text-center text-xs text-stone-400 space-y-2">
              <ShieldCheck className="w-8 h-8 mx-auto text-stone-300" />
              <p>Aucun article actuellement consigné dans le workflow.</p>
              <p className="text-[11px] text-stone-500">
                Générez un article dans l'atelier puis cliquez sur « Workflow » pour l'ajouter au circuit de validation.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {workflowItems.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-stone-200 bg-stone-50/70 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider ${
                            item.status === "BROUILLON"
                              ? "bg-amber-100 text-amber-900 border border-amber-300"
                              : item.status === "VÉRIFICATION"
                              ? "bg-blue-100 text-blue-900 border border-blue-300"
                              : item.status === "VALIDATION"
                              ? "bg-purple-100 text-purple-900 border border-purple-300"
                              : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                          }`}
                        >
                          {item.status}
                        </span>
                        <span className="text-xs font-bold text-stone-900">{item.title}</span>
                      </div>
                      <div className="text-[11px] text-stone-500 flex items-center gap-3">
                        <span>Auteur : {item.author}</span>
                        <span>•</span>
                        <span>Créé : {new Date(item.createdAt).toLocaleDateString("fr-FR")}</span>
                        {item.validatedBy && (
                          <>
                            <span>•</span>
                            <span className="text-emerald-700 font-semibold">Validé par : {item.validatedBy}</span>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Status Stepper Controls */}
                    <div className="flex items-center gap-1.5 self-start sm:self-auto">
                      <button
                        onClick={() => handleStatusChange(item.id, "VÉRIFICATION")}
                        disabled={item.status === "VÉRIFICATION"}
                        className="px-2.5 py-1 text-xs rounded bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-40 transition font-medium"
                      >
                        → Vérification
                      </button>
                      <button
                        onClick={() => handleStatusChange(item.id, "VALIDATION")}
                        disabled={item.status === "VALIDATION"}
                        className="px-2.5 py-1 text-xs rounded bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 disabled:opacity-40 transition font-medium"
                      >
                        → Validation
                      </button>
                      <button
                        onClick={() => handleStatusChange(item.id, "PUBLIÉ")}
                        disabled={item.status === "PUBLIÉ"}
                        className="px-2.5 py-1 text-xs rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-40 transition font-bold"
                      >
                        ✓ Publier
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-lg border border-stone-200 text-xs text-stone-700 max-h-32 overflow-y-auto whitespace-pre-wrap">
                    {item.content}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: CANAUX SOCIAUX & STATUT DES INTÉGRATIONS OFFICIELLES */}
      {activeSubTab === "reseaux" && (
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <div>
              <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                <Share2 className="w-4 h-4 text-[#EF2B2D]" />
                Intégrations Réseaux Sociaux & Canaux Numériques BMT26
              </h3>
              <p className="text-xs text-stone-500">
                Seules les API officielles approuvées par la direction de BlocMonde TV 26 sont autorisées.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {socialPlatforms.map((plat) => (
              <div
                key={plat.id}
                className="p-4 rounded-xl border border-stone-200 bg-stone-50/80 space-y-2 flex flex-col justify-between"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-stone-900">{plat.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                        plat.status === "configured"
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : "bg-amber-100 text-amber-900 border border-amber-300"
                      }`}
                    >
                      {plat.status === "configured" ? "Connecté (Officiel)" : "Non configuré"}
                    </span>
                  </div>

                  <div className="text-[11px] text-stone-600 bg-white p-2.5 rounded-lg border border-stone-200 leading-relaxed">
                    {plat.authRequiredNotice}
                  </div>
                </div>

                <div className="pt-2 border-t border-stone-200 flex items-center justify-between text-[11px]">
                  <span className="font-mono text-[10px] text-stone-500 truncate max-w-[200px]">
                    API : {plat.officialApiUrl}
                  </span>
                  <button
                    onClick={() => {
                      if (plat.status === "not_configured") {
                        setChannelNotice(
                          `Intégration ${plat.name} non disponible. Pour connecter ce canal, configurez les clés d'API officielles fournies par la direction technique de BlocMonde TV 26.`
                        );
                      } else {
                        setChannelNotice(`Canal ${plat.name} actif et sécurisé. Toute publication requiert la validation humaine du Rédacteur en chef.`);
                      }
                    }}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                      plat.status === "configured"
                        ? "bg-stone-900 text-white hover:bg-stone-800"
                        : "bg-stone-200 text-stone-700 hover:bg-stone-300"
                    }`}
                  >
                    {plat.status === "configured" ? "Gérer le canal" : "Paramétrer API"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Channel Notice Modal */}
      {channelNotice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-5 border border-stone-200 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <h4 className="font-bold text-stone-900 text-sm">Gestion des Canaux BMT26</h4>
              <button
                onClick={() => setChannelNotice(null)}
                className="text-stone-400 hover:text-stone-700 text-sm font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed whitespace-pre-line">
              {channelNotice}
            </p>
            <button
              onClick={() => setChannelNotice(null)}
              className="w-full py-2 bg-stone-900 text-white rounded-xl text-xs font-bold hover:bg-stone-800 transition cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Publication Request Modal */}
      {publishModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-in fade-in duration-150">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-5 border border-stone-200 shadow-2xl space-y-4 my-auto">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-[#EF2B2D]" />
                <h3 className="font-bold text-stone-900 text-sm">Contrôle de Publication BMT26</h3>
              </div>
              <button
                onClick={() => setPublishModalItem(null)}
                className="text-stone-400 hover:text-stone-700 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-stone-600 leading-relaxed">
              Conformément à la charte de BlocMonde TV 26, la publication directe sur les réseaux sans validation préalable est désactivée.
            </p>

            <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 space-y-1">
              <span className="font-bold block">Protocole requis :</span>
              <ol className="list-decimal pl-4 space-y-0.5">
                <li>Enregistrer le texte dans le Workflow (statut Brouillon).</li>
                <li>Vérification des faits par la cellule Fact-Check.</li>
                <li>Validation formelle par le Rédacteur en chef.</li>
              </ol>
            </div>

            <div className="flex gap-2 pt-2">
              <button
                onClick={() => {
                  handleSaveToWorkflow();
                  setPublishModalItem(null);
                  setActiveSubTab("workflow");
                }}
                className="flex-1 py-2 bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold rounded-xl transition"
              >
                Soumettre au Workflow BMT26
              </button>
              <button
                onClick={() => setPublishModalItem(null)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold rounded-xl transition"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


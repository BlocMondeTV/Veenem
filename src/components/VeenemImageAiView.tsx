import React, { useState, useEffect, useRef } from "react";
import {
  Sparkles,
  Camera,
  Image as ImageIcon,
  Sliders,
  Download,
  Share2,
  RefreshCw,
  Eye,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ZoomIn,
  Copy,
  Layers,
  Wand2,
  ShieldCheck,
  ChevronRight,
  Maximize2,
  ArrowRightLeft,
  X,
  History,
  Info,
  Upload,
  Crop,
  Flame,
  FileText,
  AlertCircle,
  ExternalLink,
  Loader2,
  Smartphone,
  Check,
  Send,
  Plus,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import { copyToClipboard } from "../utils/shareUtils";

export type ImageFormat = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";

export interface StoredImageCreation {
  id: string;
  userId: string;
  userName?: string;
  prompt: string;
  enhancedPrompt?: string;
  imageUrl: string;
  format: ImageFormat;
  style: string;
  provider: "gemini" | "openai" | "custom";
  model: string;
  type: "generation" | "edition" | "article_illustration" | "social_visual";
  status: "COMPLETED" | "FAILED" | "PENDING";
  createdAt: string;
  sourceImage?: string;
  hasWatermark?: boolean;
  watermarkPosition?: "none" | "top-right" | "bottom-right" | "bottom-left" | "center";
  articleContext?: {
    title?: string;
    category?: string;
  };
  metadata?: Record<string, any>;
}

export interface ImageAiPublicConfig {
  isEnabled: boolean;
  activeProvider: "gemini" | "openai" | "custom";
  geminiModel: string;
  openaiModel: string;
  supportedResolutions: string[];
  supportedFormats: ImageFormat[];
  supportedStyles: string[];
  maxDailyGenerationsPerUser: number;
  maxUploadSizeBytes: number;
  allowWatermarkLogo: boolean;
  providersStatus: {
    gemini: { available: boolean; model: string };
    openai: { available: boolean; model: string };
  };
  officialSignature: string;
}

interface VeenemImageAiViewProps {
  initialPrompt?: string;
  initialMode?: "create" | "edit" | "history" | "social";
  articleContext?: { title?: string; category?: string };
  onNavigateToTab?: (tab: string) => void;
}

const STYLE_OPTIONS = [
  { id: "professionnel", label: "Professionnel", desc: "Qualité éditoriale et institutionnelle, éclairage parfait" },
  { id: "photoréaliste", label: "Photoréaliste", desc: "Détails naturels ultra-fins, textures authentiques, rendu 8K" },
  { id: "photographie", label: "Photographie Presse", desc: "Reportage documentaire de terrain, optique Hasselblad 85mm" },
  { id: "cinématographique", label: "Cinématographique", desc: "Lumière volumétrique, contraste 35mm, ambiance grand écran" },
  { id: "illustration", label: "Illustration Moderne", desc: "Graphisme vectoriel épuré, harmonie des teintes" },
  { id: "dessin", label: "Dessin d'Art", desc: "Esquisse manuelle raffinée, hachures et finesse du trait" },
  { id: "peinture", label: "Peinture Contemporaine", desc: "Touches de pinceau expressives, profondeur muséale" },
  { id: "documentaire", label: "Documentaire Sahélien", desc: "Authenticité sans artifice, dignité humaine et scènes réelles" },
  { id: "affiche", label: "Affiche BMT26", desc: "Impact visuel fort, typographie et prestance patriotique" },
  { id: "infographie", label: "Infographie", desc: "Clarté didactique, éléments graphiques structurés" },
];

const FORMAT_OPTIONS: { id: ImageFormat; label: string; desc: string; ratio: string }[] = [
  { id: "1:1", label: "Carré (1:1)", desc: "Idéal pour flux, profils et réseaux", ratio: "aspect-square" },
  { id: "16:9", label: "Paysage (16:9)", desc: "Articles web, YouTube, grand écran", ratio: "aspect-video" },
  { id: "9:16", label: "Portrait Vertical (9:16)", desc: "TikTok, Stories, Reels mobile", ratio: "aspect-[9/16]" },
  { id: "4:3", label: "Classique (4:3)", desc: "Photos reportage et diaporamas", ratio: "aspect-[4/3]" },
  { id: "3:4", label: "Portrait Éditorial (3:4)", desc: "Presse, magazines, portraits officiels", ratio: "aspect-[3/4]" },
];

const SOCIAL_PRESETS = [
  { id: "facebook", name: "Facebook (Publication BMT26)", format: "16:9" as ImageFormat, style: "affiche", badge: "FACEBOOK" },
  { id: "tiktok", name: "TikTok / Reels (Plein Écran)", format: "9:16" as ImageFormat, style: "cinématographique", badge: "TIKTOK" },
  { id: "instagram", name: "Instagram (Carré Haute Définition)", format: "1:1" as ImageFormat, style: "photoréaliste", badge: "INSTAGRAM" },
  { id: "youtube", name: "Miniature YouTube", format: "16:9" as ImageFormat, style: "professionnel", badge: "YOUTUBE" },
  { id: "bmt_affiche", name: "Affiche Officielle BlocMonde TV 26", format: "3:4" as ImageFormat, style: "affiche", badge: "BMT26" },
];

export const VeenemImageAiView: React.FC<VeenemImageAiViewProps> = ({
  initialPrompt = "",
  initialMode = "create",
  articleContext,
  onNavigateToTab,
}) => {
  const { user, profile } = useAuth();

  // Navigation interne
  const [activeTab, setActiveTab] = useState<"create" | "edit" | "history" | "social" | "config">(initialMode);

  // Configuration du moteur
  const [engineConfig, setEngineConfig] = useState<ImageAiPublicConfig | null>(null);
  const [isLoadingConfig, setIsLoadingConfig] = useState<boolean>(true);

  // Paramètres de création
  const [prompt, setPrompt] = useState<string>(initialPrompt);
  const [selectedFormat, setSelectedFormat] = useState<ImageFormat>("1:1");
  const [selectedStyle, setSelectedStyle] = useState<string>("professionnel");
  const [enhancePrompt, setEnhancePrompt] = useState<boolean>(true);
  const [withWatermark, setWithWatermark] = useState<boolean>(false);
  const [watermarkPosition, setWatermarkPosition] = useState<"none" | "top-right" | "bottom-right" | "bottom-left">("bottom-right");

  // Paramètres d'édition
  const [editSourceImage, setEditSourceImage] = useState<string | null>(null);
  const [editInstruction, setEditInstruction] = useState<string>("");
  const [editType, setEditType] = useState<
    "general" | "remove_element" | "add_element" | "replace_background" | "change_mood" | "style_transfer" | "restore_enhance"
  >("general");

  // États du cycle de génération
  const [generationStage, setGenerationStage] = useState<"idle" | "preparing" | "generating" | "completed" | "error">("idle");
  const [stageMessage, setStageMessage] = useState<string>("");
  const [currentResult, setCurrentResult] = useState<StoredImageCreation | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorDetails, setErrorDetails] = useState<string | null>(null);

  // Historique des créations
  const [creations, setCreations] = useState<StoredImageCreation[]>([]);
  const [isLoadingCreations, setIsLoadingCreations] = useState<boolean>(false);
  const [selectedCreationForModal, setSelectedCreationForModal] = useState<StoredImageCreation | null>(null);

  // Copie / Partage feedback
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Charger la configuration publique au montage
  useEffect(() => {
    fetchConfig();
    fetchCreations();
  }, []);

  // Synchroniser si initialPrompt change depuis un article
  useEffect(() => {
    if (initialPrompt) {
      setPrompt(initialPrompt);
      setActiveTab("create");
    }
  }, [initialPrompt]);

  const fetchConfig = async () => {
    setIsLoadingConfig(true);
    try {
      const res = await fetch("/api/images/config");
      const data = await res.json();
      if (data.success && data.config) {
        setEngineConfig(data.config);
      }
    } catch (err) {
      console.warn("Échec chargement config image AI:", err);
    } finally {
      setIsLoadingConfig(false);
    }
  };

  const fetchCreations = async () => {
    setIsLoadingCreations(true);
    try {
      const userId = user?.uid || "all";
      const res = await fetch(`/api/images/history?userId=${userId}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.creations)) {
        setCreations(data.creations);
      }
    } catch (err) {
      console.warn("Échec chargement historique créations:", err);
    } finally {
      setIsLoadingCreations(false);
    }
  };

  // 1. ACTION DE GÉNÉRATION D'IMAGE (Text-to-Image)
  const handleGenerateImage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!prompt.trim()) {
      setErrorMessage("Veuillez saisir une description textuelle pour générer l'image.");
      return;
    }

    setErrorMessage(null);
    setErrorDetails(null);
    setCurrentResult(null);

    // Étape 1 : Préparation
    setGenerationStage("preparing");
    setStageMessage("✨ Préparation de votre image…");

    try {
      // Petite temporisation pour affichage fluide du statut
      await new Promise((r) => setTimeout(r, 600));

      // Étape 2 : Génération en cours
      setGenerationStage("generating");
      setStageMessage("🎨 Génération en cours auprès du moteur d'image…");

      const userId = user?.uid || "anonymous_user";
      const userName = (profile as any)?.name || profile?.displayName || user?.displayName || "Auditeur VEENEM";

      const res = await fetch("/api/images/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: prompt.trim(),
          format: selectedFormat,
          style: selectedStyle,
          enhancePrompt,
          withLogoWatermark: withWatermark,
          watermarkPosition: withWatermark ? watermarkPosition : "none",
          userId,
          userName,
          articleContext,
          type: articleContext ? "article_illustration" : "generation",
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setGenerationStage("error");
        setErrorMessage(data.message || "La génération de l'image a échoué.");
        setErrorDetails(data.debugInfo || data.errorType || null);
        return;
      }

      // Étape 3 : Image générée avec succès
      setGenerationStage("completed");
      setStageMessage("✅ Image générée avec succès.");
      setCurrentResult(data.creation);

      // Ajouter à l'historique local immédiatement
      setCreations((prev) => [data.creation, ...prev]);
    } catch (err: any) {
      setGenerationStage("error");
      setErrorMessage("Erreur de communication avec le serveur lors de la génération de l'image.");
      setErrorDetails(err.message || String(err));
    }
  };

  // 2. ACTION D'ÉDITION D'IMAGE (Image-to-Image)
  const handleEditImage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editSourceImage) {
      setErrorMessage("Veuillez sélectionner ou importer une image source à retoucher.");
      return;
    }
    if (!editInstruction.trim()) {
      setErrorMessage("Veuillez indiquer la modification souhaitée (ex: supprimer un élément, remplacer l'arrière-plan).");
      return;
    }

    setErrorMessage(null);
    setErrorDetails(null);
    setCurrentResult(null);

    setGenerationStage("preparing");
    setStageMessage("✨ Analyse et préparation de l'image source…");

    try {
      await new Promise((r) => setTimeout(r, 600));

      setGenerationStage("generating");
      setStageMessage("🎨 Retouche et transformation en cours par l'IA…");

      const userId = user?.uid || "anonymous_user";
      const userName = (profile as any)?.name || profile?.displayName || user?.displayName || "Auditeur VEENEM";

      const res = await fetch("/api/images/edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceImage: editSourceImage,
          instructionPrompt: editInstruction.trim(),
          editType,
          format: selectedFormat,
          userId,
          userName,
        }),
      });

      const data = await res.json();

      if (!res.ok || !data.success) {
        setGenerationStage("error");
        setErrorMessage(data.message || "L'édition de l'image a échoué.");
        setErrorDetails(data.debugInfo || data.errorType || null);
        return;
      }

      setGenerationStage("completed");
      setStageMessage("✅ Retouche d'image finalisée.");
      setCurrentResult(data.creation);

      setCreations((prev) => [data.creation, ...prev]);
    } catch (err: any) {
      setGenerationStage("error");
      setErrorMessage("Erreur de connexion avec le serveur lors de la retouche de l'image.");
      setErrorDetails(err.message || String(err));
    }
  };

  // Import de fichier image local pour édition
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setErrorMessage("Format de fichier non supporté. Veuillez importer une image (PNG, JPG, WebP).");
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setErrorMessage("La taille du fichier dépasse la limite autorisée de 15 Mo.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setEditSourceImage(event.target?.result as string);
      setActiveTab("edit");
    };
    reader.readAsDataURL(file);
  };

  // Téléchargement direct d'une création
  const handleDownload = (imageUrl: string, filename = "veenem-creation.png") => {
    const a = document.createElement("a");
    a.href = imageUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Suppression d'une création
  const handleDeleteCreation = async (id: string) => {
    if (!confirm("Voulez-vous supprimer définitivement cette image de votre historique ?")) return;
    try {
      const res = await fetch(`/api/images/${id}?userId=${user?.uid || "anonymous_user"}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setCreations((prev) => prev.filter((c) => c.id !== id));
        if (currentResult?.id === id) setCurrentResult(null);
        if (selectedCreationForModal?.id === id) setSelectedCreationForModal(null);
      }
    } catch (err) {
      console.warn("Échec suppression création:", err);
    }
  };

  // Partage avec signature officielle
  const handleShareCreation = (creation: StoredImageCreation) => {
    const shareText = `🎨 ${creation.prompt}\n\n${engineConfig?.officialSignature || "Image générée par intelligence artificielle — illustration VEENEM (BMT26)"}\nhttps://blocmondetv26.link`;
    copyToClipboard(shareText);
    setCopiedId(creation.id);
    setTimeout(() => setCopiedId(null), 3000);
  };

  // Utiliser une création existante comme source d'édition
  const handleUseForEdit = (creation: StoredImageCreation) => {
    setEditSourceImage(creation.imageUrl);
    setEditInstruction(`Modifie cette image (${creation.prompt}) : `);
    setActiveTab("edit");
    setSelectedCreationForModal(null);
  };

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6 text-stone-900 dark:text-stone-100 animate-in fade-in">
      {/* 1. EN-TÊTE OFFICIEL BMT26 */}
      <div className="bg-stone-950 text-white rounded-3xl p-5 sm:p-7 border border-stone-800 shadow-xl relative overflow-hidden">
        {/* Bandeau tricolore national Burkina Faso */}
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/logo-bmt26.png"
              alt="Logo Officiel VEENEM BlocMonde TV 26"
              className="w-14 h-14 rounded-2xl object-contain bg-stone-900 p-1 border border-stone-800 shadow-md flex-shrink-0"
              width="56"
              height="56"
            />
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-black tracking-tight uppercase">
                  Générateur d'images VEENEM
                </h1>
                <span className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-[#009E49]/20 text-[#009E49] border border-[#009E49]/30">
                  MOTEUR OFFICIEL
                </span>
                <span className="text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full bg-[#EF2B2D]/20 text-[#EF2B2D] border border-[#EF2B2D]/30">
                  AUCUNE SIMULATION
                </span>
              </div>
              <p className="text-xs text-stone-400 mt-1 max-w-2xl leading-relaxed">
                Création et retouche d'illustrations souveraines pour les actualités, exposés, dossiers et réseaux sociaux de BlocMonde TV 26.
              </p>
            </div>
          </div>

          {/* Badge Moteur Actif & Statut */}
          <div className="flex items-center gap-2 flex-wrap text-xs bg-stone-900/90 p-3 rounded-2xl border border-stone-800 self-start md:self-auto">
            <div className="flex items-center gap-2">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  engineConfig?.providersStatus.gemini.available || engineConfig?.providersStatus.openai.available
                    ? "bg-emerald-400 animate-pulse"
                    : "bg-amber-400"
                }`}
              />
              <span className="font-mono font-semibold text-stone-300">
                Fournisseur : {engineConfig?.activeProvider === "openai" ? "OpenAI DALL-E" : "Google Gemini"}
              </span>
            </div>
            <span className="text-stone-600">|</span>
            <span className="text-[11px] text-stone-400 font-mono">
              Modèle : {engineConfig?.geminiModel || "gemini-3.1-flash-lite-image"}
            </span>
          </div>
        </div>
      </div>

      {/* 2. ONGLETS DE NAVIGATION */}
      <div className="flex border-b border-stone-200 dark:border-stone-800 gap-1.5 sm:gap-2 overflow-x-auto pb-1">
        <button
          onClick={() => {
            setActiveTab("create");
            setErrorMessage(null);
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "create"
              ? "bg-[#009E49] text-white shadow-sm"
              : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-850"
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>✨ Créer une image</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("edit");
            setErrorMessage(null);
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "edit"
              ? "bg-[#009E49] text-white shadow-sm"
              : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-850"
          }`}
        >
          <Wand2 className="w-4 h-4" />
          <span>🖌️ Modifier l'image</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("social");
            setErrorMessage(null);
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "social"
              ? "bg-[#009E49] text-white shadow-sm"
              : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-850"
          }`}
        >
          <Smartphone className="w-4 h-4" />
          <span>📱 Formats Réseaux Sociaux</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("history");
            setErrorMessage(null);
            fetchCreations();
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap ${
            activeTab === "history"
              ? "bg-[#009E49] text-white shadow-sm"
              : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-850"
          }`}
        >
          <History className="w-4 h-4" />
          <span>🖼️ Mes créations ({creations.length})</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("config");
            setErrorMessage(null);
          }}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap ml-auto ${
            activeTab === "config"
              ? "bg-stone-800 text-white shadow-sm"
              : "text-stone-600 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-850"
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>⚙️ Moteur & Fournisseurs</span>
        </button>
      </div>

      {/* 3. BANNIÈRE CONTEXTE ARTICLE SI FOURNIE */}
      {articleContext && (
        <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-amber-600 dark:text-amber-400 flex-shrink-0" />
            <span>
              Illustration associée à l'article : <strong>« {articleContext.title} »</strong>
            </span>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 font-bold uppercase">
            {articleContext.category || "PRESSE"}
          </span>
        </div>
      )}

      {/* 4. ZONE PRINCIPALE DES ONGLETS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COLONNE GAUCHE : FORMULAIRES DE CRÉATION / ÉDITION (7 COLONNES) */}
        <div className="lg:col-span-7 space-y-5">
          {/* ========================================================
              ONGLET 1 : CRÉER UNE IMAGE (TEXT-TO-IMAGE)
              ======================================================== */}
          {activeTab === "create" && (
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#009E49]" />
                  <h2 className="font-black text-sm uppercase tracking-wide">
                    Créer une nouvelle image
                  </h2>
                </div>
                <span className="text-[11px] text-stone-500 font-medium">
                  {prompt.length} caractères
                </span>
              </div>

              <form onSubmit={handleGenerateImage} className="space-y-4">
                {/* Champ principal de description textuelle */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider block mb-1.5 text-stone-700 dark:text-stone-300">
                    Décrivez l'image que vous souhaitez créer…
                  </label>
                  <textarea
                    rows={4}
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="Ex: Une illustration professionnelle représentant Ouagadougou au coucher du soleil avec une ambiance journalistique moderne et lumineuse..."
                    className="w-full p-3.5 text-xs sm:text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-2xl focus:outline-hidden focus:ring-2 focus:ring-[#009E49] leading-relaxed resize-none"
                    disabled={generationStage === "generating" || generationStage === "preparing"}
                  />
                  <div className="flex items-center justify-between pt-1.5 text-[11px] text-stone-500">
                    <button
                      type="button"
                      onClick={() =>
                        setPrompt(
                          "Illustration journalistique moderne montrant les forces de développement et la jeunesse bâtisseuse du Burkina Faso dans la ville de Ouagadougou, lumière dorée et fierté nationale."
                        )
                      }
                      className="text-[#009E49] hover:underline cursor-pointer font-medium"
                    >
                      💡 Exemple inspirant
                    </button>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enhancePrompt}
                        onChange={(e) => setEnhancePrompt(e.target.checked)}
                        className="accent-[#009E49] rounded-sm"
                      />
                      <span>Enrichissement intelligent du prompt</span>
                    </label>
                  </div>
                </div>

                {/* Choix du format */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider block mb-2 text-stone-700 dark:text-stone-300">
                    Format d'image
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {FORMAT_OPTIONS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setSelectedFormat(f.id)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          selectedFormat === f.id
                            ? "border-[#009E49] bg-[#009E49]/10 font-bold"
                            : "border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-850"
                        }`}
                      >
                        <div className="text-xs font-bold">{f.label}</div>
                        <div className="text-[10px] text-stone-500 line-clamp-1">{f.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Choix du style artistique */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider block mb-2 text-stone-700 dark:text-stone-300">
                    Style visuel
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                    {STYLE_OPTIONS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setSelectedStyle(st.id)}
                        className={`p-2 rounded-xl border text-left transition cursor-pointer text-xs ${
                          selectedStyle === st.id
                            ? "border-[#009E49] bg-[#009E49]/10 font-bold text-[#009E49]"
                            : "border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-850 text-stone-700 dark:text-stone-300"
                        }`}
                      >
                        <div className="font-semibold capitalize">{st.label}</div>
                        <div className="text-[9px] text-stone-400 line-clamp-1">{st.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Options officielles Logo BMT26 */}
                <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-2xl border border-stone-200 dark:border-stone-700 flex items-center justify-between flex-wrap gap-2 text-xs">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={withWatermark}
                      onChange={(e) => setWithWatermark(e.target.checked)}
                      className="accent-[#009E49] rounded-sm"
                    />
                    <span className="font-semibold">Apposer le logo officiel BlocMonde TV 26</span>
                  </label>

                  {withWatermark && (
                    <select
                      value={watermarkPosition}
                      onChange={(e: any) => setWatermarkPosition(e.target.value)}
                      className="text-xs bg-white dark:bg-stone-900 border border-stone-300 dark:border-stone-700 rounded-lg px-2 py-1"
                    >
                      <option value="bottom-right">Coin inférieur droit</option>
                      <option value="top-right">Coin supérieur droit</option>
                      <option value="bottom-left">Coin inférieur gauche</option>
                    </select>
                  )}
                </div>

                {/* Barre d'action et boutons */}
                <div className="pt-2 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-750 text-stone-700 dark:text-stone-200 text-xs font-semibold rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                      title="Partir d'une image existante pour la modifier"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>📎 Ajouter une image</span>
                    </button>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      accept="image/*"
                      className="hidden"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={generationStage === "generating" || generationStage === "preparing" || !prompt.trim()}
                    className="px-6 py-2.5 bg-[#009E49] hover:bg-[#00853e] text-white text-xs sm:text-sm font-bold rounded-xl transition shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50 ml-auto"
                  >
                    {generationStage === "generating" || generationStage === "preparing" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Génération en cours…</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        <span>✨ Générer l'image</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ========================================================
              ONGLET 2 : MODIFIER / RETOUCHER UNE IMAGE (IMAGE-TO-IMAGE)
              ======================================================== */}
          {activeTab === "edit" && (
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-5">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <Wand2 className="w-5 h-5 text-[#009E49]" />
                  <h2 className="font-black text-sm uppercase tracking-wide">
                    Modifier et transformer une image
                  </h2>
                </div>
                <span className="text-[10px] bg-emerald-500/10 text-[#009E49] font-bold px-2 py-0.5 rounded-full border border-emerald-500/20">
                  IA MULTIMODALE
                </span>
              </div>

              <form onSubmit={handleEditImage} className="space-y-4">
                {/* Zone de prévisualisation ou import de l'image source */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider block mb-1.5 text-stone-700 dark:text-stone-300">
                    1. Image source à modifier
                  </label>
                  {editSourceImage ? (
                    <div className="relative rounded-2xl overflow-hidden border-2 border-[#009E49]/40 bg-stone-950 p-2 max-h-64 flex items-center justify-center">
                      <img
                        src={editSourceImage}
                        alt="Image source"
                        className="max-h-56 object-contain rounded-xl"
                      />
                      <button
                        type="button"
                        onClick={() => setEditSourceImage(null)}
                        className="absolute top-3 right-3 p-1.5 bg-black/70 hover:bg-black text-white rounded-full transition cursor-pointer"
                        title="Changer d'image"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="border-2 border-dashed border-stone-300 dark:border-stone-700 rounded-2xl p-8 text-center hover:border-[#009E49] cursor-pointer transition space-y-2 bg-stone-50 dark:bg-stone-800/40"
                    >
                      <Upload className="w-8 h-8 text-stone-400 mx-auto" />
                      <p className="text-xs font-bold text-stone-700 dark:text-stone-200">
                        Cliquez pour importer une image (PNG, JPG, WebP)
                      </p>
                      <p className="text-[11px] text-stone-400">
                        Jusqu'à 15 Mo • Photo réelle, cliché de presse ou création
                      </p>
                    </div>
                  )}
                </div>

                {/* Type de modification souhaitée */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider block mb-1.5 text-stone-700 dark:text-stone-300">
                    2. Type de retouche / transformation
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { id: "general", label: "Transformation générale" },
                      { id: "remove_element", label: "Supprimer un élément" },
                      { id: "add_element", label: "Ajouter un élément" },
                      { id: "replace_background", label: "Remplacer l'arrière-plan" },
                      { id: "change_mood", label: "Modifier l'ambiance" },
                      { id: "restore_enhance", label: "Restauration & Super HD" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setEditType(m.id as any)}
                        className={`p-2 rounded-xl border text-xs font-semibold text-left transition cursor-pointer ${
                          editType === m.id
                            ? "border-[#009E49] bg-[#009E49]/10 text-[#009E49]"
                            : "border-stone-200 dark:border-stone-800 hover:bg-stone-50 dark:hover:bg-stone-850"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Instruction textuelle précise */}
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider block mb-1.5 text-stone-700 dark:text-stone-300">
                    3. Instruction précise de modification
                  </label>
                  <textarea
                    rows={3}
                    value={editInstruction}
                    onChange={(e) => setEditInstruction(e.target.value)}
                    placeholder="Ex: Remplacer l'arrière-plan par un décor de studio de télévision moderne BlocMonde TV 26 tout en conservant le sujet principal intact."
                    className="w-full p-3 text-xs sm:text-sm bg-stone-50 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 rounded-2xl focus:outline-hidden focus:ring-2 focus:ring-[#009E49] leading-relaxed resize-none"
                    disabled={generationStage === "generating" || generationStage === "preparing"}
                  />
                </div>

                {/* Bouton de soumission */}
                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={generationStage === "generating" || !editSourceImage || !editInstruction.trim()}
                    className="px-6 py-2.5 bg-[#009E49] hover:bg-[#00853e] text-white text-xs sm:text-sm font-bold rounded-xl transition shadow-md flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {generationStage === "generating" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>Transformation en cours…</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-4 h-4" />
                        <span>🖌️ Modifier l'image</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* ========================================================
              ONGLET 3 : FORMATS RÉSEAUX SOCIAUX & VISUELS
              ======================================================== */}
          {activeTab === "social" && (
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
              <div className="pb-2 border-b border-stone-100 dark:border-stone-800">
                <h2 className="font-black text-sm uppercase tracking-wide">
                  Génération de visuels pour les Réseaux Sociaux
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Formats calibrés pour Facebook, TikTok, Instagram, YouTube et affiches de presse.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SOCIAL_PRESETS.map((preset) => (
                  <div
                    key={preset.id}
                    onClick={() => {
                      setSelectedFormat(preset.format);
                      setSelectedStyle(preset.style);
                      setWithWatermark(true);
                      setActiveTab("create");
                    }}
                    className="p-4 rounded-2xl border border-stone-200 dark:border-stone-800 hover:border-[#009E49] hover:bg-[#009E49]/5 transition cursor-pointer space-y-2 group"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300">
                        {preset.badge}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#009E49]">
                        {preset.format}
                      </span>
                    </div>
                    <h3 className="font-bold text-xs group-hover:text-[#009E49] transition">
                      {preset.name}
                    </h3>
                    <p className="text-[11px] text-stone-500">
                      Style recommandé : <strong>{preset.style}</strong> avec filigrane officiel.
                    </p>
                    <div className="pt-1 flex items-center gap-1 text-[11px] text-[#009E49] font-bold">
                      <span>Utiliser ce format</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================
              ONGLET 4 : MES CRÉATIONS (HISTORIQUE RÉEL)
              ======================================================== */}
          {activeTab === "history" && (
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
                <div className="flex items-center gap-2">
                  <History className="w-5 h-5 text-[#009E49]" />
                  <h2 className="font-black text-sm uppercase tracking-wide">
                    Historique de vos créations ({creations.length})
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={fetchCreations}
                  disabled={isLoadingCreations}
                  className="p-1.5 hover:bg-stone-100 dark:hover:bg-stone-800 rounded-lg text-stone-500 transition cursor-pointer"
                  title="Actualiser l'historique"
                >
                  <RefreshCw className={`w-4 h-4 ${isLoadingCreations ? "animate-spin" : ""}`} />
                </button>
              </div>

              {creations.length === 0 ? (
                <div className="text-center py-12 text-stone-400 space-y-2">
                  <ImageIcon className="w-10 h-10 mx-auto opacity-40" />
                  <p className="text-xs font-medium">Aucune création dans votre historique.</p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("create")}
                    className="text-xs text-[#009E49] font-bold hover:underline"
                  >
                    Générer votre première image maintenant
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[600px] overflow-y-auto pr-1">
                  {creations.map((item) => (
                    <div
                      key={item.id}
                      className="group relative rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-950 aspect-square flex items-center justify-center cursor-pointer shadow-xs"
                      onClick={() => setSelectedCreationForModal(item)}
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.prompt}
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                        loading="lazy"
                      />

                      {/* Overlay au survol */}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition p-2.5 flex flex-col justify-between text-white">
                        <span className="text-[9px] font-mono uppercase bg-black/60 px-1.5 py-0.5 rounded self-start">
                          {item.format}
                        </span>
                        <div>
                          <p className="text-[10px] line-clamp-2 font-medium">{item.prompt}</p>
                          <span className="text-[9px] text-stone-400 block mt-0.5">
                            {new Date(item.createdAt).toLocaleDateString("fr-FR")}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ========================================================
              ONGLET 5 : CONFIGURATION & INFORMATIONS MOTEUR
              ======================================================== */}
          {activeTab === "config" && (
            <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4">
              <div className="pb-2 border-b border-stone-100 dark:border-stone-800">
                <h2 className="font-black text-sm uppercase tracking-wide">
                  Spécifications du Moteur IA VEENEM Image
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  Architecture sécurisée avec exécution exclusive côté serveur.
                </p>
              </div>

              <div className="space-y-3 text-xs">
                <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-xl space-y-1">
                  <div className="font-bold text-stone-700 dark:text-stone-300">Fournisseur d'images actif :</div>
                  <p className="font-mono text-[#009E49]">
                    {engineConfig?.activeProvider === "openai" ? "OpenAI DALL-E 3 / DALL-E 2" : "Google Gemini Multimodal Image Engine"}
                  </p>
                </div>

                <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-xl space-y-1">
                  <div className="font-bold text-stone-700 dark:text-stone-300">Modèles configurés :</div>
                  <ul className="list-disc pl-4 space-y-0.5 text-stone-600 dark:text-stone-400 font-mono text-[11px]">
                    <li>{engineConfig?.geminiModel || "gemini-3.1-flash-lite-image"}</li>
                    <li>gemini-nano-banana-2.1 (Haute Définition 1K-2K)</li>
                    <li>dall-e-3 (OpenAI Standard)</li>
                  </ul>
                </div>

                <div className="p-3 bg-stone-50 dark:bg-stone-800/60 rounded-xl space-y-1">
                  <div className="font-bold text-stone-700 dark:text-stone-300">Sécurité & Déontologie :</div>
                  <p className="text-stone-600 dark:text-stone-400 leading-relaxed text-[11px]">
                    🔒 Aucune clé secrète n'est exposée au navigateur. Tout traitement transite par le backend sécurisé de BlocMonde TV 26.
                    Pour modifier les clés ou quotas marchands, utilisez la section <strong>⚙️ Configuration IA — Images</strong> dans l'Administration.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* COLONNE DROITE : RÉSULTAT EN DIRECT, PROCESSUS & APERÇU (5 COLONNES) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white dark:bg-stone-900 rounded-3xl p-5 sm:p-6 border border-stone-200 dark:border-stone-800 shadow-sm space-y-4 sticky top-6">
            <div className="flex items-center justify-between pb-2 border-b border-stone-100 dark:border-stone-800">
              <h3 className="font-black text-xs uppercase tracking-wider text-stone-600 dark:text-stone-400">
                Aperçu & Résultat en Direct
              </h3>
              {currentResult && (
                <span className="text-[10px] bg-emerald-500/10 text-[#009E49] font-bold px-2 py-0.5 rounded-full border border-emerald-500/20">
                  IMAGE CERTIFIÉE IA
                </span>
              )}
            </div>

            {/* Suivi du processus en direct (3 étapes officielles) */}
            {(generationStage === "preparing" || generationStage === "generating") && (
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl space-y-2 text-center animate-in fade-in">
                <Loader2 className="w-8 h-8 text-[#009E49] animate-spin mx-auto" />
                <div className="text-xs font-bold text-[#009E49]">{stageMessage}</div>
                <div className="w-full bg-emerald-500/20 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-[#009E49] h-full w-2/3 animate-pulse" />
                </div>
                <p className="text-[10px] text-stone-500 dark:text-stone-400">
                  Traitement réel par le moteur de rendu. Aucune simulation n'est appliquée.
                </p>
              </div>
            )}

            {/* Message d'erreur réel */}
            {generationStage === "error" && errorMessage && (
              <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl space-y-2.5 text-xs text-red-600 dark:text-red-400 animate-in fade-in">
                <div className="flex items-start gap-2 font-bold">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>❌ La génération de l'image a échoué.</span>
                </div>
                <p className="text-[11px] leading-relaxed text-stone-700 dark:text-stone-300">
                  {errorMessage}
                </p>
                {errorDetails && (
                  <div className="p-2 bg-white/70 dark:bg-stone-900/70 rounded-lg text-[10px] font-mono text-stone-500">
                    Origine : {errorDetails}
                  </div>
                )}
                <div className="pt-1 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={activeTab === "edit" ? handleEditImage : handleGenerateImage}
                    className="px-3 py-1.5 bg-[#EF2B2D] hover:bg-[#d42426] text-white font-bold rounded-xl text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>🔄 Réessayer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGenerationStage("idle");
                      setErrorMessage(null);
                    }}
                    className="text-[11px] text-stone-500 underline cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            )}

            {/* Affichage de l'image résultante */}
            {currentResult ? (
              <div className="space-y-3 animate-in zoom-in-95">
                <div className="relative rounded-2xl overflow-hidden border border-stone-200 dark:border-stone-800 bg-stone-950 shadow-md">
                  <img
                    src={currentResult.imageUrl}
                    alt={currentResult.prompt}
                    className="w-full h-auto object-contain max-h-[380px] mx-auto"
                  />
                  <div className="absolute bottom-2 left-2 right-2 bg-black/75 backdrop-blur-xs px-2.5 py-1.5 rounded-xl text-[10px] text-stone-200 border border-white/10 flex items-center justify-between">
                    <span className="truncate pr-2 font-medium">
                      « {currentResult.prompt} »
                    </span>
                    <span className="font-mono text-stone-400 flex-shrink-0">
                      {currentResult.format}
                    </span>
                  </div>
                </div>

                {/* Mention déontologique obligatoire */}
                <div className="p-2.5 bg-stone-100 dark:bg-stone-800/80 rounded-xl border border-stone-200 dark:border-stone-700 text-[10px] text-stone-600 dark:text-stone-300 flex items-center gap-2">
                  <Info className="w-4 h-4 text-[#009E49] flex-shrink-0" />
                  <span>
                    <strong>Mention officielle :</strong> Image générée par intelligence artificielle — illustration.
                  </span>
                </div>

                {/* Actions sur l'image */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleDownload(currentResult.imageUrl, `veenem_${currentResult.id}.png`)}
                    className="py-2.5 px-3 bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>⬇️ Enregistrer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShareCreation(currentResult)}
                    className="py-2.5 px-3 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-750 text-stone-800 dark:text-stone-200 text-xs font-bold rounded-xl transition flex items-center justify-center gap-1.5 border border-stone-300 dark:border-stone-700 cursor-pointer"
                  >
                    {copiedId === currentResult.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#009E49]" />
                        <span>Copié !</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="w-3.5 h-3.5" />
                        <span>📤 Partager</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateImage}
                    className="py-2 px-3 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-750 text-stone-700 dark:text-stone-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 border border-stone-300 dark:border-stone-700 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>🔄 Régénérer</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleUseForEdit(currentResult)}
                    className="py-2 px-3 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 dark:hover:bg-stone-750 text-stone-700 dark:text-stone-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5 border border-stone-300 dark:border-stone-700 cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>🖌️ Modifier l'image</span>
                  </button>
                </div>
              </div>
            ) : generationStage === "idle" ? (
              <div className="border-2 border-dashed border-stone-200 dark:border-stone-800 rounded-2xl p-8 text-center text-stone-400 space-y-2">
                <ImageIcon className="w-12 h-12 mx-auto opacity-30 text-[#009E49]" />
                <p className="text-xs font-medium">Votre création apparaîtra ici après génération.</p>
                <p className="text-[10px] text-stone-500">
                  Rendu haute définition, formats multiples et respect absolu de la déontologie journalistique.
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* 5. MODALE PLEIN ÉCRAN POUR INSPECTER UNE CRÉATION DE L'HISTORIQUE */}
      {selectedCreationForModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="relative w-full max-w-3xl bg-white dark:bg-stone-900 rounded-3xl overflow-hidden shadow-2xl border border-stone-200 dark:border-stone-800 flex flex-col max-h-[92vh]">
            <div className="p-4 border-b border-stone-100 dark:border-stone-800 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">Détail de la création</h3>
                <p className="text-[11px] text-stone-500">
                  {new Date(selectedCreationForModal.createdAt).toLocaleString("fr-FR")} • Modèle : {selectedCreationForModal.model}
                </p>
              </div>
              <button
                onClick={() => setSelectedCreationForModal(null)}
                className="p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-stone-800 text-stone-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4">
              <div className="rounded-2xl overflow-hidden bg-stone-950 border border-stone-800 flex items-center justify-center max-h-[500px]">
                <img
                  src={selectedCreationForModal.imageUrl}
                  alt={selectedCreationForModal.prompt}
                  className="max-h-[480px] w-auto object-contain"
                />
              </div>

              <div className="p-3 bg-stone-50 dark:bg-stone-800 rounded-xl space-y-1 text-xs">
                <span className="font-bold text-stone-500 uppercase tracking-wider text-[10px] block">
                  Description / Prompt :
                </span>
                <p className="text-stone-800 dark:text-stone-200 leading-relaxed font-medium">
                  {selectedCreationForModal.prompt}
                </p>
                {selectedCreationForModal.enhancedPrompt && (
                  <p className="text-[11px] text-stone-500 dark:text-stone-400 italic pt-1">
                    Prompt optimisé : {selectedCreationForModal.enhancedPrompt}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap pt-2">
                <button
                  type="button"
                  onClick={() => handleDeleteCreation(selectedCreationForModal.id)}
                  className="px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-xl transition cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Supprimer</span>
                </button>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => handleUseForEdit(selectedCreationForModal)}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Wand2 className="w-4 h-4" />
                    <span>Modifier</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleShareCreation(selectedCreationForModal)}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 dark:bg-stone-800 text-stone-800 dark:text-stone-200 text-xs font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Partager</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownload(selectedCreationForModal.imageUrl, `veenem_${selectedCreationForModal.id}.png`)}
                    className="px-5 py-2 bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold rounded-xl transition cursor-pointer flex items-center gap-1.5 shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>Télécharger</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default VeenemImageAiView;

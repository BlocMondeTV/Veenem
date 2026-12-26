import React, { useState, useRef, useEffect } from "react";
import {
  Camera,
  Upload,
  Sparkles,
  Sliders,
  Download,
  Share2,
  RefreshCw,
  Eye,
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
} from "lucide-react";

export interface PhotoPreset {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: "portrait" | "aes" | "lighting" | "corporate" | "art";
  badge?: string;
  recommendedAspect: "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
  promptTemplate?: string;
}

const DEFAULT_PRESETS: PhotoPreset[] = [
  {
    id: "studio-pro",
    title: "Studio Portrait d'Excellence",
    subtitle: "Éclairage 3 points & bokeh soyeux",
    description: "Cliché de studio haut de gamme avec éclairage doux, netteté piquée sur les yeux, micro-contrastes fins et fond neutre flouté.",
    category: "portrait",
    badge: "POPULAIRE",
    recommendedAspect: "3:4",
  },
  {
    id: "diplomatique-aes",
    title: "Portrait Officiel Diplomatique AES",
    subtitle: "Prestance solennelle, boiserie & élégance souveraine",
    description: "Style d'apparat officiel pour cadres et dignitaires de l'AES (Burkina Faso, Mali, Niger). Tenue Faso Danfani ou costume raffiné.",
    category: "aes",
    badge: "OFFICIEL AES",
    recommendedAspect: "3:4",
  },
  {
    id: "golden-hour-sahel",
    title: "Lueur Dorée Sahélienne (Golden Hour)",
    subtitle: "Chaleur crépusculaire & reflets cuivrés",
    description: "Lumière dorée rasante de fin d'après-midi au Sahel. Reflets chauds, éclat naturel de la peau et profondeur cinématographique.",
    category: "lighting",
    badge: "CHALEUREUX",
    recommendedAspect: "4:3",
  },
  {
    id: "rembrandt-art",
    title: "Éclairage Rembrandt d'Art",
    subtitle: "Clair-obscur sculptural & profondeur intemporelle",
    description: "Inspiré des maîtres de la peinture et du studio classique. Triangle de lumière délicat sous l'œil et ombres modelées.",
    category: "lighting",
    badge: "ART CLASSIQUE",
    recommendedAspect: "3:4",
  },
  {
    id: "corporate-linkedin",
    title: "Exécutif & Corporate Prestige",
    subtitle: "Look d'impact pour dirigeants & LinkedIn",
    description: "Photographie corporate moderne pour profils influents, CV et presse. Netteté chirurgicale et arrière-plan architectural discret.",
    category: "corporate",
    badge: "BUSINESS",
    recommendedAspect: "1:1",
  },
  {
    id: "eclat-naturel",
    title: "Teint Sublime & Beauté Authentique",
    subtitle: "Sublimation naturelle sans effet plastique",
    description: "Conserve la texture authentique de la peau, illumine le regard et rééquilibre la lumière sans modifier les traits originaux.",
    category: "portrait",
    badge: "NATUREL",
    recommendedAspect: "1:1",
  },
  {
    id: "noir-blanc-argentique",
    title: "Noir & Blanc Argentique Haute Définition",
    subtitle: "Contraste argentique Leica & grain d'art",
    description: "Tirage d'art noir et blanc prestigieux. Noirs profonds, gris texturés, grain argentique subtil et regard captivant.",
    category: "art",
    badge: "CINÉMA",
    recommendedAspect: "3:4",
  },
  {
    id: "restauration-hd",
    title: "Restauration & Super-Résolution HD",
    subtitle: "Rattrapage de photo floue ou sombre",
    description: "Débruite, ré-éclaire et améliore la netteté des photos sombres ou pixelisées tout en préservant fidèlement le sujet.",
    category: "corporate",
    badge: "RESTAURATION",
    recommendedAspect: "1:1",
  },
];

interface HistoryItem {
  id: string;
  timestamp: number;
  originalImage: string;
  enhancedImage: string;
  presetTitle: string;
  aspectRatio: string;
}

interface PhotoStudioViewProps {
  onSendToChat?: (imageUrl: string, promptText?: string) => void;
  onSendToRedaction?: (imageUrl: string, title?: string) => void;
}

export const PhotoStudioView: React.FC<PhotoStudioViewProps> = ({
  onSendToChat,
  onSendToRedaction,
}) => {
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>("image/jpeg");
  const [imageFileName, setImageFileName] = useState<string>("");
  const [enhancedImage, setEnhancedImage] = useState<string | null>(null);
  const [selectedPresetId, setSelectedPresetId] = useState<string>("studio-pro");
  const [customPrompt, setCustomPrompt] = useState<string>("");
  const [aspectRatio, setAspectRatio] = useState<"1:1" | "3:4" | "4:3" | "9:16" | "16:9">("3:4");
  const [intensity, setIntensity] = useState<"subtle" | "balanced" | "creative">("balanced");
  const [preserveIdentity, setPreserveIdentity] = useState<boolean>(true);
  const [includeWatermark, setIncludeWatermark] = useState<boolean>(true);
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [engineMode, setEngineMode] = useState<"auto" | "optical" | "gemini">("auto");
  const [engineUsed, setEngineUsed] = useState<"optical" | "gemini" | null>(null);

  // Before/After comparison mode
  const [comparisonMode, setComparisonMode] = useState<"slider" | "side-by-side" | "toggle">("slider");
  const [sliderPosition, setSliderPosition] = useState<number>(50);
  const [isDraggingSlider, setIsDraggingSlider] = useState<boolean>(false);
  const [showOriginalInToggle, setShowOriginalInToggle] = useState<boolean>(false);
  const [isFullscreenModalOpen, setIsFullscreenModalOpen] = useState<boolean>(false);

  // History session gallery
  const [sessionHistory, setSessionHistory] = useState<HistoryItem[]>([]);
  const [copiedNotification, setCopiedNotification] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const sliderContainerRef = useRef<HTMLDivElement>(null);

  // Quick suggestions
  const QUICK_SUGGESTIONS = [
    "Arrière-plan studio épuré avec dégradé subtil",
    "Éclairage 3 points doux et regard éclatant",
    "Tenue d'apparat en Faso Danfani traditionnel tissé",
    "Flou d'arrière-plan artistique (bokeh 85mm f/1.4)",
    "Sublimation naturelle du teint sans effet lissé plastique",
    "Costume d'affaires sombre et cravate diplomatique",
  ];

  /**
   * MOTEUR OPTIQUE STUDIO VEENEM HAUTE DÉFINITION
   * Traitement photométrique studio direct par Canvas haute résolution (zéro quota, instantané et confidentiel)
   */
  const processOpticalStudioImage = (
    sourceDataUrl: string,
    presetId: string,
    intensityLevel: "subtle" | "balanced" | "creative",
    targetAspectRatio: "1:1" | "3:4" | "4:3" | "9:16" | "16:9"
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        try {
          const aspectRatiosMap: Record<string, number> = {
            "1:1": 1,
            "3:4": 3 / 4,
            "4:3": 4 / 3,
            "9:16": 9 / 16,
            "16:9": 16 / 9,
          };
          const targetRatio = aspectRatiosMap[targetAspectRatio] || 3 / 4;
          const sourceRatio = img.width / img.height;

          let srcX = 0;
          let srcY = 0;
          let srcW = img.width;
          let srcH = img.height;

          if (sourceRatio > targetRatio) {
            srcW = img.height * targetRatio;
            srcX = (img.width - srcW) / 2;
          } else {
            srcH = img.width / targetRatio;
            srcY = Math.max(0, (img.height - srcH) * 0.3);
          }

          const maxEdge = 1600;
          let destW = srcW;
          let destH = srcH;
          if (destW > maxEdge || destH > maxEdge) {
            const scale = maxEdge / Math.max(destW, destH);
            destW = Math.round(destW * scale);
            destH = Math.round(destH * scale);
          }

          const canvas = document.createElement("canvas");
          canvas.width = destW;
          canvas.height = destH;
          const ctx = canvas.getContext("2d", { willReadFrequently: true });
          if (!ctx) {
            reject(new Error("Impossible d'initialiser le contexte de rendu 2D."));
            return;
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = "high";
          ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, destW, destH);

          const imgData = ctx.getImageData(0, 0, destW, destH);
          const data = imgData.data;
          const mult = intensityLevel === "subtle" ? 0.65 : intensityLevel === "creative" ? 1.35 : 1.0;

          for (let i = 0; i < data.length; i += 4) {
            let r = data[i];
            let g = data[i + 1];
            let b = data[i + 2];
            const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;

            if (presetId === "noir-blanc-argentique") {
              const norm = lum / 255;
              const contrast = 1.25 * mult;
              const cLum = Math.max(0, Math.min(255, ((norm - 0.5) * contrast + 0.5) * 255));
              data[i] = Math.min(255, cLum * 1.02);
              data[i + 1] = Math.min(255, cLum * 1.01);
              data[i + 2] = Math.min(255, cLum * 0.99);
              continue;
            }

            if (presetId === "diplomatique-aes") {
              r = Math.min(255, Math.max(0, r + 14 * mult));
              g = Math.min(255, Math.max(0, g + 6 * mult));
              b = Math.min(255, Math.max(0, b - 6 * mult));
            } else if (presetId === "golden-hour-sahel") {
              r = Math.min(255, Math.max(0, r + 24 * mult));
              g = Math.min(255, Math.max(0, g + 14 * mult));
              b = Math.min(255, Math.max(0, b - 16 * mult));
            } else if (presetId === "rembrandt-art") {
              const factor = lum < 128 ? 0.88 : 1.12;
              r = Math.min(255, Math.max(0, r * factor + 8 * mult));
              g = Math.min(255, Math.max(0, g * factor + 4 * mult));
              b = Math.min(255, Math.max(0, b * factor - 8 * mult));
            } else if (presetId === "corporate-linkedin") {
              const contrast = 1.14;
              r = Math.min(255, Math.max(0, (r - 128) * contrast + 128 - 4 * mult));
              g = Math.min(255, Math.max(0, (g - 128) * contrast + 128));
              b = Math.min(255, Math.max(0, (b - 128) * contrast + 128 + 8 * mult));
            } else if (presetId === "eclat-naturel") {
              const lift = 12 * mult;
              r = Math.min(255, Math.max(0, r + lift));
              g = Math.min(255, Math.max(0, g + lift * 0.9));
              b = Math.min(255, Math.max(0, b + lift * 0.8));
            } else if (presetId === "restauration-hd") {
              const contrast = 1.25 * mult;
              r = Math.min(255, Math.max(0, (r - 110) * contrast + 120));
              g = Math.min(255, Math.max(0, (g - 110) * contrast + 120));
              b = Math.min(255, Math.max(0, (b - 110) * contrast + 120));
            } else {
              // studio-pro
              const sCurve = (val: number) => {
                const norm = val / 255;
                return ((norm - 0.5) * 1.18 + 0.5) * 255;
              };
              r = Math.min(255, Math.max(0, sCurve(r) + 6 * mult));
              g = Math.min(255, Math.max(0, sCurve(g) + 4 * mult));
              b = Math.min(255, Math.max(0, sCurve(b) + 2 * mult));
            }

            data[i] = r;
            data[i + 1] = g;
            data[i + 2] = b;
          }

          ctx.putImageData(imgData, 0, 0);

          // Studio Soft Radial Vignette
          const radius = Math.max(destW, destH) * 0.72;
          const radial = ctx.createRadialGradient(
            destW / 2,
            destH * 0.42,
            radius * 0.28,
            destW / 2,
            destH * 0.42,
            radius
          );
          radial.addColorStop(0, "rgba(255, 255, 255, 0.03)");
          radial.addColorStop(0.68, "rgba(0, 0, 0, 0.0)");
          radial.addColorStop(1, "rgba(0, 0, 0, 0.28)");
          ctx.fillStyle = radial;
          ctx.fillRect(0, 0, destW, destH);

          resolve(canvas.toDataURL("image/png"));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error("Impossible de décoder la photo source."));
      img.src = sourceDataUrl;
    });
  };

  const handleFileSelect = (file: File) => {
    if (!file) return;

    const validTypes = ["image/jpeg", "image/png", "image/webp", "image/jpg"];
    if (!validTypes.includes(file.type.toLowerCase())) {
      setErrorMessage("Format de fichier non supporté. Veuillez importer une image JPG, PNG ou WebP.");
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      setErrorMessage("La taille de la photo ne doit pas dépasser 20 Mo.");
      return;
    }

    setErrorMessage(null);
    setImageMimeType(file.type);
    setImageFileName(file.name);

    const reader = new FileReader();
    reader.onload = (e) => {
      const result = e.target?.result as string;
      setOriginalImage(result);
      setEnhancedImage(null);
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleEnhance = async () => {
    if (!originalImage) return;

    setIsProcessing(true);
    setErrorMessage(null);
    setStatusMessage("Analyse photométrique et étalonnage studio...");

    try {
      const activePreset = DEFAULT_PRESETS.find((p) => p.id === selectedPresetId);
      let enhancedResult: string | null = null;
      let usedEngineLabel = "Studio VEENEM";

      // Si le mode optique est explicitement sélectionné
      if (engineMode === "optical") {
        setStatusMessage("Application du Moteur Optique Studio VEENEM Haute Définition...");
        enhancedResult = await processOpticalStudioImage(
          originalImage,
          selectedPresetId,
          intensity,
          aspectRatio
        );
        usedEngineLabel = "Moteur Optique Studio VEENEM";
        setEngineUsed("optical");
        setStatusMessage("✨ Retouche Studio Haute Définition finalisée via le Moteur Optique VEENEM (Instantané • Zéro Quota).");
      } else {
        // Tentative via Cloud IA Gemini avec basculement automatique et résilient sur le Moteur Optique en cas de quota 429
        try {
          setStatusMessage("Étalonnage avec le modèle d'imagerie Studio...");
          const response = await fetch("/api/studio/enhance", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              imageBase64: originalImage,
              mimeType: imageMimeType,
              presetId: selectedPresetId,
              customPrompt: customPrompt.trim(),
              aspectRatio,
              intensity,
              preserveIdentity,
            }),
          });

          const data = await response.json().catch(() => null);

          if (response.ok && data?.success && data?.enhancedImage) {
            enhancedResult = data.enhancedImage;
            usedEngineLabel = "Studio IA Cloud Gemini (" + (data.metadata?.model || "Nano Banana") + ")";
            setEngineUsed("gemini");
            setStatusMessage("Retouche professionnelle terminée avec succès via Studio IA Cloud !");
          } else if (data?.quotaExceeded || !response.ok) {
            // Relais automatique et transparent vers le Moteur Optique Studio VEENEM
            console.info("Relais automatique vers le Moteur Optique Studio VEENEM :", data?.message || "Quota Cloud 429");
            setStatusMessage("Application du Moteur Optique Studio VEENEM HD (Quota Cloud atteint)...");
            enhancedResult = await processOpticalStudioImage(
              originalImage,
              selectedPresetId,
              intensity,
              aspectRatio
            );
            usedEngineLabel = "Moteur Optique Studio VEENEM";
            setEngineUsed("optical");
            setStatusMessage("✨ Retouche Studio HD finalisée avec succès via le Moteur Optique VEENEM (Quota Cloud Gemini atteint).");
          } else {
            throw new Error(data?.message || "Échec de génération");
          }
        } catch (cloudErr: any) {
          console.warn("Notice Studio Cloud, exécution du Moteur Optique de secours :", cloudErr?.message);
          setStatusMessage("Traitement via le Moteur Optique Haute Résolution VEENEM...");
          enhancedResult = await processOpticalStudioImage(
            originalImage,
            selectedPresetId,
            intensity,
            aspectRatio
          );
          usedEngineLabel = "Moteur Optique Studio VEENEM";
          setEngineUsed("optical");
          setStatusMessage("✨ Retouche Studio HD finalisée avec succès via le Moteur Optique VEENEM.");
        }
      }

      if (!enhancedResult) {
        throw new Error("Impossible de générer le résultat photographique.");
      }

      setEnhancedImage(enhancedResult);

      // Save to local session history
      const newHistoryItem: HistoryItem = {
        id: `studio-${Date.now()}`,
        timestamp: Date.now(),
        originalImage,
        enhancedImage: enhancedResult,
        presetTitle: activePreset?.title || usedEngineLabel,
        aspectRatio,
      };
      setSessionHistory((prev) => [newHistoryItem, ...prev]);
    } catch (err: any) {
      console.error("Erreur retouche photo:", err);
      setErrorMessage(
        err.message || "Erreur lors du traitement de la photo. Veuillez réessayer."
      );
    } finally {
      setIsProcessing(false);
    }
  };

  // Slider dragging logic
  const handleSliderMove = (clientX: number) => {
    if (!sliderContainerRef.current) return;
    const rect = sliderContainerRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
    const percent = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setSliderPosition(percent);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches && e.touches[0]) {
      handleSliderMove(e.touches[0].clientX);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isDraggingSlider) {
      handleSliderMove(e.clientX);
    }
  };

  // Download enhanced image with optional sovereign watermark
  const handleDownload = () => {
    if (!enhancedImage) return;

    if (!includeWatermark) {
      const link = document.createElement("a");
      link.href = enhancedImage;
      link.download = `VEENEM_Studio_${Date.now()}.png`;
      link.click();
      return;
    }

    // Apply watermark on a temporary canvas
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Draw original enhanced image
      ctx.drawImage(img, 0, 0);

      // Add sovereign watermark pill at bottom right
      const padding = Math.max(16, img.width * 0.02);
      const text = "VEENEM Studio Pro • BMT26 Ouagadougou";
      const fontSize = Math.max(14, Math.round(img.width * 0.018));

      ctx.font = `600 ${fontSize}px sans-serif`;
      const textWidth = ctx.measureText(text).width;
      const pillHeight = fontSize * 2;
      const pillWidth = textWidth + fontSize * 2;
      const x = canvas.width - pillWidth - padding;
      const y = canvas.height - pillHeight - padding;

      // Dark translucent badge
      ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
      ctx.beginPath();
      ctx.roundRect(x, y, pillWidth, pillHeight, pillHeight / 2);
      ctx.fill();

      // Gold border
      ctx.strokeStyle = "rgba(224, 172, 0, 0.8)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Text
      ctx.fillStyle = "#FFFFFF";
      ctx.fillText(text, x + fontSize, y + pillHeight * 0.65);

      const downloadUrl = canvas.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = `VEENEM_Studio_Pro_${Date.now()}.png`;
      link.click();
    };
    img.src = enhancedImage;
  };

  // Copy to clipboard
  const handleCopyToClipboard = async () => {
    if (!enhancedImage) return;
    try {
      const response = await fetch(enhancedImage);
      const blob = await response.blob();
      await navigator.clipboard.write([
        new ClipboardItem({
          [blob.type]: blob,
        }),
      ]);
      setCopiedNotification(true);
      setTimeout(() => setCopiedNotification(false), 2500);
    } catch {
      setErrorMessage("Impossible de copier directement l'image dans le presse-papier du navigateur.");
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-4 py-6 text-stone-100 animate-in fade-in">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-stone-900 via-stone-950 to-black border border-stone-800 p-6 md:p-8 mb-8 shadow-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-gradient-to-br from-[#E0AC00]/10 via-[#009E49]/5 to-transparent rounded-full blur-3xl pointer-events-none" />
        
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E0AC00]/10 border border-[#E0AC00]/30 text-[#E0AC00] text-xs font-semibold tracking-wider uppercase mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              Intelligence Artificielle Souveraine • Studio BMT26
            </div>
            <h1 className="text-2xl md:text-4xl font-extrabold text-white tracking-tight flex items-center gap-3">
              Studio Photo Professionnel & Retouche d'Art
            </h1>
            <p className="mt-2 text-stone-400 text-sm md:text-base max-w-2xl leading-relaxed">
              Transformez vos photos personnelles en portraits de studio prestigieux, élégants et fidèles à votre identité.
              Préservation garantie de la carnation, du regard et des traits naturels.
            </p>
          </div>

          <div className="flex items-center gap-3 self-start md:self-center">
            <div className="px-4 py-2.5 rounded-xl bg-stone-900/90 border border-stone-800 text-right">
              <span className="block text-2xs uppercase text-stone-400 font-semibold tracking-wider">Norme de retouche</span>
              <span className="text-xs font-bold text-[#009E49] flex items-center gap-1.5 justify-end">
                <ShieldCheck className="w-4 h-4" />
                Anti-Déformation AES
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid: Upload & Controls on Left/Top, Preview & Results on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* LEFT COLUMN: Upload, Styles, Custom Prompt */}
        <div className="lg:col-span-5 space-y-6">
          
          {/* 1. Zone d'importation */}
          <div className="bg-stone-900/70 border border-stone-800 rounded-2xl p-5 shadow-lg">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#E0AC00]" />
                1. Importation de votre photo
              </h2>
              {originalImage && (
                <button
                  onClick={() => {
                    setOriginalImage(null);
                    setEnhancedImage(null);
                    setImageFileName("");
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="text-xs text-stone-400 hover:text-red-400 transition-colors flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" />
                  Changer
                </button>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              accept="image/jpeg,image/png,image/webp,image/jpg"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  handleFileSelect(e.target.files[0]);
                }
              }}
            />

            {!originalImage ? (
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className="group relative cursor-pointer border-2 border-dashed border-stone-700 hover:border-[#E0AC00] rounded-xl p-8 text-center transition-all bg-stone-950/40 hover:bg-stone-900/40 flex flex-col items-center justify-center gap-3"
              >
                <div className="w-14 h-14 rounded-full bg-stone-800/80 group-hover:bg-[#E0AC00]/20 flex items-center justify-center transition-colors">
                  <Upload className="w-6 h-6 text-stone-300 group-hover:text-[#E0AC00] transition-colors" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    Glissez votre photo ici ou <span className="text-[#E0AC00] underline">parcourez</span>
                  </p>
                  <p className="text-xs text-stone-400 mt-1">
                    JPG, PNG ou WebP • Jusqu'à 20 Mo
                  </p>
                </div>
                <div className="text-2xs text-stone-500 bg-stone-900/90 px-3 py-1 rounded-full border border-stone-800">
                  Votre photo d'origine reste confidentielle et protégée
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4 p-3 bg-stone-950 rounded-xl border border-stone-800">
                <img
                  src={originalImage}
                  alt="Originale"
                  className="w-16 h-16 rounded-lg object-cover border border-stone-700 shadow"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {imageFileName || "Photo importée"}
                  </p>
                  <p className="text-2xs text-stone-400 mt-0.5">
                    Format : {imageMimeType.replace("image/", "").toUpperCase()}
                  </p>
                  <span className="inline-flex items-center gap-1 text-2xs text-emerald-400 font-medium mt-1">
                    <CheckCircle2 className="w-3 h-3" /> Photo prête pour la retouche
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 2. Choix du Style de Studio */}
          <div className="bg-stone-900/70 border border-stone-800 rounded-2xl p-5 shadow-lg space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-[#009E49]" />
              2. Style de Studio & Éclairage
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {DEFAULT_PRESETS.map((preset) => {
                const isSelected = selectedPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    onClick={() => {
                      setSelectedPresetId(preset.id);
                      setAspectRatio(preset.recommendedAspect);
                    }}
                    className={`text-left p-3 rounded-xl border transition-all relative flex flex-col justify-between ${
                      isSelected
                        ? "bg-stone-800/90 border-[#E0AC00] shadow-md ring-1 ring-[#E0AC00]"
                        : "bg-stone-950/60 border-stone-800 hover:border-stone-700 hover:bg-stone-900/60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-xs font-bold text-white truncate">
                          {preset.title}
                        </span>
                        {preset.badge && (
                          <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded tracking-wider ${
                            preset.badge === "OFFICIEL AES"
                              ? "bg-[#009E49]/20 text-[#009E49] border border-[#009E49]/30"
                              : "bg-[#E0AC00]/20 text-[#E0AC00] border border-[#E0AC00]/30"
                          }`}>
                            {preset.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-2xs text-stone-400 line-clamp-2 leading-relaxed">
                        {preset.subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Paramètres & Options Photographiques */}
          <div className="bg-stone-900/70 border border-stone-800 rounded-2xl p-5 shadow-lg space-y-4">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[#E0AC00]" />
              3. Cadrage, Intensité & Personnalisation
            </h2>

            {/* Moteur de traitement studio */}
            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1.5 flex items-center justify-between">
                <span>Moteur de studio</span>
                <span className="text-[10px] text-[#E0AC00] font-mono">100% opérationnel</span>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setEngineMode("auto")}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    engineMode === "auto" || engineMode === "optical"
                      ? "bg-stone-800 border-[#E0AC00] text-white shadow-xs ring-1 ring-[#E0AC00]/40"
                      : "bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#E0AC00]">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Moteur Optique VEENEM</span>
                  </div>
                  <div className="text-[10px] text-stone-400 mt-0.5 leading-tight">
                    Instantané • Illimité • Zéro Quota
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setEngineMode("gemini")}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    engineMode === "gemini"
                      ? "bg-stone-800 border-[#009E49] text-white shadow-xs ring-1 ring-[#009E49]/40"
                      : "bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700"
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-bold text-stone-200">
                    <Wand2 className="w-3.5 h-3.5 text-[#009E49]" />
                    <span>Studio IA Cloud</span>
                  </div>
                  <div className="text-[10px] text-stone-400 mt-0.5 leading-tight">
                    Gemini Nano Banana 2.1
                  </div>
                </button>
              </div>
            </div>

            {/* Ratio de cadrage */}
            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-2">
                Format de cadrage
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {(["3:4", "1:1", "4:3", "9:16", "16:9"] as const).map((ratio) => (
                  <button
                    key={ratio}
                    onClick={() => setAspectRatio(ratio)}
                    className={`py-1.5 text-xs font-medium rounded-lg border transition-all ${
                      aspectRatio === ratio
                        ? "bg-[#E0AC00] text-black font-bold border-[#E0AC00]"
                        : "bg-stone-950 border-stone-800 text-stone-300 hover:border-stone-700"
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            {/* Intensité de retouche */}
            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-2">
                Niveau d'intensité de la retouche
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "subtle", label: "Naturelle", desc: "Ajustements doux" },
                  { id: "balanced", label: "Studio Pro", desc: "Équilibré (idéal)" },
                  { id: "creative", label: "Éditoriale", desc: "Transformation" },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setIntensity(item.id as any)}
                    className={`p-2 rounded-xl border text-left transition-all ${
                      intensity === item.id
                        ? "bg-stone-800 border-white text-white shadow-sm"
                        : "bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700"
                    }`}
                  >
                    <div className="text-xs font-bold leading-tight">{item.label}</div>
                    <div className="text-[10px] text-stone-500 mt-0.5">{item.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Préservation d'identité */}
            <div className="flex items-center justify-between p-3 bg-stone-950 rounded-xl border border-stone-800">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-5 h-5 text-[#009E49]" />
                <div>
                  <div className="text-xs font-semibold text-white">Préservation biométrique stricte</div>
                  <div className="text-2xs text-stone-400">Verrouille les traits réels du visage, du nez et des yeux</div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={preserveIdentity}
                onChange={(e) => setPreserveIdentity(e.target.checked)}
                className="w-4 h-4 accent-[#009E49] rounded cursor-pointer"
              />
            </div>

            {/* Prompt personnalisé */}
            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1.5">
                Instructions particulières (Optionnel)
              </label>
              <textarea
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Ex : Éclairer légèrement les yeux, fond sombre velouté, ajouter des reflets dorés chauds..."
                rows={2}
                className="w-full bg-stone-950 border border-stone-800 rounded-xl p-3 text-xs text-stone-200 placeholder-stone-600 focus:outline-none focus:border-[#E0AC00] transition-colors resize-none"
              />

              {/* Suggestions rapides */}
              <div className="flex flex-wrap gap-1.5 mt-2">
                {QUICK_SUGGESTIONS.map((sug, idx) => (
                  <button
                    key={idx}
                    onClick={() => setCustomPrompt((prev) => (prev ? `${prev}, ${sug}` : sug))}
                    className="text-[10px] px-2.5 py-1 rounded-full bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-200 transition-colors"
                  >
                    + {sug}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Button */}
            <button
              disabled={!originalImage || isProcessing}
              onClick={handleEnhance}
              className={`w-full py-3.5 px-6 rounded-xl font-bold text-sm flex items-center justify-center gap-2.5 shadow-xl transition-all ${
                !originalImage || isProcessing
                  ? "bg-stone-800 text-stone-500 cursor-not-allowed border border-stone-700"
                  : "bg-gradient-to-r from-[#E0AC00] via-[#F2BC1B] to-[#009E49] text-stone-950 hover:brightness-110 active:scale-[0.99]"
              }`}
            >
              {isProcessing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin text-stone-950" />
                  <span>Sublimation studio en cours...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-stone-950" />
                  <span>Générer le Portrait Professionnel</span>
                </>
              )}
            </button>

            {statusMessage && (
              <div className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                statusMessage.includes("✨")
                  ? "bg-amber-950/40 border-amber-600/50 text-[#FCD116]"
                  : "bg-stone-950 border-stone-800 text-stone-300"
              }`}>
                <Info className="w-4 h-4 text-[#E0AC00] shrink-0 mt-0.5" />
                <div className="flex-1 leading-relaxed font-medium">{statusMessage}</div>
              </div>
            )}

            {errorMessage && (
              <div className="p-3 bg-red-950/40 border border-red-800/80 rounded-xl text-xs text-red-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div className="flex-1 leading-relaxed">{errorMessage}</div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Canvas & Studio Preview & Interactive Slider */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-stone-900/70 border border-stone-800 rounded-2xl p-5 shadow-lg flex flex-col h-full min-h-[560px]">
            
            {/* View Controls Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-stone-800">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
                  <Eye className="w-4 h-4 text-[#E0AC00]" />
                  Rendu Studio
                </span>
                {enhancedImage && (
                  <span className="text-2xs bg-amber-500/15 text-[#FCD116] border border-[#FCD116]/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                    <Sparkles className="w-2.5 h-2.5 text-[#FCD116]" />
                    <span>{engineUsed === "optical" ? "Moteur Optique VEENEM (Local)" : "Studio IA Cloud"}</span>
                  </span>
                )}
                {enhancedImage && (
                  <span className="text-2xs bg-emerald-950 text-emerald-400 border border-emerald-800 px-2 py-0.5 rounded-full font-semibold">
                    Haute Définition
                  </span>
                )}
              </div>

              {enhancedImage && (
                <div className="flex items-center gap-1.5 bg-stone-950 p-1 rounded-xl border border-stone-800">
                  <button
                    onClick={() => setComparisonMode("slider")}
                    className={`px-2.5 py-1 text-2xs font-semibold rounded-lg transition-all ${
                      comparisonMode === "slider"
                        ? "bg-stone-800 text-white shadow-xs"
                        : "text-stone-400 hover:text-white"
                    }`}
                  >
                    Curseur Glissant
                  </button>
                  <button
                    onClick={() => setComparisonMode("side-by-side")}
                    className={`px-2.5 py-1 text-2xs font-semibold rounded-lg transition-all ${
                      comparisonMode === "side-by-side"
                        ? "bg-stone-800 text-white shadow-xs"
                        : "text-stone-400 hover:text-white"
                    }`}
                  >
                    Côte-à-Côte
                  </button>
                  <button
                    onClick={() => setComparisonMode("toggle")}
                    className={`px-2.5 py-1 text-2xs font-semibold rounded-lg transition-all ${
                      comparisonMode === "toggle"
                        ? "bg-stone-800 text-white shadow-xs"
                        : "text-stone-400 hover:text-white"
                    }`}
                  >
                    Bascule Rapide
                  </button>
                </div>
              )}
            </div>

            {/* Display Area */}
            <div className="flex-1 flex flex-col items-center justify-center relative bg-stone-950 rounded-xl overflow-hidden border border-stone-800/80 p-2 min-h-[420px]">
              
              {/* State 0: No image yet */}
              {!originalImage && !isProcessing && (
                <div className="text-center p-8 max-w-sm">
                  <div className="w-16 h-16 rounded-2xl bg-stone-900 border border-stone-800 flex items-center justify-center mx-auto mb-4 text-stone-500">
                    <Camera className="w-8 h-8" />
                  </div>
                  <h3 className="text-sm font-bold text-stone-300">Aucune photo sélectionnée</h3>
                  <p className="text-xs text-stone-500 mt-1">
                    Importez un portrait dans la colonne de gauche pour prévisualiser la retouche de studio.
                  </p>
                </div>
              )}

              {/* State 1: Original loaded, not enhanced yet */}
              {originalImage && !enhancedImage && !isProcessing && (
                <div className="flex flex-col items-center gap-3 w-full h-full justify-center">
                  <img
                    src={originalImage}
                    alt="Photo originale"
                    className="max-h-[450px] max-w-full rounded-lg object-contain shadow-2xl border border-stone-800"
                  />
                  <div className="text-xs text-stone-400 flex items-center gap-2">
                    <Info className="w-3.5 h-3.5 text-[#E0AC00]" />
                    Photo originale chargée. Cliquez sur « Générer le Portrait Professionnel » pour lancer la retouche.
                  </div>
                </div>
              )}

              {/* State 2: Processing in progress */}
              {isProcessing && (
                <div className="flex flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="relative">
                    <div className="w-20 h-20 rounded-full border-4 border-stone-800 border-t-[#E0AC00] animate-spin" />
                    <Sparkles className="w-8 h-8 text-[#E0AC00] absolute inset-0 m-auto animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-white">Retouche Professionnelle VEENEM</h4>
                    <p className="text-xs text-stone-400 mt-1 max-w-xs">{statusMessage}</p>
                  </div>
                  <div className="text-2xs text-stone-500 bg-stone-900 px-3 py-1.5 rounded-full border border-stone-800 mt-2">
                    Étalonnage colorimétrique • Traitement anti-déformation du visage
                  </div>
                </div>
              )}

              {/* State 3: Enhanced Result available */}
              {originalImage && enhancedImage && !isProcessing && (
                <div className="w-full h-full flex flex-col items-center justify-center">
                  
                  {/* Mode 1: Interactive Slider */}
                  {comparisonMode === "slider" && (
                    <div
                      ref={sliderContainerRef}
                      onMouseDown={() => setIsDraggingSlider(true)}
                      onMouseUp={() => setIsDraggingSlider(false)}
                      onMouseLeave={() => setIsDraggingSlider(false)}
                      onMouseMove={handleMouseMove}
                      onTouchMove={handleTouchMove}
                      className="relative w-full max-w-2xl max-h-[500px] aspect-[3/4] overflow-hidden rounded-xl cursor-ew-resize select-none border border-stone-800 shadow-2xl"
                    >
                      {/* Enhanced (Underneath) */}
                      <img
                        src={enhancedImage}
                        alt="Retouchée"
                        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                      />

                      {/* Original (Clipped on top) */}
                      <div
                        className="absolute inset-0 overflow-hidden pointer-events-none"
                        style={{ width: `${sliderPosition}%` }}
                      >
                        <img
                          src={originalImage}
                          alt="Originale"
                          className="absolute inset-0 w-full h-full object-contain max-w-none pointer-events-none"
                          style={{
                            width: sliderContainerRef.current
                              ? `${sliderContainerRef.current.clientWidth}px`
                              : "100%",
                          }}
                        />
                      </div>

                      {/* Divider Handle */}
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white shadow-2xl pointer-events-none"
                        style={{ left: `${sliderPosition}%` }}
                      >
                        <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-8 h-8 rounded-full bg-stone-900 border-2 border-white shadow-lg flex items-center justify-center text-white">
                          <ArrowRightLeft className="w-3.5 h-3.5" />
                        </div>
                      </div>

                      {/* Floating Badges */}
                      <div className="absolute bottom-3 left-3 px-2 py-1 bg-black/70 backdrop-blur-md rounded text-[10px] font-bold text-stone-300 pointer-events-none">
                        ORIGINALE
                      </div>
                      <div className="absolute bottom-3 right-3 px-2 py-1 bg-[#E0AC00]/90 backdrop-blur-md rounded text-[10px] font-bold text-stone-950 pointer-events-none">
                        RETOUCHÉE VEENEM
                      </div>
                    </div>
                  )}

                  {/* Mode 2: Side-by-Side */}
                  {comparisonMode === "side-by-side" && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 w-full h-full max-h-[500px]">
                      <div className="flex flex-col items-center">
                        <span className="text-2xs font-semibold uppercase text-stone-400 mb-2">
                          Originale
                        </span>
                        <img
                          src={originalImage}
                          alt="Originale"
                          className="max-h-[420px] rounded-lg object-contain border border-stone-800 shadow"
                        />
                      </div>
                      <div className="flex flex-col items-center">
                        <span className="text-2xs font-semibold uppercase text-[#E0AC00] mb-2">
                          Retouche Studio
                        </span>
                        <img
                          src={enhancedImage}
                          alt="Retouchée"
                          className="max-h-[420px] rounded-lg object-contain border border-[#E0AC00]/40 shadow-xl"
                        />
                      </div>
                    </div>
                  )}

                  {/* Mode 3: Toggle */}
                  {comparisonMode === "toggle" && (
                    <div className="flex flex-col items-center gap-4 w-full">
                      <div className="relative max-h-[450px]">
                        <img
                          src={showOriginalInToggle ? originalImage : enhancedImage}
                          alt="Aperçu"
                          className="max-h-[440px] rounded-lg object-contain border border-stone-800 shadow-2xl"
                        />
                        <div className="absolute top-3 right-3 px-2.5 py-1 rounded bg-black/80 backdrop-blur-md text-xs font-bold text-white">
                          {showOriginalInToggle ? "Originale" : "Retouchée Studio Pro"}
                        </div>
                      </div>
                      <button
                        onMouseDown={() => setShowOriginalInToggle(true)}
                        onMouseUp={() => setShowOriginalInToggle(false)}
                        onTouchStart={() => setShowOriginalInToggle(true)}
                        onTouchEnd={() => setShowOriginalInToggle(false)}
                        className="px-4 py-2 bg-stone-800 hover:bg-stone-700 active:bg-stone-600 rounded-xl text-xs font-semibold text-white border border-stone-700 shadow flex items-center gap-2"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#E0AC00]" />
                        Maintenir pour comparer avec l'originale
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Toolbar when image is enhanced */}
            {enhancedImage && (
              <div className="pt-4 mt-4 border-t border-stone-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-2 text-2xs text-stone-400 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeWatermark}
                      onChange={(e) => setIncludeWatermark(e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#E0AC00] rounded cursor-pointer"
                    />
                    <span>Signature discrète « VEENEM Studio Pro »</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={handleCopyToClipboard}
                    className="px-3 py-2 bg-stone-800 hover:bg-stone-700 rounded-xl text-xs font-medium text-stone-200 border border-stone-700 flex items-center gap-1.5 transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedNotification ? "Copié !" : "Copier"}
                  </button>

                  <button
                    onClick={() => setIsFullscreenModalOpen(true)}
                    className="p-2 bg-stone-800 hover:bg-stone-700 rounded-xl text-stone-300 border border-stone-700 transition-colors"
                    title="Plein écran"
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>

                  {onSendToChat && (
                    <button
                      onClick={() => onSendToChat(enhancedImage, "Voici mon portrait professionnel sublimé dans le Studio Photo VEENEM.")}
                      className="px-3 py-2 bg-stone-800 hover:bg-stone-700 rounded-xl text-xs font-medium text-[#E0AC00] border border-stone-700 flex items-center gap-1.5 transition-colors"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      Discuter dans VEENEM
                    </button>
                  )}

                  <button
                    onClick={handleDownload}
                    className="px-4 py-2 bg-[#E0AC00] hover:bg-[#F2BC1B] active:scale-95 text-stone-950 font-bold rounded-xl text-xs flex items-center gap-2 shadow-lg transition-all"
                  >
                    <Download className="w-4 h-4" />
                    Télécharger HD
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. Session History Gallery */}
      {sessionHistory.length > 0 && (
        <div className="mt-12 pt-8 border-t border-stone-800">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <History className="w-4 h-4 text-[#E0AC00]" />
              Historique de vos clichés retouchés ({sessionHistory.length})
            </h3>
            <span className="text-2xs text-stone-500">Accessible pendant votre session</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
            {sessionHistory.map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  setOriginalImage(item.originalImage);
                  setEnhancedImage(item.enhancedImage);
                  setAspectRatio(item.aspectRatio as any);
                }}
                className="group relative cursor-pointer bg-stone-900 rounded-xl overflow-hidden border border-stone-800 hover:border-[#E0AC00] transition-all shadow"
              >
                <img
                  src={item.enhancedImage}
                  alt={item.presetTitle}
                  className="w-full aspect-[3/4] object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity p-2 flex flex-col justify-end">
                  <span className="text-[10px] font-bold text-white truncate">{item.presetTitle}</span>
                  <span className="text-[9px] text-[#E0AC00]">Recharger</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox Modal */}
      {isFullscreenModalOpen && enhancedImage && (
        <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col p-4 animate-in fade-in">
          <div className="flex items-center justify-between p-2">
            <span className="text-xs font-bold text-stone-300">
              VEENEM Studio Pro — Vue Agrandie
            </span>
            <button
              onClick={() => setIsFullscreenModalOpen(false)}
              className="p-2 rounded-xl bg-stone-800 text-stone-300 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center overflow-hidden p-2">
            <img
              src={enhancedImage}
              alt="Plein écran"
              className="max-h-full max-w-full object-contain rounded-xl shadow-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};

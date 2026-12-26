import React, { useState, useEffect } from "react";
import {
  Globe2,
  Calendar,
  Layers,
  Filter,
  Search,
  CheckCircle2,
  Share2,
  Send,
  PlusCircle,
  ExternalLink,
  ShieldCheck,
  TrendingUp,
  Clock,
  Sparkles,
  ChevronRight,
  RefreshCw,
  Award,
  BarChart3,
  BookmarkCheck,
  Copy,
  Check,
  Edit3,
  Trash2,
  AlertTriangle,
  FileCheck,
  Radio,
  Image as ImageIcon,
  Tag
} from "lucide-react";
import {
  VeilleItem,
  VeilleCountry,
  VeilleCategory,
  VeilleNature,
  VeilleVerificationStatus,
  VeilleConfig
} from "../types";
import { MEDO_CONFIG } from "../constants";
import { OfflineCache } from "../utils/offlineCache";
import { getStaffAuthHeaders } from "../utils/adminSession";
import { useAuth } from "../firebase/AuthContext";

const COUNTRIES: (VeilleCountry | "TOUS")[] = [
  "TOUS",
  "Burkina Faso",
  "Mali",
  "Niger",
  "AES (Alliance des États du Sahel)",
];

const CATEGORIES: (VeilleCategory | "TOUTES")[] = [
  "TOUTES",
  "Agriculture",
  "Infrastructures",
  "Énergie",
  "Eau",
  "Santé",
  "Éducation",
  "Emploi",
  "Économie",
  "Industrie",
  "Production locale",
  "Technologie et numérique",
  "Transports",
  "Défense et sécurité",
  "Finances publiques",
  "Diplomatie",
  "Mines & Ressources",
];

const NATURES: (VeilleNature | "TOUTES")[] = [
  "TOUTES",
  "Fait confirmé",
  "Annonce officielle",
  "Projet",
  "Réalisation en cours",
  "Réalisation achevée",
  "Déclaration",
  "Résultat constaté",
];

const VERIFICATION_STATUSES: (VeilleVerificationStatus | "TOUS")[] = [
  "TOUS",
  "OFFICIELLE",
  "CONFIRMÉE",
  "VÉRIFIÉE",
  "EN ATTENTE DE VÉRIFICATION",
  "À VALIDER",
];

const SLOTS = ["TOUS", "MATIN (08h)", "MIDI (13h)", "SOIR (19h)"] as const;

interface VeilleAesViewProps {
  onAskBlocMindFast?: (prompt: string) => void;
  userRole?: "public" | "journalist";
}

export const VeilleAesView: React.FC<VeilleAesViewProps> = ({ onAskBlocMindFast, userRole = "public" }) => {
  const { user } = useAuth();
  const [items, setItems] = useState<VeilleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCountry, setSelectedCountry] = useState<VeilleCountry | "TOUS">("TOUS");
  const [selectedCategory, setSelectedCategory] = useState<VeilleCategory | "TOUTES">("TOUTES");
  const [selectedNature, setSelectedNature] = useState<VeilleNature | "TOUTES">("TOUTES");
  const [selectedVerification, setSelectedVerification] = useState<VeilleVerificationStatus | "TOUS">("TOUS");
  const [selectedSlot, setSelectedSlot] = useState<string>("TOUS");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedItem, setSelectedItem] = useState<VeilleItem | null>(null);

  // Notifications & Copy state
  const [notice, setNotice] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modals
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false);
  const [isFacebookConfirmOpen, setIsFacebookConfirmOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);

  // New item submission / AI analysis state
  const [analyzingEvent, setAnalyzingEvent] = useState(false);
  const [eventInput, setEventInput] = useState("");
  const [formCountry, setFormCountry] = useState<VeilleCountry>("Burkina Faso");
  const [formCategory, setFormCategory] = useState<VeilleCategory>("Agriculture");
  const [formNature, setFormNature] = useState<VeilleNature>("Fait confirmé");
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [formAvailableData, setFormAvailableData] = useState<string>("");
  const [formConfirmedElements, setFormConfirmedElements] = useState<string>("");
  const [formImageUrl, setFormImageUrl] = useState<string>("");
  const [formImageType, setFormImageType] = useState<"PHOTO_REELLE_SOURCÉE" | "ILLUSTRATION_IA_SYMBOLIQUE">("PHOTO_REELLE_SOURCÉE");
  const [formImageCredit, setFormImageCredit] = useState<string>("Desk BMT26");
  const [formSourcesText, setFormSourcesText] = useState<string>("Présidence du Faso (Niveau 1); AIB (Niveau 2)");
  const [generatedAnalysis, setGeneratedAnalysis] = useState("");

  // Edit item form state
  const [editForm, setEditForm] = useState<Partial<VeilleItem>>({});

  // Verify form state
  const [verifyStatus, setVerifyStatus] = useState<VeilleVerificationStatus>("OFFICIELLE");
  const [verifyNotes, setVerifyNotes] = useState("");

  // Config state
  const [config, setConfig] = useState<VeilleConfig | null>(null);

  const fetchConfig = async () => {
    try {
      const res = await fetch("/api/veille-config");
      const data = await res.json();
      if (data.success) {
        setConfig(data.config);
      }
    } catch (e) {
      console.warn("Config load notice:", e);
    }
  };

  // Fetch veille records
  const fetchItems = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedCountry !== "TOUS") params.append("country", selectedCountry);
      if (selectedCategory !== "TOUTES") params.append("category", selectedCategory);
      if (selectedNature !== "TOUTES") params.append("nature", selectedNature);
      if (selectedVerification !== "TOUS") params.append("verificationStatus", selectedVerification);
      if (searchQuery.trim()) params.append("search", searchQuery.trim());

      const res = await fetch(`/api/veille-aes?${params.toString()}`);
      const data = await res.json();
      if (data.success && data.items) {
        // Save items to offline cache
        OfflineCache.saveVeilleItems(data.items);
        let filtered = data.items;
        if (selectedSlot !== "TOUS") {
          filtered = filtered.filter((i: VeilleItem) => i.publishedAtSlot?.includes(selectedSlot.replace(" (08h)", "").replace(" (13h)", "").replace(" (19h)", "")));
        }
        setItems(filtered);
        if (selectedItem) {
          const updatedSelected = filtered.find((i: VeilleItem) => i.id === selectedItem.id);
          if (updatedSelected) setSelectedItem(updatedSelected);
        } else if (filtered.length > 0 && !selectedItem) {
          setSelectedItem(filtered[0]);
        }
      }
    } catch (err) {
      console.warn("Erreur chargement veille AES (basculement cache local):", err);
      const cached = OfflineCache.loadVeilleItems();
      if (cached && cached.length > 0) {
        setItems(cached);
        if (!selectedItem && cached.length > 0) setSelectedItem(cached[0]);
        setNotice({
          type: "info",
          message: `📡 Mode Hors-ligne : ${cached.length} fiches de veille chargées depuis le cache local.`,
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItems();
    fetchConfig();
  }, [selectedCountry, selectedCategory, selectedNature, selectedVerification, selectedSlot]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchItems();
  };

  // Trigger continuous scan (Section 20 & 31)
  const handleTriggerScan = async () => {
    setIsScanning(true);
    try {
      const res = await fetch("/api/veille-aes/refresh-scan", {
        method: "POST",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
      });
      const data = await res.json();
      if (data.success) {
        setNotice({
          type: "success",
          message: `📡 Scan continu exécuté : ${data.message} (${data.totalTracked} fiches sous surveillance continue 2023-aujourd'hui).`
        });
        fetchItems();
      } else {
        setNotice({ type: "error", message: data.error || "Action réservée au personnel authentifié." });
      }
    } catch (e: any) {
      setNotice({ type: "error", message: "Erreur lors du scan de veille continue." });
    } finally {
      setIsScanning(false);
    }
  };

  // Official Facebook Publishing (Section 26 & 29)
  const handlePublishFacebook = async (slot?: string) => {
    if (!selectedItem) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedItem.id}/publish-facebook`, {
        method: "POST",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
        body: JSON.stringify({ slot: slot || selectedItem.publishedAtSlot || "MIDI (13h)" }),
      });
      const data = await res.json();
      if (data.success) {
        setNotice({
          type: "success",
          message: `📢 Publication BMT26 officielle transmise avec succès sur la page Facebook "Patriotisme à vie 🇧🇫" (${data.fbPostId}).`
        });
        setIsFacebookConfirmOpen(false);
        fetchItems();
      } else {
        setNotice({ type: "error", message: data.error || "Échec de publication sur la page Facebook." });
      }
    } catch (err: any) {
      setNotice({ type: "error", message: err.message || "Erreur de connexion Facebook." });
    }
  };

  // Schedule slot
  const handleScheduleSlot = async (slot: "MATIN (08h)" | "MIDI (13h)" | "SOIR (19h)") => {
    if (!selectedItem) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedItem.id}/schedule`, {
        method: "POST",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
        body: JSON.stringify({ slot }),
      });
      const data = await res.json();
      if (data.success) {
        setNotice({
          type: "info",
          message: `🗓️ Fiche programmée avec succès pour le créneau ${slot} sur Facebook.`
        });
        fetchItems();
      } else {
        setNotice({ type: "error", message: data.error || "Action réservée au personnel authentifié." });
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Run AI analysis on raw notes
  const handleAnalyzeEvent = async () => {
    if (!eventInput.trim()) return;
    setAnalyzingEvent(true);
    try {
      const res = await fetch("/api/veille-aes/analyze-event", {
        method: "POST",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
        body: JSON.stringify({
          promptText: eventInput,
          country: formCountry,
          category: formCategory,
        }),
      });
      const data = await res.json();
      if (data.success && data.result) {
        setGeneratedAnalysis(data.result);
      } else if (data.error) {
        setNotice({ type: "error", message: data.error });
      }
    } catch (err) {
      console.error("Erreur analyse veille:", err);
    } finally {
      setAnalyzingEvent(false);
    }
  };

  // Save new validated event with anti-duplicate protection
  const handleSaveAnalyzedEvent = async () => {
    try {
      let title = `Réalisation ${formCategory} - ${formCountry}`;
      let summary = eventInput;
      let details = eventInput;

      if (generatedAnalysis) {
        const titleMatch = generatedAnalysis.match(/TITRE:\s*([^\n\r]+)/i);
        if (titleMatch) title = titleMatch[1].trim();

        const summaryMatch = generatedAnalysis.match(/RÉSUMÉ:\s*([\s\S]*?)(?=DÉTAILS:|$)/i);
        if (summaryMatch) summary = summaryMatch[1].trim();

        const detailsMatch = generatedAnalysis.match(/DÉTAILS:\s*([\s\S]*?)(?=STATUT VÉRIFICATION:|$)/i);
        if (detailsMatch) details = detailsMatch[1].trim();
      }

      // Parse confirmed elements
      const confirmedList = formConfirmedElements
        ? formConfirmedElements.split(";").map((s) => s.trim()).filter(Boolean)
        : [summary.slice(0, 80)];

      // Parse sources
      const sourcesList = formSourcesText
        ? formSourcesText.split(";").map((s) => {
            const raw = s.trim();
            const levelMatch = raw.match(/Niveau\s*(\d)/i);
            const level = levelMatch ? (parseInt(levelMatch[1], 10) as 1 | 2 | 3 | 4) : 1;
            const name = raw.replace(/\(Niveau\s*\d\)/i, "").trim();
            return { name: name || raw, level };
          })
        : [{ name: `Desk Veille BMT26 (${formCountry})`, level: 1 as const }];

      const res = await fetch("/api/veille-aes", {
        method: "POST",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
        body: JSON.stringify({
          title,
          country: formCountry,
          category: formCategory,
          nature: formNature,
          date: formDate,
          summary,
          details,
          verificationStatus: "OFFICIELLE",
          confirmedElements: confirmedList,
          availableData: formAvailableData,
          imageUrl: formImageUrl || undefined,
          imageType: formImageType,
          imageCredit: formImageCredit,
          sources: sourcesList,
        }),
      });

      const data = await res.json();
      if (data.success) {
        setIsSubmitModalOpen(false);
        setEventInput("");
        setGeneratedAnalysis("");
        fetchItems();
        if (data.isDuplicateMerged) {
          setNotice({
            type: "info",
            message: "ℹ️ Information existante identifiée : fiche mise à jour et enrichie avec succès sans création de doublon."
          });
        } else {
          setNotice({
            type: "success",
            message: "✅ Nouvelle fiche de veille certifiée enregistrée avec succès dans l'Observatoire BMT26."
          });
        }
      } else {
        setNotice({ type: "error", message: data.error || "Action réservée au personnel authentifié." });
      }
    } catch (err) {
      console.error("Erreur enregistrement veille:", err);
    }
  };

  // Update existing item (Section 31 & 32)
  const handleUpdateItem = async () => {
    if (!selectedItem || !editForm.title) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedItem.id}`, {
        method: "PUT",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedItem(data.item);
        setIsEditModalOpen(false);
        setNotice({ type: "success", message: "Fiche de veille modifiée et synchronisée avec succès." });
        fetchItems();
      } else {
        setNotice({ type: "error", message: data.error || "Action réservée au personnel authentifié." });
      }
    } catch (e: any) {
      setNotice({ type: "error", message: e.message || "Erreur de modification." });
    }
  };

  // Verify manual item (Section 30 & 31)
  const handleVerifyItem = async () => {
    if (!selectedItem) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedItem.id}/verify`, {
        method: "POST",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
        body: JSON.stringify({
          verificationStatus: verifyStatus,
          verificationNotes: verifyNotes,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedItem(data.item);
        setIsVerifyModalOpen(false);
        setNotice({ type: "success", message: `Statut mis à jour à : ${verifyStatus}. Traçabilité enregistrée.` });
        fetchItems();
      } else {
        setNotice({ type: "error", message: data.error || "Action réservée au personnel authentifié." });
      }
    } catch (e: any) {
      setNotice({ type: "error", message: e.message || "Erreur de vérification." });
    }
  };

  // Delete item (Section 31)
  const handleDeleteItem = async () => {
    if (!selectedItem) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedItem.id}`, {
        method: "DELETE",
        headers: getStaffAuthHeaders({ userId: user?.uid }),
      });
      const data = await res.json();
      if (data.success) {
        setSelectedItem(null);
        setIsDeleteConfirmOpen(false);
        setNotice({ type: "info", message: "Fiche supprimée de l'Observatoire." });
        fetchItems();
      } else {
        setNotice({ type: "error", message: data.error || "Action réservée au personnel authentifié." });
      }
    } catch (e: any) {
      setNotice({ type: "error", message: e.message || "Erreur de suppression." });
    }
  };

  const handleCopyPublication = (item: VeilleItem) => {
    const textToCopy = item.formattedPublicationText || `🔴 BLOC MONDE TV 26\n${item.title}\n\n📍 Pays : ${item.country}\n📅 Date : ${item.date}\n\n📰 L'essentiel :\n${item.summary}\n\n📌 Ce qui est confirmé :\n${item.confirmedElements?.map((e) => `• ${e}`).join("\n") || "• Fait vérifié par sources primaires"}\n\n📊 Données disponibles :\n${item.availableData || "Données chiffrées en cours d'évaluation terrain"}\n\n🔎 Source :\n${item.sources?.map((s) => s.name).join(", ")}\n\nBLOC MONDE TV 26\nToujours plus proche de vous.\n#BMT26 #BurkinaFaso #AES #Mali #Niger`;

    navigator.clipboard.writeText(textToCopy);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 2500);
    setNotice({ type: "success", message: "Texte officiel BMT26 copié dans le presse-papier !" });
  };

  const getCountryFlag = (c: VeilleCountry) => {
    switch (c) {
      case "Burkina Faso":
        return "🇧🇫";
      case "Mali":
        return "🇲🇱";
      case "Niger":
        return "🇳🇪";
      case "AES (Alliance des États du Sahel)":
        return "🤝 AES";
      default:
        return "🌍";
    }
  };

  const getNatureBadgeColor = (nature: VeilleNature) => {
    switch (nature) {
      case "Fait confirmé":
      case "Résultat constaté":
      case "Réalisation achevée":
        return "bg-emerald-100 text-emerald-800 border-emerald-300";
      case "Réalisation en cours":
      case "Annonce officielle":
        return "bg-blue-100 text-blue-800 border-blue-300";
      case "Projet":
        return "bg-amber-100 text-amber-900 border-amber-300";
      case "Déclaration":
        return "bg-purple-100 text-purple-800 border-purple-300";
      default:
        return "bg-stone-100 text-stone-700 border-stone-200";
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Top Banner with Tri-Color Accent */}
      <div className="rounded-2xl bg-gradient-to-r from-stone-900 via-stone-850 to-stone-900 text-white p-5 sm:p-7 shadow-lg border border-stone-800 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="w-1/2 bg-[#EF2B2D]" />
          <div className="w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 relative z-10 pt-1">
          <div>
            <div className="flex items-center gap-2 mb-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-xs font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#EF2B2D] text-white">
                🇧🇫 Burkina Faso & AES
              </span>
              <span className="text-xs text-[#FCD116] font-semibold bg-stone-800/80 px-2.5 py-1 rounded-full border border-stone-700">
                Veille Permanente 2023 – Aujourd'hui
              </span>
              <span className="text-xs text-stone-400 font-mono">
                Rythme officiel : 3 publications / jour (08h • 13h • 19h)
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white flex items-center gap-2">
              Observatoire Stratégique des Réalisations & Projets
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 max-w-3xl mt-1 leading-relaxed">
              Surveillance continue, vérification factuelle et archivage rigoureux des actions, projets, infrastructures et avancées du Burkina Faso, du Mali, du Niger et de la Confédération AES.
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            <button
              onClick={() => setIsSubmitModalOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-[#009E49] hover:bg-[#00873e] text-white text-xs sm:text-sm font-bold shadow-md transition cursor-pointer"
            >
              <PlusCircle className="w-4 h-4 text-[#FCD116]" />
              <span>Soumettre une Réalisation</span>
            </button>
            <button
              onClick={handleTriggerScan}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-bold border border-stone-700 transition cursor-pointer"
              title="Lancer le scan de veille continue des canaux officiels"
            >
              <RefreshCw className={`w-4 h-4 text-[#009E49] ${isScanning ? "animate-spin" : ""}`} />
              <span>{isScanning ? "Scan en cours..." : "Actualiser"}</span>
            </button>
          </div>
        </div>

        {/* Charter Gold Rule Alert inside Banner (Section 33) */}
        <div className="mt-4 pt-3 border-t border-stone-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-stone-300">
          <div className="flex items-center gap-1.5 text-stone-300">
            <Award className="w-4 h-4 text-[#FCD116] flex-shrink-0" />
            <span className="font-semibold text-white">Règle d'or de vérité :</span>
            <span className="text-stone-300">
              Ne jamais inventer une réalisation, un chiffre, une date ou un résultat.
            </span>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-stone-400 font-mono">
            <span>Page FB : <strong className="text-white">Patriotisme à vie 🇧🇫</strong></span>
            <span>API Officielle : <strong className="text-emerald-400">Active</strong></span>
          </div>
        </div>
      </div>

      {/* Notice Alert Banner */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-between animate-fadeIn ${
            notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : notice.type === "error"
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-blue-50 border-blue-200 text-blue-900"
          }`}
        >
          <span>{notice.message}</span>
          <button onClick={() => setNotice(null)} className="font-bold ml-4 hover:opacity-75 cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 shadow-xs space-y-3.5">
        {/* Row 1: Countries + Search Bar */}
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0 no-scrollbar">
            {COUNTRIES.map((country) => (
              <button
                key={country}
                onClick={() => setSelectedCountry(country)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  selectedCountry === country
                    ? "bg-stone-900 text-white shadow-xs"
                    : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                }`}
              >
                {country === "TOUS" ? "🌐 Tous les pays" : `${getCountryFlag(country as VeilleCountry)} ${country}`}
              </button>
            ))}
          </div>

          <form onSubmit={handleSearchSubmit} className="relative w-full sm:flex-1 sm:ml-auto">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par projet, infrastructure, barrage, usine, localité..."
              className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm rounded-lg border border-stone-200 focus:outline-hidden focus:ring-2 focus:ring-[#009E49] bg-stone-50"
            />
          </form>
        </div>

        {/* Row 2: Categories (15 distinct domains) */}
        <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-1 no-scrollbar">
          <span className="text-xs font-bold text-stone-500 uppercase tracking-wider flex items-center gap-1 mr-1 flex-shrink-0">
            <Filter className="w-3 h-3" /> Domaine :
          </span>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                selectedCategory === cat
                  ? "bg-[#009E49] text-white font-bold"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Row 3: Secondary Filters (Nature, Verification Status, Slot) */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-stone-100 text-xs">
          {/* Nature selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-stone-500 font-semibold flex items-center gap-1">
              <Tag className="w-3 h-3 text-stone-400" /> Nature :
            </span>
            <select
              value={selectedNature}
              onChange={(e) => setSelectedNature(e.target.value as any)}
              className="py-1 px-2 rounded-lg border border-stone-200 bg-stone-50 font-medium text-stone-700"
            >
              {NATURES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          {/* Verification Status selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-stone-500 font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-stone-400" /> Statut :
            </span>
            <select
              value={selectedVerification}
              onChange={(e) => setSelectedVerification(e.target.value as any)}
              className="py-1 px-2 rounded-lg border border-stone-200 bg-stone-50 font-medium text-stone-700"
            >
              {VERIFICATION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Slot selector (3 publications daily) */}
          <div className="flex items-center gap-1.5">
            <span className="text-stone-500 font-semibold flex items-center gap-1">
              <Clock className="w-3 h-3 text-stone-400" /> Créneau FB :
            </span>
            <select
              value={selectedSlot}
              onChange={(e) => setSelectedSlot(e.target.value)}
              className="py-1 px-2 rounded-lg border border-stone-200 bg-stone-50 font-medium text-stone-700"
            >
              {SLOTS.map((slot) => (
                <option key={slot} value={slot}>
                  {slot}
                </option>
              ))}
            </select>
          </div>

          <div className="ml-auto text-stone-400 text-[11px] font-medium">
            {items.length} fiche(s) affichée(s)
          </div>
        </div>
      </div>

      {/* Main Content Grid: Items List (7 cols) + Detail Panel (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: List of Verified Events */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-black uppercase tracking-wider text-stone-700 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#EF2B2D]" />
              Fiches Répertoriées ({items.length})
            </h2>
            <span className="text-xs text-stone-500 font-medium">Classées par récence & rigueur</span>
          </div>

          {loading ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-stone-200 text-stone-500">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto text-[#009E49] mb-2" />
              <p className="text-xs font-semibold">Chargement des fiches de veille en cours...</p>
            </div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-stone-200 text-stone-500 space-y-2">
              <p className="text-sm font-semibold">Aucune fiche de veille ne correspond aux critères.</p>
              <p className="text-xs text-stone-400">Modifiez les filtres de pays ou de domaine pour élargir la recherche.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => setSelectedItem(item)}
                  className={`p-4 rounded-2xl border transition cursor-pointer bg-white hover:border-[#009E49] relative ${
                    selectedItem?.id === item.id
                      ? "border-[#009E49] ring-2 ring-[#009E49]/15 shadow-sm"
                      : "border-stone-200 shadow-xs"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3 mb-1.5 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-stone-100 text-stone-800">
                        {getCountryFlag(item.country)} {item.country}
                      </span>
                      <span className="text-xs font-semibold px-2 py-0.5 rounded bg-emerald-50 text-[#009E49]">
                        {item.category}
                      </span>
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${getNatureBadgeColor(item.nature)}`}>
                        {item.nature}
                      </span>
                      <span className="text-xs text-stone-400 flex items-center gap-1 font-mono">
                        <Calendar className="w-3 h-3" /> {item.date}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded-full flex-shrink-0">
                      <CheckCircle2 className="w-3 h-3 text-[#009E49]" /> {item.verificationStatus}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-bold text-stone-900 leading-snug hover:text-[#009E49] transition">
                    {item.title}
                  </h3>

                  <p className="text-xs text-stone-600 line-clamp-2 mt-1.5 leading-relaxed">
                    {item.summary}
                  </p>

                  <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
                    <span className="flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-stone-400" />
                      {item.sources?.length || 1} source(s) certifiée(s)
                    </span>

                    <div className="flex items-center gap-2">
                      {item.facebookSyncStatus === "PUBLIÉ" ? (
                        <span className="text-[11px] font-semibold text-[#009E49] bg-emerald-50 px-2 py-0.5 rounded">
                          ✓ Sur Facebook ({item.publishedAtSlot || "Publié"})
                        </span>
                      ) : (
                        <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                          Programmé ({item.publishedAtSlot || "13h"})
                        </span>
                      )}
                      <ChevronRight className="w-3.5 h-3.5 text-stone-400" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: Detailed View of Selected Record (5 cols) */}
        <div className="lg:col-span-5">
          <div className="sticky top-20 bg-white rounded-2xl border border-stone-200 p-5 shadow-sm space-y-4">
            {selectedItem ? (
              <>
                <div className="border-b border-stone-200 pb-3">
                  <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                    <span className="text-xs font-black uppercase tracking-wider text-[#EF2B2D] flex items-center gap-1">
                      {getCountryFlag(selectedItem.country)} {selectedItem.country}
                    </span>
                    <span className="text-xs font-bold text-stone-500 font-mono">
                      {selectedItem.date}
                    </span>
                  </div>
                  <h2 className="text-base sm:text-lg font-black text-stone-900 leading-snug">
                    {selectedItem.title}
                  </h2>
                  <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-50 text-[#009E49]">
                      {selectedItem.category}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${getNatureBadgeColor(selectedItem.nature)}`}>
                      Nature : {selectedItem.nature}
                    </span>
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-stone-100 text-stone-700">
                      Statut : {selectedItem.verificationStatus}
                    </span>
                  </div>
                </div>

                {/* Image Section with Strict Source / AI Badge (Section 25) */}
                {selectedItem.imageUrl ? (
                  <div className="relative rounded-xl overflow-hidden border border-stone-200 bg-stone-900">
                    <img
                      src={selectedItem.imageUrl}
                      alt={selectedItem.title}
                      className="w-full h-44 object-cover"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/85 via-black/50 to-transparent text-[10px] text-white flex items-center justify-between">
                      <span>Crédit : {selectedItem.imageCredit || "Desk BMT26"}</span>
                      {selectedItem.imageType === "ILLUSTRATION_IA_SYMBOLIQUE" ? (
                        <span className="bg-amber-500 text-stone-950 font-black px-2 py-0.5 rounded text-[9px] uppercase">
                          Image d'illustration générée par IA — Veenem
                        </span>
                      ) : (
                        <span className="bg-emerald-600 text-white font-bold px-2 py-0.5 rounded text-[9px]">
                          Photo réelle sourcée
                        </span>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-xl bg-stone-50 border border-dashed border-stone-200 text-stone-400 text-xs flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" /> Pas d'image liée à cette fiche
                    </span>
                    <span className="text-[10px]">Mentions déontologiques BMT26 requises pour chaque visuel</span>
                  </div>
                )}

                {/* Key Metrics / Impacts */}
                {selectedItem.metrics && Object.keys(selectedItem.metrics).length > 0 && (
                  <div className="bg-stone-50 rounded-xl p-3 border border-stone-200 space-y-2">
                    <span className="text-xs font-black uppercase tracking-wider text-stone-600 flex items-center gap-1.5">
                      <BarChart3 className="w-3.5 h-3.5 text-[#009E49]" /> Indicateurs Clés Vérifiés
                    </span>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {selectedItem.metrics.investedAmount && (
                        <div className="bg-white p-2 rounded-lg border border-stone-100">
                          <span className="text-stone-400 block text-[10px] uppercase font-bold">Investissement</span>
                          <span className="font-black text-stone-900">{selectedItem.metrics.investedAmount}</span>
                        </div>
                      )}
                      {selectedItem.metrics.jobsCreated && (
                        <div className="bg-white p-2 rounded-lg border border-stone-100">
                          <span className="text-stone-400 block text-[10px] uppercase font-bold">Emplois</span>
                          <span className="font-black text-stone-900">{selectedItem.metrics.jobsCreated}</span>
                        </div>
                      )}
                      {selectedItem.metrics.beneficiaries && (
                        <div className="bg-white p-2 rounded-lg border border-stone-100 col-span-2">
                          <span className="text-stone-400 block text-[10px] uppercase font-bold">Bénéficiaires</span>
                          <span className="font-black text-stone-900">{selectedItem.metrics.beneficiaries}</span>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Confirmed Points & Available Data */}
                {selectedItem.confirmedElements && selectedItem.confirmedElements.length > 0 && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 space-y-1.5">
                    <h4 className="text-xs font-black uppercase tracking-wider text-emerald-900 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49]" /> Ce qui est formellement confirmé
                    </h4>
                    <ul className="text-xs text-emerald-950 space-y-1">
                      {selectedItem.confirmedElements.map((el, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <span className="text-[#009E49] font-bold">•</span>
                          <span>{el}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Full Details Description */}
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-stone-700 mb-1">
                    Analyse & Réalisations Concrètes
                  </h4>
                  <p className="text-xs sm:text-sm text-stone-700 leading-relaxed bg-stone-50/70 p-3 rounded-xl border border-stone-100">
                    {selectedItem.details || selectedItem.summary}
                  </p>
                </div>

                {/* Certified Sources (4 Levels) */}
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-stone-700 mb-1 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#009E49]" /> Sources & Certifications
                  </h4>
                  <div className="space-y-1.5">
                    {selectedItem.sources?.map((s, idx) => (
                      <div key={idx} className="text-xs p-2 rounded-lg bg-stone-50 border border-stone-100 flex items-center justify-between">
                        <span className="font-semibold text-stone-800">{s.name}</span>
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-200 text-stone-700">
                          Niveau {s.level} ({s.level === 1 ? "Officiel Faso/AES" : s.level === 2 ? "Média Agréé" : "Spécialisé"})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Official BMT26 Publication Box (Section 27) */}
                <div className="p-3.5 rounded-xl bg-stone-900 text-stone-100 border border-stone-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-[#FCD116] flex items-center gap-1">
                      <Radio className="w-3.5 h-3.5 text-[#EF2B2D]" /> Format Officiel BMT26
                    </span>
                    <button
                      onClick={() => handleCopyPublication(selectedItem)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-stone-200 hover:text-white bg-stone-800 hover:bg-stone-700 px-2.5 py-1 rounded-md transition cursor-pointer"
                    >
                      {copiedId === selectedItem.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#009E49]" />
                          <span>Copié !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3 text-stone-400" />
                          <span>Copier le texte</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="text-[11px] font-mono leading-relaxed bg-black/40 p-2.5 rounded-lg text-stone-300 whitespace-pre-wrap max-h-40 overflow-y-auto border border-stone-800">
                    {selectedItem.formattedPublicationText || `🔴 BLOC MONDE TV 26\n${selectedItem.title}\n\n📍 Pays : ${selectedItem.country}\n📅 Date : ${selectedItem.date}\n📰 L'essentiel : ${selectedItem.summary}`}
                  </pre>
                </div>

                {/* Facebook Integration & Distribution (3 daily slots) */}
                <div className="border-t border-stone-200 pt-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-stone-700">
                      Diffusion Facebook Page Officielle
                    </span>
                    <span className="text-xs text-stone-500 font-mono">Patriotisme à vie 🇧🇫</span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {(["MATIN (08h)", "MIDI (13h)", "SOIR (19h)"] as const).map((slot) => (
                      <button
                        key={slot}
                        onClick={() => handleScheduleSlot(slot)}
                        className={`py-1.5 px-2 rounded-lg text-xs font-bold text-center border transition cursor-pointer ${
                          selectedItem.publishedAtSlot === slot && selectedItem.facebookSyncStatus === "PUBLIÉ"
                            ? "bg-[#009E49] text-white border-[#009E49]"
                            : selectedItem.publishedAtSlot === slot
                            ? "bg-amber-100 text-amber-900 border-amber-300"
                            : "bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200"
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>

                  {/* Immediate Publish Button */}
                  <button
                    onClick={() => setIsFacebookConfirmOpen(true)}
                    className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-[#1877F2] hover:bg-[#166fe5] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>Publier maintenant sur la page Facebook</span>
                  </button>
                </div>

                {/* Administrative Controls: Edit, Verify, Delete (Section 31) */}
                <div className="border-t border-stone-200 pt-3 flex items-center justify-between gap-2">
                  <button
                    onClick={() => {
                      setEditForm(selectedItem);
                      setIsEditModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-stone-600" />
                    <span>Modifier</span>
                  </button>

                  <button
                    onClick={() => {
                      setVerifyStatus(selectedItem.verificationStatus);
                      setIsVerifyModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition cursor-pointer"
                  >
                    <FileCheck className="w-3.5 h-3.5 text-[#009E49]" />
                    <span>Vérifier</span>
                  </button>

                  <button
                    onClick={() => setIsDeleteConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold transition cursor-pointer ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-red-500" />
                    <span>Supprimer</span>
                  </button>
                </div>

                {/* Ask Veenem button */}
                {onAskBlocMindFast && (
                  <button
                    onClick={() =>
                      onAskBlocMindFast(
                        `Peux-tu me faire une analyse stratégique approfondie et un état des lieux complet concernant : "${selectedItem.title}" (${selectedItem.country}, ${selectedItem.category}) ?`
                      )
                    }
                    className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Approfondir avec Veenem</span>
                  </button>
                )}
              </>
            ) : (
              <div className="py-16 text-center text-stone-400 space-y-2">
                <Globe2 className="w-10 h-10 mx-auto text-stone-300" />
                <p className="text-sm font-bold text-stone-600">Sélectionnez une fiche de veille</p>
                <p className="text-xs max-w-xs mx-auto">
                  Cliquez sur l'une des réalisations répertoriées pour consulter l'analyse détaillée, les sources officielles et programmer la diffusion.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* MODAL 1: Submit New Event / Intelligence Analysis */}
      {isSubmitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-stone-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="text-lg font-black text-stone-900 flex items-center gap-2">
                  <PlusCircle className="w-5 h-5 text-[#009E49]" />
                  Ajouter un événement de veille (Burkina Faso & AES)
                </h3>
                <p className="text-xs text-stone-500">
                  Circuit obligatoire : Collecte → Vérification factuelle → Anti-doublon → Validation
                </p>
              </div>
              <button
                onClick={() => setIsSubmitModalOpen(false)}
                className="text-stone-400 hover:text-stone-700 font-bold text-xl cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Pays concerné</label>
                  <select
                    value={formCountry}
                    onChange={(e) => setFormCountry(e.target.value as VeilleCountry)}
                    className="w-full p-2 text-xs rounded-lg border border-stone-300 bg-white"
                  >
                    <option value="Burkina Faso">Burkina Faso 🇧🇫</option>
                    <option value="Mali">Mali 🇲🇱</option>
                    <option value="Niger">Niger 🇳🇪</option>
                    <option value="AES (Alliance des États du Sahel)">AES (Confédération) 🤝</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Catégorie / Secteur</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as VeilleCategory)}
                    className="w-full p-2 text-xs rounded-lg border border-stone-300 bg-white"
                  >
                    {CATEGORIES.filter((c) => c !== "TOUTES").map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Nature de l'information</label>
                  <select
                    value={formNature}
                    onChange={(e) => setFormNature(e.target.value as VeilleNature)}
                    className="w-full p-2 text-xs rounded-lg border border-stone-300 bg-white"
                  >
                    {NATURES.filter((n) => n !== "TOUTES").map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Date connue (2023 à ce jour)</label>
                  <input
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full p-2 text-xs rounded-lg border border-stone-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Données disponibles (chiffres)</label>
                  <input
                    type="text"
                    value={formAvailableData}
                    onChange={(e) => setFormAvailableData(e.target.value)}
                    placeholder="Ex: 50 000 tonnes, 120 km bitumés, 35 milliards FCFA"
                    className="w-full p-2 text-xs rounded-lg border border-stone-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1">
                  Événement, réalisation ou annonce officielle à intégrer
                </label>
                <textarea
                  value={eventInput}
                  onChange={(e) => setEventInput(e.target.value)}
                  rows={3}
                  placeholder="Collez ici les dépêches AIB/RTB/ORTM, communiqués de ministères, chiffres de production ou discours officiels..."
                  className="w-full p-2.5 text-xs sm:text-sm rounded-lg border border-stone-300 focus:ring-2 focus:ring-[#009E49] focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Éléments confirmés (séparés par ;)</label>
                  <input
                    type="text"
                    value={formConfirmedElements}
                    onChange={(e) => setFormConfirmedElements(e.target.value)}
                    placeholder="Lancement officiel ; Budget mobilisé ; Calendrier"
                    className="w-full p-2 text-xs rounded-lg border border-stone-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Sources fiables (avec Niveau 1 à 4)</label>
                  <input
                    type="text"
                    value={formSourcesText}
                    onChange={(e) => setFormSourcesText(e.target.value)}
                    placeholder="Ex: Présidence du Faso (Niveau 1); AIB (Niveau 2)"
                    className="w-full p-2 text-xs rounded-lg border border-stone-300"
                  />
                </div>
              </div>

              {/* Image config (Section 25) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-stone-50 p-3 rounded-xl border border-stone-200">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Type de visuel</label>
                  <select
                    value={formImageType}
                    onChange={(e) => setFormImageType(e.target.value as any)}
                    className="w-full p-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                  >
                    <option value="PHOTO_REELLE_SOURCÉE">Photo réelle sourcée</option>
                    <option value="ILLUSTRATION_IA_SYMBOLIQUE">Illustration IA symbolique</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">URL de l'image (optionnel)</label>
                  <input
                    type="text"
                    value={formImageUrl}
                    onChange={(e) => setFormImageUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full p-1.5 text-xs rounded-lg border border-stone-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">Crédit de l'image</label>
                  <input
                    type="text"
                    value={formImageCredit}
                    onChange={(e) => setFormImageCredit(e.target.value)}
                    placeholder="Desk BMT26 ou source"
                    className="w-full p-1.5 text-xs rounded-lg border border-stone-300"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  onClick={handleAnalyzeEvent}
                  disabled={analyzingEvent || !eventInput.trim()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-[#FCD116]" />
                  {analyzingEvent ? "Vérification en cours..." : "Structurer avec Veenem"}
                </button>

                <span className="text-[11px] text-stone-400">
                  Détection automatique des doublons activée
                </span>
              </div>

              {generatedAnalysis && (
                <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs font-mono text-stone-800 whitespace-pre-wrap max-h-44 overflow-y-auto">
                  {generatedAnalysis}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                onClick={() => setIsSubmitModalOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveAnalyzedEvent}
                disabled={!eventInput.trim()}
                className="px-4 py-2 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold transition shadow-xs cursor-pointer"
              >
                Enregistrer la fiche certifiée
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: Edit Item (Section 31 & 32) */}
      {isEditModalOpen && selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-stone-200 space-y-4 my-8">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-[#009E49]" />
                Modifier la fiche de veille
              </h3>
              <button onClick={() => setIsEditModalOpen(false)} className="text-stone-400 hover:text-stone-700 font-bold text-xl cursor-pointer">
                ×
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-stone-700 mb-1">Titre</label>
                <input
                  type="text"
                  value={editForm.title || ""}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Nature</label>
                  <select
                    value={editForm.nature || "Fait confirmé"}
                    onChange={(e) => setEditForm({ ...editForm, nature: e.target.value as any })}
                    className="w-full p-2 rounded-lg border border-stone-300 bg-white"
                  >
                    {NATURES.filter((n) => n !== "TOUTES").map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">Créneau Facebook</label>
                  <select
                    value={editForm.publishedAtSlot || "MIDI (13h)"}
                    onChange={(e) => setEditForm({ ...editForm, publishedAtSlot: e.target.value })}
                    className="w-full p-2 rounded-lg border border-stone-300 bg-white"
                  >
                    <option value="MATIN (08h)">MATIN (08h) - BF</option>
                    <option value="MIDI (13h)">MIDI (13h) - AES</option>
                    <option value="SOIR (19h)">SOIR (19h) - Synthèse</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Résumé (L'essentiel)</label>
                <textarea
                  value={editForm.summary || ""}
                  onChange={(e) => setEditForm({ ...editForm, summary: e.target.value })}
                  rows={2}
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Détails & Analyse terrain</label>
                <textarea
                  value={editForm.details || ""}
                  onChange={(e) => setEditForm({ ...editForm, details: e.target.value })}
                  rows={4}
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Données chiffrées vérifiées</label>
                <input
                  type="text"
                  value={editForm.availableData || ""}
                  onChange={(e) => setEditForm({ ...editForm, availableData: e.target.value })}
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold transition cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleUpdateItem}
                className="px-4 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold transition cursor-pointer"
              >
                Enregistrer les modifications
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: Verify Manually (Section 30 & 31) */}
      {isVerifyModalOpen && selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 shadow-2xl border border-stone-200 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-[#009E49]" />
                Vérification Déontologique BMT26
              </h3>
              <button onClick={() => setIsVerifyModalOpen(false)} className="text-stone-400 hover:text-stone-700 font-bold text-xl cursor-pointer">
                ×
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <p className="text-stone-600">
                Fiche : <strong>{selectedItem.title}</strong>
              </p>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Statut de vérification</label>
                <select
                  value={verifyStatus}
                  onChange={(e) => setVerifyStatus(e.target.value as VeilleVerificationStatus)}
                  className="w-full p-2 rounded-lg border border-stone-300 bg-white"
                >
                  <option value="OFFICIELLE">OFFICIELLE (Actes et communiqués formels)</option>
                  <option value="CONFIRMÉE">CONFIRMÉE (Multiples sources concordantes)</option>
                  <option value="VÉRIFIÉE">VÉRIFIÉE (Confirmée par desk BMT26)</option>
                  <option value="EN ATTENTE DE VÉRIFICATION">EN ATTENTE DE VÉRIFICATION</option>
                  <option value="À VALIDER">À VALIDER (Par le rédacteur en chef)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">Notes de vérification</label>
                <textarea
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  rows={3}
                  placeholder="Justification, sources primaires consultées, contact terrain..."
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                onClick={() => setIsVerifyModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleVerifyItem}
                className="px-4 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold cursor-pointer"
              >
                Valider le statut
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4: Delete Confirmation */}
      {isDeleteConfirmOpen && selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 shadow-2xl border border-stone-200 space-y-3 text-center my-auto">
            <AlertTriangle className="w-10 h-10 text-red-500 mx-auto" />
            <h3 className="text-base font-black text-stone-900">Confirmer la suppression</h3>
            <p className="text-xs text-stone-600">
              Êtes-vous sûr de vouloir supprimer la fiche de veille <strong>"{selectedItem.title}"</strong> ? Cette action est irréversible.
            </p>
            <div className="flex items-center justify-center gap-2 pt-3">
              <button
                onClick={() => setIsDeleteConfirmOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleDeleteItem}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
              >
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Facebook Publish Confirmation */}
      {isFacebookConfirmOpen && selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 shadow-2xl border border-stone-200 space-y-4 my-auto">
            <div className="flex items-center gap-2 text-[#1877F2]">
              <Share2 className="w-5 h-5" />
              <h3 className="text-base font-black text-stone-900">Confirmation de publication Facebook</h3>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Vous êtes sur le point de publier officiellement sur la page Facebook <strong>"Patriotisme à vie 🇧🇫"</strong> (facebook.com/Patriotismeavie) :
            </p>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 text-xs font-bold text-stone-800">
              {selectedItem.title}
            </div>
            <div className="text-[11px] text-stone-500 space-y-1">
              <p>• Signature obligatoire BMT26 incluse.</p>
              <p>• Aucune donnée de mot de passe n'est stockée (API officielle Graph).</p>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200">
              <button
                onClick={() => setIsFacebookConfirmOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={() => handlePublishFacebook()}
                className="px-4 py-2 rounded-lg bg-[#1877F2] hover:bg-[#166fe5] text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Confirmer et publier</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

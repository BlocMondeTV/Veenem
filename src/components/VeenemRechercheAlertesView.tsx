import React, { useState, useEffect, useRef } from "react";
import {
  Search,
  PlusCircle,
  Bell,
  MapPin,
  ShieldCheck,
  FileText,
  CreditCard,
  Smartphone,
  Image as ImageIcon,
  CheckCircle2,
  AlertTriangle,
  Radio,
  Eye,
  EyeOff,
  Filter,
  RefreshCw,
  Upload,
  Trash2,
  ExternalLink,
  ChevronRight,
  Shield,
  Layers,
  Sparkles,
  Info,
  Clock,
  ArrowRight,
  Send,
  Navigation,
  X,
  Lock,
} from "lucide-react";
import {
  DeclarationCategory,
  DeclarationItem,
  DeclarationStatus,
  DeclarationType,
  DetectionAlertItem,
  DetectionMatchStatus,
  DetectionStatistics,
  LocationEventPoint,
  MatchDetectionItem,
  PartnerScannerDevice,
} from "../types/detection";
import { InteractiveDetectionMap } from "./detection/InteractiveDetectionMap";
import { useAuth } from "../firebase/AuthContext";
import { getAdminAuthHeaders, isAdminSessionUnlocked } from "../utils/adminSession";

type ActiveSubTab = "declarations" | "create" | "alerts" | "map" | "admin";

const CATEGORY_LABELS: Record<DeclarationCategory, { label: string; icon: any; color: string }> = {
  CNIB_PASSPORT: { label: "CNIB / Passeports", icon: ShieldCheck, color: "text-amber-400 bg-amber-400/10 border-amber-400/30" },
  DIPLOME_ADMIN: { label: "Diplômes & Documents Admin", icon: FileText, color: "text-blue-400 bg-blue-400/10 border-blue-400/30" },
  CARTE_BANCAIRE: { label: "Cartes Bancaires (Masquées)", icon: CreditCard, color: "text-emerald-400 bg-emerald-400/10 border-emerald-400/30" },
  TELEPHONE_OBJET: { label: "Téléphones & Objets Personnels", icon: Smartphone, color: "text-purple-400 bg-purple-400/10 border-purple-400/30" },
  PHOTO_RECHERCHEE: { label: "Photographies Recherchées", icon: ImageIcon, color: "text-pink-400 bg-pink-400/10 border-pink-400/30" },
  AUTRE_DOCUMENT: { label: "Autres Documents Officiels", icon: FileText, color: "text-stone-400 bg-stone-400/10 border-stone-400/30" },
};

export const VeenemRechercheAlertesView: React.FC = () => {
  const { user, profile } = useAuth();
  const [activeSubTab, setActiveSubTab] = useState<ActiveSubTab>("declarations");
  const [declarations, setDeclarations] = useState<DeclarationItem[]>([]);
  const [alerts, setAlerts] = useState<DetectionAlertItem[]>([]);
  const [mapPoints, setMapPoints] = useState<LocationEventPoint[]>([]);
  const [scanners, setScanners] = useState<PartnerScannerDevice[]>([]);
  const [adminMatches, setAdminMatches] = useState<MatchDetectionItem[]>([]);
  const [stats, setStats] = useState<DetectionStatistics | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterCategory, setFilterCategory] = useState<string>("ALL");
  const [selectedDeclaration, setSelectedDeclaration] = useState<DeclarationItem | null>(null);

  // Form State for New Declaration
  const [formType, setFormType] = useState<DeclarationType>("PERDU");
  const [formCategory, setFormCategory] = useState<DeclarationCategory>("CNIB_PASSPORT");
  const [formTitle, setFormTitle] = useState<string>("");
  const [formDescription, setFormDescription] = useState<string>("");
  const [formDate, setFormDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [formLocation, setFormLocation] = useState<string>("");
  const [formCity, setFormCity] = useState<string>("Ouagadougou");
  const [formCountry, setFormCountry] = useState<string>("Burkina Faso");
  const [formHolderName, setFormHolderName] = useState<string>("");
  const [formSensitiveId, setFormSensitiveId] = useState<string>("");
  const [formContactEmail, setFormContactEmail] = useState<string>(user?.email || "");
  const [formContactPhone, setFormContactPhone] = useState<string>("");
  const [formIsAnonymous, setFormIsAnonymous] = useState<boolean>(false);
  const [formGpsConsent, setFormGpsConsent] = useState<boolean>(false);
  const [formCoordinates, setFormCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [formImages, setFormImages] = useState<string[]>([]);
  const [submittingDeclaration, setSubmittingDeclaration] = useState<boolean>(false);
  const [submitSuccessMsg, setSubmitSuccessMsg] = useState<string | null>(null);
  const [submitErrorMsg, setSubmitErrorMsg] = useState<string | null>(null);

  // Scanner Simulator / Partner feed form in Admin
  const [scannerSimId, setScannerSimId] = useState<string>("SCAN-BF-OUAGA-01");
  const [scannerSimKey, setScannerSimKey] = useState<string>("bmt_scan_key_ouaga_central_2026");
  const [scannerSimOcrText, setScannerSimOcrText] = useState<string>("");
  const [scannerSimNotes, setScannerSimNotes] = useState<string>("");
  const [simulatingScan, setSimulatingScan] = useState<boolean>(false);
  const [scannerScanResult, setScannerScanResult] = useState<any | null>(null);

  // Restitution Handover Form
  const [restitutionTargetId, setRestitutionTargetId] = useState<string | null>(null);
  const [handoverPoint, setHandoverPoint] = useState<string>("Commissariat Central de Ouagadougou");
  const [handoverCity, setHandoverCity] = useState<string>("Ouagadougou");
  const [handoverNotes, setHandoverNotes] = useState<string>("");
  const [submittingRestitution, setSubmittingRestitution] = useState<boolean>(false);
  const [inlineNotice, setInlineNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const showNotice = (type: "success" | "error" | "info", text: string) => {
    setInlineNotice({ type, text });
    setTimeout(() => {
      setInlineNotice((curr) => (curr?.text === text ? null : curr));
    }, 5500);
  };

  // Load initial data
  const loadData = async () => {
    try {
      setRefreshing(true);
      const [resDecls, resAlerts, resPoints, resStats] = await Promise.all([
        fetch("/api/detection/declarations").catch(() => null),
        fetch("/api/detection/alerts").catch(() => null),
        fetch("/api/detection/map-points").catch(() => null),
        fetch("/api/detection/stats").catch(() => null),
      ]);

      if (resDecls && resDecls.ok) {
        const d = await resDecls.json();
        if (d.success && Array.isArray(d.declarations)) setDeclarations(d.declarations);
      }
      if (resAlerts && resAlerts.ok) {
        const a = await resAlerts.json();
        if (a.success && Array.isArray(a.alerts)) setAlerts(a.alerts);
      }
      if (resPoints && resPoints.ok) {
        const p = await resPoints.json();
        if (p.success && Array.isArray(p.points)) setMapPoints(p.points);
      }
      if (resStats && resStats.ok) {
        const s = await resStats.json();
        if (s.success && s.stats) setStats(s.stats);
      }

      // Check admin data (using verified in-memory admin session or verified Firebase ID token)
      const adminHeaders = getAdminAuthHeaders();
      if (isAdminSessionUnlocked() || Boolean(adminHeaders.Authorization) || user?.email === "alasslcrking@gmail.com") {
        const [resScanners, resMatches] = await Promise.all([
          fetch("/api/detection/admin/scanners", {
            headers: adminHeaders,
          }).catch(() => null),
          fetch("/api/detection/admin/matches", {
            headers: adminHeaders,
          }).catch(() => null),
        ]);

        if (resScanners && resScanners.ok) {
          const sc = await resScanners.json();
          if (sc.success && Array.isArray(sc.scanners)) setScanners(sc.scanners);
        }
        if (resMatches && resMatches.ok) {
          const ma = await resMatches.json();
          if (ma.success && Array.isArray(ma.matches)) setAdminMatches(ma.matches);
        }
      }
    } catch (err) {
      console.error("Erreur chargement données détection:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Location request with explicit user consent
  const handleRequestGeolocation = () => {
    if (!navigator.geolocation) {
      showNotice("error", "La géolocalisation n'est pas supportée par votre navigateur.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFormCoordinates({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
        setFormGpsConsent(true);
      },
      (err) => {
        showNotice("error", "Impossible d'obtenir la position GPS : " + err.message);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // Image Upload handler (Base64 encoding)
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach((file) => {
      if (!file.type.startsWith("image/")) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          setFormImages((prev) => [...prev, reader.result as string].slice(0, 4));
        }
      };
      reader.readAsDataURL(file);
    });
  };

  // Submit Declaration Handler
  const handleSubmitDeclaration = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingDeclaration(true);
    setSubmitSuccessMsg(null);
    setSubmitErrorMsg(null);

    try {
      const payload = {
        type: formType,
        category: formCategory,
        title: formTitle,
        description: formDescription,
        lossOrFoundDate: formDate,
        lastKnownLocation: formLocation || formCity,
        city: formCity,
        country: formCountry,
        coordinates: formGpsConsent && formCoordinates ? formCoordinates : undefined,
        images: formImages,
        sensitiveIdentifier: formSensitiveId || undefined,
        holderName: formHolderName || undefined,
        contactEmail: formContactEmail || undefined,
        contactPhone: formContactPhone || undefined,
        declaredByUserId: user?.uid || "anonymous_user",
        declaredByUserName: profile?.displayName || user?.displayName || "Citoyen BMT26",
        isAnonymous: formIsAnonymous,
      };

      const res = await fetch("/api/detection/declarations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Échec de l'enregistrement de la déclaration.");
      }

      setSubmitSuccessMsg(
        `Déclaration certifiée enregistrée sous référence ${data.declaration.id} ! ${
          data.potentialMatchesCount > 0
            ? `⚡ ${data.potentialMatchesCount} correspondance(s) détectée(s) immédiatement !`
            : "Recherche asynchrone activée sur le réseau de détection."
        }`
      );

      // Reset form
      setFormTitle("");
      setFormDescription("");
      setFormSensitiveId("");
      setFormHolderName("");
      setFormImages([]);
      setFormCoordinates(null);
      setFormGpsConsent(false);

      // Refresh data
      await loadData();
    } catch (err: any) {
      setSubmitErrorMsg(err.message || "Erreur lors de la déclaration.");
    } finally {
      setSubmittingDeclaration(false);
    }
  };

  // Ingest Scanner Scan Simulator
  const handleSimulateScannerScan = async () => {
    if (!scannerSimOcrText.trim()) {
      showNotice("info", "Veuillez saisir le texte ou numéro détecté par le scanner.");
      return;
    }
    setSimulatingScan(true);
    setScannerScanResult(null);

    try {
      const res = await fetch("/api/detection/scanners/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-scanner-api-key": scannerSimKey,
        },
        body: JSON.stringify({
          scannerId: scannerSimId,
          apiKey: scannerSimKey,
          scans: [
            {
              rawOcrText: scannerSimOcrText,
              metadataNotes: scannerSimNotes || "Scan automatique terminal",
              scannedAt: new Date().toISOString(),
            },
          ],
        }),
      });

      const data = await res.json();
      setScannerScanResult(data);
      await loadData();
    } catch (err: any) {
      showNotice("error", "Erreur scan terminal: " + err.message);
    } finally {
      setSimulatingScan(false);
    }
  };

  // Admin Match Review
  const handleReviewMatch = async (matchId: string, decision: "CONFIRMEE" | "REJETEE") => {
    try {
      const res = await fetch(`/api/detection/admin/matches/${matchId}/review`, {
        method: "POST",
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          decision,
          notes: `Décision administrative validée par opérateur BMT26 (${decision})`,
        }),
      });

      const d = await res.json();
      if (d.success) {
        showNotice("success", `Correspondance marquée comme ${decision}.`);
        await loadData();
      } else {
        showNotice("error", "Erreur: " + d.error);
      }
    } catch (err: any) {
      showNotice("error", "Erreur réseau: " + err.message);
    }
  };

  // Consign Restitution
  const handleConsignRestitution = async (declarationId: string) => {
    setSubmittingRestitution(true);
    try {
      const res = await fetch(`/api/detection/admin/declarations/${declarationId}/restitute`, {
        method: "POST",
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          handoverPoint,
          handoverCity,
          handoverCountry: "Burkina Faso",
          recipientProofNotes: handoverNotes || "Restitution physique vérifiée sur place avec récépissé",
        }),
      });

      const d = await res.json();
      if (d.success) {
        showNotice("success", "Objet consigné comme RESTITUÉ avec succès ! Point cartographique vert créé.");
        setRestitutionTargetId(null);
        await loadData();
      } else {
        showNotice("error", "Erreur: " + d.error);
      }
    } catch (err: any) {
      showNotice("error", "Erreur: " + err.message);
    } finally {
      setSubmittingRestitution(false);
    }
  };

  // Filtered declarations for tab 1
  const filteredDeclarations = declarations.filter((d) => {
    if (filterType !== "ALL" && d.type !== filterType) return false;
    if (filterCategory !== "ALL" && d.category !== filterCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      const matchTitle = d.title.toLowerCase().includes(q);
      const matchDesc = d.description.toLowerCase().includes(q);
      const matchCity = d.city.toLowerCase().includes(q);
      const matchId = d.id.toLowerCase().includes(q);
      const matchHolder = d.holderName ? d.holderName.toLowerCase().includes(q) : false;
      const matchMasked = d.maskedIdentifier ? d.maskedIdentifier.toLowerCase().includes(q) : false;
      return matchTitle || matchDesc || matchCity || matchId || matchHolder || matchMasked;
    }
    return true;
  });

  return (
    <div className="flex-1 bg-stone-950 text-white min-h-screen flex flex-col">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-900 to-stone-950 border-b border-stone-800 px-4 sm:px-6 py-6">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 bg-gradient-to-br from-emerald-500/20 via-amber-500/10 to-transparent border border-emerald-500/30 rounded-2xl text-emerald-400 shadow-lg">
              <Search className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider rounded-md bg-red-600 text-white">
                  BMT26 Officiel
                </span>
                <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-stone-800 text-stone-300 border border-stone-700">
                  AES & International
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white mt-1">
                VEENEM Recherche & Alertes Intelligentes
              </h1>
              <p className="text-xs sm:text-sm text-stone-400 mt-0.5">
                Système certifié de détection, OCR multimodal, géolocalisation et restitution d'objets & documents perdus.
              </p>
            </div>
          </div>

          {/* Quick Stats Cards */}
          <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto pb-1 md:pb-0">
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2 flex flex-col min-w-[100px]">
              <span className="text-[10px] uppercase tracking-wider text-stone-400">Déclarations</span>
              <span className="text-lg font-black text-white">{stats?.totalDeclarations ?? declarations.length}</span>
            </div>
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2 flex flex-col min-w-[110px]">
              <span className="text-[10px] uppercase tracking-wider text-amber-300">À Vérifier</span>
              <span className="text-lg font-black text-amber-400 flex items-center gap-1">
                {stats?.activeMatchesToVerifyCount ?? alerts.length}
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              </span>
            </div>
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2 flex flex-col min-w-[100px]">
              <span className="text-[10px] uppercase tracking-wider text-emerald-300">Restitués</span>
              <span className="text-lg font-black text-emerald-400">{stats?.restitutedCount ?? 1}</span>
            </div>
            <button
              onClick={loadData}
              disabled={refreshing}
              className="p-2.5 bg-stone-900 hover:bg-stone-800 border border-stone-700 rounded-xl text-stone-300 hover:text-white transition disabled:opacity-50"
              title="Rafraîchir les données"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin text-emerald-400" : ""}`} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs Bar */}
        <div className="max-w-7xl mx-auto mt-6 flex items-center gap-1 overflow-x-auto border-b border-stone-800/80 pb-px">
          <button
            onClick={() => setActiveSubTab("declarations")}
            className={`px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-xl transition-all flex items-center gap-2 whitespace-nowrap border-b-2 ${
              activeSubTab === "declarations"
                ? "bg-stone-900 text-white border-emerald-500"
                : "text-stone-400 hover:text-stone-200 border-transparent hover:bg-stone-900/40"
            }`}
          >
            <FileText className="w-4 h-4 text-emerald-400" />
            <span>📋 Déclarations ({declarations.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab("create")}
            className={`px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-xl transition-all flex items-center gap-2 whitespace-nowrap border-b-2 ${
              activeSubTab === "create"
                ? "bg-stone-900 text-white border-amber-500"
                : "text-stone-400 hover:text-stone-200 border-transparent hover:bg-stone-900/40"
            }`}
          >
            <PlusCircle className="w-4 h-4 text-amber-400" />
            <span>➕ Déclarer un Objet / Document</span>
          </button>

          <button
            onClick={() => setActiveSubTab("alerts")}
            className={`px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-xl transition-all flex items-center gap-2 whitespace-nowrap border-b-2 ${
              activeSubTab === "alerts"
                ? "bg-stone-900 text-white border-red-500"
                : "text-stone-400 hover:text-stone-200 border-transparent hover:bg-stone-900/40"
            }`}
          >
            <Bell className="w-4 h-4 text-red-400" />
            <span>🔔 Alertes Détections</span>
            {alerts.length > 0 && (
              <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-red-500 text-white">
                {alerts.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveSubTab("map")}
            className={`px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-xl transition-all flex items-center gap-2 whitespace-nowrap border-b-2 ${
              activeSubTab === "map"
                ? "bg-stone-900 text-white border-blue-500"
                : "text-stone-400 hover:text-stone-200 border-transparent hover:bg-stone-900/40"
            }`}
          >
            <MapPin className="w-4 h-4 text-blue-400" />
            <span>🗺️ Carte Interactive ({mapPoints.length} points)</span>
          </button>

          <button
            onClick={() => setActiveSubTab("admin")}
            className={`px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-t-xl transition-all flex items-center gap-2 whitespace-nowrap border-b-2 ${
              activeSubTab === "admin"
                ? "bg-stone-900 text-white border-purple-500"
                : "text-stone-400 hover:text-stone-200 border-transparent hover:bg-stone-900/40"
            }`}
          >
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            <span>🛡️ Supervision & Scanners Connectés</span>
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto w-full p-4 sm:p-6 flex-1 flex flex-col">
        {inlineNotice && (
          <div
            className={`mb-4 px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-3 ${
              inlineNotice.type === "success"
                ? "bg-emerald-950/70 border-emerald-500/40 text-emerald-200"
                : inlineNotice.type === "error"
                ? "bg-red-950/70 border-red-500/40 text-red-200"
                : "bg-amber-950/70 border-amber-500/40 text-amber-200"
            }`}
          >
            <span>{inlineNotice.text}</span>
            <button
              type="button"
              onClick={() => setInlineNotice(null)}
              className="text-xs px-2 py-0.5 rounded bg-black/30 hover:bg-black/50 text-white"
            >
              Fermer
            </button>
          </div>
        )}
        {/* ============================================================== */}
        {/* TAB 1: DÉCLARATIONS & RECHERCHE */}
        {/* ============================================================== */}
        {activeSubTab === "declarations" && (
          <div className="space-y-6">
            {/* Search and Filters Bar */}
            <div className="bg-stone-900/80 border border-stone-800 p-4 rounded-2xl flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Recherche par titre, détenteur, n° BMT-REC, ville ou description..."
                  className="w-full bg-stone-950 border border-stone-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-stone-500 focus:outline-hidden focus:border-emerald-500"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-white text-xs"
                  >
                    ✕
                  </button>
                )}
              </div>

              {/* Type Filter */}
              <div className="flex items-center gap-2">
                <select
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value)}
                  className="bg-stone-950 border border-stone-800 rounded-xl px-3 py-2.5 text-xs text-stone-200 focus:outline-hidden focus:border-emerald-500"
                >
                  <option value="ALL">Tous les types (Perdu & Trouvé)</option>
                  <option value="PERDU">🔴 Objets Perdus</option>
                  <option value="TROUVE">🟢 Objets Retrouvés</option>
                </select>

                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="bg-stone-950 border border-stone-800 rounded-xl px-3 py-2.5 text-xs text-stone-200 focus:outline-hidden focus:border-emerald-500"
                >
                  <option value="ALL">Toutes les catégories</option>
                  <option value="CNIB_PASSPORT">CNIB & Passeports</option>
                  <option value="DIPLOME_ADMIN">Diplômes & Documents</option>
                  <option value="CARTE_BANCAIRE">Cartes Bancaires</option>
                  <option value="TELEPHONE_OBJET">Téléphones & Objets</option>
                  <option value="PHOTO_RECHERCHEE">Photos Recherchées</option>
                  <option value="AUTRE_DOCUMENT">Autres</option>
                </select>
              </div>
            </div>

            {/* Declarations Grid */}
            {filteredDeclarations.length === 0 ? (
              <div className="bg-stone-900/50 border border-stone-800/80 rounded-2xl p-12 text-center">
                <FileText className="w-12 h-12 text-stone-600 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white mb-1">Aucune déclaration trouvée</h3>
                <p className="text-xs text-stone-400 max-w-md mx-auto mb-4">
                  Aucun objet ne correspond à vos critères de recherche. Vous pouvez enregistrer une nouvelle déclaration dès maintenant.
                </p>
                <button
                  onClick={() => setActiveSubTab("create")}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded-xl transition"
                >
                  ➕ Faire une déclaration
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredDeclarations.map((item) => {
                  const cat = CATEGORY_LABELS[item.category] || CATEGORY_LABELS.AUTRE_DOCUMENT;
                  const Icon = cat.icon;
                  const isLost = item.type === "PERDU";

                  return (
                    <div
                      key={item.id}
                      className="bg-stone-900 border border-stone-800 rounded-2xl p-5 hover:border-stone-700 transition flex flex-col justify-between group shadow-lg"
                    >
                      <div>
                        {/* Top Badges */}
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <span
                            className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border flex items-center gap-1.5 ${
                              isLost
                                ? "bg-red-500/10 text-red-400 border-red-500/30"
                                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                            }`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${isLost ? "bg-red-500" : "bg-emerald-500"}`} />
                            {isLost ? "OBJET PERDU" : "OBJET RETROUVÉ"}
                          </span>

                          <span
                            className={`px-2 py-0.5 text-[10px] font-bold rounded-md ${
                              item.status === "CORRESPONDANCE_A_VERIFIER"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse"
                                : item.status === "RESTITUE"
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                : "bg-stone-800 text-stone-300"
                            }`}
                          >
                            {item.status === "CORRESPONDANCE_A_VERIFIER"
                              ? "CORRESPONDANCE À VÉRIFIER"
                              : item.status === "RESTITUE"
                              ? "RESTITUÉ ✅"
                              : "EN COURS"}
                          </span>
                        </div>

                        {/* Title and ID */}
                        <div className="flex items-start gap-2.5 mb-2">
                          <div className={`p-2 rounded-xl border ${cat.color} shrink-0`}>
                            <Icon className="w-4 h-4" />
                          </div>
                          <div>
                            <span className="text-[10px] font-mono font-semibold text-stone-400">{item.id}</span>
                            <h3 className="text-sm font-bold text-white group-hover:text-emerald-400 transition line-clamp-2">
                              {item.title}
                            </h3>
                          </div>
                        </div>

                        {/* Description */}
                        <p className="text-xs text-stone-400 line-clamp-2 mb-3">{item.description}</p>

                        {/* Sensitive identifier preview (strictly masked) */}
                        {item.maskedIdentifier && (
                          <div className="bg-stone-950 border border-stone-800/80 rounded-xl p-2 mb-3 flex items-center justify-between text-xs">
                            <span className="text-stone-400 text-[11px] flex items-center gap-1.5">
                              <Lock className="w-3 h-3 text-emerald-400" />
                              N° Certifié Masqué:
                            </span>
                            <span className="font-mono text-emerald-400 font-semibold">{item.maskedIdentifier}</span>
                          </div>
                        )}

                        {/* Location and Date */}
                        <div className="flex items-center justify-between text-xs text-stone-400 pt-2 border-t border-stone-800/60">
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-stone-500" />
                            {item.city}, {item.country}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-stone-500" />
                            {item.lossOrFoundDate}
                          </span>
                        </div>
                      </div>

                      {/* Action Button */}
                      <div className="mt-4 pt-3 border-t border-stone-800 flex items-center justify-between gap-2">
                        <button
                          onClick={() => setSelectedDeclaration(item)}
                          className="w-full py-2 bg-stone-800 hover:bg-stone-700 text-stone-200 hover:text-white rounded-xl text-xs font-semibold transition flex items-center justify-center gap-1.5"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Voir détails & correspondances</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: NOUVELLE DÉCLARATION */}
        {/* ============================================================== */}
        {activeSubTab === "create" && (
          <div className="max-w-3xl mx-auto w-full bg-stone-900 border border-stone-800 rounded-3xl p-6 sm:p-8 shadow-2xl">
            <div className="mb-6 pb-6 border-b border-stone-800">
              <span className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                Formulaire Officiel BMT26
              </span>
              <h2 className="text-xl font-black text-white mt-2">Déclarer un Objet ou Document</h2>
              <p className="text-xs text-stone-400 mt-1">
                Les numéros sensibles sont automatiquement hachés (SHA-256) et masqués. Aucune coordonnée bancaire
                ni numéro d'identité n'est exposé en clair publiquement.
              </p>
            </div>

            {submitSuccessMsg && (
              <div className="mb-6 p-4 bg-emerald-500/10 border border-emerald-500/40 rounded-2xl text-emerald-300 text-xs sm:text-sm flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Déclaration transmise avec succès !</span>
                  <p className="mt-1">{submitSuccessMsg}</p>
                </div>
              </div>
            )}

            {submitErrorMsg && (
              <div className="mb-6 p-4 bg-red-500/10 border border-red-500/40 rounded-2xl text-red-300 text-xs sm:text-sm flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold block">Erreur</span>
                  <p className="mt-1">{submitErrorMsg}</p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmitDeclaration} className="space-y-6">
              {/* Type selector (PERDU vs TROUVÉ) */}
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-2">Type de déclaration *</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setFormType("PERDU")}
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition ${
                      formType === "PERDU"
                        ? "bg-red-500/20 text-red-300 border-red-500 shadow-lg"
                        : "bg-stone-950 text-stone-400 border-stone-800 hover:border-stone-700"
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                    J'ai PERDU un objet ou document
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormType("TROUVE")}
                    className={`p-3.5 rounded-2xl border text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition ${
                      formType === "TROUVE"
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500 shadow-lg"
                        : "bg-stone-950 text-stone-400 border-stone-800 hover:border-stone-700"
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                    J'ai TROUVÉ un objet ou document
                  </button>
                </div>
              </div>

              {/* Category selector */}
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-2">Catégorie de l'élément *</label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {(Object.keys(CATEGORY_LABELS) as DeclarationCategory[]).map((catKey) => {
                    const c = CATEGORY_LABELS[catKey];
                    const Icon = c.icon;
                    const isSelected = formCategory === catKey;

                    return (
                      <button
                        key={catKey}
                        type="button"
                        onClick={() => setFormCategory(catKey)}
                        className={`p-3 rounded-xl border text-left transition flex items-center gap-2.5 ${
                          isSelected
                            ? "bg-stone-800 border-emerald-500 text-white shadow-md"
                            : "bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700"
                        }`}
                      >
                        <div className={`p-1.5 rounded-lg border ${c.color} shrink-0`}>
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-medium line-clamp-1">{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Title & Description */}
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    Intitulé descriptif *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ex: Passeport ordinaire burkinabè au nom de Sawadogo, ou Carte bancaire UBA..."
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    Description détaillée et circonstances *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Précisez les signes particuliers, la couleur, les circonstances de la perte ou de la trouvaille..."
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Sensitive Identifier with Zero-Knowledge preview */}
              <div className="bg-stone-950 border border-stone-800 p-4 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-stone-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-emerald-400" />
                    Numéro de document ou identifiant officiel (Optionnel mais recommandé)
                  </label>
                  <span className="text-[10px] text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                    Chiffrement SHA-256
                  </span>
                </div>

                <input
                  type="text"
                  value={formSensitiveId}
                  onChange={(e) => setFormSensitiveId(e.target.value)}
                  placeholder="Ex: B12456789 ou 4111 2222 3333 4444 (Ne saisissez JAMAIS le cryptogramme CVV)"
                  className="w-full bg-stone-900 border border-stone-700 rounded-xl px-4 py-2 text-sm text-white focus:outline-hidden focus:border-emerald-500 font-mono"
                />

                {formSensitiveId && (
                  <div className="p-2.5 bg-stone-900/60 rounded-xl border border-stone-800 text-[11px] text-stone-400 flex items-center justify-between">
                    <span>Aperçu public protégé :</span>
                    <span className="font-mono text-emerald-400 font-bold">
                      {formCategory === "CARTE_BANCAIRE"
                        ? "**** **** **** " + formSensitiveId.replace(/\D/g, "").slice(-4)
                        : formSensitiveId.length > 4
                        ? formSensitiveId.slice(0, 2) + "***" + formSensitiveId.slice(-2)
                        : "***"}
                    </span>
                  </div>
                )}
              </div>

              {/* Holder Name & Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    Nom du titulaire / détenteur (si visible)
                  </label>
                  <input
                    type="text"
                    value={formHolderName}
                    onChange={(e) => setFormHolderName(e.target.value)}
                    placeholder="Ex: Ouedraogo Moussa"
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">
                    Date de la perte ou découverte *
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Location, City, Country */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">Lieu précis</label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="Ex: Gare de l'Est, Arrêt bus..."
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">Ville *</label>
                  <input
                    type="text"
                    required
                    value={formCity}
                    onChange={(e) => setFormCity(e.target.value)}
                    placeholder="Ex: Ouagadougou"
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-300 mb-1">Pays *</label>
                  <input
                    type="text"
                    required
                    value={formCountry}
                    onChange={(e) => setFormCountry(e.target.value)}
                    placeholder="Ex: Burkina Faso"
                    className="w-full bg-stone-950 border border-stone-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-hidden focus:border-emerald-500"
                  />
                </div>
              </div>

              {/* Geolocation with Explicit Consent */}
              <div className="bg-stone-950 border border-stone-800 p-4 rounded-2xl">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5 text-blue-400" />
                      Géolocalisation GPS facultative
                    </span>
                    <p className="text-[11px] text-stone-400 mt-0.5">
                      Permet d'épingler le point exact sur la carte radar VEENEM avec votre accord explicite.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleRequestGeolocation}
                    className="px-3.5 py-2 bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 border border-blue-500/40 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>📍 Utiliser ma position GPS</span>
                  </button>
                </div>

                {formGpsConsent && formCoordinates && (
                  <div className="mt-3 p-2.5 bg-blue-500/10 border border-blue-500/30 rounded-xl text-xs text-blue-300 flex items-center justify-between font-mono">
                    <span>Position capturée avec accord :</span>
                    <span>
                      {formCoordinates.latitude.toFixed(4)}, {formCoordinates.longitude.toFixed(4)}
                    </span>
                  </div>
                )}
              </div>

              {/* Multi-Image Upload */}
              <div>
                <label className="block text-xs font-semibold text-stone-300 mb-2">
                  Photographies de l'élément (Jusqu'à 4 photos pour l'analyse OCR automatique)
                </label>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {formImages.map((img, idx) => (
                    <div
                      key={idx}
                      className="relative aspect-square bg-stone-950 rounded-xl overflow-hidden border border-stone-800 group"
                    >
                      <img src={img} alt={`aperçu-${idx}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setFormImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 p-1 bg-red-600/80 text-white rounded-md text-xs hover:bg-red-600 transition"
                      >
                        ✕
                      </button>
                    </div>
                  ))}

                  {formImages.length < 4 && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="aspect-square bg-stone-950 border-2 border-dashed border-stone-800 hover:border-emerald-500 rounded-xl flex flex-col items-center justify-center p-3 text-stone-500 hover:text-emerald-400 transition"
                    >
                      <Upload className="w-5 h-5 mb-1" />
                      <span className="text-[10px] text-center font-medium">Ajouter photo</span>
                    </button>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handleImageUpload}
                  className="hidden"
                />
              </div>

              {/* Submit Button */}
              <div className="pt-4 border-t border-stone-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setActiveSubTab("declarations")}
                  className="px-4 py-2.5 text-xs text-stone-400 hover:text-white"
                >
                  Annuler
                </button>

                <button
                  type="submit"
                  disabled={submittingDeclaration}
                  className="px-6 py-3 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs sm:text-sm font-bold shadow-lg transition flex items-center gap-2 disabled:opacity-50"
                >
                  {submittingDeclaration ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Analyse OCR & Enregistrement...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Valider & Lancer la Détection</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: ALERTES & DÉTECTIONS INTELLIGENTES */}
        {/* ============================================================== */}
        {activeSubTab === "alerts" && (
          <div className="space-y-6">
            <div className="bg-gradient-to-r from-red-950/30 via-stone-900 to-stone-900 border border-red-500/30 p-5 rounded-2xl flex items-start gap-3.5 shadow-lg">
              <div className="p-3 bg-red-500/20 border border-red-500/40 rounded-xl text-red-400">
                <Bell className="w-6 h-6 animate-bounce" />
              </div>
              <div>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-red-500 text-white uppercase">
                  Règle d'or de fiabilité BMT26
                </span>
                <h3 className="text-sm sm:text-base font-bold text-white mt-1">
                  Alertes avec statut impératif : « CORRESPONDANCE À VÉRIFIER »
                </h3>
                <p className="text-xs text-stone-400 mt-1 max-w-3xl">
                  Le système ne déclare jamais un objet ou document automatiquement restitué sans vérification humaine
                  ou administrative préalable. Chaque alerte est classée selon son indice de confiance (0 à 100%).
                </p>
              </div>
            </div>

            {alerts.length === 0 ? (
              <div className="bg-stone-900/50 border border-stone-800 rounded-2xl p-12 text-center">
                <CheckCircle2 className="w-12 h-12 text-emerald-500/50 mx-auto mb-3" />
                <h3 className="text-base font-bold text-white mb-1">Aucune alerte en attente</h3>
                <p className="text-xs text-stone-400 max-w-md mx-auto">
                  Dès qu'un scanner partenaire ou une nouvelle déclaration signale un objet similaire à vos déclarations,
                  une alerte instantanée s'affichera ici.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    className="bg-stone-900 border border-amber-500/40 rounded-2xl p-5 shadow-xl hover:border-amber-400 transition"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3 pb-3 border-b border-stone-800">
                      <div className="flex items-center gap-2.5">
                        <span className="px-2.5 py-1 text-xs font-black rounded-lg bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                          CORRESPONDANCE À VÉRIFIER
                        </span>
                        <span className="text-xs font-mono text-stone-400">Réf. {al.declarationId}</span>
                      </div>

                      {/* Confidence Score Progress Bar */}
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-stone-400">Score de confiance :</span>
                        <div className="w-24 bg-stone-950 rounded-full h-2.5 overflow-hidden border border-stone-800">
                          <div
                            className={`h-full rounded-full ${
                              al.confidenceScore >= 80
                                ? "bg-emerald-500"
                                : al.confidenceScore >= 50
                                ? "bg-amber-400"
                                : "bg-red-500"
                            }`}
                            style={{ width: `${al.confidenceScore}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold text-white font-mono">{al.confidenceScore}%</span>
                      </div>
                    </div>

                    <h4 className="text-base font-bold text-white mb-1.5">{al.title}</h4>
                    <p className="text-xs sm:text-sm text-stone-300 mb-4">{al.message}</p>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-800 text-xs text-stone-400">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                          <Radio className="w-3.5 h-3.5 text-blue-400" />
                          Source: {al.sourceType}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-stone-500" />
                          {new Date(al.createdAt).toLocaleString("fr-FR")}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            const found = declarations.find((d) => d.id === al.declarationId);
                            if (found) setSelectedDeclaration(found);
                          }}
                          className="px-3.5 py-1.5 bg-stone-800 hover:bg-stone-700 text-stone-200 rounded-xl font-semibold transition"
                        >
                          Examiner le dossier
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: CARTE INTERACTIVE DES LIEUX */}
        {/* ============================================================== */}
        {activeSubTab === "map" && (
          <div className="space-y-4">
            <InteractiveDetectionMap
              points={mapPoints}
              onSelectPoint={(p) => {
                const targetDecl = declarations.find((d) => d.id === p.declarationId);
                if (targetDecl) setSelectedDeclaration(targetDecl);
              }}
            />
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 5: SUPERVISION & TERMINAUX SCANNERS CONNECTÉS */}
        {/* ============================================================== */}
        {activeSubTab === "admin" && (
          <div className="space-y-6">
            {/* Scanners List */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-6">
              <div className="flex items-center justify-between gap-3 mb-4 pb-4 border-b border-stone-800">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 bg-purple-500/10 border border-purple-500/30 rounded-xl text-purple-400">
                    <Radio className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      Réseau de Scanners & Bornes Partenaires Connectés
                    </h3>
                    <p className="text-xs text-stone-400">
                      Terminaux sécurisés déployés dans les gares, commissariats et universités de l'AES
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded-full text-xs font-bold flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  {scanners.length > 0 ? `${scanners.length} Scanners En Ligne` : "Scanners Actifs"}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
                {scanners.map((sc) => (
                  <div key={sc.id} className="bg-stone-950 border border-stone-800/80 rounded-xl p-4 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="font-mono text-[10px] font-bold text-purple-400">{sc.id}</span>
                        <span className="px-2 py-0.5 text-[9px] font-bold rounded-md bg-emerald-500/20 text-emerald-300">
                          {sc.status}
                        </span>
                      </div>
                      <h4 className="text-xs font-bold text-white mb-1">{sc.name}</h4>
                      <p className="text-[11px] text-stone-400 mb-2">{sc.organization}</p>
                      <p className="text-[11px] text-stone-500 flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-stone-600" />
                        {sc.location}, {sc.city}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-stone-800/80 flex items-center justify-between text-[11px] text-stone-400 font-mono">
                      <span>Scans: {sc.totalScans}</span>
                      <span className="text-amber-400 font-bold">Matches: {sc.matchesFound}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Scanner Ingestion Simulator */}
              <div className="bg-stone-950 border border-stone-800 rounded-xl p-5">
                <h4 className="text-xs font-bold text-stone-200 uppercase tracking-wider mb-2 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Console de test d'ingestion de scan terminal
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">Scanner Source</label>
                    <select
                      value={scannerSimId}
                      onChange={(e) => setScannerSimId(e.target.value)}
                      className="w-full bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-white"
                    >
                      {scanners.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.id} - {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] text-stone-400 mb-1">Clé API Scanner</label>
                    <input
                      type="text"
                      value={scannerSimKey}
                      onChange={(e) => setScannerSimKey(e.target.value)}
                      className="w-full bg-stone-900 border border-stone-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-mono"
                    />
                  </div>
                </div>

                <div className="mb-3">
                  <label className="block text-[11px] text-stone-400 mb-1">
                    Texte OCR ou numéro extrait par le scanner
                  </label>
                  <input
                    type="text"
                    value={scannerSimOcrText}
                    onChange={(e) => setScannerSimOcrText(e.target.value)}
                    placeholder="Ex: Passeport B12456789 OUADRAOGO MOUSSA BURKINA FASO"
                    className="w-full bg-stone-900 border border-stone-700 rounded-lg px-3 py-2 text-xs text-white font-mono"
                  />
                </div>

                <button
                  onClick={handleSimulateScannerScan}
                  disabled={simulatingScan}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-xs font-bold transition flex items-center gap-2 disabled:opacity-50"
                >
                  {simulatingScan ? "Transmission en cours..." : "Transmettre le scan & Déclencher la détection"}
                </button>

                {scannerScanResult && (
                  <div className="mt-3 p-3 bg-stone-900 border border-stone-700 rounded-lg text-xs font-mono text-stone-300">
                    <pre className="overflow-x-auto">{JSON.stringify(scannerScanResult, null, 2)}</pre>
                  </div>
                )}
              </div>
            </div>

            {/* Match Moderation Table */}
            <div className="bg-stone-900 border border-stone-800 rounded-2xl p-6">
              <h3 className="text-base font-bold text-white mb-2">Modération des Correspondances Détectées</h3>
              <p className="text-xs text-stone-400 mb-4">
                Validation formelle administrative avant restitution au titulaire.
              </p>

              {adminMatches.length === 0 ? (
                <p className="text-xs text-stone-500">Aucune correspondance à modérer actuellement.</p>
              ) : (
                <div className="space-y-3">
                  {adminMatches.map((m) => (
                    <div
                      key={m.id}
                      className="bg-stone-950 border border-stone-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-mono text-xs text-amber-400 font-bold">{m.id}</span>
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-stone-800 text-stone-300">
                            {m.status}
                          </span>
                          <span className="text-xs text-emerald-400 font-bold">Score: {m.confidenceScore}%</span>
                        </div>
                        <p className="text-xs text-stone-300 mb-1">
                          Dossier Perte: <span className="font-mono text-white">{m.declarationLostId}</span>
                          {m.declarationFoundId && (
                            <>
                              {" "}| Dossier Retrouvé: <span className="font-mono text-white">{m.declarationFoundId}</span>
                            </>
                          )}
                        </p>
                        <p className="text-[11px] text-stone-400">
                          {m.matchReasons?.join(" • ") || "Détection par similitude textuelle et caractéristiques"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {m.status === "CORRESPONDANCE_A_VERIFIER" && (
                          <>
                            <button
                              onClick={() => handleReviewMatch(m.id, "CONFIRMEE")}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold"
                            >
                              Confirmer correspondance
                            </button>
                            <button
                              onClick={() => handleReviewMatch(m.id, "REJETEE")}
                              className="px-3 py-1.5 bg-red-600/80 hover:bg-red-600 text-white rounded-lg text-xs font-bold"
                            >
                              Rejeter
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setRestitutionTargetId(m.declarationLostId)}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold"
                        >
                          Consigner Restitution
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Restitution Modal Dialog */}
            {restitutionTargetId && (
              <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
                <div className="bg-stone-900 border border-stone-800 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 shadow-2xl my-auto">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      Consigner la Restitution Officielle
                    </h3>
                    <button
                      onClick={() => setRestitutionTargetId(null)}
                      className="text-stone-400 hover:text-white"
                    >
                      ✕
                    </button>
                  </div>

                  <p className="text-xs text-stone-300 mb-4">
                    Déclaration cible : <span className="font-mono text-emerald-400 font-bold">{restitutionTargetId}</span>
                  </p>

                  <div className="space-y-3 mb-4">
                    <div>
                      <label className="block text-[11px] text-stone-400 mb-1">Point / Lieu de remise officiel</label>
                      <input
                        type="text"
                        value={handoverPoint}
                        onChange={(e) => setHandoverPoint(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-400 mb-1">Ville</label>
                      <input
                        type="text"
                        value={handoverCity}
                        onChange={(e) => setHandoverCity(e.target.value)}
                        className="w-full bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-stone-400 mb-1">Notes justificatives</label>
                      <textarea
                        rows={2}
                        value={handoverNotes}
                        onChange={(e) => setHandoverNotes(e.target.value)}
                        placeholder="Récépissé présenté, vérification physique d'identité..."
                        className="w-full bg-stone-950 border border-stone-700 rounded-lg px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      onClick={() => setRestitutionTargetId(null)}
                      className="px-3 py-1.5 text-xs text-stone-400"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={() => handleConsignRestitution(restitutionTargetId)}
                      disabled={submittingRestitution}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-bold"
                    >
                      {submittingRestitution ? "Enregistrement..." : "Confirmer la Restitution"}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Detail Modal for Selected Declaration */}
      {selectedDeclaration && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto animate-in fade-in">
          <div className="bg-stone-900 border border-stone-800 rounded-3xl max-w-2xl w-full p-6 sm:p-8 max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] shadow-2xl relative my-auto">
            <button
              onClick={() => setSelectedDeclaration(null)}
              className="absolute top-5 right-5 p-2 text-stone-400 hover:text-white rounded-full bg-stone-800/80 hover:bg-stone-800 transition"
            >
              ✕
            </button>

            <div className="flex items-center gap-2 mb-3">
              <span className="font-mono text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-md border border-emerald-500/20">
                {selectedDeclaration.id}
              </span>
              <span
                className={`px-2.5 py-1 text-xs font-bold rounded-md ${
                  selectedDeclaration.type === "PERDU"
                    ? "bg-red-500/20 text-red-300"
                    : "bg-emerald-500/20 text-emerald-300"
                }`}
              >
                {selectedDeclaration.type === "PERDU" ? "OBJET PERDU" : "OBJET RETROUVÉ"}
              </span>
            </div>

            <h2 className="text-xl font-bold text-white mb-2">{selectedDeclaration.title}</h2>
            <p className="text-xs sm:text-sm text-stone-300 mb-4">{selectedDeclaration.description}</p>

            {/* Masked Sensitive Data Card */}
            {selectedDeclaration.maskedIdentifier && (
              <div className="bg-stone-950 border border-stone-800 p-3.5 rounded-2xl mb-4 flex items-center justify-between text-xs">
                <span className="text-stone-400 flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  Identifiant Protégé (Non exposé publiquement) :
                </span>
                <span className="font-mono text-emerald-400 font-bold text-sm">
                  {selectedDeclaration.maskedIdentifier}
                </span>
              </div>
            )}

            {/* Photos */}
            {selectedDeclaration.images && selectedDeclaration.images.length > 0 && (
              <div className="mb-4">
                <span className="block text-xs font-semibold text-stone-400 mb-2">Photographies certifiées :</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {selectedDeclaration.images.map((img, i) => (
                    <img
                      key={i}
                      src={img}
                      alt={`doc-${i}`}
                      className="w-full aspect-square object-cover rounded-xl border border-stone-800"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Coordinates and Location */}
            <div className="grid grid-cols-2 gap-3 text-xs bg-stone-950 p-3.5 rounded-2xl border border-stone-800 text-stone-400 mb-4">
              <div>
                <span className="block text-stone-500">Lieu déclaré</span>
                <span className="font-semibold text-stone-200">
                  {selectedDeclaration.lastKnownLocation}, {selectedDeclaration.city}
                </span>
              </div>
              <div>
                <span className="block text-stone-500">Date enregistrée</span>
                <span className="font-semibold text-stone-200">{selectedDeclaration.lossOrFoundDate}</span>
              </div>
              {selectedDeclaration.coordinates && (
                <div className="col-span-2">
                  <span className="block text-stone-500">Position GPS certifiée</span>
                  <span className="font-mono text-blue-400">
                    {selectedDeclaration.coordinates.latitude.toFixed(4)}, {selectedDeclaration.coordinates.longitude.toFixed(4)}
                  </span>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-stone-800 flex items-center justify-end">
              <button
                onClick={() => setSelectedDeclaration(null)}
                className="px-5 py-2 bg-stone-800 hover:bg-stone-700 text-white rounded-xl text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Signature & Editorial Footer */}
      <div className="p-4 bg-stone-950 border-t border-stone-800/80 text-center">
        <p className="text-xs text-stone-400 font-medium">
          Veenem, l'intelligence au service de l'information. — BlocMonde TV 26
        </p>
      </div>
    </div>
  );
};

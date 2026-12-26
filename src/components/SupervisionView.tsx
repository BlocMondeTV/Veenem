import React, { useState, useEffect } from "react";
import {
  Activity,
  ShieldCheck,
  FileText,
  AlertTriangle,
  RefreshCw,
  Database,
  BarChart3,
  Layers,
  CheckCircle2,
  Tv,
  Clock,
  ExternalLink,
  Radio,
  Share2,
  Power,
  Play,
  Pause,
  Edit3,
  Trash2,
  FileCheck,
  Calendar,
  Send,
  AlertCircle,
  Copy,
  Check,
  Globe
} from "lucide-react";
import {
  SupervisionMetrics,
  ActivityLogItem,
  VeilleConfig,
  VeilleFacebookLog,
  VeilleItem,
  VeilleVerificationStatus
} from "../types";
import { MEDO_CONFIG } from "../constants";
import { getAdminAuthHeaders, getStaffAuthHeaders } from "../utils/adminSession";

interface SupervisionData {
  metrics: SupervisionMetrics;
  recentLogs: ActivityLogItem[];
  totalSavedConversations: number;
  knowledgeBaseInfo: {
    name: string;
    rubrics: string[];
    institutions: string[];
  };
  veilleStats?: {
    totalItems: number;
    publishedCount: number;
    scheduledCount: number;
    config: VeilleConfig;
    logs: VeilleFacebookLog[];
  };
}

export const SupervisionView: React.FC = () => {
  const [data, setData] = useState<SupervisionData | null>(null);
  const [veilleItems, setVeilleItems] = useState<VeilleItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<string>("");
  const [actionNotice, setActionNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Modals for Veille Admin
  const [selectedVeilleItem, setSelectedVeilleItem] = useState<VeilleItem | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [editForm, setEditForm] = useState<Partial<VeilleItem>>({});
  const [verifyStatus, setVerifyStatus] = useState<VeilleVerificationStatus>("OFFICIELLE");
  const [verifyNotes, setVerifyNotes] = useState("");

  const fetchSupervisionData = async () => {
    setIsLoading(true);
    try {
      const [supervisionRes, veilleRes] = await Promise.all([
        fetch("/api/admin/supervision", { headers: getAdminAuthHeaders() }),
        fetch("/api/veille-aes"),
      ]);

      if (supervisionRes.ok) {
        const json = await supervisionRes.json();
        if (json.success && json.data) {
          setData(json.data);
          setLastRefreshed(new Date().toLocaleTimeString());
        }
      }

      if (veilleRes.ok) {
        const vJson = await veilleRes.json();
        if (vJson.success && vJson.items) {
          setVeilleItems(vJson.items);
        }
      }
    } catch (err) {
      console.error("Erreur récupération supervision:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchSupervisionData();
  }, []);

  // Admin Veille Controls (Section 31)
  const handleToggleVeilleActive = async () => {
    if (!data?.veilleStats?.config) return;
    const newActive = !data.veilleStats.config.active;
    try {
      const res = await fetch("/api/veille-config", {
        method: "POST",
        headers: getStaffAuthHeaders(),
        body: JSON.stringify({ active: newActive }),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({
          type: "info",
          text: newActive
            ? "🟢 Veille stratégique automatique activée (surveillance continue 2023-actuel)."
            : "⏸️ Veille stratégique mise en pause.",
        });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Authentification requise." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur lors du basculement d'état de veille." });
    }
  };

  const handleToggleAutoPublish = async () => {
    if (!data?.veilleStats?.config) return;
    const newAuto = !data.veilleStats.config.autoPublish;
    try {
      const res = await fetch("/api/veille-config", {
        method: "POST",
        headers: getStaffAuthHeaders(),
        body: JSON.stringify({ autoPublish: newAuto }),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({
          type: "info",
          text: newAuto
            ? "📢 Auto-publication Facebook aux 3 créneaux journaliers (08h, 13h, 19h) activée."
            : "⏸️ Auto-publication automatique suspendue (validation manuelle obligatoire).",
        });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Authentification requise." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur lors du basculement de publication automatique." });
    }
  };

  const handleFacebookTest = async () => {
    try {
      const res = await fetch("/api/veille-config/facebook-test", {
        method: "POST",
        headers: getStaffAuthHeaders(),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({
          type: "success",
          text: "✅ Connexion API Facebook certifiée : Page 'Patriotisme à vie 🇧🇫' active et opérationnelle.",
        });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Service Facebook non configuré." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur de test de l'API Facebook." });
    }
  };

  const handleRefreshScan = async () => {
    try {
      const res = await fetch("/api/veille-aes/refresh-scan", {
        method: "POST",
        headers: getStaffAuthHeaders(),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({
          type: "success",
          text: `📡 Scan continu exécuté avec succès : ${json.totalTracked} fiches surveillées depuis 2023.`,
        });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Authentification requise." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur lors du scan continu." });
    }
  };

  const handlePublishImmediate = async (item: VeilleItem) => {
    try {
      const res = await fetch(`/api/veille-aes/${item.id}/publish-facebook`, {
        method: "POST",
        headers: getStaffAuthHeaders(),
        body: JSON.stringify({ slot: item.publishedAtSlot || "MIDI (13h)" }),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({
          type: "success",
          text: `📢 Fiche diffusée avec succès sur Facebook Page 'Patriotisme à vie 🇧🇫' (ID: ${json.fbPostId}).`,
        });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Échec de publication." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur de publication immédiate." });
    }
  };

  const handleScheduleSlot = async (item: VeilleItem, slot: string) => {
    try {
      const res = await fetch(`/api/veille-aes/${item.id}/schedule`, {
        method: "POST",
        headers: getStaffAuthHeaders(),
        body: JSON.stringify({ slot }),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({
          type: "info",
          text: `🗓️ Fiche "${item.title.slice(0, 35)}..." programmée pour le créneau ${slot}.`,
        });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Authentification requise." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur lors de la programmation." });
    }
  };

  const handleDeleteVeille = async (id: string) => {
    if (!window.confirm("Confirmer la suppression de cette fiche de veille ?")) return;
    try {
      const res = await fetch(`/api/veille-aes/${id}`, {
        method: "DELETE",
        headers: getStaffAuthHeaders(),
      });
      const json = await res.json();
      if (json.success) {
        setActionNotice({ type: "info", text: "Fiche supprimée de la base centrale." });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Authentification requise." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur lors de la suppression." });
    }
  };

  const handleSaveEdit = async () => {
    if (!selectedVeilleItem || !editForm.title) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedVeilleItem.id}`, {
        method: "PUT",
        headers: getStaffAuthHeaders(),
        body: JSON.stringify(editForm),
      });
      const json = await res.json();
      if (json.success) {
        setIsEditModalOpen(false);
        setActionNotice({ type: "success", text: "Fiche de veille mise à jour avec succès." });
        fetchSupervisionData();
      } else {
        setActionNotice({ type: "error", text: json.error || "Authentification requise." });
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur de mise à jour." });
    }
  };

  const handleSaveVerify = async () => {
    if (!selectedVeilleItem) return;
    try {
      const res = await fetch(`/api/veille-aes/${selectedVeilleItem.id}/verify`, {
        method: "POST",
        headers: getStaffAuthHeaders(),
        body: JSON.stringify({
          verificationStatus: verifyStatus,
          verificationNotes: verifyNotes,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setIsVerifyModalOpen(false);
        setActionNotice({ type: "success", text: `Statut vérifié et certifié : ${verifyStatus}.` });
        fetchSupervisionData();
      }
    } catch (e: any) {
      setActionNotice({ type: "error", text: "Erreur de vérification." });
    }
  };

  const getStatusBadge = (status?: string) => {
    if (!status) return null;
    let colorClass = "bg-stone-100 text-stone-700 border-stone-200";
    if (status.includes("CONFIRMÉE") || status.includes("OFFICIELLE") || status.includes("VÉRIFIÉE")) {
      colorClass = "bg-emerald-100 text-emerald-800 border-emerald-300";
    } else if (status.includes("PROBABLE")) {
      colorClass = "bg-blue-100 text-blue-800 border-blue-300";
    } else if (status.includes("FAUSSE") || status.includes("DÉMENTIE")) {
      colorClass = "bg-red-100 text-red-800 border-red-300";
    } else if (status.includes("CONTESTÉE")) {
      colorClass = "bg-amber-100 text-amber-800 border-amber-300";
    } else if (status.includes("INSUFFISANTE")) {
      colorClass = "bg-stone-200 text-stone-800 border-stone-300";
    }

    return (
      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${colorClass}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 w-full space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-850 to-stone-900 rounded-2xl p-6 text-white border border-stone-800 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EF2B2D]/20 text-[#EF2B2D] border border-[#EF2B2D]/30 text-xs font-bold mb-2">
              <Activity className="w-3.5 h-3.5" />
              Supervision & Audit Déontologique BMT26
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-stone-50">
              Tableau de Bord Administratif Veenem
            </h2>
            <p className="text-sm text-stone-300 mt-1 max-w-2xl">
              Pilotage de la veille stratégique Burkina Faso & AES, automatisation des publications Facebook officielles, audit déontologique et intégrité de l'information.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={fetchSupervisionData}
              disabled={isLoading}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-bold text-stone-200 border border-stone-700 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-[#009E49]" : ""}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        {lastRefreshed && (
          <div className="mt-4 pt-3 border-t border-stone-800/80 flex items-center justify-between text-xs text-stone-400">
            <span>Dernière synchronisation serveur : {lastRefreshed}</span>
            <span className="text-[#009E49] font-medium flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Serveur opérationnel
            </span>
          </div>
        )}
      </div>

      {/* Action Notification Alert */}
      {actionNotice && (
        <div
          className={`p-3.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-between animate-fadeIn ${
            actionNotice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : actionNotice.type === "error"
              ? "bg-red-50 border-red-200 text-red-900"
              : "bg-blue-50 border-blue-200 text-blue-900"
          }`}
        >
          <span>{actionNotice.text}</span>
          <button onClick={() => setActionNotice(null)} className="font-bold ml-4 cursor-pointer hover:opacity-75">
            ×
          </button>
        </div>
      )}

      {/* ================================================== */}
      {/* CLOUD FIRESTORE & AUTH DEONTOLOGICAL AUDIT CARD */}
      {/* ================================================== */}
      <div className="bg-gradient-to-br from-stone-900 via-stone-850 to-stone-900 border border-stone-800 rounded-2xl p-5 sm:p-6 text-white shadow-md space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-stone-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Database className="w-5 h-5 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base sm:text-lg text-white">
                  Base de Données Souveraine Firebase Firestore & Auth
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Direct Cloud
                </span>
              </div>
              <p className="text-xs text-stone-400 mt-0.5">
                Stockage persistant en temps réel, règles ABAC renforcées et synchronisation universelle
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono px-2 py-1 rounded bg-stone-800 border border-stone-700 text-stone-300">
              Règles ABAC v2 : Active
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="bg-stone-800/60 rounded-xl p-3 border border-stone-700/80">
            <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">
              Projet Firebase
            </span>
            <span className="text-xs font-mono font-bold text-emerald-400 block mt-1 truncate">
              gen-lang-client-0743142625
            </span>
            <span className="text-[10px] text-stone-500 block mt-0.5">Infrastructure Google Cloud</span>
          </div>

          <div className="bg-stone-800/60 rounded-xl p-3 border border-stone-700/80">
            <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">
              Base Firestore ID
            </span>
            <span className="text-xs font-mono font-bold text-[#FCD116] block mt-1 truncate">
              ai-studio-blocmindfastbloc...
            </span>
            <span className="text-[10px] text-stone-500 block mt-0.5">Région Europe-West</span>
          </div>

          <div className="bg-stone-800/60 rounded-xl p-3 border border-stone-700/80">
            <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">
              Authentification
            </span>
            <span className="text-xs font-bold text-white block mt-1">
              Google • Email • Anonyme
            </span>
            <span className="text-[10px] text-stone-500 block mt-0.5">Sessions citoyennes protégées</span>
          </div>

          <div className="bg-stone-800/60 rounded-xl p-3 border border-stone-700/80">
            <span className="text-[10px] uppercase font-bold text-stone-400 block tracking-wider">
              Collections Actives
            </span>
            <span className="text-xs font-bold text-white block mt-1">
              /users, /citizenReports, ...
            </span>
            <span className="text-[10px] text-stone-500 block mt-0.5">/editorialDrafts, /conversations</span>
          </div>
        </div>
      </div>

      {/* ================================================== */}
      {/* SECTION 31: 📡 VEILLE BURKINA FASO & AES */}
      {/* ================================================== */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-stone-100 gap-3">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-stone-900 text-white">
              <Radio className="w-5 h-5 text-[#EF2B2D]" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-stone-900 text-base sm:text-lg">
                  📡 VEILLE BURKINA FASO & AES — PILOTAGE ADMINISTRATIF
                </h3>
                <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#009E49] border border-emerald-200">
                  2023 – Actuel
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Gestion centralisée des fiches, contrôle éditorial, programmation des 3 créneaux et diffusion Facebook
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleRefreshScan}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold transition cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#009E49]" />
              <span>Actualiser la veille</span>
            </button>
            <button
              onClick={handleFacebookTest}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#1877F2]/10 hover:bg-[#1877F2]/20 text-[#1877F2] text-xs font-bold transition cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Tester API Facebook</span>
            </button>
          </div>
        </div>

        {/* Status & Toggle Controls Row (Section 31: Activer / Suspendre) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Box 1: Veille Automatique */}
          <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-stone-500 block">Surveillance Continue</span>
              <span className="text-sm font-black text-stone-900 flex items-center gap-1.5 mt-0.5">
                {data?.veilleStats?.config?.active ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 text-[#009E49]" /> Active (24/7)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <Pause className="w-4 h-4 text-amber-600" /> Suspendue
                  </span>
                )}
              </span>
            </div>
            <button
              onClick={handleToggleVeilleActive}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                data?.veilleStats?.config?.active
                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
              }`}
            >
              {data?.veilleStats?.config?.active ? "Suspendre" : "Activer"}
            </button>
          </div>

          {/* Box 2: Auto-publication Facebook */}
          <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-stone-500 block">Auto-Publication Facebook</span>
              <span className="text-sm font-black text-stone-900 flex items-center gap-1.5 mt-0.5">
                {data?.veilleStats?.config?.autoPublish ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-4 h-4 text-[#009E49]" /> 3x / jour (08h • 13h • 19h)
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-stone-600">
                    <Pause className="w-4 h-4 text-stone-400" /> Manuelle uniquement
                  </span>
                )}
              </span>
            </div>
            <button
              onClick={handleToggleAutoPublish}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                data?.veilleStats?.config?.autoPublish
                  ? "bg-amber-100 text-amber-800 hover:bg-amber-200"
                  : "bg-emerald-600 text-white hover:bg-emerald-700"
              }`}
            >
              {data?.veilleStats?.config?.autoPublish ? "Suspendre" : "Activer"}
            </button>
          </div>

          {/* Box 3: Page Facebook Officielle */}
          <div className="p-4 rounded-xl border border-stone-200 bg-stone-50 flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-stone-500 block">Canal Officiel Déployé</span>
              <span className="text-sm font-black text-stone-900 block truncate">
                Patriotisme à vie 🇧🇫
              </span>
              <span className="text-[10px] text-stone-400">Sans stockage de mot de passe (OAuth/Graph)</span>
            </div>
            <a
              href="https://www.facebook.com/Patriotismeavie"
              target="_blank"
              rel="noreferrer"
              className="p-2 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-700 transition"
              title="Ouvrir la page Facebook officielle"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
          </div>
        </div>

        {/* Administration Table of Veille Fiches (Section 31) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#009E49]" />
              Fiches de Veille Administrables ({veilleItems.length})
            </h4>
            <span className="text-xs text-stone-500 font-mono">Actions : Modifier • Vérifier • Programmer • Publier • Supprimer</span>
          </div>

          <div className="overflow-x-auto border border-stone-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Pays</th>
                  <th className="py-2.5 px-3">Catégorie</th>
                  <th className="py-2.5 px-3">Titre de la réalisation</th>
                  <th className="py-2.5 px-3">Statut Vérification</th>
                  <th className="py-2.5 px-3">Créneau Facebook</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {veilleItems.slice(0, 10).map((item) => (
                  <tr key={item.id} className="hover:bg-stone-50 transition">
                    <td className="py-2.5 px-3 text-stone-500 whitespace-nowrap font-mono">{item.date}</td>
                    <td className="py-2.5 px-3 font-semibold text-stone-900 whitespace-nowrap">{item.country}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#009E49] font-medium text-[11px]">
                        {item.category}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-stone-800 max-w-xs truncate">{item.title}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        {item.verificationStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {item.facebookSyncStatus === "PUBLIÉ" ? (
                        <span className="text-[10px] font-bold text-[#009E49] bg-emerald-50 px-2 py-0.5 rounded">
                          ✓ Publié ({item.publishedAtSlot || "13h"})
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded">
                          Programmé ({item.publishedAtSlot || "08h"})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1">
                      {/* Action: Modifier */}
                      <button
                        onClick={() => {
                          setSelectedVeilleItem(item);
                          setEditForm(item);
                          setIsEditModalOpen(true);
                        }}
                        className="p-1 rounded hover:bg-stone-200 text-stone-700 transition cursor-pointer"
                        title="Modifier la fiche"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      {/* Action: Vérifier */}
                      <button
                        onClick={() => {
                          setSelectedVeilleItem(item);
                          setVerifyStatus(item.verificationStatus);
                          setIsVerifyModalOpen(true);
                        }}
                        className="p-1 rounded hover:bg-emerald-100 text-emerald-700 transition cursor-pointer"
                        title="Vérifier manuellement"
                      >
                        <FileCheck className="w-3.5 h-3.5" />
                      </button>

                      {/* Action: Publier immédiatement */}
                      <button
                        onClick={() => handlePublishImmediate(item)}
                        className="p-1 rounded hover:bg-blue-100 text-[#1877F2] transition cursor-pointer"
                        title="Publier immédiatement sur Facebook"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>

                      {/* Action: Supprimer */}
                      <button
                        onClick={() => handleDeleteVeille(item.id)}
                        className="p-1 rounded hover:bg-red-100 text-red-600 transition cursor-pointer"
                        title="Supprimer la fiche"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Facebook Publication Log Table (Section 31: heure, statut, lien) */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-blue-600" />
              Journal des Publications Facebook (Heure • Statut • Lien)
            </h4>
            <span className="text-xs text-stone-500 font-mono">Traçabilité API Facebook</span>
          </div>

          <div className="overflow-x-auto border border-stone-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-stone-50 border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                  <th className="py-2 px-3">Horodatage</th>
                  <th className="py-2 px-3">Type</th>
                  <th className="py-2 px-3">Message / Opération</th>
                  <th className="py-2 px-3">Fiche associée</th>
                  <th className="py-2 px-3 text-right">Lien Page</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {(data?.veilleStats?.logs && data.veilleStats.logs.length > 0
                  ? data.veilleStats.logs
                  : [
                      {
                        id: "log-init",
                        timestamp: new Date().toISOString(),
                        type: "SUCCESS" as const,
                        message: "Veille initialisée : 3 créneaux quotidiens actifs pour le Faso et l'AES.",
                        itemTitle: "Observatoire Permanent BMT26",
                      },
                    ]
                ).map((log) => (
                  <tr key={log.id} className="hover:bg-stone-50 transition">
                    <td className="py-2 px-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                          log.type === "SUCCESS"
                            ? "bg-emerald-100 text-emerald-800"
                            : log.type === "ERROR"
                            ? "bg-red-100 text-red-800"
                            : "bg-blue-100 text-blue-800"
                        }`}
                      >
                        {log.type}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-stone-800 font-medium">{log.message}</td>
                    <td className="py-2 px-3 text-stone-600 max-w-xs truncate">{log.itemTitle || "—"}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <a
                        href="https://www.facebook.com/Patriotismeavie"
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline"
                      >
                        <span>facebook.com/Patriotismeavie</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold">Requêtes Traitées</span>
            <Activity className="w-4 h-4 text-stone-700" />
          </div>
          <div className="text-2xl font-black text-stone-900">
            {data?.metrics.totalQueries ?? 0}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            Toutes sessions confondues
          </span>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold">Vérifications d'Infox</span>
            <ShieldCheck className="w-4 h-4 text-[#EF2B2D]" />
          </div>
          <div className="text-2xl font-black text-[#EF2B2D]">
            {data?.metrics.totalVerifications ?? 0}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            Signalements & 9 critères
          </span>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold">Articles & Scripts TV</span>
            <FileText className="w-4 h-4 text-[#009E49]" />
          </div>
          <div className="text-2xl font-black text-[#009E49]">
            {(data?.metrics.totalArticlesGenerated ?? 0) + (data?.metrics.totalTvScriptsGenerated ?? 0)}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            Productions journalistiques
          </span>
        </div>

        <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold">Fiches de Veille AES</span>
            <Radio className="w-4 h-4 text-[#FCD116]" />
          </div>
          <div className="text-2xl font-black text-stone-900">
            {veilleItems.length}
          </div>
          <span className="text-[11px] text-stone-500 mt-1 block">
            Actions & Projets archivés
          </span>
        </div>
      </div>

      {/* Sources Breakdown & Knowledge Base */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sources Classification 4-Levels */}
        <div className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#009E49]" />
              Classification des Sources Mobilisées
            </h3>
            <span className="text-xs text-stone-500 font-mono">4 Niveaux</span>
          </div>

          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-emerald-900">Niveau 1 : Sources Officielles</span>
                  <span className="text-[10px] font-semibold bg-emerald-200 text-emerald-800 px-1.5 py-0.5 rounded">
                    Priorité Absolue
                  </span>
                </div>
                <p className="text-[11px] text-emerald-700 mt-0.5">
                  Présidence du Faso, EMGA, AIB, RTB, Ministères, AES
                </p>
              </div>
              <span className="text-base font-black text-emerald-800">
                {data?.metrics.sourcesUsedCount.level1 ?? 0}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-blue-50/60 border border-blue-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-blue-900">Niveau 2 : Médias Reconnus</span>
                  <span className="text-[10px] font-semibold bg-blue-200 text-blue-800 px-1.5 py-0.5 rounded">
                    Journalistique
                  </span>
                </div>
                <p className="text-[11px] text-blue-700 mt-0.5">
                  Rédactions identifiées avec journalistes professionnels
                </p>
              </div>
              <span className="text-base font-black text-blue-800">
                {data?.metrics.sourcesUsedCount.level2 ?? 0}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-purple-50/60 border border-purple-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-purple-900">Niveau 3 : Sources Spécialisées</span>
                  <span className="text-[10px] font-semibold bg-purple-200 text-purple-800 px-1.5 py-0.5 rounded">
                    Technique
                  </span>
                </div>
                <p className="text-[11px] text-purple-700 mt-0.5">
                  Instituts de statistiques, centres de recherche agronomique
                </p>
              </div>
              <span className="text-base font-black text-purple-800">
                {data?.metrics.sourcesUsedCount.level3 ?? 0}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-amber-50/60 border border-amber-200 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-amber-900">Niveau 4 : Réseaux Sociaux</span>
                  <span className="text-[10px] font-semibold bg-amber-200 text-amber-900 px-1.5 py-0.5 rounded">
                    Non Preuve
                  </span>
                </div>
                <p className="text-[11px] text-amber-700 mt-0.5">
                  Jamais considéré automatiquement comme une preuve
                </p>
              </div>
              <span className="text-base font-black text-amber-800">
                {data?.metrics.sourcesUsedCount.level4 ?? 0}
              </span>
            </div>
          </div>
        </div>

        {/* Institutions Certifiées */}
        <div className="lg:col-span-6 bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-stone-100 pb-3">
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#EF2B2D]" />
              Institutions Référencées (Burkina Faso & AES)
            </h3>
            <span className="text-xs text-stone-500 font-mono">
              Certifié BMT26
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="bg-stone-50 rounded-xl p-3 border border-stone-200 space-y-2">
              <span className="font-bold text-stone-800 block">
                Canaux Primaires Sous Surveillance Continue (depuis 2023) :
              </span>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Présidence du Faso",
                  "AIB",
                  "RTB",
                  "EMGA (Forces Armées)",
                  "Ministère de la Défense",
                  "Ministère de l'Économie",
                  "Ministère de l'Agriculture",
                  "Présidence de la Transition (Mali)",
                  "ORTM",
                  "CNSP (Niger)",
                  "RTN",
                  "Secrétariat Permanent de l'AES",
                ].map((inst, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-stone-300 text-stone-800 text-[11px] font-medium shadow-2xs"
                  >
                    <CheckCircle2 className="w-3 h-3 text-[#009E49]" />
                    {inst}
                  </span>
                ))}
              </div>
            </div>

            <div className="bg-stone-50 rounded-xl p-3 border border-stone-200 space-y-1 text-stone-700">
              <span className="font-bold text-stone-800 block mb-1">
                Canaux Numériques Officiels :
              </span>
              <p>• Site portail : <a href={MEDO_CONFIG.site} target="_blank" rel="noreferrer" className="text-blue-600 underline font-mono">{MEDO_CONFIG.site}</a></p>
              <p>• Application Veenem : <a href={MEDO_CONFIG.app} target="_blank" rel="noreferrer" className="text-blue-600 underline font-mono">{MEDO_CONFIG.app}</a></p>
              <p>• Facebook officiel : <a href={`https://facebook.com/${MEDO_CONFIG.facebook}`} target="_blank" rel="noreferrer" className="text-blue-600 underline font-mono">Patriotismeavie</a></p>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity Log Stream */}
      <div className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-stone-100">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-stone-600" />
            <h3 className="font-bold text-stone-900 text-sm">
              Journal d'Activité Récent (Derniers flux traités)
            </h3>
          </div>
          <span className="text-xs text-stone-500">
            {data?.recentLogs?.length || 0} entrées récentes
          </span>
        </div>

        {data?.recentLogs && data.recentLogs.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-stone-500 uppercase tracking-wider text-[10px]">
                  <th className="py-2.5 px-3">Date / Heure</th>
                  <th className="py-2.5 px-3">Mode</th>
                  <th className="py-2.5 px-3">Aperçu Requête</th>
                  <th className="py-2.5 px-3">Statut Verdict</th>
                  <th className="py-2.5 px-3">Confiance</th>
                  <th className="py-2.5 px-3 text-right">Durée</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {data.recentLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-stone-50 transition">
                    <td className="py-2 px-3 text-stone-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                    </td>
                    <td className="py-2 px-3 font-semibold text-stone-800">
                      <span className="px-2 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200 uppercase text-[9px]">
                        {log.mode}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-stone-700 max-w-xs truncate">
                      {log.queryPreview}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {getStatusBadge(log.status) || (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {log.confidence ? (
                        <span className="text-stone-600 font-medium">
                          {log.confidence}
                        </span>
                      ) : (
                        <span className="text-stone-400">—</span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-right text-stone-400 whitespace-nowrap font-mono text-[10px]">
                      {log.durationMs ? `${log.durationMs}ms` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="py-12 text-center text-stone-400 text-xs">
            Aucun journal d'activité enregistré pour l'instant. Soumettez une requête dans le Salon Veenem ou le Vérificateur d'Infox.
          </div>
        )}
      </div>

      {/* EDIT MODAL */}
      {isEditModalOpen && selectedVeilleItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 shadow-2xl border border-stone-200 space-y-4 my-auto">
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
              <div>
                <label className="block font-bold text-stone-700 mb-1">Résumé</label>
                <textarea
                  value={editForm.summary || ""}
                  onChange={(e) => setEditForm({ ...editForm, summary: e.target.value })}
                  rows={2}
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">Détails</label>
                <textarea
                  value={editForm.details || ""}
                  onChange={(e) => setEditForm({ ...editForm, details: e.target.value })}
                  rows={4}
                  className="w-full p-2 rounded-lg border border-stone-300"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
              <button
                onClick={() => setIsEditModalOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleSaveEdit}
                className="px-4 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold cursor-pointer"
              >
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VERIFY MODAL */}
      {isVerifyModalOpen && selectedVeilleItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 shadow-2xl border border-stone-200 space-y-4 my-auto">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
                <FileCheck className="w-4 h-4 text-[#009E49]" />
                Vérification Déontologique
              </h3>
              <button onClick={() => setIsVerifyModalOpen(false)} className="text-stone-400 hover:text-stone-700 font-bold text-xl cursor-pointer">
                ×
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <p className="text-stone-700 font-medium">
                Fiche : <strong>{selectedVeilleItem.title}</strong>
              </p>
              <div>
                <label className="block font-bold text-stone-700 mb-1">Statut certifié</label>
                <select
                  value={verifyStatus}
                  onChange={(e) => setVerifyStatus(e.target.value as any)}
                  className="w-full p-2 rounded-lg border border-stone-300 bg-white"
                >
                  <option value="OFFICIELLE">OFFICIELLE</option>
                  <option value="CONFIRMÉE">CONFIRMÉE</option>
                  <option value="VÉRIFIÉE">VÉRIFIÉE</option>
                  <option value="EN ATTENTE DE VÉRIFICATION">EN ATTENTE DE VÉRIFICATION</option>
                  <option value="À VALIDER">À VALIDER</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-stone-700 mb-1">Notes de vérification</label>
                <textarea
                  value={verifyNotes}
                  onChange={(e) => setVerifyNotes(e.target.value)}
                  rows={3}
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
                onClick={handleSaveVerify}
                className="px-4 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold cursor-pointer"
              >
                Valider
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

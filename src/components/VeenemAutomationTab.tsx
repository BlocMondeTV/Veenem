import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Film,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  Megaphone,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Unlink,
  Wrench,
  XCircle,
} from "lucide-react";
import { getAdminAuthHeaders, getInMemoryAdminToken, getInMemoryFirebaseIdToken } from "../utils/adminSession";

interface AutomationTabProps {
  isPrincipalAdmin: boolean;
}

type SubPanel = "overview" | "connections" | "distribution" | "campaigns";

export const VeenemAutomationTab: React.FC<AutomationTabProps> = ({ isPrincipalAdmin }) => {
  const [subPanel, setSubPanel] = useState<SubPanel>("overview");
  const [snapshot, setSnapshot] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [runningDiagnostic, setRunningDiagnostic] = useState<boolean>(false);
  const [generatingDist, setGeneratingDist] = useState<boolean>(false);
  const [syncingStore, setSyncingStore] = useState<string | null>(null);
  const [oauthLoading, setOauthLoading] = useState<string | null>(null);
  const [preparingCampaign, setPreparingCampaign] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string; details?: string[] } | null>(null);

  // Campaign creation form state
  const [campName, setCampName] = useState("");
  const [campObjective, setCampObjective] = useState<"app_installs" | "awareness" | "traffic" | "retention">("app_installs");
  const [campDailyBudget, setCampDailyBudget] = useState(5000);
  const [campTotalBudget, setCampTotalBudget] = useState(35000);
  const [campCountries, setCampCountries] = useState("Burkina Faso, Mali, Niger, Côte d'Ivoire, Sénégal, France, Canada");

  // Spend Authorization Modal state (guardrail against accidental ad spend)
  const [spendAuthCampaign, setSpendAuthCampaign] = useState<any | null>(null);
  const [spendConfirmChecked, setSpendConfirmChecked] = useState(false);
  const [spendAuthorizing, setSpendAuthorizing] = useState(false);

  // Real browser WebM promo video rendering state
  const [renderingVideoId, setRenderingVideoId] = useState<string | null>(null);
  const [renderedVideoUrls, setRenderedVideoUrls] = useState<Record<string, string>>({});

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/automation/overview", {
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({
          success: false,
          message: json.error || "Accès réservé à l'administrateur principal VEENEM.",
        });
        return;
      }
      setSnapshot(json.snapshot);
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur réseau lors du chargement." });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isPrincipalAdmin) {
      loadOverview();
    } else {
      setLoading(false);
    }
  }, [isPrincipalAdmin, loadOverview]);

  // Official OAuth Popup postMessage Listener
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type === "VEENEM_OAUTH_RESULT") {
        if (event.data.success) {
          setFeedback({
            success: true,
            message: `Connexion officielle établie (${event.data.provider}) : ${event.data.accountName || "Compte vérifié"}.`,
          });
        } else {
          setFeedback({
            success: false,
            message: event.data.error || `Autorisation OAuth interrompue (${event.data.provider}).`,
          });
        }
        loadOverview();
      }
    };
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [loadOverview]);

  const handleDiagnosticAndFix = async () => {
    setRunningDiagnostic(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/automation/diagnose-and-fix", {
        method: "POST",
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Échec du diagnostic automatique.");
      }
      setSnapshot(json.snapshot);
      setFeedback({
        success: true,
        message: "Diagnostic et correction automatique terminés avec succès.",
        details: json.report?.autoFixesApplied || [],
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur pendant le diagnostic." });
    } finally {
      setRunningDiagnostic(false);
    }
  };

  const handleStartOAuth = async (provider: string, label: string) => {
    setOauthLoading(provider);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/automation/oauth/${encodeURIComponent(provider)}/start`, {
        method: "POST",
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (!json.success || !json.url) {
        setFeedback({
          success: false,
          message:
            json.error ||
            `Autorisation officielle ${label} en attente côté serveur (callback : ${json.redirectUri || ""}).`,
        });
        return;
      }
      const popup = window.open(json.url, "veenem_oauth_popup", "width=620,height=720");
      if (!popup) {
        setFeedback({
          success: false,
          message: "Veuillez autoriser l'ouverture des fenêtres pop-up pour finaliser la connexion officielle.",
        });
      }
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur lors du lancement OAuth." });
    } finally {
      setOauthLoading(null);
    }
  };

  const handleDisconnectOAuth = async (provider: string) => {
    try {
      const res = await fetch(`/api/admin/automation/oauth/${encodeURIComponent(provider)}/disconnect`, {
        method: "POST",
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (json.success && json.snapshot) {
        setSnapshot(json.snapshot);
        setFeedback({ success: true, message: `Canal ${provider} déconnecté.` });
      }
    } catch {}
  };

  const handleGenerateDistribution = async () => {
    setGeneratingDist(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/automation/distribution/generate", {
        method: "POST",
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Échec de génération des dossiers de distribution.");
      }
      setSnapshot(json.snapshot);
      setFeedback({
        success: true,
        message: "Dossiers techniques, icônes 512px/1024px et captures stores générés avec succès.",
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur de génération." });
    } finally {
      setGeneratingDist(false);
    }
  };

  const handleSyncStore = async (storeKey: string) => {
    setSyncingStore(storeKey);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/automation/stores/${encodeURIComponent(storeKey)}/sync`, {
        method: "POST",
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (json.snapshot) setSnapshot(json.snapshot);
      setFeedback({
        success: Boolean(json.success),
        message: json.message || "Synchronisation store effectuée.",
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur de synchronisation." });
    } finally {
      setSyncingStore(null);
    }
  };

  const handleDownloadPackageFile = async (store: string, file: string) => {
    try {
      const token = getInMemoryAdminToken() || getInMemoryFirebaseIdToken();
      const res = await fetch(
        `/api/admin/automation/distribution/download/${encodeURIComponent(store)}/${encodeURIComponent(file)}`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      );
      if (!res.ok) {
        setFeedback({ success: false, message: "Impossible de télécharger le fichier demandé." });
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = file;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setFeedback({ success: false, message: "Erreur de téléchargement." });
    }
  };

  const handlePrepareCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setPreparingCampaign(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/automation/campaigns/prepare", {
        method: "POST",
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          name: campName.trim() || undefined,
          objective: campObjective,
          dailyBudgetXof: Number(campDailyBudget) || 5000,
          totalBudgetXof: Number(campTotalBudget) || 35000,
          countries: campCountries
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Erreur lors de la préparation de campagne.");
      }
      setSnapshot(json.snapshot);
      setCampName("");
      setFeedback({
        success: true,
        message: "Campagne préparée automatiquement (textes, 3 affiches PNG, script vidéo & ciblage) — aucune dépense engagée sans votre validation explicite.",
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur." });
    } finally {
      setPreparingCampaign(false);
    }
  };

  const handleConfirmSpendAuthorization = async () => {
    if (!spendAuthCampaign || !spendConfirmChecked) return;
    setSpendAuthorizing(true);
    try {
      const res = await fetch(
        `/api/admin/automation/campaigns/${encodeURIComponent(spendAuthCampaign.id)}/authorize-spend`,
        {
          method: "POST",
          headers: getAdminAuthHeaders(),
          body: JSON.stringify({
            confirmSpendAuthorization: true,
            dailyBudgetXof: spendAuthCampaign.budget.dailyBudgetXof,
            totalBudgetXof: spendAuthCampaign.budget.totalBudgetXof,
          }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Autorisation impossible.");
      }
      setSnapshot(json.snapshot);
      setSpendAuthCampaign(null);
      setSpendConfirmChecked(false);
      setFeedback({
        success: true,
        message:
          json.campaign?.status === "active"
            ? "Budget autorisé et campagne activée sur les régies connectées."
            : "Autorisation budgétaire enregistrée. La campagne reste suspendue tant qu'aucune régie OAuth n'est connectée.",
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur d'autorisation." });
    } finally {
      setSpendAuthorizing(false);
    }
  };

  const handleToggleCampaign = async (campaignId: string, action: "activate" | "pause") => {
    try {
      const res = await fetch(
        `/api/admin/automation/campaigns/${encodeURIComponent(campaignId)}/toggle`,
        {
          method: "POST",
          headers: getAdminAuthHeaders(),
          body: JSON.stringify({ action }),
        }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        setFeedback({ success: false, message: json.error || "Action refusée." });
        return;
      }
      setSnapshot(json.snapshot);
      setFeedback({
        success: true,
        message: action === "activate" ? "Campagne activée." : "Campagne suspendue.",
      });
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur." });
    }
  };

  const handleDeleteCampaign = async (campaignId: string) => {
    try {
      const res = await fetch(`/api/admin/automation/campaigns/${encodeURIComponent(campaignId)}`, {
        method: "DELETE",
        headers: getAdminAuthHeaders(),
      });
      const json = await res.json();
      if (json.success && json.snapshot) {
        setSnapshot(json.snapshot);
      }
    } catch {}
  };

  // Real client-side WebM promotional video synthesizer using HTML5 Canvas + MediaRecorder
  const handleRenderPromoVideo = async (campaign: any) => {
    if (typeof MediaRecorder === "undefined") {
      setFeedback({
        success: false,
        message: "Votre navigateur ne supporte pas l'export vidéo MediaRecorder.",
      });
      return;
    }
    setRenderingVideoId(campaign.id);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 720;
      canvas.height = 1280;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Contexte graphique indisponible.");

      const stream = canvas.captureStream(24);
      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };

      const donePromise = new Promise<string>((resolve) => {
        recorder.onstop = () => {
          const blob = new Blob(chunks, { type: "video/webm" });
          resolve(URL.createObjectURL(blob));
        };
      });

      const scenes = campaign.creatives?.storyboardScenes || [];
      recorder.start();

      for (let idx = 0; idx < scenes.length; idx++) {
        const sc = scenes[idx];
        const frames = 36; // ~1.5s per scene preview for fast real export
        for (let f = 0; f < frames; f++) {
          ctx.fillStyle = "#09090b";
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          // Top Burkina / AES accent strip
          ctx.fillStyle = "#EF2B2D";
          ctx.fillRect(0, 0, 360, 14);
          ctx.fillStyle = "#009E49";
          ctx.fillRect(360, 0, 360, 14);

          // Header brand
          ctx.fillStyle = "#FCD116";
          ctx.font = "bold 24px sans-serif";
          ctx.fillText(`VEENEM — BLOCMONDE TV 26`, 48, 96);

          ctx.fillStyle = "#EF2B2D";
          ctx.font = "bold 20px sans-serif";
          ctx.fillText(`SCÈNE ${sc.scene}/${scenes.length}`, 48, 145);

          // Overlay headline
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "bold 40px sans-serif";
          const titleWords = String(sc.textOverlay || campaign.creatives.headline).split(" ");
          let line = "";
          let y = 420;
          for (const w of titleWords) {
            const test = line ? `${line} ${w}` : w;
            if (test.length > 22) {
              ctx.fillText(line, 48, y);
              line = w;
              y += 52;
            } else {
              line = test;
            }
          }
          if (line) ctx.fillText(line, 48, y);

          // Voiceover subtitle box
          ctx.fillStyle = "#18181b";
          ctx.fillRect(36, 760, 648, 220);
          ctx.strokeStyle = "#009E49";
          ctx.lineWidth = 3;
          ctx.strokeRect(36, 760, 648, 220);

          ctx.fillStyle = "#E7E5E4";
          ctx.font = "24px sans-serif";
          const voWords = String(sc.voiceover || "").split(" ");
          let vLine = "";
          let vy = 815;
          for (const w of voWords) {
            const test = vLine ? `${vLine} ${w}` : w;
            if (test.length > 36) {
              ctx.fillText(vLine, 56, vy);
              vLine = w;
              vy += 36;
            } else {
              vLine = test;
            }
          }
          if (vLine) ctx.fillText(vLine, 56, vy);

          // Bottom CTA bar
          ctx.fillStyle = "#009E49";
          ctx.fillRect(48, 1080, 624, 78);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "bold 28px sans-serif";
          ctx.fillText(`${campaign.creatives?.cta || "Installer VEENEM"} →`, 84, 1129);

          await new Promise((r) => setTimeout(r, 40));
        }
      }

      recorder.stop();
      const videoUrl = await donePromise;
      setRenderedVideoUrls((prev) => ({ ...prev, [campaign.id]: videoUrl }));
      setFeedback({
        success: true,
        message: "Vidéo promotionnelle WebM générée et prête au téléchargement.",
      });
    } catch (err: any) {
      setFeedback({
        success: false,
        message: err?.message || "Erreur lors de la synthèse vidéo.",
      });
    } finally {
      setRenderingVideoId(null);
    }
  };

  if (!isPrincipalAdmin) {
    return (
      <div className="bg-white rounded-3xl border border-red-200 p-8 text-center space-y-3">
        <Lock className="w-10 h-10 text-[#EF2B2D] mx-auto" />
        <h3 className="text-lg font-black text-stone-900">
          Accès réservé à l'administrateur principal VEENEM
        </h3>
        <p className="text-xs text-stone-600 max-w-md mx-auto">
          L'automatisation intégrale, la gestion des autorisations OAuth et le budget publicitaire sont strictement réservés à la Direction Générale BMT26.
        </p>
      </div>
    );
  }

  if (loading && !snapshot) {
    return (
      <div className="bg-white rounded-3xl border border-stone-200 p-10 text-center space-y-3">
        <RefreshCw className="w-8 h-8 animate-spin text-[#009E49] mx-auto" />
        <p className="text-sm font-bold text-stone-700">
          Chargement du centre d'automatisation intégrale VEENEM...
        </p>
      </div>
    );
  }

  const statuses = snapshot?.statuses || {};
  const channels = snapshot?.channels || {};
  const stores = snapshot?.stores || {};
  const campaigns: any[] = snapshot?.campaigns || [];
  const recentOperations: any[] = snapshot?.recentOperations || [];
  const errorsAndSolutions: any[] = snapshot?.errorsAndSolutions || [];

  const statusPill = (isGood: boolean, goodText: string, neutralText: string) => (
    <span
      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black ${
        isGood ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
      }`}
    >
      {isGood ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
      {isGood ? goodText : neutralText}
    </span>
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Hero Banner + DIAGNOSTIC ET CORRECTION AUTOMATIQUE */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-[#FCD116] text-[11px] font-mono font-bold uppercase tracking-widest">
              <Sparkles className="w-4 h-4" />
              <span>Automatisation Intégrale — Administrateur Principal</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              Centre de Contrôle Autonome VEENEM – BMT26
            </h2>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl">
              Configuration interne automatisée, connexions OAuth 2.0 officielles, dossiers de distribution multi-stores et studio publicitaire sans exposition de clés privées ni dépense non autorisée.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={loadOverview}
              disabled={loading}
              className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-xs font-bold flex items-center gap-2 cursor-pointer transition"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Actualiser</span>
            </button>

            <button
              onClick={handleDiagnosticAndFix}
              disabled={runningDiagnostic}
              className="px-5 py-3 rounded-xl bg-[#009E49] hover:bg-emerald-700 text-white text-xs sm:text-sm font-black shadow-lg flex items-center gap-2 cursor-pointer transition disabled:opacity-60"
            >
              <Wrench className={`w-4 h-4 ${runningDiagnostic ? "animate-spin" : ""}`} />
              <span>
                {runningDiagnostic
                  ? "Diagnostic & Correction en cours..."
                  : "DIAGNOSTIC ET CORRECTION AUTOMATIQUE"}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm space-y-2 ${
            feedback.success
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          <div className="flex items-start gap-2 font-bold">
            {feedback.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 mt-0.5 flex-shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-[#EF2B2D] mt-0.5 flex-shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          {Array.isArray(feedback.details) && feedback.details.length > 0 && (
            <ul className="list-disc pl-6 space-y-1 text-xs font-medium">
              {feedback.details.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Sub-navigation inside Automation Tab */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-stone-200">
        {[
          { id: "overview", label: "État Global & Diagnostics", icon: Activity },
          { id: "connections", label: "Connexions Officielles (OAuth)", icon: Globe },
          { id: "distribution", label: "Distribution (Android / iOS / PWA)", icon: Smartphone },
          { id: "campaigns", label: "Publicité Automatique", icon: Megaphone },
        ].map((item) => {
          const Icon = item.icon;
          const active = subPanel === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setSubPanel(item.id as SubPanel)}
              className={`px-4 py-2 rounded-xl text-xs font-black flex items-center gap-2 transition cursor-pointer ${
                active
                  ? "bg-stone-950 text-white shadow-sm"
                  : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* PANEL 1 : VUE D'ENSEMBLE (11 STATUTS + OPÉRATIONS + SOLUTIONS) */}
      {subPanel === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Configuration générale</div>
              <div>{statusPill(statuses.generalConfig === "Opérationnelle", "Opérationnelle", "Incomplète")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Sécurité</div>
              <div>{statusPill(statuses.security === "Validée", "Validée", "À corriger")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Google Play</div>
              <div>{statusPill(statuses.googlePlay === "Publié", "Publié", "En préparation")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Apple Store</div>
              <div>{statusPill(statuses.appleStore === "Publié", "Publié", "En préparation")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Facebook</div>
              <div>{statusPill(statuses.facebook === "Connecté", "Connecté", "Non connecté")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">TikTok</div>
              <div>{statusPill(statuses.tiktok === "Connecté", "Connecté", "Non connecté")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Google Ads</div>
              <div>{statusPill(statuses.googleAds === "Connecté", "Connecté", "Non connecté")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">YouTube</div>
              <div>{statusPill(statuses.youtube === "Connecté", "Connecté", "Non connecté")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">LinkedIn</div>
              <div>{statusPill(statuses.linkedin === "Connecté", "Connecté", "Non connecté")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Paiements (LigdiCash / CinetPay)</div>
              <div>{statusPill(statuses.payments === "Connectés", "Connectés", "Non connectés")}</div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 space-y-1.5 sm:col-span-2">
              <div className="text-[11px] font-bold text-stone-500 uppercase">Campagnes publicitaires</div>
              <div className="flex items-center justify-between">
                {statusPill(statuses.campaigns === "Actives", "Actives", "Suspendues")}
                <span className="text-xs font-mono text-stone-500">
                  {campaigns.length} campagne(s) préparée(s)
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Erreurs et solutions automatiques */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#009E49]" />
                <span>Points d'attention & Solutions automatiques</span>
              </h3>
              {errorsAndSolutions.length === 0 ? (
                <div className="p-4 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold">
                  Aucune anomalie détectée. Tous les services configurés répondent normalement.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                  {errorsAndSolutions.map((item) => (
                    <div key={item.id} className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                      <div className="text-xs font-black text-stone-900">{item.title}</div>
                      <div className="text-[11px] text-stone-600">{item.detail}</div>
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        Solution : {item.solution}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Dernières opérations effectuées */}
            <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
              <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#EF2B2D]" />
                <span>Dernières opérations effectuées</span>
              </h3>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {recentOperations.length === 0 ? (
                  <p className="text-xs text-stone-500">Aucune opération récente enregistrée.</p>
                ) : (
                  recentOperations.map((op) => (
                    <div
                      key={op.id}
                      className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex items-start justify-between gap-3"
                    >
                      <div className="space-y-0.5">
                        <div className="text-xs font-bold text-stone-900">{op.action}</div>
                        <div className="text-[11px] text-stone-600">{op.details}</div>
                      </div>
                      <span className="text-[10px] font-mono text-stone-400 whitespace-nowrap">
                        {new Date(op.timestamp).toLocaleString("fr-FR", {
                          day: "2-digit",
                          month: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PANEL 2 : CONNEXIONS OFFICIELLES (OAUTH 2.0 SANS COPIE MANUELLE DE CLÉS) */}
      {subPanel === "connections" && (
        <div className="space-y-4">
          <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 text-xs text-stone-700">
            <strong>Connexions officielles OAuth 2.0 :</strong> aucun jeton privé n'est saisi ni affiché dans le navigateur. Cliquez simplement sur le bouton de connexion officiel pour autoriser chaque plateforme.
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { id: "meta", label: "Facebook & Instagram (Meta)", ch: channels.meta, callback: snapshot?.callbacks?.meta },
              { id: "tiktok", label: "TikTok Ads", ch: channels.tiktok, callback: snapshot?.callbacks?.tiktok },
              { id: "google_ads", label: "Google Ads", ch: channels.google_ads, callback: snapshot?.callbacks?.google },
              { id: "youtube", label: "YouTube", ch: channels.youtube, callback: snapshot?.callbacks?.google },
              { id: "linkedin", label: "LinkedIn Ads", ch: channels.linkedin, callback: snapshot?.callbacks?.linkedin },
              { id: "google_play", label: "Google Play Console", ch: channels.google_play, callback: snapshot?.callbacks?.google },
            ].map((item) => {
              const connected = Boolean(item.ch?.connected);
              const oauthReady = Boolean(item.ch?.oauthAppConfigured);
              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-black text-sm text-stone-900">{item.label}</h4>
                      {statusPill(connected, "Connecté", "Non connecté")}
                    </div>
                    {connected ? (
                      <p className="text-xs text-emerald-700 font-semibold">
                        Compte vérifié : {item.ch?.accountName || "Actif"} ({item.ch?.source})
                      </p>
                    ) : (
                      <p className="text-xs text-stone-500">
                        {oauthReady
                          ? "Prêt pour la validation OAuth officielle en un clic."
                          : "Application OAuth officielle en attente d'autorisation côté serveur."}
                      </p>
                    )}
                    {item.callback && (
                      <div className="text-[10px] font-mono text-stone-400 break-all bg-stone-50 p-2 rounded-lg border border-stone-100">
                        Callback : {item.callback}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleStartOAuth(item.id, item.label)}
                      disabled={oauthLoading === item.id}
                      className="flex-1 py-2.5 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>
                        {oauthLoading === item.id
                          ? "Ouverture..."
                          : connected
                          ? "Ré-autoriser OAuth"
                          : "Autoriser via OAuth officiel"}
                      </span>
                    </button>

                    {connected && item.ch?.source === "oauth" && (
                      <button
                        onClick={() => handleDisconnectOAuth(item.id)}
                        title="Déconnecter"
                        className="p-2.5 rounded-xl bg-red-50 hover:bg-red-100 text-[#EF2B2D] cursor-pointer transition"
                      >
                        <Unlink className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <div className="font-black text-sm text-stone-900">
                  Passerelle de paiement (LigdiCash / CinetPay)
                </div>
                <div className="text-xs text-stone-500">
                  {snapshot?.paymentsDetail?.configured
                    ? `Connectée (${snapshot.paymentsDetail.provider} — ${snapshot.paymentsDetail.environment})`
                    : "Identifiants marchands non encore autorisés côté serveur"}
                </div>
              </div>
            </div>
            {statusPill(Boolean(snapshot?.paymentsDetail?.configured), "Connectés", "Non connectés")}
          </div>
        </div>
      )}

      {/* PANEL 3 : DISTRIBUTION MULTI-STORES (ANDROID, iOS, HUAWEI, SAMSUNG, PWA) */}
      {subPanel === "distribution" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl border border-stone-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-black text-sm sm:text-base text-stone-900">
                Préparation Automatique des Packages & Visuels Stores
              </h3>
              <p className="text-xs text-stone-600">
                Génère automatiquement les icônes PNG (192, 512, 1024 iOS), la bannière Google Play 1024x500, les 3 captures 1080x1920 et les manifestes techniques officiels.
              </p>
            </div>
            <button
              onClick={handleGenerateDistribution}
              disabled={generatingDist}
              className="px-4 py-2.5 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${generatingDist ? "animate-spin" : ""}`} />
              <span>{generatingDist ? "Génération..." : "Régénérer tous les dossiers"}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {Object.values(stores).map((st: any) => (
              <div key={st.store} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-black text-sm text-stone-900">{st.label}</h4>
                  {statusPill(
                    st.status === "published",
                    "Publié",
                    st.status === "ready_for_submission" ? "Prêt pour soumission" : "En préparation"
                  )}
                </div>

                <p className="text-xs text-stone-600">{st.notes}</p>

                <div className="text-[11px] font-mono text-stone-500">
                  ID : {st.packageId} • Version : {st.version}
                </div>

                {Array.isArray(st.filesGenerated) && st.filesGenerated.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {st.filesGenerated.map((f: string) => (
                      <button
                        key={f}
                        onClick={() => handleDownloadPackageFile(st.store, f)}
                        className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition"
                      >
                        <Download className="w-3 h-3" />
                        <span>{f}</span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-stone-500">
                    {st.connectionStatus === "connected"
                      ? "Compte développeur connecté"
                      : "Validation développeur requise"}
                  </span>
                  <button
                    onClick={() => handleSyncStore(st.store)}
                    disabled={syncingStore === st.store}
                    className="px-3 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-[11px] font-bold cursor-pointer transition"
                  >
                    {syncingStore === st.store ? "Vérification..." : "Vérifier statut réel"}
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Generated Graphic Assets Quick Download */}
          <div className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3">
            <h4 className="font-black text-sm text-stone-900 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#009E49]" />
              <span>Ressources Graphiques Officielles Générées (Stores & App)</span>
            </h4>
            <div className="flex flex-wrap gap-2">
              {[
                { label: "Icône iOS 1024x1024", file: "appicon-ios-1024.png" },
                { label: "Bannière Play Store 1024x500", file: "feature-graphic-1024x500.png" },
                { label: "Capture 1 : Accueil & IA", file: "screenshot-home-1080x1920.png" },
                { label: "Capture 2 : Direct Radio/TV", file: "screenshot-live-1080x1920.png" },
                { label: "Capture 3 : Anti-Infox", file: "screenshot-factcheck-1080x1920.png" },
              ].map((asset) => (
                <button
                  key={asset.file}
                  onClick={() => handleDownloadPackageFile("assets", asset.file)}
                  className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-900 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5 text-[#EF2B2D]" />
                  <span>{asset.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PANEL 4 : PUBLICITÉ AUTOMATIQUE (TEXTES, AFFICHES, VIDÉO & CONTRÔLE DÉPENSES) */}
      {subPanel === "campaigns" && (
        <div className="space-y-6">
          {/* Prepare New Automated Campaign Form */}
          <form
            onSubmit={handlePrepareCampaign}
            className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-black text-sm sm:text-base text-stone-900">
                  Préparation Automatique de Campagne Internationale
                </h3>
                <p className="text-xs text-stone-500">
                  Génère les textes, 3 affiches PNG, le script/vidéo promotionnelle et le ciblage. Aucune dépense n'est lancée sans votre confirmation explicite.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-black">
                Garde-fou Budget Actif
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Nom de la campagne</label>
                <input
                  type="text"
                  value={campName}
                  onChange={(e) => setCampName(e.target.value)}
                  placeholder="Lancement International VEENEM"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Objectif</label>
                <select
                  value={campObjective}
                  onChange={(e) => setCampObjective(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs bg-white"
                >
                  <option value="app_installs">Téléchargements & Installations</option>
                  <option value="awareness">Découverte & Notoriété</option>
                  <option value="traffic">Trafic Web & Actualités</option>
                  <option value="retention">Fidélisation Communauté</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Budget journalier proposé (XOF)</label>
                <input
                  type="number"
                  min={1000}
                  value={campDailyBudget}
                  onChange={(e) => setCampDailyBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Plafond total proposé (XOF)</label>
                <input
                  type="number"
                  min={1000}
                  value={campTotalBudget}
                  onChange={(e) => setCampTotalBudget(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-600 mb-1">Pays ciblés</label>
              <input
                type="text"
                value={campCountries}
                onChange={(e) => setCampCountries(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-stone-200 text-xs"
              />
            </div>

            <button
              type="submit"
              disabled={preparingCampaign}
              className="px-5 py-2.5 rounded-xl bg-stone-950 hover:bg-stone-800 text-white text-xs font-black flex items-center gap-2 cursor-pointer transition"
            >
              <Sparkles className="w-4 h-4 text-[#FCD116]" />
              <span>
                {preparingCampaign
                  ? "Création des textes, affiches et script vidéo..."
                  : "Préparer automatiquement la campagne (0 XOF dépensé)"}
              </span>
            </button>
          </form>

          {/* Prepared Campaigns List */}
          <div className="space-y-4">
            {campaigns.length === 0 ? (
              <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-500">
                Aucune campagne préparée pour le moment. Utilisez le formulaire ci-dessus pour générer votre première campagne complète.
              </div>
            ) : (
              campaigns.map((camp) => (
                <div key={camp.id} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-black text-sm sm:text-base text-stone-900">{camp.name}</h4>
                        {statusPill(
                          camp.status === "active",
                          "Active",
                          camp.budget?.spendAuthorized ? "Suspendue (budget validé)" : "En attente d'autorisation budget"
                        )}
                      </div>
                      <p className="text-[11px] text-stone-500 mt-1">
                        Réseaux : {camp.platforms?.join(", ")} • Pays : {camp.geoTargeting?.countries?.join(", ")}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {!camp.budget?.spendAuthorized && (
                        <button
                          onClick={() => {
                            setSpendAuthCampaign(camp);
                            setSpendConfirmChecked(false);
                          }}
                          className="px-3 py-2 rounded-xl bg-[#009E49] hover:bg-emerald-700 text-white text-xs font-black cursor-pointer transition"
                        >
                          Autoriser le budget
                        </button>
                      )}
                      {camp.budget?.spendAuthorized && camp.status !== "active" && (
                        <button
                          onClick={() => handleToggleCampaign(camp.id, "activate")}
                          className="px-3 py-2 rounded-xl bg-[#009E49] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>Activer</span>
                        </button>
                      )}
                      {camp.status === "active" && (
                        <button
                          onClick={() => handleToggleCampaign(camp.id, "pause")}
                          className="px-3 py-2 rounded-xl bg-amber-500 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          <span>Suspendre</span>
                        </button>
                      )}
                      <button
                        onClick={() => handleDeleteCampaign(camp.id)}
                        className="p-2 rounded-xl bg-red-50 text-[#EF2B2D] hover:bg-red-100 cursor-pointer"
                        title="Supprimer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Creatives Preview */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 border-t border-stone-100">
                    <div className="lg:col-span-2 space-y-2 text-xs">
                      <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
                        <div className="font-black text-stone-900">{camp.creatives?.headline}</div>
                        <p className="text-stone-700 leading-relaxed">{camp.creatives?.primaryText}</p>
                        <div className="text-[11px] font-mono text-emerald-700">
                          CTA : {camp.creatives?.cta} • {camp.creatives?.hashtags?.join(" ")}
                        </div>
                        <div className="text-[10px] font-mono text-stone-400 break-all">
                          Lien suivi : {camp.destinationUrl}
                        </div>
                      </div>

                      {/* Real Conversion & UTM Counters */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="text-[10px] text-stone-500">Visites UTM réelles</div>
                          <div className="text-base font-black text-stone-900">{camp.tracking?.visits ?? 0}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="text-[10px] text-stone-500">Installations</div>
                          <div className="text-base font-black text-stone-900">{camp.tracking?.installs ?? 0}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="text-[10px] text-stone-500">Inscriptions</div>
                          <div className="text-base font-black text-stone-900">{camp.tracking?.registrations ?? 0}</div>
                        </div>
                        <div className="p-2.5 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="text-[10px] text-stone-500">Dépense régie</div>
                          <div className="text-base font-black text-stone-900">
                            {camp.tracking?.externalSpendXof !== null && camp.tracking?.externalSpendXof !== undefined
                              ? `${camp.tracking.externalSpendXof} XOF`
                              : "0 XOF"}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Posters & Video Synthesizer */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-black text-stone-900">Affiches & Vidéo Promotionnelle</div>
                      <div className="grid grid-cols-3 gap-2">
                        <a
                          href={camp.creatives?.posterSquareUrl}
                          download={`${camp.id}_1080x1080.png`}
                          className="block rounded-xl overflow-hidden border border-stone-200 hover:border-stone-400"
                          title="Télécharger affiche 1:1"
                        >
                          <img
                            src={camp.creatives?.posterSquareUrl}
                            alt="Affiche carrée"
                            className="w-full h-20 object-cover"
                          />
                        </a>
                        <a
                          href={camp.creatives?.posterLandscapeUrl}
                          download={`${camp.id}_1200x628.png`}
                          className="block rounded-xl overflow-hidden border border-stone-200 hover:border-stone-400"
                          title="Télécharger bannière 16:9"
                        >
                          <img
                            src={camp.creatives?.posterLandscapeUrl}
                            alt="Bannière paysage"
                            className="w-full h-20 object-cover"
                          />
                        </a>
                        <a
                          href={camp.creatives?.posterStoryUrl}
                          download={`${camp.id}_1080x1920.png`}
                          className="block rounded-xl overflow-hidden border border-stone-200 hover:border-stone-400"
                          title="Télécharger story 9:16"
                        >
                          <img
                            src={camp.creatives?.posterStoryUrl}
                            alt="Affiche verticale"
                            className="w-full h-20 object-cover"
                          />
                        </a>
                      </div>

                      <button
                        onClick={() => handleRenderPromoVideo(camp)}
                        disabled={renderingVideoId === camp.id}
                        className="w-full py-2 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <Film className="w-3.5 h-3.5 text-[#FCD116]" />
                        <span>
                          {renderingVideoId === camp.id
                            ? "Rendu vidéo WebM en cours..."
                            : "Générer la vidéo promo (.webm)"}
                        </span>
                      </button>

                      {renderedVideoUrls[camp.id] && (
                        <a
                          href={renderedVideoUrls[camp.id]}
                          download={`${camp.id}_promo.webm`}
                          className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Télécharger la vidéo (.webm)</span>
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Explicit Spend Authorization Confirmation Modal */}
      {spendAuthCampaign && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-stone-200">
            <h3 className="text-base font-black text-stone-900">
              Validation explicite des dépenses publicitaires
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Vous êtes sur le point d'autoriser le budget de la campagne{" "}
              <strong>{spendAuthCampaign.name}</strong> ({spendAuthCampaign.budget?.dailyBudgetXof} XOF/jour, plafond {spendAuthCampaign.budget?.totalBudgetXof} XOF).
            </p>
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 cursor-pointer text-xs text-amber-950 font-semibold">
              <input
                type="checkbox"
                checked={spendConfirmChecked}
                onChange={(e) => setSpendConfirmChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                En tant qu'administrateur principal, je confirme explicitement l'autorisation de ce budget publicitaire sur les régies officielles connectées.
              </span>
            </label>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => {
                  setSpendAuthCampaign(null);
                  setSpendConfirmChecked(false);
                }}
                className="px-4 py-2 rounded-xl bg-stone-100 text-stone-800 text-xs font-bold cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmSpendAuthorization}
                disabled={!spendConfirmChecked || spendAuthorizing}
                className="px-4 py-2 rounded-xl bg-[#009E49] text-white text-xs font-black disabled:opacity-50 cursor-pointer"
              >
                {spendAuthorizing ? "Validation..." : "Confirmer l'autorisation"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

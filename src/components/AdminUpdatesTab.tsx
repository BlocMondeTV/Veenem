import React, { useState, useEffect, useCallback } from "react";
import {
  RefreshCw,
  Rocket,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Users,
  Bell,
  Clock,
  Smartphone,
  Globe,
  Layers,
  Lock,
} from "lucide-react";
import type {
  VeenemReleaseIntegrity,
  VeenemReleaseRecord,
  VeenemClientVersionRecord,
  VeenemUpdateType,
} from "../types";

interface AdminUpdatesTabProps {
  getAuthHeaders: () => Record<string, string>;
  isPrincipalAdmin?: boolean;
}

interface AdminUpdatesOverviewResponse {
  success: boolean;
  activeVersion: string;
  activeReleaseId: string | null;
  canRollback: boolean;
  integrity: VeenemReleaseIntegrity;
  featureCatalog: Array<{ id: string; label: string; description: string }>;
  stats: {
    totalReleases: number;
    publishedCount: number;
    scheduledCount: number;
    activeNotifiedUsersCount: number;
    activeAppliedUsersCount: number;
    trackedClientsCount: number;
    upToDateClientsCount: number;
    outdatedClientsCount: number;
  };
  releases: VeenemReleaseRecord[];
  outdatedClients: VeenemClientVersionRecord[];
  clientVersions: VeenemClientVersionRecord[];
}

const ROLE_OPTIONS = [
  { id: "all", label: "Tous les utilisateurs" },
  { id: "public", label: "Citoyens / Invités" },
  { id: "subscriber", label: "Abonnés actifs" },
  { id: "journalist", label: "Journalistes" },
  { id: "moderator", label: "Modérateurs" },
  { id: "admin", label: "Administrateurs" },
];

const COUNTRY_OPTIONS = [
  { id: "all", label: "Tous les pays (Mondial)" },
  { id: "Burkina Faso", label: "Burkina Faso" },
  { id: "Mali", label: "Mali" },
  { id: "Niger", label: "Niger" },
  { id: "Côte d'Ivoire", label: "Côte d'Ivoire" },
  { id: "Sénégal", label: "Sénégal" },
  { id: "Togo", label: "Togo" },
  { id: "Bénin", label: "Bénin" },
  { id: "France", label: "France" },
];

function formatDateFr(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function suggestNextSemver(current: string): string {
  const clean = (current || "2.6.0").replace(/^v/i, "").split("-")[0];
  const [maj = 2, min = 6, pat = 0] = clean.split(".").map((n) => parseInt(n, 10) || 0);
  return `${maj}.${min + 1}.${pat}`;
}

export const AdminUpdatesTab: React.FC<AdminUpdatesTabProps> = ({
  getAuthHeaders,
  isPrincipalAdmin = false,
}) => {
  const [overview, setOverview] = useState<AdminUpdatesOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [verifyingIntegrity, setVerifyingIntegrity] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);

  // Release form state
  const [version, setVersion] = useState("2.7.0");
  const [updateType, setUpdateType] = useState<VeenemUpdateType>("important");
  const [mandatory, setMandatory] = useState(false);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [noveltiesText, setNoveltiesText] = useState("");
  const [fixesText, setFixesText] = useState("");
  const [targetRoles, setTargetRoles] = useState<string[]>(["all"]);
  const [targetCountries, setTargetCountries] = useState<string[]>(["all"]);
  const [targetUserIdsText, setTargetUserIdsText] = useState("");
  const [enabledFeatures, setEnabledFeatures] = useState<string[]>([]);
  const [scheduledFor, setScheduledFor] = useState("");
  const [sendNotifications, setSendNotifications] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/updates", {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const data = await res.json();
      if (res.ok && data?.success) {
        setOverview(data);
        setVersion((prev) =>
          prev === "2.7.0" && data.activeVersion ? suggestNextSemver(data.activeVersion) : prev
        );
        if (Array.isArray(data.featureCatalog) && enabledFeatures.length === 0) {
          setEnabledFeatures(data.featureCatalog.map((f: any) => f.id));
        }
      } else {
        setFeedback({
          success: false,
          message: data?.error || "Impossible de charger le gestionnaire de mises à jour.",
        });
      }
    } catch (err: any) {
      setFeedback({
        success: false,
        message: err?.message || "Erreur réseau lors du chargement des mises à jour.",
      });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleVerifyIntegrity = async () => {
    setVerifyingIntegrity(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/updates/verify-integrity", {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      setFeedback({
        success: Boolean(data?.success),
        message: data?.success
          ? `Intégrité validée (${data.integrity.filesChecked?.length || 0} fichiers vérifiés, SHA-256 : ${String(data.integrity.sha256ManifestHash || "").slice(0, 16)}...)`
          : data?.integrity?.error || "Échec de vérification d'intégrité.",
      });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur vérification intégrité." });
    } finally {
      setVerifyingIntegrity(false);
    }
  };

  const toggleMultiOption = (
    list: string[],
    setList: React.Dispatch<React.SetStateAction<string[]>>,
    value: string
  ) => {
    if (value === "all") {
      setList(["all"]);
      return;
    }
    const withoutAll = list.filter((x) => x !== "all");
    const next = withoutAll.includes(value)
      ? withoutAll.filter((x) => x !== value)
      : [...withoutAll, value];
    setList(next.length > 0 ? next : ["all"]);
  };

  const toggleFeature = (featId: string) => {
    setEnabledFeatures((prev) =>
      prev.includes(featId) ? prev.filter((x) => x !== featId) : [...prev, featId]
    );
  };

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPrincipalAdmin) {
      setFeedback({
        success: false,
        message: "Seul l'administrateur principal VEENEM est autorisé à publier une mise à jour.",
      });
      return;
    }
    setPublishing(true);
    setFeedback(null);
    try {
      const novelties = noveltiesText
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
      const fixes = fixesText
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);
      const targetUserIds = targetUserIdsText
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);

      const res = await fetch("/api/admin/updates/publish", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          version,
          type: updateType,
          mandatory,
          title,
          summary,
          novelties,
          fixes,
          targetRoles,
          targetCountries,
          targetUserIds,
          enabledFeatures,
          scheduledFor: scheduledFor ? new Date(scheduledFor).toISOString() : undefined,
          sendNotifications,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Publication refusée.");
      }

      setFeedback({
        success: true,
        message:
          data.release.status === "scheduled"
            ? `Version v${data.release.version} programmée pour le ${formatDateFr(data.release.scheduledFor)}.`
            : `Version v${data.release.version} publiée et notifiée (${data.release.notifiedUsersCount} compte(s)/terminal(aux) ciblé(s)).`,
      });
      setTitle("");
      setSummary("");
      setNoveltiesText("");
      setFixesText("");
      setScheduledFor("");
      setTargetUserIdsText("");
      setVersion(suggestNextSemver(data.release.version));
      await loadOverview();
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur publication." });
    } finally {
      setPublishing(false);
    }
  };

  const handleRollback = async (releaseId: string, ver: string) => {
    if (!isPrincipalAdmin) return;
    setRollingBackId(releaseId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/updates/${encodeURIComponent(releaseId)}/rollback`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Rollback impossible.");
      }
      setFeedback({
        success: true,
        message: `Retour arrière effectué : v${ver} retirée, version stable v${data.restoredRelease.version} restaurée.`,
      });
      await loadOverview();
    } catch (err: any) {
      setFeedback({ success: false, message: err?.message || "Erreur lors du rollback." });
    } finally {
      setRollingBackId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Integrity verification */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 border border-stone-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-[#009E49]/20 text-emerald-300 border border-[#009E49]/40 text-[10px] font-mono font-bold uppercase">
              Distribution Intelligente VEENEM
            </span>
            {!isPrincipalAdmin && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold inline-flex items-center gap-1">
                <Lock className="w-3 h-3" /> Lecture seule (Admin Principal requis pour publier)
              </span>
            )}
          </div>
          <h2 className="text-xl font-black text-white">
            Gestion & Déploiement des Mises à Jour VEENEM
          </h2>
          <p className="text-xs text-stone-300 max-w-2xl">
            Publiez de nouvelles versions vérifiées, ciblez des rôles ou pays, déclenchez les notifications automatiques et suivez l'adoption en temps réel sans jamais interrompre les données ou permissions utilisateurs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleVerifyIntegrity}
            disabled={verifyingIntegrity}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <ShieldCheck className="w-4 h-4 text-[#009E49]" />
            <span>{verifyingIntegrity ? "Audit fichiers..." : "Vérifier l'intégrité"}</span>
          </button>
          <button
            type="button"
            onClick={loadOverview}
            disabled={loading}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Actualiser</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-2xl border text-xs sm:text-sm font-semibold flex items-center gap-3 ${
            feedback.success
              ? "bg-emerald-50 border-emerald-300 text-emerald-950"
              : "bg-red-50 border-red-300 text-red-950"
          }`}
        >
          {feedback.success ? (
            <CheckCircle2 className="w-5 h-5 text-[#009E49] shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-[#EF2B2D] shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Statistiques réelles */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-1">
            <span className="text-[11px] font-mono uppercase text-stone-500 font-bold">
              Version active en prod
            </span>
            <p className="text-xl font-black text-stone-900 font-mono">
              v{overview.activeVersion}
            </p>
            <p className="text-[11px] text-emerald-700 font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              {overview.integrity?.verified ? "Build vérifié SHA-256" : "Vérification requise"}
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-1">
            <span className="text-[11px] font-mono uppercase text-stone-500 font-bold flex items-center gap-1">
              <Bell className="w-3.5 h-3.5 text-[#FCD116]" /> Utilisateurs notifiés
            </span>
            <p className="text-2xl font-black text-stone-900 tabular-nums">
              {overview.stats.activeNotifiedUsersCount}
            </p>
            <p className="text-[11px] text-stone-500">Sur la version active</p>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-1">
            <span className="text-[11px] font-mono uppercase text-stone-500 font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49]" /> Mises à jour effectuées
            </span>
            <p className="text-2xl font-black text-[#009E49] tabular-nums">
              {overview.stats.activeAppliedUsersCount}
            </p>
            <p className="text-[11px] text-stone-500">
              {overview.stats.upToDateClientsCount} terminal(aux) à jour
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-1">
            <span className="text-[11px] font-mono uppercase text-stone-500 font-bold flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#EF2B2D]" /> Anciennes versions
            </span>
            <p className="text-2xl font-black text-[#EF2B2D] tabular-nums">
              {overview.stats.outdatedClientsCount}
            </p>
            <p className="text-[11px] text-stone-500">
              Sur {overview.stats.trackedClientsCount} appareil(s) suivi(s)
            </p>
          </div>
        </div>
      )}

      {/* Formulaire de publication / programmation (Admin Principal) */}
      <form
        onSubmit={handlePublish}
        className="bg-white rounded-3xl border border-stone-200 p-6 space-y-5 shadow-2xs"
      >
        <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-3">
          <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
            <Rocket className="w-4 h-4 text-[#009E49]" />
            <span>Publier ou programmer une nouvelle version de VEENEM</span>
          </h3>
          <span className="text-[11px] font-mono text-stone-500">
            Vérification d'intégrité automatique avant publication
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Numéro de version (SemVer) *
            </label>
            <input
              type="text"
              required
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              placeholder="Ex: 2.7.0"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 text-sm font-mono focus:outline-none focus:border-[#009E49]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Type de mise à jour
            </label>
            <select
              value={updateType}
              onChange={(e) => setUpdateType(e.target.value as VeenemUpdateType)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 text-sm bg-white focus:outline-none focus:border-[#009E49]"
            >
              <option value="important">MISE À JOUR IMPORTANTE</option>
              <option value="normal">MISE À JOUR NORMALE</option>
              <option value="security">MISE À JOUR DE SÉCURITÉ</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Programmation (optionnelle)
            </label>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-[#009E49]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Titre officiel de la version *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex: VEENEM 2.7 — Amélioration Veille AES & Lecteur Vidéo"
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-[#009E49]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Résumé court (affiché dans les notifications) *
            </label>
            <input
              type="text"
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Ex: Nouveau lecteur vidéo universel, notifications enrichies et stabilité mobile."
              className="w-full min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-[#009E49]"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Nouveautés & améliorations (1 par ligne)
            </label>
            <textarea
              rows={3}
              value={noveltiesText}
              onChange={(e) => setNoveltiesText(e.target.value)}
              placeholder={"Reprise automatique des vidéos HTML5\nNotifications automatiques des nouvelles versions"}
              className="w-full p-3 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-[#009E49]"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-stone-700 mb-1">
              Corrections de bugs & sécurité (1 par ligne)
            </label>
            <textarea
              rows={3}
              value={fixesText}
              onChange={(e) => setFixesText(e.target.value)}
              placeholder={"Correction compatibilité Safari iOS plein écran\nOptimisation du cache hors-ligne"}
              className="w-full p-3 rounded-xl border border-stone-300 text-xs focus:outline-none focus:border-[#009E49]"
            />
          </div>
        </div>

        {/* Ciblage par rôles, comptes & pays */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
          <div className="space-y-2">
            <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-[#EF2B2D]" /> Rôles & Catégories ciblés
            </label>
            <div className="flex flex-wrap gap-1.5">
              {ROLE_OPTIONS.map((opt) => {
                const active = targetRoles.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => toggleMultiOption(targetRoles, setTargetRoles, opt.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                      active
                        ? "bg-stone-900 text-white border-stone-900"
                        : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={targetUserIdsText}
              onChange={(e) => setTargetUserIdsText(e.target.value)}
              placeholder="Comptes spécifiques optionnels (IDs ou emails séparés par virgule)"
              className="w-full min-h-[36px] px-3 py-1.5 rounded-xl border border-stone-300 text-xs mt-1"
            />
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#009E49]" /> Pays / Zones ciblés
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COUNTRY_OPTIONS.map((c) => {
                const active = targetCountries.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleMultiOption(targetCountries, setTargetCountries, c.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                      active
                        ? "bg-[#009E49] text-white border-[#009E49]"
                        : "bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Fonctionnalités disponibles préservées / activées */}
        {overview?.featureCatalog && (
          <div className="space-y-2 pt-2">
            <label className="text-xs font-bold text-stone-800 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-amber-600" /> Fonctionnalités disponibles pour cette version (les autorisations existantes restent préservées)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {overview.featureCatalog.map((feat) => {
                const active = enabledFeatures.includes(feat.id);
                return (
                  <button
                    key={feat.id}
                    type="button"
                    onClick={() => toggleFeature(feat.id)}
                    title={feat.description}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer transition ${
                      active
                        ? "bg-emerald-50 text-emerald-900 border-emerald-300"
                        : "bg-stone-50 text-stone-500 border-stone-200"
                    }`}
                  >
                    {active ? "✓ " : ""}{feat.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-4 text-xs font-semibold text-stone-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={mandatory}
                onChange={(e) => setMandatory(e.target.checked)}
                className="rounded accent-[#EF2B2D]"
              />
              <span>Mise à jour obligatoire</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={sendNotifications}
                onChange={(e) => setSendNotifications(e.target.checked)}
                className="rounded accent-[#009E49]"
              />
              <span>Envoyer automatiquement une notification aux utilisateurs ciblés</span>
            </label>
          </div>

          <button
            type="submit"
            disabled={publishing || !isPrincipalAdmin}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#009E49] hover:bg-emerald-700 text-white text-xs sm:text-sm font-black inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 transition shadow-sm"
          >
            {publishing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Déploiement en cours...</span>
              </>
            ) : scheduledFor ? (
              <>
                <Clock className="w-4 h-4" />
                <span>Programmer la mise à jour</span>
              </>
            ) : (
              <>
                <Rocket className="w-4 h-4" />
                <span>Publier la nouvelle version</span>
              </>
            )}
          </button>
        </div>
      </form>

      {/* Historique des versions & Rollback */}
      {overview && overview.releases.length > 0 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
          <h3 className="text-base font-black text-stone-900">
            Historique des versions & Retour arrière (Rollback)
          </h3>

          <div className="space-y-3">
            {overview.releases.map((rel) => {
              const isCurrent = overview.activeReleaseId === rel.id && rel.status === "published";
              return (
                <div
                  key={rel.id}
                  className={`p-4 rounded-2xl border space-y-2 ${
                    isCurrent
                      ? "bg-emerald-50/40 border-[#009E49]"
                      : "bg-stone-50/70 border-stone-200"
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-sm text-stone-900">
                        v{rel.version}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-stone-900 text-white text-[10px] font-mono uppercase font-bold">
                        {rel.type}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          rel.status === "published"
                            ? "bg-emerald-500/20 text-emerald-800"
                            : rel.status === "scheduled"
                            ? "bg-amber-500/20 text-amber-800"
                            : "bg-stone-200 text-stone-700"
                        }`}
                      >
                        {rel.status === "published"
                          ? isCurrent
                            ? "Active en production"
                            : "Publiée"
                          : rel.status === "scheduled"
                          ? `Programmée (${formatDateFr(rel.scheduledFor)})`
                          : "Annulée (Rollback)"}
                      </span>
                      {rel.mandatory && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-[#EF2B2D] text-[10px] font-bold">
                          Obligatoire
                        </span>
                      )}
                    </div>

                    {isCurrent && overview.canRollback && isPrincipalAdmin && (
                      <button
                        type="button"
                        onClick={() => handleRollback(rel.id, rel.version)}
                        disabled={rollingBackId === rel.id}
                        className="min-h-[34px] px-3 py-1 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>
                          {rollingBackId === rel.id
                            ? "Restauration..."
                            : `Revenir à v${rel.previousVersion || "précédente"}`}
                        </span>
                      </button>
                    )}
                  </div>

                  <p className="text-xs font-bold text-stone-900">{rel.title}</p>
                  <p className="text-xs text-stone-600">{rel.summary}</p>

                  <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono text-stone-500 pt-1">
                    <span>Cible rôles : {rel.targetRoles.join(", ")}</span>
                    <span>Cible pays : {rel.targetCountries.join(", ")}</span>
                    <span>Notifiés : {rel.notifiedUsersCount}</span>
                    <span>Appliquées : {rel.appliedUsersCount}</span>
                    <span>Publiée : {formatDateFr(rel.publishedAt || rel.createdAt)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Suivi des terminaux & utilisateurs encore sur une ancienne version */}
      {overview && overview.clientVersions.length > 0 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 space-y-4 shadow-2xs">
          <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-stone-700" />
            <span>Suivi des versions par appareil & utilisateur</span>
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-stone-200 text-[11px] font-mono text-stone-500 uppercase">
                  <th className="py-2 pr-3">Utilisateur / Terminal</th>
                  <th className="py-2 pr-3">Rôle & Pays</th>
                  <th className="py-2 pr-3">Plateforme</th>
                  <th className="py-2 pr-3">Version</th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2">Dernière activité</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {overview.clientVersions.map((c) => (
                  <tr key={c.clientId}>
                    <td className="py-2.5 pr-3">
                      <p className="font-bold text-stone-900">
                        {c.displayName || c.email || c.userId || "Visiteur"}
                      </p>
                      <p className="text-[10px] font-mono text-stone-400">{c.clientId}</p>
                    </td>
                    <td className="py-2.5 pr-3 text-stone-700">
                      {c.role} · {c.country}
                    </td>
                    <td className="py-2.5 pr-3 text-stone-600">{c.platform}</td>
                    <td className="py-2.5 pr-3 font-mono font-bold">v{c.currentVersion}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          c.status === "up_to_date"
                            ? "bg-emerald-50 text-emerald-700"
                            : c.status === "failed"
                            ? "bg-red-50 text-red-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {c.status === "up_to_date"
                          ? "À jour"
                          : c.status === "failed"
                          ? "Échec"
                          : "Ancienne version"}
                      </span>
                    </td>
                    <td className="py-2.5 text-stone-500">{formatDateFr(c.lastSeenAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

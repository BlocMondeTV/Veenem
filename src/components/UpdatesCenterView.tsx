import React, { useState, useEffect, useCallback } from "react";
import {
  RefreshCw,
  Download,
  CheckCircle2,
  ShieldCheck,
  AlertTriangle,
  Sparkles,
  Wrench,
  Clock,
  Lock,
  Smartphone,
  Globe,
  ExternalLink,
  Layers,
  History,
  RotateCw,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import { getAdminAuthHeaders } from "../utils/adminSession";
import type { VeenemUpdateStatusResponse } from "../types";
import { checkServiceWorkerUpdateNow } from "../pwaUpdate";
import {
  detectClientPlatform,
  fetchVeenemUpdateStatus,
  getInstalledBuildId,
  getInstalledVeenemVersion,
  performOneClickVeenemUpdate,
  refreshAppAssetsWithoutDataLoss,
  type UpdateProgressEvent,
} from "../utils/veenemUpdater";

function formatDateFr(iso?: string): string {
  if (!iso) return "";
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

function getTypeLabel(type: string): { label: string; badgeClass: string } {
  if (type === "security") {
    return {
      label: "MISE À JOUR DE SÉCURITÉ",
      badgeClass: "bg-[#EF2B2D] text-white",
    };
  }
  if (type === "important") {
    return {
      label: "MISE À JOUR IMPORTANTE",
      badgeClass: "bg-[#FCD116] text-stone-950",
    };
  }
  return {
    label: "MISE À JOUR OFFICIELLE",
    badgeClass: "bg-[#009E49] text-white",
  };
}

export const UpdatesCenterView: React.FC = () => {
  const { user, profile } = useAuth();
  const [statusData, setStatusData] = useState<VeenemUpdateStatusResponse | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string>(() =>
    getInstalledVeenemVersion()
  );
  const [installedBuildId, setInstalledBuildId] = useState<string>(() =>
    getInstalledBuildId()
  );
  const [checking, setChecking] = useState<boolean>(true);
  const [checkError, setCheckError] = useState<string | null>(null);

  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [isRefreshingCache, setIsRefreshingCache] = useState<boolean>(false);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateCompletedMsg, setUpdateCompletedMsg] = useState<string | null>(null);

  const platformInfo = detectClientPlatform();

  const checkUpdates = useCallback(async () => {
    setChecking(true);
    setCheckError(null);
    setInstalledVersion(getInstalledVeenemVersion());
    setInstalledBuildId(getInstalledBuildId());
    try {
      void checkServiceWorkerUpdateNow();
      const res = await fetchVeenemUpdateStatus({
        userId: user?.uid || undefined,
        email: user?.email || undefined,
        country: profile?.country || undefined,
        authHeaders: getAdminAuthHeaders(),
      });
      setStatusData(res);
    } catch (err: any) {
      setCheckError(err?.message || "Impossible de joindre le centre de mise à jour VEENEM.");
    } finally {
      setChecking(false);
    }
  }, [user?.uid, user?.email, profile?.country]);

  useEffect(() => {
    void checkUpdates();
  }, [checkUpdates]);

  const handleInstallNow = async () => {
    const release = statusData?.latestRelease;
    if (!release || isUpdating) return;

    setIsUpdating(true);
    setUpdateError(null);
    setUpdateCompletedMsg(null);
    setProgress({ percent: 5, stepLabel: "Préparation de la mise à jour VEENEM..." });

    const res = await performOneClickVeenemUpdate(
      release,
      {
        userId: user?.uid || undefined,
        email: user?.email || undefined,
        country: profile?.country || statusData?.entitlements?.country,
        authHeaders: getAdminAuthHeaders(),
      },
      (ev) => setProgress(ev),
      { autoReload: true, targetBuildId: statusData?.buildId }
    );

    if (res.success) {
      setInstalledVersion(res.appliedVersion);
      if (statusData?.buildId) setInstalledBuildId(statusData.buildId);
      setUpdateCompletedMsg(
        `VEENEM v${res.appliedVersion} installée avec succès. Vos données, conversations et droits sont conservés. Actualisation en cours...`
      );
      await checkUpdates();
    } else {
      setUpdateError(res.error || "La mise à jour n'a pas pu être appliquée.");
    }
    setIsUpdating(false);
  };

  const handleSafeCacheRefresh = async () => {
    if (isRefreshingCache || isUpdating) return;
    setIsRefreshingCache(true);
    setUpdateError(null);
    try {
      await refreshAppAssetsWithoutDataLoss({
        autoReload: true,
        targetVersion: statusData?.currentRunningVersion || installedVersion,
        targetBuildId: statusData?.buildId,
      });
    } catch (err: any) {
      setUpdateError(err?.message || "Impossible d'actualiser le cache.");
      setIsRefreshingCache(false);
    }
  };

  const latest = statusData?.latestRelease || null;
  const currentOfficialRelease =
    latest || statusData?.releaseHistory?.find((r) => r.status === "published") || null;
  const entitlements = statusData?.entitlements;
  const typeMeta = latest ? getTypeLabel(latest.type) : null;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-200 w-full">
      {/* Header officiel */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 flex">
          <div className="h-full w-1/3 bg-[#EF2B2D]" />
          <div className="h-full w-1/3 bg-[#FCD116]" />
          <div className="h-full w-1/3 bg-[#009E49]" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#FCD116] bg-white/10 px-2.5 py-0.5 rounded-full inline-block font-mono">
              Centre de Mise à Jour Officiel • {platformInfo.label}
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              MISES À JOUR VEENEM
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
              Tous les utilisateurs (anciens, nouveaux, Android, Chrome et PWA) reçoivent automatiquement la même version officielle de VEENEM – BlocMonde TV 26, sans désinstallation et en conservant intégralement comptes, discussions, abonnements et historique.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 self-start md:self-center shrink-0">
            <button
              type="button"
              onClick={checkUpdates}
              disabled={checking || isUpdating || isRefreshingCache}
              className="min-h-[44px] px-4 py-2.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-4 h-4 text-[#FCD116] ${checking ? "animate-spin" : ""}`} />
              <span>{checking ? "Vérification..." : "Vérifier les mises à jour"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Cartes État Actuel & Intégrité */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs space-y-1.5">
          <span className="text-[11px] font-mono uppercase text-stone-500 font-bold">
            Version actuellement utilisée
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xl font-black text-stone-900 font-mono">
              v{installedVersion}
            </span>
            <span className="px-2 py-0.5 rounded-lg bg-stone-100 text-stone-700 text-[10px] font-bold">
              Installée
            </span>
          </div>
          <p className="text-[11px] text-stone-500 flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5 truncate">
              <Smartphone className="w-3.5 h-3.5 text-stone-400 shrink-0" />
              <span className="truncate">{platformInfo.label}</span>
            </span>
            <span className="font-mono text-[10px] text-stone-400 shrink-0">
              {installedBuildId}
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs space-y-1.5">
          <span className="text-[11px] font-mono uppercase text-stone-500 font-bold">
            Version officielle serveur
          </span>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xl font-black text-stone-900 font-mono">
              v{statusData?.currentRunningVersion || installedVersion}
            </span>
            {statusData?.updateAvailable ? (
              <span className="px-2 py-0.5 rounded-lg bg-[#EF2B2D]/10 text-[#EF2B2D] text-[10px] font-black">
                Nouvelle version
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-700 text-[10px] font-black">
                À jour ({statusData?.channel || "stable"})
              </span>
            )}
          </div>
          <p className="text-[11px] text-stone-500 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-stone-400" />
            <span>
              {statusData?.releaseDate
                ? `Publiée le ${formatDateFr(statusData.publishedAt || statusData.releaseDate)}`
                : statusData?.checkedAt
                ? `Vérifié ${formatDateFr(statusData.checkedAt)}`
                : "Vérification en cours"}
            </span>
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-2xs space-y-1.5">
          <span className="text-[11px] font-mono uppercase text-stone-500 font-bold">
            Intégrité & Conservation
          </span>
          <div className="flex items-center gap-2">
            <ShieldCheck
              className={`w-5 h-5 ${
                statusData?.serverIntegrityVerified !== false ? "text-[#009E49]" : "text-amber-600"
              }`}
            />
            <span className="text-sm font-black text-stone-900">
              {statusData?.serverIntegrityVerified !== false
                ? "Signature SHA-256 vérifiée"
                : "Vérification en attente"}
            </span>
          </div>
          <p className="text-[11px] text-stone-500">
            Session, discussions, alertes et paramètres strictement préservés.
          </p>
        </div>
      </div>

      {/* Erreur de vérification */}
      {checkError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-[#EF2B2D] shrink-0" />
          <span>{checkError}</span>
        </div>
      )}

      {/* Confirmation post-mise à jour */}
      {updateCompletedMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 text-xs sm:text-sm font-bold flex items-center gap-3">
          <CheckCircle2 className="w-5 h-5 text-[#009E49] shrink-0" />
          <span>{updateCompletedMsg}</span>
        </div>
      )}

      {/* Erreur pendant l'installation */}
      {updateError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-300 text-red-950 text-xs sm:text-sm flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-[#EF2B2D] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-black">La mise à jour n'a pas pu être finalisée</p>
            <p className="text-xs text-red-800">{updateError}</p>
            <p className="text-[11px] text-red-700">
              Votre version actuelle (v{installedVersion}) et toutes vos données restent intactes.
            </p>
          </div>
        </div>
      )}

      {/* Bloc Mise à jour disponible OU État à jour */}
      {statusData?.updateAvailable && latest ? (
        <div className="bg-white rounded-3xl border-2 border-[#009E49] shadow-lg overflow-hidden">
          <div className="p-5 sm:p-6 bg-stone-950 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {typeMeta && (
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-black font-mono uppercase ${typeMeta.badgeClass}`}
                  >
                    {typeMeta.label}
                  </span>
                )}
                <span className="px-2.5 py-0.5 rounded-md bg-white/10 text-[#FCD116] text-[10px] font-mono font-bold uppercase">
                  {statusData.updateReason === "new_build"
                    ? "Nouveau déploiement"
                    : latest.mandatory
                    ? "Recommandée"
                    : "Disponible"}
                </span>
                {statusData.isRollbackUpdate && (
                  <span className="px-2.5 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-mono font-bold">
                    Version stable restaurée
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-black text-white">
                {latest.title} — v{latest.version}
              </h2>
              <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
                {latest.summary}
              </p>
            </div>

            <button
              type="button"
              onClick={handleInstallNow}
              disabled={isUpdating}
              className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#009E49] hover:bg-emerald-700 text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer shrink-0 disabled:opacity-60 transition"
            >
              {isUpdating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>MISE À JOUR EN COURS...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>METTRE À JOUR MAINTENANT</span>
                </>
              )}
            </button>
          </div>

          {isUpdating && progress && (
            <div className="p-5 bg-emerald-50 border-b border-emerald-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
                <span>{progress.stepLabel}</span>
                <span className="font-mono tabular-nums">{progress.percent}%</span>
              </div>
              <div className="w-full h-2.5 bg-emerald-200 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#009E49] transition-all duration-300"
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
            </div>
          )}

          <div className="p-5 sm:p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-stone-900 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#009E49]" />
                <span>Nouveautés & Améliorations</span>
              </h3>
              <ul className="space-y-2">
                {latest.novelties.map((item, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-stone-700 flex items-start gap-2 leading-relaxed"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-wider text-stone-900 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-[#EF2B2D]" />
                <span>Corrections & Sécurité</span>
              </h3>
              <ul className="space-y-2">
                {latest.fixes.map((item, idx) => (
                  <li
                    key={idx}
                    className="text-xs text-stone-700 flex items-start gap-2 leading-relaxed"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-stone-500 shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              {latest.integrityCheck?.sha256ManifestHash && (
                <div className="pt-2 text-[10px] font-mono text-stone-500 break-all">
                  Empreinte SHA-256 : {latest.integrityCheck.sha256ManifestHash.slice(0, 32)}...
                </div>
              )}
            </div>
          </div>

          {platformInfo.isNativeStoreContainer && statusData.storeGuidance?.googlePlayUrl && (
            <div className="px-6 py-4 bg-stone-50 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-stone-700 font-semibold">
                Application installée via un store officiel ? Vous pouvez également vérifier sur le store :
              </span>
              <a
                href={statusData.storeGuidance.googlePlayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 text-white font-bold text-xs"
              >
                <span>Ouvrir la fiche Store</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>
      ) : !checking ? (
        <div className="bg-white rounded-3xl border border-stone-200 p-6 sm:p-8 space-y-5 shadow-2xs">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-[#009E49] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-black text-stone-900">
                  Votre application VEENEM est parfaitement à jour
                </h2>
                <p className="text-xs sm:text-sm text-stone-600">
                  Vous utilisez actuellement la version officielle v{statusData?.currentRunningVersion || installedVersion}. Toutes les fonctionnalités publiques sont actives pour votre compte.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSafeCacheRefresh}
              disabled={isRefreshingCache || isUpdating}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer shrink-0 disabled:opacity-60 transition"
            >
              <RotateCw className={`w-3.5 h-3.5 text-[#FCD116] ${isRefreshingCache ? "animate-spin" : ""}`} />
              <span>{isRefreshingCache ? "Actualisation..." : "Actualiser les ressources"}</span>
            </button>
          </div>

          {currentOfficialRelease && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 border-t border-stone-100">
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#009E49]" />
                  <span>Contenu de la version v{currentOfficialRelease.version}</span>
                </h3>
                <ul className="space-y-1.5">
                  {currentOfficialRelease.novelties.map((n, i) => (
                    <li key={i} className="text-xs text-stone-600 flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49] shrink-0 mt-0.5" />
                      <span>{n}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-800 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5 text-[#EF2B2D]" />
                  <span>Corrections incluses</span>
                </h3>
                <ul className="space-y-1.5">
                  {currentOfficialRelease.fixes.map((f, i) => (
                    <li key={i} className="text-xs text-stone-600 flex items-start gap-2">
                      <ShieldCheck className="w-3.5 h-3.5 text-stone-400 shrink-0 mt-0.5" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* Résumé des Droits, Abonnement, Pays & Services Préservés */}
      {entitlements && (
        <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 space-y-4 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#009E49]" />
              <span>Droits, Abonnement & Services Autorisés (Garantis après mise à jour)</span>
            </h3>
            <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg bg-stone-100 text-stone-700 font-bold">
              Rôle : {entitlements.role}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <span className="text-[10px] font-mono uppercase text-stone-500 font-bold flex items-center gap-1">
                <Globe className="w-3 h-3" /> Zone / Pays
              </span>
              <p className="font-bold text-stone-900">{entitlements.country}</p>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <span className="text-[10px] font-mono uppercase text-stone-500 font-bold flex items-center gap-1">
                <Layers className="w-3 h-3" /> Formule / Accès
              </span>
              <p className="font-bold text-stone-900">
                {entitlements.subscriptionPlan
                  ? entitlements.subscriptionPlan
                  : entitlements.isAdmin
                  ? "Administration Certifiée BMT26"
                  : "Accès Citoyen Gratuit"}
              </p>
            </div>
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <span className="text-[10px] font-mono uppercase text-stone-500 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Sécurité des Privilèges
              </span>
              <p className="font-bold text-stone-900">
                {entitlements.isAdmin
                  ? `Droits admin vérifiés (${entitlements.permissions.length})`
                  : "Compte utilisateur standard protégé"}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-stone-600">
              Fonctionnalités actives conservées ({entitlements.enabledFeatures.length}) :
            </span>
            <div className="flex flex-wrap gap-1.5">
              {entitlements.enabledFeatures.map((feat) => (
                <span
                  key={feat}
                  className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold"
                >
                  {feat.replace(/_/g, " ")}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Historique des versions officielles */}
      {statusData?.releaseHistory && statusData.releaseHistory.length > 0 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-5 sm:p-6 space-y-4 shadow-2xs">
          <h3 className="text-sm font-black text-stone-900 flex items-center gap-2">
            <History className="w-4 h-4 text-stone-600" />
            <span>Historique des versions publiées</span>
          </h3>
          <div className="space-y-3">
            {statusData.releaseHistory.map((rel) => {
              const meta = getTypeLabel(rel.type);
              return (
                <div
                  key={rel.id}
                  className="p-3.5 rounded-2xl border border-stone-200 bg-stone-50/70 space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-black text-xs text-stone-900">
                        v{rel.version}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-black font-mono ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      {rel.status === "rolled_back" && (
                        <span className="px-2 py-0.5 rounded bg-stone-200 text-stone-700 text-[9px] font-bold">
                          Retirée (Rollback)
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-stone-500">
                      {formatDateFr(rel.publishedAt || rel.createdAt)}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-stone-800">{rel.title}</p>
                  <p className="text-[11px] text-stone-600">{rel.summary}</p>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

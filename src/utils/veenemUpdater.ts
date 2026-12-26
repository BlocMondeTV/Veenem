import {
  VEENEM_APP_VERSION,
  VEENEM_BUILD_ID,
  VEENEM_DISPLAY_VERSION,
  VEENEM_RELEASE_DATE,
  isObsoleteAppShellCacheName,
  markVeenemVersionSynced,
} from "./veenemMigration";
import type {
  VeenemReleaseRecord,
  VeenemUpdateStatusResponse,
  VeenemUserEntitlements,
} from "../types";

export const UPDATE_APPLIED_NOTICE_KEY = "veenem_update_just_applied";
export const ENTITLEMENTS_CACHE_KEY = "veenem_user_entitlements";
export const CLIENT_ID_STORAGE_KEY = "veenem_client_id";
export const BUILD_ID_STORAGE_KEY = "veenem_build_id";

export interface UpdateProgressEvent {
  percent: number;
  stepLabel: string;
}

export interface AppliedUpdateBannerInfo {
  version: string;
  title?: string;
  appliedAt: string;
  preservedRole?: string;
  preservedCountry?: string;
  preservedSubscription?: string | null;
}

export interface OfficialVersionCheckResult {
  success: boolean;
  version: string;
  displayVersion: string;
  buildId: string;
  channel: string;
  releaseId: string;
  releaseDate: string;
  publishedAt: string;
  title: string;
  summary: string;
  novelties?: string[];
  fixes?: string[];
  buildMode?: string;
  serverIntegrityVerified?: boolean;
  checkedAt?: string;
}

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "server_client";
  try {
    const existing = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing && existing.length >= 6) return existing;
    const created = `vnm_cli_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .substring(2, 8)}`;
    localStorage.setItem(CLIENT_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `vnm_cli_session`;
  }
}

export function getInstalledVeenemVersion(): string {
  if (typeof window === "undefined") return VEENEM_APP_VERSION;
  try {
    const stored = localStorage.getItem("veenem_app_version");
    if (stored && stored.trim()) return stored.trim();
  } catch {}
  return VEENEM_APP_VERSION;
}

export function getInstalledBuildId(): string {
  if (typeof window === "undefined") return VEENEM_BUILD_ID;
  try {
    const stored = localStorage.getItem(BUILD_ID_STORAGE_KEY);
    if (stored && stored.trim()) return stored.trim();
  } catch {}
  return VEENEM_BUILD_ID;
}

export function getRunningBundleMetadata() {
  return {
    version: VEENEM_APP_VERSION,
    displayVersion: VEENEM_DISPLAY_VERSION,
    buildId: VEENEM_BUILD_ID,
    releaseDate: VEENEM_RELEASE_DATE,
  };
}

export function detectClientPlatform(): {
  label: string;
  os: "android" | "ios" | "desktop" | "other";
  isStandalonePwa: boolean;
  isNativeStoreContainer: boolean;
} {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      label: "Web",
      os: "other",
      isStandalonePwa: false,
      isNativeStoreContainer: false,
    };
  }

  const ua = navigator.userAgent || "";
  const isAndroid = /Android/i.test(ua);
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalonePwa =
    Boolean((window.navigator as any).standalone) ||
    (typeof window.matchMedia === "function" &&
      window.matchMedia("(display-mode: standalone)").matches);
  const isNativeStoreContainer =
    Boolean((window as any).Capacitor?.isNativePlatform?.()) ||
    Boolean((window as any).ReactNativeWebView) ||
    /; wv\)/i.test(ua);

  const os: "android" | "ios" | "desktop" | "other" = isAndroid
    ? "android"
    : isIos
    ? "ios"
    : "desktop";

  let label = "Navigateur Ordinateur";
  if (isNativeStoreContainer && isAndroid) label = "Application Android (Store)";
  else if (isNativeStoreContainer && isIos) label = "Application iOS (App Store)";
  else if (isStandalonePwa && isAndroid) label = "PWA Android";
  else if (isStandalonePwa && isIos) label = "PWA iPhone / iPad";
  else if (isAndroid) label = "Navigateur Android";
  else if (isIos) label = "Navigateur iPhone / iPad";

  return {
    label,
    os,
    isStandalonePwa,
    isNativeStoreContainer,
  };
}

/**
 * Purge uniquement les caches HTTP/Service Worker de l'enveloppe applicative.
 * Ne supprime JAMAIS localStorage, IndexedDB, Firebase Auth, E2EE, ni l'historique utilisateur.
 */
export async function purgeObsoleteAppShellCaches(includeCurrentShell = true): Promise<string[]> {
  if (typeof window === "undefined" || !("caches" in window)) return [];
  const deleted: string[] = [];
  try {
    const cacheKeys = await caches.keys();
    for (const key of cacheKeys) {
      if (
        isObsoleteAppShellCacheName(key) ||
        (includeCurrentShell && key.startsWith("veenem-shell-"))
      ) {
        await caches.delete(key);
        deleted.push(key);
      }
    }
  } catch {}
  return deleted;
}

export async function fetchOfficialServerVersion(): Promise<OfficialVersionCheckResult> {
  const res = await fetch(`/api/version?t=${Date.now()}`, {
    cache: "no-store",
    headers: { "Cache-Control": "no-cache" },
  });
  if (!res.ok) {
    throw new Error(`Impossible de lire la version officielle (HTTP ${res.status}).`);
  }
  return res.json();
}

export async function fetchVeenemUpdateStatus(userParams?: {
  userId?: string;
  email?: string;
  country?: string;
  authHeaders?: Record<string, string>;
}): Promise<VeenemUpdateStatusResponse> {
  const clientId = getOrCreateClientId();
  const currentVersion = getInstalledVeenemVersion();
  const buildId = getInstalledBuildId();
  const platform = detectClientPlatform().label;

  const qs = new URLSearchParams({
    clientId,
    currentVersion,
    buildId,
    platform,
    t: String(Date.now()),
  });
  if (userParams?.userId) qs.set("userId", userParams.userId);
  if (userParams?.email) qs.set("email", userParams.email);
  if (userParams?.country) qs.set("country", userParams.country);

  const res = await fetch(`/api/updates/status?${qs.toString()}`, {
    cache: "no-store",
    headers: {
      "Cache-Control": "no-cache",
      ...(userParams?.authHeaders || {}),
    },
  });
  if (!res.ok) {
    throw new Error(`Erreur serveur (${res.status}) lors de la vérification des mises à jour.`);
  }
  const data: VeenemUpdateStatusResponse = await res.json();
  if (!data?.success) {
    throw new Error("Réponse invalide du service de mise à jour VEENEM.");
  }

  if (data.entitlements) {
    try {
      localStorage.setItem(ENTITLEMENTS_CACHE_KEY, JSON.stringify(data.entitlements));
    } catch {}
  }

  return data;
}

export function getCachedEntitlements(): VeenemUserEntitlements | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ENTITLEMENTS_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function consumeJustAppliedUpdateNotice(): AppliedUpdateBannerInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(UPDATE_APPLIED_NOTICE_KEY);
    if (!raw) return null;
    localStorage.removeItem(UPDATE_APPLIED_NOTICE_KEY);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Actualise proprement les ressources en cache et le Service Worker sans désinstaller
 * l'application et sans effacer aucune donnée utilisateur.
 */
export async function refreshAppAssetsWithoutDataLoss(options?: {
  autoReload?: boolean;
  targetVersion?: string;
  targetBuildId?: string;
}): Promise<void> {
  await purgeObsoleteAppShellCaches(true);

  if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        await reg.update().catch(() => {});
        if (reg.waiting) {
          reg.waiting.postMessage({ type: "PURGE_APP_SHELL_CACHE" });
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        } else if (reg.active) {
          reg.active.postMessage({ type: "PURGE_APP_SHELL_CACHE" });
        }
      }
    } catch {}
  }

  if (options?.targetVersion) {
    markVeenemVersionSynced(options.targetVersion, options.targetBuildId);
  }

  if (options?.autoReload !== false && typeof window !== "undefined") {
    try {
      sessionStorage.removeItem("veenem_chunk_reload_done");
    } catch {}
    // Rechargement propre avec paramètre anti-cache temporaire puis retour à l'URL normale
    const url = new URL(window.location.href);
    url.searchParams.set("v", options?.targetBuildId || String(Date.now()));
    window.location.replace(url.toString());
  }
}

export async function performOneClickVeenemUpdate(
  release: VeenemReleaseRecord,
  userParams: {
    userId?: string;
    email?: string;
    country?: string;
    authHeaders?: Record<string, string>;
  },
  onProgress: (ev: UpdateProgressEvent) => void,
  options?: { autoReload?: boolean; targetBuildId?: string }
): Promise<{
  success: boolean;
  appliedVersion: string;
  entitlements?: VeenemUserEntitlements;
  error?: string;
}> {
  const clientId = getOrCreateClientId();
  const fromVersion = getInstalledVeenemVersion();
  const platformInfo = detectClientPlatform();

  try {
    // 1. Vérifier réellement l'intégrité du package sur le serveur avant toute modification
    onProgress({
      percent: 18,
      stepLabel: "Vérification d'intégrité cryptographique SHA-256 des fichiers...",
    });
    const pkgRes = await fetch(`/api/updates/package/${encodeURIComponent(release.id)}`, {
      cache: "no-store",
    });
    const pkgData = await pkgRes.json();
    if (!pkgRes.ok || !pkgData?.success || !pkgData?.integrity?.verified) {
      throw new Error(
        pkgData?.error ||
          "Vérification d'intégrité échouée. La mise à jour a été annulée sans altérer votre application."
      );
    }

    // 2. Télécharger les ressources actualisées sans cache obsolète
    onProgress({
      percent: 42,
      stepLabel: `Téléchargement de VEENEM v${release.version} (${platformInfo.label})...`,
    });
    const assetsToFetch: string[] = Array.isArray(pkgData.assetsToPrefetch)
      ? pkgData.assetsToPrefetch
      : ["/", "/version.json", "/manifest.webmanifest", "/sw.js"];

    for (const assetUrl of assetsToFetch) {
      const sep = assetUrl.includes("?") ? "&" : "?";
      const assetRes = await fetch(`${assetUrl}${sep}_sync=${Date.now()}`, {
        cache: "no-store",
      });
      if (!assetRes.ok) {
        throw new Error(`Ressource introuvable (${assetUrl} : HTTP ${assetRes.status}).`);
      }
    }

    // 3. Protéger et vérifier la conservation des données utilisateur locales
    onProgress({
      percent: 62,
      stepLabel: "Préservation du compte, des conversations, des alertes et des préférences...",
    });
    const activeTabSnapshot = (() => {
      try {
        return sessionStorage.getItem("bmt26_active_tab");
      } catch {
        return null;
      }
    })();

    // 4. Nettoyer uniquement les caches d'enveloppe applicative obsolètes & actualiser le Service Worker
    onProgress({
      percent: 80,
      stepLabel: "Actualisation sélective du cache système et du Service Worker...",
    });
    await purgeObsoleteAppShellCaches(true);

    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      try {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update().catch(() => {});
          if (reg.waiting) {
            reg.waiting.postMessage({ type: "PURGE_APP_SHELL_CACHE" });
            reg.waiting.postMessage({ type: "SKIP_WAITING" });
          } else if (reg.active) {
            reg.active.postMessage({ type: "PURGE_APP_SHELL_CACHE" });
          }
        }
      } catch {}
    }

    // 5. Enregistrer l'installation réussie côté serveur et récupérer les droits préservés
    onProgress({
      percent: 94,
      stepLabel: "Validation des droits utilisateur et synchronisation finale...",
    });
    const resolvedBuildId =
      options?.targetBuildId || pkgData?.buildId || VEENEM_BUILD_ID;

    const applyRes = await fetch("/api/updates/apply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(userParams.authHeaders || {}),
      },
      body: JSON.stringify({
        clientId,
        releaseId: release.id,
        userId: userParams.userId,
        email: userParams.email,
        country: userParams.country,
        fromVersion,
        toVersion: release.version,
        buildId: resolvedBuildId,
        platform: platformInfo.label,
        status: "applied",
      }),
    });
    const applyData = await applyRes.json();
    if (!applyRes.ok || !applyData?.success) {
      throw new Error(
        applyData?.error || "Impossible de confirmer la mise à jour auprès du serveur."
      );
    }

    // Persister la nouvelle version localement et l'avis de confirmation post-rechargement
    markVeenemVersionSynced(release.version, resolvedBuildId);
    localStorage.setItem("veenem_last_applied_release_id", release.id);
    if (applyData.entitlements) {
      localStorage.setItem(ENTITLEMENTS_CACHE_KEY, JSON.stringify(applyData.entitlements));
    }
    const noticePayload: AppliedUpdateBannerInfo = {
      version: release.version,
      title: release.title,
      appliedAt: new Date().toISOString(),
      preservedRole: applyData.entitlements?.role,
      preservedCountry: applyData.entitlements?.country,
      preservedSubscription: applyData.entitlements?.subscriptionPlan || null,
    };
    localStorage.setItem(UPDATE_APPLIED_NOTICE_KEY, JSON.stringify(noticePayload));

    if (activeTabSnapshot) {
      try {
        sessionStorage.setItem("bmt26_active_tab", activeTabSnapshot);
      } catch {}
    }

    onProgress({
      percent: 100,
      stepLabel: `Mise à jour VEENEM v${release.version} installée avec succès.`,
    });

    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("veenem_chunk_reload_done");
      } catch {}
      window.dispatchEvent(
        new CustomEvent("veenem-update-completed", {
          detail: {
            version: release.version,
            buildId: resolvedBuildId,
            entitlements: applyData.entitlements,
          },
        })
      );
      if (options?.autoReload !== false) {
        setTimeout(() => {
          window.location.reload();
        }, 700);
      }
    }

    return {
      success: true,
      appliedVersion: release.version,
      entitlements: applyData.entitlements,
    };
  } catch (err: any) {
    const errorMsg =
      err?.message || "Échec technique lors de l'application de la mise à jour.";
    fetch("/api/updates/apply", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientId,
        releaseId: release.id,
        userId: userParams.userId,
        email: userParams.email,
        country: userParams.country,
        fromVersion,
        toVersion: release.version,
        platform: platformInfo.label,
        status: "failed",
        error: errorMsg,
      }),
    }).catch(() => {});

    return {
      success: false,
      appliedVersion: fromVersion,
      error: errorMsg,
    };
  }
}

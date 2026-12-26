/**
 * veenemMigration.ts — Stratégie de migration automatique et sécurisée
 * BLOC Mind Fast → VEENEM — BlocMonde TV 26
 *
 * Conserve intégralement :
 * - Comptes et identifiants utilisateurs
 * - Profils et rôles
 * - Historique de conversation
 * - Préférences audio et thèmes
 * - Abonnements et transactions
 * - Clés locales et données hors-ligne
 * - Caches app-shell nettoyés de manière sélective sans boucle de rechargement
 */
import officialVersion from "../../shared/officialVersion.json";

export const VEENEM_APP_VERSION: string =
  (typeof __VEENEM_VERSION__ !== "undefined" && __VEENEM_VERSION__) ||
  officialVersion.version;
export const VEENEM_DISPLAY_VERSION: string =
  (typeof __VEENEM_DISPLAY_VERSION__ !== "undefined" && __VEENEM_DISPLAY_VERSION__) ||
  officialVersion.displayVersion;
export const VEENEM_BUILD_ID: string =
  (typeof __VEENEM_BUILD_ID__ !== "undefined" && __VEENEM_BUILD_ID__) ||
  `${officialVersion.displayVersion}-dev`;
export const VEENEM_RELEASE_DATE: string =
  (typeof __VEENEM_RELEASE_DATE__ !== "undefined" && __VEENEM_RELEASE_DATE__) ||
  officialVersion.releaseDate;

export const APP_OFFICIAL_NAME = "VEENEM";
export const APP_OFFICIAL_BRAND = "BlocMonde TV 26 (BMT26)";
export const APP_OFFICIAL_SIGNATURE = "L'intelligence au service de l'information.";
export const APP_OFFICIAL_DESCRIPTION =
  "Plateforme officielle d'information et d'intelligence artificielle souveraine.";

export const OBSOLETE_CACHE_PREFIXES = [
  "veenem-cache-v1",
  "veenem-cache-v2",
  "veenem-cache-v3",
  "veenem-static-assets-cache",
  "bmt-cache-",
  "bmt26-cache",
  "bmt26-offline-api-cache",
  "bloc-mind-fast-",
  "medo-cache-",
  "workbox-",
];

export interface MigrationResult {
  migrated: boolean;
  fromVersion?: string;
  toVersion: string;
  keysMigrated: number;
  cachesCleared: string[];
}

export function isObsoleteAppShellCacheName(name: string): boolean {
  return OBSOLETE_CACHE_PREFIXES.some((prefix) => name.startsWith(prefix));
}

export function markVeenemVersionSynced(version: string, buildId?: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem("veenem_app_version", version);
    if (buildId) {
      localStorage.setItem("veenem_build_id", buildId);
    }
    localStorage.setItem("veenem_last_synced_at", new Date().toISOString());
  } catch {}
}

/**
 * Exécute la migration automatique des données locales sans aucune suppression
 * des données personnelles, conversations, comptes, abonnements ou clés locales.
 */
export async function runVeenemMigration(): Promise<MigrationResult> {
  if (typeof window === "undefined") {
    return {
      migrated: false,
      toVersion: VEENEM_APP_VERSION,
      keysMigrated: 0,
      cachesCleared: [],
    };
  }

  const currentVersion = localStorage.getItem("veenem_app_version");
  const legacyVersion =
    localStorage.getItem("bloc_mind_fast_version") ||
    localStorage.getItem("bmf_version") ||
    localStorage.getItem("medo_version") ||
    localStorage.getItem("bmt26_version");

  let keysMigrated = 0;
  let didMigrate = false;

  try {
    // 1. Migration des identifiants et profils
    const legacyUserId =
      localStorage.getItem("bmf_user_id") ||
      localStorage.getItem("blocmindfast_user_id") ||
      localStorage.getItem("medo_user_id");

    if (legacyUserId && !localStorage.getItem("bmt26_user_id")) {
      localStorage.setItem("bmt26_user_id", legacyUserId);
      localStorage.setItem("veenem_user_id", legacyUserId);
      keysMigrated++;
      didMigrate = true;
    }

    const legacyProfile =
      localStorage.getItem("bmf_user_profile") ||
      localStorage.getItem("blocmindfast_profile");
    if (legacyProfile && !localStorage.getItem("bmt26_user_profile")) {
      localStorage.setItem("bmt26_user_profile", legacyProfile);
      keysMigrated++;
      didMigrate = true;
    }

    // 2. Migration des historiques de conversation vers VEENEM
    const legacyChat =
      localStorage.getItem("bmt26_offline_chat") ||
      localStorage.getItem("bmf_chat_history") ||
      localStorage.getItem("medo_chat_history");

    if (legacyChat) {
      const existingVeenemChat = localStorage.getItem("bmt26_offline_chat_veenem");
      if (!existingVeenemChat) {
        localStorage.setItem("bmt26_offline_chat_veenem", legacyChat);
        keysMigrated++;
        didMigrate = true;
      }
    }

    // 3. Migration du thème et des préférences audio
    const legacyTheme = localStorage.getItem("bmf_theme") || localStorage.getItem("medo_theme");
    if (legacyTheme && !localStorage.getItem("bmt26_theme")) {
      localStorage.setItem("bmt26_theme", legacyTheme);
      keysMigrated++;
    }

    const legacySound = localStorage.getItem("bmf_alert_sound");
    if (legacySound !== null && localStorage.getItem("bmt26_alert_sound") === null) {
      localStorage.setItem("bmt26_alert_sound", legacySound);
      keysMigrated++;
    }

    // 4. Migration des souscriptions et abonnements
    const legacySub =
      localStorage.getItem("bmf_subscription") ||
      localStorage.getItem("medo_subscription");
    if (legacySub && !localStorage.getItem("bmt26_subscription")) {
      localStorage.setItem("bmt26_subscription", legacySub);
      localStorage.setItem("veenem_subscription", legacySub);
      keysMigrated++;
      didMigrate = true;
    }
  } catch (err) {
    console.warn("[Veenem Migration] Remarque migration localStorage:", err);
  }

  // 5. Nettoyage sélectif des anciens caches obsolètes (Workbox / veenem-cache-v1..v3 / bmt-cache-*)
  // Sans JAMAIS toucher à localStorage, IndexedDB, Firebase Auth ni aux données utilisateur.
  const cachesCleared: string[] = [];
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const allKeys = await caches.keys();
      for (const key of allKeys) {
        if (isObsoleteAppShellCacheName(key)) {
          await caches.delete(key);
          cachesCleared.push(key);
          didMigrate = true;
        }
      }
    } catch (err) {
      console.warn("[Veenem Migration] Remarque nettoyage caches:", err);
    }
  }

  // 6. Vérification proactive du Service Worker sans boucle
  if (typeof window !== "undefined" && "serviceWorker" in navigator) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      for (const reg of registrations) {
        reg.update().catch(() => {});
      }
    } catch (err) {
      console.warn("[Veenem Migration] Remarque actualisation Service Worker:", err);
    }
  }

  // 7. Initialisation propre pour les nouveaux utilisateurs ;
  // Pour les anciens utilisateurs, on conserve l'ancienne version enregistrée jusqu'à la
  // confirmation du contrôle /api/updates/status afin d'afficher la notification de mise à jour.
  const hasAnyVersion = Boolean(currentVersion && /^\d+\.\d+\.\d+/.test(currentVersion));
  const isFirstTimeOfficial = !hasAnyVersion;
  if (isFirstTimeOfficial) {
    markVeenemVersionSynced(VEENEM_APP_VERSION, VEENEM_BUILD_ID);
    localStorage.setItem("veenem_migration_completed_at", new Date().toISOString());
  } else if (didMigrate) {
    localStorage.setItem("veenem_migration_completed_at", new Date().toISOString());
  }

  return {
    migrated: didMigrate || isFirstTimeOfficial,
    fromVersion: legacyVersion || currentVersion || undefined,
    toVersion: VEENEM_APP_VERSION,
    keysMigrated,
    cachesCleared,
  };
}

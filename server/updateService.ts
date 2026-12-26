import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  getDatabase,
  flushDatabaseNow,
  createUserNotification,
  notificationEvents,
  recordAdminAuditLog,
  type AdminSession,
  type StoredAppUser,
  type UserSubscription,
  type VeenemReleaseIntegrity,
  type VeenemReleaseRecord,
  type VeenemClientVersionRecord,
  type VeenemUpdateType,
} from "./db.ts";
import { getCanonicalAppUrl, PRIMARY_ANDROID_PACKAGE_ID } from "./publicUrl.ts";

interface OfficialVersionFile {
  version: string;
  displayVersion: string;
  channel: string;
  releaseId: string;
  releaseDate: string;
  publishedAt: string;
  title: string;
  summary: string;
  novelties: string[];
  fixes: string[];
  enabledFeatures: string[];
}

function loadOfficialVersionFile(): OfficialVersionFile {
  const cwd = process.cwd();
  const filePath = path.join(cwd, "shared", "officialVersion.json");
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw) as OfficialVersionFile;
  } catch {
    return {
      version: "2.7.0-veenem",
      displayVersion: "2.7.0",
      channel: "stable",
      releaseId: "rel_2_7_0_sync",
      releaseDate: "2026-12-19",
      publishedAt: "2026-12-19T14:00:00.000Z",
      title: "VEENEM v2.7 — Synchronisation Officielle & BDI",
      summary: "Version officielle unifiée pour tous les utilisateurs.",
      novelties: [],
      fixes: [],
      enabledFeatures: [],
    };
  }
}

export function getLiveBuildVersionInfo(): {
  version: string;
  displayVersion: string;
  buildId: string;
  channel: string;
  releaseId: string;
  releaseDate: string;
  publishedAt: string;
  title: string;
  summary: string;
  buildMode: "dist" | "vite-dev";
} {
  const cwd = process.cwd();
  const official = loadOfficialVersionFile();
  const distVersionPath = path.join(cwd, "dist", "version.json");
  const hasDist = fs.existsSync(path.join(cwd, "dist", "index.html"));

  if (hasDist && fs.existsSync(distVersionPath)) {
    try {
      const distJson = JSON.parse(fs.readFileSync(distVersionPath, "utf8"));
      return {
        version: distJson.version || official.version,
        displayVersion: distJson.displayVersion || official.displayVersion,
        buildId: distJson.buildId || `${official.displayVersion}-dist`,
        channel: distJson.channel || official.channel,
        releaseId: distJson.releaseId || official.releaseId,
        releaseDate: distJson.releaseDate || official.releaseDate,
        publishedAt: distJson.publishedAt || official.publishedAt,
        title: distJson.title || official.title,
        summary: distJson.summary || official.summary,
        buildMode: "dist",
      };
    } catch {}
  }

  return {
    version: official.version,
    displayVersion: official.displayVersion,
    buildId: `${official.displayVersion}-dev`,
    channel: official.channel,
    releaseId: official.releaseId,
    releaseDate: official.releaseDate,
    publishedAt: official.publishedAt,
    title: official.title,
    summary: official.summary,
    buildMode: hasDist ? "dist" : "vite-dev",
  };
}

export const BASELINE_VEENEM_VERSION = loadOfficialVersionFile().version;

export const ALL_PRESERVED_VEENEM_SERVICES = [
  "home",
  "dashboard",
  "chat",
  "pure",
  "translation",
  "archives",
  "actualites",
  "aes_media",
  "derniere_minute",
  "alerts",
  "articles",
  "videos",
  "live",
  "podcasts",
  "tv",
  "calls",
  "messaging",
  "publications",
  "recherche_alertes",
  "image_ai",
  "download",
  "updates",
  "bdi",
];

export const VEENEM_FEATURE_CATALOG: Array<{
  id: string;
  label: string;
  description: string;
}> = [
  {
    id: "aes_media_watch",
    label: "Veille Médiatique AES 24/7",
    description: "Collecte et transcription des médias publics/privés du Burkina Faso, Mali et Niger.",
  },
  {
    id: "html5_video_player",
    label: "Lecteur Vidéo HTML5 Universel",
    description: "Lecture MP4, HLS et chaînes autorisées avec reprise automatique multi-appareils.",
  },
  {
    id: "veenem_studio_ai",
    label: "Veenem Studio IA",
    description: "Analyse, synthèse et fact-checking multi-modèles souverain.",
  },
  {
    id: "veenem_express",
    label: "Veenem Express",
    description: "Interface de discussion épurée et rapide.",
  },
  {
    id: "multilingual_translation",
    label: "Traduction Multilingue & Vocale (9 langues)",
    description: "Français, Mooré, Dioula, Fulfuldé, Baoulé, Anglais, Arabe, Chinois et Espagnol.",
  },
  {
    id: "live_direct",
    label: "Radio & Direct BMT26",
    description: "Flux radio, duplex invités et directs BlocMonde TV 26.",
  },
  {
    id: "podcasts_replays",
    label: "Podcasts & Replays",
    description: "Réécoute des émissions, journaux et synthèses audio BlocMonde TV 26.",
  },
  {
    id: "fact_check",
    label: "Traqueur d'Infox & Vérification",
    description: "Vérification factuelle multi-sources certifiées.",
  },
  {
    id: "push_alerts",
    label: "Alertes & Notifications Temps Réel",
    description: "Dépêches urgentes, Web Push et centre de notifications.",
  },
  {
    id: "offline_mode",
    label: "Consultation Hors-Ligne",
    description: "Conservation des conversations et actualités en cache local.",
  },
  {
    id: "image_studio",
    label: "Générateur d'Images VEENEM",
    description: "Création et retouche d'affiches et visuels rédactionnels.",
  },
  {
    id: "citizen_tv",
    label: "Signalement Citoyen TV",
    description: "Remontée vérifiée d'informations citoyennes.",
  },
  {
    id: "radar_detection",
    label: "Recherche & Objets Perdus",
    description: "Module d'alerte communautaire et recherche géolocalisée.",
  },
  {
    id: "bdi_public_suite",
    label: "BMT26 Defense Intelligence (BDI)",
    description: "Veille territoriale, cartographie résiliente 17 régions, alertes publiques et synthèse IA.",
  },
];

export interface VeenemUserEntitlements {
  userId: string;
  email?: string;
  role: string;
  isAdmin: boolean;
  isPrincipalAdmin: boolean;
  permissions: string[];
  country: string;
  subscriptionPlan?: string | null;
  subscriptionExpiresAt?: number | null;
  isUnlimited: boolean;
  enabledFeatures: string[];
  preservedServices: string[];
}

function parseSemverTuple(raw: string): [number, number, number, string] {
  const cleaned = String(raw || "0.0.0").trim().replace(/^v/i, "");
  const [core, pre = ""] = cleaned.split("-", 2);
  const parts = core.split(".").map((n) => {
    const num = parseInt(n, 10);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  });
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0, pre.toLowerCase()];
}

export function compareSemver(a: string, b: string): number {
  const [aMaj, aMin, aPat] = parseSemverTuple(a);
  const [bMaj, bMin, bPat] = parseSemverTuple(b);
  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPat !== bPat) return aPat > bPat ? 1 : -1;
  return 0;
}

export function isValidSemverString(v: string): boolean {
  const cleaned = String(v || "").trim().replace(/^v/i, "");
  return /^\d+\.\d+\.\d+(?:-[a-z0-9._-]+)?$/i.test(cleaned);
}

/**
 * Vérifie réellement les fichiers critiques et le build de l'application sur le disque serveur
 * (index.html, sw.js, manifest, server.ts, dist/* si compilé) et calcule une empreinte SHA-256.
 */
export async function verifyReleaseAssetsIntegrity(): Promise<VeenemReleaseIntegrity> {
  const cwd = process.cwd();
  const distIndexPath = path.join(cwd, "dist", "index.html");
  const hasDist = fs.existsSync(distIndexPath);

  const candidateFiles = [
    "index.html",
    "package.json",
    "shared/officialVersion.json",
    "public/sw.js",
    fs.existsSync(path.join(cwd, "public/manifest.webmanifest"))
      ? "public/manifest.webmanifest"
      : "public/manifest.json",
    ...(hasDist ? ["dist/index.html", "dist/sw.js"] : ["src/App.tsx", "src/main.tsx"]),
  ];

  const hash = crypto.createHash("sha256");
  const filesChecked: string[] = [];

  try {
    for (const relPath of candidateFiles) {
      const fullPath = path.join(cwd, relPath);
      if (!fs.existsSync(fullPath)) {
        return {
          checkedAt: new Date().toISOString(),
          verified: false,
          filesChecked,
          sha256ManifestHash: "",
          buildMode: hasDist ? "dist" : "vite-dev",
          error: `Fichier système requis introuvable : ${relPath}`,
        };
      }
      const buf = fs.readFileSync(fullPath);
      if (buf.length === 0) {
        return {
          checkedAt: new Date().toISOString(),
          verified: false,
          filesChecked,
          sha256ManifestHash: "",
          buildMode: hasDist ? "dist" : "vite-dev",
          error: `Fichier vide ou corrompu détecté : ${relPath}`,
        };
      }
      hash.update(relPath);
      hash.update(buf);
      filesChecked.push(relPath);
    }

    // Vérifier aussi les bundles JS/CSS si dist/assets existe
    const distAssetsDir = path.join(cwd, "dist", "assets");
    if (hasDist && fs.existsSync(distAssetsDir)) {
      const assetFiles = fs.readdirSync(distAssetsDir).slice(0, 40);
      for (const f of assetFiles) {
        const p = path.join(distAssetsDir, f);
        const stat = fs.statSync(p);
        if (stat.isFile() && stat.size > 0) {
          hash.update(`dist/assets/${f}:${stat.size}`);
          filesChecked.push(`dist/assets/${f}`);
        }
      }
    }

    const digest = hash.digest("hex");
    return {
      checkedAt: new Date().toISOString(),
      verified: true,
      filesChecked,
      sha256ManifestHash: digest,
      buildMode: hasDist ? "dist" : "vite-dev",
    };
  } catch (err: any) {
    return {
      checkedAt: new Date().toISOString(),
      verified: false,
      filesChecked,
      sha256ManifestHash: "",
      buildMode: hasDist ? "dist" : "vite-dev",
      error: err?.message || "Erreur lors de la vérification d'intégrité des fichiers.",
    };
  }
}

async function resolveStoredAccountContext(params: {
  userId?: string;
  email?: string;
  country?: string;
  isVerifiedAdminSession?: boolean;
}): Promise<{
  storedUser: StoredAppUser | null;
  activeSub: UserSubscription | null;
  effectiveRole: string;
  effectiveCountry: string;
  isAdmin: boolean;
  isPrincipalAdmin: boolean;
  permissions: string[];
}> {
  const db = await getDatabase();
  const cleanUserId = (params.userId || "").trim();
  const cleanEmail = (params.email || "").trim().toLowerCase();

  const storedUser: StoredAppUser | null =
    (db.data.users || []).find((u: StoredAppUser) => {
      if (u.status === "deleted") return false;
      if (cleanUserId && u.id === cleanUserId) return true;
      if (cleanEmail && u.email?.toLowerCase() === cleanEmail) return true;
      return false;
    }) || null;

  const nowMs = Date.now();
  const activeSub: UserSubscription | null =
    (db.data.userSubscriptions || []).find((s: UserSubscription) => {
      if (s.status !== "ACTIVE" || s.expiresAt <= nowMs) return false;
      if (cleanUserId && s.userId === cleanUserId) return true;
      if (cleanEmail && s.userEmail?.toLowerCase() === cleanEmail) return true;
      if (storedUser?.email && s.userEmail?.toLowerCase() === storedUser.email.toLowerCase()) return true;
      return false;
    }) || null;

  const isSuspended = storedUser?.status === "suspended";
  const rawRole = storedUser && !isSuspended ? storedUser.role : "public";
  const isAccountAdmin = Boolean(
    storedUser &&
      !isSuspended &&
      (storedUser.isPrincipalAdmin ||
        storedUser.role === "principal_admin" ||
        rawRole === "admin" ||
        rawRole === "moderator" ||
        storedUser.email?.toLowerCase() === "alasslcrking@gmail.com")
  );
  const isAccountPrincipal = Boolean(
    storedUser &&
      !isSuspended &&
      (storedUser.isPrincipalAdmin ||
        storedUser.role === "principal_admin" ||
        storedUser.email?.toLowerCase() === "alasslcrking@gmail.com")
  );

  // SÉCURITÉ STRICTE : Les privilèges administrateur ne sont JAMAIS exposés
  // sur la base d'un simple email/userId non authentifié fourni en query/body.
  const canRevealAdminRights = Boolean(params.isVerifiedAdminSession);
  const isAdmin = canRevealAdminRights && isAccountAdmin;
  const isPrincipalAdmin = canRevealAdminRights && isAccountPrincipal;

  const permissions: string[] = isAdmin
    ? Array.isArray(storedUser?.permissions)
      ? [...storedUser!.permissions]
      : []
    : [];

  const rawRoleStr: string = rawRole;
  const publicSafeRole =
    rawRoleStr === "admin" ||
    rawRoleStr === "principal_admin" ||
    rawRoleStr === "moderator" ||
    rawRoleStr === "supervisor"
      ? canRevealAdminRights
        ? rawRoleStr
        : "public"
      : rawRoleStr || "public";

  const effectiveRole = isAdmin
    ? rawRoleStr
    : activeSub
    ? publicSafeRole === "journalist"
      ? "journalist"
      : "subscriber"
    : publicSafeRole;

  const effectiveCountry =
    (params.country || "").trim() ||
    storedUser?.country?.trim() ||
    "Burkina Faso";

  return {
    storedUser,
    activeSub,
    effectiveRole,
    effectiveCountry,
    isAdmin,
    isPrincipalAdmin,
    permissions,
  };
}

export async function resolveUserEntitlementsAfterUpdate(params: {
  userId?: string;
  email?: string;
  country?: string;
  isVerifiedAdminSession?: boolean;
}): Promise<VeenemUserEntitlements> {
  const db = await getDatabase();
  const ctx = await resolveStoredAccountContext(params);

  const activeRelease = getActivePublishedReleaseFromList(
    db.data.veenemReleases || [],
    db.data.veenemUpdatesConfig?.activeReleaseId
  );
  const baseFeatures = VEENEM_FEATURE_CATALOG.map((f) => f.id);
  const releaseFeatures = Array.isArray(activeRelease?.enabledFeatures)
    ? activeRelease!.enabledFeatures
    : baseFeatures;

  const mergedFeatures = Array.from(new Set([...baseFeatures, ...releaseFeatures]));

  return {
    userId: ctx.storedUser?.id || params.userId || "anonymous_user",
    email: params.isVerifiedAdminSession ? ctx.storedUser?.email || params.email : undefined,
    role: ctx.effectiveRole,
    isAdmin: ctx.isAdmin,
    isPrincipalAdmin: ctx.isPrincipalAdmin,
    permissions: ctx.permissions,
    country: ctx.effectiveCountry,
    subscriptionPlan: ctx.activeSub?.planName || null,
    subscriptionExpiresAt: ctx.activeSub?.expiresAt || null,
    isUnlimited: Boolean(ctx.activeSub || ctx.isAdmin),
    enabledFeatures: mergedFeatures,
    preservedServices: [...ALL_PRESERVED_VEENEM_SERVICES],
  };
}

export async function getPublicOfficialVersionInfo() {
  const db = await getDatabase();
  const live = getLiveBuildVersionInfo();
  const official = loadOfficialVersionFile();
  const activeRelease = getActivePublishedReleaseFromList(
    db.data.veenemReleases || [],
    db.data.veenemUpdatesConfig?.activeReleaseId
  );
  const integrity = await verifyReleaseAssetsIntegrity();
  const resolvedVersion = activeRelease?.version || live.version;

  return {
    success: true,
    version: resolvedVersion,
    displayVersion: resolvedVersion.replace(/-veenem$/i, "").replace(/^v/i, ""),
    buildId: live.buildId,
    channel: live.channel || "stable",
    releaseId: activeRelease?.id || live.releaseId,
    releaseDate: live.releaseDate,
    publishedAt: activeRelease?.publishedAt || live.publishedAt,
    title: activeRelease?.title || official.title,
    summary: activeRelease?.summary || official.summary,
    novelties: activeRelease?.novelties || official.novelties,
    fixes: activeRelease?.fixes || official.fixes,
    buildMode: integrity.buildMode,
    serverIntegrityVerified: integrity.verified,
    sha256ManifestHash: integrity.sha256ManifestHash,
    checkedAt: new Date().toISOString(),
  };
}

export function doesReleaseTargetUser(
  release: VeenemReleaseRecord,
  userCtx: {
    userId?: string;
    email?: string;
    effectiveRole: string;
    rawRole: string;
    hasActiveSub: boolean;
    effectiveCountry: string;
  }
): boolean {
  // 1. Ciblage par comptes/IDs/emails spécifiques
  if (Array.isArray(release.targetUserIds) && release.targetUserIds.length > 0) {
    const cleanTargets = release.targetUserIds.map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (cleanTargets.length > 0) {
      const uidMatch = userCtx.userId && cleanTargets.includes(userCtx.userId.toLowerCase());
      const emailMatch = userCtx.email && cleanTargets.includes(userCtx.email.toLowerCase());
      if (!uidMatch && !emailMatch) {
        return false;
      }
    }
  }

  // 2. Ciblage par rôles / abonnements
  if (Array.isArray(release.targetRoles) && release.targetRoles.length > 0 && !release.targetRoles.includes("all")) {
    const normalizedRoles = release.targetRoles.map((r) => r.trim().toLowerCase());
    const roleMatch =
      normalizedRoles.includes(userCtx.effectiveRole.toLowerCase()) ||
      normalizedRoles.includes(userCtx.rawRole.toLowerCase()) ||
      (userCtx.hasActiveSub && normalizedRoles.includes("subscriber")) ||
      (userCtx.rawRole === "principal_admin" && normalizedRoles.includes("admin"));
    if (!roleMatch) return false;
  }

  // 3. Ciblage par pays
  if (Array.isArray(release.targetCountries) && release.targetCountries.length > 0 && !release.targetCountries.includes("all")) {
    const normalizedCountries = release.targetCountries.map((c) => c.trim().toLowerCase());
    const countryMatch = normalizedCountries.includes(userCtx.effectiveCountry.trim().toLowerCase());
    if (!countryMatch) return false;
  }

  return true;
}

function getActivePublishedReleaseFromList(
  releases: VeenemReleaseRecord[],
  activeReleaseId?: string
): VeenemReleaseRecord | null {
  if (activeReleaseId) {
    const exact = releases.find((r) => r.id === activeReleaseId && r.status === "published");
    if (exact) return exact;
  }
  const published = releases
    .filter((r) => r.status === "published")
    .sort((a, b) => compareSemver(b.version, a.version));
  return published[0] || null;
}

export async function getUpdateStatusForClient(params: {
  clientId?: string;
  currentVersion?: string;
  buildId?: string;
  userId?: string;
  email?: string;
  country?: string;
  platform?: string;
  isVerifiedAdminSession?: boolean;
}) {
  const db = await getDatabase();
  const live = getLiveBuildVersionInfo();
  const releases = db.data.veenemReleases || [];
  const activeRelease = getActivePublishedReleaseFromList(
    releases,
    db.data.veenemUpdatesConfig?.activeReleaseId
  );

  const clientVersion = (params.currentVersion || BASELINE_VEENEM_VERSION).trim();
  const clientBuildId = (params.buildId || "").trim() || undefined;
  const activeVersion =
    activeRelease?.version || db.data.veenemUpdatesConfig?.activeVersion || live.version;

  const accountCtx = await resolveStoredAccountContext({
    userId: params.userId,
    email: params.email,
    country: params.country,
    isVerifiedAdminSession: params.isVerifiedAdminSession,
  });

  const entitlements = await resolveUserEntitlementsAfterUpdate({
    userId: params.userId,
    email: params.email,
    country: params.country,
    isVerifiedAdminSession: params.isVerifiedAdminSession,
  });

  // Vérifier si une mise à jour (version ou buildId) est applicable à cet utilisateur
  let updateAvailable = false;
  let isRollbackUpdate = false;
  let updateReason: "new_version" | "new_build" | "rollback" | "up_to_date" = "up_to_date";
  let releaseForUser: VeenemReleaseRecord | null = null;

  if (activeRelease && activeRelease.integrityCheck?.verified) {
    const targeted = doesReleaseTargetUser(activeRelease, {
      userId: accountCtx.storedUser?.id || params.userId,
      email: accountCtx.storedUser?.email || params.email,
      effectiveRole: accountCtx.effectiveRole,
      rawRole: accountCtx.storedUser?.role || "public",
      hasActiveSub: Boolean(accountCtx.activeSub),
      effectiveCountry: accountCtx.effectiveCountry,
    });

    if (targeted) {
      const cmp = compareSemver(activeRelease.version, clientVersion);
      if (cmp > 0) {
        updateAvailable = true;
        updateReason = "new_version";
        releaseForUser = activeRelease;
      } else if (cmp === 0 && clientBuildId && live.buildId && clientBuildId !== live.buildId) {
        // Même version sémantique mais nouveau build de production publié
        const bothProd = !clientBuildId.endsWith("-dev") && !live.buildId.endsWith("-dev");
        if (bothProd) {
          updateAvailable = true;
          updateReason = "new_build";
          releaseForUser = activeRelease;
        }
      } else if (cmp < 0) {
        const isRolledBackVersionOnClient = releases.some(
          (r: VeenemReleaseRecord) =>
            r.status === "rolled_back" && compareSemver(r.version, clientVersion) === 0
        );
        if (isRolledBackVersionOnClient) {
          updateAvailable = true;
          isRollbackUpdate = true;
          updateReason = "rollback";
          releaseForUser = activeRelease;
        }
      }
    }
  }

  // Enregistrer l'état réel de ce terminal dans veenemClientVersions (si clientId fourni)
  const cleanClientId = (params.clientId || "").trim();
  if (cleanClientId) {
    if (!db.data.veenemClientVersions) db.data.veenemClientVersions = [];
    const existingIdx = db.data.veenemClientVersions.findIndex(
      (c: VeenemClientVersionRecord) => c.clientId === cleanClientId
    );
    const nowIso = new Date().toISOString();
    const record: VeenemClientVersionRecord = {
      clientId: cleanClientId,
      userId:
        accountCtx.storedUser?.id ||
        (params.userId && params.userId !== "anonymous_user" ? params.userId : undefined),
      email: params.isVerifiedAdminSession ? accountCtx.storedUser?.email || params.email : undefined,
      displayName: accountCtx.storedUser?.displayName || (params.userId ? "Utilisateur VEENEM" : "Visiteur"),
      role: accountCtx.effectiveRole,
      country: accountCtx.effectiveCountry,
      currentVersion: clientVersion,
      lastAppliedReleaseId:
        existingIdx >= 0 ? db.data.veenemClientVersions[existingIdx].lastAppliedReleaseId : undefined,
      platform: (params.platform || "web").slice(0, 60),
      status: updateAvailable ? "outdated" : "up_to_date",
      lastSeenAt: nowIso,
      lastUpdatedAt:
        existingIdx >= 0 ? db.data.veenemClientVersions[existingIdx].lastUpdatedAt : undefined,
    };
    if (existingIdx >= 0) {
      db.data.veenemClientVersions[existingIdx] = record;
    } else {
      db.data.veenemClientVersions.unshift(record);
      if (db.data.veenemClientVersions.length > 500) {
        db.data.veenemClientVersions = db.data.veenemClientVersions.slice(0, 500);
      }
    }
    await db.write();
  }

  const canonicalUrl = getCanonicalAppUrl();
  const distConfig = db.data.distributionConfig;

  const history = releases
    .filter((r: VeenemReleaseRecord) => r.status === "published" || r.status === "rolled_back")
    .sort(
      (a: VeenemReleaseRecord, b: VeenemReleaseRecord) =>
        new Date(b.publishedAt || b.createdAt).getTime() -
        new Date(a.publishedAt || a.createdAt).getTime()
    )
    .slice(0, 12)
    .map(sanitizePublicRelease);

  return {
    success: true,
    currentRunningVersion: activeVersion,
    displayVersion: activeVersion.replace(/-veenem$/i, "").replace(/^v/i, ""),
    buildId: live.buildId,
    channel: live.channel || "stable",
    releaseDate: live.releaseDate,
    publishedAt: activeRelease?.publishedAt || live.publishedAt,
    clientVersion,
    clientBuildId,
    updateAvailable,
    updateReason,
    isRollbackUpdate,
    latestRelease: releaseForUser ? sanitizePublicRelease(releaseForUser) : null,
    entitlements,
    releaseHistory: history,
    storeGuidance: {
      isStoreContainerPossible: true,
      androidPackageId: distConfig?.android?.package_id || PRIMARY_ANDROID_PACKAGE_ID,
      googlePlayUrl: distConfig?.google_play?.url || "",
      pwaUrl: distConfig?.pwa?.url || canonicalUrl,
      webUrl: distConfig?.web?.url || canonicalUrl,
    },
    serverIntegrityVerified: Boolean(activeRelease?.integrityCheck?.verified ?? true),
    checkedAt: new Date().toISOString(),
  };
}

function sanitizePublicRelease(rel: VeenemReleaseRecord): VeenemReleaseRecord {
  const { appliedClientIds: _a, notifiedUserIds: _n, ...pub } = rel;
  return pub;
}

export async function getReleasePackageForInstall(releaseId: string) {
  const db = await getDatabase();
  const live = getLiveBuildVersionInfo();
  const rel = (db.data.veenemReleases || []).find((r: VeenemReleaseRecord) => r.id === releaseId);
  if (!rel || rel.status !== "published") {
    throw new Error("Cette version de mise à jour n'est plus disponible au téléchargement.");
  }

  const integrity = await verifyReleaseAssetsIntegrity();
  if (!integrity.verified) {
    throw new Error(integrity.error || "Vérification d'intégrité serveur échouée avant installation.");
  }

  rel.integrityCheck = integrity;
  rel.updatedAt = new Date().toISOString();
  await db.write();

  return {
    success: true,
    buildId: live.buildId,
    release: sanitizePublicRelease(rel),
    integrity,
    assetsToPrefetch: ["/", "/version.json", "/manifest.webmanifest", "/sw.js"],
  };
}

export async function recordClientUpdateResult(params: {
  clientId: string;
  releaseId?: string;
  userId?: string;
  email?: string;
  country?: string;
  fromVersion?: string;
  toVersion: string;
  platform?: string;
  status: "applied" | "failed";
  error?: string;
  isVerifiedAdminSession?: boolean;
}) {
  const db = await getDatabase();
  if (!db.data.veenemClientVersions) db.data.veenemClientVersions = [];
  if (!db.data.veenemReleases) db.data.veenemReleases = [];

  const cleanClientId = (params.clientId || `client_${Date.now()}`).trim();
  const nowIso = new Date().toISOString();

  const accountCtx = await resolveStoredAccountContext({
    userId: params.userId,
    email: params.email,
    country: params.country,
    isVerifiedAdminSession: params.isVerifiedAdminSession,
  });

  const targetRelease =
    (params.releaseId
      ? db.data.veenemReleases.find((r: VeenemReleaseRecord) => r.id === params.releaseId)
      : undefined) ||
    db.data.veenemReleases.find(
      (r: VeenemReleaseRecord) => r.version === params.toVersion && r.status === "published"
    );

  const existingIdx = db.data.veenemClientVersions.findIndex(
    (c: VeenemClientVersionRecord) => c.clientId === cleanClientId
  );

  const nextStatus: VeenemClientVersionRecord["status"] =
    params.status === "applied" ? "up_to_date" : "failed";

  const nextRecord: VeenemClientVersionRecord = {
    clientId: cleanClientId,
    userId: accountCtx.storedUser?.id || params.userId,
    email: params.isVerifiedAdminSession ? accountCtx.storedUser?.email || params.email : undefined,
    displayName: accountCtx.storedUser?.displayName || "Utilisateur VEENEM",
    role: accountCtx.effectiveRole,
    country: accountCtx.effectiveCountry,
    currentVersion:
      params.status === "applied"
        ? params.toVersion
        : params.fromVersion || BASELINE_VEENEM_VERSION,
    lastAppliedReleaseId:
      params.status === "applied" && targetRelease ? targetRelease.id : undefined,
    platform: (params.platform || "web").slice(0, 60),
    status: nextStatus,
    lastSeenAt: nowIso,
    lastUpdatedAt: params.status === "applied" ? nowIso : undefined,
    lastError: params.status === "failed" ? params.error : undefined,
  };

  if (existingIdx >= 0) {
    db.data.veenemClientVersions[existingIdx] = nextRecord;
  } else {
    db.data.veenemClientVersions.unshift(nextRecord);
  }

  if (params.status === "applied" && targetRelease) {
    if (!Array.isArray(targetRelease.appliedClientIds)) {
      targetRelease.appliedClientIds = [];
    }
    if (!targetRelease.appliedClientIds.includes(cleanClientId)) {
      targetRelease.appliedClientIds.push(cleanClientId);
      targetRelease.appliedUsersCount = targetRelease.appliedClientIds.length;
    }
    targetRelease.updatedAt = nowIso;
  }

  await db.write();

  const entitlements = await resolveUserEntitlementsAfterUpdate({
    userId: params.userId,
    email: params.email,
    country: params.country,
    isVerifiedAdminSession: params.isVerifiedAdminSession,
  });

  return {
    success: true,
    clientRecord: nextRecord,
    entitlements,
    appliedVersion: nextRecord.currentVersion,
  };
}

async function dispatchReleaseNotifications(release: VeenemReleaseRecord): Promise<number> {
  const db = await getDatabase();
  const users: StoredAppUser[] = (db.data.users || []).filter(
    (u: StoredAppUser) => u.status === "active"
  );
  const subs: UserSubscription[] = db.data.userSubscriptions || [];
  const clients: VeenemClientVersionRecord[] = db.data.veenemClientVersions || [];
  const nowMs = Date.now();

  const matchedAccountKeys = new Set<string>();

  for (const u of users) {
    const hasSub = subs.some(
      (s) =>
        (s.userId === u.id || s.userEmail?.toLowerCase() === u.email.toLowerCase()) &&
        s.status === "ACTIVE" &&
        s.expiresAt > nowMs
    );
    const effectiveRole =
      u.role === "admin" || u.role === "principal_admin" || u.role === "moderator"
        ? u.role
        : hasSub
        ? "subscriber"
        : u.role || "public";

    const ok = doesReleaseTargetUser(release, {
      userId: u.id,
      email: u.email,
      effectiveRole,
      rawRole: u.role || "public",
      hasActiveSub: hasSub,
      effectiveCountry: u.country || "Burkina Faso",
    });
    if (ok) {
      matchedAccountKeys.add(`user:${u.id}`);
    }
  }

  for (const c of clients) {
    const ok = doesReleaseTargetUser(release, {
      userId: c.userId || c.clientId,
      email: c.email,
      effectiveRole: c.role || "public",
      rawRole: c.role || "public",
      hasActiveSub: c.role === "subscriber",
      effectiveCountry: c.country || "Burkina Faso",
    });
    if (ok) {
      matchedAccountKeys.add(c.userId ? `user:${c.userId}` : `client:${c.clientId}`);
    }
  }

  const typeBadge =
    release.type === "security"
      ? "SÉCURITÉ"
      : release.type === "important"
      ? "MISE À JOUR IMPORTANTE"
      : "NOUVELLE VERSION";

  const shortNovelties = release.novelties.slice(0, 2).join(" • ");
  const messageBody = shortNovelties
    ? `${release.summary} Nouveautés : ${shortNovelties}.`
    : release.summary;

  await createUserNotification({
    userId: "global",
    type: "system",
    title: `🚀 Mise à jour VEENEM v${release.version} disponible`,
    message: messageBody,
    priority:
      release.mandatory || release.type === "security" || release.type === "important"
        ? "urgente"
        : "normale",
    targetView: "updates",
    targetId: `update_${release.id}`,
    sourceName: "Système Officiel de Mise à Jour VEENEM",
    verificationBadge: typeBadge,
    targetAudience: {
      roles: release.targetRoles,
      countries: release.targetCountries,
      userIds: release.targetUserIds,
    },
  });

  // Notifier aussi les flux SSE connectés
  notificationEvents.emit("updated", { userId: "global" });

  // Compter les utilisateurs/terminaux concernés (minimum 1 si diffusion générale)
  const notifiedCount =
    matchedAccountKeys.size > 0
      ? matchedAccountKeys.size
      : release.targetRoles.includes("all")
      ? Math.max(1, users.length)
      : 0;

  return notifiedCount;
}

export async function publishOrScheduleUpdateRelease(
  input: {
    version: string;
    type?: VeenemUpdateType;
    mandatory?: boolean;
    title: string;
    summary: string;
    novelties?: string[];
    fixes?: string[];
    targetRoles?: string[];
    targetUserIds?: string[];
    targetCountries?: string[];
    enabledFeatures?: string[];
    scheduledFor?: string;
    sendNotifications?: boolean;
  },
  adminSession: AdminSession
) {
  const version = (input.version || "").trim().replace(/^v/i, "");
  if (!isValidSemverString(version)) {
    throw new Error("Numéro de version invalide (format attendu : X.Y.Z, ex: 2.7.0).");
  }
  if (!input.title?.trim() || !input.summary?.trim()) {
    throw new Error("Le titre et le résumé de la mise à jour sont obligatoires.");
  }

  const db = await getDatabase();
  if (!db.data.veenemReleases) db.data.veenemReleases = [];

  const duplicateVersion = db.data.veenemReleases.some(
    (r: VeenemReleaseRecord) =>
      r.version.toLowerCase() === version.toLowerCase() && r.status !== "rolled_back"
  );
  if (duplicateVersion) {
    throw new Error(`La version ${version} existe déjà dans le registre.`);
  }

  // Vérification réelle d'intégrité AVANT toute publication
  const integrity = await verifyReleaseAssetsIntegrity();
  if (!integrity.verified) {
    throw new Error(integrity.error || "Impossible de publier : échec de vérification d'intégrité des fichiers.");
  }

  const currentActive = getActivePublishedReleaseFromList(
    db.data.veenemReleases,
    db.data.veenemUpdatesConfig?.activeReleaseId
  );

  const nowIso = new Date().toISOString();
  const scheduledTs = input.scheduledFor ? Date.parse(input.scheduledFor) : NaN;
  const isScheduledFuture = Number.isFinite(scheduledTs) && scheduledTs > Date.now() + 5000;

  const novelties = (input.novelties || []).map((x) => x.trim()).filter(Boolean);
  const fixes = (input.fixes || []).map((x) => x.trim()).filter(Boolean);
  const targetRoles =
    Array.isArray(input.targetRoles) && input.targetRoles.length > 0
      ? input.targetRoles
      : ["all"];
  const targetCountries =
    Array.isArray(input.targetCountries) && input.targetCountries.length > 0
      ? input.targetCountries
      : ["all"];
  const targetUserIds = (input.targetUserIds || []).map((x) => x.trim()).filter(Boolean);
  const enabledFeatures =
    Array.isArray(input.enabledFeatures) && input.enabledFeatures.length > 0
      ? input.enabledFeatures
      : VEENEM_FEATURE_CATALOG.map((f) => f.id);

  const release: VeenemReleaseRecord = {
    id: `rel_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    version,
    previousVersion: currentActive?.version || BASELINE_VEENEM_VERSION,
    type: input.type || "normal",
    mandatory: Boolean(input.mandatory),
    title: input.title.trim(),
    summary: input.summary.trim(),
    novelties: novelties.length > 0 ? novelties : ["Améliorations générales de stabilité et de réactivité."],
    fixes,
    targetRoles,
    targetUserIds,
    targetCountries,
    enabledFeatures,
    integrityCheck: integrity,
    status: isScheduledFuture ? "scheduled" : "published",
    scheduledFor: isScheduledFuture ? new Date(scheduledTs).toISOString() : undefined,
    publishedAt: isScheduledFuture ? undefined : nowIso,
    publishedBy: adminSession.userEmail || adminSession.userName || "Admin Principal",
    notifiedUsersCount: 0,
    appliedUsersCount: 0,
    appliedClientIds: [],
    notifiedUserIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  db.data.veenemReleases.unshift(release);

  if (!isScheduledFuture) {
    await activatePublishedReleaseInDb(release, input.sendNotifications !== false);
  } else {
    await db.write();
  }

  await recordAdminAuditLog({
    adminId: adminSession.userId,
    adminEmail: adminSession.userEmail,
    action: isScheduledFuture ? "schedule_veenem_update" : "publish_veenem_update",
    target: `v${release.version}`,
    details: `${isScheduledFuture ? "Programmation" : "Publication"} de la mise à jour v${release.version} (${release.type}, obligatoire=${release.mandatory})`,
    result: "success",
  });

  await flushDatabaseNow();
  return sanitizePublicRelease(release);
}

async function activatePublishedReleaseInDb(
  release: VeenemReleaseRecord,
  sendNotifications = true
): Promise<void> {
  const db = await getDatabase();
  const prevActiveId = db.data.veenemUpdatesConfig?.activeReleaseId;
  const nowIso = new Date().toISOString();

  release.status = "published";
  release.publishedAt = release.publishedAt || nowIso;
  release.updatedAt = nowIso;

  db.data.veenemUpdatesConfig = {
    activeVersion: release.version,
    activeReleaseId: release.id,
    previousReleaseId:
      prevActiveId && prevActiveId !== release.id
        ? prevActiveId
        : db.data.veenemUpdatesConfig?.previousReleaseId,
    lastCheckedIntegrityAt: release.integrityCheck.checkedAt,
    updatedAt: nowIso,
  };

  // Synchroniser les versions Web/PWA/Android dans distributionConfig sans modifier les URLs
  if (db.data.distributionConfig) {
    for (const k of ["web", "pwa", "android"] as const) {
      if (db.data.distributionConfig[k]) {
        db.data.distributionConfig[k].version = release.version;
        db.data.distributionConfig[k].updated_at = nowIso;
      }
    }
  }

  // Mettre à jour le statut des terminaux précédents devenus obsolètes pour cette cible
  if (Array.isArray(db.data.veenemClientVersions)) {
    for (const client of db.data.veenemClientVersions) {
      if (compareSemver(release.version, client.currentVersion) > 0) {
        client.status = "outdated";
      }
    }
  }

  await db.write();

  if (sendNotifications) {
    const count = await dispatchReleaseNotifications(release);
    release.notifiedUsersCount = count;
    release.updatedAt = new Date().toISOString();
    await db.write();
  }
}

export async function rollbackToPreviousRelease(
  releaseId: string,
  adminSession: AdminSession
) {
  const db = await getDatabase();
  const releases: VeenemReleaseRecord[] = db.data.veenemReleases || [];

  const currentIdx = releases.findIndex((r) => r.id === releaseId);
  if (currentIdx === -1) {
    throw new Error("Version introuvable pour le retour arrière.");
  }
  const currentRel = releases[currentIdx];

  // Trouver la version antérieure valide (soit previousReleaseId, soit par previousVersion)
  const previousRelease =
    releases.find(
      (r) =>
        r.id !== currentRel.id &&
        r.status !== "scheduled" &&
        ((db.data.veenemUpdatesConfig?.previousReleaseId &&
          r.id === db.data.veenemUpdatesConfig.previousReleaseId) ||
          (currentRel.previousVersion && r.version === currentRel.previousVersion))
    ) ||
    releases.find((r) => r.id !== currentRel.id && r.status === "published");

  if (!previousRelease) {
    throw new Error("Aucune version précédente valide n'est disponible pour effectuer un retour arrière.");
  }

  const integrity = await verifyReleaseAssetsIntegrity();
  if (!integrity.verified) {
    throw new Error(integrity.error || "Vérification d'intégrité impossible avant rollback.");
  }

  const nowIso = new Date().toISOString();
  currentRel.status = "rolled_back";
  currentRel.rolledBackAt = nowIso;
  currentRel.rolledBackBy = adminSession.userEmail || adminSession.userName;
  currentRel.updatedAt = nowIso;

  previousRelease.status = "published";
  previousRelease.integrityCheck = integrity;
  previousRelease.updatedAt = nowIso;

  db.data.veenemUpdatesConfig = {
    activeVersion: previousRelease.version,
    activeReleaseId: previousRelease.id,
    previousReleaseId: undefined,
    lastCheckedIntegrityAt: integrity.checkedAt,
    updatedAt: nowIso,
  };

  if (db.data.distributionConfig) {
    for (const k of ["web", "pwa", "android"] as const) {
      if (db.data.distributionConfig[k]) {
        db.data.distributionConfig[k].version = previousRelease.version;
        db.data.distributionConfig[k].updated_at = nowIso;
      }
    }
  }

  await db.write();
  notificationEvents.emit("updated", { userId: "global" });

  await recordAdminAuditLog({
    adminId: adminSession.userId,
    adminEmail: adminSession.userEmail,
    action: "rollback_veenem_update",
    target: `v${currentRel.version} -> v${previousRelease.version}`,
    details: `Retour arrière officiel vers v${previousRelease.version} (préservation complète des comptes et données)`,
    result: "success",
  });

  await flushDatabaseNow();

  return {
    success: true,
    rolledBackRelease: sanitizePublicRelease(currentRel),
    restoredRelease: sanitizePublicRelease(previousRelease),
  };
}

export async function getAdminUpdatesOverview() {
  const db = await getDatabase();
  const releases: VeenemReleaseRecord[] = db.data.veenemReleases || [];
  const clients: VeenemClientVersionRecord[] = db.data.veenemClientVersions || [];
  const activeRelease = getActivePublishedReleaseFromList(
    releases,
    db.data.veenemUpdatesConfig?.activeReleaseId
  );
  const activeVersion =
    activeRelease?.version || db.data.veenemUpdatesConfig?.activeVersion || BASELINE_VEENEM_VERSION;

  const outdatedClients = clients.filter(
    (c) => compareSemver(activeVersion, c.currentVersion) > 0 || c.status === "outdated"
  );
  const upToDateClients = clients.filter(
    (c) => compareSemver(activeVersion, c.currentVersion) <= 0 && c.status !== "outdated"
  );

  const integrity = await verifyReleaseAssetsIntegrity();

  const orderedReleases = [...releases]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .map(sanitizePublicRelease);

  const canRollback = Boolean(
    activeRelease &&
      releases.some(
        (r) =>
          r.id !== activeRelease.id &&
          r.status !== "scheduled" &&
          (r.version === activeRelease.previousVersion ||
            r.id === db.data.veenemUpdatesConfig?.previousReleaseId)
      )
  );

  return {
    success: true,
    activeVersion,
    activeReleaseId: activeRelease?.id || null,
    canRollback,
    integrity,
    featureCatalog: VEENEM_FEATURE_CATALOG,
    stats: {
      totalReleases: releases.length,
      publishedCount: releases.filter((r) => r.status === "published").length,
      scheduledCount: releases.filter((r) => r.status === "scheduled").length,
      activeNotifiedUsersCount: activeRelease?.notifiedUsersCount || 0,
      activeAppliedUsersCount: activeRelease?.appliedUsersCount || 0,
      trackedClientsCount: clients.length,
      upToDateClientsCount: upToDateClients.length,
      outdatedClientsCount: outdatedClients.length,
    },
    releases: orderedReleases,
    outdatedClients: outdatedClients.slice(0, 100),
    clientVersions: clients.slice(0, 100),
  };
}

let updateSchedulerInterval: NodeJS.Timeout | null = null;

export function startUpdateReleaseScheduler() {
  if (updateSchedulerInterval) return;

  const tick = async () => {
    try {
      const db = await getDatabase();
      const nowMs = Date.now();
      const due = (db.data.veenemReleases || []).filter(
        (r: VeenemReleaseRecord) =>
          r.status === "scheduled" &&
          r.scheduledFor &&
          Date.parse(r.scheduledFor) <= nowMs
      );
      if (due.length === 0) return;

      for (const rel of due) {
        const integrity = await verifyReleaseAssetsIntegrity();
        rel.integrityCheck = integrity;
        if (integrity.verified) {
          await activatePublishedReleaseInDb(rel, true);
          console.log(`[Veenem Updates] Version programmée v${rel.version} publiée automatiquement.`);
        }
      }
      await flushDatabaseNow();
    } catch (err) {
      console.warn("[Veenem Updates] Notice planificateur:", err);
    }
  };

  updateSchedulerInterval = setInterval(() => void tick(), 30000);
}

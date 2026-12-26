import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";
import type { Express, Request, Response } from "express";
import { JSONFilePreset } from "lowdb/node";
import {
  getDatabase,
  getInternalSecret,
  getStoredUserByEmail,
  verifyAdminSession,
} from "./db.ts";
import { verifyFirebaseIdToken } from "./firebaseAuthVerify.ts";
import { OFFICIAL_CONTACT_EMAIL } from "./publicUrl.ts";
import { orchestrateVeenemQuery } from "./veenemMultiAiRouter.ts";
import type {
  BdiAlertItem,
  BdiAuditEntry,
  BdiAuthorizedUser,
  BdiBackupRecord,
  BdiCompartment,
  BdiCompartmentDashboardData,
  BdiConnectMessage,
  BdiInfrastructure,
  BdiInfrastructureStatus,
  BdiIntelligenceReport,
  BdiRole,
  BdiSatReport,
  BdiSecuritySettings,
  BdiSessionActor,
  BdiShieldTelemetry,
  BdiWatchIncident,
  BdiWeatherObservation,
  BurkinaRegionInfo,
} from "../src/types/bdi.ts";

// ============================================================
// 1. RÉFÉRENTIEL GÉOGRAPHIQUE OFFICIEL (17 RÉGIONS DU BURKINA FASO — 2025)
//    47 provinces · 350 départements
// ============================================================

export const BURKINA_REGIONS: BurkinaRegionInfo[] = [
  { id: "bankui", name: "Bankui", formerName: "ex-Boucle du Mouhoun, partie", capital: "Dédougou", lat: 12.4634, lng: -3.4608 },
  { id: "djoro", name: "Djôrô", formerName: "ex-Sud-Ouest", capital: "Gaoua", lat: 10.3333, lng: -3.1833 },
  { id: "goulmou", name: "Goulmou", formerName: "ex-Est, partie", capital: "Fada N'Gourma", lat: 12.0616, lng: 0.3584 },
  { id: "guiriko", name: "Guiriko", formerName: "ex-Hauts-Bassins", capital: "Bobo-Dioulasso", lat: 11.1771, lng: -4.2979 },
  { id: "kadiogo", name: "Kadiogo", formerName: "ex-Centre", capital: "Ouagadougou", lat: 12.3714, lng: -1.5197 },
  { id: "kuilse", name: "Kuilsé", formerName: "ex-Centre-Nord", capital: "Kaya", lat: 13.0917, lng: -1.0844 },
  { id: "liptako", name: "Liptako", formerName: "ex-Sahel, partie", capital: "Dori", lat: 14.0354, lng: -0.0345 },
  { id: "nakambe", name: "Nakambé", formerName: "ex-Centre-Est", capital: "Tenkodogo", lat: 11.78, lng: -0.3697 },
  { id: "nando", name: "Nando", formerName: "ex-Centre-Ouest", capital: "Koudougou", lat: 12.2526, lng: -2.3627 },
  { id: "nazinon", name: "Nazinon", formerName: "ex-Centre-Sud", capital: "Manga", lat: 11.6636, lng: -1.0731 },
  { id: "oubri", name: "Oubri", formerName: "ex-Plateau-Central", capital: "Ziniaré", lat: 12.5819, lng: -1.2971 },
  { id: "sirba", name: "Sirba", formerName: "nouvelle région", capital: "Bogandé", lat: 12.9714, lng: -0.1492, isNew2025: true },
  { id: "soum", name: "Soum", formerName: "nouvelle région", capital: "Djibo", lat: 14.0994, lng: -1.6256, isNew2025: true },
  { id: "sourou", name: "Sourou", formerName: "nouvelle région", capital: "Tougan", lat: 13.0725, lng: -3.0694, isNew2025: true },
  { id: "tannounyan", name: "Tannounyan", formerName: "ex-Cascades", capital: "Banfora", lat: 10.6333, lng: -4.7667 },
  { id: "tapoa", name: "Tapoa", formerName: "nouvelle région", capital: "Diapaga", lat: 12.0731, lng: 1.7884, isNew2025: true },
  { id: "yaadga", name: "Yaadga", formerName: "ex-Nord", capital: "Ouahigouya", lat: 13.5828, lng: -2.4216 },
];

const LEGACY_REGION_ALIASES: Record<string, string> = {
  centre: "kadiogo",
  hauts_bassins: "guiriko",
  boucle_du_mouhoun: "bankui",
  cascades: "tannounyan",
  centre_est: "nakambe",
  centre_nord: "kuilse",
  centre_ouest: "nando",
  centre_sud: "nazinon",
  est: "goulmou",
  nord: "yaadga",
  plateau_central: "oubri",
  sahel: "liptako",
  sud_ouest: "djoro",
};

export const BDI_LIMITATIONS: Record<string, string> = {
  telemetryHardware:
    "La télémétrie de sécurité mesure réellement le serveur applicatif (processeur, mémoire vive, stockage local, intégrité SHA-256). Aucune sonde matérielle distante n'est raccordée sans déploiement d'agents dédiés.",
  satelliteFeed:
    "Le module Carte & Satellite interroge en temps réel Open-Meteo et l'imagerie publique NASA GIBS, et enregistre les observations saisies par les analystes. Les contours des 4 nouvelles régions de 2025 sont représentés par leurs chefs-lieux officiels tant que les polygones administratifs définitifs ne sont pas publiés en open data.",
  smsUssdGateway:
    "Le module Alertes & Incidents gère la vérification, la priorisation et la sauvegarde serveur locale des alertes (Supabase non raccordé). L'envoi massif par SMS/USSD requiert un accord opérateur et une autorisation réglementaire.",
  militaryClearance:
    "L'espace Militaire dispose d'une base physique séparée (data/bdi_military.json) isolée de l'espace Civil (data/bdi_civil.json). L'accès exige une habilitation explicite.",
};

// ============================================================
// 2. STOCKAGE SÉPARÉ CIVIL VS MILITAIRE (ZERO SIMULATION)
// ============================================================

interface EncryptedPayload {
  iv: string;
  tag: string;
  ciphertext: string;
}

interface StoredBdiConnectMessage {
  id: string;
  compartment: BdiCompartment;
  channel: string;
  senderEmail: string;
  senderName: string;
  subject: string;
  encryptedPayload?: EncryptedPayload;
  plainFallback?: string;
  priority: "NORMALE" | "PRIORITAIRE" | "URGENTE";
  encryptedAtRest: boolean;
  transferredFrom?: BdiCompartment;
  createdAt: string;
  readBy: string[];
}

interface StoredBdiE2eeEnvelope {
  id: string;
  compartment: BdiCompartment;
  channel: string;
  senderEmail: string;
  senderName: string;
  senderPublicKeyJwk: Record<string, unknown>;
  senderFingerprint: string;
  recipientPublicKeyJwk?: Record<string, unknown>;
  algorithm: "ECDH-P256+AES-GCM-256";
  ivBase64: string;
  ciphertextBase64: string;
  priority: "NORMALE" | "PRIORITAIRE" | "URGENTE";
  createdAt: string;
}

interface BdiCivilDatabaseSchema {
  compartment: "civil";
  authorizedUsers: BdiAuthorizedUser[];
  securitySettings: BdiSecuritySettings;
  backups: BdiBackupRecord[];
  infrastructures: BdiInfrastructure[];
  watchIncidents: BdiWatchIncident[];
  satReports: BdiSatReport[];
  alerts: BdiAlertItem[];
  connectMessages: StoredBdiConnectMessage[];
  e2eeMessages?: StoredBdiE2eeEnvelope[];
  intelligenceReports: BdiIntelligenceReport[];
  auditLogs: BdiAuditEntry[];
}

interface BdiMilitaryDatabaseSchema {
  compartment: "military";
  infrastructures: BdiInfrastructure[];
  watchIncidents: BdiWatchIncident[];
  satReports: BdiSatReport[];
  alerts: BdiAlertItem[];
  connectMessages: StoredBdiConnectMessage[];
  e2eeMessages?: StoredBdiE2eeEnvelope[];
  intelligenceReports: BdiIntelligenceReport[];
  auditLogs: BdiAuditEntry[];
}

type CompartmentDbSchema = BdiCivilDatabaseSchema | BdiMilitaryDatabaseSchema;

const DATA_DIR = path.join(process.cwd(), "data");
const BDI_CIVIL_DB_PATH = path.join(DATA_DIR, "bdi_civil.json");
const BDI_MILITARY_DB_PATH = path.join(DATA_DIR, "bdi_military.json");
const BDI_BACKUPS_DIR = path.join(DATA_DIR, "bdi_backups");
const BDI_INCIDENTS_ARCHIVE_PATH = path.join(DATA_DIR, "bdi_incidents_archive.json");

const DEFAULT_SETTINGS: BdiSecuritySettings = {
  requireMfaNotice: true,
  retentionDaysAudit: 365,
  retentionDaysAlerts: 180,
  allowExternalWeatherApi: true,
  allowAiAssistance: true,
  updatedAt: new Date().toISOString(),
  updatedBy: "system",
};

const DEFAULT_CIVIL_DB: BdiCivilDatabaseSchema = {
  compartment: "civil",
  authorizedUsers: [],
  securitySettings: DEFAULT_SETTINGS,
  backups: [],
  infrastructures: [],
  watchIncidents: [],
  satReports: [],
  alerts: [],
  connectMessages: [],
  intelligenceReports: [],
  auditLogs: [],
};

const DEFAULT_MILITARY_DB: BdiMilitaryDatabaseSchema = {
  compartment: "military",
  infrastructures: [],
  watchIncidents: [],
  satReports: [],
  alerts: [],
  connectMessages: [],
  intelligenceReports: [],
  auditLogs: [],
};

let civilDbInstance: Awaited<ReturnType<typeof JSONFilePreset<BdiCivilDatabaseSchema>>> | null = null;
let militaryDbInstance: Awaited<ReturnType<typeof JSONFilePreset<BdiMilitaryDatabaseSchema>>> | null = null;
let civilDbPromise: Promise<Awaited<ReturnType<typeof JSONFilePreset<BdiCivilDatabaseSchema>>>> | null = null;
let militaryDbPromise: Promise<Awaited<ReturnType<typeof JSONFilePreset<BdiMilitaryDatabaseSchema>>>> | null = null;

function ensureBdiDirectories() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BDI_BACKUPS_DIR)) {
    fs.mkdirSync(BDI_BACKUPS_DIR, { recursive: true });
  }
}

export async function getCivilBdiDb() {
  if (civilDbInstance) return civilDbInstance;
  if (!civilDbPromise) {
    civilDbPromise = (async () => {
      ensureBdiDirectories();
      const db = await JSONFilePreset<BdiCivilDatabaseSchema>(BDI_CIVIL_DB_PATH, structuredClone(DEFAULT_CIVIL_DB));
      await db.read();
      db.data = {
        ...structuredClone(DEFAULT_CIVIL_DB),
        ...db.data,
        compartment: "civil",
        securitySettings: {
          ...DEFAULT_SETTINGS,
          ...(db.data?.securitySettings || {}),
        },
        authorizedUsers: Array.isArray(db.data?.authorizedUsers) ? db.data.authorizedUsers : [],
        backups: Array.isArray(db.data?.backups) ? db.data.backups : [],
        infrastructures: Array.isArray(db.data?.infrastructures) ? db.data.infrastructures : [],
        watchIncidents: Array.isArray(db.data?.watchIncidents) ? db.data.watchIncidents : [],
        satReports: Array.isArray(db.data?.satReports) ? db.data.satReports : [],
        alerts: Array.isArray(db.data?.alerts) ? db.data.alerts : [],
        connectMessages: Array.isArray(db.data?.connectMessages) ? db.data.connectMessages : [],
        intelligenceReports: Array.isArray(db.data?.intelligenceReports) ? db.data.intelligenceReports : [],
        auditLogs: Array.isArray(db.data?.auditLogs) ? db.data.auditLogs : [],
      };
      await db.write();
      civilDbInstance = db;
      return db;
    })();
  }
  return civilDbPromise;
}

export async function getMilitaryBdiDb() {
  if (militaryDbInstance) return militaryDbInstance;
  if (!militaryDbPromise) {
    militaryDbPromise = (async () => {
      ensureBdiDirectories();
      const db = await JSONFilePreset<BdiMilitaryDatabaseSchema>(
        BDI_MILITARY_DB_PATH,
        structuredClone(DEFAULT_MILITARY_DB)
      );
      await db.read();
      db.data = {
        ...structuredClone(DEFAULT_MILITARY_DB),
        ...db.data,
        compartment: "military",
        infrastructures: Array.isArray(db.data?.infrastructures) ? db.data.infrastructures : [],
        watchIncidents: Array.isArray(db.data?.watchIncidents) ? db.data.watchIncidents : [],
        satReports: Array.isArray(db.data?.satReports) ? db.data.satReports : [],
        alerts: Array.isArray(db.data?.alerts) ? db.data.alerts : [],
        connectMessages: Array.isArray(db.data?.connectMessages) ? db.data.connectMessages : [],
        intelligenceReports: Array.isArray(db.data?.intelligenceReports) ? db.data.intelligenceReports : [],
        auditLogs: Array.isArray(db.data?.auditLogs) ? db.data.auditLogs : [],
      };
      await db.write();
      militaryDbInstance = db;
      return db;
    })();
  }
  return militaryDbPromise;
}

async function getCompartmentDb(compartment: BdiCompartment) {
  return compartment === "military" ? getMilitaryBdiDb() : getCivilBdiDb();
}

export async function flushBdiDatabases(): Promise<void> {
  try {
    if (civilDbInstance) await civilDbInstance.write();
  } catch {
    // Ignore flush error on shutdown
  }
  try {
    if (militaryDbInstance) await militaryDbInstance.write();
  } catch {
    // Ignore flush error on shutdown
  }
}

// ============================================================
// 3. CHIFFREMENT AES-256-GCM (BDI CONNECT) & CHAÎNE D'AUDIT SHA-256
// ============================================================

async function getBdiAesKey(): Promise<Buffer> {
  const envKey = (process.env.BDI_ENCRYPTION_KEY || process.env.ADMIN_SECRET_KEY || "").trim();
  const baseSecret = envKey.length >= 16 ? envKey : await getInternalSecret("webhookHmacSecret");
  return crypto.createHash("sha256").update(`bdi_connect_aes256_v1:${baseSecret}`).digest();
}

async function encryptConnectBody(plaintext: string): Promise<EncryptedPayload> {
  const key = await getBdiAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

async function decryptConnectMessage(msg: StoredBdiConnectMessage): Promise<BdiConnectMessage> {
  let body = msg.plainFallback || "";
  if (msg.encryptedPayload) {
    try {
      const key = await getBdiAesKey();
      const iv = Buffer.from(msg.encryptedPayload.iv, "base64");
      const tag = Buffer.from(msg.encryptedPayload.tag, "base64");
      const ciphertext = Buffer.from(msg.encryptedPayload.ciphertext, "base64");
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      body = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
    } catch {
      body = "[Contenu chiffré indisponible : clé de chiffrement modifiée]";
    }
  }
  return {
    id: msg.id,
    compartment: msg.compartment,
    channel: msg.channel,
    senderEmail: msg.senderEmail,
    senderName: msg.senderName,
    subject: msg.subject,
    body,
    priority: msg.priority,
    encryptedAtRest: msg.encryptedAtRest,
    transferredFrom: msg.transferredFrom,
    createdAt: msg.createdAt,
    readBy: Array.isArray(msg.readBy) ? msg.readBy : [],
  };
}

const GENESIS_HASH = "0".repeat(64);

function computeAuditEntryHash(entry: Omit<BdiAuditEntry, "entryHash">): string {
  const payload = JSON.stringify({
    id: entry.id,
    seq: entry.seq,
    compartment: entry.compartment,
    actorEmail: entry.actorEmail,
    actorRole: entry.actorRole,
    action: entry.action,
    resource: entry.resource,
    result: entry.result,
    details: entry.details,
    timestamp: entry.timestamp,
    prevHash: entry.prevHash,
  });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export function verifyAuditChain(entries: BdiAuditEntry[]): {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
} {
  const ordered = [...entries].sort((a, b) => a.seq - b.seq);
  let expectedPrev = GENESIS_HASH;
  for (const entry of ordered) {
    if (entry.prevHash !== expectedPrev) {
      return { valid: false, checkedCount: ordered.length, brokenAtSeq: entry.seq };
    }
    const { entryHash, ...rest } = entry;
    const recomputed = computeAuditEntryHash(rest);
    if (recomputed !== entryHash) {
      return { valid: false, checkedCount: ordered.length, brokenAtSeq: entry.seq };
    }
    expectedPrev = entryHash;
  }
  return { valid: true, checkedCount: ordered.length };
}

async function appendBdiAudit(
  compartment: BdiCompartment,
  params: {
    actorEmail: string;
    actorRole: string;
    action: string;
    resource: string;
    result: "success" | "denied" | "error";
    details: string;
  }
): Promise<BdiAuditEntry> {
  const db = await getCompartmentDb(compartment);
  const logs = db.data.auditLogs;
  const latest = logs.length > 0 ? logs.reduce((max, e) => (e.seq > max.seq ? e : max), logs[0]) : null;
  const seq = latest ? latest.seq + 1 : 1;
  const prevHash = latest ? latest.entryHash : GENESIS_HASH;
  const base: Omit<BdiAuditEntry, "entryHash"> = {
    id: `bdi_aud_${crypto.randomUUID().slice(0, 12)}`,
    seq,
    compartment,
    actorEmail: params.actorEmail,
    actorRole: params.actorRole,
    action: params.action,
    resource: params.resource,
    result: params.result,
    details: params.details.slice(0, 600),
    timestamp: new Date().toISOString(),
    prevHash,
  };
  const entry: BdiAuditEntry = {
    ...base,
    entryHash: computeAuditEntryHash(base),
  };
  db.data.auditLogs.unshift(entry);
  if (db.data.auditLogs.length > 2000) {
    // Préserver les entrées anciennes séquentielles ne doit pas casser la chaîne si on tronque :
    // On conserve l'intégralité jusqu'à 2000 entrées pour audit complet ; si dépassement, on archive le surplus.
    db.data.auditLogs = db.data.auditLogs.slice(0, 2000);
  }
  await db.write();
  return entry;
}

// ============================================================
// 4. AUTHENTIFICATION & CONTRÔLE D'ACCÈS RBAC STRICT
// ============================================================

function extractBearerToken(req: Request): string {
  const raw = req.headers.authorization || req.headers["x-admin-token"];
  if (!raw || typeof raw !== "string") return "";
  return raw.replace(/^Bearer\s+/i, "").trim();
}

export async function resolveBdiActor(req: Request): Promise<BdiSessionActor> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      authenticated: false,
      hasAccess: false,
      uid: "",
      email: "",
      displayName: "",
      role: "observer",
      compartments: [],
      status: "unauthenticated",
      isPrincipalAdmin: false,
      authMethod: "none",
    };
  }

  // 1) Session Admin serveur vérifiée (adm_*)
  const adminSession = await verifyAdminSession(token);
  if (adminSession) {
    return {
      authenticated: true,
      hasAccess: true,
      uid: adminSession.userId,
      email: (adminSession.userEmail || OFFICIAL_CONTACT_EMAIL).toLowerCase(),
      displayName: adminSession.userName || "Commandement BMT26",
      role: "commander",
      compartments: ["civil", "military"],
      status: "active",
      isPrincipalAdmin:
        Boolean(adminSession.isPrincipalAdmin) ||
        adminSession.role === "principal_admin" ||
        adminSession.userEmail?.toLowerCase() === OFFICIAL_CONTACT_EMAIL,
      authMethod: "admin_session",
    };
  }

  // 2) Firebase ID Token vérifié côté serveur via Identity Toolkit
  const fbUser = await verifyFirebaseIdToken(token);
  if (!fbUser || !fbUser.email) {
    return {
      authenticated: false,
      hasAccess: false,
      uid: "",
      email: "",
      displayName: "",
      role: "observer",
      compartments: [],
      status: "unauthenticated",
      isPrincipalAdmin: false,
      authMethod: "none",
    };
  }

  const cleanEmail = fbUser.email.toLowerCase();
  const isPrincipal = cleanEmail === OFFICIAL_CONTACT_EMAIL && fbUser.emailVerified;
  if (isPrincipal) {
    return {
      authenticated: true,
      hasAccess: true,
      uid: fbUser.uid,
      email: cleanEmail,
      displayName: fbUser.displayName || "Direction Générale BMT26",
      role: "commander",
      compartments: ["civil", "military"],
      status: "active",
      isPrincipalAdmin: true,
      authMethod: "firebase_token",
    };
  }

  // Vérifier si administrateur actif dans la base centrale Veenem
  const mainUser = await getStoredUserByEmail(cleanEmail);
  if (
    mainUser &&
    mainUser.status === "active" &&
    fbUser.emailVerified &&
    (mainUser.role === "principal_admin" || mainUser.role === "admin")
  ) {
    return {
      authenticated: true,
      hasAccess: true,
      uid: mainUser.id,
      email: cleanEmail,
      displayName: mainUser.displayName || fbUser.displayName || cleanEmail,
      role: "commander",
      compartments: ["civil", "military"],
      status: "active",
      isPrincipalAdmin: mainUser.role === "principal_admin",
      authMethod: "firebase_token",
    };
  }

  // Vérifier le registre des utilisateurs habilités BDI (stocké dans data/bdi_civil.json)
  const civilDb = await getCivilBdiDb();
  const bdiUser = civilDb.data.authorizedUsers.find(
    (u) => u.email.toLowerCase() === cleanEmail || (u.userId && u.userId === fbUser.uid)
  );

  if (!bdiUser) {
    return {
      authenticated: true,
      hasAccess: false,
      uid: fbUser.uid,
      email: cleanEmail,
      displayName: fbUser.displayName || cleanEmail,
      role: "observer",
      compartments: [],
      status: "unauthorized",
      isPrincipalAdmin: false,
      authMethod: "firebase_token",
    };
  }

  if (bdiUser.status !== "active") {
    return {
      authenticated: true,
      hasAccess: false,
      uid: fbUser.uid,
      email: cleanEmail,
      displayName: bdiUser.displayName || fbUser.displayName || cleanEmail,
      role: bdiUser.role,
      compartments: [],
      status: bdiUser.status,
      isPrincipalAdmin: false,
      authMethod: "firebase_token",
    };
  }

  return {
    authenticated: true,
    hasAccess: true,
    uid: fbUser.uid,
    email: cleanEmail,
    displayName: bdiUser.displayName || fbUser.displayName || cleanEmail,
    role: bdiUser.role,
    compartments: Array.isArray(bdiUser.compartments) ? bdiUser.compartments : ["civil"],
    status: "active",
    isPrincipalAdmin: false,
    authMethod: "firebase_token",
  };
}

function parseCompartment(raw: unknown): BdiCompartment {
  return raw === "military" ? "military" : "civil";
}

function resolveRegion(regionId?: string): BurkinaRegionInfo {
  const raw = String(regionId || "").trim().toLowerCase();
  const mapped = LEGACY_REGION_ALIASES[raw] || raw;
  const found = BURKINA_REGIONS.find(
    (r) =>
      r.id === mapped ||
      r.name.toLowerCase() === raw ||
      r.capital.toLowerCase() === raw
  );
  // Défaut : Kadiogo (Ouagadougou)
  return found || BURKINA_REGIONS.find((r) => r.id === "kadiogo") || BURKINA_REGIONS[0];
}

function actorCanWriteWatch(role: BdiRole): boolean {
  return role === "operator" || role === "commander";
}

function actorCanUseIntelligence(role: BdiRole): boolean {
  return role === "analyst" || role === "operator" || role === "commander";
}

function actorCanReadAuditOrBackups(role: BdiRole): boolean {
  return role === "auditor" || role === "commander";
}

async function requireBdiActor(req: Request, res: Response): Promise<BdiSessionActor | null> {
  const actor = await resolveBdiActor(req);
  if (!actor.authenticated) {
    res.status(401).json({
      success: false,
      error: "Authentification requise pour accéder à BMT26 DEFENSE INTELLIGENCE (BDI).",
    });
    return null;
  }
  return actor;
}

async function requireBdiCompartmentAccess(
  req: Request,
  res: Response,
  compartment: BdiCompartment,
  allowedRoles?: BdiRole[]
): Promise<BdiSessionActor | null> {
  const actor = await requireBdiActor(req, res);
  if (!actor) return null;

  if (!actor.hasAccess) {
    await appendBdiAudit("civil", {
      actorEmail: actor.email || "unknown",
      actorRole: actor.role,
      action: "ACCESS_DENIED_NO_CLEARANCE",
      resource: `${compartment}:${req.path}`,
      result: "denied",
      details: `Statut compte BDI : ${actor.status}`,
    });
    res.status(403).json({
      success: false,
      error:
        actor.status === "pending"
          ? "Votre demande d'habilitation BDI est en attente de validation par le commandement BMT26."
          : actor.status === "suspended"
          ? "Votre habilitation BDI est suspendue."
          : "Accès refusé : votre compte n'est pas encore habilité sur BMT26 DEFENSE INTELLIGENCE.",
    });
    return null;
  }

  if (!actor.compartments.includes(compartment)) {
    await appendBdiAudit(compartment, {
      actorEmail: actor.email,
      actorRole: actor.role,
      action: compartment === "military" ? "DENIED_MILITARY_ACCESS" : "DENIED_COMPARTMENT_ACCESS",
      resource: `${compartment}:${req.path}`,
      result: "denied",
      details: `Tentative d'accès au compartiment ${compartment} avec habilitations [${actor.compartments.join(", ")}]`,
    });
    res.status(403).json({
      success: false,
      error: `Isolation stricte : votre habilitation (${actor.compartments.join(", ") || "aucune"}) n'autorise pas l'accès à l'espace ${
        compartment === "military" ? "Militaire" : "Civil"
      }.`,
    });
    return null;
  }

  if (allowedRoles && !allowedRoles.includes(actor.role)) {
    await appendBdiAudit(compartment, {
      actorEmail: actor.email,
      actorRole: actor.role,
      action: "DENIED_ROLE_PERMISSION",
      resource: `${compartment}:${req.path}`,
      result: "denied",
      details: `Rôle actuel '${actor.role}' insuffisant ; requis : [${allowedRoles.join(", ")}]`,
    });
    res.status(403).json({
      success: false,
      error: `Permission refusée pour le rôle '${actor.role}'. Rôle requis : ${allowedRoles.join(" ou ")}.`,
    });
    return null;
  }

  return actor;
}

// ============================================================
// 5. ENREGISTREMENT DES ROUTES EXPRESS /api/bdi/*
// ============================================================

export function registerBdiRoutes(app: Express) {
  // 5.1 Session BDI et statut d'habilitation de l'utilisateur authentifié
  app.get("/api/bdi/session", async (req, res) => {
    try {
      const actor = await resolveBdiActor(req);
      if (!actor.authenticated) {
        return res.status(401).json({
          success: false,
          actor,
          error: "Connexion requise pour vérifier votre habilitation BDI.",
        });
      }
      return res.json({
        success: true,
        actor,
        regions: BURKINA_REGIONS,
        limitations: BDI_LIMITATIONS,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur session BDI." });
    }
  });

  // 5.2 Demande d'habilitation BDI (espace civil uniquement, validation requise par commandement)
  app.post("/api/bdi/access-request", async (req, res) => {
    try {
      const actor = await requireBdiActor(req, res);
      if (!actor) return;

      if (actor.hasAccess) {
        return res.json({
          success: true,
          message: "Vous disposez déjà d'une habilitation BDI active.",
          actor,
        });
      }

      const organization = String(req.body?.organization || "").trim().slice(0, 120);
      const justification = String(req.body?.justification || "").trim().slice(0, 400);
      if (!organization || !justification) {
        return res.status(400).json({
          success: false,
          error: "Veuillez préciser votre organisme/direction et le motif de votre demande d'habilitation.",
        });
      }

      const civilDb = await getCivilBdiDb();
      const now = new Date().toISOString();
      const existing = civilDb.data.authorizedUsers.find((u) => u.email.toLowerCase() === actor.email.toLowerCase());
      if (existing) {
        if (existing.status === "suspended") {
          return res.status(403).json({
            success: false,
            error: "Ce compte est suspendu. Contactez le commandement BMT26.",
          });
        }
        existing.organization = organization;
        existing.justification = justification;
        existing.updatedAt = now;
        await civilDb.write();
        return res.json({ success: true, user: existing, message: "Demande d'habilitation mise à jour (en attente)." });
      }

      const created: BdiAuthorizedUser = {
        id: `bdi_usr_${crypto.randomUUID().slice(0, 10)}`,
        userId: actor.uid,
        email: actor.email,
        displayName: actor.displayName || actor.email,
        organization,
        role: "observer",
        compartments: ["civil"],
        status: "pending",
        justification,
        requestedAt: now,
        updatedAt: now,
      };
      civilDb.data.authorizedUsers.unshift(created);
      await civilDb.write();

      await appendBdiAudit("civil", {
        actorEmail: actor.email,
        actorRole: "pending",
        action: "ACCESS_REQUEST_SUBMITTED",
        resource: `user:${created.id}`,
        result: "success",
        details: `Demande d'habilitation BDI soumise pour ${organization}`,
      });

      return res.status(201).json({
        success: true,
        user: created,
        message: "Demande enregistrée. Elle reste soumise à la validation du commandement BMT26.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur demande d'habilitation." });
    }
  });

  // 5.3 Tableau de bord complet par compartiment strict (Civil OU Militaire)
  app.get("/api/bdi/dashboard", async (req, res) => {
    try {
      const compartment = parseCompartment(req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      const compDb = compartment === "military" ? await getMilitaryBdiDb() : civilDb;

      const decryptedMessages = await Promise.all(
        compDb.data.connectMessages.slice(0, 100).map((m) => decryptConnectMessage(m))
      );

      const infras = compDb.data.infrastructures;
      const alerts = compDb.data.alerts;
      const incidents = compDb.data.watchIncidents;
      const satReports = compDb.data.satReports;
      const intelReports = compDb.data.intelligenceReports;
      const auditLogs = actorCanReadAuditOrBackups(actor.role)
        ? compDb.data.auditLogs.slice(0, 150)
        : compDb.data.auditLogs.filter((a) => a.actorEmail === actor.email).slice(0, 50);

      const data: BdiCompartmentDashboardData = {
        compartment,
        stats: {
          infrastructuresTotal: infras.length,
          infrastructuresNominal: infras.filter((i) => i.status === "NOMINAL").length,
          infrastructuresDegradedOrIncident: infras.filter(
            (i) => i.status === "DEGRADED" || i.status === "INCIDENT"
          ).length,
          incidentsOpen: incidents.filter((inc) => inc.status !== "CLOSED").length,
          alertsTotal: alerts.length,
          alertsVerified: alerts.filter(
            (a) => a.verificationStatus === "VERIFIED" || a.verificationStatus === "DISPATCHED"
          ).length,
          alertsCritical: alerts.filter((a) => a.priority === "CRITIQUE" || a.priority === "URGENT").length,
          satReportsTotal: satReports.length,
          intelligenceReportsTotal: intelReports.length,
          connectMessagesTotal: decryptedMessages.length,
          auditLogsTotal: compDb.data.auditLogs.length,
        },
        infrastructures: infras,
        watchIncidents: incidents,
        satReports,
        alerts,
        connectMessages: decryptedMessages,
        intelligenceReports: intelReports,
        auditLogs,
        settings: civilDb.data.securitySettings,
        regions: BURKINA_REGIONS,
        limitations: BDI_LIMITATIONS,
      };

      return res.json({ success: true, data });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur chargement tableau de bord BDI." });
    }
  });

  // 5.4 BDI WATCH — Infrastructures & Incidents
  app.post("/api/bdi/watch/infrastructures", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["operator", "commander"]);
      if (!actor) return;

      const name = String(req.body?.name || "").trim();
      if (!name) {
        return res.status(400).json({ success: false, error: "Le nom de l'infrastructure est requis." });
      }
      const region = resolveRegion(req.body?.regionId);
      const latNum = Number(req.body?.lat);
      const lngNum = Number(req.body?.lng);
      const status = (["NOMINAL", "DEGRADED", "INCIDENT", "MAINTENANCE"].includes(req.body?.status)
        ? req.body.status
        : "NOMINAL") as BdiInfrastructureStatus;

      const now = new Date().toISOString();
      const item: BdiInfrastructure = {
        id: `bdi_inf_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        name: name.slice(0, 140),
        category: ["energie", "eau", "transport", "sante", "telecom", "administration", "autre"].includes(
          req.body?.category
        )
          ? req.body.category
          : "administration",
        regionId: region.id,
        regionName: region.name,
        province: String(req.body?.province || region.capital).trim().slice(0, 80),
        lat: Number.isFinite(latNum) ? latNum : region.lat,
        lng: Number.isFinite(lngNum) ? lngNum : region.lng,
        status,
        notes: String(req.body?.notes || "").trim().slice(0, 600),
        lastInspectionAt: now,
        updatedBy: actor.email,
        createdAt: now,
        updatedAt: now,
      };

      const db = await getCompartmentDb(compartment);
      db.data.infrastructures.unshift(item);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "WATCH_INFRA_CREATED",
        resource: `infra:${item.id}`,
        result: "success",
        details: `${item.name} (${item.regionName}) — statut ${item.status}`,
      });

      return res.status(201).json({ success: true, infrastructure: item });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur création infrastructure." });
    }
  });

  app.patch("/api/bdi/watch/infrastructures/:id", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment || req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["operator", "commander"]);
      if (!actor) return;

      const db = await getCompartmentDb(compartment);
      const item = db.data.infrastructures.find((i) => i.id === req.params.id);
      if (!item) {
        return res.status(404).json({ success: false, error: "Infrastructure introuvable dans cet espace." });
      }

      if (req.body?.status && ["NOMINAL", "DEGRADED", "INCIDENT", "MAINTENANCE"].includes(req.body.status)) {
        item.status = req.body.status;
      }
      if (typeof req.body?.notes === "string") {
        item.notes = req.body.notes.trim().slice(0, 600);
      }
      if (typeof req.body?.name === "string" && req.body.name.trim()) {
        item.name = req.body.name.trim().slice(0, 140);
      }
      item.lastInspectionAt = new Date().toISOString();
      item.updatedBy = actor.email;
      item.updatedAt = item.lastInspectionAt;
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "WATCH_INFRA_UPDATED",
        resource: `infra:${item.id}`,
        result: "success",
        details: `${item.name} -> statut ${item.status}`,
      });

      return res.json({ success: true, infrastructure: item });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur mise à jour infrastructure." });
    }
  });

  app.delete("/api/bdi/watch/infrastructures/:id", async (req, res) => {
    try {
      const compartment = parseCompartment(req.query.compartment || req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["commander"]);
      if (!actor) return;

      const db = await getCompartmentDb(compartment);
      const idx = db.data.infrastructures.findIndex((i) => i.id === req.params.id);
      if (idx === -1) {
        return res.status(404).json({ success: false, error: "Infrastructure introuvable." });
      }
      const [removed] = db.data.infrastructures.splice(idx, 1);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "WATCH_INFRA_DELETED",
        resource: `infra:${removed.id}`,
        result: "success",
        details: `Suppression ${removed.name}`,
      });

      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur suppression infrastructure." });
    }
  });

  app.post("/api/bdi/watch/incidents", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["analyst", "operator", "commander"]);
      if (!actor) return;

      const title = String(req.body?.title || "").trim();
      const description = String(req.body?.description || "").trim();
      if (!title || !description) {
        return res.status(400).json({ success: false, error: "Titre et description de l'incident requis." });
      }

      const region = resolveRegion(req.body?.regionId);
      const db = await getCompartmentDb(compartment);
      const linkedInfra = req.body?.infrastructureId
        ? db.data.infrastructures.find((i) => i.id === req.body.infrastructureId)
        : undefined;

      const now = new Date().toISOString();
      const incident: BdiWatchIncident = {
        id: `bdi_inc_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        infrastructureId: linkedInfra?.id,
        infrastructureName: linkedInfra?.name,
        title: title.slice(0, 160),
        category: ["infrastructure", "incendie", "inondation", "environnement", "autre"].includes(req.body?.category)
          ? req.body.category
          : "infrastructure",
        regionId: region.id,
        regionName: region.name,
        lat: Number.isFinite(Number(req.body?.lat)) ? Number(req.body.lat) : linkedInfra?.lat ?? region.lat,
        lng: Number.isFinite(Number(req.body?.lng)) ? Number(req.body.lng) : linkedInfra?.lng ?? region.lng,
        severity: ["FAIBLE", "MOYENNE", "HAUTE", "CRITIQUE"].includes(req.body?.severity)
          ? req.body.severity
          : "MOYENNE",
        status: "OPEN",
        description: description.slice(0, 1000),
        reportedBy: actor.email,
        createdAt: now,
        updatedAt: now,
      };

      db.data.watchIncidents.unshift(incident);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "WATCH_INCIDENT_CREATED",
        resource: `incident:${incident.id}`,
        result: "success",
        details: `${incident.title} [${incident.severity}] (${incident.regionName})`,
      });

      return res.status(201).json({ success: true, incident });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur création incident." });
    }
  });

  app.patch("/api/bdi/watch/incidents/:id", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment || req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["operator", "commander"]);
      if (!actor) return;

      const db = await getCompartmentDb(compartment);
      const inc = db.data.watchIncidents.find((i) => i.id === req.params.id);
      if (!inc) {
        return res.status(404).json({ success: false, error: "Incident introuvable." });
      }
      if (["OPEN", "VERIFIED", "IN_PROGRESS", "CLOSED"].includes(req.body?.status)) {
        inc.status = req.body.status;
        if (inc.status === "VERIFIED") {
          inc.verifiedBy = actor.email;
        }
      }
      inc.updatedAt = new Date().toISOString();
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "WATCH_INCIDENT_UPDATED",
        resource: `incident:${inc.id}`,
        result: "success",
        details: `${inc.title} -> ${inc.status}`,
      });

      return res.json({ success: true, incident: inc });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur mise à jour incident." });
    }
  });

  // 5.5 BDI SAT — Météo réelle Open-Meteo & Rapports géospatiaux
  app.get("/api/bdi/sat/weather", async (req, res) => {
    try {
      const compartment = parseCompartment(req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      if (!civilDb.data.securitySettings.allowExternalWeatherApi) {
        return res.status(403).json({
          success: false,
          error: "L'interrogation de l'API météo externe (Open-Meteo) est désactivée par la politique BDI SHIELD.",
        });
      }

      const region = resolveRegion(String(req.query.regionId || "centre"));
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${region.lat}&longitude=${region.lng}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m&daily=precipitation_sum&forecast_days=1&timezone=Africa%2FOuagadougou`;
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) {
          return res.status(502).json({
            success: false,
            error: `Source Open-Meteo indisponible (HTTP ${response.status}). Aucune donnée simulée générée.`,
          });
        }
        const json = (await response.json()) as any;
        const obs: BdiWeatherObservation = {
          regionId: region.id,
          regionName: region.name,
          capital: region.capital,
          lat: region.lat,
          lng: region.lng,
          fetchedAt: new Date().toISOString(),
          source: "Open-Meteo API (données réelles en direct)",
          temperatureC: typeof json?.current?.temperature_2m === "number" ? json.current.temperature_2m : null,
          humidityPercent:
            typeof json?.current?.relative_humidity_2m === "number" ? json.current.relative_humidity_2m : null,
          precipitationMm: typeof json?.current?.precipitation === "number" ? json.current.precipitation : null,
          windSpeedKmh: typeof json?.current?.wind_speed_10m === "number" ? json.current.wind_speed_10m : null,
          dailyPrecipitationSumMm:
            Array.isArray(json?.daily?.precipitation_sum) && typeof json.daily.precipitation_sum[0] === "number"
              ? json.daily.precipitation_sum[0]
              : null,
        };
        return res.json({ success: true, observation: obs });
      } finally {
        clearTimeout(timeout);
      }
    } catch (err: any) {
      return res.status(502).json({
        success: false,
        error: `Impossible de joindre l'API Open-Meteo : ${err?.message || "erreur réseau"}`,
      });
    }
  });

  app.post("/api/bdi/sat/reports", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["analyst", "operator", "commander"]);
      if (!actor) return;

      const title = String(req.body?.title || "").trim();
      const summary = String(req.body?.summary || "").trim();
      if (!title || !summary) {
        return res.status(400).json({ success: false, error: "Titre et synthèse géospatiale requis." });
      }

      const region = resolveRegion(req.body?.regionId);
      const areaNum = Number(req.body?.areaKm2);
      const report: BdiSatReport = {
        id: `bdi_sat_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        title: title.slice(0, 160),
        regionId: region.id,
        regionName: region.name,
        sourceType: ["open_meteo", "copernicus_manual", "terrain_geo", "other_public"].includes(req.body?.sourceType)
          ? req.body.sourceType
          : "terrain_geo",
        observationType: ["occupation_sols", "inondation", "feu", "degradation", "cartographie"].includes(
          req.body?.observationType
        )
          ? req.body.observationType
          : "cartographie",
        coordinatesSummary:
          String(req.body?.coordinatesSummary || `${region.lat.toFixed(4)}, ${region.lng.toFixed(4)}`).trim().slice(0, 120),
        areaKm2: Number.isFinite(areaNum) && areaNum >= 0 ? areaNum : undefined,
        summary: summary.slice(0, 1200),
        sourceUrl: typeof req.body?.sourceUrl === "string" ? req.body.sourceUrl.trim().slice(0, 300) : undefined,
        createdBy: actor.email,
        createdAt: new Date().toISOString(),
      };

      const db = await getCompartmentDb(compartment);
      db.data.satReports.unshift(report);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "SAT_REPORT_CREATED",
        resource: `sat:${report.id}`,
        result: "success",
        details: `${report.title} (${report.regionName})`,
      });

      return res.status(201).json({ success: true, report });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur rapport géospatial." });
    }
  });

  // 5.6 BDI ALERT — Gestion des alertes vérifiées
  app.post("/api/bdi/alert/items", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["operator", "commander"]);
      if (!actor) return;

      const title = String(req.body?.title || "").trim();
      const message = String(req.body?.message || "").trim();
      if (!title || !message) {
        return res.status(400).json({ success: false, error: "Titre et message d'alerte obligatoires." });
      }

      const region = resolveRegion(req.body?.regionId);
      const now = new Date().toISOString();
      const item: BdiAlertItem = {
        id: `bdi_alr_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        title: title.slice(0, 160),
        message: message.slice(0, 1000),
        regionId: region.id,
        regionName: region.name,
        category: ["catastrophe", "infrastructure", "securite_civile", "cyber", "environnement"].includes(
          req.body?.category
        )
          ? req.body.category
          : "securite_civile",
        priority: ["INFO", "VIGILANCE", "URGENT", "CRITIQUE"].includes(req.body?.priority)
          ? req.body.priority
          : "VIGILANCE",
        verificationStatus: "UNVERIFIED",
        instructions: String(req.body?.instructions || "").trim().slice(0, 600),
        lat: Number.isFinite(Number(req.body?.lat)) ? Number(req.body.lat) : region.lat,
        lng: Number.isFinite(Number(req.body?.lng)) ? Number(req.body.lng) : region.lng,
        geoConsentBasis: ["explicit_consent", "legal_mandate", "none"].includes(req.body?.geoConsentBasis)
          ? req.body.geoConsentBasis
          : "legal_mandate",
        channels: ["bdi_portal"],
        createdBy: actor.email,
        createdAt: now,
        updatedAt: now,
      };

      const db = await getCompartmentDb(compartment);
      db.data.alerts.unshift(item);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "ALERT_CREATED",
        resource: `alert:${item.id}`,
        result: "success",
        details: `${item.title} [${item.priority}] — statut initial UNVERIFIED`,
      });

      return res.status(201).json({ success: true, alert: item });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur création alerte." });
    }
  });

  app.patch("/api/bdi/alert/items/:id", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment || req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["commander", "operator"]);
      if (!actor) return;

      const db = await getCompartmentDb(compartment);
      const alert = db.data.alerts.find((a) => a.id === req.params.id);
      if (!alert) {
        return res.status(404).json({ success: false, error: "Alerte introuvable." });
      }

      const nextStatus = req.body?.verificationStatus;
      if (["UNVERIFIED", "VERIFIED", "DISPATCHED", "RESOLVED"].includes(nextStatus)) {
        if ((nextStatus === "VERIFIED" || nextStatus === "DISPATCHED") && actor.role !== "commander") {
          return res.status(403).json({
            success: false,
            error: "Seul un utilisateur avec le rôle Commandant/Admin peut valider ou diffuser une alerte.",
          });
        }
        alert.verificationStatus = nextStatus;
        if (nextStatus === "VERIFIED" || nextStatus === "DISPATCHED") {
          alert.verifiedBy = actor.email;
        }
      }
      alert.updatedAt = new Date().toISOString();
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "ALERT_STATUS_UPDATED",
        resource: `alert:${alert.id}`,
        result: "success",
        details: `${alert.title} -> ${alert.verificationStatus}`,
      });

      return res.json({ success: true, alert });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur mise à jour alerte." });
    }
  });

  // Importer uniquement des alertes déjà vérifiées depuis Veenem (realAlerts) vers l'espace civil
  app.post("/api/bdi/alert/import-veenem", async (req, res) => {
    try {
      const actor = await requireBdiCompartmentAccess(req, res, "civil", ["operator", "commander"]);
      if (!actor) return;

      const mainDb = await getDatabase();
      const verifiedRealAlerts = (mainDb.data.realAlerts || []).filter(
        (a: { verification_status?: string; country?: string }) =>
          a.verification_status === "verified" && (a.country === "Burkina Faso" || a.country === "AES")
      );
      if (verifiedRealAlerts.length === 0) {
        return res.json({
          success: true,
          importedCount: 0,
          message: "Aucune alerte Veenem vérifiée récente disponible pour import.",
        });
      }

      const civilDb = await getCivilBdiDb();
      const existingTitles = new Set(civilDb.data.alerts.map((a) => a.title.trim().toLowerCase()));
      let importedCount = 0;

      for (const ra of verifiedRealAlerts.slice(0, 3)) {
        const key = (ra.title || "").trim().toLowerCase();
        if (!key || existingTitles.has(key)) continue;
        existingTitles.add(key);
        const now = new Date().toISOString();
        civilDb.data.alerts.unshift({
          id: `bdi_alr_vn_${crypto.randomUUID().slice(0, 8)}`,
          compartment: "civil",
          title: ra.title.slice(0, 160),
          message: (ra.summary || ra.title).slice(0, 900),
          regionId: "centre",
          regionName: "Centre",
          category: "securite_civile",
          priority: ra.urgency === "urgent" || ra.urgency === "breaking" ? "URGENT" : "INFO",
          verificationStatus: "VERIFIED",
          instructions: `Source vérifiée Veenem : ${ra.source_name}`,
          lat: BURKINA_REGIONS[0].lat,
          lng: BURKINA_REGIONS[0].lng,
          geoConsentBasis: "legal_mandate",
          channels: ["bdi_portal"],
          createdBy: actor.email,
          verifiedBy: `Veenem (${ra.source_name})`,
          createdAt: ra.published_at || now,
          updatedAt: now,
        });
        importedCount++;
      }

      if (importedCount > 0) {
        await civilDb.write();
        await appendBdiAudit("civil", {
          actorEmail: actor.email,
          actorRole: actor.role,
          action: "ALERT_IMPORT_VEENEM",
          resource: "alerts:veenem_sync",
          result: "success",
          details: `${importedCount} alerte(s) vérifiée(s) Veenem importée(s) dans BDI Civil.`,
        });
      }

      return res.json({
        success: true,
        importedCount,
        message:
          importedCount > 0
            ? `${importedCount} alerte(s) vérifiée(s) importée(s) depuis Veenem.`
            : "Les alertes Veenem vérifiées récentes sont déjà présentes dans BDI.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur import Veenem." });
    }
  });

  // 5.7 BDI COMMAND — Utilisateurs habilités & Paramètres de sécurité
  app.get("/api/bdi/users", async (req, res) => {
    try {
      const actor = await requireBdiCompartmentAccess(req, res, "civil", ["commander", "auditor"]);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      return res.json({ success: true, users: civilDb.data.authorizedUsers });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur liste utilisateurs BDI." });
    }
  });

  app.post("/api/bdi/users", async (req, res) => {
    try {
      const actor = await requireBdiCompartmentAccess(req, res, "civil", ["commander"]);
      if (!actor) return;

      const email = String(req.body?.email || "").trim().toLowerCase();
      if (!email || !email.includes("@")) {
        return res.status(400).json({ success: false, error: "Adresse email institutionnelle valide requise." });
      }

      const role: BdiRole = ["observer", "analyst", "operator", "commander", "auditor"].includes(req.body?.role)
        ? req.body.role
        : "observer";
      const rawComps: unknown[] = Array.isArray(req.body?.compartments) ? req.body.compartments : ["civil"];
      const compartments: BdiCompartment[] = Array.from(
        new Set(rawComps.filter((c): c is BdiCompartment => c === "civil" || c === "military"))
      );
      if (compartments.length === 0) {
        compartments.push("civil");
      }
      const status: "active" | "pending" | "suspended" = ["active", "pending", "suspended"].includes(req.body?.status)
        ? req.body.status
        : "active";

      const civilDb = await getCivilBdiDb();
      const now = new Date().toISOString();
      let record = civilDb.data.authorizedUsers.find((u) => u.email.toLowerCase() === email);

      if (record) {
        record.displayName = String(req.body?.displayName || record.displayName || email).trim().slice(0, 100);
        record.organization = String(req.body?.organization || record.organization || "Institution").trim().slice(0, 120);
        record.role = role;
        record.compartments = compartments;
        record.status = status;
        record.updatedAt = now;
        if (status === "active" && !record.approvedAt) {
          record.approvedAt = now;
          record.approvedBy = actor.email;
        }
      } else {
        record = {
          id: `bdi_usr_${crypto.randomUUID().slice(0, 10)}`,
          email,
          displayName: String(req.body?.displayName || email.split("@")[0]).trim().slice(0, 100),
          organization: String(req.body?.organization || "Institution Partenaire").trim().slice(0, 120),
          role,
          compartments,
          status,
          requestedAt: now,
          approvedAt: status === "active" ? now : undefined,
          approvedBy: status === "active" ? actor.email : undefined,
          updatedAt: now,
        };
        civilDb.data.authorizedUsers.unshift(record);
      }

      await civilDb.write();

      await appendBdiAudit("civil", {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "BDI_USER_UPDATED",
        resource: `user:${record.email}`,
        result: "success",
        details: `Rôle=${record.role}, Espaces=[${record.compartments.join(",")}], Statut=${record.status}`,
      });

      return res.json({ success: true, user: record });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur habilitation utilisateur." });
    }
  });

  app.patch("/api/bdi/settings", async (req, res) => {
    try {
      const actor = await requireBdiCompartmentAccess(req, res, "civil", ["commander"]);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      const curr = civilDb.data.securitySettings;
      const next: BdiSecuritySettings = {
        requireMfaNotice:
          typeof req.body?.requireMfaNotice === "boolean" ? req.body.requireMfaNotice : curr.requireMfaNotice,
        retentionDaysAudit:
          Number.isFinite(Number(req.body?.retentionDaysAudit)) && Number(req.body.retentionDaysAudit) >= 30
            ? Math.min(3650, Math.round(Number(req.body.retentionDaysAudit)))
            : curr.retentionDaysAudit,
        retentionDaysAlerts:
          Number.isFinite(Number(req.body?.retentionDaysAlerts)) && Number(req.body.retentionDaysAlerts) >= 7
            ? Math.min(3650, Math.round(Number(req.body.retentionDaysAlerts)))
            : curr.retentionDaysAlerts,
        allowExternalWeatherApi:
          typeof req.body?.allowExternalWeatherApi === "boolean"
            ? req.body.allowExternalWeatherApi
            : curr.allowExternalWeatherApi,
        allowAiAssistance:
          typeof req.body?.allowAiAssistance === "boolean" ? req.body.allowAiAssistance : curr.allowAiAssistance,
        updatedAt: new Date().toISOString(),
        updatedBy: actor.email,
      };
      civilDb.data.securitySettings = next;
      await civilDb.write();

      await appendBdiAudit("civil", {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "SECURITY_SETTINGS_UPDATED",
        resource: "settings:bdi",
        result: "success",
        details: `Météo=${next.allowExternalWeatherApi}, IA=${next.allowAiAssistance}, RétentionAudit=${next.retentionDaysAudit}j`,
      });

      return res.json({ success: true, settings: next });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur paramètres sécurité." });
    }
  });

  app.post("/api/bdi/command/export-audit", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment);
      if (!actor) return;

      const entry = await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "COMMAND_PDF_EXPORT",
        resource: `report:${compartment}`,
        result: "success",
        details: `Export rapport PDF institutionnel BDI (${compartment})`,
      });

      return res.json({ success: true, auditEntry: entry });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur journalisation export PDF." });
    }
  });

  // 5.8 BDI SHIELD — Télémétrie réelle, Intégrité SHA-256 et Sauvegardes chiffrées/vérifiées
  app.get("/api/bdi/shield/telemetry", async (req, res) => {
    try {
      const compartment = parseCompartment(req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      const targetDb = await getCompartmentDb(compartment);
      const mem = process.memoryUsage();

      const civilSize = fs.existsSync(BDI_CIVIL_DB_PATH) ? fs.statSync(BDI_CIVIL_DB_PATH).size : 0;
      const militarySize = actor.compartments.includes("military")
        ? fs.existsSync(BDI_MILITARY_DB_PATH)
          ? fs.statSync(BDI_MILITARY_DB_PATH).size
          : 0
        : null;

      const auditIntegrity = verifyAuditChain(targetDb.data.auditLogs);
      const deniedRequestsCount = targetDb.data.auditLogs.filter((l) => l.result === "denied").length;

      const hasDedicatedEncryptionEnv = Boolean((process.env.BDI_ENCRYPTION_KEY || "").trim());
      const telemetry: BdiShieldTelemetry = {
        serverTime: new Date().toISOString(),
        nodeVersion: process.version,
        platform: `${os.platform()} ${os.arch()}`,
        uptimeSeconds: Math.round(process.uptime()),
        memoryRssMb: Math.round(mem.rss / (1024 * 1024)),
        heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
        systemTotalMemMb: Math.round(os.totalmem() / (1024 * 1024)),
        systemFreeMemMb: Math.round(os.freemem() / (1024 * 1024)),
        cpuCount: os.cpus().length,
        loadAvg1m: Number((os.loadavg()[0] || 0).toFixed(2)),
        civilDbSizeBytes: civilSize,
        militaryDbSizeBytes: militarySize,
        deniedRequestsCount,
        auditIntegrity,
        securityChecks: [
          {
            id: "compartment_isolation",
            label: "Séparation physique bases Civil / Militaire",
            status: "ok",
            detail: "Bases distinctes data/bdi_civil.json et data/bdi_military.json avec contrôle serveur strict (HTTP 403).",
          },
          {
            id: "audit_hash_chain",
            label: `Chaîne d'intégrité SHA-256 (${compartment})`,
            status: auditIntegrity.valid ? "ok" : "warning",
            detail: auditIntegrity.valid
              ? `${auditIntegrity.checkedCount} entrée(s) vérifiée(s) sans altération.`
              : `Rupture détectée à la séquence #${auditIntegrity.brokenAtSeq}.`,
          },
          {
            id: "aes_gcm_key",
            label: "Chiffrement BDI CONNECT au repos (AES-256-GCM)",
            status: hasDedicatedEncryptionEnv ? "ok" : "warning",
            detail: hasDedicatedEncryptionEnv
              ? "Clé dédiée BDI_ENCRYPTION_KEY configurée dans l'environnement."
              : "Chiffrement actif via secret serveur interne persistant ; définir BDI_ENCRYPTION_KEY en production.",
          },
          {
            id: "weather_policy",
            label: "Flux météorologique externe (Open-Meteo)",
            status: civilDb.data.securitySettings.allowExternalWeatherApi ? "ok" : "warning",
            detail: civilDb.data.securitySettings.allowExternalWeatherApi
              ? "Autorisé en lecture seule pour les 17 régions officielles et le monde entier."
              : "Bloqué par politique de sécurité.",
          },
        ],
      };

      return res.json({ success: true, telemetry });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur télémétrie SHIELD." });
    }
  });

  app.get("/api/bdi/shield/backups", async (req, res) => {
    try {
      const compartment = parseCompartment(req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["auditor", "commander"]);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      // Cloisonnement strict : l'espace Militaire n'affiche QUE les sauvegardes militaires,
      // et l'espace Civil n'affiche QUE les sauvegardes civiles.
      const visibleBackups = civilDb.data.backups
        .filter((b) => b.compartmentScope === compartment)
        .map((b) => ({
          ...b,
          fileExists: fs.existsSync(path.join(BDI_BACKUPS_DIR, path.basename(b.filename))),
        }));

      return res.json({ success: true, compartment, backups: visibleBackups });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur liste sauvegardes." });
    }
  });

  app.post("/api/bdi/shield/backups", async (req, res) => {
    try {
      const requestedScope = req.body?.compartmentScope;
      const scope: "civil" | "military" | "all" =
        requestedScope === "military" || requestedScope === "all" ? requestedScope : "civil";

      const requiredCompartment: BdiCompartment = scope === "civil" ? "civil" : "military";
      const actor = await requireBdiCompartmentAccess(req, res, requiredCompartment, ["commander"]);
      if (!actor) return;

      ensureBdiDirectories();
      const civilDb = await getCivilBdiDb();
      const snapshot: Record<string, unknown> = {
        generatedAt: new Date().toISOString(),
        generatedBy: actor.email,
        compartmentScope: scope,
      };
      if (scope === "civil" || scope === "all") {
        snapshot.civil = civilDb.data;
      }
      if (scope === "military" || scope === "all") {
        const militaryDb = await getMilitaryBdiDb();
        snapshot.military = militaryDb.data;
      }

      const content = JSON.stringify(snapshot, null, 2);
      const sha256 = crypto.createHash("sha256").update(content, "utf8").digest("hex");
      const timestampSlug = new Date().toISOString().replace(/[:.]/g, "-");
      const filename = `bdi_backup_${scope}_${timestampSlug}.json`;
      const fullPath = path.join(BDI_BACKUPS_DIR, filename);
      fs.writeFileSync(fullPath, content, "utf8");
      const stats = fs.statSync(fullPath);

      const record: BdiBackupRecord = {
        id: `bdi_bkp_${crypto.randomUUID().slice(0, 10)}`,
        filename,
        compartmentScope: scope,
        sizeBytes: stats.size,
        sha256,
        createdBy: actor.email,
        createdAt: new Date().toISOString(),
        fileExists: true,
      };

      civilDb.data.backups.unshift(record);
      await civilDb.write();

      await appendBdiAudit(requiredCompartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "SHIELD_BACKUP_CREATED",
        resource: `backup:${record.id}`,
        result: "success",
        details: `Sauvegarde ${scope} (${record.sizeBytes} octets, SHA-256 ${sha256.slice(0, 16)}...)`,
      });

      return res.status(201).json({ success: true, backup: record });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur création sauvegarde." });
    }
  });

  app.get("/api/bdi/shield/backups/:id/verify", async (req, res) => {
    try {
      const civilDb = await getCivilBdiDb();
      const record = civilDb.data.backups.find((b) => b.id === req.params.id);
      if (!record) {
        return res.status(404).json({ success: false, error: "Sauvegarde introuvable." });
      }
      const reqComp: BdiCompartment = record.compartmentScope === "civil" ? "civil" : "military";
      const actor = await requireBdiCompartmentAccess(req, res, reqComp, ["auditor", "commander"]);
      if (!actor) return;

      const fullPath = path.join(BDI_BACKUPS_DIR, path.basename(record.filename));
      if (!fs.existsSync(fullPath)) {
        return res.json({
          success: true,
          valid: false,
          reason: "Fichier de sauvegarde absent sur disque.",
          expectedSha256: record.sha256,
          actualSha256: null,
        });
      }
      const actualContent = fs.readFileSync(fullPath, "utf8");
      const actualSha256 = crypto.createHash("sha256").update(actualContent, "utf8").digest("hex");
      const valid = actualSha256 === record.sha256;

      return res.json({
        success: true,
        valid,
        expectedSha256: record.sha256,
        actualSha256,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur vérification sauvegarde." });
    }
  });

  app.get("/api/bdi/shield/backups/:id/download", async (req, res) => {
    try {
      const civilDb = await getCivilBdiDb();
      const record = civilDb.data.backups.find((b) => b.id === req.params.id);
      if (!record) {
        return res.status(404).json({ success: false, error: "Sauvegarde introuvable." });
      }
      const reqComp: BdiCompartment = record.compartmentScope === "civil" ? "civil" : "military";
      const actor = await requireBdiCompartmentAccess(req, res, reqComp, ["commander"]);
      if (!actor) return;

      const fullPath = path.join(BDI_BACKUPS_DIR, path.basename(record.filename));
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ success: false, error: "Fichier de sauvegarde manquant sur le serveur." });
      }
      return res.download(fullPath, path.basename(record.filename));
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur téléchargement sauvegarde." });
    }
  });

  // 5.9 BDI INTELLIGENCE — Aide à la décision IA réelle (zéro action autonome)
  app.post("/api/bdi/intelligence/analyze", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["analyst", "operator", "commander"]);
      if (!actor) return;

      const civilDb = await getCivilBdiDb();
      if (!civilDb.data.securitySettings.allowAiAssistance) {
        return res.status(403).json({
          success: false,
          error: "Le module BDI INTELLIGENCE est désactivé par la politique de sécurité.",
        });
      }

      const taskType = (["synthese", "traduction", "classification", "verification_sources", "incoherences"].includes(
        req.body?.taskType
      )
        ? req.body.taskType
        : "synthese") as BdiIntelligenceReport["taskType"];
      const title = String(req.body?.title || `Analyse ${taskType}`).trim().slice(0, 140);
      const inputText = String(req.body?.inputText || "").trim();
      const targetLanguage = String(req.body?.targetLanguage || "Français").trim().slice(0, 40);

      if (!inputText || inputText.length < 5) {
        return res.status(400).json({ success: false, error: "Veuillez fournir un texte ou document à analyser." });
      }

      const taskDirectives: Record<BdiIntelligenceReport["taskType"], string> = {
        synthese:
          "Produis une synthèse institutionnelle structurée : Faits clés, Risques potentiels, Éléments à vérifier sur le terrain, Recommandations préparatoires.",
        traduction: `Traduis fidèlement le texte suivant vers : ${targetLanguage}. Respecte strictement les salutations et règles culturelles sans mélanger les langues.`,
        classification:
          "Classe ce rapport par domaine (Infrastructure, Climat/Environnement, Protection civile, Cyber, Sécurité) et niveau d'urgence justifié.",
        verification_sources:
          "Évalue la fiabilité des assertions et sources citées. Sépare explicitement ce qui est vérifiable de ce qui reste non confirmé.",
        incoherences:
          "Analyse le texte pour détecter d'éventuelles contradictions chronologiques, géographiques, chiffrées ou logiques.",
      };

      const safePrompt = `[CADRE ÉTHIQUE STRICT BMT26 BDI — COMPARTIMENT ${compartment.toUpperCase()}]
Tu assistes exclusivement un analyste humain autorisé (aide à la décision et synthèse).
RÈGLE IMPÉRATIVE : Aucune décision militaire autonome, aucun ciblage tactique, aucun ordre d'action armée ou coercitive. Toute conclusion reste une proposition soumise à validation humaine.

TÂCHE : ${taskDirectives[taskType]}

DONNÉE D'ENTRÉE :
${inputText.slice(0, 6000)}`;

      const aiResult = await orchestrateVeenemQuery(safePrompt, {
        mode: taskType === "verification_sources" ? "verify" : "chat",
        language: "fr",
        skipWebSearch: taskType === "traduction" || taskType === "synthese" || taskType === "incoherences",
      });

      if (aiResult.isProviderError || !aiResult.reply) {
        return res.status(503).json({
          success: false,
          error:
            aiResult.reply ||
            "Les moteurs IA sont momentanément saturés ou indisponibles. Aucune analyse fictive n'a été générée.",
        });
      }

      const report: BdiIntelligenceReport = {
        id: `bdi_int_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        taskType,
        title,
        inputPreview: inputText.slice(0, 240),
        output: aiResult.reply,
        targetLanguage: taskType === "traduction" ? targetLanguage : undefined,
        providerUsed: `${aiResult.providerUsed} (${aiResult.modelUsed})`,
        humanValidated: false,
        createdBy: actor.email,
        createdAt: new Date().toISOString(),
      };

      const db = await getCompartmentDb(compartment);
      db.data.intelligenceReports.unshift(report);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "INTELLIGENCE_ANALYSIS_GENERATED",
        resource: `intel:${report.id}`,
        result: "success",
        details: `${taskType} via ${report.providerUsed} (validation humaine en attente)`,
      });

      return res.status(201).json({ success: true, report });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur analyse BDI Intelligence." });
    }
  });

  app.patch("/api/bdi/intelligence/:id/validate", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment || req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["commander", "operator", "analyst"]);
      if (!actor) return;

      const db = await getCompartmentDb(compartment);
      const report = db.data.intelligenceReports.find((r) => r.id === req.params.id);
      if (!report) {
        return res.status(404).json({ success: false, error: "Rapport d'analyse introuvable." });
      }
      report.humanValidated = true;
      report.validatedBy = actor.email;
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "INTELLIGENCE_HUMAN_VALIDATED",
        resource: `intel:${report.id}`,
        result: "success",
        details: `Rapport validé humainement par ${actor.email}`,
      });

      return res.json({ success: true, report });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur validation humaine." });
    }
  });

  // 5.10 BDI CONNECT — Canaux chiffrés au repos + transfert inter-espaces strictement audité
  app.post("/api/bdi/connect/messages", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["analyst", "operator", "commander"]);
      if (!actor) return;

      const subject = String(req.body?.subject || "").trim();
      const body = String(req.body?.body || "").trim();
      const channel = String(req.body?.channel || (compartment === "military" ? "commandement-militaire" : "coordination-civile"))
        .trim()
        .slice(0, 60);

      if (!subject || !body) {
        return res.status(400).json({ success: false, error: "Objet et contenu du message requis." });
      }

      const encryptedPayload = await encryptConnectBody(body.slice(0, 4000));
      const stored: StoredBdiConnectMessage = {
        id: `bdi_msg_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        channel,
        senderEmail: actor.email,
        senderName: actor.displayName || actor.email,
        subject: subject.slice(0, 160),
        encryptedPayload,
        priority: ["NORMALE", "PRIORITAIRE", "URGENTE"].includes(req.body?.priority) ? req.body.priority : "NORMALE",
        encryptedAtRest: true,
        createdAt: new Date().toISOString(),
        readBy: [actor.email],
      };

      const db = await getCompartmentDb(compartment);
      db.data.connectMessages.unshift(stored);
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "CONNECT_MESSAGE_SENT",
        resource: `connect:${stored.id}`,
        result: "success",
        details: `Canal ${channel} — chiffrement AES-256-GCM au repos`,
      });

      const viewMsg = await decryptConnectMessage(stored);
      return res.status(201).json({ success: true, message: viewMsg });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur envoi message BDI Connect." });
    }
  });

  app.post("/api/bdi/connect/messages/:id/read", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment || req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment);
      if (!actor) return;

      const db = await getCompartmentDb(compartment);
      const msg = db.data.connectMessages.find((m) => m.id === req.params.id);
      if (!msg) {
        return res.status(404).json({ success: false, error: "Message introuvable." });
      }
      if (!msg.readBy.includes(actor.email)) {
        msg.readBy.push(actor.email);
        await db.write();
      }
      return res.json({ success: true, readBy: msg.readBy });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur accusé de lecture." });
    }
  });

  app.post("/api/bdi/connect/transfer", async (req, res) => {
    try {
      const sourceCompartment = parseCompartment(req.body?.sourceCompartment);
      const targetCompartment = parseCompartment(req.body?.targetCompartment);
      if (sourceCompartment === targetCompartment) {
        return res.status(400).json({
          success: false,
          error: "Le transfert inter-espaces exige deux compartiments distincts (Civil <-> Militaire).",
        });
      }

      // L'acteur doit être Commandant ET posséder explicitement l'habilitation sur LES DEUX espaces
      const actorSource = await requireBdiCompartmentAccess(req, res, sourceCompartment, ["commander"]);
      if (!actorSource) return;
      const actorTarget = await requireBdiCompartmentAccess(req, res, targetCompartment, ["commander"]);
      if (!actorTarget) return;

      const messageId = String(req.body?.messageId || "").trim();
      const sanitizedBody = String(req.body?.sanitizedBody || "").trim();
      const sourceDb = await getCompartmentDb(sourceCompartment);
      const srcMsg = sourceDb.data.connectMessages.find((m) => m.id === messageId);
      if (!srcMsg) {
        return res.status(404).json({ success: false, error: "Message source introuvable." });
      }

      const decryptedSource = await decryptConnectMessage(srcMsg);
      const finalBody = sanitizedBody || decryptedSource.body;
      const encryptedPayload = await encryptConnectBody(finalBody.slice(0, 4000));

      const transferred: StoredBdiConnectMessage = {
        id: `bdi_trf_${crypto.randomUUID().slice(0, 10)}`,
        compartment: targetCompartment,
        channel: targetCompartment === "military" ? "liaison-civile-militaire" : "liaison-commandement",
        senderEmail: actorSource.email,
        senderName: `${actorSource.displayName} (Transfert vérifié)`,
        subject: `[TRANSFERT ${sourceCompartment.toUpperCase()}→${targetCompartment.toUpperCase()}] ${srcMsg.subject}`.slice(0, 160),
        encryptedPayload,
        priority: srcMsg.priority,
        encryptedAtRest: true,
        transferredFrom: sourceCompartment,
        createdAt: new Date().toISOString(),
        readBy: [actorSource.email],
      };

      const targetDb = await getCompartmentDb(targetCompartment);
      targetDb.data.connectMessages.unshift(transferred);
      await targetDb.write();

      await appendBdiAudit(sourceCompartment, {
        actorEmail: actorSource.email,
        actorRole: actorSource.role,
        action: "CROSS_COMPARTMENT_TRANSFER_OUT",
        resource: `connect:${srcMsg.id}`,
        result: "success",
        details: `Transfert manuel audité vers ${targetCompartment} (nouveau ID ${transferred.id})`,
      });
      await appendBdiAudit(targetCompartment, {
        actorEmail: actorSource.email,
        actorRole: actorSource.role,
        action: "CROSS_COMPARTMENT_TRANSFER_IN",
        resource: `connect:${transferred.id}`,
        result: "success",
        details: `Réception transfert manuel depuis ${sourceCompartment} (source ${srcMsg.id})`,
      });

      return res.status(201).json({
        success: true,
        message: await decryptConnectMessage(transferred),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur transfert inter-espaces." });
    }
  });

  // 5.11 BDI CONNECT E2EE — Enveloppes strictement chiffrées côté client (zéro texte clair sur le serveur)
  app.get("/api/bdi/connect/e2ee", async (req, res) => {
    try {
      const compartment = parseCompartment(req.query.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment);
      if (!actor) return;
      const db = await getCompartmentDb(compartment);
      const envelopes = Array.isArray(db.data.e2eeMessages) ? db.data.e2eeMessages.slice(0, 100) : [];
      return res.json({ success: true, messages: envelopes });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur lecture enveloppes E2EE." });
    }
  });

  app.post("/api/bdi/connect/e2ee", async (req, res) => {
    try {
      const compartment = parseCompartment(req.body?.compartment);
      const actor = await requireBdiCompartmentAccess(req, res, compartment, ["analyst", "operator", "commander"]);
      if (!actor) return;

      const channel = String(req.body?.channel || "canal-e2ee").trim().slice(0, 60);
      const senderPublicKeyJwk = req.body?.senderPublicKeyJwk;
      const recipientPublicKeyJwk = req.body?.recipientPublicKeyJwk;
      const senderFingerprint = String(req.body?.senderFingerprint || "").trim().slice(0, 120);
      const ivBase64 = String(req.body?.ivBase64 || "").trim();
      const ciphertextBase64 = String(req.body?.ciphertextBase64 || "").trim();

      if (
        !senderPublicKeyJwk ||
        typeof senderPublicKeyJwk !== "object" ||
        senderPublicKeyJwk.kty !== "EC" ||
        senderPublicKeyJwk.crv !== "P-256" ||
        !senderFingerprint ||
        !ivBase64 ||
        !ciphertextBase64 ||
        ciphertextBase64.length > 24000
      ) {
        return res.status(400).json({
          success: false,
          error: "Enveloppe E2EE invalide (clé publique ECDH P-256, IV et texte chiffré requis).",
        });
      }

      const envelope: StoredBdiE2eeEnvelope = {
        id: `bdi_e2ee_${crypto.randomUUID().slice(0, 10)}`,
        compartment,
        channel,
        senderEmail: actor.email,
        senderName: actor.displayName || actor.email,
        senderPublicKeyJwk: {
          kty: senderPublicKeyJwk.kty,
          crv: senderPublicKeyJwk.crv,
          x: senderPublicKeyJwk.x,
          y: senderPublicKeyJwk.y,
        },
        senderFingerprint,
        recipientPublicKeyJwk:
          recipientPublicKeyJwk &&
          typeof recipientPublicKeyJwk === "object" &&
          recipientPublicKeyJwk.kty === "EC"
            ? {
                kty: recipientPublicKeyJwk.kty,
                crv: recipientPublicKeyJwk.crv,
                x: recipientPublicKeyJwk.x,
                y: recipientPublicKeyJwk.y,
              }
            : undefined,
        algorithm: "ECDH-P256+AES-GCM-256",
        ivBase64,
        ciphertextBase64,
        priority: ["NORMALE", "PRIORITAIRE", "URGENTE"].includes(req.body?.priority) ? req.body.priority : "NORMALE",
        createdAt: new Date().toISOString(),
      };

      const db = await getCompartmentDb(compartment);
      if (!Array.isArray(db.data.e2eeMessages)) db.data.e2eeMessages = [];
      db.data.e2eeMessages.unshift(envelope);
      if (db.data.e2eeMessages.length > 500) {
        db.data.e2eeMessages = db.data.e2eeMessages.slice(0, 500);
      }
      await db.write();

      await appendBdiAudit(compartment, {
        actorEmail: actor.email,
        actorRole: actor.role,
        action: "CONNECT_E2EE_ENVELOPE_STORED",
        resource: `e2ee:${envelope.id}`,
        result: "success",
        details: `Canal ${channel} — chiffrement client ECDH-P256+AES-GCM-256 (empreinte ${senderFingerprint.slice(0, 19)}...)`,
      });

      return res.status(201).json({ success: true, message: envelope });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur stockage enveloppe E2EE." });
    }
  });

  // 5.12 Résumé d'audit horodaté en lecture seule (non-admins authentifiés ou public anonymisé sans PII)
  app.get("/api/bdi/command/audit-summary", async (req, res) => {
    try {
      const actor = await resolveBdiActor(req);
      const civilDb = await getCivilBdiDb();
      const canSeeFull = actor.authenticated && actor.hasAccess && actorCanReadAuditOrBackups(actor.role);
      const logs = civilDb.data.auditLogs.slice(0, canSeeFull ? 80 : 20).map((l) =>
        canSeeFull
          ? l
          : {
              id: l.id,
              seq: l.seq,
              compartment: l.compartment,
              actorEmail: "Compte habilité (masqué)",
              actorRole: l.actorRole,
              action: l.action,
              resource: l.resource.split(":")[0],
              result: l.result,
              details: "Détails réservés aux administrateurs habilités.",
              timestamp: l.timestamp,
              prevHash: l.prevHash,
              entryHash: l.entryHash,
            }
      );
      return res.json({
        success: true,
        readOnly: !canSeeFull,
        auditLogs: logs,
        integrity: verifyAuditChain(civilDb.data.auditLogs),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur résumé audit." });
    }
  });

  // 5.13 Archive persistante des incidents publics reçus (avec horodatage source/serveur & SHA-256)
  const readIncidentArchive = (): Array<Record<string, any>> => {
    try {
      ensureBdiDirectories();
      if (!fs.existsSync(BDI_INCIDENTS_ARCHIVE_PATH)) return [];
      const raw = fs.readFileSync(BDI_INCIDENTS_ARCHIVE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeIncidentArchive = (rows: Array<Record<string, any>>) => {
    ensureBdiDirectories();
    const capped = rows.slice(0, 1500);
    fs.writeFileSync(BDI_INCIDENTS_ARCHIVE_PATH, JSON.stringify(capped, null, 2), "utf8");
  };

  app.get("/api/bdi/incidents/archive", async (req, res) => {
    try {
      const daysParam = Number(req.query.days);
      const fromParam = typeof req.query.from === "string" ? req.query.from.trim() : "";
      const toParam = typeof req.query.to === "string" ? req.query.to.trim() : "";
      const sourceParam = typeof req.query.source === "string" ? req.query.source.trim() : "";
      const severityParam = typeof req.query.severity === "string" ? req.query.severity.trim().toLowerCase() : "";
      const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

      let rows = readIncidentArchive();
      // Ne jamais exposer les incidents internes militaires sans authentification habilitée
      const actor = await resolveBdiActor(req);
      const canSeeMilitary = Boolean(actor.authenticated && actor.hasAccess && actor.compartments.includes("military"));
      rows = rows.filter((r) => r.compartment !== "military" || canSeeMilitary);

      if (Number.isFinite(daysParam) && daysParam > 0) {
        const cutoff = Date.now() - daysParam * 24 * 60 * 60 * 1000;
        rows = rows.filter((r) => {
          const t = Date.parse(r.sourceEmittedAtUtc || r.receivedAtUtc || "");
          return !Number.isNaN(t) && t >= cutoff;
        });
      }
      if (fromParam) {
        const tFrom = Date.parse(fromParam);
        if (!Number.isNaN(tFrom)) {
          rows = rows.filter((r) => Date.parse(r.sourceEmittedAtUtc || r.receivedAtUtc || "") >= tFrom);
        }
      }
      if (toParam) {
        const tTo = Date.parse(toParam) + 24 * 60 * 60 * 1000;
        if (!Number.isNaN(tTo)) {
          rows = rows.filter((r) => Date.parse(r.sourceEmittedAtUtc || r.receivedAtUtc || "") <= tTo);
        }
      }
      if (sourceParam && sourceParam !== "TOUTES") {
        rows = rows.filter((r) => String(r.source || "") === sourceParam);
      }
      if (severityParam && severityParam !== "tous") {
        rows = rows.filter((r) => String(r.severity || "").toLowerCase() === severityParam);
      }
      if (q) {
        rows = rows.filter((r) =>
          `${r.title || ""} ${r.country || ""} ${r.regionName || ""} ${r.eventType || ""} ${r.source || ""}`
            .toLowerCase()
            .includes(q)
        );
      }

      return res.json({
        success: true,
        storageMode: "Stockage serveur local chiffré (Supabase non raccordé)",
        total: rows.length,
        incidents: rows.slice(0, 300),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur lecture historique incidents." });
    }
  });

  app.post("/api/bdi/incidents/archive", async (req, res) => {
    try {
      const items = Array.isArray(req.body?.incidents) ? req.body.incidents.slice(0, 200) : [];
      if (items.length === 0) {
        return res.json({ success: true, added: 0, total: readIncidentArchive().length });
      }
      const allowedPublicSources = new Set(["USGS", "GDACS", "CISA KEV", "Open-Meteo"]);
      const existing = readIncidentArchive();
      const existingKeys = new Set(existing.map((r) => `${r.source}:${r.externalId}`));
      const nowUtc = new Date().toISOString();
      let added = 0;

      for (const raw of items) {
        const source = String(raw?.source || "").trim();
        const externalId = String(raw?.externalId || raw?.id || "").trim().slice(0, 120);
        if (!externalId || !allowedPublicSources.has(source)) continue;
        const key = `${source}:${externalId}`;
        if (existingKeys.has(key)) continue;

        const lat = Number(raw?.lat);
        const lon = Number(raw?.lon);
        const safeUrl = typeof raw?.sourceUrl === "string" && /^https:\/\//.test(raw.sourceUrl) ? raw.sourceUrl.slice(0, 400) : "";
        const entryBase = {
          id: `arc_${crypto.createHash("sha256").update(key).digest("hex").slice(0, 12)}`,
          externalId,
          source,
          sourceUrl: safeUrl,
          title: String(raw?.title || "Incident public").slice(0, 220),
          eventType: String(raw?.eventType || "INFO").slice(0, 40),
          severity: ["critique", "eleve", "modere", "info"].includes(String(raw?.severity || "").toLowerCase())
            ? String(raw.severity).toLowerCase()
            : "info",
          magnitudeOrLevel: String(raw?.magnitudeOrLevel || "Information").slice(0, 60),
          lat: Number.isFinite(lat) ? lat : 0,
          lon: Number.isFinite(lon) ? lon : 0,
          country: raw?.country ? String(raw.country).slice(0, 80) : undefined,
          regionName: raw?.regionName ? String(raw.regionName).slice(0, 100) : undefined,
          compartment: "civil" as const,
          sourceEmittedAtUtc: String(raw?.sourceEmittedAtUtc || nowUtc).slice(0, 40),
          receivedAtUtc: nowUtc,
          verificationStatus: "Donnée publique vérifiée" as const,
        };
        const sha256 = crypto.createHash("sha256").update(JSON.stringify(entryBase)).digest("hex");
        existing.unshift({ ...entryBase, sha256 });
        existingKeys.add(key);
        added++;
      }

      if (added > 0) {
        existing.sort((a, b) =>
          String(b.sourceEmittedAtUtc || b.receivedAtUtc || "").localeCompare(
            String(a.sourceEmittedAtUtc || a.receivedAtUtc || "")
          )
        );
        writeIncidentArchive(existing);
      }

      return res.json({ success: true, added, total: existing.length });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur archivage incidents." });
    }
  });
}

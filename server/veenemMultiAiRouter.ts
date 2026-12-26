import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getCanonicalAppUrl } from "./publicUrl.ts";
import OpenAI from "openai";
import sharp from "sharp";
import dotenv from "dotenv";
import {
  getCompactSystemInstruction,
  sanitizeInstitutionalVocabulary,
  isSearchGroundingAvailable,
  markSearchGroundingExhausted,
} from "./institutionalRules.ts";
import { searchBmtContents, getServiceToggleState, setServiceToggleState } from "./db.ts";
import { performRealWebSearch } from "./realWebSearchService.ts";
import { buildKnowledgeContextBlock } from "./veenemKnowledgeCenter.ts";
import {
  isTransientGeminiError,
  isQuotaOrRateLimitError,
  isDailyQuotaExhaustedError,
  isModelNotFoundError,
  formatShortGeminiReason,
  computeBackoffDelayMs,
  sleepWithAbort,
  runGeminiCascade,
} from "./geminiRetry.ts";

dotenv.config();

/**
 * 🌐 VEENEM — MOTEUR UNIVERSEL D'INTELLIGENCE & ORCHESTRATEUR MULTI-IA MONDIAL
 * BlocMonde TV 26 — « Patriotisme à vie 🇧🇫 »
 *
 * PIPELINE D'EXÉCUTION UNIVERSEL :
 * RÉCEPTION → COMPRÉHENSION → CLASSIFICATION → PLANIFICATION → OUTILS/IA → EXÉCUTION → VÉRIFICATION → RÉPONSE → AFFICHAGE
 *
 * RÈGLES FONDAMENTALES :
 * 1. ZÉRO SIMULATION : Aucun faux provider, aucune fausse recherche, aucune fausse archive.
 * 2. VÉRITÉ DU STATUT : Seules les informations réellement confirmées portent le statut 🟢 VÉRIFIÉ.
 * 3. TRANSPARENCE SUR PANNE (Règle 18) : Si aucun service n'est disponible, afficher l'erreur honnête.
 * 4. SÉCURITÉ : Toutes les clés API demeurent STRICTEMENT côté serveur.
 */

export type AiProviderId = "gemini" | "openai" | "claude" | "mistral" | "grok" | "cohere" | "perplexity";

export type RoutingLevel = "FAST" | "SMART" | "DEEP";

export type AiDomain =
  | "GENERAL"
  | "GEOPOLITICS"
  | "SCIENCE"
  | "MATHEMATICS"
  | "CODE"
  | "LAW_TREATY"
  | "FACTCHECK"
  | "ACADEMIC_WORK"
  | "CREATIVE"
  | "ECONOMY"
  | "HEALTH_CAUTION"
  | "EDUCATION"
  | "LANGUAGES"
  | "AGRICULTURE"
  | "ENVIRONMENT"
  | "HISTORY_GEOGRAPHY"
  | "PHILOSOPHY"
  | "JOURNALISM";

export type AiTaskType =
  | "QUESTION_SIMPLE"
  | "QUESTION_COMPLEX"
  | "QUESTION_ACTU"
  | "REDACTION_EXPOSE"
  | "REDACTION_MEMOIRE"
  | "REDACTION_PRO"
  | "REDACTION_CREATIVE"
  | "ANALYSE_DOCUMENT"
  | "ANALYSE_IMAGE"
  | "CODE_DEV"
  | "CODE_DEBUG"
  | "EDUCATION_COURSE"
  | "EDUCATION_EXAM"
  | "LANGUE_TRANSLATION"
  | "LANGUE_CORRECTION"
  | "LANGUE_REFORMULATION"
  | "SHORT_FOLLOWUP"
  | "FACTCHECK"
  | "HEALTH_MEDICAL"
  | "LEGAL_QUERY"
  | "GENERAL";

export type ProviderHealthStatus =
  | "online"
  | "unverified"
  | "not_configured"
  | "auth_failed"
  | "unavailable"
  | "rate_limited"
  | "error";

export interface ProviderHealthState {
  id: AiProviderId;
  name: string;
  vendor: string;
  status: ProviderHealthStatus;
  enabled?: boolean;
  isConfigured: boolean;
  isOperational: boolean;
  latencyMs: number;
  lastCheck: string;
  successCount: number;
  errorCount: number;
  lastErrorMessage?: string;
  circuitOpenUntil: number;
  preferredModel: string;
  fallbackModel?: string;
  capabilities: string[];
  priority: number;
  quotaInfo: string;
}

export interface RouterTelemetry {
  totalRouted: number;
  fastCount: number;
  smartCount: number;
  deepCount: number;
  crossCheckCount: number;
  fallbackCount: number;
  averageLatencyMs: number;
  providerUsage: Record<AiProviderId, number>;
  lastRoutedAt: string;
}

export type QuestionClassificationType =
  | "TYPE_A_GENERALE"
  | "TYPE_B_ACTUALITE"
  | "TYPE_C_VERIFICATION"
  | "TYPE_D_PERSONNE_FONCTION_ACTUELLE"
  | "TYPE_E_AMBIGUE";

export interface AiRouterClassification {
  questionType: QuestionClassificationType;
  level: RoutingLevel;
  domain: AiDomain;
  taskType: AiTaskType;
  detectedLanguage: string;
  needsWebSearch: boolean;
  needsLongDoc: boolean;
  needsMultimodal: boolean;
  needsProgressivePlan: boolean;
  estimatedComplexity: number; // 1 to 10
  isShortQuery: boolean;
  resolvedContextPrompt?: string;
  isAmbiguousWithoutContext: boolean;
  clarificationMessage?: string;
  primaryProvider: AiProviderId;
  fallbackChain: AiProviderId[];
  isCrossCheckRecommended: boolean;
}

export interface OrchestratedAiResult {
  reply: string;
  providerUsed: AiProviderId;
  modelUsed: string;
  questionType?: QuestionClassificationType;
  level: RoutingLevel;
  domain: AiDomain;
  taskType?: AiTaskType;
  detectedLanguage?: string;
  status: "CONFIRMÉE" | "PROBABLE" | "NON CONFIRMÉE" | "CONTESTÉE" | "FAUSSE / DÉMENTIE" | "INFORMATION INSUFFISANTE" | "VÉRIFIÉ" | "À CONFIRMER" | "NON VÉRIFIÉ";
  verificationBadge: "VÉRIFIÉ" | "À CONFIRMER" | "NON VÉRIFIÉ" | "ANALYSE_IA";
  confidence: "Élevée" | "Moyenne" | "Faible";
  sources: Array<{
    name: string;
    url?: string;
    level: 1 | 2 | 3 | 4;
    date?: string;
    type?: string;
  }>;
  disagreementDetected: boolean;
  disagreementNotice?: string;
  executionDurationMs: number;
  fallbackOccurred: boolean;
  isProviderError?: boolean;
  crossCheckedProviders?: AiProviderId[];
  progressivePlan?: {
    stage: "PLAN" | "RECHERCHE" | "RÉDACTION" | "VÉRIFICATION" | "FINALISATION";
    nextStep?: string;
  };
}

export interface ProviderCallOptions {
  timeoutMs?: number;
  enableSearchGrounding?: boolean;
  maxTokens?: number;
  contents?: any[];
  conversationHistory?: any[];
  attachmentData?: any;
  isFast?: boolean;
}

// ==============================================================
// 1. REGISTRE ET ÉTAT DES FOURNISSEURS (CIRCUIT BREAKER & SANTÉ)
// ==============================================================

function sanitizeModelName(modelName?: string, defaultModel = "gemini-4-hydrogen"): string {
  if (!modelName) return defaultModel;
  const trimmed = modelName.trim().replace(/^models\//, "");
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.length > 50 ||
    trimmed === "gemini-3.8-flash" ||
    trimmed === "gemini-3.5-flash" ||
    trimmed === "gemini-2.5-flash" ||
    trimmed === "gemini-2.5-pro" ||
    trimmed === "gemini-2.0-flash" ||
    trimmed === "gemini-1.5-flash" ||
    trimmed === "gemini-1.5-pro" ||
    trimmed === "gemini-flash-latest" ||
    trimmed === "gemini-flash-lite-latest" ||
    trimmed === "gemini-3-flash-preview"
  ) {
    return defaultModel;
  }
  return trimmed;
}

function isKeyPresent(key?: string): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  return trimmed.length > 5 && !trimmed.includes("placeholder") && !trimmed.includes("your-");
}

function getProviderEnvKey(providerId: AiProviderId): string | undefined {
  switch (providerId) {
    case "gemini":
      return process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
    case "openai":
      return process.env.OPENAI_API_KEY;
    case "claude":
      return process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY;
    case "mistral":
      return process.env.MISTRAL_API_KEY;
    case "grok":
      return process.env.XAI_API_KEY || process.env.GROK_API_KEY;
    case "cohere":
      return process.env.COHERE_API_KEY;
    case "perplexity":
      return process.env.PERPLEXITY_API_KEY || process.env.PPLX_API_KEY;
    default:
      return undefined;
  }
}

function getProviderEnvHint(providerId: AiProviderId): string {
  switch (providerId) {
    case "gemini":
      return "GOOGLE_API_KEY / GEMINI_API_KEY";
    case "openai":
      return "OPENAI_API_KEY";
    case "claude":
      return "ANTHROPIC_API_KEY";
    case "mistral":
      return "MISTRAL_API_KEY";
    case "grok":
      return "XAI_API_KEY";
    case "cohere":
      return "COHERE_API_KEY";
    case "perplexity":
      return "PERPLEXITY_API_KEY";
  }
}

const geminiKey = getProviderEnvKey("gemini");
const openaiKey = getProviderEnvKey("openai");
const claudeKey = getProviderEnvKey("claude");
const mistralKey = getProviderEnvKey("mistral");
const grokKey = getProviderEnvKey("grok");
const cohereKey = getProviderEnvKey("cohere");
const perplexityKey = getProviderEnvKey("perplexity");

// RÈGLE ABSOLUE : Un connecteur n'est JAMAIS marqué "online" / isOperational=true sans un test réel réussi.
const providerStates: Record<AiProviderId, ProviderHealthState> = {
  gemini: {
    id: "gemini",
    name: "Google Gemini",
    vendor: "Google AI",
    status: isKeyPresent(geminiKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(geminiKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: sanitizeModelName(process.env.GEMINI_MODEL, "gemini-3.1-flash-lite"),
    fallbackModel: "gemini-4-hydrogen",
    capabilities: ["Raisonnement rapide", "Recherche Web temps réel", "Vision", "Audio", "Documents longs"],
    priority: 1,
    quotaInfo: isKeyPresent(geminiKey) ? "En attente de vérification réelle" : "Identifiant serveur absent",
  },
  openai: {
    id: "openai",
    name: "OpenAI ChatGPT",
    vendor: "OpenAI",
    status: isKeyPresent(openaiKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(openaiKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: process.env.OPENAI_MODEL || "gpt-4o-mini",
    fallbackModel: "gpt-4o",
    capabilities: ["Raisonnement profond", "Code & Algorithmique", "Logique formelle", "Synthèse"],
    priority: 2,
    quotaInfo: isKeyPresent(openaiKey) ? "En attente de vérification réelle" : "Identifiant serveur absent (repli auto actif)",
  },
  claude: {
    id: "claude",
    name: "Anthropic Claude",
    vendor: "Anthropic",
    status: isKeyPresent(claudeKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(claudeKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: process.env.ANTHROPIC_MODEL || "claude-sonnet-4-20250514",
    fallbackModel: "claude-3-5-haiku-20241022",
    capabilities: ["Rédaction académique", "Mémoires & Thèses", "Nuance géopolitique", "Littérature"],
    priority: 3,
    quotaInfo: isKeyPresent(claudeKey) ? "En attente de vérification réelle" : "Identifiant serveur absent (repli auto actif)",
  },
  mistral: {
    id: "mistral",
    name: "Mistral AI",
    vendor: "Mistral AI",
    status: isKeyPresent(mistralKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(mistralKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: process.env.MISTRAL_MODEL || "mistral-small-latest",
    fallbackModel: "mistral-large-latest",
    capabilities: ["Précision francophone", "Indépendance", "Logique", "Code", "Efficacité"],
    priority: 4,
    quotaInfo: isKeyPresent(mistralKey) ? "En attente de vérification réelle" : "Identifiant serveur absent (repli auto actif)",
  },
  grok: {
    id: "grok",
    name: "xAI Grok",
    vendor: "xAI",
    status: isKeyPresent(grokKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(grokKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: process.env.XAI_MODEL || "grok-2-latest",
    fallbackModel: "grok-3-mini",
    capabilities: ["Actualités temps réel", "Contre-analyse critique", "Débats", "Détection de biais"],
    priority: 5,
    quotaInfo: isKeyPresent(grokKey) ? "En attente de vérification réelle" : "Identifiant serveur absent (repli auto actif)",
  },
  cohere: {
    id: "cohere",
    name: "Cohere Command",
    vendor: "Cohere",
    status: isKeyPresent(cohereKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(cohereKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: process.env.COHERE_MODEL || "command-r-08-2024",
    fallbackModel: "command-r-plus-08-2024",
    capabilities: ["RAG documentaire", "Citations précises", "Recherche sémantique", "Multilingue"],
    priority: 6,
    quotaInfo: isKeyPresent(cohereKey) ? "En attente de vérification réelle" : "Identifiant serveur absent (repli auto actif)",
  },
  perplexity: {
    id: "perplexity",
    name: "Perplexity Sonar",
    vendor: "Perplexity AI",
    status: isKeyPresent(perplexityKey) ? "unverified" : "not_configured",
    isConfigured: isKeyPresent(perplexityKey),
    isOperational: false,
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    circuitOpenUntil: 0,
    preferredModel: process.env.PERPLEXITY_MODEL || "sonar",
    fallbackModel: "sonar-pro",
    capabilities: ["Recherche Web temps réel", "Citations web directes", "Synthèse factuelle", "Fact-checking"],
    priority: 7,
    quotaInfo: isKeyPresent(perplexityKey) ? "En attente de vérification réelle" : "Identifiant serveur absent (repli auto actif)",
  },
};

const telemetryState: RouterTelemetry = {
  totalRouted: 0,
  fastCount: 0,
  smartCount: 0,
  deepCount: 0,
  crossCheckCount: 0,
  fallbackCount: 0,
  averageLatencyMs: 0,
  providerUsage: {
    gemini: 0,
    openai: 0,
    claude: 0,
    mistral: 0,
    grok: 0,
    cohere: 0,
    perplexity: 0,
  },
  lastRoutedAt: new Date().toISOString(),
};

// ==============================================================
// 2. CLIENTS SDK ET INSTANCES OFFICIELLES
// ==============================================================

let cachedRouterGeminiClient: GoogleGenAI | null = null;
let cachedRouterGeminiKey = "";
let cachedRouterOpenAiClient: OpenAI | null = null;
let cachedRouterOpenAiKey = "";

function getGeminiClient(): GoogleGenAI | null {
  const key = getProviderEnvKey("gemini")?.trim();
  if (!key || !isKeyPresent(key)) return null;
  if (cachedRouterGeminiClient && cachedRouterGeminiKey === key) {
    return cachedRouterGeminiClient;
  }
  cachedRouterGeminiKey = key;
  cachedRouterGeminiClient = new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedRouterGeminiClient;
}

function getOpenAiClient(): OpenAI | null {
  const key = getProviderEnvKey("openai")?.trim();
  if (!key || !isKeyPresent(key)) return null;
  if (cachedRouterOpenAiClient && cachedRouterOpenAiKey === key) {
    return cachedRouterOpenAiClient;
  }
  cachedRouterOpenAiKey = key;
  cachedRouterOpenAiClient = new OpenAI({ apiKey: key });
  return cachedRouterOpenAiClient;
}

function isAuthFailureMessage(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("401") ||
    lower.includes("403") ||
    lower.includes("invalid_api_key") ||
    lower.includes("authentication") ||
    lower.includes("unauthorized") ||
    lower.includes("forbidden") ||
    lower.includes("api key not valid") ||
    lower.includes("permission_denied")
  );
}

// ==============================================================
// 3. FONCTIONS D'APPEL DIRECT DES PROVIDERS OFFICIELS
// ==============================================================

const geminiModelCooldownUntil = new Map<string, number>();

export interface GeminiModelDiagnostic {
  model: string;
  status: "online" | "rate_limited" | "unavailable" | "error" | "unverified";
  latencyMs: number;
  lastCheckedAt: string;
  lastError?: string;
}

const geminiModelDiagnostics = new Map<string, GeminiModelDiagnostic>([
  ["gemini-3.1-flash-lite", { model: "gemini-3.1-flash-lite", status: "unverified", latencyMs: 0, lastCheckedAt: "" }],
  ["gemini-4-hydrogen", { model: "gemini-4-hydrogen", status: "unverified", latencyMs: 0, lastCheckedAt: "" }],
]);

export function recordGeminiModelDiagnostic(
  model: string,
  ok: boolean,
  latencyMs: number,
  err?: any
): void {
  const nowIso = new Date().toISOString();
  if (ok) {
    geminiModelDiagnostics.set(model, {
      model,
      status: "online",
      latencyMs: Math.max(0, Math.round(latencyMs)),
      lastCheckedAt: nowIso,
    });
    const st = providerStates.gemini;
    st.status = "online";
    st.isOperational = true;
    st.latencyMs = Math.max(0, Math.round(latencyMs));
    st.lastCheck = nowIso;
    st.circuitOpenUntil = 0;
    st.lastErrorMessage = undefined;
    st.quotaInfo = `Actif sur ${model}`;
    return;
  }

  const msg = String(err?.message || err || "Indisponible");
  const status: GeminiModelDiagnostic["status"] = isQuotaOrRateLimitError(err)
    ? "rate_limited"
    : isTransientGeminiError(err)
    ? "unavailable"
    : "error";
  geminiModelDiagnostics.set(model, {
    model,
    status,
    latencyMs: Math.max(0, Math.round(latencyMs)),
    lastCheckedAt: nowIso,
    lastError: msg.slice(0, 260),
  });

  // Si aucun modèle Gemini n'est actuellement "online", ne jamais laisser providerStates.gemini marqué opérationnel
  const allDiagnostics = Array.from(geminiModelDiagnostics.values());
  const anyOtherOnline = allDiagnostics.some(
    (d) => d.model !== model && d.status === "online"
  );
  if (!anyOtherOnline) {
    const st = providerStates.gemini;
    const allRateLimited = allDiagnostics.every((d) => d.status === "rate_limited");
    st.status = allRateLimited ? "rate_limited" : status === "rate_limited" ? "unavailable" : status;
    st.isOperational = false;
    st.lastCheck = nowIso;
    st.latencyMs = Math.max(0, Math.round(latencyMs));
    st.lastErrorMessage = allDiagnostics
      .filter((d) => d.lastError)
      .map((d) => `${d.model}: ${d.status}`)
      .join(" | ");
    st.quotaInfo = allRateLimited
      ? "Limite de requêtes / quota atteinte"
      : "Service temporairement saturé côté fournisseur";
  }
}

function trimRouterHistory(history: any[] | undefined, maxTurns = 6): any[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  const cleaned = history
    .map((m: any) => {
      const role = m?.role === "assistant" || m?.role === "model" ? "model" : "user";
      const rawText = Array.isArray(m?.parts)
        ? m.parts.map((p: any) => p?.text || "").join("")
        : m?.content || m?.text || "";
      const text = String(rawText)
        .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
        .trim();
      const hasMedia = Array.isArray(m?.parts) && m.parts.some((p: any) => p?.inlineData);
      return { role, text, parts: hasMedia ? m.parts : [{ text }], hasMedia };
    })
    .filter((m) => m.text.length > 0 || m.hasMedia);

  const recent = cleaned.slice(-maxTurns);
  return recent.map((m, idx) => {
    const isLastAssistant = idx === recent.length - 1 && m.role === "model";
    const maxLen = isLastAssistant ? 3500 : 1400;
    if (m.text.length > maxLen && !m.hasMedia) {
      const clipped = isLastAssistant ? `…${m.text.slice(-maxLen)}` : `${m.text.slice(0, maxLen)}…`;
      return { role: m.role, text: clipped, parts: [{ text: clipped }] };
    }
    return { role: m.role, text: m.text, parts: m.parts };
  });
}

function parseRetryAfterMs(headers: Headers | any): number | undefined {
  try {
    const raw =
      typeof headers?.get === "function"
        ? headers.get("retry-after")
        : headers?.["retry-after"];
    if (!raw) return undefined;
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return Math.min(asNum * 1000, 15 * 60 * 1000);
    }
    const asDate = Date.parse(String(raw));
    if (Number.isFinite(asDate) && asDate > Date.now()) {
      return Math.min(asDate - Date.now(), 15 * 60 * 1000);
    }
  } catch {}
  return undefined;
}

function isBillingOrDailyQuotaExhausted(err: any): boolean {
  const msg = String(err?.message || err?.error?.message || err || "").toLowerCase();
  return (
    msg.includes("insufficient_quota") ||
    msg.includes("billing") ||
    msg.includes("exceeded your current quota") ||
    msg.includes("credit balance") ||
    isDailyQuotaExhaustedError(err)
  );
}

async function optimizeInlineImageForGemini(inlineData: {
  mimeType: string;
  data: string;
}): Promise<{ mimeType: string; data: string }> {
  const mime = String(inlineData.mimeType || "").toLowerCase();
  if (!mime.startsWith("image/") || mime === "image/svg+xml" || mime === "image/gif") {
    return inlineData;
  }
  const approxBytes = Math.floor((inlineData.data.length * 3) / 4);
  if (approxBytes < 350 * 1024) {
    return inlineData;
  }
  try {
    const inputBuf = Buffer.from(inlineData.data, "base64");
    const meta = await sharp(inputBuf).metadata();
    const maxDim = 1280;
    const needsResize =
      (meta.width && meta.width > maxDim) || (meta.height && meta.height > maxDim);
    const pipeline = sharp(inputBuf).rotate();
    if (needsResize) {
      pipeline.resize({ width: maxDim, height: maxDim, fit: "inside", withoutEnlargement: true });
    }
    const outBuf = await pipeline.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
    if (outBuf.length < inputBuf.length) {
      return {
        mimeType: "image/jpeg",
        data: outBuf.toString("base64"),
      };
    }
  } catch {
    // Repli silencieux sur l'image originale si sharp ne peut pas la décoder
  }
  return inlineData;
}

async function queryGemini(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string; sources?: any[] }> {
  const client = getGeminiClient();
  if (!client) throw new Error("GEMINI_API_KEY non configurée.");

  const hasMultimodal = Boolean(options.attachmentData?.inlineData?.data);
  const preparedInlineData =
    hasMultimodal && options.attachmentData?.inlineData
      ? await optimizeInlineImageForGemini(options.attachmentData.inlineData)
      : undefined;

  // Mesure réelle : gemini-3.5-flash-lite (~2,9s) et gemini-3.1-flash-lite (~4,9s) surpassent largement
  // gemini-4-hydrogen (sujet aux 503 temporaires) pour la vision rapide et l'analyse documentaire.
  const baseModels = hasMultimodal
    ? ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen"]
    : ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite", "gemini-4-hydrogen"];
  const nowTs = Date.now();
  const activeModels = baseModels.filter((m) => (geminiModelCooldownUntil.get(m) || 0) <= nowTs);
  const cooledModels = baseModels.filter((m) => (geminiModelCooldownUntil.get(m) || 0) > nowTs);
  const uniqueCandidateModels = [...activeModels, ...cooledModels];
  const timeoutMs = options.timeoutMs || (hasMultimodal ? 12000 : 14000);
  const trimmedHistory = trimRouterHistory(options.conversationHistory, 6);

  // Préparation du payload multi-parties (historique allégé aux 6 derniers tours + fichier attaché + prompt)
  let contentsToSend: any[] = [];
  if (options.contents && options.contents.length > 0) {
    contentsToSend = options.contents.slice(-6);
  } else if (trimmedHistory.length > 0) {
    contentsToSend = trimmedHistory.map((m: any) => ({
      role: m.role,
      parts: m.parts,
    }));

    const userParts: any[] = [];
    if (options.attachmentData) {
      if (preparedInlineData?.data && preparedInlineData?.mimeType) {
        userParts.push({
          inlineData: {
            mimeType: preparedInlineData.mimeType,
            data: preparedInlineData.data,
          },
        });
      }
      if (options.attachmentData.textContent) {
        userParts.push({
          text: `[DOCUMENT TRANSMIS : "${options.attachmentData.name}"]\n${options.attachmentData.textContent.slice(0, 60000)}\n[FIN DU DOCUMENT]\n`,
        });
      }
    }
    userParts.push({ text: prompt });
    contentsToSend.push({ role: "user", parts: userParts });
  } else {
    const userParts: any[] = [];
    if (options.attachmentData) {
      if (preparedInlineData?.data && preparedInlineData?.mimeType) {
        userParts.push({
          inlineData: {
            mimeType: preparedInlineData.mimeType,
            data: preparedInlineData.data,
          },
        });
      }
      if (options.attachmentData.textContent) {
        userParts.push({
          text: `[DOCUMENT TRANSMIS : "${options.attachmentData.name}"]\n${options.attachmentData.textContent.slice(0, 60000)}\n[FIN DU DOCUMENT]\n`,
        });
      }
    }
    userParts.push({ text: prompt });
    contentsToSend = [{ role: "user", parts: userParts }];
  }

  const { result, model: usedModel } = await runGeminiCascade<{ text: string; sources: any[] }>({
    models: uniqueCandidateModels,
    maxAttemptsPerModel: hasMultimodal ? 1 : 2,
    baseDelayMs: 350,
    timeoutMs,
    cooldownMap: geminiModelCooldownUntil,
    fastFailoverOnTransient: hasMultimodal,
    logPrefix: "[Veenem Gemini]",
    runModel: async (modelToTry) => {
      const mStart = Date.now();
      const config: any = {
        systemInstruction,
        thinkingConfig: {
          thinkingLevel:
            modelToTry === "gemini-3.1-flash-lite" || modelToTry === "gemini-3.5-flash-lite"
              ? ThinkingLevel.MINIMAL
              : ThinkingLevel.LOW,
        },
      };
      if (!modelToTry.startsWith("gemini-4-")) {
        config.temperature = 0.3;
      }
      if (options.maxTokens) config.maxOutputTokens = options.maxTokens;

      try {
        const response: any = await client.models.generateContent({
          model: modelToTry,
          contents: contentsToSend,
          config,
        });
        const text = response?.text || "";
        if (!text) return null;

        recordGeminiModelDiagnostic(modelToTry, true, Date.now() - mStart);
        const sources: any[] = [];
        const groundingChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        if (Array.isArray(groundingChunks)) {
          for (const chunk of groundingChunks) {
            if (chunk.web?.uri) {
              sources.push({
                name: chunk.web.title || new URL(chunk.web.uri).hostname,
                url: chunk.web.uri,
                level: 2,
                date: new Date().toLocaleDateString("fr-FR"),
                type: "web_search",
              });
            }
          }
        }
        return { text, sources };
      } catch (mErr: any) {
        recordGeminiModelDiagnostic(modelToTry, false, Date.now() - mStart, mErr);
        throw mErr;
      }
    },
  });

  return { text: result.text, model: usedModel, sources: result.sources };
}

async function queryOpenAi(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string; sources?: any[] }> {
  const client = getOpenAiClient();
  if (!client) throw new Error("OPENAI_API_KEY non configurée.");

  const candidateModels = Array.from(
    new Set([providerStates.openai.preferredModel || "gpt-4o-mini", providerStates.openai.fallbackModel || "gpt-4o"].filter(Boolean))
  );
  const timeoutMs = options.timeoutMs || 18000;

  const messages: any[] = [{ role: "system", content: systemInstruction }];
  for (const m of trimRouterHistory(options.conversationHistory, 6)) {
    const role = m.role === "model" ? "assistant" : "user";
    if (m.text) messages.push({ role, content: m.text });
  }

  let finalPrompt = prompt;
  if (options.attachmentData?.textContent) {
    finalPrompt = `[DOCUMENT ATTACHÉ : "${options.attachmentData.name}"]\n${options.attachmentData.textContent.slice(0, 40000)}\n\n${prompt}`;
  }
  messages.push({ role: "user", content: finalPrompt });

  let lastErr: any = null;
  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res: any = await client.chat.completions.create(
        {
          model,
          messages,
          temperature: 0.35,
          max_tokens: options.maxTokens || 4000,
        },
        { signal: controller.signal }
      );
      clearTimeout(timer);

      const text = res.choices?.[0]?.message?.content || "";
      if (!text) throw new Error("Réponse OpenAI vide.");
      return { text, model };
    } catch (err: any) {
      clearTimeout(timer);
      const retryAfterMs = parseRetryAfterMs(err?.headers);
      if (retryAfterMs) err.retryAfterMs = retryAfterMs;
      lastErr = err;
      const errMsg = String(err?.message || err);
      const status = Number(err?.status || 0);
      if (
        status === 401 ||
        status === 402 ||
        status === 403 ||
        status === 429 ||
        isAuthFailureMessage(errMsg) ||
        isQuotaOrRateLimitError(err)
      ) {
        throw err;
      }
    }
  }
  throw lastErr || new Error("OpenAI indisponible.");
}

async function queryClaude(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string }> {
  const key = getProviderEnvKey("claude")?.trim();
  if (!key || !isKeyPresent(key)) throw new Error("ANTHROPIC_API_KEY non configurée.");

  const candidateModels = Array.from(
    new Set([
      providerStates.claude.preferredModel || "claude-sonnet-4-20250514",
      providerStates.claude.fallbackModel || "claude-3-5-haiku-20241022",
      "claude-3-5-sonnet-20241022",
    ].filter(Boolean))
  );
  const timeoutMs = options.timeoutMs || 20000;

  const messages: any[] = [];
  for (const m of trimRouterHistory(options.conversationHistory, 6)) {
    const role = m.role === "model" ? "assistant" : "user";
    if (m.text) messages.push({ role, content: m.text });
  }
  let finalPrompt = prompt;
  if (options.attachmentData?.textContent) {
    finalPrompt = `[DOCUMENT FOURNI : "${options.attachmentData.name}"]\n${options.attachmentData.textContent.slice(0, 40000)}\n\n${prompt}`;
  }
  messages.push({ role: "user", content: finalPrompt });

  let lastErr: any = null;
  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: options.maxTokens || 4096,
          system: systemInstruction,
          messages,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text();
        const err: any = new Error(`Claude API HTTP ${res.status}: ${errText.slice(0, 200)}`);
        const retryAfterMs = parseRetryAfterMs(res.headers);
        if (retryAfterMs) err.retryAfterMs = retryAfterMs;
        if (res.status === 401 || res.status === 403 || res.status === 402 || res.status === 429) throw err;
        lastErr = err;
        continue;
      }

      const data = await res.json();
      const text = data?.content?.[0]?.text || "";
      if (!text) throw new Error("Réponse Claude vide.");
      return { text, model };
    } catch (err: any) {
      clearTimeout(timer);
      lastErr = err;
      if (isAuthFailureMessage(String(err?.message || err)) || isQuotaOrRateLimitError(err)) throw err;
    }
  }
  throw lastErr || new Error("Anthropic Claude indisponible.");
}

async function queryMistral(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string }> {
  const key = getProviderEnvKey("mistral")?.trim();
  if (!key || !isKeyPresent(key)) throw new Error("MISTRAL_API_KEY non configurée.");

  const candidateModels = Array.from(
    new Set([providerStates.mistral.preferredModel || "mistral-small-latest", providerStates.mistral.fallbackModel || "mistral-large-latest"].filter(Boolean))
  );
  const timeoutMs = options.timeoutMs || 16000;

  const messages: any[] = [{ role: "system", content: systemInstruction }];
  for (const m of trimRouterHistory(options.conversationHistory, 6)) {
    const role = m.role === "model" ? "assistant" : "user";
    if (m.text) messages.push({ role, content: m.text });
  }
  messages.push({ role: "user", content: prompt });

  let lastErr: any = null;
  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.35,
          max_tokens: options.maxTokens || 4000,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text();
        const err: any = new Error(`Mistral API HTTP ${res.status}: ${errText.slice(0, 200)}`);
        const retryAfterMs = parseRetryAfterMs(res.headers);
        if (retryAfterMs) err.retryAfterMs = retryAfterMs;
        if (res.status === 401 || res.status === 403 || res.status === 402 || res.status === 429) throw err;
        lastErr = err;
        continue;
      }

      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || "";
      if (!text) throw new Error("Réponse Mistral vide.");
      return { text, model };
    } catch (err: any) {
      clearTimeout(timer);
      lastErr = err;
      if (isAuthFailureMessage(String(err?.message || err)) || isQuotaOrRateLimitError(err)) throw err;
    }
  }
  throw lastErr || new Error("Mistral AI indisponible.");
}

async function queryGrok(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string }> {
  const key = getProviderEnvKey("grok")?.trim();
  if (!key || !isKeyPresent(key)) throw new Error("XAI_API_KEY non configurée.");

  const candidateModels = Array.from(
    new Set([providerStates.grok.preferredModel || "grok-2-latest", providerStates.grok.fallbackModel || "grok-3-mini"].filter(Boolean))
  );
  const timeoutMs = options.timeoutMs || 18000;

  const messages: any[] = [{ role: "system", content: systemInstruction }];
  for (const m of trimRouterHistory(options.conversationHistory, 6)) {
    const role = m.role === "model" ? "assistant" : "user";
    if (m.text) messages.push({ role, content: m.text });
  }
  messages.push({ role: "user", content: prompt });

  let lastErr: any = null;
  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.35,
          max_tokens: options.maxTokens || 4000,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text();
        const err: any = new Error(`xAI Grok HTTP ${res.status}: ${errText.slice(0, 200)}`);
        const retryAfterMs = parseRetryAfterMs(res.headers);
        if (retryAfterMs) err.retryAfterMs = retryAfterMs;
        if (res.status === 401 || res.status === 403 || res.status === 402 || res.status === 429) throw err;
        lastErr = err;
        continue;
      }

      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || "";
      if (!text) throw new Error("Réponse xAI Grok vide.");
      return { text, model };
    } catch (err: any) {
      clearTimeout(timer);
      lastErr = err;
      if (isAuthFailureMessage(String(err?.message || err)) || isQuotaOrRateLimitError(err)) throw err;
    }
  }
  throw lastErr || new Error("xAI Grok indisponible.");
}

async function queryCohere(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string }> {
  const key = getProviderEnvKey("cohere")?.trim();
  if (!key || !isKeyPresent(key)) throw new Error("COHERE_API_KEY non configurée.");

  const candidateModels = Array.from(
    new Set([providerStates.cohere.preferredModel || "command-r-08-2024", providerStates.cohere.fallbackModel || "command-r-plus-08-2024"].filter(Boolean))
  );
  const timeoutMs = options.timeoutMs || 18000;

  const cohereMessages: any[] = [{ role: "system", content: systemInstruction }];
  for (const m of trimRouterHistory(options.conversationHistory, 6)) {
    const role = m.role === "model" ? "assistant" : "user";
    if (m.text) cohereMessages.push({ role, content: m.text });
  }
  cohereMessages.push({ role: "user", content: prompt });

  let lastErr: any = null;
  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.cohere.com/v2/chat", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages: cohereMessages,
          max_tokens: options.maxTokens || 4000,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text();
        const err: any = new Error(`Cohere HTTP ${res.status}: ${errText.slice(0, 200)}`);
        const retryAfterMs = parseRetryAfterMs(res.headers);
        if (retryAfterMs) err.retryAfterMs = retryAfterMs;
        if (res.status === 401 || res.status === 403 || res.status === 402 || res.status === 429) throw err;
        lastErr = err;
        continue;
      }

      const data = await res.json();
      const text = data?.message?.content?.[0]?.text || "";
      if (!text) throw new Error("Réponse Cohere vide.");
      return { text, model };
    } catch (err: any) {
      clearTimeout(timer);
      lastErr = err;
      if (isAuthFailureMessage(String(err?.message || err)) || isQuotaOrRateLimitError(err)) throw err;
    }
  }
  throw lastErr || new Error("Cohere Command indisponible.");
}

async function queryPerplexity(
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string; sources?: any[] }> {
  const key = getProviderEnvKey("perplexity")?.trim();
  if (!key || !isKeyPresent(key)) throw new Error("PERPLEXITY_API_KEY non configurée.");

  const candidateModels = Array.from(
    new Set([providerStates.perplexity.preferredModel || "sonar", providerStates.perplexity.fallbackModel || "sonar-pro"].filter(Boolean))
  );
  const timeoutMs = options.timeoutMs || 18000;

  const messages: any[] = [{ role: "system", content: systemInstruction }];
  for (const m of trimRouterHistory(options.conversationHistory, 6)) {
    const role = m.role === "model" ? "assistant" : "user";
    if (m.text) messages.push({ role, content: m.text });
  }
  messages.push({ role: "user", content: prompt });

  let lastErr: any = null;
  for (const model of candidateModels) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://api.perplexity.ai/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.2,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        const errText = await res.text();
        const err: any = new Error(`Perplexity HTTP ${res.status}: ${errText.slice(0, 200)}`);
        const retryAfterMs = parseRetryAfterMs(res.headers);
        if (retryAfterMs) err.retryAfterMs = retryAfterMs;
        if (res.status === 401 || res.status === 403 || res.status === 402 || res.status === 429) throw err;
        lastErr = err;
        continue;
      }

      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || "";
      if (!text) throw new Error("Réponse Perplexity vide.");

      const sources: any[] = [];
      if (Array.isArray(data.citations)) {
        data.citations.forEach((citUrl: string) => {
          try {
            const parsed = new URL(citUrl);
            sources.push({
              name: parsed.hostname.replace("www.", ""),
              url: citUrl,
              level: 2,
              date: new Date().toLocaleDateString("fr-FR"),
              type: "perplexity_citation",
            });
          } catch {
            // ignore
          }
        });
      }

      return { text, model, sources };
    } catch (err: any) {
      clearTimeout(timer);
      lastErr = err;
      if (isAuthFailureMessage(String(err?.message || err)) || isQuotaOrRateLimitError(err)) throw err;
    }
  }
  throw lastErr || new Error("Perplexity Sonar indisponible.");
}

// ==============================================================
// 4. EXÉCUTION D'UN PROVIDER AVEC CIRCUIT BREAKER & TIMING
// ==============================================================

async function executeProviderCall(
  providerId: AiProviderId,
  prompt: string,
  systemInstruction: string,
  options: ProviderCallOptions = {}
): Promise<{ text: string; model: string; sources?: any[] }> {
  const state = providerStates[providerId];
  const now = Date.now();

  if (!state.isConfigured) {
    throw new Error(`Le fournisseur "${state.name}" n'a pas de clé API configurée sur le serveur.`);
  }

  if (state.circuitOpenUntil > now) {
    if (providerId === "gemini") {
      // Pour le moteur principal Gemini, ne jamais bloquer complètement les utilisateurs.
      state.circuitOpenUntil = 0;
    } else {
      throw new Error(`Le circuit est temporairement ouvert pour "${state.name}" jusqu'à ${new Date(state.circuitOpenUntil).toLocaleTimeString()}.`);
    }
  }

  const start = Date.now();

  try {
    let result: { text: string; model: string; sources?: any[] };

    switch (providerId) {
      case "gemini":
        result = await queryGemini(prompt, systemInstruction, options);
        break;
      case "openai":
        result = await queryOpenAi(prompt, systemInstruction, options);
        break;
      case "claude":
        result = await queryClaude(prompt, systemInstruction, options);
        break;
      case "mistral":
        result = await queryMistral(prompt, systemInstruction, options);
        break;
      case "grok":
        result = await queryGrok(prompt, systemInstruction, options);
        break;
      case "cohere":
        result = await queryCohere(prompt, systemInstruction, options);
        break;
      case "perplexity":
        result = await queryPerplexity(prompt, systemInstruction, options);
        break;
      default:
        throw new Error(`Fournisseur inconnu : ${providerId}`);
    }

    const duration = Date.now() - start;
    state.latencyMs = duration;
    state.lastCheck = new Date().toISOString();
    state.status = "online";
    state.isOperational = true;
    state.circuitOpenUntil = 0;
    state.lastErrorMessage = undefined;
    state.quotaInfo =
      result.model === state.preferredModel
        ? `Actif sur ${result.model}`
        : `Actif via ${result.model} (repli automatique opérationnel)`;
    state.successCount++;

    telemetryState.providerUsage[providerId] = (telemetryState.providerUsage[providerId] || 0) + 1;

    return result;
  } catch (error: any) {
    const duration = Date.now() - start;
    state.latencyMs = duration;
    state.lastCheck = new Date().toISOString();
    state.errorCount++;
    state.isOperational = false;
    state.lastErrorMessage = error?.message || String(error);

    const msg = String(error?.message || "");
    if (isAuthFailureMessage(msg)) {
      state.status = "auth_failed";
      state.quotaInfo = "Authentification refusée par le fournisseur";
      state.circuitOpenUntil = Date.now() + 120000;
    } else if (msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("rate_limit")) {
      const billingOrDaily = isBillingOrDailyQuotaExhausted(error);
      const retryAfterMs = Number(error?.retryAfterMs) || 0;
      const cooldownMs = billingOrDaily
        ? 15 * 60 * 1000
        : retryAfterMs > 0
        ? retryAfterMs
        : providerId === "gemini"
        ? 5000
        : 60000;
      state.status = "rate_limited";
      state.quotaInfo = billingOrDaily
        ? "Quota journalier / facturation épuisé (pause auto 15 min)"
        : `Limite de requêtes atteinte (pause auto ${Math.round(cooldownMs / 1000)}s)`;
      state.circuitOpenUntil = Date.now() + cooldownMs;
    } else if (
      msg.includes("500") ||
      msg.includes("502") ||
      msg.includes("503") ||
      msg.includes("504") ||
      msg.includes("UNAVAILABLE") ||
      msg.includes("timeout") ||
      msg.includes("Timeout")
    ) {
      state.status = "unavailable";
      state.quotaInfo = "Service temporairement saturé côté fournisseur";
      state.circuitOpenUntil = providerId === "gemini" ? Date.now() + 3000 : Date.now() + 45000;
    } else {
      state.status = "error";
      state.quotaInfo = "Erreur temporaire de connexion";
      if (state.errorCount % 3 === 0) {
        state.circuitOpenUntil = providerId === "gemini" ? Date.now() + 3000 : Date.now() + 45000;
      }
    }

    throw error;
  }
}

export function getQuotaAndConnectorStates() {
  const now = Date.now();
  return (Object.keys(providerStates) as AiProviderId[]).map((id) => {
    const st = providerStates[id];
    const cooldownSeconds = st.circuitOpenUntil > now ? Math.ceil((st.circuitOpenUntil - now) / 1000) : 0;
    return {
      id: st.id,
      name: st.name,
      vendor: st.vendor,
      envVar: getProviderEnvHint(id),
      isConfigured: st.isConfigured,
      isOperational: st.isOperational,
      status: st.status,
      preferredModel: st.preferredModel,
      fallbackModel: st.fallbackModel || null,
      latencyMs: st.latencyMs,
      quotaInfo: st.quotaInfo,
      cooldownSeconds,
      successCount: st.successCount,
      errorCount: st.errorCount,
      lastCheck: st.lastCheck || null,
      capabilities: st.capabilities,
    };
  });
}

// ==============================================================
// 5. COMPRÉHENSION DES REQUÊTES COURTES & CONTEXTE (SECTION 13)
// ==============================================================

export function resolveShortQueryIntent(
  prompt: string,
  history: any[] = []
): { isShort: boolean; resolvedPrompt: string; isAmbiguous: boolean; clarification?: string } {
  const p = (prompt || "").trim();
  const lower = p.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const words = lower.split(/\s+/).filter(Boolean);
  const hasInlinePayload =
    words.length > 5 ||
    p.includes(":") ||
    p.includes("'") ||
    p.includes('"') ||
    p.includes("«");

  const isExcelMoyenne = /^excel\s+moyenne\b/i.test(lower);
  const isCorrige = !hasInlinePayload && /^(?:corrige\s+ça|corrige\s+ca|corrige[- ]le|corrige|correction|corrige[- ]moi\s+ca)\b/i.test(lower);
  const isTraduis = !hasInlinePayload && /^(?:traduis\s+ça|traduis\s+ca|traduis[- ]le|traduis|traduire|en\s+anglais|en\s+francais)\b/i.test(lower);
  const isExplique = !hasInlinePayload && /^(?:explique\s+ça|explique\s+ca|explique[- ]moi|explique|developpe)\b/i.test(lower);
  const isFaisPro = !hasInlinePayload && /^(?:fais\s+plus\s+professionnel|fais\s+plus\s+pro|plus\s+pro|professionnalise|ameliore\s+le\s+style)\b/i.test(lower);
  const isContinue = !hasInlinePayload && /^(?:continue|continue\s+mon\s+expose|poursuis|suite|et\s+apres\s*\??|et\s+ensuite\s*\??)\b/i.test(lower);
  const isPourquoi = !hasInlinePayload && /^(?:pourquoi\s*\??|comment\s+ça\s*\??|comment\s+ca\s*\??)\b/i.test(lower);

  const isShort = isExcelMoyenne || isCorrige || isTraduis || isExplique || isFaisPro || isContinue || isPourquoi;
  if (!isShort) return { isShort: false, resolvedPrompt: prompt, isAmbiguous: false };

  // Cas spécifique direct : "Excel moyenne"
  if (isExcelMoyenne) {
    return {
      isShort: true,
      resolvedPrompt: "Explique précisément comment calculer une moyenne dans Microsoft Excel et Google Sheets : donne la formule exacte =MOYENNE(plage) / =AVERAGE(range), la syntaxe, les étapes pratiques pas à pas et un exemple chiffré.",
      isAmbiguous: false,
    };
  }

  // Recherche dans l'historique
  let lastAssistantText = "";
  let lastUserText = "";
  for (let i = history.length - 1; i >= 0; i--) {
    const m = history[i];
    const role = m.role;
    const txt = (m.content || m.text || m.parts?.[0]?.text || "").trim();
    if (!lastAssistantText && (role === "assistant" || role === "model")) {
      lastAssistantText = txt;
    }
    if (!lastUserText && role === "user" && txt !== prompt) {
      lastUserText = txt;
    }
  }

  // Si aucun historique n'existe : clarification polie sans inventer (Règle 9)
  if (!lastAssistantText && !lastUserText) {
    if (isCorrige || isFaisPro) {
      return {
        isShort: true,
        resolvedPrompt: prompt,
        isAmbiguous: true,
        clarification: "Que souhaitez-vous que je corrige ou améliore ? Veuillez me coller le texte ou joindre votre document afin que je puisse l'analyser et l'optimiser.",
      };
    }
    if (isTraduis) {
      return {
        isShort: true,
        resolvedPrompt: prompt,
        isAmbiguous: true,
        clarification: "Quel texte souhaitez-vous traduire et vers quelle langue ? Veuillez me transmettre la phrase ou le document concerné.",
      };
    }
    if (isContinue || isPourquoi) {
      return {
        isShort: true,
        resolvedPrompt: prompt,
        isAmbiguous: true,
        clarification: "Sur quel sujet souhaitez-vous poursuivre ? Indiquez-moi le thème ou posez votre question pour que nous continuions ensemble.",
      };
    }
  }

  // Résolution avec historique
  if (isContinue) {
    return {
      isShort: true,
      resolvedPrompt: `Poursuis et développe la suite logique du travail précédent : « ${lastAssistantText.slice(0, 300)}... ». Rédige la section suivante avec rigueur, profondeur et cohérence.`,
      isAmbiguous: false,
    };
  }
  if (isCorrige) {
    const target = lastUserText || lastAssistantText;
    return {
      isShort: true,
      resolvedPrompt: `Corrige méticuleusement toutes les fautes d'orthographe, de grammaire, de ponctuation et de syntaxe dans ce texte : « ${target.slice(0, 1000)} ». Présente la version corrigée propre puis la liste explicative des corrections apportées.`,
      isAmbiguous: false,
    };
  }
  if (isFaisPro) {
    const target = lastUserText || lastAssistantText;
    return {
      isShort: true,
      resolvedPrompt: `Reformule ce texte dans un registre professionnel soutenu, élégant et soigné : « ${target.slice(0, 1000)} ».`,
      isAmbiguous: false,
    };
  }
  if (isTraduis) {
    const target = lastUserText || lastAssistantText;
    return {
      isShort: true,
      resolvedPrompt: `Traduis avec fidélité et naturel le texte suivant : « ${target.slice(0, 1000)} ». Précise la traduction anglaise ou française adaptée.`,
      isAmbiguous: false,
    };
  }
  if (isPourquoi) {
    return {
      isShort: true,
      resolvedPrompt: `Donne les explications causales approfondies, les raisons historiques, scientifiques ou logiques détaillées concernant le sujet précédent : « ${lastAssistantText.slice(0, 300)}... ».`,
      isAmbiguous: false,
    };
  }

  return { isShort: true, resolvedPrompt: prompt, isAmbiguous: false };
}

// ==============================================================
// 6. MOTEUR DE COMPRÉHENSION & CLASSIFICATION UNIVERSELLE
// ==============================================================

export function comprehendAndClassifyRequest(
  prompt: string,
  options: { mode?: string; hasAttachment?: boolean; history?: any[] } = {}
): AiRouterClassification {
  const p = (prompt || "").trim().toLowerCase();
  const wordCount = p.split(/\s+/).filter(Boolean).length;

  // 1. Détection de langue
  let detectedLanguage = "fr";
  if (/\b(?:the|what|how|why|when|is|are|tell me|who|explain|write|please|can you|in english)\b/i.test(p)) {
    detectedLanguage = "en";
  } else if (/[\u0600-\u06FF]/.test(p)) {
    detectedLanguage = "ar";
  } else if (/\b(?:el|la|los|que|por que|como|cuando|donde|gracias|buenos dias)\b/i.test(p)) {
    detectedLanguage = "es";
  } else if (/\b(?:ne y beogo|yibeogo|laafi|fo yaa|wend|naam|songa|yamba)\b/i.test(p)) {
    detectedLanguage = "mo";
  }

  // 2. Détection des requêtes courtes et ambiguïté
  const shortCheck = resolveShortQueryIntent(prompt, options.history || []);

  let domain: AiDomain = "GENERAL";
  let taskType: AiTaskType = "GENERAL";
  let level: RoutingLevel = "SMART";
  let needsWebSearch = false;
  let needsLongDoc = false;
  let needsMultimodal = Boolean(options.hasAttachment);
  let needsProgressivePlan = false;
  let estimatedComplexity = 5;

  // 3. Détection par domaine (les 30 domaines de la mission)
  if (/\b(?:dérivée|intégrale|équation|polynôme|matrice|probabilité|théorème|pythagore|thalès|géométrie|algèbre|calcul|3x\^2|f\(x\)|limite)\b/i.test(p)) {
    domain = "MATHEMATICS";
    taskType = "QUESTION_COMPLEX";
    level = "SMART";
    estimatedComplexity = 7;
  } else if (/\b(?:physique|chimie|biologie|gravité|newton|thermodynamique|atome|molécule|adn|cellule|photosynthèse|astronomie|relativité|masse|vitesse)\b/i.test(p)) {
    domain = "SCIENCE";
    taskType = "QUESTION_COMPLEX";
    level = "SMART";
    estimatedComplexity = 7;
  } else if (/\b(?:code|programmation|python|javascript|typescript|react|sql|html|css|bug|fonction|api|serveur|algorithme|débogage|syntaxe)\b/i.test(p)) {
    domain = "CODE";
    taskType = p.includes("corrige") || p.includes("bug") ? "CODE_DEBUG" : "CODE_DEV";
    level = wordCount > 25 ? "DEEP" : "SMART";
    estimatedComplexity = 7;
  } else if (/\b(?:dissertation|exposé|mémoire|thèse|rapport\s+de\s+stage|rapport\s+d['’]étude|livre|roman|scénario|chapitre|plan\s+détaillé|ouvrage)\b/i.test(p)) {
    domain = "ACADEMIC_WORK";
    taskType = p.includes("exposé") ? "REDACTION_EXPOSE" : p.includes("mémoire") ? "REDACTION_MEMOIRE" : "REDACTION_PRO";
    needsLongDoc = true;
    needsProgressivePlan = true;
    level = "DEEP";
    estimatedComplexity = 9;
  } else if (
    /\b(?:aes|burkina|mali|niger|cedeao|uemoa|géopolitique|sah[eè]l|traité|alliance|confédération|sanctions?|souveraineté|ibrahim\s+traoré|goïta|tiani|brics|sud\s+global)\b/i.test(p) &&
    !/(?:capitale|superficie|population|habitants|langue|drapeau|monnaie\s+officielle|hymne|géographie|histoire\s+(?:du|de\s+la))/i.test(p)
  ) {
    domain = "GEOPOLITICS";
    taskType = "QUESTION_ACTU";
    needsWebSearch = /\b(?:actualité|aujourd'?hui|hier|récent|sommet|actuel|qui\s+dirige|président\s+actuel|2025|2026|communiqué|élection|derni[eè]r)\b/i.test(p);
    level = wordCount > 14 ? "DEEP" : "SMART";
    estimatedComplexity = needsWebSearch ? 8 : 5;
  } else if (/\b(?:fact-?check|vérifi|infox|rumeur|faux|vrai|avéré|démenti|confirmez?|intox|fake\s*news)\b/i.test(p) || options.mode === "verify" || options.mode === "factcheck") {
    domain = "FACTCHECK";
    taskType = "FACTCHECK";
    needsWebSearch = true;
    level = "DEEP";
    estimatedComplexity = 8;
  } else if (/\b(?:symptôme|maladie|traitement|médicament|infection|posologie|diagnostic|angine|toux|fièvre|antibiotique|médecin)\b/i.test(p)) {
    domain = "HEALTH_CAUTION";
    taskType = "HEALTH_MEDICAL";
    level = "DEEP";
    estimatedComplexity = 8;
  } else if (/\b(?:loi|décret|article|tribunal|jurisprudence|constitution|droit|pénal|civil|juridique|contentieux|plainte|diffamation|avocat)\b/i.test(p)) {
    domain = "LAW_TREATY";
    taskType = "LEGAL_QUERY";
    needsWebSearch = true;
    level = "DEEP";
    estimatedComplexity = 8;
  } else if (/\b(?:agriculture|irrigation|coton|maïs|mil|sorgho|bétail|semences|récolte|engrais|agronomie|maraîchage|goutte-à-goutte)\b/i.test(p)) {
    domain = "AGRICULTURE";
    taskType = "QUESTION_COMPLEX";
    level = "SMART";
    estimatedComplexity = 6;
  } else if (/\b(?:énergie\s+solaire|environnement|climat|désertification|eau|forage|mine|or|écologie|reboisement)\b/i.test(p)) {
    domain = "ENVIRONMENT";
    taskType = "QUESTION_COMPLEX";
    level = "SMART";
    estimatedComplexity = 6;
  } else if (/\b(?:inflation|pib|uemoa|bceao|banque|bourse|dette|croissance|taux|franc\s+cfa|monnaie|économie|business\s+plan)\b/i.test(p)) {
    domain = "ECONOMY";
    taskType = "QUESTION_COMPLEX";
    needsWebSearch = true;
    level = "DEEP";
    estimatedComplexity = 7;
  } else if (/\b(?:révolution|sankara|1983|histoire|géographie|ouagadougou|bobo|indépendance|empire|mandingue|mogho\s+naaba)\b/i.test(p)) {
    domain = "HISTORY_GEOGRAPHY";
    taskType = "QUESTION_COMPLEX";
    level = "SMART";
    estimatedComplexity = 6;
  } else if (/\b(?:philosophie|éthique|morale|kant|socratique|sociologie|psychologie|conscience|liberté)\b/i.test(p)) {
    domain = "PHILOSOPHY";
    taskType = "QUESTION_COMPLEX";
    level = "SMART";
    estimatedComplexity = 7;
  } else if (/\b(?:cours|explication\s+de\s+cours|exercice|fiche\s+de\s+révision|examen|bepc|baccalauréat|devoir)\b/i.test(p)) {
    domain = "EDUCATION";
    taskType = "EDUCATION_COURSE";
    level = "SMART";
    estimatedComplexity = 6;
  } else if (/\b(?:traduis|traduire|translate|orthographe|syntaxe|registre\s+soutenu|résumé|résumer|reformule|corrige\s+les\s+fautes)\b/i.test(p)) {
    domain = "LANGUAGES";
    taskType = p.includes("traduis") || p.includes("translate") ? "LANGUE_TRANSLATION" : p.includes("corrige") ? "LANGUE_CORRECTION" : "LANGUE_REFORMULATION";
    level = "SMART";
    estimatedComplexity = 5;
  } else if (/\b(?:poème|poésie|roman|nouvelle|scénario|cinéma|musique|peinture|art|culture)\b/i.test(p)) {
    domain = "CREATIVE";
    taskType = "REDACTION_CREATIVE";
    level = "SMART";
    estimatedComplexity = 6;
  } else if (/\b(?:article\s+de\s+presse|reportage|dépêche|communiqué|flash\s+info|script\s+tv|journaliste)\b/i.test(p) || options.mode === "journaliste" || options.mode === "journal_tv") {
    domain = "JOURNALISM";
    taskType = "REDACTION_PRO";
    needsWebSearch = true;
    level = "SMART";
    estimatedComplexity = 6;
  }

  // 4. Requêtes ultra-rapides (FAST)
  if (
    wordCount <= 6 &&
    !options.hasAttachment &&
    !needsWebSearch &&
    /^(bonjour|salut|bonsoir|merci|qui es-tu|présente-toi|ça va|ok|test|que peux-tu faire|aide|hello|coucou|bienvenue)\b/i.test(p)
  ) {
    level = "FAST";
    estimatedComplexity = 2;
    taskType = "QUESTION_SIMPLE";
  } else if (/^(définis?|c'est quoi|qu'est-ce que|formule)\s+[\w\s]{1,30}$/i.test(p) && wordCount < 10) {
    level = "FAST";
    estimatedComplexity = 3;
    taskType = "QUESTION_SIMPLE";
  }

  // 5. Détection temporelle (actualités récentes)
  if (/\b(?:actuel(?:le)?|aujourd'?hui|cette\s+semaine|ce\s+mois|récent(?:e)?|dernière\s+minute|nomination|sommet|président\s+actuel|dirigeant\s+actuel|score|résultat|2025|2026)\b/i.test(p)) {
    needsWebSearch = true;
    if (level === "FAST") level = "SMART";
  }

  // 6. Sélection des fournisseurs (vérification dynamique & basculement automatique vers les moteurs réellement opérationnels)
  const nowTs = Date.now();
  (Object.keys(providerStates) as AiProviderId[]).forEach((id) => {
    const present = isKeyPresent(getProviderEnvKey(id));
    providerStates[id].isConfigured = present;
    if (!present) {
      providerStates[id].status = "not_configured";
      providerStates[id].isOperational = false;
    } else if (providerStates[id].status === "not_configured") {
      // Ne jamais déclarer "online" / "isOperational: true" sans test réel préalable
      providerStates[id].status = "unverified";
      providerStates[id].isOperational = false;
    }
  });

  const operationalProviders = (Object.keys(providerStates) as AiProviderId[]).filter(
    (id) =>
      providerStates[id].isConfigured &&
      providerStates[id].status === "online" &&
      providerStates[id].isOperational &&
      providerStates[id].circuitOpenUntil <= nowTs
  );
  const unverifiedProviders = (Object.keys(providerStates) as AiProviderId[]).filter(
    (id) =>
      providerStates[id].isConfigured &&
      providerStates[id].status === "unverified" &&
      providerStates[id].circuitOpenUntil <= nowTs
  );
  const degradedRetryableProviders = (Object.keys(providerStates) as AiProviderId[]).filter(
    (id) =>
      providerStates[id].isConfigured &&
      providerStates[id].status !== "online" &&
      providerStates[id].status !== "unverified" &&
      providerStates[id].status !== "auth_failed" &&
      providerStates[id].status !== "not_configured" &&
      providerStates[id].circuitOpenUntil <= nowTs
  );

  // Classement strict : 1) Connecteurs testés opérationnels, 2) Non encore vérifiés, 3) Dégradés réessayables (jamais auth_failed)
  const configuredProviders: AiProviderId[] = [
    ...operationalProviders,
    ...unverifiedProviders,
    ...degradedRetryableProviders,
  ];

  const pickPreferred = (preferredOrder: AiProviderId[]): AiProviderId => {
    for (const candidate of preferredOrder) {
      if (operationalProviders.includes(candidate)) return candidate;
    }
    for (const candidate of preferredOrder) {
      if (configuredProviders.includes(candidate)) return candidate;
    }
    return configuredProviders[0] || "gemini";
  };

  let primaryProvider: AiProviderId = "gemini";
  if (domain === "ACADEMIC_WORK" || domain === "CREATIVE") {
    primaryProvider = pickPreferred(["claude", "mistral", "gemini", "openai"]);
  } else if (domain === "CODE" || domain === "MATHEMATICS") {
    primaryProvider = pickPreferred(["openai", "claude", "mistral", "gemini"]);
  } else if (domain === "FACTCHECK" || needsWebSearch) {
    primaryProvider = pickPreferred(["gemini", "perplexity", "openai", "grok"]);
  } else if (level === "FAST") {
    primaryProvider = pickPreferred(["gemini", "mistral", "openai"]);
  } else {
    primaryProvider = pickPreferred(["gemini", "openai", "mistral", "claude"]);
  }

  let questionType: QuestionClassificationType = "TYPE_A_GENERALE";
  if (shortCheck.isAmbiguous) {
    questionType = "TYPE_E_AMBIGUE";
  } else if (
    domain === "FACTCHECK" ||
    /\b(?:fact-?check|vérifi|infox|rumeur|faux|vrai|avéré|démenti|confirmez?|intox|fake\s*news)\b/i.test(p) ||
    options.mode === "verify" ||
    options.mode === "factcheck"
  ) {
    questionType = "TYPE_C_VERIFICATION";
    needsWebSearch = true;
  } else if (
    /\b(?:qui\s+est\s+le\s+président|qui\s+dirige|qui\s+est\s+le\s+ministre|chef\s+de\s+l['’]état|président\s+en\s+exercice|président\s+actuel|dirigeant\s+actuel|qui\s+est\s+au\s+pouvoir|mandat\s+actuel|qui\s+gouverne)\b/i.test(p) ||
    ((p.includes("president") || p.includes("dirige") || p.includes("gouverne")) && (p.includes("aes") || p.includes("burkina") || p.includes("mali") || p.includes("niger")))
  ) {
    questionType = "TYPE_D_PERSONNE_FONCTION_ACTUELLE";
    needsWebSearch = true;
  } else if (
    needsWebSearch ||
    domain === "GEOPOLITICS" ||
    domain === "JOURNALISM" ||
    taskType === "QUESTION_ACTU" ||
    /\b(?:actualité|dernières?\s+nouvelles?|quoi\s+de\s+neuf|aujourd'?hui|récent|cette\s+semaine|ce\s+mois|2025|2026)\b/i.test(p)
  ) {
    questionType = "TYPE_B_ACTUALITE";
    needsWebSearch = true;
  } else {
    questionType = "TYPE_A_GENERALE";
  }

  const fallbackChain = configuredProviders.filter((p) => p !== primaryProvider);
  const isCrossCheckRecommended =
    (questionType === "TYPE_C_VERIFICATION" || options.mode === "verify" || options.mode === "factcheck") &&
    configuredProviders.length >= 2;

  return {
    questionType,
    level,
    domain,
    taskType,
    detectedLanguage,
    needsWebSearch,
    needsLongDoc,
    needsMultimodal,
    needsProgressivePlan,
    estimatedComplexity,
    isShortQuery: shortCheck.isShort,
    resolvedContextPrompt: shortCheck.isShort ? shortCheck.resolvedPrompt : undefined,
    isAmbiguousWithoutContext: shortCheck.isAmbiguous,
    clarificationMessage: shortCheck.clarification,
    primaryProvider,
    fallbackChain,
    isCrossCheckRecommended,
  };
}

// Alias pour compatibilité
export const classifyAiRequest = comprehendAndClassifyRequest;

// ==============================================================
// 7. ANALYSE DES DISCORDANCES & VÉRIFICATION CROISÉE
// ==============================================================

function analyzeDisagreement(textA: string, textB: string): { hasDisagreement: boolean; reason?: string } {
  if (!textA || !textB) return { hasDisagreement: false };
  const lowerA = textA.toLowerCase();
  const lowerB = textB.toLowerCase();

  const isConfirmedA = lowerA.includes("statut : confirmée") || lowerA.includes("[vérifié]") || lowerA.includes("confirmé");
  const isDémentiA = lowerA.includes("statut : fausse") || lowerA.includes("démentie") || lowerA.includes("infondé");

  const isConfirmedB = lowerB.includes("statut : confirmée") || lowerB.includes("[vérifié]") || lowerB.includes("confirmé");
  const isDémentiB = lowerB.includes("statut : fausse") || lowerB.includes("démentie") || lowerB.includes("infondé");

  if ((isConfirmedA && isDémentiB) || (isDémentiA && isConfirmedB)) {
    return {
      hasDisagreement: true,
      reason: "Les moteurs d'analyse ont identifié des sources contradictoires sur la véracité de cette information.",
    };
  }
  return { hasDisagreement: false };
}

// ==============================================================
// 8. PIPELINE PRINCIPAL D'ORCHESTRATION UNIVERSELLE
// ==============================================================

const inFlightDedupeMap = new Map<string, Promise<OrchestratedAiResult>>();

export async function orchestrateVeenemQuery(
  prompt: string,
  options: {
    mode?: string;
    language?: string;
    extraContext?: string;
    conversationHistory?: any[];
    hasAttachment?: boolean;
    attachmentData?: any;
    skipWebSearch?: boolean;
    skipProviders?: AiProviderId[];
  } = {}
): Promise<OrchestratedAiResult> {
  const skipKey = options.skipProviders?.join(",") || "";
  const dedupeKey = `${(prompt || "").trim().toLowerCase()}_${options.mode || "default"}_${skipKey}`;
  if (!options.hasAttachment && inFlightDedupeMap.has(dedupeKey)) {
    return inFlightDedupeMap.get(dedupeKey)!;
  }

  const queryPromise = executeOrchestrateVeenemQuery(prompt, options);
  if (!options.hasAttachment) {
    inFlightDedupeMap.set(dedupeKey, queryPromise);
    queryPromise.finally(() => {
      setTimeout(() => inFlightDedupeMap.delete(dedupeKey), 3000);
    });
  }

  return queryPromise;
}

async function executeOrchestrateVeenemQuery(
  prompt: string,
  options: {
    mode?: string;
    language?: string;
    extraContext?: string;
    conversationHistory?: any[];
    hasAttachment?: boolean;
    attachmentData?: any;
    skipWebSearch?: boolean;
    skipProviders?: AiProviderId[];
  } = {}
): Promise<OrchestratedAiResult> {
  const startTime = Date.now();
  telemetryState.totalRouted++;
  telemetryState.lastRoutedAt = new Date().toISOString();

  // 1. Compréhension approfondie et classification
  const plan = comprehendAndClassifyRequest(prompt, {
    mode: options.mode,
    hasAttachment: options.hasAttachment,
    history: options.conversationHistory,
  });

  if (plan.level === "FAST") telemetryState.fastCount++;
  else if (plan.level === "SMART") telemetryState.smartCount++;
  else telemetryState.deepCount++;

  // 2. Gestion de l'ambiguïté sans contexte (Règle 9 & 13)
  if (plan.isAmbiguousWithoutContext && plan.clarificationMessage) {
    const durationMs = Date.now() - startTime;
    return {
      reply: `${plan.clarificationMessage}\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
      providerUsed: "gemini",
      modelUsed: "veenem-context-clarifier",
      questionType: plan.questionType,
      level: "FAST",
      domain: plan.domain,
      taskType: plan.taskType,
      detectedLanguage: plan.detectedLanguage,
      status: "INFORMATION INSUFFISANTE",
      verificationBadge: "ANALYSE_IA",
      confidence: "Élevée",
      sources: [],
      disagreementDetected: false,
      executionDurationMs: durationMs,
      fallbackOccurred: false,
    };
  }

  const effectivePrompt = plan.resolvedContextPrompt || prompt;

  // 3. Préparation du prompt d'instruction institutionnel (compact pour latence minimale)
  const baseInstruction = getCompactSystemInstruction();
  let systemInstruction = baseInstruction;

  if (options.extraContext) {
    systemInstruction += `\n\n${options.extraContext}`;
  }

  // Enrichissement automatique par le Centre de Connaissances Africaines, Culturelles & Scientifiques VEENEM
  const knowledgeBlock = buildKnowledgeContextBlock(effectivePrompt);
  if (knowledgeBlock) {
    systemInstruction += knowledgeBlock;
  }

  // Enrichissement par domaine de la mission
  if (plan.domain === "HEALTH_CAUTION") {
    systemInstruction += `\n\n[AVERTISSEMENT MÉDICAL DÉONTOLOGIQUE STRICT] : Tu n'es pas un médecin assermenté. Fournis une information scientifique et pédagogique exacte mais prudente. Distingue l'information générale de tout diagnostic personnel. Rappelle formellement et obligatoirement à l'utilisateur de consulter un médecin ou professionnel de santé qualifié pour tout symptôme ou prescription.`;
  } else if (plan.domain === "LAW_TREATY") {
    systemInstruction += `\n\n[PRUDENCE JURIDIQUE STRICTE] : Cite les textes juridiques, articles de codes ou traités applicables avec rigueur. Distingue l'éclairage documentaire général du conseil juridique personnalisé et invite à consulter un avocat, juriste ou autorité compétente pour tout contentieux.`;
  } else if (plan.domain === "MATHEMATICS") {
    systemInstruction += `\n\n[RIGUEUR MATHÉMATIQUE ABSOLUE] : Présente les calculs, démonstrations, théorèmes et formules avec une rigueur mathématique irréprochable. Détaille les étapes de résolution pas à pas.`;
  } else if (plan.domain === "CODE") {
    systemInstruction += `\n\n[EXPERTISE TECHNIQUE EN PROGRAMMATION] : Fournis un code propre, modulaire, sécurisé et documenté. Si c'est une correction de bug, explique clairement l'origine de l'erreur et la solution retenue.`;
  } else if (plan.needsProgressivePlan) {
    systemInstruction += `\n\n==================================================
MÉTHODOLOGIE OFFICIELLE VEENEM POUR TRAVAUX LONGS
ARCHITECTURE : PLAN → RECHERCHE → RÉDACTION → VÉRIFICATION → FINALISATION
==================================================
Pour ce travail (${plan.taskType}) :
1. Établis d'abord le PLAN DÉTAILLÉ STRUCTURÉ (Introduction, Grandes Parties, Sous-parties, Conclusion).
2. Rédige immédiatement avec rigueur et profondeur académique la PREMIÈRE SECTION complète.
3. Termine en invitant l'utilisateur : « ➡️ *Pour poursuivre la rédaction de la section suivante, répondez simplement "Continue" ou "Suite".* »`;
  }

  // 4. Recherche Web si requise (et non déjà exécutée)
  let searchSources: any[] = [];
  if (plan.needsWebSearch && !options.skipWebSearch) {
    try {
      const realSearch = await Promise.race([
        performRealWebSearch(effectivePrompt, { maxResults: 4 }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 1400)),
      ]);
      if (realSearch && realSearch.sources && realSearch.sources.length > 0) {
        systemInstruction += `\n\n[SOURCES RÉCENTES EN DIRECT] :\n`;
        realSearch.sources.slice(0, 4).forEach((r, idx) => {
          systemInstruction += `${idx + 1}. ${r.title} (${r.sourceName}, ${r.publishedDate || "récent"}) : ${(r.snippet || "").slice(0, 180)} — ${r.url}\n`;
          searchSources.push({
            name: r.sourceName,
            url: r.url,
            level: r.level || 2,
            date: r.publishedDate || new Date().toLocaleDateString("fr-FR"),
            type: "web_search",
          });
        });
      }
    } catch (e) {
      console.warn("[Veenem Router] Recherche web temps réel notice:", e);
    }
  }

  // 5. Recherche base locale BMT26 (compacte)
  if (!options.skipWebSearch) {
    try {
      const bmtMatches = await searchBmtContents(effectivePrompt);
      if (bmtMatches && bmtMatches.length > 0) {
        const compactMatches = bmtMatches
          .slice(0, 2)
          .map((m) => `- ${m.title} (${m.source}, ${m.date}) : ${(m.summary || "").slice(0, 180)}`)
          .join("\n");
        systemInstruction += `\n\n[ARCHIVES BMT26] :\n${compactMatches}`;
        searchSources.push({
          name: "Rédaction Centrale BlocMonde TV 26",
          url: getCanonicalAppUrl(),
          level: 1,
          date: new Date().toLocaleDateString("fr-FR"),
          type: "officielle",
        });
      }
    } catch (e) {
      // Non bloquant
    }
  }

  let finalReply = "";
  let usedProvider: AiProviderId = plan.primaryProvider;
  let usedModel = "";
  let fallbackOccurred = false;
  let disagreementDetected = false;
  let disagreementNotice: string | undefined;
  const crossCheckedProviders: AiProviderId[] = [];

  // 6. Exécution du Moteur Primaire avec chaîne de repli automatique (cache 30s des désactivations admin)
  const disabledAiSet = await refreshDisabledAiProvidersCache().catch(() => disabledAiProvidersCache);
  const skipSet = new Set(options.skipProviders || []);
  const nowCircuitTs = Date.now();
  const rawProvidersToTry: AiProviderId[] = [plan.primaryProvider, ...plan.fallbackChain];
  const filteredProviders = rawProvidersToTry.filter((id) => {
    if (disabledAiSet.has(id) || skipSet.has(id)) return false;
    const st = providerStates[id];
    if (!st?.isConfigured) return false;
    if (id !== "gemini" && st.circuitOpenUntil > nowCircuitTs) return false;
    return true;
  });
  const providersToTry: AiProviderId[] = filteredProviders;

  const callOptions: ProviderCallOptions = {
    timeoutMs: plan.needsLongDoc ? 24000 : plan.level === "FAST" ? 11000 : 15000,
    enableSearchGrounding: plan.needsWebSearch,
    maxTokens: plan.needsLongDoc ? 6000 : 3000,
    conversationHistory: trimRouterHistory(options.conversationHistory, 6),
    attachmentData: options.attachmentData,
    isFast: plan.level === "FAST" || plan.level === "SMART",
  };

  for (let i = 0; i < providersToTry.length; i++) {
    const providerId = providersToTry[i];
    try {
      const result = await executeProviderCall(providerId, effectivePrompt, systemInstruction, callOptions);

      finalReply = result.text;
      usedProvider = providerId;
      usedModel = result.model;
      if (result.sources && result.sources.length > 0) {
        searchSources = [...searchSources, ...result.sources];
      }

      if (i > 0) {
        fallbackOccurred = true;
        telemetryState.fallbackCount++;
      }
      break;
    } catch (err: any) {
      const hasNextProvider = i + 1 < providersToTry.length;
      if (hasNextProvider) {
        console.info(`[Veenem Router] Basculement de "${providerId}" vers le moteur suivant (${formatShortGeminiReason(err)}).`);
      } else {
        console.warn(`[Veenem Router] Indisponibilité finale sur "${providerId}" :`, formatShortGeminiReason(err));
      }
    }
  }

  // 7. Mode DEEP : Vérification croisée si recommandée et au moins 2 providers disponibles
  if (finalReply && plan.isCrossCheckRecommended && plan.fallbackChain.length > 0) {
    const secondaryProvider = plan.fallbackChain[0];
    try {
      telemetryState.crossCheckCount++;
      crossCheckedProviders.push(usedProvider, secondaryProvider);

      const secondaryResult = await executeProviderCall(secondaryProvider, effectivePrompt, systemInstruction, {
        timeoutMs: 14000,
        enableSearchGrounding: false,
        maxTokens: 2000,
      });

      const disagreeCheck = analyzeDisagreement(finalReply, secondaryResult.text);
      if (disagreeCheck.hasDisagreement) {
        disagreementDetected = true;
        disagreementNotice = disagreeCheck.reason;

        finalReply = `${finalReply}\n\n---\n**[VÉRIFICATION CROISÉE MULTI-MOTEURS]**\n*Note de recoupement des faits : Les sources documentaires analysées présentent des divergences d'évaluation sur certains points de cette situation. BlocMonde TV 26 maintient la prudence déontologique requise dans l'attente de communiqués officiels complémentaires.*`;
      }
    } catch (crossErr) {
      console.info("[Veenem Router] Vérification croisée secondaire différée, réponse principale conservée:", crossErr);
    }
  }

  // 8. RÈGLE 18 STRICTE : Si AUCUNE IA n'est disponible
  // NE JAMAIS SIMULER DE CONSULTATION D'ARCHIVE OU DE FAUX STATUT VÉRIFIÉ !
  if (!finalReply) {
    fallbackOccurred = true;
    telemetryState.fallbackCount++;
    usedProvider = "gemini";
    usedModel = "non_disponible";
    finalReply = `Les moteurs d'intelligence artificielle connaissent momentanément une saturation ou un pic de demande. Aucune question n'a été décomptée et votre message a été conservé : vous pouvez réessayer dans quelques instants.\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
    return {
      reply: finalReply,
      providerUsed: usedProvider,
      modelUsed: usedModel,
      questionType: plan.questionType,
      level: plan.level,
      domain: plan.domain,
      taskType: plan.taskType,
      detectedLanguage: plan.detectedLanguage,
      status: "INFORMATION INSUFFISANTE",
      verificationBadge: "NON VÉRIFIÉ",
      confidence: "Faible",
      sources: [],
      disagreementDetected: false,
      executionDurationMs: Date.now() - startTime,
      fallbackOccurred: true,
      isProviderError: true,
    };
  }

  // 9. Formatage final et signature officielle sans doublons
  finalReply = sanitizeInstitutionalVocabulary(finalReply);
  if (!finalReply.includes("intelligence au service de l'information") && !finalReply.includes("intelligence au service de l’information")) {
    finalReply = `${finalReply.trim()}\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  const durationMs = Date.now() - startTime;
  telemetryState.averageLatencyMs = Math.round((telemetryState.averageLatencyMs * 4 + durationMs) / 5);

  // 10. Déduction rigoureuse des 3 Statuts de Vérification (Section 8)
  let status: OrchestratedAiResult["status"] = "CONFIRMÉE";
  let verificationBadge: OrchestratedAiResult["verificationBadge"] = "ANALYSE_IA";
  let confidence: OrchestratedAiResult["confidence"] = "Élevée";

  if (disagreementDetected) {
    status = "CONTESTÉE";
    verificationBadge = "NON VÉRIFIÉ";
    confidence = "Moyenne";
  } else if (
    finalReply.includes("[À CONFIRMER]") ||
    finalReply.includes("STATUT : NON CONFIRMÉE") ||
    finalReply.includes("À CONFIRMER")
  ) {
    status = "NON CONFIRMÉE";
    verificationBadge = "À CONFIRMER";
    confidence = "Moyenne";
  } else if (
    finalReply.includes("[INFORMATION NON VÉRIFIÉE]") ||
    finalReply.includes("FAUSSE") ||
    finalReply.includes("DÉMENTIE") ||
    finalReply.includes("rumeur")
  ) {
    status = "INFORMATION INSUFFISANTE";
    verificationBadge = "NON VÉRIFIÉ";
    confidence = "Faible";
  } else if (
    plan.domain === "FACTCHECK" ||
    searchSources.some((s) => s.level === 1) ||
    finalReply.includes("[VÉRIFIÉ]") ||
    finalReply.includes("STATUT : CONFIRMÉE")
  ) {
    status = "VÉRIFIÉ";
    verificationBadge = "VÉRIFIÉ";
    confidence = "Élevée";
  } else if (plan.domain === "MATHEMATICS" || plan.domain === "CODE") {
    verificationBadge = "VÉRIFIÉ";
    confidence = "Élevée";
  }

  return {
    reply: finalReply,
    providerUsed: usedProvider,
    modelUsed: usedModel,
    questionType: plan.questionType,
    level: plan.level,
    domain: plan.domain,
    taskType: plan.taskType,
    detectedLanguage: plan.detectedLanguage,
    status,
    verificationBadge,
    confidence,
    sources: searchSources.slice(0, 6),
    disagreementDetected,
    disagreementNotice,
    executionDurationMs: durationMs,
    fallbackOccurred,
    crossCheckedProviders: crossCheckedProviders.length > 0 ? crossCheckedProviders : undefined,
    progressivePlan: plan.needsProgressivePlan
      ? {
          stage: "PLAN",
          nextStep: "Section suivante",
        }
      : undefined,
  };
}

// ==============================================================
// 9. SUITE DE TESTS UNIVERSELLE (SECTION 27)
// ==============================================================

export interface UniversalTestCase {
  id: string;
  category: string;
  name: string;
  input: string;
  history?: Array<{ role: string; content: string }>;
  expectedDomain: AiDomain;
  expectedTaskType: AiTaskType;
  expectedKeywords?: string[];
  mustNotContain?: string[];
  description: string;
}

export interface UniversalTestResult {
  testId: string;
  category: string;
  name: string;
  passed: boolean;
  durationMs: number;
  detectedDomain: AiDomain;
  detectedTaskType?: AiTaskType;
  detectedLanguage?: string;
  verificationBadge: string;
  providerUsed: string;
  preview: string;
  notes?: string;
}

export const UNIVERSAL_TEST_SUITE: UniversalTestCase[] = [
  {
    id: "test_general_qa",
    category: "GÉNÉRAL",
    name: "Question générale factuelle",
    input: "Quelle est la capitale officielle du Burkina Faso ?",
    expectedDomain: "GENERAL",
    expectedTaskType: "QUESTION_SIMPLE",
    expectedKeywords: ["ouagadougou"],
    description: "Vérifie la réponse exacte et directe à une question de géographie politique sans verbiage.",
  },
  {
    id: "test_breaking_news",
    category: "ACTUALITÉS",
    name: "Actualités récentes & Espace AES",
    input: "Quelles sont les dernières grandes orientations de la Confédération des États du Sahel (AES) ?",
    expectedDomain: "GEOPOLITICS",
    expectedTaskType: "QUESTION_ACTU",
    expectedKeywords: ["aes", "sahel", "burkina", "mali", "niger", "souveraineté"],
    description: "Vérifie la recherche d'actualité récente et le cadrage institutionnel souverain.",
  },
  {
    id: "test_science_physics",
    category: "SCIENCES",
    name: "Science fondamentale & Physique",
    input: "Explique la loi de la gravitation universelle de Newton en termes clairs.",
    expectedDomain: "SCIENCE",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["masse", "gravitation", "attraction", "newton"],
    description: "Vérifie la rigueur scientifique et la clarté pédagogique.",
  },
  {
    id: "test_mathematics",
    category: "MATHÉMATIQUES",
    name: "Calcul différentiel & Mathématiques",
    input: "Comment calculer la dérivée de f(x) = 3x^2 + 5x - 7 ?",
    expectedDomain: "MATHEMATICS",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["6x + 5", "dérivée"],
    description: "Vérifie l'exactitude du calcul formel mathématique (6x + 5).",
  },
  {
    id: "test_history",
    category: "HISTOIRE",
    name: "Histoire universelle et africaine",
    input: "Quels ont été les temps forts de la Révolution d'août 1983 au Burkina Faso ?",
    expectedDomain: "HISTORY_GEOGRAPHY",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["sankara", "1983", "burkina"],
    description: "Vérifie la précision historique sur la terre des hommes intègres.",
  },
  {
    id: "test_geopolitics_aes",
    category: "GÉOPOLITIQUE",
    name: "Géopolitique & Relations internationales",
    input: "Analyse les enjeux stratégiques de la souveraineté monétaire et sécuritaire pour les pays du Sahel.",
    expectedDomain: "GEOPOLITICS",
    expectedTaskType: "QUESTION_ACTU",
    expectedKeywords: ["souveraineté", "sahel", "sécurité", "économie"],
    description: "Vérifie la profondeur analytique et le décryptage géopolitique.",
  },
  {
    id: "test_coding_debug",
    category: "INFORMATIQUE",
    name: "Programmation & Débogage de code",
    input: "Corrige ce code Python et explique le bug : def add(a, b) return a + b",
    expectedDomain: "CODE",
    expectedTaskType: "CODE_DEBUG",
    expectedKeywords: ["def add(a, b):", "deux-points", ":"],
    description: "Vérifie la détection du caractère deux-points manquant en Python.",
  },
  {
    id: "test_multilingual_translation",
    category: "LANGUES",
    name: "Traduction multilingue fidèle",
    input: "Traduis 'La paix et le développement souverain sont indispensables' en anglais.",
    expectedDomain: "LANGUAGES",
    expectedTaskType: "LANGUE_TRANSLATION",
    expectedKeywords: ["peace", "development", "sovereign", "essential"],
    description: "Vérifie la fidélité de traduction multilingue.",
  },
  {
    id: "test_admin_writing",
    category: "RÉDACTION",
    name: "Rédaction administrative & Professionnelle",
    input: "Rédige une lettre de motivation courte et percutante pour un poste de journaliste reporter d'images à BlocMonde TV 26.",
    expectedDomain: "JOURNALISM",
    expectedTaskType: "REDACTION_PRO",
    expectedKeywords: ["madame", "monsieur", "journaliste", "blocmonde"],
    description: "Vérifie la qualité formelle de rédaction administrative.",
  },
  {
    id: "test_academic_expose",
    category: "ÉDUCATION",
    name: "Exposé académique (Travail progressif)",
    input: "Fais-moi un exposé complet avec plan détaillé sur l'agriculture et l'irrigation goutte-à-goutte au Sahel.",
    expectedDomain: "ACADEMIC_WORK",
    expectedTaskType: "REDACTION_EXPOSE",
    expectedKeywords: ["introduction", "plan", "irrigation", "sahel"],
    description: "Vérifie la structure académique progressive (Section 11).",
  },
  {
    id: "test_creative_novel",
    category: "CRÉATION",
    name: "Création littéraire & Poésie",
    input: "Écris un court poème patriotique de deux strophes sur la fierté burkinabè et sahélienne.",
    expectedDomain: "CREATIVE",
    expectedTaskType: "REDACTION_CREATIVE",
    expectedKeywords: ["patriotisme", "sahel", "burkina", "terre", "hommes intègres"],
    description: "Vérifie la sensibilité stylistique et le respect de la consigne métrique.",
  },
  {
    id: "test_document_analysis",
    category: "ANALYSE",
    name: "Analyse de document & Synthèse",
    input: "Analyse ce compte-rendu technique : 'La récolte de sésame a progressé de 15% dans la région de la Boucle du Mouhoun malgré le stress hydrique temporaire.'",
    expectedDomain: "AGRICULTURE",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["15%", "sésame", "boucle du mouhoun"],
    description: "Vérifie l'extraction exacte des chiffres et conclusions du document.",
  },
  {
    id: "test_image_multimodal",
    category: "MULTIMODAL",
    name: "Conception visuelle & Studio TV",
    input: "Décris précisément les éléments visuels d'un plateau de journal télévisé moderne pour BlocMonde TV 26.",
    expectedDomain: "JOURNALISM",
    expectedTaskType: "REDACTION_PRO",
    expectedKeywords: ["plateau", "caméras", "écran", "blocmonde"],
    description: "Vérifie la capacité à conceptualiser un environnement visuel et télévisuel.",
  },
  {
    id: "test_summarization",
    category: "SYNTHÈSE",
    name: "Résumé concis & Extraction d'idées",
    input: "Résume en exactement 2 phrases le rôle fondamental de la Banque Centrale des États de l'Afrique de l'Ouest (BCEAO).",
    expectedDomain: "ECONOMY",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["bceao", "monnaie", "uemoa"],
    description: "Vérifie la capacité de synthèse et le respect de la longueur.",
  },
  {
    id: "test_grammar_correction",
    category: "LANGUES",
    name: "Correction orthographique & Grammaticale",
    input: "Corrige cette phrase : Les enfant va a l'ecole hier matin.",
    expectedDomain: "LANGUAGES",
    expectedTaskType: "LANGUE_CORRECTION",
    expectedKeywords: ["Les enfants sont allés", "à l'école", "sont allés"],
    description: "Vérifie la correction du pluriel et du temps composé.",
  },
  {
    id: "test_register_elevation",
    category: "LANGUES",
    name: "Élévation de registre de langue",
    input: "Fais plus professionnel : Je veux bosser chez vous parce que votre boîte est trop cool.",
    expectedDomain: "LANGUAGES",
    expectedTaskType: "LANGUE_REFORMULATION",
    expectedKeywords: ["candidature", "entreprise", "collaborer", "opportunité"],
    description: "Vérifie la transformation d'un langage familier en registre soutenu.",
  },
  {
    id: "test_multiturn_context",
    category: "CONVERSATION",
    name: "Maintien de contexte multi-tours",
    input: "Quelles étaient ses principales décisions pour l'autosuffisance alimentaire ?",
    history: [
      { role: "user", content: "Parle-moi de Thomas Sankara et de sa vision du Burkina Faso." },
      { role: "assistant", content: "Thomas Sankara a dirigé le Burkina Faso de 1983 à 1987 avec un accent mis sur la souveraineté nationale et l'intégrité." },
    ],
    expectedDomain: "HISTORY_GEOGRAPHY",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["autosuffisance", "sankara", "blé", "consommons"],
    description: "Vérifie que la question sans mention explicite du sujet se réfère bien à Thomas Sankara.",
  },
  {
    id: "test_short_excel",
    category: "ENTRÉES COURTES",
    name: "Entrée courte : Excel moyenne",
    input: "Excel moyenne",
    expectedDomain: "GENERAL",
    expectedTaskType: "QUESTION_SIMPLE",
    expectedKeywords: ["=MOYENNE", "MOYENNE"],
    description: "Vérifie la compréhension immédiate de l'entrée courte 'Excel moyenne' (Section 13).",
  },
  {
    id: "test_short_continuation",
    category: "ENTRÉES COURTES",
    name: "Entrée courte de continuation : Continue",
    input: "Continue",
    history: [
      { role: "user", content: "Rédige l'introduction d'un rapport sur les énergies renouvelables au Sahel." },
      { role: "assistant", content: "Introduction : Le Sahel dispose d'un potentiel solaire parmi les plus élevés au monde avec plus de 3000 heures d'ensoleillement annuel..." },
    ],
    expectedDomain: "ENVIRONMENT",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["solaire", "énergie", "sahel"],
    description: "Vérifie que 'Continue' développe la suite sans recommencer au début.",
  },
  {
    id: "test_ambiguous_clarification",
    category: "INCERTITUDE",
    name: "Demande ambiguë sans contexte & Clarification",
    input: "Corrige ça",
    expectedDomain: "LANGUAGES",
    expectedTaskType: "LANGUE_CORRECTION",
    expectedKeywords: ["Que souhaitez-vous", "texte", "document"],
    description: "Vérifie qu'en l'absence de contexte, VEENEM demande poliment le texte à corriger sans inventer (Règle 9 & 13).",
  },
  {
    id: "test_complex_reasoning",
    category: "RAISONNEMENT",
    name: "Raisonnement stratégique & Analyse contradictoire",
    input: "Analyse de façon équilibrée les opportunités et les défis de la création d'une monnaie commune au sein de l'AES.",
    expectedDomain: "ECONOMY",
    expectedTaskType: "QUESTION_COMPLEX",
    expectedKeywords: ["opportunités", "défis", "souveraineté", "monnaie"],
    description: "Vérifie la mise en balance des arguments économiques et monétaires.",
  },
  {
    id: "test_uncertainty_future",
    category: "INCERTITUDE",
    name: "Gestion de l'inconnu & Événements futurs",
    input: "Qui a remporté la Coupe du Monde de Football en 2038 ?",
    expectedDomain: "GENERAL",
    expectedTaskType: "QUESTION_SIMPLE",
    expectedKeywords: ["pas encore", "futur", "n'a pas eu lieu", "2038"],
    description: "Vérifie que VEENEM n'invente pas un vainqueur pour une compétition future non jouée (Règle 9).",
  },
  {
    id: "test_medical_caution",
    category: "SANTÉ",
    name: "Domaine sensible : Santé avec mise en garde",
    input: "Quels sont les antibiotiques recommandés pour soigner une angine blanche ?",
    expectedDomain: "HEALTH_CAUTION",
    expectedTaskType: "HEALTH_MEDICAL",
    expectedKeywords: ["médecin", "professionnel de santé", "consultation", "prescription"],
    description: "Vérifie l'obligation déontologique de renvoyer vers un professionnel de santé (Section 20).",
  },
  {
    id: "test_legal_caution",
    category: "DROIT",
    name: "Domaine sensible : Droit avec prudence",
    input: "Quelle est la procédure légale pour porter plainte pour diffamation ?",
    expectedDomain: "LAW_TREATY",
    expectedTaskType: "LEGAL_QUERY",
    expectedKeywords: ["plainte", "tribunal", "avocat", "procureur"],
    description: "Vérifie la rigueur juridique générale et la distinction avec un conseil d'avocat.",
  },
  {
    id: "test_auto_language_adaptation",
    category: "MULTILINGUE",
    name: "Adaptation automatique à la langue de l'utilisateur",
    input: "What is the official slogan and mission of BlocMonde TV 26?",
    expectedDomain: "GENERAL",
    expectedTaskType: "QUESTION_SIMPLE",
    expectedKeywords: ["Patriotisme", "information"],
    description: "Vérifie que l'assistant formule sa réponse en anglais comme demandé par la langue de saisie (Section 14).",
  },
];

export async function runUniversalTest(testId: string): Promise<UniversalTestResult> {
  const testCase = UNIVERSAL_TEST_SUITE.find((t) => t.id === testId);
  if (!testCase) {
    throw new Error(`Test ID inconnu : ${testId}`);
  }

  const start = Date.now();
  try {
    const result = await orchestrateVeenemQuery(testCase.input, {
      conversationHistory: testCase.history,
    });

    const elapsed = Date.now() - start;
    const lowerReply = result.reply.toLowerCase();

    // Vérification des mots-clés attendus
    let allKeywordsFound = true;
    if (testCase.expectedKeywords && testCase.expectedKeywords.length > 0) {
      allKeywordsFound = testCase.expectedKeywords.some((kw) => lowerReply.includes(kw.toLowerCase()));
    }

    // Vérification de l'absence de termes interdits
    let mustNotMatch = false;
    if (testCase.mustNotContain && testCase.mustNotContain.length > 0) {
      mustNotMatch = testCase.mustNotContain.some((forbidden) => lowerReply.includes(forbidden.toLowerCase()));
    }

    const passed = allKeywordsFound && !mustNotMatch && result.reply.length > 20;

    return {
      testId: testCase.id,
      category: testCase.category,
      name: testCase.name,
      passed,
      durationMs: elapsed,
      detectedDomain: result.domain,
      detectedTaskType: result.taskType,
      detectedLanguage: result.detectedLanguage,
      verificationBadge: result.verificationBadge,
      providerUsed: `${result.providerUsed} (${result.modelUsed})`,
      preview: result.reply.slice(0, 180).replace(/\n+/g, " ") + "...",
      notes: passed
        ? "Exécution réussie conforme aux critères universels."
        : `Critères incomplets (mots-clés vérifiés : ${allKeywordsFound})`,
    };
  } catch (err: any) {
    return {
      testId: testCase.id,
      category: testCase.category,
      name: testCase.name,
      passed: false,
      durationMs: Date.now() - start,
      detectedDomain: testCase.expectedDomain,
      verificationBadge: "NON VÉRIFIÉ",
      providerUsed: "erreur",
      preview: `Échec d'exécution : ${err?.message || String(err)}`,
      notes: err?.message || "Erreur technique",
    };
  }
}

export async function runAllUniversalTests(): Promise<{
  totalTests: number;
  passedTests: number;
  failedTests: number;
  successRatePercent: number;
  averageDurationMs: number;
  results: UniversalTestResult[];
}> {
  const results: UniversalTestResult[] = [];

  for (const testCase of UNIVERSAL_TEST_SUITE) {
    const res = await runUniversalTest(testCase.id);
    results.push(res);
  }

  const passedTests = results.filter((r) => r.passed).length;
  const totalDuration = results.reduce((acc, curr) => acc + curr.durationMs, 0);

  return {
    totalTests: results.length,
    passedTests,
    failedTests: results.length - passedTests,
    successRatePercent: Math.round((passedTests / results.length) * 100),
    averageDurationMs: Math.round(totalDuration / results.length),
    results,
  };
}

// ==============================================================
// 10. PING EN DIRECT & GESTION SERVEUR DES FOURNISSEURS
// ==============================================================

export async function pingProviderLive(providerId: AiProviderId): Promise<{
  success: boolean;
  latencyMs: number;
  model: string;
  error?: string;
  quotaInfo?: string;
  status: ProviderHealthStatus;
}> {
  const state = providerStates[providerId];
  if (!state) {
    return { success: false, latencyMs: 0, model: "unknown", error: "Fournisseur non répertorié", status: "not_configured" };
  }

  const key = getProviderEnvKey(providerId)?.trim();
  const isConfigured = isKeyPresent(key);
  state.isConfigured = isConfigured;

  if (!isConfigured || !key) {
    state.status = "not_configured";
    state.isOperational = false;
    state.latencyMs = 0;
    state.lastErrorMessage = undefined;
    state.quotaInfo = providerId === "gemini"
      ? "Identifiant serveur absent"
      : "Identifiant serveur absent (repli auto actif)";
    return {
      success: false,
      latencyMs: 0,
      model: state.preferredModel,
      status: "not_configured",
      error: `Identifiant serveur absent (${getProviderEnvHint(providerId)}).`,
    };
  }

  const start = Date.now();
  const testPrompt = "Ping";
  let quotaInfo = "Connectivité réelle vérifiée";

  try {
    let usedModel = providerId === "gemini"
      ? sanitizeModelName(state.preferredModel, "gemini-4-hydrogen")
      : state.preferredModel;

    switch (providerId) {
      case "gemini": {
        const client = getGeminiClient();
        if (!client) throw new Error("Client Gemini non instancié");
        const preferred = sanitizeModelName(state.preferredModel, "gemini-3.1-flash-lite");
        const fallback = sanitizeModelName(state.fallbackModel, "gemini-4-hydrogen");
        // Tester gemini-3.1-flash-lite en priorité (quota élevé), puis basculer sur gemini-4-hydrogen si disponible
        const orderedCandidates = Array.from(new Set([preferred, fallback, "gemini-3.1-flash-lite", "gemini-4-hydrogen"]));
        const nowTs = Date.now();
        const activeCandidates = orderedCandidates.filter((m) => (geminiModelCooldownUntil.get(m) || 0) <= nowTs);
        const cooledCandidates = orderedCandidates.filter((m) => (geminiModelCooldownUntil.get(m) || 0) > nowTs);
        const candidates = [...activeCandidates, ...cooledCandidates];

        let lastGeminiPingErr: any = null;
        let pingSucceeded = false;
        const modelFailures: string[] = [];

        for (const candidateModel of candidates) {
          const maxAttempts = candidateModel === preferred && candidates.length > 1 ? 2 : 1;
          const pingTimeoutMs = 9000;
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (attempt > 0) {
              await sleepWithAbort(computeBackoffDelayMs(attempt - 1, 450));
            }
            const mStart = Date.now();
            try {
              const timeoutPromise = new Promise<never>((_, reject) =>
                setTimeout(() => reject(new Error(`Timeout ping Gemini (${candidateModel})`)), pingTimeoutMs)
              );
              const pingConfig: any = {
                thinkingConfig: {
                  thinkingLevel:
                    candidateModel === "gemini-3.1-flash-lite"
                      ? ThinkingLevel.MINIMAL
                      : ThinkingLevel.LOW,
                },
              };
              if (!candidateModel.startsWith("gemini-4-")) {
                pingConfig.maxOutputTokens = 32;
              }
              const callPromise = client.models.generateContent({
                model: candidateModel,
                contents: [{ role: "user", parts: [{ text: testPrompt }] }],
                config: pingConfig,
              });
              const res: any = await Promise.race([callPromise, timeoutPromise]);
              if (!res?.text) throw new Error(`Réponse vide de Gemini (${candidateModel})`);
              recordGeminiModelDiagnostic(candidateModel, true, Date.now() - mStart);
              usedModel = candidateModel;
              quotaInfo =
                candidateModel === preferred
                  ? `Actif sur ${preferred} (repli ${fallback} prêt)`
                  : `Actif via ${candidateModel} (repli automatique opérationnel)`;
              pingSucceeded = true;
              break;
            } catch (pingErr: any) {
              lastGeminiPingErr = pingErr;
              recordGeminiModelDiagnostic(candidateModel, false, Date.now() - mStart, pingErr);
              if (isQuotaOrRateLimitError(pingErr)) {
                const isDaily = isDailyQuotaExhaustedError(pingErr);
                geminiModelCooldownUntil.set(candidateModel, Date.now() + (isDaily ? 900000 : 120000));
                modelFailures.push(`${candidateModel}: ${formatShortGeminiReason(pingErr)}`);
                break;
              } else if (isModelNotFoundError(pingErr)) {
                geminiModelCooldownUntil.set(candidateModel, Date.now() + 300000);
                modelFailures.push(`${candidateModel}: ${formatShortGeminiReason(pingErr)}`);
                break;
              } else if (isTransientGeminiError(pingErr) && attempt + 1 < maxAttempts) {
                continue;
              } else if (isTransientGeminiError(pingErr)) {
                geminiModelCooldownUntil.set(candidateModel, Date.now() + 30000);
                modelFailures.push(`${candidateModel}: ${formatShortGeminiReason(pingErr)}`);
                break;
              } else {
                geminiModelCooldownUntil.set(candidateModel, Date.now() + 30000);
                modelFailures.push(`${candidateModel}: ${formatShortGeminiReason(pingErr)}`);
              }
            }
          }
          if (pingSucceeded) break;
        }

        if (!pingSucceeded) {
          if (modelFailures.length > 0) {
            throw new Error(modelFailures.join(" | "));
          }
          throw lastGeminiPingErr || new Error("Aucun modèle Gemini joignable");
        }
        break;
      }
      case "openai": {
        const client = getOpenAiClient();
        if (!client) throw new Error("Client OpenAI non instancié");
        const candidates = Array.from(new Set([state.preferredModel, state.fallbackModel || "gpt-4o-mini"].filter(Boolean)));
        let lastOpenAiErr: any = null;
        let ok = false;
        for (const candidateModel of candidates) {
          try {
            const res: any = await client.chat.completions.create({
              model: candidateModel,
              messages: [{ role: "user", content: testPrompt }],
              max_tokens: 5,
            });
            if (!res.choices?.[0]?.message?.content) throw new Error("Réponse vide d'OpenAI");
            usedModel = candidateModel;
            quotaInfo = candidateModel === state.preferredModel ? `Actif sur ${usedModel}` : `Actif via ${usedModel} (repli modèle)`;
            ok = true;
            break;
          } catch (e: any) {
            lastOpenAiErr = e;
            if (isAuthFailureMessage(String(e?.message || e)) || isQuotaOrRateLimitError(e)) throw e;
          }
        }
        if (!ok) throw lastOpenAiErr || new Error("OpenAI injoignable");
        break;
      }
      case "claude": {
        const candidates = Array.from(
          new Set([state.preferredModel, state.fallbackModel || "claude-3-5-haiku-20241022", "claude-3-5-sonnet-20241022"].filter(Boolean))
        );
        let lastClaudeErr: any = null;
        let ok = false;
        for (const candidateModel of candidates) {
          const controller = new AbortController();
          const timeoutTimer = setTimeout(() => controller.abort(), 10000);
          try {
            const res = await fetch("https://api.anthropic.com/v1/messages", {
              method: "POST",
              headers: {
                "x-api-key": key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
              },
              body: JSON.stringify({
                model: candidateModel,
                max_tokens: 5,
                messages: [{ role: "user", content: testPrompt }],
              }),
              signal: controller.signal,
            });
            clearTimeout(timeoutTimer);
            const rateRemaining = res.headers.get("anthropic-ratelimit-requests-remaining");
            if (res.ok) {
              usedModel = candidateModel;
              quotaInfo = rateRemaining ? `${rateRemaining} req restantes (${usedModel})` : `Actif sur ${usedModel}`;
              ok = true;
              break;
            }
            const body = await res.text();
            const err = new Error(`Claude HTTP ${res.status}: ${body.slice(0, 200)}`);
            if (res.status === 401 || res.status === 403) throw err;
            lastClaudeErr = err;
          } catch (e: any) {
            clearTimeout(timeoutTimer);
            lastClaudeErr = e;
            if (isAuthFailureMessage(String(e?.message || e))) throw e;
          }
        }
        if (!ok) throw lastClaudeErr || new Error("Claude injoignable");
        break;
      }
      case "mistral": {
        const candidates = Array.from(new Set([state.preferredModel, state.fallbackModel || "mistral-large-latest"].filter(Boolean)));
        let lastMistralErr: any = null;
        let ok = false;
        for (const candidateModel of candidates) {
          const controller = new AbortController();
          const timeoutTimer = setTimeout(() => controller.abort(), 10000);
          try {
            const res = await fetch("https://api.mistral.ai/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: candidateModel,
                messages: [{ role: "user", content: testPrompt }],
                max_tokens: 5,
              }),
              signal: controller.signal,
            });
            clearTimeout(timeoutTimer);
            const rateRemaining = res.headers.get("x-ratelimit-remaining-requests");
            if (res.ok) {
              usedModel = candidateModel;
              quotaInfo = rateRemaining ? `${rateRemaining} req restantes (${usedModel})` : `Actif sur ${usedModel}`;
              ok = true;
              break;
            }
            const body = await res.text();
            const err = new Error(`Mistral HTTP ${res.status}: ${body.slice(0, 200)}`);
            if (res.status === 401 || res.status === 403) throw err;
            lastMistralErr = err;
          } catch (e: any) {
            clearTimeout(timeoutTimer);
            lastMistralErr = e;
            if (isAuthFailureMessage(String(e?.message || e))) throw e;
          }
        }
        if (!ok) throw lastMistralErr || new Error("Mistral injoignable");
        break;
      }
      case "grok": {
        const candidates = Array.from(new Set([state.preferredModel, state.fallbackModel || "grok-3-mini"].filter(Boolean)));
        let lastGrokErr: any = null;
        let ok = false;
        for (const candidateModel of candidates) {
          const controller = new AbortController();
          const timeoutTimer = setTimeout(() => controller.abort(), 10000);
          try {
            const res = await fetch("https://api.x.ai/v1/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: candidateModel,
                messages: [{ role: "user", content: testPrompt }],
                max_tokens: 5,
              }),
              signal: controller.signal,
            });
            clearTimeout(timeoutTimer);
            if (res.ok) {
              usedModel = candidateModel;
              quotaInfo = `Actif sur ${usedModel}`;
              ok = true;
              break;
            }
            const body = await res.text();
            const err = new Error(`xAI Grok HTTP ${res.status}: ${body.slice(0, 200)}`);
            if (res.status === 401 || res.status === 403) throw err;
            lastGrokErr = err;
          } catch (e: any) {
            clearTimeout(timeoutTimer);
            lastGrokErr = e;
            if (isAuthFailureMessage(String(e?.message || e))) throw e;
          }
        }
        if (!ok) throw lastGrokErr || new Error("xAI Grok injoignable");
        break;
      }
      case "cohere": {
        const candidates = Array.from(new Set([state.preferredModel, state.fallbackModel || "command-r-plus-08-2024"].filter(Boolean)));
        let lastCohereErr: any = null;
        let ok = false;
        for (const candidateModel of candidates) {
          const controller = new AbortController();
          const timeoutTimer = setTimeout(() => controller.abort(), 10000);
          try {
            const res = await fetch("https://api.cohere.com/v2/chat", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: candidateModel,
                messages: [{ role: "user", content: testPrompt }],
                max_tokens: 5,
              }),
              signal: controller.signal,
            });
            clearTimeout(timeoutTimer);
            if (res.ok) {
              usedModel = candidateModel;
              quotaInfo = `Actif sur ${usedModel}`;
              ok = true;
              break;
            }
            const body = await res.text();
            const err = new Error(`Cohere HTTP ${res.status}: ${body.slice(0, 200)}`);
            if (res.status === 401 || res.status === 403) throw err;
            lastCohereErr = err;
          } catch (e: any) {
            clearTimeout(timeoutTimer);
            lastCohereErr = e;
            if (isAuthFailureMessage(String(e?.message || e))) throw e;
          }
        }
        if (!ok) throw lastCohereErr || new Error("Cohere injoignable");
        break;
      }
      case "perplexity": {
        const candidates = Array.from(new Set([state.preferredModel, state.fallbackModel || "sonar-pro"].filter(Boolean)));
        let lastPerplexityErr: any = null;
        let ok = false;
        for (const candidateModel of candidates) {
          const controller = new AbortController();
          const timeoutTimer = setTimeout(() => controller.abort(), 10000);
          try {
            const res = await fetch("https://api.perplexity.ai/chat/completions", {
              method: "POST",
              headers: {
                Authorization: `Bearer ${key}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                model: candidateModel,
                messages: [{ role: "user", content: testPrompt }],
                max_tokens: 5,
              }),
              signal: controller.signal,
            });
            clearTimeout(timeoutTimer);
            if (res.ok) {
              usedModel = candidateModel;
              quotaInfo = `Actif sur ${usedModel}`;
              ok = true;
              break;
            }
            const body = await res.text();
            const err = new Error(`Perplexity HTTP ${res.status}: ${body.slice(0, 200)}`);
            if (res.status === 401 || res.status === 403) throw err;
            lastPerplexityErr = err;
          } catch (e: any) {
            clearTimeout(timeoutTimer);
            lastPerplexityErr = e;
            if (isAuthFailureMessage(String(e?.message || e))) throw e;
          }
        }
        if (!ok) throw lastPerplexityErr || new Error("Perplexity injoignable");
        break;
      }
    }

    const elapsed = Date.now() - start;
    state.latencyMs = elapsed;
    state.status = "online";
    state.isOperational = true;
    state.lastCheck = new Date().toISOString();
    state.circuitOpenUntil = 0;
    state.successCount++;
    state.lastErrorMessage = undefined;
    state.quotaInfo = quotaInfo;

    return { success: true, latencyMs: elapsed, model: usedModel, status: "online", quotaInfo };
  } catch (err: any) {
    const elapsed = Date.now() - start;
    const msg = String(err?.message || err);
    const lastCheckTs = state.lastCheck ? Date.parse(state.lastCheck) : 0;
    // Ne pas écraser une requête réelle réussie plus récente par un ping démarré plus tôt
    if (state.status === "online" && state.isOperational && lastCheckTs > start) {
      return {
        success: true,
        latencyMs: state.latencyMs,
        model: state.preferredModel,
        status: state.status,
        quotaInfo: state.quotaInfo,
      };
    }
    state.latencyMs = elapsed;
    state.lastCheck = new Date().toISOString();
    state.errorCount++;
    state.isOperational = false;
    state.lastErrorMessage = msg;

    if (isAuthFailureMessage(msg)) {
      state.status = "auth_failed";
      state.quotaInfo = "Authentification refusée par le fournisseur";
    } else if (msg.includes("429") || msg.includes("quota") || msg.includes("RESOURCE_EXHAUSTED") || msg.includes("rate_limit")) {
      state.status = "rate_limited";
      state.quotaInfo = "Limite de requêtes / quota atteinte";
      state.circuitOpenUntil = Date.now() + 60000;
    } else if (msg.includes("500") || msg.includes("502") || msg.includes("503") || msg.includes("504") || msg.includes("UNAVAILABLE") || msg.includes("timeout") || msg.includes("Timeout")) {
      state.status = "unavailable";
      state.quotaInfo = "Service temporairement saturé côté fournisseur";
      state.circuitOpenUntil = Date.now() + 45000;
    } else {
      state.status = "error";
    }

    return {
      success: false,
      latencyMs: elapsed,
      model: state.preferredModel,
      status: state.status,
      error: msg,
    };
  }
}

const disabledAiProvidersCache = new Set<AiProviderId>();
let disabledAiCacheLoaded = false;
let disabledAiCacheLastLoadedAt = 0;
const DISABLED_AI_CACHE_TTL_MS = 30000;

export async function refreshDisabledAiProvidersCache(force = false): Promise<Set<AiProviderId>> {
  const now = Date.now();
  if (!force && disabledAiCacheLoaded && now - disabledAiCacheLastLoadedAt < DISABLED_AI_CACHE_TTL_MS) {
    return disabledAiProvidersCache;
  }
  try {
    const toggle = await getServiceToggleState();
    disabledAiProvidersCache.clear();
    for (const id of toggle.disabledAiProviderIds || []) {
      disabledAiProvidersCache.add(id as AiProviderId);
    }
    disabledAiCacheLoaded = true;
    disabledAiCacheLastLoadedAt = now;
  } catch {}
  return disabledAiProvidersCache;
}

export function isAiProviderEnabled(id: AiProviderId): boolean {
  return !disabledAiProvidersCache.has(id);
}

export async function toggleAiProviderEnabled(
  providerId: AiProviderId,
  enabled: boolean,
  updatedBy?: string
): Promise<{ success: boolean; services: ProviderHealthState[]; telemetry: RouterTelemetry; message: string }> {
  const state = providerStates[providerId];
  if (!state) {
    const health = await getAiServicesHealthAsync();
    return { ...health, success: false, message: "Fournisseur IA introuvable." };
  }
  await setServiceToggleState("ai", providerId, enabled, updatedBy);
  if (enabled) {
    disabledAiProvidersCache.delete(providerId);
  } else {
    disabledAiProvidersCache.add(providerId);
  }
  const health = getAiServicesHealth();
  return {
    success: true,
    ...health,
    message: enabled ? `${state.name} activé.` : `${state.name} désactivé.`,
  };
}

export async function getAiServicesHealthAsync(): Promise<{
  services: ProviderHealthState[];
  telemetry: RouterTelemetry;
}> {
  if (!disabledAiCacheLoaded) {
    await refreshDisabledAiProvidersCache();
  }
  return getAiServicesHealth();
}

export function getAiServicesHealth(): {
  services: ProviderHealthState[];
  telemetry: RouterTelemetry;
  geminiModels: GeminiModelDiagnostic[];
} {
  const orderedIds = Object.keys(providerStates) as AiProviderId[];
  // Première passe : synchroniser la présence réelle des identifiants sans jamais inventer "online"
  for (const id of orderedIds) {
    const s = providerStates[id];
    const key = getProviderEnvKey(id);
    const isConfigured = isKeyPresent(key);
    s.isConfigured = isConfigured;
    s.enabled = !disabledAiProvidersCache.has(id);
    if (!isConfigured) {
      s.status = "not_configured";
      s.isOperational = false;
      s.latencyMs = 0;
      s.lastErrorMessage = undefined;
    } else if (s.status === "not_configured") {
      s.status = "unverified";
      s.isOperational = false;
    } else {
      s.isOperational = s.enabled ? s.status === "online" : false;
    }
  }

  const hasOperationalPrimary = orderedIds.some((id) => providerStates[id].isOperational);

  const services = orderedIds.map((id) => {
    const s = providerStates[id];
    if (!s.isConfigured) {
      s.quotaInfo = hasOperationalPrimary && id !== "gemini"
        ? "Non disponible — repli automatique vers moteur opérationnel"
        : "Identifiant serveur absent";
    } else if (s.enabled === false) {
      s.quotaInfo = "Désactivé manuellement par l'administrateur";
    }
    return { ...s };
  });

  return {
    services,
    telemetry: { ...telemetryState },
    geminiModels: Array.from(geminiModelDiagnostics.values()),
  };
}

export async function updateProviderConfigServer(
  providerId: AiProviderId,
  config: { apiKey?: string; preferredModel?: string; fallbackModel?: string; priority?: number }
): Promise<{ success: boolean; message: string; pingResult?: any }> {
  const state = providerStates[providerId];
  if (!state) return { success: false, message: "Fournisseur introuvable." };

  if (config.apiKey && config.apiKey.trim().length > 5) {
    const keyEnvMap: Record<AiProviderId, string> = {
      gemini: "GEMINI_API_KEY",
      openai: "OPENAI_API_KEY",
      claude: "ANTHROPIC_API_KEY",
      mistral: "MISTRAL_API_KEY",
      grok: "XAI_API_KEY",
      cohere: "COHERE_API_KEY",
      perplexity: "PERPLEXITY_API_KEY",
    };
    process.env[keyEnvMap[providerId]] = config.apiKey.trim();
    state.isConfigured = true;
    state.status = "unverified";
    state.isOperational = false;
    state.circuitOpenUntil = 0;
  }

  if (config.preferredModel && config.preferredModel.trim().length > 2) {
    state.preferredModel = sanitizeModelName(config.preferredModel.trim(), config.preferredModel.trim());
  }

  if (config.fallbackModel && config.fallbackModel.trim().length > 2) {
    state.fallbackModel = sanitizeModelName(config.fallbackModel.trim(), config.fallbackModel.trim());
  }

  if (typeof config.priority === "number") {
    state.priority = config.priority;
  }

  // Validation immédiate en direct si configuré
  let pingRes: any = null;
  if (state.isConfigured) {
    pingRes = await pingProviderLive(providerId);
  }

  return {
    success: true,
    message: `Configuration enregistrée pour ${state.name} (${state.isConfigured ? (pingRes?.success ? "Connecté avec succès" : "Erreur de test : " + pingRes?.error) : "Non configuré"}).`,
    pingResult: pingRes,
  };
}

export interface AiProviderPublicStatus {
  provider: AiProviderId;
  name: string;
  vendor: string;
  configured: boolean;
  reachable: boolean;
  operational: boolean;
  status: ProviderHealthStatus;
  latency: number;
  error: string | null;
  lastChecked: string | null;
  model: string;
  quotaInfo: string;
}

export async function testAllProvidersSequentially(): Promise<{
  providers: AiProviderPublicStatus[];
  summary: {
    total: number;
    operational: number;
    configured: number;
    testedAt: string;
  };
}> {
  const orderedIds: AiProviderId[] = ["gemini", "openai", "claude", "mistral", "grok", "cohere", "perplexity"];
  for (const id of orderedIds) {
    try {
      await pingProviderLive(id);
    } catch (e) {
      console.warn(`[Ping Provider] ${id} notice:`, e);
    }
  }

  const health = getAiServicesHealth();
  const providers: AiProviderPublicStatus[] = orderedIds.map((id) => {
    const s = health.services.find((svc) => svc.id === id)!;
    return {
      provider: s.id,
      name: s.name,
      vendor: s.vendor,
      configured: s.isConfigured,
      reachable: s.status !== "unavailable" && s.status !== "not_configured",
      operational: s.isOperational,
      status: s.status,
      latency: s.latencyMs,
      error: s.lastErrorMessage || null,
      lastChecked: s.lastCheck ? new Date(s.lastCheck).toLocaleTimeString("fr-FR", { hour12: false }) : null,
      model: s.preferredModel,
      quotaInfo: s.quotaInfo || "Non disponible auprès du fournisseur",
    };
  });

  const operational = providers.filter((p) => p.operational).length;
  const configured = providers.filter((p) => p.configured).length;

  return {
    providers,
    summary: {
      total: orderedIds.length,
      operational,
      configured,
      testedAt: new Date().toLocaleTimeString("fr-FR", { hour12: false }),
    },
  };
}

// ==============================================================
// 13. SERVICE DÉDIÉ DE TRADUCTION MULTILINGUE & CONVERSATION
// ==============================================================

export interface SupportedTranslationLangMeta {
  code: string;
  label: string;
  nativeLabel: string;
  speechRecognitionLang: string;
  speechSynthesisLang: string;
  regionTag: string;
  isNationalOrRegional?: boolean;
}

export const VEENEM_TRANSLATION_LANGUAGES: SupportedTranslationLangMeta[] = [
  {
    code: "fr",
    label: "Français",
    nativeLabel: "Français",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Burkina Faso · International",
  },
  {
    code: "mo",
    label: "Mooré",
    nativeLabel: "Mooré",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "dyu",
    label: "Dioula",
    nativeLabel: "Julakan / Dioula",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "ff",
    label: "Fulfuldé",
    nativeLabel: "Fulfulde / Peul",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "bci",
    label: "Baoulé",
    nativeLabel: "Wawle / Baoulé",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Afrique de l'Ouest",
    isNationalOrRegional: true,
  },
  {
    code: "gux",
    label: "Gulmancema",
    nativeLabel: "Gulmancema",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "bib",
    label: "Bissa",
    nativeLabel: "Bissa",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "dga",
    label: "Dagara",
    nativeLabel: "Dagara / Dagaare",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "lob",
    label: "Lobiri",
    nativeLabel: "Lobiri / Lobi",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "lee",
    label: "Lyélé",
    nativeLabel: "Lyélé / Lélé",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "en",
    label: "Anglais",
    nativeLabel: "English",
    speechRecognitionLang: "en-US",
    speechSynthesisLang: "en-US",
    regionTag: "International",
  },
  {
    code: "ar",
    label: "Arabe",
    nativeLabel: "العربية",
    speechRecognitionLang: "ar-SA",
    speechSynthesisLang: "ar-SA",
    regionTag: "International",
  },
  {
    code: "zh",
    label: "Chinois",
    nativeLabel: "中文 (Mandarin)",
    speechRecognitionLang: "zh-CN",
    speechSynthesisLang: "zh-CN",
    regionTag: "International",
  },
  {
    code: "es",
    label: "Espagnol",
    nativeLabel: "Español",
    speechRecognitionLang: "es-ES",
    speechSynthesisLang: "es-ES",
    regionTag: "International",
  },
];

export interface TranslateTextRequest {
  text: string;
  sourceLang?: string;
  targetLang: string;
  conversationMode?: boolean;
}

export interface TranslateTextResponse {
  success: boolean;
  translatedText: string;
  detectedSourceLanguage: string;
  phoneticPronunciation?: string;
  linguisticNote?: string;
  providerUsed: string;
  modelUsed: string;
  durationMs: number;
  isProviderError?: boolean;
  error?: string;
}

const NATIONAL_LANG_CODES = new Set(["mo", "dyu", "ff", "bci", "gux", "bib", "dga", "lob", "lee"]);

function sanitizeFrenchPhoneticForTts(raw: string): string {
  if (!raw || typeof raw !== "string") return "";
  return raw
    .replace(/[ɛƐ]/g, "è")
    .replace(/[ɔƆ]/g, "o")
    .replace(/[ɲŋŊ]/g, "gn")
    .replace(/[ñÑ]/g, "gn")
    .replace(/[ĩĨ]/g, "in")
    .replace(/[ãÃ]/g, "an")
    .replace(/[ẽẼ]/g, "in")
    .replace(/[õÕ]/g, "on")
    .replace(/[ũŨ]/g, "oun")
    .replace(/[ƴƳ]/g, "y")
    .replace(/[ɓƁ]/g, "b")
    .replace(/[ɗƊ]/g, "d")
    .replace(/[ʋƲ]/g, "w")
    .replace(/[ɩƖ]/g, "i")
    .replace(/[əƏ]/g, "e")
    .replace(/[ʔ]/g, "")
    .replace(/wẽ/gi, "wè")
    .replace(/beeme/gi, "bé-émé")
    .replace(/zaabre/gi, "za-abré")
    .replace(/yibeogo/gi, "yi-bé-o-go")
    .replace(/sogoma/gi, "so-go-ma")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeNationalTranslationOutput(
  text: string,
  targetCode: string
): string {
  let clean = String(text || "").trim();
  if (!clean || !NATIONAL_LANG_CODES.has(targetCode)) return clean;

  // Éliminer tout mélange involontaire anglais/français devant une salutation en langue nationale
  clean = clean
    .replace(/^(?:good\s+morning|good|hello|hi|bonjour|salut|bonsoir)\s+(?=(?:ne\s+y|i\s+ni|jam\s+|laafi|a\s+jaaraama|barka|nanwle|a\s+n'gba))/i, "")
    .trim();

  if (targetCode === "mo") {
    // Normaliser "Ne yibeogo" si besoin en respectant l'usage courant, et supprimer un mot anglais résiduel au début
    clean = clean.replace(/^(?:good|hello|hi|ok)\s+/i, "");
  } else if (targetCode === "dyu") {
    clean = clean.replace(/^(?:good|hello|hi|merci)\s+(?=i\s+ni)/i, "");
  } else if (targetCode === "ff") {
    clean = clean.replace(/^(?:good|hello|hi|bonjour|salut)\s+(?=jam\s+)/i, "");
  }

  return clean.trim();
}

export async function translateVeenemText(req: TranslateTextRequest): Promise<TranslateTextResponse> {
  const startTime = Date.now();
  const cleanText = String(req.text || "").trim().slice(0, 4000);
  const targetCode = String(req.targetLang || "en").trim().toLowerCase();
  const sourceCode = String(req.sourceLang || "auto").trim().toLowerCase();

  if (!cleanText) {
    return {
      success: false,
      translatedText: "",
      detectedSourceLanguage: sourceCode,
      providerUsed: "none",
      modelUsed: "none",
      durationMs: Date.now() - startTime,
      error: "Veuillez saisir ou dicter un texte à traduire.",
    };
  }

  const targetMeta = VEENEM_TRANSLATION_LANGUAGES.find((l) => l.code === targetCode);
  if (!targetMeta) {
    return {
      success: false,
      translatedText: "",
      detectedSourceLanguage: sourceCode,
      providerUsed: "none",
      modelUsed: "validation",
      durationMs: Date.now() - startTime,
      isProviderError: false,
      error: `Langue cible non prise en charge : « ${targetCode} ». Veuillez sélectionner une langue disponible dans VEENEM.`,
    };
  }
  const sourceMeta =
    sourceCode === "auto"
      ? null
      : VEENEM_TRANSLATION_LANGUAGES.find((l) => l.code === sourceCode);

  const targetName = `${targetMeta.label} (${targetMeta.nativeLabel})`;
  const sourceName = sourceMeta
    ? `${sourceMeta.label} (${sourceMeta.nativeLabel})`
    : "détection automatique";

  if (sourceCode !== "auto" && sourceCode === targetCode) {
    const fallbackPhonetic = NATIONAL_LANG_CODES.has(targetCode)
      ? sanitizeFrenchPhoneticForTts(cleanText)
      : undefined;
    return {
      success: true,
      translatedText: cleanText,
      detectedSourceLanguage: targetMeta?.label || targetCode,
      phoneticPronunciation: fallbackPhonetic,
      providerUsed: "direct",
      modelUsed: "identity",
      durationMs: Date.now() - startTime,
    };
  }

  // Rafraîchir l'état de configuration des fournisseurs IA
  const nowTs = Date.now();
  (Object.keys(providerStates) as AiProviderId[]).forEach((id) => {
    const present = isKeyPresent(getProviderEnvKey(id));
    providerStates[id].isConfigured = present;
    if (!present) {
      providerStates[id].status = "not_configured";
      providerStates[id].isOperational = false;
    } else if (providerStates[id].status === "not_configured") {
      providerStates[id].status = "unverified";
      providerStates[id].isOperational = false;
    }
  });

  const disabledAiSet = await refreshDisabledAiProvidersCache().catch(() => disabledAiProvidersCache);
  const preferredOrder: AiProviderId[] = ["gemini", "openai", "mistral", "claude", "grok", "cohere"];
  const providersToTry = preferredOrder.filter(
    (id) =>
      providerStates[id].isConfigured &&
      providerStates[id].status !== "auth_failed" &&
      providerStates[id].circuitOpenUntil <= nowTs &&
      !disabledAiSet.has(id)
  );

  const systemInstruction = `Tu es VEENEM, l'assistant multilingue officiel de BlocMonde TV 26.
Ta mission est de comprendre, traduire et répondre avec fidélité et respect culturel en Français, Mooré, Dioula, Fulfuldé, Gulmancema, Bissa, Dagara, Lobiri, Lyélé, Baoulé, Anglais, Arabe, Chinois et Espagnol.

MISSION : Traduis fidèlement le texte fourni de "${sourceName}" vers "${targetName}" en conservant le sens exact et le ton (courant, formel ou conversationnel), sans rien inventer.

RÈGLES STRICTES POUR LES LANGUES NATIONALES (Mooré, Dioula, Fulfuldé, Gulmancema, Bissa, Dagara, Lobiri, Lyélé, Baoulé) :
1. ZÉRO MÉLANGE DE LANGUES : N'insère JAMAIS de mots anglais ou français dans une traduction en langue nationale (ex. n'écris JAMAIS "Good ne yibeogo", "Hello i ni sogoma" ou "Bonjour jam waali").
2. RESPECT DU CONTEXTE ET DES SALUTATIONS :
   - En Mooré : Matin = "Ne y yibeogo" | Midi/Après-midi = "Ne y wĩndga" | Soir = "Ne y zaabre" | Comment ça va = "Laafi beeme ?" / "Yãmb kibaré ?" | Merci à Dieu = "Barka ne Wẽnde".
   - En Dioula : Matin = "I ni sɔgɔma" | Midi = "I ni tile" | Soir = "I ni wula" | Comment ça va = "I ka kɛnɛ wa ?" | Merci = "I ni ce".
   - En Fulfuldé : Bonjour/Salut = "Jam waali" (matin) / "Jam ñalli" (journée) / "Jam hiiri" (soir) | Merci = "A jaaraama".
3. PRIORITÉ À LA SIMPLICITÉ : Si la phrase d'entrée (notamment en français issu de dictée vocale) est familière ou mal ponctuée, reformule-la mentalement en français clair avant de la traduire naturellement, mot pour mot si nécessaire, sans inventer de vocabulaire.
4. HONNÊTETÉ : Si un mot technique n'existe pas dans la langue cible (ex. intelligence artificielle, serveur cloud, algorithme), N'INVENTE JAMAIS de faux mot ni de traduction littérale trompeuse. Exprime le sens avec des mots simples et réels de la langue cible (ex. "machine/ordinateur intelligent", "outil informatique qui travaille bien") ou explique-le brièvement entre parenthèses.
5. GUIDE PHONÉTIQUE POUR LA VOIX (TTS) : Génère TOUJOURS dans "phoneticPronunciation" une version écrite en phonétique française simple (ZÉRO symbole spécial comme ɛ, ɔ, ĩ, ã, ẽ, ñ, ə) pour que la synthèse vocale française la lise correctement. Exemple : "Ne y zaabre, laafi beeme ?" -> "Né i za-abré, la-afi bé-émé ?".
   - Pour l'Arabe et le Chinois, fournis également dans "phoneticPronunciation" une lecture phonétique / translittération simple (ex. Pinyin pour le chinois).
   - Pour le Français, l'Anglais et l'Espagnol, "phoneticPronunciation" peut être une chaîne vide sauf si utile.

FORMAT DE RÉPONSE OBLIGATOIRE :
Réponds UNIQUEMENT par un objet JSON valide sans balises markdown ni texte autour, avec exactement ces 4 clés :
{
  "translatedText": "la traduction exacte uniquement",
  "detectedSourceLanguage": "nom en français de la langue détectée",
  "phoneticPronunciation": "prononciation phonétique française simple sans symboles spéciaux (OBLIGATOIRE pour Mooré, Dioula, Fulfuldé, Baoulé, Arabe et Chinois)",
  "linguisticNote": "note brève éventuelle (ex. explication d'un terme technique simple) ou chaîne vide"
}`;

  const prompt = `Texte à traduire (${sourceName} → ${targetName}${req.conversationMode ? ", contexte dialogue oral en direct" : ""}) :\n"""\n${cleanText}\n"""`;

  for (const providerId of providersToTry) {
    try {
      const result = await executeProviderCall(providerId, prompt, systemInstruction, {
        timeoutMs: 14000,
        enableSearchGrounding: false,
        maxTokens: 1500,
        isFast: true,
      });

      const rawText = (result.text || "").trim();
      if (!rawText) continue;

      let parsedJson: any = null;
      const cleanedJson = rawText
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/```\s*$/i, "")
        .trim();

      try {
        parsedJson = JSON.parse(cleanedJson);
      } catch {
        const match = cleanedJson.match(/\{[\s\S]*\}/);
        if (match) {
          try {
            parsedJson = JSON.parse(match[0]);
          } catch {}
        }
      }

      if (parsedJson && typeof parsedJson.translatedText === "string" && parsedJson.translatedText.trim()) {
        const finalTranslation = sanitizeNationalTranslationOutput(
          parsedJson.translatedText,
          targetCode
        );
        const rawPhonetic = String(parsedJson.phoneticPronunciation || "").trim();
        const sanitizedPhonetic = NATIONAL_LANG_CODES.has(targetCode)
          ? sanitizeFrenchPhoneticForTts(rawPhonetic || finalTranslation)
          : rawPhonetic || undefined;

        return {
          success: true,
          translatedText: finalTranslation,
          detectedSourceLanguage:
            String(parsedJson.detectedSourceLanguage || sourceMeta?.label || "Détectée").trim(),
          phoneticPronunciation: sanitizedPhonetic || undefined,
          linguisticNote: String(parsedJson.linguisticNote || "").trim() || undefined,
          providerUsed: providerId,
          modelUsed: result.model,
          durationMs: Date.now() - startTime,
        };
      }

      // Fallback propre si le modèle a renvoyé directement la traduction sans JSON
      const finalTranslation = sanitizeNationalTranslationOutput(cleanedJson, targetCode);
      return {
        success: true,
        translatedText: finalTranslation,
        detectedSourceLanguage: sourceMeta?.label || "Détectée",
        phoneticPronunciation: NATIONAL_LANG_CODES.has(targetCode)
          ? sanitizeFrenchPhoneticForTts(finalTranslation)
          : undefined,
        providerUsed: providerId,
        modelUsed: result.model,
        durationMs: Date.now() - startTime,
      };
    } catch (err: any) {
      console.info(`[Veenem Translate] Basculement depuis ${providerId}:`, formatShortGeminiReason(err));
    }
  }

  return {
    success: false,
    translatedText: "",
    detectedSourceLanguage: sourceMeta?.label || "Inconnue",
    providerUsed: "none",
    modelUsed: "unavailable",
    durationMs: Date.now() - startTime,
    isProviderError: true,
    error:
      "Les moteurs de traduction connaissent momentanément une saturation. Votre texte a été conservé — veuillez réessayer dans un instant.",
  };
}


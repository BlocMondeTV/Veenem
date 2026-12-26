import express from "express";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import OpenAI from "openai";
import dotenv from "dotenv";
import {
  getCompactSystemInstruction,
  sanitizeInstitutionalVocabulary,
  isSearchGroundingAvailable,
  markSearchGroundingExhausted,
} from "./institutionalRules.ts";
import { performRealWebSearch } from "./realWebSearchService.ts";
import {
  getConversation,
  saveConversation,
  canUserAskQuestion,
  consumeUserQuestion,
  getUserUsageState,
  searchBmtContents,
  type StoredMessage,
} from "./db.ts";
import { generateImageAi } from "./imageAiService.ts";
import { orchestrateVeenemQuery, isAiProviderEnabled, refreshDisabledAiProvidersCache, recordGeminiModelDiagnostic } from "./veenemMultiAiRouter.ts";
import { performanceTracker } from "./veenemPerformanceTracker.ts";
import { analyzeTemporalScope, type TemporalAnalysisResult } from "./temporalSearchEngine.ts";
import { recordResearchDossier, findInResearchMemory } from "./veenemResearchMemory.ts";
import {
  isTransientGeminiError,
  isQuotaOrRateLimitError,
  isDailyQuotaExhaustedError,
  isModelNotFoundError,
  isTimeoutError,
  formatShortGeminiReason,
  computeBackoffDelayMs,
  sleepWithAbort,
} from "./geminiRetry.ts";

function trimEssentialHistory(history: any, maxTurns = 6): any[] {
  if (!Array.isArray(history) || history.length === 0) return [];
  const cleaned = history
    .map((msg: any) => {
      const role = msg?.role === "assistant" || msg?.role === "model" ? "model" : "user";
      const rawText = Array.isArray(msg?.parts)
        ? msg.parts.map((p: any) => p?.text || "").join("")
        : typeof msg?.content === "string"
        ? msg.content
        : typeof msg?.text === "string"
        ? msg.text
        : "";
      const text = rawText
        .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
        .trim();
      return {
        role,
        text,
        parts: Array.isArray(msg?.parts) && msg.parts.some((p: any) => p?.inlineData)
          ? msg.parts
          : [{ text }],
      };
    })
    .filter((m) => m.text.length > 0 || m.parts.some((p: any) => p?.inlineData));

  const recent = cleaned.slice(-maxTurns);
  return recent.map((m, idx) => {
    const isLastAssistant = idx === recent.length - 1 && m.role === "model";
    const maxLen = isLastAssistant ? 3500 : 1400;
    if (m.text.length > maxLen && !m.parts.some((p: any) => p?.inlineData)) {
      const clipped = isLastAssistant
        ? `…${m.text.slice(-maxLen)}`
        : `${m.text.slice(0, maxLen)}…`;
      return { role: m.role, parts: [{ text: clipped }], text: clipped };
    }
    return { role: m.role, parts: m.parts, text: m.text };
  });
}

dotenv.config();

interface CachedStreamItem {
  replyText: string;
  sources: any[];
  timestamp: number;
}
const MAX_STREAM_CACHE = 150;
const recentStreamAnswersCache = new Map<string, CachedStreamItem>();
const streamModelCooldownUntil = new Map<string, number>();
const streamModelDailyExhaustedUntil = new Map<string, number>();
let openAiStreamCooldownUntil = 0;

function setBoundedStreamCache(key: string, value: CachedStreamItem) {
  if (recentStreamAnswersCache.has(key)) {
    recentStreamAnswersCache.delete(key);
  }
  recentStreamAnswersCache.set(key, value);
  while (recentStreamAnswersCache.size > MAX_STREAM_CACHE) {
    const oldestKey = recentStreamAnswersCache.keys().next().value;
    if (oldestKey === undefined) break;
    recentStreamAnswersCache.delete(oldestKey);
  }
}

/**
 * 🌐 VEENEM STREAMING SERVICE HAUTE PERFORMANCE — BLOCMONDE TV 26
 *
 * Moteur ultra-rapide (premier token < 500ms) et résilient :
 * 1. Classification automatique en 5 types (A: Général, B: Actualité, C: Vérification, D: Personne/Fonction, E: Ambiguë)
 * 2. Pas de recherche superflue pour les salutations et questions générales
 * 3. Recherche Web réelle optimisée (< 1,8s) pour l'actualité récente avec sources datées
 * 4. Priorisation dynamique de gemini-3.1-flash-lite (ultra-rapide) et gemini-4-hydrogen (raisonnement & recherche Google)
 * 5. Heartbeat SSE keepalive, détection de blocage par chunk et annulation propre (AbortController)
 * 6. Quota serveur respecté sans décompte sur erreur fournisseur
 */

export type QuestionClassificationType =
  | "TYPE_A_GENERALE"
  | "TYPE_B_ACTUALITE"
  | "TYPE_C_VERIFICATION"
  | "TYPE_D_PERSONNE_FONCTION_ACTUELLE"
  | "TYPE_E_AMBIGUE";

export interface ClassificationResult {
  type: QuestionClassificationType;
  needsWebSearch: boolean;
  needsVerificationBadge: boolean;
  searchQuery?: string;
  clarification?: string;
}

export function classifyQuestion(prompt: string, history: any[] = []): ClassificationResult {
  const p = prompt.trim().toLowerCase();

  // 1. Salutations et politesse / identité (RÉPONSE DIRECTE ET RAPIDE - TYPE A)
  const isGreeting =
    /^(salut|bonjour|bonsoir|coucou|cc|hello|hi|salam|merci|merci beaucoup|yo|bienvenue|qui es[- ]tu|présente[- ]toi|que peux[- ]tu faire|comment vas[- ]tu|comment ça va|qui est veenem|c'est quoi veenem)\b/i.test(p) ||
    p.length < 4;

  if (isGreeting && !p.includes("actualité") && !p.includes("nouvelle") && !p.includes("aujourd'hui") && !p.includes("hier") && !p.includes("histoire") && !p.includes("qui dirige")) {
    return { type: "TYPE_A_GENERALE", needsWebSearch: false, needsVerificationBadge: false };
  }

  // 2. Vérification de rumeur / infox (TYPE C)
  if (
    /^(est[- ]ce vrai|est[- ]il vrai|vrai ou faux|info ou infox|rumeur|démenti|fake news|cette information est[- ]elle vraie|vérifie|infox)\b/i.test(p) ||
    /est[- ]ce vrai que|est[- ]il vrai que|cette rumeur|fausse nouvelle|intox|vrai ou faux|vérifier la déclaration|a[- ]t[- ]il vraiment dit/i.test(p)
  ) {
    const cleanSearch = prompt
      .replace(/^(est[- ]ce vrai que|est[- ]il vrai que|vrai ou faux\s*:?|vérifie\s*:?|cette information est[- ]elle vraie\s*:?)/i, "")
      .trim();
    return {
      type: "TYPE_C_VERIFICATION",
      needsWebSearch: true,
      needsVerificationBadge: true,
      searchQuery: cleanSearch || prompt,
    };
  }

  // 3. Personne ou fonction officielle actuelle (TYPE D) — sans exiger le mot littéral "actuel"
  if (
    /(qui est (?:le |la |l'|actuellement )|qui dirige|actuel président|actuel premier ministre|actuel chef|qui est ministre|qui est à la tête|gouvernement\b|dirigeant|président du|président de la|premier ministre|chef de l'état|chef du gouvernement|qui gouverne|ministre de |ministre des |porte[- ]parole du gouvernement|chef d'état[- ]major)/i.test(p) ||
    (/(?:président|premier ministre|ministre|dirigeant|gouvernement|ibrahim traor[ée]|assimi go[ïi]ta|abdourahamane tiani)/i.test(p) &&
      !/histoire de|en 19|en 200|en 201|biographie ancienne/i.test(p))
  ) {
    return {
      type: "TYPE_D_PERSONNE_FONCTION_ACTUELLE",
      needsWebSearch: true,
      needsVerificationBadge: true,
      searchQuery: prompt,
    };
  }

  // 4. Temporalité ciblée (Hier, 7 derniers jours, 30 derniers jours, mois précédents, années passées, événements historiques, déclarations)
  const temporal = analyzeTemporalScope(prompt);
  if (
    temporal.scope === "HIER" ||
    temporal.scope === "7_DERNIERS_JOURS" ||
    temporal.scope === "30_DERNIERS_JOURS" ||
    temporal.scope === "MOIS_PRECEDENTS" ||
    temporal.scope === "ANNEES_PRECEDENTES" ||
    temporal.scope === "HISTORIQUE" ||
    temporal.scope === "DECLARATION_OFFICIELLE" ||
    temporal.isHistorical ||
    temporal.isPastNews
  ) {
    return {
      type: "TYPE_B_ACTUALITE",
      needsWebSearch: true,
      needsVerificationBadge: true,
      searchQuery: temporal.queryOptimizedForSearch || prompt,
    };
  }

  // 5. Actualités mondiales, AES, journaux télévisés, communiqués officiels, politique, diplomatie, sécurité, économie, sports (TYPE B)
  const isStaticEncyclopedic =
    /(?:capitale|superficie|population|habitants|langue(?:s)?\s+officielle|monnaie\s+officielle|drapeau|hymne|signifie|définition|qu'est[- ]ce\s+que|c'est\s+quoi|histoire\s+(?:du|de\s+la|de\s+l'|des)|indépendance\s+(?:du|de\s+la|de\s+l')|géographie|climat|fleuve|relief|explique[- ]moi|comment\s+(?:fonctionne|calculer|écrire|faire)|recette|formule\s+excel)/i.test(p) &&
    !/actualité|aujourd'?hui|hier|récent|dernière\s+minute|en\s+ce\s+moment|actuel|actuellement|en\s+exercice|sommet|communiqué|élection|nomination|rumeur|vrai\s+ou\s+faux|vérifie|journal\s+télévisé|conseil\s+des\s+ministres|2025|2026/i.test(p);

  if (
    !isStaticEncyclopedic &&
    /actualité|aujourd'?hui|cette semaine|ce mois|dernières nouvelles|dernière minute|derniers événements|que s'est[- ]il passé|nouvelles de|quoi de neuf|sommet|décision récente|communiqué|conseil des ministres|décret|journal télévisé|jt\b|édition du (?:soir|20h|13h)|rtb\b|ortm\b|télé sahel|voix du sahel|aib\b|amap\b|anp\b|sig\b|sidwaya|l'essor|le sahel|guerre|conflit|élection|traité|accord|coopération|nomination|remporté|match|score|classement|aes\b|burkina|mali\b|niger\b/i.test(p)
  ) {
    return {
      type: "TYPE_B_ACTUALITE",
      needsWebSearch: true,
      needsVerificationBadge: true,
      searchQuery: prompt,
    };
  }

  // 6. Question ambiguë isolée sans historique (TYPE E)
  if (p.split(/\s+/).length <= 2 && (!history || history.length === 0) && /^(pourquoi|comment|quand|combien|le ministre|et lui|la date)\??$/i.test(p)) {
    return {
      type: "TYPE_E_AMBIGUE",
      needsWebSearch: false,
      needsVerificationBadge: false,
      clarification: "Votre question est très courte et peut avoir plusieurs interprétations. Pourriez-vous préciser le sujet ou le contexte exact dont vous souhaitez parler ?",
    };
  }

  // 7. Question de culture générale / savoir universel
  return {
    type: "TYPE_A_GENERALE",
    needsWebSearch: false,
    needsVerificationBadge: false,
  };
}

let cachedStreamGeminiClient: GoogleGenAI | null = null;
let cachedStreamGeminiKey = "";
let cachedStreamOpenAiClient: OpenAI | null = null;
let cachedStreamOpenAiKey = "";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (cachedStreamGeminiClient && cachedStreamGeminiKey === apiKey) {
    return cachedStreamGeminiClient;
  }
  cachedStreamGeminiKey = apiKey;
  cachedStreamGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedStreamGeminiClient;
}

function getOpenAiClient(): OpenAI | null {
  const apiKey = (process.env.OPENAI_API_KEY || "").trim();
  if (!apiKey || apiKey.length < 10 || apiKey.includes("placeholder")) return null;
  if (cachedStreamOpenAiClient && cachedStreamOpenAiKey === apiKey) {
    return cachedStreamOpenAiClient;
  }
  cachedStreamOpenAiKey = apiKey;
  cachedStreamOpenAiClient = new OpenAI({
    apiKey,
  });
  return cachedStreamOpenAiClient;
}

function isImageGenerationIntent(prompt: string): boolean {
  if (!prompt) return false;
  const p = prompt.trim().toLowerCase();
  const patterns = [
    /^(g[ée]n[èe]re|cr[ée]e|dessine|produis|fais|peins|affiche|illustre)\s+(moi\s+)?(une\s+image|un\s+visuel|une\s+photo|un\s+dessin|une\s+illustration|un\s+portrait|un\s+tableau)/i,
    /^(peindre|dessiner|illustrer|g[ée]n[ée]rer|cr[ée]er)\s+(une?\s+image|un\s+visuel|une\s+photo)/i,
    /image\s+de\s+/i,
    /photo\s+de\s+/i,
    /dessine\s+moi\s+/i,
    /peux[- ]tu\s+(me\s+)?(dessiner|g[ée]n[ée]rer|cr[ée]er)\s+une?\s+image/i,
  ];
  return patterns.some((rx) => rx.test(p));
}

export async function handleVeenemStreamRequest(req: express.Request, res: express.Response) {
  const requestStartTime = Date.now();
  let firstTokenTime = 0;

  const {
    prompt,
    userMessage,
    message,
    conversationId,
    history = [],
    imageBase64,
    mimeType,
    imageMimeType,
    file,
    images,
    userId = "anonymous_user",
    userEmail,
    mode = "chat",
    isResume = false,
  } = req.body || {};

  const actualPrompt = (prompt || userMessage || message || "").trim();

  // Normalisation des images transmises (jusqu'à 3 images simultanées)
  const validImages: Array<{ data: string; mimeType: string; name?: string; size?: number }> = [];
  if (Array.isArray(images) && images.length > 0) {
    for (const img of images.slice(0, 3)) {
      if (img?.data) {
        validImages.push({
          data: img.data,
          mimeType: img.mimeType || img.type || "image/jpeg",
          name: img.name || "image",
          size: img.size,
        });
      }
    }
  } else {
    const singleBase64 = imageBase64 || file?.inlineData?.data;
    const singleMime = mimeType || imageMimeType || file?.inlineData?.mimeType;
    if (singleBase64 && singleMime && singleMime.startsWith("image/")) {
      validImages.push({
        data: singleBase64,
        mimeType: singleMime,
        name: file?.name || "image",
        size: file?.size,
      });
    }
  }

  if (!actualPrompt && !file && validImages.length === 0) {
    return res.status(400).json({ success: false, error: "Message, document ou image manquant." });
  }

  // 1. VÉRIFICATION DU QUOTA SERVEUR AVANT TOUT EN-TÊTE SSE (20 questions / 21h en gratuit)
  const clientIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "127.0.0.1").replace(/[^a-zA-Z0-9]/g, "_");
  const quotaUserId = (userId && userId !== "anonymous_user") ? String(userId) : `ip_${clientIp}`;
  const cleanUserEmail = typeof userEmail === "string" && userEmail.trim() ? userEmail.trim() : undefined;

  const quotaCheck = await canUserAskQuestion(quotaUserId, cleanUserEmail);
  if (!quotaCheck.allowed) {
    return res.status(429).json({
      success: false,
      type: "quota_exceeded",
      error: "QUOTA_EXCEEDED",
      userQuotaExhausted: true,
      remaining: 0,
      questionsCount: quotaCheck.questionsCount,
      resetInHours: Math.ceil(quotaCheck.cycleRemainingMs / (1000 * 60 * 60)),
      usage: quotaCheck.usage,
    });
  }

  // En-têtes Server-Sent Events standards (émis uniquement après validation du quota utilisateur)
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  if (typeof res.flushHeaders === "function") {
    res.flushHeaders();
  }

  res.write(": keepalive\n\n");
  if (typeof (res as any).flush === "function") {
    (res as any).flush();
  }

  const abortController = new AbortController();

  if (typeof (res as any).on === "function") {
    res.on("close", () => {
      if (!res.writableFinished && !res.writableEnded) {
        abortController.abort();
      }
    });
  }

  const sendEvent = (data: any) => {
    if (!res.writableEnded && !res.writableFinished) {
      try {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
        if (typeof (res as any).flush === "function") {
          (res as any).flush();
        }
      } catch {}
    }
  };

  // Heartbeat keepalive toutes les 4s pour empêcher toute coupure réseau/proxy pendant la réflexion ou la recherche
  const keepaliveInterval = setInterval(() => {
    if (!res.writableEnded && !res.writableFinished && !abortController.signal.aborted) {
      try {
        res.write(": keepalive\n\n");
        if (typeof (res as any).flush === "function") {
          (res as any).flush();
        }
      } catch {}
    }
  }, 4000);

  const endStream = () => {
    clearInterval(keepaliveInterval);
    if (!res.writableEnded) {
      try {
        res.write("data: [TERMINÉ]\n\n");
        res.write("data: [DONE]\n\n");
        if (typeof (res as any).flush === "function") {
          (res as any).flush();
        }
      } catch {}
      try {
        res.end();
      } catch {}
    }
  };

  let questionConsumed = false;

  try {
    // 1.b CLASSIFICATION AUTOMATIQUE DE LA QUESTION (RÈGLE DES 5 TYPES)
    const classification = classifyQuestion(actualPrompt, history);

    // 1.c CACHE DE RÉPONSES STREAMING (uniquement pour requêtes générales statiques sans historique ni recherche temps réel)
    const cacheKey = `${mode}:${actualPrompt.toLowerCase().trim()}`;
    const isCacheEligible =
      !file &&
      validImages.length === 0 &&
      (!history || history.length === 0) &&
      mode === "chat" &&
      !classification.needsWebSearch &&
      actualPrompt.length >= 6 &&
      actualPrompt.length <= 240;

    if (isCacheEligible && cacheKey) {
      const cached = recentStreamAnswersCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < 15 * 60 * 1000) {
        if (cached.sources && cached.sources.length > 0) {
          sendEvent({ type: "sources", sources: cached.sources });
        }
        // Émission fluide par blocs de mots pour préserver le confort de lecture progressif
        const words = cached.replyText.split(/(\s+)/);
        const step = 12;
        for (let i = 0; i < words.length; i += step) {
          if (res.writableEnded || abortController.signal.aborted) break;
          const slice = words.slice(i, i + step).join("");
          sendEvent({ type: "token", text: slice, texte: slice });
          if (i + step < words.length) {
            await new Promise((resolve) => setTimeout(resolve, 12));
          }
        }
        const freshUsage = await getUserUsageState(quotaUserId, cleanUserEmail);
        sendEvent({ type: "usage", usage: freshUsage });
        sendEvent({ type: "done", provider: "cache", sources: cached.sources || [] });
        return endStream();
      }
    }

    // 2. CAS SPÉCIAL : DÉTECTION GÉNÉRATION D'IMAGE
    if (isImageGenerationIntent(actualPrompt) && !file && !imageBase64) {
      sendEvent({
        type: "status",
        status: "thinking",
        message: "VEENEM active le Studio d'Image IA BlocMonde TV 26...",
      });

      try {
        const imgResult = await generateImageAi({
          prompt: actualPrompt,
          userId: quotaUserId,
          type: "generation",
          format: "16:9",
        });

        if (imgResult.success && imgResult.creation?.imageUrl) {
          const caption = `Illustration officielle générée pour : « ${actualPrompt} »`;
          sendEvent({
            type: "image",
            media: {
              url: imgResult.creation.imageUrl,
              caption,
              alt: actualPrompt,
            },
          });

          const replyText = `Voici l'image générée par le Studio d'Intelligence Artificielle de BlocMonde TV 26 :\n\n**${actualPrompt}**\n\nVous pouvez la télécharger ou la partager librement.\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;

          sendEvent({
            type: "token",
            text: replyText,
            texte: replyText,
          });

          const updatedUsage = !questionConsumed ? await consumeUserQuestion(quotaUserId, cleanUserEmail) : await getUserUsageState(quotaUserId, cleanUserEmail);
          questionConsumed = true;

          const actualConvId = conversationId || `conv-${quotaUserId}-${Date.now()}`;
          const existingConv = await getConversation(actualConvId, quotaUserId);
          const userMsgObj: StoredMessage = {
            id: `usr-${Date.now()}`,
            role: "user",
            content: actualPrompt,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            date: new Date().toISOString(),
            mode,
          };
          const assistantMsgObj: StoredMessage = {
            id: `veenem-${Date.now()}`,
            role: "assistant",
            content: replyText,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            date: new Date().toISOString(),
            categoryType: "ANALYSE_IA",
            mode,
          };
          await saveConversation(
            actualConvId,
            quotaUserId,
            existingConv?.title || actualPrompt.slice(0, 45),
            existingConv ? [...existingConv.messages, userMsgObj, assistantMsgObj] : [userMsgObj, assistantMsgObj]
          );

          sendEvent({ type: "usage", usage: updatedUsage });
          sendEvent({ type: "done", provider: "image_ai", sources: [] });
          return endStream();
        }
      } catch (imgErr) {
        console.warn("[Veenem Stream] Image generation error, fallback to normal chat:", imgErr);
      }
    }

    // 3. CAS TYPE E : Question ambiguë isolée sans contexte
    if (classification.type === "TYPE_E_AMBIGUE" && classification.clarification) {
      sendEvent({
        type: "token",
        text: classification.clarification,
        texte: classification.clarification,
      });
      sendEvent({ type: "usage", usage: quotaCheck.usage });
      sendEvent({ type: "done", provider: "clarifier", sources: [] });
      return endStream();
    }

    // Statut initial immédiat
    sendEvent({
      type: "status",
      status: "thinking",
      message: classification.needsWebSearch ? "VEENEM vérifie les informations récentes..." : "VEENEM analyse la demande...",
    });

    // 4. RECHERCHE WEB RÉELLE SI NÉCESSAIRE (TYPE B, C, D ou mode vérif)
    const isVerificationMode = mode === "verify" || mode === "factcheck";
    const isExpertMode = mode === "expert";
    const shouldSearchWeb = classification.needsWebSearch || isVerificationMode;
    let webSources: any[] = [];
    let webContext = "";

    if (shouldSearchWeb) {
      sendEvent({
        type: "status",
        status: "searching",
        message: "VEENEM consulte les sources officielles et d'actualités...",
      });

      try {
        const queryToSearch = classification.searchQuery || actualPrompt;
        // Recherche parallèle : base locale BMT26 (0-2ms) + moteurs web haute vélocité (fastMode, <= 680ms)
        const localNewsPromise = searchBmtContents(queryToSearch).catch(() => []);
        const searchPromise = performRealWebSearch(queryToSearch, {
          maxResults: 4,
          fastMode: true,
          maxWaitMs: 650,
        }).catch(() => null);
        const timeoutPromise = new Promise<any>((resolve) => setTimeout(() => resolve(null), 700));

        const [localNewsItems, searchRes] = await Promise.all([
          localNewsPromise,
          Promise.race([searchPromise, timeoutPromise]),
        ]);

        const seenSourceKeys = new Set<string>();
        const mergedSources: any[] = [];
        const contextLines: string[] = [];

        if (searchRes && searchRes.sources && searchRes.sources.length > 0) {
          for (const s of searchRes.sources.slice(0, 4)) {
            const key = (s.url || s.title || "").toLowerCase().trim();
            if (!key || seenSourceKeys.has(key)) continue;
            seenSourceKeys.add(key);
            mergedSources.push({
              name: s.sourceName || s.title,
              title: s.title,
              url: s.url,
              date: s.publishedDate || new Date().toLocaleDateString("fr-FR"),
              level: s.level || 2,
              provider: s.provider || "Web",
              verificationStatus: s.verificationStatus || "EN COURS DE VÉRIFICATION",
              type: "web_search",
            });
            const compactSnippet = (s.snippet || s.title || "").slice(0, 180);
            contextLines.push(
              `${contextLines.length + 1}. [${s.verificationStatus}] ${s.sourceName || s.title} (${s.publishedDate || "récent"}) : ${compactSnippet}${s.url ? ` — ${s.url}` : ""}`
            );
          }
        }

        // Compléter avec les dépêches récentes synchronisées en base (sources officielles BF/Mali/Niger, AES & presse)
        if (Array.isArray(localNewsItems) && localNewsItems.length > 0) {
          for (const item of localNewsItems.slice(0, 4)) {
            const key = (item.url || item.title || "").toLowerCase().trim();
            if (!key || seenSourceKeys.has(key)) continue;
            seenSourceKeys.add(key);
            const itemBadge =
              item.verification_badge ||
              (item.isHistorical ? "VÉRIFIÉ" : item.sourceLevel === 1 ? "VÉRIFIÉ" : "EN COURS DE VÉRIFICATION");
            const archiveTag = item.isHistorical ? "[ARCHIVE HISTORIQUE] " : "";
            mergedSources.push({
              name: item.source,
              title: item.title,
              url: item.url || "",
              date: item.date,
              level: item.sourceLevel || 2,
              provider: item.isHistorical ? "Archives BMT26" : "Flux Synchronisé BMT26",
              verificationStatus: itemBadge,
              isHistorical: Boolean(item.isHistorical),
              type: item.isHistorical ? "bmt_archive" : "bmt_live_sync",
            });
            const compactSummary = (item.summary || "").slice(0, 180);
            contextLines.push(
              `${contextLines.length + 1}. ${archiveTag}[${itemBadge}] ${item.title} (${item.source}, ${item.date}) : ${compactSummary}${item.url ? ` — ${item.url}` : ""}`
            );
          }
        }

        if (mergedSources.length > 0) {
          webSources = mergedSources.slice(0, 6);

          sendEvent({
            type: "sources",
            sources: webSources,
            verificationStatus: searchRes?.overallVerificationStatus || "EN COURS DE VÉRIFICATION",
          });

          const contradictionBanner = searchRes?.contradictionDetected
            ? `\n⚠️ ALERTE RECOUPEMENT : ${searchRes.contradictionNote || "Des contradictions ou démentis ont été détectés entre les sources."} Signale clairement cette contradiction sans trancher abusivement.`
            : "";

          webContext =
            `\n\n[SOURCES RÉCENTES (${new Date().toLocaleDateString("fr-FR")})] :\n` +
            contextLines.slice(0, 5).join("\n") +
            contradictionBanner +
            `\nRÈGLES STRICTES : Appuie-toi uniquement sur ces faits datés sans rien inventer. Sépare strictement les éléments marqués [ARCHIVE HISTORIQUE] des actualités d'aujourd'hui. Pour le statut, utilise exclusivement l'un des 4 badges officiels : [VÉRIFIÉ], [NON CONFIRMÉ], [INFOX OU FAUX], ou [EN COURS DE VÉRIFICATION].`;
        } else {
          webContext =
            `\n\n[AUCUNE SOURCE DATÉE DISPONIBLE EN DIRECT (${new Date().toLocaleDateString("fr-FR")})] :\n` +
            `Si tu ne disposes pas d'une confirmation officielle récente vérifiée, indique clairement [NON CONFIRMÉ] ou [EN COURS DE VÉRIFICATION] et ne fabrique jamais de date, de nom ni de source.`;
        }
      } catch (searchErr) {
        console.warn("[Veenem Stream] Web search notice:", searchErr);
      }
    }

    sendEvent({
      type: "status",
      status: "generating",
      message: "VEENEM rédige la réponse...",
    });

    // 5. INSTRUCTION SYSTÈME CALIBRÉE SELON LE TYPE DE QUESTION
    const todayStr = new Date().toLocaleDateString("fr-FR", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const temporalAnalysis = analyzeTemporalScope(actualPrompt);

    const reqTopic = typeof req.body?.topic === "string" && req.body.topic !== "all" ? req.body.topic.trim() : "";
    const reqLanguage = typeof req.body?.language === "string" ? req.body.language.trim().toLowerCase() : "fr";
    const langNames: Record<string, string> = {
      en: "Anglais (English)",
      mo: "Mooré",
      dyu: "Dioula (Julakan)",
      ff: "Fulfuldé (Peul)",
      bci: "Baoulé",
      es: "Espagnol (Español)",
      ar: "Arabe (العربية)",
      zh: "Chinois Mandarin (中文)",
    };
    const languageDirective =
      reqLanguage && reqLanguage !== "fr" && langNames[reqLanguage]
        ? `\n[LANGUE D'EXPRESSION REQUISE] : L'utilisateur consulte Veenem en "${langNames[reqLanguage]}". Rédige ta réponse intégrale dans cette langue avec fidélité, respect culturel et zéro mélange de mots anglais/français si c'est une langue nationale.`
        : "";
    const modeDirective = isExpertMode
      ? `\n\n[MODE DÉCISIONNAIRE / STRATÉGIQUE] : Analyse approfondie et structurée (Contexte stratégique, Faits établis, Zones d'incertitude, Scénarios possibles, Recommandations actionnables).`
      : isVerificationMode
      ? `\n\n[MODE VÉRIFICATION FACTUELLE] : Vérifie l'affirmation avec rigueur en attribuant exactement un statut parmi [VÉRIFIÉ], [NON CONFIRMÉ], [INFOX OU FAUX], [EN COURS DE VÉRIFICATION], puis indique Éléments confirmés, Sources datées, Zones d'incertitude et Conclusion.`
      : "";
    const topicDirective = reqTopic ? `\n[CADRAGE THÉMATIQUE] : Privilégie l'angle « ${reqTopic} ».` : "";

    const compactHistory = trimEssentialHistory(history, 6);
    const lastHistoryMsg = compactHistory.length > 0 ? compactHistory[compactHistory.length - 1] : null;
    const isValidResume = Boolean(isResume) && Boolean(lastHistoryMsg && lastHistoryMsg.role === "model" && lastHistoryMsg.text);
    const resumeAnchorDirective = isValidResume
      ? `\n\n[REPRISE EXACTE SANS RÉPÉTITION] : La réponse précédente a été interrompue à l'endroit exact suivant : « ${lastHistoryMsg.text.slice(-220)} ». Poursuis IMMÉDIATEMENT la phrase ou le développement juste après ce dernier fragment, sans répéter le début, sans formule introductive (pas de "Voici la suite"), ni redite.`
      : "";

    let systemInstruction = "";
    if (classification.type === "TYPE_A_GENERALE" && !isExpertMode && !isVerificationMode) {
      const prefix = [topicDirective.trim(), languageDirective.trim()].filter(Boolean).join("\n");
      systemInstruction = `${prefix ? `${prefix}\n\n` : ""}${getCompactSystemInstruction()}${resumeAnchorDirective}`;
    } else {
      const sessionContext = `[DATE DU JOUR : ${todayStr}] [PÉRIMÈTRE : ${temporalAnalysis.scopeLabel}]\n${temporalAnalysis.instructionsPrompt}${modeDirective}${topicDirective}${languageDirective}${webContext}`.trim();
      systemInstruction = `${sessionContext}\n\n${getCompactSystemInstruction()}${resumeAnchorDirective}`;
    }

    let fullReply = "";
    let providerUsed = "gemini";
    let quotaHitFromProvider = false;
    let streamInterruptedMidway = false;

    // 6. PIPELINE STREAMING MULTI-IA HAUTE PERFORMANCE
    await refreshDisabledAiProvidersCache().catch(() => {});
    const geminiEnabled = isAiProviderEnabled("gemini");
    const openAiEnabled = isAiProviderEnabled("openai");
    const allowGemini = geminiEnabled || !openAiEnabled;
    let streamSuccess = false;

    // 6.a Streaming Gemini direct en priorité absolue (modèle léger sur questions simples, plus puissant sur demandes complexes)
    const aiClient = allowGemini ? getGeminiClient() : null;
    if (aiClient && !abortController.signal.aborted) {
      // Préparation du contexte allégé (6 derniers tours essentiels maximum)
      const contents: any[] = compactHistory.map((msg: any) => ({
        role: msg.role,
        parts: msg.parts,
      }));

      const currentParts: any[] = [];
      const effectiveMimeType = mimeType || imageMimeType || file?.inlineData?.mimeType;
      const effectiveBase64 = imageBase64 || file?.inlineData?.data;

      // Multimodal parts: Support jusqu'à 3 images simultanées
      if (validImages.length > 0) {
        for (const img of validImages) {
          const cleanBase64 = img.data.includes(",")
            ? img.data.split(",")[1].trim()
            : img.data.trim();
          currentParts.push({
            inlineData: { data: cleanBase64, mimeType: img.mimeType },
          });
        }
      } else if (effectiveBase64 && effectiveMimeType) {
        const cleanBase64 = effectiveBase64.includes(",")
          ? effectiveBase64.split(",")[1].trim()
          : effectiveBase64.trim();
        currentParts.push({
          inlineData: { data: cleanBase64, mimeType: effectiveMimeType },
        });
      }

      let finalPromptText = actualPrompt;
      if (validImages.length > 1) {
        finalPromptText = `[ANALYSE MULTIMODALE SIMULTANÉE : ${validImages.length} IMAGES TRANSMISES]\nDirective : Analyse simultanément ces ${validImages.length} images. Examine chaque image, identifie les liens ou différences, lis les textes présents (OCR) et fournis une réponse unifiée, structurée et rigoureuse.\n\n${actualPrompt || "Analyse et compare ces images en détail."}`;
      } else if (validImages.length === 1 && !actualPrompt) {
        finalPromptText = "Analyse et décris cette image en détail, en relevant tous les éléments visibles, textes et symboles.";
      }

      if (file?.textContent) {
        finalPromptText = `${finalPromptText}\n\n[Contenu du document "${file.name}"] :\n${file.textContent.slice(0, 15000)}`;
      }

      if (finalPromptText) {
        currentParts.push({ text: finalPromptText });
      }

      if (currentParts.length > 0) {
        contents.push({ role: "user", parts: currentParts });
      }

      // Priorisation dynamique : gemini-3.1-flash-lite en priorité pour chat standard rapide (TTFT minimal), gemini-4-hydrogen pour expert/multimodal/vérification
      const isSimpleQuery =
        classification.type === "TYPE_A_GENERALE" &&
        !isExpertMode &&
        !isVerificationMode &&
        !file &&
        validImages.length === 0 &&
        !shouldSearchWeb &&
        actualPrompt.length < 400;

      const preferFlashLiteFirst =
        !isExpertMode && !file && validImages.length === 0;

      const baseCandidateModels = preferFlashLiteFirst
        ? ["gemini-3.1-flash-lite", "gemini-4-hydrogen"]
        : ["gemini-4-hydrogen", "gemini-3.1-flash-lite"];
      const nowModelsTs = Date.now();
      const nonDailyModels = baseCandidateModels.filter(
        (m) => (streamModelDailyExhaustedUntil.get(m) || 0) <= nowModelsTs
      );
      const poolModels = nonDailyModels.length > 0 ? nonDailyModels : baseCandidateModels;
      const readyModels = poolModels.filter((m) => (streamModelCooldownUntil.get(m) || 0) <= nowModelsTs);
      const transientCooledModels = poolModels.filter((m) => (streamModelCooldownUntil.get(m) || 0) > nowModelsTs);
      const candidateModels = [...readyModels, ...transientCooledModels];

      const groundingSources: any[] = [];
      const seenGroundingUrls = new Set<string>();
      let streamedRawReply = "";

      for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
        const model = candidateModels[mIdx];
        const hasNextModel = mIdx + 1 < candidateModels.length;
        if (res.writableEnded || abortController.signal.aborted) break;

        // Modèle principal : max 1 nouvelle tentative courte en cas de 503 (soit 2 essais max), repli = 1 essai
        const maxAttempts = mIdx === 0 ? 2 : 1;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (res.writableEnded || abortController.signal.aborted) break;
          if (attempt > 0) {
            await sleepWithAbort(computeBackoffDelayMs(attempt - 1, 450), abortController.signal);
            if (res.writableEnded || abortController.signal.aborted) break;
          }

          const modelAttemptStart = Date.now();
          try {
            const streamConfig: any = {
              systemInstruction,
              abortSignal: abortController.signal,
            };
            if (model === "gemini-3.1-flash-lite") {
              streamConfig.temperature = isSimpleQuery ? 0.25 : 0.3;
              streamConfig.thinkingConfig = {
                thinkingLevel: isVerificationMode ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
              };
            } else {
              // gemini-4-hydrogen : ne jamais passer temperature/topP/topK/thinkingBudget ni ThinkingLevel.MINIMAL
              streamConfig.thinkingConfig = {
                thinkingLevel: isExpertMode || isVerificationMode
                  ? ThinkingLevel.MEDIUM
                  : ThinkingLevel.LOW,
              };
            }

            if (shouldSearchWeb && webSources.length === 0 && model.startsWith("gemini-4-") && isSearchGroundingAvailable()) {
              streamConfig.tools = [{ googleSearch: {} }];
            }

            const streamPromise = aiClient.models.generateContentStream({
              model,
              contents,
              config: streamConfig,
            });
            const openTimeoutMs = isSimpleQuery ? 9500 : 14000;
            let openTimeoutTimer: NodeJS.Timeout | null = null;
            const timeoutPromise = new Promise<never>((_, reject) => {
              openTimeoutTimer = setTimeout(() => reject(new Error(`Timeout stream (${model})`)), openTimeoutMs);
            });

            const geminiStream: any = await Promise.race([streamPromise, timeoutPromise]).finally(() => {
              if (openTimeoutTimer) clearTimeout(openTimeoutTimer);
            });
            if (geminiStream) {
              let modelReply = "";
              const iterator = geminiStream[Symbol.asyncIterator]();
              while (true) {
                if (res.writableEnded || abortController.signal.aborted) break;

                let chunkWatchdog: NodeJS.Timeout | null = null;
                const nextResult = await Promise.race([
                  iterator.next(),
                  new Promise<{ value: any; done: boolean }>((_, reject) => {
                    chunkWatchdog = setTimeout(
                      () => reject(new Error(`Chunk stall timeout (${model})`)),
                      14000
                    );
                  }),
                ]).finally(() => {
                  if (chunkWatchdog) clearTimeout(chunkWatchdog);
                });

                if (nextResult.done) break;
                const chunk = nextResult.value;
                const text = chunk?.text || "";
                if (text) {
                  if (!firstTokenTime) firstTokenTime = Date.now();
                  modelReply += text;
                  fullReply += text;
                  const sanitized = sanitizeInstitutionalVocabulary(text);
                  streamedRawReply += sanitized;
                  sendEvent({
                    type: "token",
                    text: sanitized,
                    texte: sanitized,
                  });
                }

                const gc = chunk?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
                for (const c of gc) {
                  const uri = c.web?.uri;
                  if (uri && !seenGroundingUrls.has(uri)) {
                    seenGroundingUrls.add(uri);
                    groundingSources.push({
                      name: c.web?.title || new URL(uri).hostname.replace("www.", ""),
                      title: c.web?.title || uri,
                      url: uri,
                      date: todayStr,
                      level: 2,
                      provider: "Google Search",
                      verificationStatus: "VÉRIFIÉ",
                      type: "google_grounding",
                    });
                  }
                }
              }

              if (modelReply.trim().length > 0) {
                recordGeminiModelDiagnostic(model, true, Date.now() - modelAttemptStart);
                providerUsed = `gemini (${model})`;
                quotaHitFromProvider = false;
                streamSuccess = true;
                if (groundingSources.length > 0) {
                  webSources = [...webSources, ...groundingSources];
                  sendEvent({
                    type: "sources",
                    sources: webSources,
                  });
                }
                const postSanitized = sanitizeInstitutionalVocabulary(fullReply);
                if (postSanitized !== streamedRawReply) {
                  sendEvent({
                    type: "replace",
                    text: postSanitized,
                    texte: postSanitized,
                  });
                }
                break;
              }
            }
          } catch (mErr: any) {
            if (abortController.signal.aborted) break;
            recordGeminiModelDiagnostic(model, false, Date.now() - modelAttemptStart, mErr);

            const isQuota = isQuotaOrRateLimitError(mErr);
            const isDailyQuota = isDailyQuotaExhaustedError(mErr);
            const isNotFound = isModelNotFoundError(mErr);
            const isTimeout = isTimeoutError(mErr);
            const isTransient = isTransientGeminiError(mErr);
            const shortReason = formatShortGeminiReason(mErr);

            // Si du texte a déjà été reçu avant la coupure, on préserve l'acquis sans recommencer à zéro
            if (fullReply.trim().length > 0) {
              streamInterruptedMidway = true;
              streamSuccess = true;
              providerUsed = `gemini (${model})`;
              break;
            }

            if (isQuota) {
              const errStr = String(mErr?.message || mErr || "").toLowerCase();
              if (errStr.includes("search") || errStr.includes("grounding")) {
                markSearchGroundingExhausted();
              } else {
                quotaHitFromProvider = true;
                streamModelCooldownUntil.set(model, Date.now() + (isDailyQuota ? 900000 : 120000));
                if (isDailyQuota) {
                  streamModelDailyExhaustedUntil.set(model, Date.now() + 900000);
                }
              }
              if (hasNextModel) {
                console.info(`[Veenem Stream] ${model} : ${shortReason}, bascule sur le suivant...`);
              }
              break;
            }

            if (isNotFound) {
              streamModelCooldownUntil.set(model, Date.now() + 300000);
              if (hasNextModel) {
                console.info(`[Veenem Stream] ${model} : ${shortReason}, bascule sur le suivant...`);
              }
              break;
            }

            if (isTimeout) {
              streamModelCooldownUntil.set(model, Date.now() + 45000);
              try {
                performanceTracker.recordError(`gemini:${model}`, shortReason);
              } catch {}
              if (hasNextModel) {
                console.info(`[Veenem Stream] ${model} : ${shortReason}, bascule automatique sur le suivant...`);
              }
              break;
            }

            // En cas de 503 sur le modèle principal : 1 seule tentative courte puis bascule
            if (isTransient && attempt + 1 < maxAttempts) {
              console.info(`[Veenem Stream] Reprise courte (503) sur ${model} (${shortReason})...`);
              continue;
            }

            if (isTransient) {
              streamModelCooldownUntil.set(model, Date.now() + 45000);
              try {
                performanceTracker.recordError(`gemini:${model}`, shortReason);
              } catch {}
              if (hasNextModel) {
                console.info(`[Veenem Stream] ${model} indisponible (${shortReason}), bascule automatique sur le suivant...`);
              } else {
                console.info(`[Veenem Stream] Fin de cascade Gemini (${shortReason}), activation du repli...`);
              }
              break;
            }

            streamModelCooldownUntil.set(model, Date.now() + 30000);

            try {
              performanceTracker.recordError(`gemini:${model}`, shortReason);
            } catch {}

            if (hasNextModel) {
              console.info(`[Veenem Stream] ${model} indisponible (${shortReason}), essai du suivant...`);
            } else {
              console.info(`[Veenem Stream] Fin de cascade Gemini (${shortReason}), activation du repli...`);
            }
            break;
          }
        }
        if (streamSuccess) break;
      }
    }

    // 6.b Repli secondaire OpenAI si Gemini n'a pas pu produire de flux (et OpenAI activé + hors cooldown)
    const openai = openAiEnabled ? getOpenAiClient() : null;
    let openAiTriedInStream = false;
    if (
      !streamSuccess &&
      openai &&
      openAiStreamCooldownUntil <= Date.now() &&
      !file?.inlineData?.data &&
      validImages.length === 0 &&
      !abortController.signal.aborted
    ) {
      openAiTriedInStream = true;
      const openAiMessages: any[] = [
        { role: "system", content: systemInstruction },
      ];

      for (const h of compactHistory) {
        const role = h.role === "model" ? "assistant" : "user";
        if (h.text) {
          openAiMessages.push({ role, content: h.text });
        }
      }

      let userPromptWithDoc = actualPrompt;
      if (file?.textContent) {
        userPromptWithDoc = `${actualPrompt}\n\n[Document joint : ${file.name}]\n${file.textContent.slice(0, 15000)}`;
      }

      openAiMessages.push({ role: "user", content: userPromptWithDoc });

      const openAiCandidates = Array.from(
        new Set([process.env.OPENAI_MODEL?.trim(), "gpt-4o-mini", "gpt-4o"].filter(Boolean) as string[])
      );

      for (const openAiModel of openAiCandidates) {
        if (abortController.signal.aborted) break;
        try {
          let openAiTimer: NodeJS.Timeout | null = null;
          const openAiStream: any = await Promise.race([
            openai.chat.completions.create(
              {
                model: openAiModel,
                messages: openAiMessages,
                stream: true,
                temperature: 0.6,
              },
              { signal: abortController.signal }
            ),
            new Promise<never>((_, reject) => {
              openAiTimer = setTimeout(() => reject(new Error(`Timeout OpenAI (${openAiModel})`)), 14000);
            }),
          ]).finally(() => {
            if (openAiTimer) clearTimeout(openAiTimer);
          });

          providerUsed = `openai (${openAiModel})`;

          for await (const chunk of openAiStream) {
            if (res.writableEnded || abortController.signal.aborted) break;
            const token = chunk.choices[0]?.delta?.content || "";
            if (token) {
              if (!firstTokenTime) firstTokenTime = Date.now();
              fullReply += token;
              const sanitized = sanitizeInstitutionalVocabulary(token);
              sendEvent({
                type: "token",
                text: sanitized,
                texte: sanitized,
              });
            }
          }

          streamSuccess = fullReply.trim().length > 0;
          if (streamSuccess) {
            quotaHitFromProvider = false;
            break;
          }
        } catch (openAiErr: any) {
          if (abortController.signal.aborted) break;
          if (fullReply.trim().length > 0) {
            streamInterruptedMidway = true;
            streamSuccess = true;
            break;
          }
          const shortReason = formatShortGeminiReason(openAiErr);
          const statusCode = String(openAiErr?.status || openAiErr?.code || "");
          console.info(`[Veenem Stream] Repli OpenAI (${openAiModel}) indisponible, bascule:`, shortReason);
          if (isQuotaOrRateLimitError(openAiErr)) {
            quotaHitFromProvider = true;
            openAiStreamCooldownUntil = Date.now() + 300000;
            break;
          }
          if (statusCode === "401" || statusCode === "403") {
            openAiStreamCooldownUntil = Date.now() + 600000;
            break;
          }
        }
      }
    } else if (openai && openAiStreamCooldownUntil > Date.now()) {
      openAiTriedInStream = true;
    }

    // 6.c Repli robuste via orchestrateur multi-IA si aucun flux direct n'a encore produit de réponse
    let replyIsProviderFailure = false;
    const hasAlternativeProvider = Boolean(
      (openai && openAiStreamCooldownUntil <= Date.now()) ||
        process.env.ANTHROPIC_API_KEY ||
        process.env.CLAUDE_API_KEY ||
        process.env.MISTRAL_API_KEY ||
        process.env.XAI_API_KEY ||
        process.env.GROK_API_KEY ||
        process.env.COHERE_API_KEY ||
        process.env.PERPLEXITY_API_KEY ||
        process.env.PPLX_API_KEY
    );
    if (fullReply.trim().length === 0 && !abortController.signal.aborted && !res.writableEnded) {
      const hasAnyProvider = Boolean(aiClient || openai || hasAlternativeProvider);
      if (!hasAnyProvider) {
        replyIsProviderFailure = true;
        sendEvent({
          type: "provider_error",
          errorType: "PROVIDER_UNCONFIGURED",
          retryable: false,
          quotaPreserved: true,
          error: "Le service d'intelligence est momentanément non configuré sur le serveur. Aucune question n'a été décomptée.",
        });
        sendEvent({ type: "usage", usage: quotaCheck.usage });
        return endStream();
      }

      // Si Gemini (et OpenAI éventuel) a déjà échoué et qu'aucun autre fournisseur n'est disponible,
      // renvoyer immédiatement la réponse calme de saturation sans délai inutile.
      if (aiClient && !hasAlternativeProvider) {
        replyIsProviderFailure = true;
      } else {
        try {
          sendEvent({
            type: "status",
            status: "generating",
            message: "VEENEM active le moteur de secours...",
          });

          const skipList = [
            ...(aiClient ? ["gemini"] : []),
            ...(openAiTriedInStream ? ["openai"] : []),
          ] as any[];

          const orchResult = await orchestrateVeenemQuery(actualPrompt, {
            mode,
            extraContext: webContext || undefined,
            conversationHistory: compactHistory,
            attachmentData: file,
            skipWebSearch: Boolean(webSources.length > 0 || !shouldSearchWeb),
            skipProviders: skipList.length > 0 ? skipList : undefined,
          });

          if (orchResult && orchResult.reply && !orchResult.isProviderError) {
            providerUsed = orchResult.providerUsed || "gemini";
            if (orchResult.sources && orchResult.sources.length > 0 && webSources.length === 0) {
              webSources = orchResult.sources;
              sendEvent({
                type: "sources",
                sources: orchResult.sources,
              });
            }

            const cleanText = sanitizeInstitutionalVocabulary(orchResult.reply);
            if (!firstTokenTime) firstTokenTime = Date.now();
            const words = cleanText.split(/(\s+)/);
            const chunkSize = 14;
            for (let i = 0; i < words.length; i += chunkSize) {
              if (res.writableEnded || abortController.signal.aborted) break;
              const slice = words.slice(i, i + chunkSize).join("");
              fullReply += slice;
              sendEvent({
                type: "token",
                text: slice,
                texte: slice,
              });
            }
            streamSuccess = fullReply.trim().length > 0;
          } else {
            replyIsProviderFailure = true;
          }
        } catch (orchErr: any) {
          console.error("[Veenem Stream] Erreur moteur Veenem:", orchErr);
          replyIsProviderFailure = true;
        }
      }
    }

    // IMPORTANT : Une erreur/saturation d'un fournisseur IA ne doit JAMAIS déclencher le quota personnel utilisateur (20 questions)
    // ni décompter une question du quota de l'utilisateur !
    if ((fullReply.trim().length === 0 || replyIsProviderFailure) && !abortController.signal.aborted && !res.writableEnded) {
      sendEvent({
        type: "provider_error",
        errorType: quotaHitFromProvider ? "PROVIDER_BUSY" : "PROVIDER_UNAVAILABLE",
        retryable: true,
        quotaPreserved: true,
        error: quotaHitFromProvider
          ? "Les moteurs d'intelligence atteignent momentanément leur limite de requêtes. Aucune question n'a été décomptée de votre quota et votre message est conservé : vous pouvez réessayer dans quelques instants."
          : "Les moteurs d'intelligence connaissent un pic de charge momentané. Aucune question n'a été décomptée de votre quota et votre message est conservé : vous pouvez réessayer dans un instant.",
      });
      sendEvent({ type: "usage", usage: quotaCheck.usage });
      return endStream();
    }

    // 7. PERSISTANCE ET QUOTA UNIQUEMENT SI UNE RÉPONSE VALIDE A ÉTÉ GÉNÉRÉE
    if (fullReply.trim().length > 0 && !replyIsProviderFailure) {
      let updatedUsage = quotaCheck.usage;
      if (!questionConsumed && !isValidResume) {
        updatedUsage = await consumeUserQuestion(quotaUserId, cleanUserEmail);
        questionConsumed = true;
      }

      const actualConvId = conversationId || `conv-${quotaUserId}-${Date.now()}`;
      const autoTitle = actualPrompt
        ? actualPrompt.length > 35
          ? actualPrompt.substring(0, 35) + "..."
          : actualPrompt
        : "Session Veenem";
      // Préparation du texte final normalisé avec signature (sauf si réponse coupée en cours de route)
      let sanitizedFull = sanitizeInstitutionalVocabulary(fullReply);
      const needsSig = !streamInterruptedMidway && !sanitizedFull.includes("BlocMonde TV 26");
      if (needsSig) {
        const sigChunk = `\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
        sanitizedFull = `${sanitizedFull.trim()}${sigChunk}`;
        sendEvent({
          type: "token",
          text: sigChunk,
          texte: sigChunk,
        });
      }

      // Sauvegarde dans le cache haute vitesse 15 minutes uniquement si la réponse est complète
      if (!streamInterruptedMidway && isCacheEligible && cacheKey && sanitizedFull.length > 10) {
        setBoundedStreamCache(cacheKey, {
          replyText: sanitizedFull,
          sources: webSources,
          timestamp: Date.now(),
        });
      }

      if (streamInterruptedMidway) {
        sendEvent({
          type: "interrupted",
          partialLength: sanitizedFull.length,
          message: "La réponse a été interrompue en cours de route. Vous pouvez poursuivre là où elle s'est arrêtée.",
        });
      }

      // Émettre immédiatement usage + done sans attendre l'écriture disque
      sendEvent({
        type: "usage",
        usage: updatedUsage,
      });

      sendEvent({
        type: "done",
        provider: providerUsed,
        sources: webSources,
        interrupted: streamInterruptedMidway,
      });

      // Persistance asynchrone non-bloquante (db.write est déjà fusionné en mémoire)
      void (async () => {
        try {
          const existingConv = await getConversation(actualConvId, quotaUserId);
          const userMsgObj: StoredMessage = {
            id: `usr-${Date.now()}`,
            role: "user",
            content: actualPrompt || (file ? `[Document joint : ${file.name}]` : "[Image transmise]"),
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            date: new Date().toISOString(),
            mode,
          };
          const assistantMsgObj: StoredMessage = {
            id: `medo-${Date.now()}`,
            role: "assistant",
            content: sanitizedFull,
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            date: new Date().toISOString(),
            categoryType: "ANALYSE_IA",
            mode,
            sources: webSources,
          };

          const updatedMessages = existingConv
            ? [...existingConv.messages, userMsgObj, assistantMsgObj]
            : [userMsgObj, assistantMsgObj];

          await saveConversation(actualConvId, quotaUserId, existingConv?.title || autoTitle, updatedMessages);
        } catch (saveErr) {
          console.warn("[Veenem Stream] DB save notice:", saveErr);
        }

        try {
          recordResearchDossier({
            query: actualPrompt,
            topic: classification.type,
            temporalScope: temporalAnalysis.scope,
            referenceDate: todayStr,
            summary: sanitizedFull.slice(0, 300),
            verificationStatus: "CONFIRMÉ",
            sources: (webSources && webSources.length > 0 ? webSources : []).slice(0, 5),
          });
        } catch {}
      })();

      // Enregistrement des métriques réelles de performance
      try {
        const totalDuration = Date.now() - requestStartTime;
        const ttft = firstTokenTime ? firstTokenTime - requestStartTime : totalDuration;
        performanceTracker.recordStreamComplete({
          provider: providerUsed.split(" ")[0] || "gemini",
          model: providerUsed,
          ttftMs: ttft,
          totalMs: totalDuration,
          tokensCount: fullReply.split(/\s+/).length,
          promptLength: actualPrompt.length,
          success: true,
          questionType: classification?.type || "TYPE_A_GENERALE",
        });
      } catch {}
    } else {
      try {
        const totalDuration = Date.now() - requestStartTime;
        performanceTracker.recordStreamComplete({
          provider: providerUsed.split(" ")[0] || "gemini",
          model: providerUsed,
          ttftMs: 0,
          totalMs: totalDuration,
          tokensCount: 0,
          promptLength: actualPrompt.length,
          success: false,
          questionType: classification?.type || "TYPE_A_GENERALE",
          error: quotaHitFromProvider ? "Quota temporairement atteint" : "Aucun jeton généré",
        });
      } catch {}
    }

    endStream();
  } catch (error: any) {
    console.error("[Veenem Stream] Erreur streaming:", error);
    try {
      const totalDuration = Date.now() - requestStartTime;
      performanceTracker.recordStreamComplete({
        provider: "stream",
        model: "veenem-stream",
        ttftMs: 0,
        totalMs: totalDuration,
        tokensCount: 0,
        promptLength: typeof actualPrompt === "string" ? actualPrompt.length : 0,
        success: false,
        questionType: "ERROR",
        error: error?.message || String(error),
      });
    } catch {}
    if (!res.writableEnded) {
      sendEvent({
        error: error?.message || "Erreur lors de la transmission du flux.",
        erreur: "Une erreur est survenue lors de la génération.",
      });
      endStream();
    }
  } finally {
    clearInterval(keepaliveInterval);
  }
}

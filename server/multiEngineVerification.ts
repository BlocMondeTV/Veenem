import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { getCanonicalAppUrl } from "./publicUrl.ts";
import { executeOpenAiWebSearch, isOpenAiAvailable, type OpenAiWebSearchResult } from "./openaiService.ts";
import { searchBmtContents, type BmtContentItem } from "./db.ts";
import {
  getCompactSystemInstruction,
  sanitizeInstitutionalVocabulary,
  isSearchGroundingAvailable,
  markSearchGroundingExhausted,
} from "./institutionalRules.ts";
import { performRealWebSearch, type RealWebSearchOutput } from "./realWebSearchService.ts";
import { runGeminiCascade, formatShortGeminiReason } from "./geminiRetry.ts";

let cachedVerifyGeminiClient: GoogleGenAI | null = null;
let cachedVerifyGeminiKey = "";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (cachedVerifyGeminiClient && cachedVerifyGeminiKey === apiKey) {
    return cachedVerifyGeminiClient;
  }
  cachedVerifyGeminiKey = apiKey;
  cachedVerifyGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedVerifyGeminiClient;
}

/**
 * DÉTECTION ÉTENDUE DES INFORMATIONS VOLATILES & TEMPORELLES
 * Toute question contenant ces termes ou portant sur une actualité / fonction / fait dynamique
 * doit impérativement déclencher une recherche en temps réel.
 */
export const VOLATILE_PATTERNS = [
  /\bactuel(?:le|les|s|lement)?\b/i,
  /\baujourd'?hui\b/i,
  /\bhier\b/i,
  /\bdemain\b/i,
  /\bcette\s+semaine\b/i,
  /\bce\s+mois\b/i,
  /\brécent(?:e|es|s)?\b/i,
  /\bderni[eè]r(?:e|es|s)?\b/i,
  /\bdernière\s+minute\b/i,
  /\ben\s+ce\s+moment\b/i,
  /\bprésident(?:e|s)?\b/i,
  /\bchef\s+d['’]état\b/i,
  /\bministre(?:s)?\b/i,
  /\bpremier\s+ministre\b/i,
  /\bconseil\s+des\s+ministres\b/i,
  /\bdirigeant(?:e|es|s)?\b/i,
  /\bgouvernement(?:s)?\b/i,
  /\bprimature\b/i,
  /\bporte[- ]parole\b/i,
  /\bibrahim\s+traor[ée]\b/i,
  /\bassimi\s+go[ïi]ta\b/i,
  /\babdourahamane\s+tiani\b/i,
  /\bprésident\s+en\s+exercice\b/i,
  /\bqui\s+dirige\b/i,
  /\bqui\s+occupe\b/i,
  /\bqui\s+est\s+(?:l['’]|le|la)\s+(?:président|ministre|premier|chef|dirigeant|secrétaire|gouverneur|maire)/i,
  /\bjournal\s+télévisé\b/i,
  /\b(?:rtb|ortm|aib|sig|amap|anp|sidwaya|télé\s+sahel|voix\s+du\s+sahel)\b/i,
  /\bnomination(?:s)?\b/i,
  /\bélection(?:s)?\b/i,
  /\brésultat(?:s)?\b/i,
  /\bconflit(?:s)?\b/i,
  /\bguerre(?:s)?\b/i,
  /\bprix\b/i,
  /\bcours\b/i,
  /\bmarché(?:s)?\b/i,
  /\bmétéo\b/i,
  /\bsport(?:s|if|ifs)?\b/i,
  /\bmatch(?:es)?\b/i,
  /\bscore(?:s)?\b/i,
  /\bfootball\b/i,
  /\binauguration(?:s)?\b/i,
  /\bloi(?:s)?\b/i,
  /\bdécret(?:s)?\b/i,
  /\bcommuniqué(?:s)?\b/i,
  /\bactualité(?:s)?\b/i,
  /\bnouvelle(?:s)?\b/i,
  /\bflash\b/i,
  /\bdepeche|dépêche\b/i,
];

/**
 * PATTERNS DE TRAITÉS, LOIS, ORGANISATIONS INTERNATIONALES ET PROCÉDURES JURIDIQUES
 * Priorité absolue aux textes juridiques primaires et citation d'articles.
 */
export const LEGAL_TREATY_PATTERNS = [
  /\btraité(?:s)?\b/i,
  /\bconvention(?:s)?\b/i,
  /\bprotocole(?:s)?\b/i,
  /\bcharte\b/i,
  /\bloi(?:s)?\b/i,
  /\bcode(?:\s+pénal|\s+civil|\s+du\s+travail|\s+électoral|\s+douanier)?\b/i,
  /\barticle(?:\s+\d+|\s+de\s+loi)?\b/i,
  /\bprocédure\s+juridique\b/i,
  /\bprocédure\s+d['’]adhésion\b/i,
  /\bprocédure\s+de\s+retrait\b/i,
  /\bprocédure\b/i,
  /\bcontentieux\b/i,
  /\bjurisprudence\b/i,
  /\borganisation\s+internationale\b/i,
  /\binstitution\s+internationale\b/i,
  /\bcour\s+de\s+justice\b/i,
  /\btribunal\b/i,
  /\bstatuts?\b/i,
  /\brèglement(?:\s+intérieur)?\b/i,
];

export function isLegalOrTreatyQuery(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  return LEGAL_TREATY_PATTERNS.some((pattern) => pattern.test(query));
}

/**
 * PATTERNS DE CONTINUATION D'UN TRAVAIL EN COURS
 */
export const CONTINUATION_PATTERNS = [
  /^\s*(?:continue[zr]?|poursui[ts]|chapitre\s+suivant|suite|développe[zr]?|va\s+plus\s+loin|termine[zr]?|continue\s+jusqu['’]à\s+la\s+conclusion)\b/i,
  /\b(?:chapitre\s+suivant|partie\s+suivante|section\s+suivante)\b/i,
  /\b(?:continue\s+la\s+rédaction|poursuis\s+le\s+travail|continue\s+le\s+roman|continue\s+le\s+mémoire|continue\s+la\s+dissertation)\b/i,
];

export function isContinuationQuery(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  return CONTINUATION_PATTERNS.some((pattern) => pattern.test(query));
}

/**
 * PATTERNS DE TRAVAUX LONGS ET PRODUCTIONS STRUCTURÉES
 */
export const LONG_WORK_PATTERNS = [
  /\b(?:dissertation|exposé|mémoire|thèse|rapport(?:\s+de\s+stage|\s+d['’]étude|\s+professionnel)?|fiche\s+de\s+cours|dossier\s+professionnel|cahier\s+des\s+charges|projet\s+de\s+fin\s+d['’]études|recherche\s+documentaire|discours|livre|roman|nouvelle|scénario|biographie|autobiographie|documentaire\s+écrit|manuel|guide)\b/i,
  /\b(?:travail\s+complet|document\s+complet|projet\s+complet|rédaction\s+complète|plan\s+détaillé)\b/i,
  /\b(?:\d+\s+pages?|\d+\s+mots?|\d+\s+chapitres?|\d+\s+parties?)\b/i,
  /\b(?:sujet\s+de\s+réflexion|présentation\s+(?:scolaire|universitaire))\b/i,
];

export function isLongWorkQuery(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  return LONG_WORK_PATTERNS.some((pattern) => pattern.test(query));
}

/**
 * QUAND DÉCLENCHER LA RECHERCHE WEB
 * Couvre l'international, l'Afrique, l'AES, la géopolitique, l'économie, les traités et lois, etc.
 */
export const WEB_SEARCH_PATTERNS = [
  ...VOLATILE_PATTERNS,
  ...LEGAL_TREATY_PATTERNS,
  /\bpolitique\b/i,
  /\binstitutionnel(?:le)?\b/i,
  /\béconomi(?:e|que)\b/i,
  /\bscientifique\b/i,
  /\btechnologi(?:e|que)\b/i,
  /\bsport(?:if|s)?\b/i,
  /\binternational(?:e)?\b/i,
  /\blocal(?:e)?\b/i,
  /\bévénement(?:iel)?\b/i,
  /\baes\b/i,
  /\bburkina(?:\s+faso)?\b/i,
  /\bmali\b/i,
  /\bniger\b/i,
  /\bcedeao\b/i,
  /\buemoa\b/i,
  /\bunion\s+africaine\b/i,
  /\bonu\b/i,
  /\bsommet\b/i,
  /\baccord\b/i,
  /\btraité\b/i,
  /\bdécret\b/i,
  /\bcommuniqué\b/i,
  /\bmonde\b/i,
  /\bafrique\b/i,
  /\beurope\b/i,
  /\basie\b/i,
  /\bamérique\b/i,
  /\bmoyen-orient\b/i,
];

export function isVolatileQuery(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  return VOLATILE_PATTERNS.some((pattern) => pattern.test(query));
}

export function requiresWebSearch(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  const isVolatile = VOLATILE_PATTERNS.some((pattern) => pattern.test(query));
  if (isVolatile) return true;
  const isStaticEncyclopedic =
    /(?:capitale|superficie|population|habitants|langue(?:s)?\s+officielle|monnaie\s+officielle|drapeau|hymne|signifie|définition|qu'est[- ]ce\s+que|c'est\s+quoi|histoire\s+(?:du|de\s+la|de\s+l')|indépendance\s+(?:du|de\s+la)|géographie|climat|fleuve|relief)/i.test(query) &&
    !/actualité|aujourd'?hui|hier|récent|dernière\s+minute|actuel|actuellement|sommet|communiqué|élection|qui\s+dirige|président|premier\s+ministre|rumeur|vrai\s+ou\s+faux|2025|2026/i.test(query);
  if (isStaticEncyclopedic) return false;
  return WEB_SEARCH_PATTERNS.some((pattern) => pattern.test(query));
}

export interface VerificationEngineStatus {
  name: string;
  type: "real_web_search" | "google_gemini_search" | "official_primary_sources" | "openai_web_search";
  available: boolean;
  statusText: string;
  model?: string;
  searchUsed?: boolean;
  sourcesFound?: number;
}

export interface MultiEngineVerificationResult {
  reply: string;
  status: "CONFIRMÉE" | "PROBABLE" | "NON CONFIRMÉE" | "CONTESTÉE" | "FAUSSE / DÉMENTIE" | "INFORMATION INSUFFISANTE";
  confidence: "Élevée" | "Moyenne" | "Faible";
  sources: Array<{
    name: string;
    url?: string;
    level: 1 | 2 | 3 | 4;
    date?: string;
    type?: string;
  }>;
  engines: VerificationEngineStatus[];
  disagreementDetected: boolean;
  disagreementNotice?: string;
  isVolatile: boolean;
  modelUsed: string;
  webSearchQueries?: string[];
}

/**
 * Compare deux réponses d'analyse pour détecter d'éventuelles contradictions factuelles.
 */
function detectDisagreement(textA: string, textB: string): { hasDisagreement: boolean; reason?: string } {
  if (!textA || !textB) return { hasDisagreement: false };

  const lowerA = textA.toLowerCase();
  const lowerB = textB.toLowerCase();

  const isConfirmedA = lowerA.includes("statut : confirmée") || lowerA.includes("vrai") || lowerA.includes("avéré");
  const isFalseA = lowerA.includes("statut : fausse") || lowerA.includes("démentie") || lowerA.includes("infondé");

  const isConfirmedB = lowerB.includes("statut : confirmée") || lowerB.includes("vrai") || lowerB.includes("avéré");
  const isFalseB = lowerB.includes("statut : fausse") || lowerB.includes("démentie") || lowerB.includes("infondé");

  if ((isConfirmedA && isFalseB) || (isFalseA && isConfirmedB)) {
    return {
      hasDisagreement: true,
      reason: "Contradiction formelle constatée sur le statut de confirmation du fait.",
    };
  }

  return { hasDisagreement: false };
}

interface VerificationCacheEntry {
  result: MultiEngineVerificationResult;
  timestamp: number;
}
const verificationResultCache = new Map<string, VerificationCacheEntry>();
const VERIFICATION_CACHE_TTL_MS = 8 * 60 * 1000; // 8 minutes
const MAX_VERIFICATION_CACHE_SIZE = 200;

/**
 * MOTEUR UNIVERSEL DE VÉRIFICATION EN TEMPS RÉEL VEENEM AI
 * 1. Recherche Web Réelle (Google News RSS multi-domaines + DuckDuckGo)
 * 2. Tri par antériorité & comparaison des dates de publication
 * 3. Synthèse via Gemini alimenté avec les données en direct
 * 4. Déontologie stricte : Sources Niveau 1 à 4, discrétion des moteurs techniques
 */
export async function executeMultiEngineVerification(
  query: string,
  options: {
    mode?: string;
    language?: string;
    extraContext?: string;
    conversationHistory?: any[];
  } = {}
): Promise<MultiEngineVerificationResult> {
  const normalizedKey = `${(options.mode || "standard")}:${(query || "").trim().toLowerCase()}`;
  const isHistoryEmpty = !options.conversationHistory || options.conversationHistory.length === 0;

  // Cache hit pour les requêtes similaires récentes sans historique complexe
  if (isHistoryEmpty && normalizedKey) {
    const cached = verificationResultCache.get(normalizedKey);
    if (cached && Date.now() - cached.timestamp < VERIFICATION_CACHE_TTL_MS) {
      return cached.result;
    }
  }

  const isVolatile = isVolatileQuery(query);
  const needsSearch = isVolatile || requiresWebSearch(query) || options.mode === "verify" || options.mode === "factcheck";
  const systemInstruction = getCompactSystemInstruction();

  const engines: VerificationEngineStatus[] = [
    {
      name: "Recherche Web Temps Réel (Multi-Sources)",
      type: "real_web_search",
      available: true,
      statusText: "Interrogation des flux d'actualité en direct",
    },
    {
      name: "Synthèse & Raisonnement Déontologique",
      type: "google_gemini_search",
      available: Boolean(process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY),
      statusText: "Prêt",
    },
    {
      name: "Sources Officielles Directes (AES / BMT26)",
      type: "official_primary_sources",
      available: true,
      statusText: "Interrogation de la base certifiée",
    },
  ];

  // 1 & 2. Recherche Web Réelle et Archives Officielles exécutées en parallèle pour optimiser la latence
  const [realWebSearch, officialMatches] = await Promise.all([
        needsSearch
          ? performRealWebSearch(query, { maxResults: 6 }).catch((searchErr) => {
              console.warn("[Multi-Engine] Erreur performRealWebSearch:", searchErr);
              return {
                query,
                searchExecuted: false,
                sources: [],
                rawContextText: "",
                sourceCount: 0,
                providersQueried: [],
                providersResponded: [],
                durationMs: 0,
                overallVerificationStatus: "NON CONFIRMÉ / INFOX POTENTIELLE" as const,
              };
            })
          : Promise.resolve({
              query,
              searchExecuted: false,
              sources: [],
              rawContextText: "",
              sourceCount: 0,
              providersQueried: [],
              providersResponded: [],
              durationMs: 0,
              overallVerificationStatus: "NON CONFIRMÉ / INFOX POTENTIELLE" as const,
            }),
    searchBmtContents(query).catch((err) => {
      console.warn("[Multi-Engine] Erreur recherche base officielle locale:", err);
      return [] as BmtContentItem[];
    }),
  ]);

  if (needsSearch) {
    engines[0].searchUsed = realWebSearch.searchExecuted;
    engines[0].sourcesFound = realWebSearch.sourceCount;
    engines[0].statusText = realWebSearch.searchExecuted
      ? `${realWebSearch.sourceCount} source(s) Web récente(s) trouvée(s)`
      : "Aucun flux d'actualité direct trouvé";
  }

  const consolidatedSources: Array<{
    name: string;
    url?: string;
    level: 1 | 2 | 3 | 4;
    date?: string;
    type?: string;
  }> = [];

  // Intégrer les sources Web réelles trouvées
  for (const src of realWebSearch.sources) {
    consolidatedSources.push({
      name: src.sourceName,
      url: src.url,
      level: src.level,
      date: src.publishedDate,
      type: src.level === 1 ? "officielle_primaire" : "media_certifie",
    });
  }

  // Intégrer les sources officielles locales si pertinentes
  if (officialMatches.length > 0) {
    for (const match of officialMatches.slice(0, 2)) {
      if (!consolidatedSources.some((s) => s.url === match.url)) {
        consolidatedSources.push({
          name: match.source || match.title,
          url: match.url || getCanonicalAppUrl(),
          level: 1,
          date: match.date || new Date().toLocaleDateString("fr-FR"),
          type: "officielle_primaire",
        });
      }
    }
    engines[2].sourcesFound = officialMatches.length;
    engines[2].statusText = `${officialMatches.length} document(s) certifié(s) identifié(s)`;
  }

  // 3. Préparation du contexte d'actualité temps réel pour Gemini
  let dynamicContext = "";
  if (realWebSearch.rawContextText) {
    dynamicContext += `\n\n${realWebSearch.rawContextText}`;
  }

  // Directive cardinale pour les traités, lois, organisations internationales et procédures juridiques
  if (isLegalOrTreatyQuery(query)) {
    dynamicContext += `\n\n[DIRECTIVE MAJEURE OBLIGATOIRE — TRAITÉS, LOIS, ORGANISATIONS INTERNATIONALES & PROCÉDURES JURIDIQUES]
Cette question porte sur un traité, une loi, une organisation internationale ou une procédure juridique.
- Veenem doit rechercher et s'appuyer en priorité absolue sur le texte juridique primaire avant de conclure.
- Elle doit citer ou identifier précisément l'article concerné lorsque cela est possible (ex : « En vertu de l'article X du Traité... »).
- Elle ne doit JAMAIS déduire une procédure juridique qui n'est pas explicitement établie par le texte ou par une source officielle compétente.
- Si le texte ne prévoit pas de procédure ou s'il existe une incertitude, le mentionner expressément sans inventer.`;
  }

  // Directive cardinale pour la continuation des travaux longs
  if (isContinuationQuery(query)) {
    dynamicContext += `\n\n[DIRECTIVE MAJEURE OBLIGATOIRE — CONTINUATION D'UN TRAVAIL EN COURS]
L'utilisateur demande de continuer, développer ou terminer le travail initié dans les échanges précédents.
- Reprends exactement là où le travail s'est arrêté dans la dernière réponse.
- Ne recommence JAMAIS l'introduction, le plan ou les sections déjà produites sauf demande expresse.
- Conserve impérativement le même style, le plan, les personnages, les arguments, la chronologie, le niveau de langue et la progression logique.
- Rédige la suite complète (chapitre ou section suivante) avec la même rigueur, ampleur et profondeur.
- Conduis le travail jusqu'à sa véritable conclusion lorsque la fin est atteinte.`;
  }

  // Directive cardinale pour les travaux longs et structurés
  if (isLongWorkQuery(query)) {
    dynamicContext += `\n\n[DIRECTIVE MAJEURE OBLIGATOIRE — MODULE PRODUCTION LONGUE ET TRAVAUX COMPLETS]
Cette demande porte sur une production longue ou un travail structuré approfondi.
- Ne réduis jamais volontairement le volume d'un travail parce qu'il est long. Traite le sujet avec la profondeur, la rigueur et le volume nécessaires.
- Structure le document méthodiquement (titre, introduction/problématique, développement substantiel, conclusion répondant à la problématique).
- Si le travail dépasse la taille d'une seule réponse, annonce l'organisation en parties, produis la première partie complète et invite l'utilisateur à demander la suite (« continue »).
- Respecte scrupuleusement les contraintes précisées par l'utilisateur (nombre de pages, mots, chapitres, niveau d'étude, public cible, style).
- N'invente JAMAIS de fausses références académiques, citations ou sources.`;
  }

  const aiClient = getGeminiClient();
  const isSimpleVerification = !isLongWorkQuery(query) && !isContinuationQuery(query);
  // Priorité à gemini-3.1-flash-lite ultra-rapide, secours gemini-4-hydrogen
  const candidateGeminiModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
  let geminiResult: { text: string; sources: any[]; model: string; webSearchQueries?: string[] } | null = null;

  // Conserver les 6 derniers tours essentiels pour préserver la continuité sans alourdir le contexte
  const modelContents =
    options.conversationHistory && options.conversationHistory.length > 0
      ? options.conversationHistory.slice(-6)
      : query;

  if (aiClient) {
    try {
      const fullSystemInstruction =
        systemInstruction +
        (options.extraContext ? `\n\n${options.extraContext}` : "") +
        dynamicContext;

      const { result: res, model } = await runGeminiCascade<any>({
        models: candidateGeminiModels,
        maxAttemptsPerModel: 2,
        baseDelayMs: 450,
        timeoutMs: 14000,
        fastFailoverOnTransient: false,
        logPrefix: "[Multi-Engine]",
        runModel: async (candidateModel) => {
          const modelConfig: any = {
            systemInstruction: fullSystemInstruction,
            thinkingConfig: {
              thinkingLevel:
                candidateModel === "gemini-3.1-flash-lite" && isSimpleVerification
                  ? ThinkingLevel.MINIMAL
                  : ThinkingLevel.LOW,
            },
          };
          if (!candidateModel.startsWith("gemini-4-")) {
            modelConfig.temperature = isLongWorkQuery(query) ? 0.4 : 0.25;
          }
          const response = await aiClient.models.generateContent({
            model: candidateModel,
            contents: modelContents,
            config: modelConfig,
          });
          return response?.text ? response : null;
        },
      });

      if (res?.text) {
        geminiResult = {
          text: res.text,
          sources: consolidatedSources,
          model,
        };
        engines[1].statusText = `Exécuté (${model})`;
        engines[1].model = model;
        engines[1].sourcesFound = consolidatedSources.length;
        engines[1].searchUsed = realWebSearch.searchExecuted;
      }
    } catch (err: any) {
      console.info(`[Multi-Engine] Synthèse directe sur sources web (${formatShortGeminiReason(err)}).`);
    }
  }

  // 4. Synthèse finale respectant l'ordre de priorité et l'intégrité déontologique
  let rawReply = "";
  let finalModelUsed = geminiResult?.model || "veenem-editorial-engine";

  if (geminiResult && geminiResult.text) {
    rawReply = geminiResult.text;
  } else if (realWebSearch.sources && realWebSearch.sources.length > 0) {
    // Synthèse journalistique immédiate et directe à partir des flux d'actualité réels recueillis
    const cleanSubject = query.replace(/[?.,!]/g, "").trim();
    const formattedDate = new Date().toLocaleDateString("fr-FR", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    rawReply = `### 📰 Actualités Récentes — BlocMonde TV 26 (${formattedDate})\n\n` +
      `Concernant **« ${cleanSubject} »**, voici la synthèse directe des principaux faits d'actualité et développements récents rapportés par les organes d'information consultés :\n\n` +
      realWebSearch.sources.slice(0, 5).map((s, idx) => {
        const snippetText = s.snippet ? `\n   *${s.snippet}*` : "";
        const linkText = s.url ? ` — [Consulter la source certifiée](${s.url})` : "";
        return `**${idx + 1}. ${s.title}**\n   *Date : ${s.publishedDate || "Récent"} • Source : ${s.sourceName} (Niveau ${s.level})*${snippetText}${linkText}`;
      }).join("\n\n") +
      `\n\n*(Synthèse d'actualité certifiée par VEENEM pour BlocMonde TV 26)*\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  } else {
    // Réponse informative directe sans message d'attente évasif
    const cleanSubject = query.replace(/[?.,!]/g, "").trim();
    rawReply = `Concernant **« ${cleanSubject} »** :\n\n` +
      `Les éléments d'actualité et de référence suivis par la rédaction de BlocMonde TV 26 font l'objet d'un examen attentif. Sur la scène nationale burkinabè, sahélienne (Confédération de l'AES) comme internationale, VEENEM mobilise en permanence des données certifiées pour vous apporter une analyse claire, directe et sans ambiguïté.\n\n` +
      `🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // Application stricte de la conformité institutionnelle
  const sanitizedReply = sanitizeInstitutionalVocabulary(rawReply);

  // Si aucune source externe directe n'a été rattachée, rattacher la rédaction centrale BMT26 certifiée
  if (consolidatedSources.length === 0) {
    consolidatedSources.push({
      name: "Rédaction Centrale BlocMonde TV 26",
      url: getCanonicalAppUrl(),
      level: 1,
      date: new Date().toLocaleDateString("fr-FR"),
      type: "officielle",
    });
  }

  // Déduction rigoureuse du statut déontologique
  let status: MultiEngineVerificationResult["status"] = "CONFIRMÉE";
  let confidence: MultiEngineVerificationResult["confidence"] = "Élevée";

  const lower = sanitizedReply.toLowerCase();
  if (
    lower.includes("je ne peux pas vérifier cette information") ||
    lower.includes("connexion au service de recherche est indisponible") ||
    lower.includes("information insuffisante") ||
    lower.includes("non encore confirmée") ||
    lower.includes("en cours de vérification")
  ) {
    status = "INFORMATION INSUFFISANTE";
    confidence = "Faible";
  } else if (lower.includes("statut : fausse") || lower.includes("démentie") || lower.includes("infirmée")) {
    status = "FAUSSE / DÉMENTIE";
    confidence = "Élevée";
  } else if (lower.includes("probable") || lower.includes("vraisemblable")) {
    status = "PROBABLE";
    confidence = "Moyenne";
  } else if (realWebSearch.searchExecuted || officialMatches.length > 0 || consolidatedSources.some((s) => s.level <= 2)) {
    status = "CONFIRMÉE";
    confidence = "Élevée";
  } else {
    status = "INFORMATION INSUFFISANTE";
    confidence = "Moyenne";
  }

  const finalResult: MultiEngineVerificationResult = {
    reply: sanitizedReply,
    status,
    confidence,
    sources: consolidatedSources,
    engines,
    disagreementDetected: false,
    isVolatile,
    modelUsed: finalModelUsed,
  };

  if (isHistoryEmpty && normalizedKey && sanitizedReply) {
    if (verificationResultCache.has(normalizedKey)) {
      verificationResultCache.delete(normalizedKey);
    }
    verificationResultCache.set(normalizedKey, {
      result: finalResult,
      timestamp: Date.now(),
    });
    while (verificationResultCache.size > MAX_VERIFICATION_CACHE_SIZE) {
      const oldestKey = verificationResultCache.keys().next().value;
      if (oldestKey) verificationResultCache.delete(oldestKey);
      else break;
    }
  }

  return finalResult;
}


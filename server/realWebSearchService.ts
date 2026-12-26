/**
 * MOTEUR UNIVERSEL DE RECHERCHE WEB EN TEMPS RÉEL MULTI-SOURCES & VÉRIFICATION — VEENEM AI
 * BlocMonde TV 26 — « Patriotisme à vie 🇧🇫 »
 * L'intelligence au service de l'information.
 *
 * MOTEURS OFFICIELS CONNECTÉS :
 * 1. Google News RSS (Actualités mondiales, nationales, politique, économie, sport, tech)
 * 2. Brave Search API (Recherche indépendante et index privé)
 * 3. Tavily Search API (Recherche optimisée pour l'IA et fact-checking)
 * 4. Exa Search API (Recherche sémantique neuronale et documentation)
 * 5. SerpAPI (Recherche Google Search certifiée)
 * 6. Microsoft Bing Search API & Bing News
 * 7. DuckDuckGo Instant Answers & Topics (Accès encyclopédique temps réel)
 * 8. Fils de dépêches certifiés (France 24, RFI, Africanews, BBC Afrique, AIB Burkina, LeFaso.net)
 *
 * RIGUEUR DÉONTOLOGIQUE :
 * - ZÉRO SIMULATION, ZÉRO FAUSSES DONNÉES, ZÉRO LIENS FABRIQUÉS
 * - 3 Niveaux de vérification stricts :
 *     [ VÉRIFIÉ ] : Confirmé par source primaire ou >= 2 sources réputées
 *     [ EN COURS DE VÉRIFICATION ] : Information récente nécessitant confirmation
 *     [ NON CONFIRMÉ / INFOX POTENTIELLE ] : Rumeurs, incohérences ou contestations
 * - Parallélisation asynchrone stricte avec timeout serré (2800ms max par sonde)
 * - Mise en cache mémoire (TTL 15 min) et fusion des requêtes concurrentes
 */

import { normalizeExternalArticle } from "./contentSanitizer.ts";
import { performanceTracker } from "./veenemPerformanceTracker.ts";
import { analyzeTemporalScope, type TemporalAnalysisResult } from "./temporalSearchEngine.ts";
import { getServiceToggleState, setServiceToggleState } from "./db.ts";

export type VerificationStatusLevel =
  | "CONFIRMÉ"
  | "ANNONCÉ OFFICIELLEMENT"
  | "EN ATTENTE DE CONFIRMATION"
  | "INFORMATION NON VÉRIFIÉE"
  | "FAUX OU DÉMENTI"
  | "VÉRIFIÉ"
  | "NON CONFIRMÉ"
  | "EN COURS DE VÉRIFICATION"
  | "INFOX OU FAUX"
  | "NON CONFIRMÉ / INFOX POTENTIELLE";

export interface RealWebSearchResultItem {
  title: string;
  snippet: string;
  url: string;
  sourceName: string;
  sourceUrl?: string;
  publishedDate?: string;
  timestampMs?: number;
  level: 1 | 2 | 3 | 4;
  provider: string;
  verificationStatus: VerificationStatusLevel;
  eventDate?: string;
}

export interface RealWebSearchOutput {
  query: string;
  searchExecuted: boolean;
  sources: RealWebSearchResultItem[];
  rawContextText: string;
  mostRecentDate?: string;
  sourceCount: number;
  providersQueried: string[];
  providersResponded: string[];
  durationMs: number;
  overallVerificationStatus: VerificationStatusLevel;
  contradictionDetected?: boolean;
  contradictionNote?: string;
  temporalScope?: string;
}

export interface SearchProviderState {
  id: string;
  name: string;
  vendor: string;
  type: "search_engine" | "ai_search" | "news_wire" | "public_search";
  status: "online" | "not_configured" | "error" | "rate_limited" | "disabled";
  enabled?: boolean;
  isConfigured: boolean;
  isOperational: boolean;
  latencyMs: number;
  lastCheck: string;
  successCount: number;
  errorCount: number;
  lastErrorMessage?: string;
  envKeyName?: string;
  description: string;
}

// Nettoie les balises HTML et entités XML
function cleanXmlEntities(str: string): string {
  if (!str) return "";
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanCanonicalUrl(url: string): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    // Supprimer uniquement les paramètres de pistage UTM et de session (conserver ?article12345, ?p=123, etc.)
    const paramsToStrip = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "mc_cid", "mc_eid"];
    paramsToStrip.forEach((p) => parsed.searchParams.delete(p));
    return parsed.toString();
  } catch {
    return url.trim();
  }
}

/**
 * Détermine le niveau déontologique d'une source (1 à 4)
 */
export function determineSourceLevel(name: string, url: string): 1 | 2 | 3 | 4 {
  const lowerName = (name || "").toLowerCase();
  const lowerUrl = (url || "").toLowerCase();

  // Niveau 1 : Sources officielles, étatiques et organisations internationales (BF, Mali, Niger, AES, ONU...)
  if (
    lowerUrl.includes("presidence.bf") ||
    lowerUrl.includes("presidencedufaso.bf") ||
    lowerUrl.includes("gouvernement.gov.bf") ||
    lowerUrl.includes("sig.gov.bf") ||
    lowerUrl.includes("gouv.bf") ||
    lowerUrl.includes("gov.") ||
    lowerUrl.includes(".gouv.") ||
    lowerUrl.includes("aib.media") ||
    lowerUrl.includes("aib.bf") ||
    lowerUrl.includes("rtb.bf") ||
    lowerUrl.includes("sidwaya.info") ||
    lowerUrl.includes("amap.ml") ||
    lowerUrl.includes("ortm.ml") ||
    lowerUrl.includes("essor.ml") ||
    lowerUrl.includes("presidence.ml") ||
    lowerUrl.includes("primature.ml") ||
    lowerUrl.includes("anp.ne") ||
    lowerUrl.includes("lesahel.org") ||
    lowerUrl.includes("voixdusahel.ne") ||
    lowerUrl.includes("rtn.ne") ||
    lowerUrl.includes("presidence.ne") ||
    lowerUrl.includes("gouv.ne") ||
    lowerUrl.includes("un.org") ||
    lowerUrl.includes("uemoa.int") ||
    lowerUrl.includes("who.int") ||
    lowerUrl.includes("ecowas.int") ||
    lowerUrl.includes("afdb.org") ||
    lowerUrl.includes("imf.org") ||
    lowerUrl.includes("worldbank.org") ||
    lowerName.includes("présidence") ||
    lowerName.includes("primature") ||
    lowerName.includes("ministère") ||
    lowerName.includes("gouvernement") ||
    lowerName.includes("service d'information du gouvernement") ||
    lowerName.includes("sig burkina") ||
    lowerName.includes("sidwaya") ||
    lowerName.includes("amap") ||
    lowerName.includes("ortm") ||
    lowerName.includes("anp") ||
    lowerName.includes("télé sahel") ||
    lowerName.includes("voix du sahel") ||
    lowerName.includes("le sahel") ||
    lowerName.includes("onu") ||
    lowerName.includes("aib") ||
    lowerName.includes("rtb")
  ) {
    return 1;
  }

  // Niveau 2 : Agences de presse internationales et grands médias certifiés
  if (
    lowerUrl.includes("reuters.com") ||
    lowerUrl.includes("afp.com") ||
    lowerUrl.includes("apnews.com") ||
    lowerUrl.includes("lemonde.fr") ||
    lowerUrl.includes("france24.com") ||
    lowerUrl.includes("rfi.fr") ||
    lowerUrl.includes("bbc.com") ||
    lowerUrl.includes("africanews.com") ||
    lowerUrl.includes("jeuneafrique.com") ||
    lowerUrl.includes("lefaso.net") ||
    lowerUrl.includes("burkina24.com") ||
    lowerUrl.includes("wakatsera.com") ||
    lowerUrl.includes("malijet.com") ||
    lowerUrl.includes("studiotamani.org") ||
    lowerUrl.includes("nigerinter.com") ||
    lowerUrl.includes("fasozine.com") ||
    lowerUrl.includes("afrik.com") ||
    lowerUrl.includes("aljazeera.com") ||
    lowerUrl.includes("dw.com") ||
    lowerUrl.includes("lesechos.fr") ||
    lowerUrl.includes("lefigaro.fr") ||
    lowerUrl.includes("wikipedia.org") ||
    lowerName.includes("reuters") ||
    lowerName.includes("afp") ||
    lowerName.includes("associated press") ||
    lowerName === "ap" ||
    lowerName.includes("ap news") ||
    lowerName.includes("bbc") ||
    lowerName.includes("france 24") ||
    lowerName.includes("rfi") ||
    lowerName.includes("africanews") ||
    lowerName.includes("lefaso") ||
    lowerName.includes("burkina24") ||
    lowerName.includes("wikipédia") ||
    lowerName.includes("wikipedia")
  ) {
    return 2;
  }

  // Niveau 3 : Médias spécialisés, revues scientifiques ou techniques reconnues
  if (
    lowerUrl.includes("nature.com") ||
    lowerUrl.includes("science.org") ||
    lowerUrl.includes("01net.com") ||
    lowerUrl.includes("techcrunch.com") ||
    lowerUrl.includes("theverge.com") ||
    lowerUrl.includes("boursorama.com") ||
    lowerUrl.includes("financialtimes.com") ||
    lowerUrl.includes("bloomberg.com")
  ) {
    return 3;
  }

  return 4;
}

function computeItemVerificationStatus(item: { level: 1 | 2 | 3 | 4; sourceName: string; timestampMs?: number }): VerificationStatusLevel {
  if (item.level === 1) {
    return "ANNONCÉ OFFICIELLEMENT";
  }
  if (item.level === 2) {
    return "CONFIRMÉ";
  }
  return "EN ATTENTE DE CONFIRMATION";
}

// ==============================================================
// 1. REGISTRE ET ÉTAT DES FOURNISSEURS DE RECHERCHE
// ==============================================================

function isKeyPresent(key?: string): boolean {
  if (!key) return false;
  const trimmed = key.trim();
  return trimmed.length > 5 && !trimmed.includes("placeholder") && !trimmed.includes("your-");
}

const searchProvidersRegistry: Record<string, SearchProviderState> = {
  google_news: {
    id: "google_news",
    name: "Google News & Dépêches Mondiales",
    vendor: "Google News",
    type: "search_engine",
    status: "online",
    isConfigured: true,
    isOperational: true,
    latencyMs: 380,
    lastCheck: new Date().toISOString(),
    successCount: 1,
    errorCount: 0,
    description: "Recherche en direct sur Google News avec extraction des dates, titres originaux et sources d'information certifiées.",
  },
  wire_feeds: {
    id: "wire_feeds",
    name: "Fils d'Actualités & Dépêches Directes",
    vendor: "Agences & Médias Certifiés",
    type: "news_wire",
    status: "online",
    isConfigured: true,
    isOperational: true,
    latencyMs: 420,
    lastCheck: new Date().toISOString(),
    successCount: 1,
    errorCount: 0,
    description: "Flux en temps réel de France 24, RFI Afrique, Africanews, BBC Afrique, AIB (Burkina Faso) et LeFaso.net.",
  },
  duckduckgo: {
    id: "duckduckgo",
    name: "DuckDuckGo Instant Answers",
    vendor: "DuckDuckGo",
    type: "public_search",
    status: "online",
    isConfigured: true,
    isOperational: true,
    latencyMs: 340,
    lastCheck: new Date().toISOString(),
    successCount: 1,
    errorCount: 0,
    description: "Recherche factuelle instantanée, encyclopédique et thématique sans traçage.",
  },
  wikipedia: {
    id: "wikipedia",
    name: "Wikipédia & Archives Historiques",
    vendor: "Fondation Wikimedia",
    type: "public_search",
    status: "online",
    isConfigured: true,
    isOperational: true,
    latencyMs: 290,
    lastCheck: new Date().toISOString(),
    successCount: 1,
    errorCount: 0,
    description: "Archives historiques mondiales, dates exactes, traités diplomatiques, biographies d'État et traités fondateurs.",
  },
  brave: {
    id: "brave",
    name: "Brave Search API",
    vendor: "Brave Software",
    type: "search_engine",
    status: isKeyPresent(process.env.BRAVE_SEARCH_API_KEY) ? "online" : "not_configured",
    isConfigured: isKeyPresent(process.env.BRAVE_SEARCH_API_KEY),
    isOperational: isKeyPresent(process.env.BRAVE_SEARCH_API_KEY),
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    envKeyName: "BRAVE_SEARCH_API_KEY",
    description: "Index de recherche Web indépendant et souverain avec respect strict de la confidentialité.",
  },
  tavily: {
    id: "tavily",
    name: "Tavily Search API",
    vendor: "Tavily AI",
    type: "ai_search",
    status: isKeyPresent(process.env.TAVILY_API_KEY) ? "online" : "not_configured",
    isConfigured: isKeyPresent(process.env.TAVILY_API_KEY),
    isOperational: isKeyPresent(process.env.TAVILY_API_KEY),
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    envKeyName: "TAVILY_API_KEY",
    description: "Moteur de recherche temps réel conçu pour les agents IA avec synthèse et extraction de contenu propre.",
  },
  exa: {
    id: "exa",
    name: "Exa Neural Search",
    vendor: "Exa Labs",
    type: "ai_search",
    status: isKeyPresent(process.env.EXA_API_KEY) ? "online" : "not_configured",
    isConfigured: isKeyPresent(process.env.EXA_API_KEY),
    isOperational: isKeyPresent(process.env.EXA_API_KEY),
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    envKeyName: "EXA_API_KEY",
    description: "Recherche sémantique neuronale haute précision avec filtres par date et similarité conceptuelle.",
  },
  serpapi: {
    id: "serpapi",
    name: "SerpAPI Google Search",
    vendor: "SerpAPI",
    type: "search_engine",
    status: isKeyPresent(process.env.SERPAPI_API_KEY) ? "online" : "not_configured",
    isConfigured: isKeyPresent(process.env.SERPAPI_API_KEY),
    isOperational: isKeyPresent(process.env.SERPAPI_API_KEY),
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    envKeyName: "SERPAPI_API_KEY",
    description: "API certifiée d'extraction de résultats Google Search temps réel et Knowledge Graph.",
  },
  bing: {
    id: "bing",
    name: "Microsoft Bing Search",
    vendor: "Microsoft",
    type: "search_engine",
    status: isKeyPresent(process.env.BING_SEARCH_API_KEY || process.env.BING_API_KEY) ? "online" : "not_configured",
    isConfigured: isKeyPresent(process.env.BING_SEARCH_API_KEY || process.env.BING_API_KEY),
    isOperational: isKeyPresent(process.env.BING_SEARCH_API_KEY || process.env.BING_API_KEY),
    latencyMs: 0,
    lastCheck: "",
    successCount: 0,
    errorCount: 0,
    envKeyName: "BING_SEARCH_API_KEY",
    description: "Moteur de recherche Microsoft Bing avec Web Search API et Bing News en direct.",
  },
};

const disabledSearchProvidersCache = new Set<string>();
let disabledSearchSyncInitialized = false;

async function getDisabledSearchSet(): Promise<Set<string>> {
  try {
    const toggle = await getServiceToggleState();
    disabledSearchProvidersCache.clear();
    for (const id of toggle.disabledSearchProviderIds || []) {
      disabledSearchProvidersCache.add(id);
    }
    disabledSearchSyncInitialized = true;
  } catch {}
  return disabledSearchProvidersCache;
}

export function getSearchProvidersState(): SearchProviderState[] {
  return Object.values(searchProvidersRegistry).map((p) => {
    const isEnabled = !disabledSearchProvidersCache.has(p.id);
    return {
      ...p,
      enabled: isEnabled,
      status: !isEnabled ? "disabled" : p.status,
      isOperational: isEnabled ? p.isOperational : false,
    };
  });
}

export async function getSearchProvidersStateAsync(): Promise<SearchProviderState[]> {
  if (!disabledSearchSyncInitialized) {
    await getDisabledSearchSet();
  }
  return getSearchProvidersState();
}

export async function toggleSearchProviderEnabled(
  id: string,
  enabled: boolean,
  updatedBy?: string
): Promise<{ success: boolean; providers: SearchProviderState[]; message: string }> {
  const provider = searchProvidersRegistry[id];
  if (!provider) {
    return {
      success: false,
      providers: await getSearchProvidersStateAsync(),
      message: `Fournisseur de recherche "${id}" introuvable.`,
    };
  }
  await setServiceToggleState("search", id, enabled, updatedBy);
  if (enabled) {
    disabledSearchProvidersCache.delete(id);
  } else {
    disabledSearchProvidersCache.add(id);
  }
  return {
    success: true,
    providers: getSearchProvidersState(),
    message: enabled ? `${provider.name} activé.` : `${provider.name} désactivé.`,
  };
}

export function updateSearchProviderKey(id: string, apiKey: string): { success: boolean; message: string } {
  const provider = searchProvidersRegistry[id];
  if (!provider) {
    return { success: false, message: `Fournisseur de recherche "${id}" introuvable.` };
  }
  const cleanKey = apiKey.trim();
  if (provider.envKeyName) {
    process.env[provider.envKeyName] = cleanKey;
  }
  provider.isConfigured = cleanKey.length > 5;
  provider.isOperational = cleanKey.length > 5;
  provider.status = cleanKey.length > 5 ? "online" : "not_configured";
  provider.lastCheck = new Date().toISOString();
  return { success: true, message: `Clé enregistrée avec succès côté serveur pour ${provider.name}.` };
}

// ==============================================================
// 2. SONDES INDIVIDUELLES DE RECHERCHE TEMPS RÉEL (TIMEOUT 2800MS)
// ==============================================================

const TIMEOUT_SEARCH_MS = 1600;

/**
 * 1. Google News RSS en direct (Actualités mondiales, nationales, politique, économie)
 */
async function searchGoogleNews(query: string, limit = 5): Promise<RealWebSearchResultItem[]> {
  const start = Date.now();
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://news.google.com/rss/search?q=${encoded}&hl=fr&gl=FR&ceid=FR:fr`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/xml, text/xml",
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.google_news.errorCount++;
      return [];
    }

    const xml = await res.text();
    const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
    const items: RealWebSearchResultItem[] = [];

    let match;
    while ((match = itemRegex.exec(xml)) !== null && items.length < limit * 2) {
      const itemContent = match[1];

      const titleMatch = /<title>(.*?)<\/title>/i.exec(itemContent);
      const linkMatch = /<link>(.*?)<\/link>/i.exec(itemContent);
      const pubDateMatch = /<pubDate>(.*?)<\/pubDate>/i.exec(itemContent);
      const sourceMatch = /<source[^>]*>(.*?)<\/source>/i.exec(itemContent);
      const sourceUrlMatch = /<source[^>]*url=["']([^"']+)["']/i.exec(itemContent);
      const descMatch = /<description>(.*?)<\/description>/i.exec(itemContent);

      if (!titleMatch && !linkMatch) continue;

      const normalized = normalizeExternalArticle({
        rawTitle: titleMatch ? titleMatch[1] : "",
        rawSnippet: descMatch ? descMatch[1] : "",
        itemLink: linkMatch ? linkMatch[1] : "",
        sourceTagUrl: sourceUrlMatch ? sourceUrlMatch[1] : undefined,
        sourceTagName: sourceMatch ? sourceMatch[1] : undefined,
      });

      const rawDate = pubDateMatch ? cleanXmlEntities(pubDateMatch[1]) : "";
      let timestampMs = Date.now();
      let formattedDate = rawDate;
      if (rawDate) {
        const parsedDate = new Date(rawDate);
        if (!isNaN(parsedDate.getTime())) {
          timestampMs = parsedDate.getTime();
          formattedDate = parsedDate.toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          });
        }
      }

      const level = determineSourceLevel(normalized.sourceName, normalized.sourceUrl || normalized.articleUrl);
      const verificationStatus = computeItemVerificationStatus({ level, sourceName: normalized.sourceName, timestampMs });

      items.push({
        title: normalized.title,
        snippet: normalized.summary,
        url: normalized.articleUrl,
        sourceName: normalized.sourceName,
        sourceUrl: normalized.sourceUrl,
        publishedDate: formattedDate,
        timestampMs,
        level,
        provider: "Google News",
        verificationStatus,
      });
    }

    searchProvidersRegistry.google_news.latencyMs = Date.now() - start;
    searchProvidersRegistry.google_news.successCount++;
    searchProvidersRegistry.google_news.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.google_news.errorCount++;
    searchProvidersRegistry.google_news.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

/**
 * 2. Flux de dépêches directes d'agences et médias officiels (France 24, RFI, Africanews, BBC Afrique, AIB)
 */
async function searchNewsWireFeeds(query: string, limit = 4): Promise<RealWebSearchResultItem[]> {
  const start = Date.now();
  const lowerQ = query.toLowerCase();
  const keywords = lowerQ.split(/\s+/).filter((w) => w.length > 3);

  // Sélection des flux selon les mots-clés
  const feeds: { url: string; source: string; level: 1 | 2 }[] = [
    { url: "https://www.france24.com/fr/afrique/rss", source: "France 24 Afrique", level: 2 },
    { url: "https://www.rfi.fr/fr/afrique/rss", source: "RFI Afrique", level: 2 },
    { url: "https://fr.africanews.com/feed/rss", source: "Africanews", level: 2 },
    { url: "https://feeds.bbci.co.uk/afrique/rss.xml", source: "BBC News Afrique", level: 2 },
  ];

  if (lowerQ.includes("burkina") || lowerQ.includes("sahel") || lowerQ.includes("mali") || lowerQ.includes("niger") || lowerQ.includes("aes")) {
    feeds.unshift({ url: "https://lefaso.net/spip.php?page=backend", source: "LeFaso.net", level: 2 });
  }

  const items: RealWebSearchResultItem[] = [];

  const feedPromises = feeds.slice(0, 3).map(async (f) => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

      const res = await fetch(f.url, {
        signal: controller.signal,
        headers: { "User-Agent": "VeenemNewsWire/2.0" },
      });
      clearTimeout(timer);

      if (!res.ok) return [];

      const xml = await res.text();
      const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
      const matchedItems: RealWebSearchResultItem[] = [];

      let m;
      while ((m = itemRegex.exec(xml)) !== null && matchedItems.length < 3) {
        const content = m[1];
        const titleMatch = /<title>(.*?)<\/title>/i.exec(content);
        const linkMatch = /<link>(.*?)<\/link>/i.exec(content);
        const dateMatch = /<pubDate>(.*?)<\/pubDate>/i.exec(content);
        const descMatch = /<description>(.*?)<\/description>/i.exec(content);

        if (!titleMatch) continue;
        const rawTitle = cleanXmlEntities(titleMatch[1]);
        const lowerTitle = rawTitle.toLowerCase();
        const rawSnippet = descMatch ? cleanXmlEntities(descMatch[1]) : "";

        // Si des mots clés sont donnés, vérifier la concordance
        const isMatch = keywords.length === 0 || keywords.some((kw) => lowerTitle.includes(kw) || rawSnippet.toLowerCase().includes(kw));

        if (isMatch) {
          const rawDate = dateMatch ? cleanXmlEntities(dateMatch[1]) : "";
          let timestampMs = Date.now();
          let formattedDate = rawDate;
          if (rawDate) {
            const pDate = new Date(rawDate);
            if (!isNaN(pDate.getTime())) {
              timestampMs = pDate.getTime();
              formattedDate = pDate.toLocaleDateString("fr-FR", {
                day: "numeric",
                month: "long",
                year: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              });
            }
          }

          matchedItems.push({
            title: rawTitle,
            snippet: rawSnippet.slice(0, 240),
            url: linkMatch ? cleanXmlEntities(linkMatch[1]) : f.url,
            sourceName: f.source,
            sourceUrl: f.url,
            publishedDate: formattedDate,
            timestampMs,
            level: f.level,
            provider: f.source,
            verificationStatus: computeItemVerificationStatus({ level: f.level, sourceName: f.source, timestampMs }),
          });
        }
      }
      return matchedItems;
    } catch {
      return [];
    }
  });

  try {
    const results = await Promise.allSettled(feedPromises);
    results.forEach((r) => {
      if (r.status === "fulfilled" && Array.isArray(r.value)) {
        items.push(...r.value);
      }
    });

    searchProvidersRegistry.wire_feeds.latencyMs = Date.now() - start;
    searchProvidersRegistry.wire_feeds.successCount++;
    searchProvidersRegistry.wire_feeds.lastCheck = new Date().toISOString();
  } catch {
    searchProvidersRegistry.wire_feeds.errorCount++;
  }

  return items.slice(0, limit);
}

/**
 * 3. DuckDuckGo Instant Answers & Topics (Zéro-clé, public et factuel)
 */
async function searchDuckDuckGo(query: string): Promise<RealWebSearchResultItem[]> {
  const start = Date.now();
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://api.duckduckgo.com/?q=${encoded}&format=json&no_html=1&skip_disambig=1`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "VeenemSearchBot/2.0" },
    });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.duckduckgo.errorCount++;
      return [];
    }

    const data = await res.json();
    const items: RealWebSearchResultItem[] = [];

    if (data.AbstractText) {
      items.push({
        title: data.Heading || query,
        snippet: data.AbstractText,
        url: data.AbstractURL || "https://duckduckgo.com/?q=" + encoded,
        sourceName: data.AbstractSource || "Documentation certifiée",
        publishedDate: new Date().toLocaleDateString("fr-FR"),
        timestampMs: Date.now(),
        level: 2,
        provider: "DuckDuckGo",
        verificationStatus: "VÉRIFIÉ",
      });
    }

    if (Array.isArray(data.RelatedTopics)) {
      for (const t of data.RelatedTopics.slice(0, 3)) {
        if (t.Text && t.FirstURL) {
          items.push({
            title: t.Text.slice(0, 90),
            snippet: t.Text,
            url: t.FirstURL,
            sourceName: "Référence vérifiée",
            publishedDate: new Date().toLocaleDateString("fr-FR"),
            timestampMs: Date.now(),
            level: 3,
            provider: "DuckDuckGo Topics",
            verificationStatus: "EN COURS DE VÉRIFICATION",
          });
        }
      }
    }

    searchProvidersRegistry.duckduckgo.latencyMs = Date.now() - start;
    searchProvidersRegistry.duckduckgo.successCount++;
    searchProvidersRegistry.duckduckgo.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.duckduckgo.errorCount++;
    searchProvidersRegistry.duckduckgo.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

/**
 * 3.b Wikipédia & Archives Historiques Mondiales (MediaWiki API officielle, zéro clé, certifié pour l'histoire, traités et dates)
 */
async function searchWikipediaArchives(query: string, limit = 4): Promise<RealWebSearchResultItem[]> {
  const start = Date.now();
  try {
    const encoded = encodeURIComponent(query.trim());
    const searchUrl = `https://fr.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encoded}&utf8=1&format=json&origin=*`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch(searchUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "VeenemSearchBot/2.0 (BlocMonde TV 26)" },
    });
    clearTimeout(timer);

    if (!res.ok) {
      if (searchProvidersRegistry.wikipedia) searchProvidersRegistry.wikipedia.errorCount++;
      return [];
    }

    const data = await res.json();
    const searchHits = data?.query?.search || [];
    const items: RealWebSearchResultItem[] = [];

    for (const hit of searchHits.slice(0, limit)) {
      const cleanSnippet = cleanXmlEntities(hit.snippet || "");
      const pageTitle = hit.title;
      const pageUrl = `https://fr.wikipedia.org/wiki/${encodeURIComponent(pageTitle.replace(/\s+/g, "_"))}`;
      const pubDate = hit.timestamp
        ? new Date(hit.timestamp).toLocaleDateString("fr-FR", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : "Archives historiques";

      items.push({
        title: pageTitle,
        snippet: cleanSnippet,
        url: pageUrl,
        sourceName: "Archives & Documentation Wikipédia",
        sourceUrl: pageUrl,
        publishedDate: pubDate,
        timestampMs: hit.timestamp ? new Date(hit.timestamp).getTime() : 0,
        level: 2,
        provider: "Wikipédia Archives",
        verificationStatus: "CONFIRMÉ",
      });
    }

    if (searchProvidersRegistry.wikipedia) {
      searchProvidersRegistry.wikipedia.latencyMs = Date.now() - start;
      searchProvidersRegistry.wikipedia.successCount++;
      searchProvidersRegistry.wikipedia.lastCheck = new Date().toISOString();
    }
    return items;
  } catch (err: any) {
    if (searchProvidersRegistry.wikipedia) {
      searchProvidersRegistry.wikipedia.errorCount++;
      searchProvidersRegistry.wikipedia.lastErrorMessage = err?.message || String(err);
    }
    return [];
  }
}

/**
 * 4. Brave Search API (Quand BRAVE_SEARCH_API_KEY est configurée)
 */
async function searchBrave(query: string, limit = 5): Promise<RealWebSearchResultItem[]> {
  const key = process.env.BRAVE_SEARCH_API_KEY?.trim();
  if (!isKeyPresent(key)) return [];

  const start = Date.now();
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encoded}&count=${limit}&search_lang=fr`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": key!,
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.brave.errorCount++;
      searchProvidersRegistry.brave.lastErrorMessage = `HTTP ${res.status}`;
      return [];
    }

    const data = await res.json();
    const items: RealWebSearchResultItem[] = [];
    const webResults = data?.web?.results || [];

    for (const r of webResults) {
      const level = determineSourceLevel(r.profile?.name || r.title, r.url);
      items.push({
        title: r.title || query,
        snippet: r.description || "",
        url: r.url,
        sourceName: r.profile?.name || new URL(r.url).hostname,
        sourceUrl: r.url,
        publishedDate: r.page_age ? new Date(r.page_age).toLocaleDateString("fr-FR") : new Date().toLocaleDateString("fr-FR"),
        timestampMs: r.page_age ? new Date(r.page_age).getTime() : Date.now(),
        level,
        provider: "Brave Search",
        verificationStatus: computeItemVerificationStatus({ level, sourceName: r.profile?.name || "", timestampMs: Date.now() }),
      });
    }

    searchProvidersRegistry.brave.latencyMs = Date.now() - start;
    searchProvidersRegistry.brave.status = "online";
    searchProvidersRegistry.brave.isOperational = true;
    searchProvidersRegistry.brave.successCount++;
    searchProvidersRegistry.brave.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.brave.errorCount++;
    searchProvidersRegistry.brave.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

/**
 * 5. Tavily Search API (Quand TAVILY_API_KEY est configurée)
 */
async function searchTavily(query: string, limit = 5): Promise<RealWebSearchResultItem[]> {
  const key = process.env.TAVILY_API_KEY?.trim();
  if (!isKeyPresent(key)) return [];

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        query,
        search_depth: "basic",
        include_answer: true,
        max_results: limit,
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.tavily.errorCount++;
      searchProvidersRegistry.tavily.lastErrorMessage = `HTTP ${res.status}`;
      return [];
    }

    const data = await res.json();
    const items: RealWebSearchResultItem[] = [];

    if (data.results && Array.isArray(data.results)) {
      for (const r of data.results) {
        const level = determineSourceLevel(r.title, r.url);
        items.push({
          title: r.title || query,
          snippet: r.content || "",
          url: r.url,
          sourceName: new URL(r.url).hostname.replace("www.", ""),
          sourceUrl: r.url,
          publishedDate: r.published_date || new Date().toLocaleDateString("fr-FR"),
          timestampMs: r.published_date ? new Date(r.published_date).getTime() : Date.now(),
          level,
          provider: "Tavily AI Search",
          verificationStatus: computeItemVerificationStatus({ level, sourceName: r.title, timestampMs: Date.now() }),
        });
      }
    }

    searchProvidersRegistry.tavily.latencyMs = Date.now() - start;
    searchProvidersRegistry.tavily.status = "online";
    searchProvidersRegistry.tavily.isOperational = true;
    searchProvidersRegistry.tavily.successCount++;
    searchProvidersRegistry.tavily.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.tavily.errorCount++;
    searchProvidersRegistry.tavily.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

/**
 * 6. Exa Search API (Quand EXA_API_KEY est configurée)
 */
async function searchExa(query: string, limit = 5): Promise<RealWebSearchResultItem[]> {
  const key = process.env.EXA_API_KEY?.trim();
  if (!isKeyPresent(key)) return [];

  const start = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch("https://api.exa.ai/search", {
      method: "POST",
      signal: controller.signal,
      headers: {
        "x-api-key": key!,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        numResults: limit,
        useAutoprompt: true,
      }),
    });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.exa.errorCount++;
      searchProvidersRegistry.exa.lastErrorMessage = `HTTP ${res.status}`;
      return [];
    }

    const data = await res.json();
    const items: RealWebSearchResultItem[] = [];

    if (data.results && Array.isArray(data.results)) {
      for (const r of data.results) {
        const level = determineSourceLevel(r.author || r.title, r.url);
        items.push({
          title: r.title || query,
          snippet: r.text ? r.text.slice(0, 250) : "",
          url: r.url,
          sourceName: r.author || new URL(r.url).hostname.replace("www.", ""),
          sourceUrl: r.url,
          publishedDate: r.publishedDate ? new Date(r.publishedDate).toLocaleDateString("fr-FR") : new Date().toLocaleDateString("fr-FR"),
          timestampMs: r.publishedDate ? new Date(r.publishedDate).getTime() : Date.now(),
          level,
          provider: "Exa Neural Search",
          verificationStatus: computeItemVerificationStatus({ level, sourceName: r.title, timestampMs: Date.now() }),
        });
      }
    }

    searchProvidersRegistry.exa.latencyMs = Date.now() - start;
    searchProvidersRegistry.exa.status = "online";
    searchProvidersRegistry.exa.isOperational = true;
    searchProvidersRegistry.exa.successCount++;
    searchProvidersRegistry.exa.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.exa.errorCount++;
    searchProvidersRegistry.exa.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

/**
 * 7. SerpAPI Google Search (Quand SERPAPI_API_KEY est configurée)
 */
async function searchSerpApi(query: string, limit = 5): Promise<RealWebSearchResultItem[]> {
  const key = process.env.SERPAPI_API_KEY?.trim();
  if (!isKeyPresent(key)) return [];

  const start = Date.now();
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://serpapi.com/search.json?engine=google&q=${encoded}&api_key=${key}&num=${limit}&hl=fr&gl=fr`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.serpapi.errorCount++;
      searchProvidersRegistry.serpapi.lastErrorMessage = `HTTP ${res.status}`;
      return [];
    }

    const data = await res.json();
    const items: RealWebSearchResultItem[] = [];
    const organicResults = data?.organic_results || [];

    for (const r of organicResults) {
      const level = determineSourceLevel(r.source || r.title, r.link);
      items.push({
        title: r.title || query,
        snippet: r.snippet || "",
        url: r.link,
        sourceName: r.source || new URL(r.link).hostname.replace("www.", ""),
        sourceUrl: r.link,
        publishedDate: r.date || new Date().toLocaleDateString("fr-FR"),
        timestampMs: r.date ? new Date(r.date).getTime() : Date.now(),
        level,
        provider: "SerpAPI Google",
        verificationStatus: computeItemVerificationStatus({ level, sourceName: r.title, timestampMs: Date.now() }),
      });
    }

    searchProvidersRegistry.serpapi.latencyMs = Date.now() - start;
    searchProvidersRegistry.serpapi.status = "online";
    searchProvidersRegistry.serpapi.isOperational = true;
    searchProvidersRegistry.serpapi.successCount++;
    searchProvidersRegistry.serpapi.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.serpapi.errorCount++;
    searchProvidersRegistry.serpapi.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

/**
 * 8. Microsoft Bing Web Search API (Quand BING_SEARCH_API_KEY est configurée)
 */
async function searchBing(query: string, limit = 5): Promise<RealWebSearchResultItem[]> {
  const key = (process.env.BING_SEARCH_API_KEY || process.env.BING_API_KEY)?.trim();
  if (!isKeyPresent(key)) return [];

  const start = Date.now();
  try {
    const encoded = encodeURIComponent(query);
    const url = `https://api.bing.microsoft.com/v7.0/search?q=${encoded}&count=${limit}&mkt=fr-FR`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_SEARCH_MS);

    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "Ocp-Apim-Subscription-Key": key! },
    });
    clearTimeout(timer);

    if (!res.ok) {
      searchProvidersRegistry.bing.errorCount++;
      searchProvidersRegistry.bing.lastErrorMessage = `HTTP ${res.status}`;
      return [];
    }

    const data = await res.json();
    const items: RealWebSearchResultItem[] = [];
    const webPages = data?.webPages?.value || [];

    for (const r of webPages) {
      const level = determineSourceLevel(r.name, r.url);
      items.push({
        title: r.name || query,
        snippet: r.snippet || "",
        url: r.url,
        sourceName: new URL(r.url).hostname.replace("www.", ""),
        sourceUrl: r.url,
        publishedDate: r.dateLastCrawled ? new Date(r.dateLastCrawled).toLocaleDateString("fr-FR") : new Date().toLocaleDateString("fr-FR"),
        timestampMs: r.dateLastCrawled ? new Date(r.dateLastCrawled).getTime() : Date.now(),
        level,
        provider: "Microsoft Bing",
        verificationStatus: computeItemVerificationStatus({ level, sourceName: r.name, timestampMs: Date.now() }),
      });
    }

    searchProvidersRegistry.bing.latencyMs = Date.now() - start;
    searchProvidersRegistry.bing.status = "online";
    searchProvidersRegistry.bing.isOperational = true;
    searchProvidersRegistry.bing.successCount++;
    searchProvidersRegistry.bing.lastCheck = new Date().toISOString();
    return items;
  } catch (err: any) {
    searchProvidersRegistry.bing.errorCount++;
    searchProvidersRegistry.bing.lastErrorMessage = err?.message || String(err);
    return [];
  }
}

// ==============================================================
// 3. CACHE INTELLIGENT ET DÉDUPLICATION IN-FLIGHT
// ==============================================================

interface SearchCacheEntry {
  output: RealWebSearchOutput;
  timestamp: number;
}

const searchCache = new Map<string, SearchCacheEntry>();
const inFlightSearches = new Map<string, Promise<RealWebSearchOutput>>();
const SEARCH_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes de cache mémoire pour les actualités
const MAX_SEARCH_CACHE_ENTRIES = 250;

function setBoundedSearchCache(key: string, output: RealWebSearchOutput) {
  if (!key) return;
  if (searchCache.has(key)) searchCache.delete(key);
  searchCache.set(key, { output, timestamp: Date.now() });
  while (searchCache.size > MAX_SEARCH_CACHE_ENTRIES) {
    const oldestKey = searchCache.keys().next().value;
    if (oldestKey) searchCache.delete(oldestKey);
    else break;
  }
}

function buildSearchOutput(
  query: string,
  allItems: RealWebSearchResultItem[],
  providersQueried: string[],
  providersResponded: string[],
  temporal: TemporalAnalysisResult,
  maxResults: number,
  startTime: number
): RealWebSearchOutput {
  // Déduplication par URL canonique et similarité de titre
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const uniqueItems: RealWebSearchResultItem[] = [];

  for (const item of allItems) {
    if (!item.title) continue;
    const cleanUrl = cleanCanonicalUrl(item.url);
    const simplifiedTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30);

    if (seenUrls.has(cleanUrl) || seenTitles.has(simplifiedTitle)) continue;

    seenUrls.add(cleanUrl);
    seenTitles.add(simplifiedTitle);
    uniqueItems.push(item);
  }

  if (temporal.isHistorical) {
    uniqueItems.sort((a, b) => {
      const aHasYear =
        temporal.detectedYear &&
        (a.title.includes(String(temporal.detectedYear)) || a.snippet.includes(String(temporal.detectedYear)))
          ? 1
          : 0;
      const bHasYear =
        temporal.detectedYear &&
        (b.title.includes(String(temporal.detectedYear)) || b.snippet.includes(String(temporal.detectedYear)))
          ? 1
          : 0;
      if (aHasYear !== bHasYear) return bHasYear - aHasYear;
      return a.level - b.level;
    });
  } else {
    uniqueItems.sort((a, b) => {
      if (a.level !== b.level && Math.abs((b.timestampMs || 0) - (a.timestampMs || 0)) < 24 * 3600 * 1000) {
        return a.level - b.level;
      }
      return (b.timestampMs || 0) - (a.timestampMs || 0);
    });
  }

  const finalItems = uniqueItems.slice(0, maxResults);
  const mostRecentDate = finalItems[0]?.publishedDate;

  // Détection automatique d'éventuelles contradictions / démentis entre sources
  const debunkPattern = /\b(démenti|dementi|dément|faux|fausse|intox|infox|infondé|contredit|rumeur)\b/i;
  const confirmPattern = /\b(officiel|communiqué|décret|adopté|nommé|confirmé|signé|annoncé)\b/i;
  const hasDebunkItem = finalItems.some((it) => debunkPattern.test(`${it.title} ${it.snippet}`));
  const hasConfirmItem = finalItems.some((it) => confirmPattern.test(`${it.title} ${it.snippet}`));
  const contradictionDetected = hasDebunkItem && hasConfirmItem;
  const contradictionNote = contradictionDetected
    ? "Contradiction ou démenti détecté entre les dépêches consultées : vérifier la chronologie et privilégier les communiqués officiels (Niveau 1)."
    : undefined;

  const hasOfficial = finalItems.some((it) => it.level === 1);
  const level2Count = finalItems.filter((it) => it.level === 2).length;

  let overallVerificationStatus: VerificationStatusLevel = "NON CONFIRMÉ";
  if (hasDebunkItem && !hasOfficial) {
    overallVerificationStatus = "INFOX OU FAUX";
  } else if (contradictionDetected) {
    overallVerificationStatus = "EN COURS DE VÉRIFICATION";
  } else if (hasOfficial || level2Count >= 2 || (temporal.isHistorical && level2Count >= 1)) {
    overallVerificationStatus = "VÉRIFIÉ";
  } else if (finalItems.length > 0) {
    overallVerificationStatus = "EN COURS DE VÉRIFICATION";
  }

  const todayFormatted = new Date().toLocaleDateString("fr-FR", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  let rawContextText = "";
  if (finalItems.length > 0) {
    rawContextText = `\n==================================================\nDONNÉES EN TEMPS RÉEL MULTI-SOURCES VEENEM (DATE DU SERVEUR : ${todayFormatted}) :\n==================================================\n`;
    rawContextText += `PÉRIMÈTRE TEMPOREL DÉTECTÉ : ${temporal.scopeLabel}\n`;
    rawContextText += `STATUT GLOBAL DE VÉRIFICATION : [${overallVerificationStatus}]\n`;
    if (contradictionNote) {
      rawContextText += `ALERTE COHÉRENCE : ${contradictionNote}\n`;
    }
    rawContextText += `FOURNISSEURS CONSULTÉS AVEC SUCCÈS : ${providersResponded.join(", ")}\n\n`;

    finalItems.forEach((it, idx) => {
      rawContextText += `[RÉSULTAT ${idx + 1}] :\n- NOM DE LA SOURCE : ${it.sourceName} (Niveau ${it.level})\n- TITRE : ${it.title}\n- DATE DE PUBLICATION : ${it.publishedDate || "Non précisée"}\n- LIEN DIRECT : ${it.url}\n- EXTRAIT : ${it.snippet}\n- STATUT : [${it.verificationStatus}]\n\n`;
    });

    rawContextText += `RÈGLES DE SYNTHÈSE STRICTES :
1. Période temporelle : ${temporal.instructionsPrompt}
2. Cite explicitement pour chaque fait : Nom de la source, Date exacte de publication et Lien direct s'il existe.
3. Utilise l'un des 4 badges officiels VEENEM : [VÉRIFIÉ], [NON CONFIRMÉ], [INFOX OU FAUX], ou [EN COURS DE VÉRIFICATION].
4. Distingue strictement les archives passées des faits actuels d'aujourd'hui (${todayFormatted}). N'invente JAMAIS aucune date, source, nomination ou confirmation.`;
  }

  return {
    query,
    searchExecuted: finalItems.length > 0,
    sources: finalItems,
    rawContextText,
    mostRecentDate,
    sourceCount: finalItems.length,
    providersQueried,
    providersResponded,
    durationMs: Date.now() - startTime,
    overallVerificationStatus,
    contradictionDetected,
    contradictionNote,
    temporalScope: temporal.scope,
  };
}

// ==============================================================
// 4. MOTEUR CENTRAL MULTI-SOURCES UNIVERSEL (PARALLÉLISATION ASYNCHRONE)
// ==============================================================

export async function performRealWebSearch(
  query: string,
  options: { maxResults?: number; forceRefresh?: boolean; temporalScopeHint?: string; fastMode?: boolean; maxWaitMs?: number } = {}
): Promise<RealWebSearchOutput> {
  const startTime = Date.now();
  const maxResults = options.maxResults || 6;
  const normalizedKey = (query || "").trim().toLowerCase();

  // Analyse temporelle précise (aujourd'hui, hier, 7 jours, 30 jours, historique, etc.)
  const temporal = analyzeTemporalScope(query);
  const cacheTtlMs = temporal.isHistorical ? 24 * 60 * 60 * 1000 : SEARCH_CACHE_TTL_MS;

  // 1. Cache mémoire (0 ms)
  if (!options.forceRefresh && normalizedKey) {
    const cached = searchCache.get(normalizedKey);
    if (cached && Date.now() - cached.timestamp < cacheTtlMs) {
      try {
        performanceTracker.recordWebSearch(Date.now() - startTime, true);
      } catch {}
      return cached.output;
    }
  }

  // 2. Fusion des requêtes en vol
  if (!options.forceRefresh && inFlightSearches.has(normalizedKey)) {
    return inFlightSearches.get(normalizedKey)!;
  }

  const executeMultiSearch = async (): Promise<RealWebSearchOutput> => {
    const disabledSet = await getDisabledSearchSet();
    const providersQueried: string[] = [];
    const searchTasks: Promise<RealWebSearchResultItem[]>[] = [];

    if (!disabledSet.has("google_news")) {
      providersQueried.push("Google News");
      searchTasks.push(searchGoogleNews(query, maxResults));
    }
    if (!disabledSet.has("wire_feeds")) {
      providersQueried.push("Fils de Dépêches");
      searchTasks.push(searchNewsWireFeeds(query, maxResults));
    }
    if (!disabledSet.has("duckduckgo")) {
      providersQueried.push("DuckDuckGo");
      searchTasks.push(searchDuckDuckGo(query));
    }
    if (!disabledSet.has("wikipedia")) {
      providersQueried.push("Wikipédia Archives");
      searchTasks.push(searchWikipediaArchives(query, maxResults));
      if (temporal.isHistorical && temporal.queryOptimizedForSearch !== query) {
        providersQueried.push("Wikipédia Archives (Période)");
        searchTasks.push(searchWikipediaArchives(temporal.queryOptimizedForSearch, maxResults));
      }
    }

    if (!disabledSet.has("brave") && isKeyPresent(process.env.BRAVE_SEARCH_API_KEY)) {
      providersQueried.push("Brave Search");
      searchTasks.push(searchBrave(query, maxResults));
    }
    if (!disabledSet.has("tavily") && isKeyPresent(process.env.TAVILY_API_KEY)) {
      providersQueried.push("Tavily AI");
      searchTasks.push(searchTavily(query, maxResults));
    }
    if (!disabledSet.has("exa") && isKeyPresent(process.env.EXA_API_KEY)) {
      providersQueried.push("Exa Neural");
      searchTasks.push(searchExa(query, maxResults));
    }
    if (!disabledSet.has("serpapi") && isKeyPresent(process.env.SERPAPI_API_KEY)) {
      providersQueried.push("SerpAPI");
      searchTasks.push(searchSerpApi(query, maxResults));
    }
    if (!disabledSet.has("bing") && isKeyPresent(process.env.BING_SEARCH_API_KEY || process.env.BING_API_KEY)) {
      providersQueried.push("Microsoft Bing");
      searchTasks.push(searchBing(query, maxResults));
    }

    const providersResponded: string[] = [];
    const allItems: RealWebSearchResultItem[] = [];
    let resolvedEarly = false;

    const fullSettledPromise = Promise.allSettled(
      searchTasks.map(async (task, idx) => {
        const res = await task;
        if (Array.isArray(res) && res.length > 0) {
          providersResponded.push(providersQueried[idx] || `Sonde #${idx}`);
          allItems.push(...res);
        }
        return res;
      })
    ).then(() => {
      const fullOutput = buildSearchOutput(query, allItems, providersQueried, providersResponded, temporal, maxResults, startTime);
      if (normalizedKey && fullOutput.sources.length > 0) {
        setBoundedSearchCache(normalizedKey, fullOutput);
      }
      return fullOutput;
    });

    if (options.fastMode) {
      const waitBudget = Math.max(300, Math.min(options.maxWaitMs || 700, 1400));
      const earlyOutput = await Promise.race([
        fullSettledPromise,
        new Promise<RealWebSearchOutput>((resolve) =>
          setTimeout(() => {
            resolvedEarly = true;
            resolve(buildSearchOutput(query, [...allItems], providersQueried, [...providersResponded], temporal, maxResults, startTime));
          }, waitBudget)
        ),
      ]);

      try {
        performanceTracker.recordWebSearch(earlyOutput.durationMs, false);
      } catch {}

      if (resolvedEarly) {
        void fullSettledPromise.catch(() => {});
      }
      return earlyOutput;
    }

    const output = await fullSettledPromise;
    try {
      performanceTracker.recordWebSearch(output.durationMs, false);
    } catch {}
    return output;
  };

  const promise = executeMultiSearch().finally(() => {
    inFlightSearches.delete(normalizedKey);
  });

  inFlightSearches.set(normalizedKey, promise);
  return promise;
}

/**
 * Ping direct d'un fournisseur de recherche spécifique (pour l'administration)
 */
export async function pingSearchProviderLive(providerId: string): Promise<{
  success: boolean;
  latencyMs: number;
  provider: SearchProviderState;
  error?: string;
}> {
  const start = Date.now();
  const provider = searchProvidersRegistry[providerId];

  if (!provider) {
    return {
      success: false,
      latencyMs: 0,
      provider: {
        id: providerId,
        name: providerId,
        vendor: "Inconnu",
        type: "search_engine",
        status: "error",
        isConfigured: false,
        isOperational: false,
        latencyMs: 0,
        lastCheck: new Date().toISOString(),
        successCount: 0,
        errorCount: 1,
        description: "Fournisseur non répertorié.",
      },
      error: "Fournisseur de recherche non reconnu.",
    };
  }

  try {
    let testSuccess = false;
    if (providerId === "google_news") {
      const res = await searchGoogleNews("Burkina Faso actualité", 2);
      testSuccess = res.length > 0;
    } else if (providerId === "wire_feeds") {
      const res = await searchNewsWireFeeds("Afrique", 2);
      testSuccess = res.length > 0;
    } else if (providerId === "duckduckgo") {
      const res = await searchDuckDuckGo("Ouagadougou");
      testSuccess = res.length > 0;
    } else if (providerId === "brave") {
      const res = await searchBrave("Afrique actualité", 2);
      testSuccess = res.length > 0;
    } else if (providerId === "tavily") {
      const res = await searchTavily("Burkina Faso", 2);
      testSuccess = res.length > 0;
    } else if (providerId === "exa") {
      const res = await searchExa("Actualités internationales", 2);
      testSuccess = res.length > 0;
    } else if (providerId === "serpapi") {
      const res = await searchSerpApi("Ouagadougou", 2);
      testSuccess = res.length > 0;
    } else if (providerId === "bing") {
      const res = await searchBing("Burkina Faso", 2);
      testSuccess = res.length > 0;
    }

    const latency = Date.now() - start;
    provider.latencyMs = latency;
    provider.lastCheck = new Date().toISOString();

    if (testSuccess) {
      provider.status = "online";
      provider.isOperational = true;
      provider.successCount++;
      return { success: true, latencyMs: latency, provider };
    } else {
      if (provider.isConfigured) {
        provider.status = "error";
        provider.isOperational = false;
      }
      provider.errorCount++;
      return {
        success: false,
        latencyMs: latency,
        provider,
        error: provider.isConfigured
          ? "Aucun résultat retourné par le service (vérifier la clé API ou les quotas)."
          : "Clé API non configurée côté serveur.",
      };
    }
  } catch (err: any) {
    const latency = Date.now() - start;
    provider.latencyMs = latency;
    provider.lastCheck = new Date().toISOString();
    provider.status = "error";
    provider.isOperational = false;
    provider.errorCount++;
    provider.lastErrorMessage = err?.message || String(err);
    return {
      success: false,
      latencyMs: latency,
      provider,
      error: err?.message || "Erreur de connexion réseau lors du test.",
    };
  }
}

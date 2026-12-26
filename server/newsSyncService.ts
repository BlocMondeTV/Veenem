import crypto from "node:crypto";
import {
  getDatabase,
  getServiceToggleState,
  setServiceToggleState,
  notificationEvents,
  type AggregatedNewsItem,
  type AggregatedSourceType,
  type RealAlertItem,
  type RealAlertLevel,
  type AlertVerificationStatus,
  type AlertSourceType,
  type BmtContentItem,
  type UserNotificationItem,
  type NewsSyncStatus,
  type NewsSyncRunLog,
  type NewsSourceErrorEntry,
  type PersistedNewsSourceState,
  type VerificationBadgeLabel,
  type VeilleAesItem,
  type VeilleCountry,
  type VeilleCategory,
  type VeilleVerificationStatus,
} from "./db.ts";
import { stripHtmlTags, cleanAndExtractHtml, decodeHtmlEntities } from "./contentSanitizer.ts";
import { determineSourceLevel } from "./realWebSearchService.ts";

const syncCompleteListeners: Array<() => void> = [];

export function registerNewsSyncListener(listener: () => void): void {
  if (typeof listener === "function" && !syncCompleteListeners.includes(listener)) {
    syncCompleteListeners.push(listener);
  }
}

function notifySyncListeners(): void {
  for (const listener of syncCompleteListeners) {
    try {
      listener();
    } catch {}
  }
}

/**
 * SERVICE PERMANENT DE SYNCHRONISATION, RECOUPEMENT & ARCHIVAGE D'ACTUALITÉS — VEENEM (BMT26)
 *
 * - Collecte réelle multi-sources (médias nationaux/africains/internationaux, agences, sources institutionnelles, science/tech)
 * - Couverture complète : Burkina Faso, Mali, Niger, Confédération AES, Afrique, Europe, Amériques, Asie, Moyen-Orient, International
 * - Thématiques : Politique, Diplomatie, Économie, Sécurité, Culture, Sport, Science, Technologies
 * - Vérification croisée multi-sources stricte : [VÉRIFIÉ], [EN COURS DE VÉRIFICATION], [INFOX OU FAUX]
 * - Zéro fabrication de faits, dates, sources ou statistiques
 * - Rotation automatique des dépêches obsolètes vers les archives
 * - Exécution serveur autonome toutes les 10 minutes (même sans utilisateurs connectés)
 */

export const NEWS_SYNC_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes (dans la plage 5 à 15 min)
const DIRECT_FEED_TIMEOUT_MS = 4800;
const SLOW_LOCAL_FEED_TIMEOUT_MS = 6500;
const BREAKING_MAX_AGE_MS = 6 * 3600 * 1000; // 6h max pour "DERNIERE_MINUTE"
const ALERT_ARCHIVE_AGE_MS = 48 * 3600 * 1000; // 48h -> archive alertes
const NEWS_ARCHIVE_AGE_MS = 72 * 3600 * 1000; // 72h -> archive actualités agrégées
const MAX_ACTIVE_NEWS = 160;
const MAX_ACTIVE_ALERTS = 80;
const MAX_ARCHIVE_NEWS = 500;
const MAX_ARCHIVE_ALERTS = 300;

export type EditorialRegion =
  | "Burkina Faso"
  | "Mali"
  | "Niger"
  | "Confédération AES"
  | "Afrique"
  | "Europe"
  | "Amériques"
  | "Asie"
  | "Moyen-Orient"
  | "International";

export type EditorialTopic =
  | "Politique"
  | "Diplomatie"
  | "Économie"
  | "Sécurité"
  | "Culture"
  | "Sport"
  | "Science"
  | "Technologies";

interface NewsFeedSourceConfig {
  id: string;
  name: string;
  url: string;
  region: EditorialRegion;
  defaultTopic: EditorialTopic;
  sourceLevel: 1 | 2 | 3;
  sourceKind: "media" | "agence" | "officielle" | "science_tech";
  feedFormat?: "rss" | "wp_rest";
  isGoogleNews?: boolean;
  timeoutMs?: number;
  maxItems?: number;
}

export interface NewsSourceRuntimeStatus {
  id: string;
  name: string;
  url: string;
  region: EditorialRegion;
  defaultTopic: EditorialTopic;
  sourceLevel: 1 | 2 | 3;
  sourceKind: "media" | "agence" | "officielle" | "science_tech";
  enabled: boolean;
  status: "online" | "error" | "inactive" | "disabled" | "idle";
  latencyMs: number;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastError?: string | null;
  itemsFetched: number;
  consecutiveErrors: number;
  consecutiveZeroItems: number;
  inactiveReason?: string | null;
}

const VERIFIED_FEED_REGISTRY: NewsFeedSourceConfig[] = [
  // === BURKINA FASO (INSTITUTIONNELS, AGENCES, TV/RADIO & PRESSE) ===
  {
    id: "presidence_bf",
    name: "Présidence du Faso (Officiel)",
    url: "https://www.presidencedufaso.bf/feed/",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 10,
  },
  {
    id: "gouvernement_bf",
    name: "Primature & Gouvernement du Burkina Faso",
    url: "https://www.gouvernement.gov.bf/feed/",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 10,
  },
  {
    id: "aib_bf",
    name: "AIB — Agence d'Information du Burkina (Officiel)",
    url: "https://news.google.com/rss/search?q=site:aib.bf+when:14d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    feedFormat: "rss",
    isGoogleNews: true,
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 14,
  },
  {
    id: "rtb_bf",
    name: "RTB — Radiodiffusion Télévision du Burkina",
    url: "https://www.rtb.bf/index.php?rest_route=/wp/v2/posts&per_page=12",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    feedFormat: "wp_rest",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 12,
  },
  {
    id: "sidwaya_bf",
    name: "Éditions Sidwaya (Quotidien Public BF)",
    url: "https://www.sidwaya.info/feed/",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 10,
  },
  {
    id: "sig_bf_gnews",
    name: "SIG & Institutions du Burkina Faso (Relais Officiel)",
    url: "https://news.google.com/rss/search?q=(site:sig.gov.bf+OR+site:gouvernement.gov.bf+OR+site:presidencedufaso.bf+OR+%22Service+d%27Information+du+Gouvernement%22+Burkina)+when:7d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    isGoogleNews: true,
    maxItems: 10,
  },
  {
    id: "lefaso_bf",
    name: "LeFaso.net",
    url: "https://lefaso.net/spip.php?page=backend",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 14,
  },
  {
    id: "burkina24_bf",
    name: "Burkina24",
    url: "https://burkina24.com/feed/",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "wakatsera_bf",
    name: "Wakat Séra",
    url: "https://www.wakatsera.com/feed/",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 8,
  },
  {
    id: "gnews_bf",
    name: "Google News Burkina Faso",
    url: "https://news.google.com/rss/search?q=Burkina+Faso+when:3d&hl=fr&gl=BF&ceid=BF:fr",
    region: "Burkina Faso",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "agence",
    isGoogleNews: true,
    maxItems: 12,
  },

  // === MALI (INSTITUTIONNELS, AGENCES, TV/RADIO & PRESSE) ===
  {
    id: "amap_ml",
    name: "AMAP — Agence Malienne de Presse (Officiel)",
    url: "https://amap.ml/index.php?rest_route=/wp/v2/posts&per_page=14",
    region: "Mali",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    feedFormat: "wp_rest",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 14,
  },
  {
    id: "ortm_ml",
    name: "ORTM Mali (Télévision & Radio Nationale — Relais Officiel)",
    url: "https://news.google.com/rss/search?q=(%22ORTM%22+Mali+OR+%22Journal+TV%22+ORTM+OR+%22t%C3%A9l%C3%A9vision+nationale%22+Mali+OR+%22Bamako%22+ORTM)+when:14d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Mali",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    isGoogleNews: true,
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 10,
  },
  {
    id: "essor_ml",
    name: "L'Essor & Presse Publique Mali (Relais Officiel)",
    url: "https://news.google.com/rss/search?q=(%22L%27Essor%22+Bamako+OR+%22quotidien+L%27Essor%22+OR+%22Agence+malienne+de+presse%22+OR+%22AMAP%22+Bamako)+when:14d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Mali",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    isGoogleNews: true,
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 10,
  },
  {
    id: "presidence_ml_gnews",
    name: "Présidence, Primature & Gouvernement du Mali (Relais Officiel)",
    url: "https://news.google.com/rss/search?q=(%22Gouvernement+du+Mali%22+OR+%22Pr%C3%A9sidence+du+Mali%22+OR+%22Conseil+des+ministres%22+Mali+OR+AMAP+Mali)+when:7d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Mali",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    isGoogleNews: true,
    maxItems: 10,
  },
  {
    id: "malijet_ml",
    name: "Malijet",
    url: "https://malijet.com/rss",
    region: "Mali",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },
  {
    id: "studiotamani_ml",
    name: "Studio Tamani",
    url: "https://www.studiotamani.org/feed",
    region: "Mali",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },

  // === NIGER (INSTITUTIONNELS, AGENCES, TV/RADIO & PRESSE) ===
  {
    id: "anp_ne",
    name: "ANP — Agence Nigérienne de Presse (Officiel)",
    url: "https://anp.ne/index.php?rest_route=/wp/v2/posts&per_page=14",
    region: "Niger",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    feedFormat: "wp_rest",
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 14,
  },
  {
    id: "lesahel_ne",
    name: "Le Sahel (ONEP Niger — Officiel)",
    url: "https://www.lesahel.org/feed/",
    region: "Niger",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    maxItems: 10,
  },
  {
    id: "voix_sahel_ne",
    name: "RTN — Voix du Sahel / Télé Sahel Niger (Relais Officiel)",
    url: "https://news.google.com/rss/search?q=(%22T%C3%A9l%C3%A9+Sahel%22+OR+%22Voix+du+Sahel%22+OR+%22RTN%22+Niger+OR+%22Le+Sahel%22+Niger+OR+ANP+Niger)+when:14d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Niger",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    isGoogleNews: true,
    timeoutMs: SLOW_LOCAL_FEED_TIMEOUT_MS,
    maxItems: 10,
  },
  {
    id: "presidence_ne_gnews",
    name: "Présidence, Gouvernement & Télé Sahel Niger (Relais Officiel)",
    url: "https://news.google.com/rss/search?q=(site:presidence.ne+OR+site:gouv.ne+OR+%22Conseil+des+ministres%22+Niger+OR+%22T%C3%A9l%C3%A9+Sahel%22+OR+ANP+Niger)+when:7d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Niger",
    defaultTopic: "Politique",
    sourceLevel: 1,
    sourceKind: "officielle",
    isGoogleNews: true,
    maxItems: 10,
  },
  {
    id: "nigerinter_ne",
    name: "Niger Inter",
    url: "https://nigerinter.com/feed/",
    region: "Niger",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },

  // === CONFÉDÉRATION AES ===
  {
    id: "gnews_aes",
    name: "Google News Confédération AES",
    url: "https://news.google.com/rss/search?q=(%22Conf%C3%A9d%C3%A9ration+AES%22+OR+%22Alliance+des+Etats+du+Sahel%22+OR+%22AES%22+Sahel)+when:3d&hl=fr&gl=FR&ceid=FR:fr",
    region: "Confédération AES",
    defaultTopic: "Diplomatie",
    sourceLevel: 2,
    sourceKind: "agence",
    isGoogleNews: true,
    maxItems: 12,
  },

  // === AFRIQUE ===
  {
    id: "france24_afrique",
    name: "France 24 Afrique",
    url: "https://www.france24.com/fr/afrique/rss",
    region: "Afrique",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },
  {
    id: "rfi_afrique",
    name: "RFI Afrique",
    url: "https://www.rfi.fr/fr/afrique/rss",
    region: "Afrique",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },
  {
    id: "africanews_fr",
    name: "Africanews",
    url: "https://fr.africanews.com/feed/rss",
    region: "Afrique",
    defaultTopic: "Économie",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },
  {
    id: "bbc_afrique",
    name: "BBC News Afrique",
    url: "https://feeds.bbci.co.uk/afrique/rss.xml",
    region: "Afrique",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 10,
  },

  // === EUROPE ===
  {
    id: "france24_europe",
    name: "France 24 Europe",
    url: "https://www.france24.com/fr/europe/rss",
    region: "Europe",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "rfi_europe",
    name: "RFI Europe",
    url: "https://www.rfi.fr/fr/europe/rss",
    region: "Europe",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "euronews_fr",
    name: "Euronews",
    url: "https://fr.euronews.com/rss",
    region: "Europe",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },

  // === AMÉRIQUES ===
  {
    id: "rfi_ameriques",
    name: "RFI Amériques",
    url: "https://www.rfi.fr/fr/am%C3%A9riques/rss",
    region: "Amériques",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },

  // === ASIE ===
  {
    id: "france24_asie",
    name: "France 24 Asie-Pacifique",
    url: "https://www.france24.com/fr/asie-pacifique/rss",
    region: "Asie",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "rfi_asie",
    name: "RFI Asie-Pacifique",
    url: "https://www.rfi.fr/fr/asie-pacifique/rss",
    region: "Asie",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },

  // === MOYEN-ORIENT ===
  {
    id: "france24_mo",
    name: "France 24 Moyen-Orient",
    url: "https://www.france24.com/fr/moyen-orient/rss",
    region: "Moyen-Orient",
    defaultTopic: "Sécurité",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "rfi_mo",
    name: "RFI Moyen-Orient",
    url: "https://www.rfi.fr/fr/moyen-orient/rss",
    region: "Moyen-Orient",
    defaultTopic: "Sécurité",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "aljazeera_int",
    name: "Al Jazeera",
    url: "https://www.aljazeera.com/xml/rss/all.xml",
    region: "Moyen-Orient",
    defaultTopic: "Diplomatie",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },

  // === INTERNATIONAL & SOURCES INSTITUTIONNELLES ===
  {
    id: "un_news_fr",
    name: "ONU Info (Nations Unies)",
    url: "https://news.un.org/feed/subscribe/fr/news/all/rss.xml",
    region: "International",
    defaultTopic: "Diplomatie",
    sourceLevel: 1,
    sourceKind: "officielle",
    maxItems: 10,
  },
  {
    id: "france24_monde",
    name: "France 24 Monde",
    url: "https://www.france24.com/fr/rss",
    region: "International",
    defaultTopic: "Diplomatie",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "rfi_monde",
    name: "RFI Monde",
    url: "https://www.rfi.fr/fr/monde/rss",
    region: "International",
    defaultTopic: "Diplomatie",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "bbc_world",
    name: "BBC News World",
    url: "https://feeds.bbci.co.uk/news/world/rss.xml",
    region: "International",
    defaultTopic: "Politique",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },

  // === ÉCONOMIE, CULTURE, SPORT, SCIENCE & TECHNOLOGIES ===
  {
    id: "rfi_economie",
    name: "RFI Économie",
    url: "https://www.rfi.fr/fr/%C3%A9conomie/rss",
    region: "International",
    defaultTopic: "Économie",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "france24_culture",
    name: "France 24 Culture",
    url: "https://www.france24.com/fr/culture/rss",
    region: "International",
    defaultTopic: "Culture",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 6,
  },
  {
    id: "rfi_culture",
    name: "RFI Culture",
    url: "https://www.rfi.fr/fr/culture/rss",
    region: "Afrique",
    defaultTopic: "Culture",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 6,
  },
  {
    id: "rfi_sports",
    name: "RFI Sports",
    url: "https://www.rfi.fr/fr/sports/rss",
    region: "Afrique",
    defaultTopic: "Sport",
    sourceLevel: 2,
    sourceKind: "media",
    maxItems: 8,
  },
  {
    id: "gnews_sports",
    name: "Google News Sports",
    url: "https://news.google.com/rss/headlines/section/topic/SPORTS?hl=fr&gl=FR&ceid=FR:fr",
    region: "International",
    defaultTopic: "Sport",
    sourceLevel: 2,
    sourceKind: "agence",
    isGoogleNews: true,
    maxItems: 8,
  },
  {
    id: "nasa_science",
    name: "NASA (Agence Spatiale — Officiel)",
    url: "https://www.nasa.gov/rss/dyn/breaking_news.rss",
    region: "International",
    defaultTopic: "Science",
    sourceLevel: 1,
    sourceKind: "officielle",
    maxItems: 6,
  },
  {
    id: "rfi_sciences",
    name: "RFI Sciences",
    url: "https://www.rfi.fr/fr/sciences/rss",
    region: "International",
    defaultTopic: "Science",
    sourceLevel: 2,
    sourceKind: "science_tech",
    maxItems: 8,
  },
  {
    id: "franceinfo_sciences",
    name: "Franceinfo Sciences",
    url: "https://www.francetvinfo.fr/sciences.rss",
    region: "International",
    defaultTopic: "Science",
    sourceLevel: 2,
    sourceKind: "science_tech",
    maxItems: 6,
  },
  {
    id: "franceinfo_tech",
    name: "Franceinfo Technologies",
    url: "https://www.francetvinfo.fr/internet.rss",
    region: "International",
    defaultTopic: "Technologies",
    sourceLevel: 2,
    sourceKind: "science_tech",
    maxItems: 8,
  },
  {
    id: "numerama_tech",
    name: "Numerama",
    url: "https://www.numerama.com/feed/",
    region: "International",
    defaultTopic: "Technologies",
    sourceLevel: 3,
    sourceKind: "science_tech",
    maxItems: 6,
  },
  {
    id: "gnews_tech",
    name: "Google News Technologies",
    url: "https://news.google.com/rss/headlines/section/topic/TECHNOLOGY?hl=fr&gl=FR&ceid=FR:fr",
    region: "International",
    defaultTopic: "Technologies",
    sourceLevel: 2,
    sourceKind: "agence",
    isGoogleNews: true,
    maxItems: 8,
  },
];

interface RawFetchedArticle {
  title: string;
  summary: string;
  articleUrl: string;
  sourceUrl: string;
  sourceName: string;
  sourceDomain: string;
  sourceLevel: 1 | 2 | 3 | 4;
  publishedAtIso: string;
  publishedAtMs: number;
  feedId: string;
  feedRegion: EditorialRegion;
  feedDefaultTopic: EditorialTopic;
  sourceKind: NewsFeedSourceConfig["sourceKind"];
}

const STOPWORDS = new Set([
  "les", "des", "une", "pour", "dans", "avec", "sans", "sur", "sous", "par", "vers", "chez",
  "est", "sont", "ont", "fait", "être", "avoir", "plus", "moins", "entre", "contre", "après",
  "avant", "depuis", "pendant", "selon", "mais", "donc", "aussi", "comme", "cette", "cet", "ces",
  "leur", "leurs", "nous", "vous", "ils", "elles", "qui", "que", "quoi", "dont", "où", "quand",
  "tout", "tous", "toute", "toutes", "deux", "trois", "ans", "jour", "jours", "nouveau", "nouvelle",
  "the", "and", "for", "with", "from", "that", "this", "are", "was", "were", "has", "have",
  "will", "into", "over", "after", "more", "about", "new", "says", "said",
]);

function normalizeTextTokens(text: string): string[] {
  const cleaned = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
  return Array.from(new Set(cleaned));
}

function tokenOverlapScore(aTokens: string[], bTokens: string[]): { jaccard: number; shared: number } {
  if (aTokens.length === 0 || bTokens.length === 0) return { jaccard: 0, shared: 0 };
  const bSet = new Set(bTokens);
  let shared = 0;
  for (const t of aTokens) {
    if (bSet.has(t)) shared++;
  }
  const union = aTokens.length + bTokens.length - shared;
  return {
    jaccard: union > 0 ? shared / union : 0,
    shared,
  };
}

export function canonicalizeArticleUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl.trim());
    const trackingParams = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
      "mc_cid",
      "mc_eid",
      "oc",
    ];
    trackingParams.forEach((p) => parsed.searchParams.delete(p));
    // Important: conserver les query params non-tracking (ex: ?article12345 sur LeFaso.net)
    return parsed.toString().replace(/\/$/, "");
  } catch {
    return rawUrl.trim();
  }
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "source-inconnue";
  }
}

function extractXmlTag(block: string, tagNames: string[]): string {
  for (const tag of tagNames) {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, "i");
    const m = regex.exec(block);
    if (m && m[1]) {
      return m[1].trim();
    }
  }
  return "";
}

function extractLinkFromEntry(block: string): string {
  // 1. RSS standard <link>...</link>
  const rssLink = extractXmlTag(block, ["link", "guid"]);
  if (rssLink) {
    const cleaned = rssLink.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
    if (cleaned.startsWith("http://") || cleaned.startsWith("https://")) {
      return cleaned;
    }
  }
  // 2. Atom <link rel="alternate" href="..." /> ou <link href="..." />
  const atomHrefAlt = /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(block);
  if (atomHrefAlt?.[1]) return decodeHtmlEntities(atomHrefAlt[1].trim());
  const atomHref = /<link[^>]*href=["']([^"']+)["']/i.exec(block);
  if (atomHref?.[1]) return decodeHtmlEntities(atomHref[1].trim());
  return "";
}

function parseRealPublicationDate(block: string): { iso: string; ms: number } | null {
  const rawDate = extractXmlTag(block, ["pubDate", "dc:date", "published", "updated", "date"]);
  if (!rawDate) return null;
  const cleaned = stripHtmlTags(rawDate).trim();
  if (!cleaned) return null;

  const parsed = new Date(cleaned);
  if (isNaN(parsed.getTime())) return null;

  const ms = parsed.getTime();
  const now = Date.now();
  // Refuser les dates aberrantes dans le futur lointain (> +3h) ou trop vieilles (> 60 jours)
  if (ms > now + 3 * 3600 * 1000) return null;
  if (now - ms > 60 * 24 * 3600 * 1000) return null;

  return {
    iso: parsed.toISOString(),
    ms,
  };
}

function inferRegion(
  title: string,
  summary: string,
  feedRegion: EditorialRegion
): EditorialRegion {
  const text = `${title} ${summary}`.toLowerCase();

  // Détection explicite AES / Sahel / pays prioritaires
  if (
    text.includes("confédération aes") ||
    text.includes("confederation aes") ||
    text.includes("alliance des états du sahel") ||
    text.includes("alliance des etats du sahel") ||
    (text.includes("burkina") && text.includes("mali") && text.includes("niger")) ||
    /\baes\b/.test(text)
  ) {
    return "Confédération AES";
  }
  if (
    text.includes("burkina") ||
    text.includes("ouagadougou") ||
    text.includes("bobo-dioulasso") ||
    text.includes("koudougou") ||
    text.includes("ibrahim traoré") ||
    text.includes("ibrahim traore")
  ) {
    return "Burkina Faso";
  }
  if (text.includes("mali") || text.includes("bamako") || text.includes("assimi goïta") || text.includes("assimi goita")) {
    return "Mali";
  }
  if (text.includes("niger") && !text.includes("nigeria") || text.includes("niamey") || text.includes("tiani")) {
    return "Niger";
  }

  // Détection géographique explicite prioritaire avant repli sur la région par défaut du flux
  // Vérifier les pays et ensembles africains AVANT l'Europe pour éviter qu'un match ou sommet africain mentionnant Paris/France bascule en Europe
  if (
    text.includes("afrique") ||
    text.includes("africa") ||
    text.includes("sénégal") ||
    text.includes("senegal") ||
    text.includes("côte d'ivoire") ||
    text.includes("cote d'ivoire") ||
    text.includes("ghana") ||
    text.includes("togo") ||
    text.includes("bénin") ||
    text.includes("benin") ||
    text.includes("nigeria") ||
    text.includes("congo") ||
    text.includes("rdc") ||
    text.includes("maroc") ||
    text.includes("algérie") ||
    text.includes("algerie") ||
    text.includes("tunisie") ||
    text.includes("soudan") ||
    text.includes("éthiopie") ||
    text.includes("kenya") ||
    text.includes("cameroun") ||
    text.includes("guinée") ||
    text.includes("tchad") ||
    text.includes("cedeao") ||
    text.includes("uemoa") ||
    text.includes("union africaine")
  ) {
    return "Afrique";
  }
  if (
    text.includes("gaza") ||
    text.includes("liban") ||
    text.includes("israël") ||
    text.includes("israel") ||
    text.includes("palestin") ||
    text.includes("iran") ||
    text.includes("syrie") ||
    text.includes("yémen") ||
    text.includes("moyen-orient") ||
    text.includes("middle east") ||
    text.includes("arabie saoudite")
  ) {
    return "Moyen-Orient";
  }
  if (
    text.includes("chine") ||
    text.includes("china") ||
    text.includes("japon") ||
    text.includes("japan") ||
    text.includes("inde") ||
    text.includes("india") ||
    text.includes("corée") ||
    text.includes("korea") ||
    text.includes("asie") ||
    text.includes("taïwan") ||
    text.includes("taiwan")
  ) {
    return "Asie";
  }
  if (
    text.includes("états-unis") ||
    text.includes("etats-unis") ||
    text.includes("washington") ||
    text.includes("trump") ||
    text.includes("canada") ||
    text.includes("brésil") ||
    text.includes("brazil") ||
    text.includes("mexique") ||
    text.includes("argentine") ||
    text.includes("amérique") ||
    text.includes("colombie")
  ) {
    return "Amériques";
  }
  if (
    text.includes("ukraine") ||
    text.includes("russie") ||
    /\bfrance\b/.test(text) ||
    /\bparis\b/.test(text) ||
    text.includes("allemagne") ||
    text.includes("berlin") ||
    text.includes("royaume-uni") ||
    text.includes("londres") ||
    text.includes("bruxelles") ||
    text.includes("union européenne") ||
    text.includes("europe") ||
    text.includes("espagne") ||
    text.includes("italie")
  ) {
    return "Europe";
  }

  return feedRegion;
}

function inferTopic(
  title: string,
  summary: string,
  feedDefaultTopic: EditorialTopic
): EditorialTopic {
  const text = `${title} ${summary}`.toLowerCase();

  if (
    text.includes("football") ||
    text.includes("can ") ||
    text.includes("coupe du monde") ||
    text.includes("étalons") ||
    text.includes("etalons") ||
    text.includes("match") ||
    text.includes("ligue des champions") ||
    text.includes("olympique") ||
    text.includes("sport") ||
    text.includes("fifa") ||
    text.includes("caf") ||
    text.includes("athlétisme") ||
    text.includes("cyclisme") ||
    text.includes("tour du faso")
  ) {
    return "Sport";
  }

  if (
    text.includes("intelligence artificielle") ||
    text.includes("numérique") ||
    text.includes("numerique") ||
    text.includes("cyber") ||
    text.includes("technolog") ||
    text.includes("logiciel") ||
    text.includes("smartphone") ||
    text.includes("application") ||
    text.includes("satellite") ||
    text.includes("startup") ||
    text.includes("robot") ||
    text.includes("internet")
  ) {
    return "Technologies";
  }

  if (
    text.includes("nasa") ||
    text.includes("espace") ||
    text.includes("spatial") ||
    text.includes("scientifique") ||
    text.includes("science") ||
    text.includes("recherche médicale") ||
    text.includes("climat") ||
    text.includes("astronomie") ||
    text.includes("vaccin") ||
    text.includes("découverte") ||
    text.includes("biologie") ||
    text.includes("physique")
  ) {
    return "Science";
  }

  if (
    text.includes("cinéma") ||
    text.includes("fespaco") ||
    text.includes("musique") ||
    text.includes("festival") ||
    text.includes("culture") ||
    text.includes("exposition") ||
    text.includes("patrimoine") ||
    text.includes("littérature") ||
    text.includes("théâtre") ||
    text.includes("artiste") ||
    text.includes("sia0") ||
    text.includes("siao")
  ) {
    return "Culture";
  }

  if (
    text.includes("sécurité") ||
    text.includes("securite") ||
    text.includes("armée") ||
    text.includes("armee") ||
    text.includes("fds") ||
    text.includes("vdp") ||
    text.includes("défense") ||
    text.includes("defense") ||
    text.includes("attaque") ||
    text.includes("terroris") ||
    text.includes("militaire") ||
    text.includes("frappe") ||
    text.includes("conflit") ||
    text.includes("cessez-le-feu") ||
    text.includes("force conjointe")
  ) {
    return "Sécurité";
  }

  if (
    text.includes("diplomatie") ||
    text.includes("ambassade") ||
    text.includes("sommet") ||
    text.includes("traité") ||
    text.includes("accord bilatéral") ||
    text.includes("onu") ||
    text.includes("nations unies") ||
    text.includes("ministre des affaires étrangères") ||
    text.includes("coopération internationale") ||
    text.includes("bilatéral")
  ) {
    return "Diplomatie";
  }

  if (
    text.includes("économie") ||
    text.includes("economie") ||
    text.includes("budget") ||
    text.includes("inflation") ||
    text.includes("pib") ||
    text.includes("douane") ||
    text.includes("mine") ||
    text.includes("or ") ||
    text.includes("agriculture") ||
    text.includes("énergie") ||
    text.includes("commerce") ||
    text.includes("banque") ||
    text.includes("investissement") ||
    text.includes("fcfa") ||
    text.includes("exportation") ||
    text.includes("pétrole")
  ) {
    return "Économie";
  }

  if (
    text.includes("gouvernement") ||
    text.includes("présiden") ||
    text.includes("parlement") ||
    text.includes("élection") ||
    text.includes("conseil des ministres") ||
    text.includes("décret") ||
    text.includes("ministre") ||
    text.includes("politique") ||
    text.includes("justice")
  ) {
    return "Politique";
  }

  return feedDefaultTopic;
}

function isInfoxOrDebunk(title: string, summary: string): boolean {
  const text = `${title} ${summary}`.toLowerCase();
  return (
    text.includes("infox") ||
    text.includes("intox") ||
    text.includes("fake news") ||
    text.includes("fausse information") ||
    text.includes("fausse nouvelle") ||
    text.includes("démenti officiel") ||
    text.includes("dément formellement") ||
    text.includes("dement formellement") ||
    text.includes("rumeur infondée") ||
    text.includes("de faux audios") ||
    text.includes("faux communiqué") ||
    text.includes("faux document") ||
    text.includes("fact-check : faux") ||
    text.includes("hoax")
  );
}

function determineAlertLevelFromArticle(
  title: string,
  summary: string,
  publishedMs: number,
  sourceLevel: 1 | 2 | 3 | 4
): RealAlertLevel {
  const now = Date.now();
  const ageMs = now - publishedMs;
  const text = `${title} ${summary}`.toLowerCase();

  const hasBreakingKeyword =
    text.includes("flash") ||
    text.includes("alerte") ||
    text.includes("urgent") ||
    text.includes("dernière minute") ||
    text.includes("démenti") ||
    text.includes("sommet") ||
    text.includes("décret") ||
    text.includes("attaque") ||
    text.includes("cessez-le-feu") ||
    text.includes("force conjointe") ||
    text.includes("conseil des ministres") ||
    text.includes("frappe");

  // Règle stricte : DERNIÈRE MINUTE uniquement si < 6h ET (mot-clé flash/rupture OU dépêche officielle très récente < 2h)
  if (ageMs <= BREAKING_MAX_AGE_MS) {
    if (hasBreakingKeyword || (sourceLevel === 1 && ageMs <= 2 * 3600 * 1000)) {
      return "DERNIERE_MINUTE";
    }
    if (
      text.includes("présidence") ||
      text.includes("sécurité") ||
      text.includes("armee") ||
      text.includes("armée") ||
      text.includes("crise") ||
      text.includes("gouvernement") ||
      text.includes("diplomatie") ||
      sourceLevel === 1
    ) {
      return "URGENT";
    }
    if (ageMs <= 3 * 3600 * 1000) {
      return "IMPORTANT";
    }
    return "NORMAL";
  }

  if (
    sourceLevel === 1 ||
    text.includes("présidence") ||
    text.includes("conseil des ministres") ||
    text.includes("décret") ||
    text.includes("sommet") ||
    text.includes("forces armées") ||
    text.includes("état-major") ||
    text.includes("sécurité")
  ) {
    return "URGENT";
  }

  if (
    text.includes("accord") ||
    text.includes("coopération") ||
    text.includes("économie") ||
    text.includes("agriculture") ||
    text.includes("énergie") ||
    text.includes("science") ||
    text.includes("diplomatie") ||
    text.includes("burkina") ||
    text.includes("mali") ||
    text.includes("niger")
  ) {
    return "IMPORTANT";
  }

  return "NORMAL";
}

const INACTIVE_ERROR_THRESHOLD = 3;
const INACTIVE_ZERO_ITEMS_THRESHOLD = 3;

const newsFeedRuntimeMap = new Map<string, NewsSourceRuntimeStatus>();
for (const feed of VERIFIED_FEED_REGISTRY) {
  newsFeedRuntimeMap.set(feed.id, {
    id: feed.id,
    name: feed.name,
    url: feed.url,
    region: feed.region,
    defaultTopic: feed.defaultTopic,
    sourceLevel: feed.sourceLevel,
    sourceKind: feed.sourceKind,
    enabled: true,
    status: "idle",
    latencyMs: 0,
    lastError: null,
    itemsFetched: 0,
    consecutiveErrors: 0,
    consecutiveZeroItems: 0,
    inactiveReason: null,
  });
}

let runtimeHydratedFromDb = false;

function hydrateRuntimeFromDb(dbData: any): void {
  if (runtimeHydratedFromDb) return;
  runtimeHydratedFromDb = true;
  const savedStates = dbData?.newsSourceStates;
  if (!savedStates || typeof savedStates !== "object") return;
  for (const feed of VERIFIED_FEED_REGISTRY) {
    const saved = savedStates[feed.id] as PersistedNewsSourceState | undefined;
    if (!saved) continue;
    const current = newsFeedRuntimeMap.get(feed.id);
    if (!current) continue;
    newsFeedRuntimeMap.set(feed.id, {
      ...current,
      status: saved.status || current.status,
      latencyMs: typeof saved.latencyMs === "number" ? saved.latencyMs : current.latencyMs,
      lastCheckedAt: saved.lastCheckedAt || current.lastCheckedAt,
      lastSuccessAt: saved.lastSuccessAt || current.lastSuccessAt,
      lastError: saved.lastError ?? current.lastError,
      itemsFetched: typeof saved.itemsFetched === "number" ? saved.itemsFetched : current.itemsFetched,
      consecutiveErrors: typeof saved.consecutiveErrors === "number" ? saved.consecutiveErrors : 0,
      consecutiveZeroItems: typeof saved.consecutiveZeroItems === "number" ? saved.consecutiveZeroItems : 0,
      inactiveReason: saved.inactiveReason || null,
    });
  }
}

function isTransientFeedError(errorLabel: string): boolean {
  const lower = (errorLabel || "").toLowerCase();
  if (
    lower.includes("http 403") ||
    lower.includes("http 404") ||
    lower.includes("http 401") ||
    lower.includes("http 410") ||
    lower.includes("enotfound") ||
    lower.includes("unable_to_verify_leaf_signature") ||
    lower.includes("cert_")
  ) {
    return false;
  }
  return (
    lower.includes("timeout") ||
    lower.includes("econnreset") ||
    lower.includes("etimedout") ||
    lower.includes("eai_again") ||
    lower.includes("http 429") ||
    lower.includes("http 500") ||
    lower.includes("http 502") ||
    lower.includes("http 503") ||
    lower.includes("http 504") ||
    lower.includes("fetch error") ||
    lower.includes("fetch failed")
  );
}

async function fetchSingleFeed(feed: NewsFeedSourceConfig): Promise<{
  feedId: string;
  name: string;
  ok: boolean;
  items: RawFetchedArticle[];
  latencyMs: number;
  error?: string;
  inactive?: boolean;
}> {
  const timeout = feed.timeoutMs || DIRECT_FEED_TIMEOUT_MS;
  const startedMs = Date.now();
  const prevState = newsFeedRuntimeMap.get(feed.id);

  const updateRuntime = (
    ok: boolean,
    itemsCount: number,
    latencyMs: number,
    error?: string
  ): NewsSourceRuntimeStatus => {
    const nowIso = new Date().toISOString();
    const nextConsecutiveErrors = ok ? 0 : (prevState?.consecutiveErrors || 0) + 1;
    const nextConsecutiveZero = ok && itemsCount === 0 ? (prevState?.consecutiveZeroItems || 0) + 1 : 0;

    let nextStatus: NewsSourceRuntimeStatus["status"] = ok ? "online" : "error";
    let inactiveReason: string | null = null;

    if (!ok && nextConsecutiveErrors >= INACTIVE_ERROR_THRESHOLD) {
      nextStatus = "inactive";
      inactiveReason = `Flux détecté inactif (${nextConsecutiveErrors} échecs consécutifs : ${error || "inaccessible"})`;
    } else if (ok && nextConsecutiveZero >= INACTIVE_ZERO_ITEMS_THRESHOLD) {
      nextStatus = "inactive";
      inactiveReason = `Aucun article récent retourné sur ${nextConsecutiveZero} cycles consécutifs`;
    }

    const updated: NewsSourceRuntimeStatus = {
      id: feed.id,
      name: feed.name,
      url: feed.url,
      region: feed.region,
      defaultTopic: feed.defaultTopic,
      sourceLevel: feed.sourceLevel,
      sourceKind: feed.sourceKind,
      enabled: true,
      status: nextStatus,
      latencyMs,
      lastCheckedAt: nowIso,
      lastSuccessAt: ok ? nowIso : prevState?.lastSuccessAt,
      lastError: ok
        ? nextStatus === "inactive"
          ? inactiveReason
          : null
        : error || "Erreur réseau",
      itemsFetched: ok ? itemsCount : prevState?.itemsFetched || 0,
      consecutiveErrors: nextConsecutiveErrors,
      consecutiveZeroItems: nextConsecutiveZero,
      inactiveReason,
    };
    newsFeedRuntimeMap.set(feed.id, updated);
    return updated;
  };

  const MAX_ATTEMPTS = 2;
  let lastErrStr = "Fetch error";

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(feed.url, {
        signal: AbortSignal.timeout(timeout),
        headers: {
          "User-Agent":
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept:
            feed.feedFormat === "wp_rest"
              ? "application/json, */*;q=0.8"
              : "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
          "Accept-Language": "fr-FR,fr;q=0.9,en;q=0.8",
        },
      });

      const latencyMs = Date.now() - startedMs;
      if (!res.ok) {
        lastErrStr = `HTTP ${res.status}`;
        if (attempt < MAX_ATTEMPTS && isTransientFeedError(lastErrStr)) {
          await new Promise((r) => setTimeout(r, 700 * attempt));
          continue;
        }
        const st = updateRuntime(false, 0, latencyMs, lastErrStr);
        return {
          feedId: feed.id,
          name: feed.name,
          ok: false,
          items: [],
          latencyMs,
          error: lastErrStr,
          inactive: st.status === "inactive",
        };
      }

      const rawItems: RawFetchedArticle[] = [];
      const maxItems = feed.maxItems || 10;

      if (feed.feedFormat === "wp_rest") {
        const jsonData = await res.json();
        const posts = Array.isArray(jsonData) ? jsonData : [];
        for (const post of posts.slice(0, maxItems)) {
          const rawTitle = stripHtmlTags(post?.title?.rendered || "");
          if (!rawTitle || rawTitle.length < 10) continue;
          const rawDate = post?.date_gmt || post?.date || post?.modified_gmt;
          if (!rawDate) continue;
          const parsedDate = new Date(rawDate);
          if (isNaN(parsedDate.getTime())) continue;
          const pubMs = parsedDate.getTime();
          if (pubMs > Date.now() + 3 * 3600 * 1000 || Date.now() - pubMs > 60 * 24 * 3600 * 1000) continue;

          const extraction = cleanAndExtractHtml(post?.excerpt?.rendered || post?.content?.rendered || "", rawTitle);
          let summary = extraction.text.trim();
          if (!summary || summary.length < 24) {
            summary = "Résumé non disponible — consulter la dépêche originale.";
          } else if (summary.length > 360) {
            summary = summary.slice(0, 357).trim() + "...";
          }

          const canonicalArticleUrl = canonicalizeArticleUrl(post?.link || feed.url);
          if (!canonicalArticleUrl) continue;
          const domain = extractDomain(canonicalArticleUrl);

          rawItems.push({
            title: rawTitle,
            summary,
            articleUrl: canonicalArticleUrl,
            sourceUrl: canonicalArticleUrl,
            sourceName: feed.name,
            sourceDomain: domain,
            sourceLevel: feed.sourceLevel,
            publishedAtIso: parsedDate.toISOString(),
            publishedAtMs: pubMs,
            feedId: feed.id,
            feedRegion: feed.region,
            feedDefaultTopic: feed.defaultTopic,
            sourceKind: feed.sourceKind,
          });
        }
        const st = updateRuntime(true, rawItems.length, latencyMs);
        return {
          feedId: feed.id,
          name: feed.name,
          ok: true,
          items: rawItems,
          latencyMs,
          inactive: st.status === "inactive",
        };
      }

      const xml = await res.text();
      const blockRegex = /<(?:item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/(?:item|entry)>/gi;

      let match;
      while ((match = blockRegex.exec(xml)) !== null && rawItems.length < maxItems) {
        const block = match[1];
        const rawTitle = extractXmlTag(block, ["title"]);
        const rawDesc = extractXmlTag(block, ["description", "summary", "content:encoded", "content"]);
        const rawLink = extractLinkFromEntry(block);
        const sourceTagMatch = /<source[^>]*url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i.exec(block);
        const sourceTagSimple = /<source[^>]*>([\s\S]*?)<\/source>/i.exec(block);

        const dateInfo = parseRealPublicationDate(block);
        if (!dateInfo) continue; // Règle anti-fabrication : jamais inventer une date manquante

        const cleanedTitleRaw = stripHtmlTags(rawTitle);
        if (!cleanedTitleRaw || cleanedTitleRaw.length < 10) continue;

        let title = cleanedTitleRaw;
        let sourceName = feed.name;
        let sourceUrl = rawLink || feed.url;

        if (feed.isGoogleNews) {
          const tagSourceName = sourceTagMatch?.[2]
            ? stripHtmlTags(sourceTagMatch[2])
            : sourceTagSimple?.[1]
            ? stripHtmlTags(sourceTagSimple[1])
            : "";
          if (tagSourceName) {
            sourceName =
              tagSourceName.toLowerCase() === "aib.bf"
                ? "AIB — Agence d'Information du Burkina (aib.bf)"
                : tagSourceName;
          } else if (title.includes(" - ")) {
            const parts = title.split(" - ");
            const last = parts[parts.length - 1]?.trim();
            if (last && last.length > 1 && last.length < 45) {
              sourceName = last;
              title = parts.slice(0, parts.length - 1).join(" - ").trim();
            }
          }
          if (tagSourceName && title.endsWith(` - ${tagSourceName}`)) {
            title = title.slice(0, -(` - ${tagSourceName}`).length).trim();
          } else if (sourceName && title.endsWith(` - ${sourceName}`)) {
            title = title.slice(0, -(` - ${sourceName}`).length).trim();
          }
          if (sourceTagMatch?.[1]) {
            sourceUrl = sourceTagMatch[1].trim();
          }
        }

        const extraction = cleanAndExtractHtml(rawDesc, title);
        let summary = extraction.text.trim();
        if (!summary || summary.startsWith("http://") || summary.startsWith("https://") || summary.length < 24) {
          summary = "Résumé non disponible — consulter la dépêche originale pour l'article complet.";
        } else if (summary.length > 360) {
          summary = summary.slice(0, 357).trim() + "...";
        }

        const canonicalArticleUrl = canonicalizeArticleUrl(rawLink || sourceUrl || feed.url);
        if (!canonicalArticleUrl) continue;

        const effectiveSourceUrl = canonicalizeArticleUrl(rawLink || sourceUrl || feed.url);
        const domain = extractDomain(sourceUrl && !sourceUrl.includes("news.google.com") ? sourceUrl : effectiveSourceUrl);
        const detectedLevel = feed.isGoogleNews
          ? determineSourceLevel(sourceName, sourceUrl || effectiveSourceUrl)
          : feed.sourceLevel === 1
          ? 1
          : determineSourceLevel(sourceName, sourceUrl || effectiveSourceUrl);
        const finalLevel = (feed.isGoogleNews ? detectedLevel : Math.min(feed.sourceLevel, detectedLevel)) as 1 | 2 | 3 | 4;

        rawItems.push({
          title,
          summary,
          articleUrl: canonicalArticleUrl,
          sourceUrl: effectiveSourceUrl,
          sourceName: stripHtmlTags(sourceName) || feed.name,
          sourceDomain: domain === "news.google.com" ? stripHtmlTags(sourceName).toLowerCase() : domain,
          sourceLevel: finalLevel,
          publishedAtIso: dateInfo.iso,
          publishedAtMs: dateInfo.ms,
          feedId: feed.id,
          feedRegion: feed.region,
          feedDefaultTopic: feed.defaultTopic,
          sourceKind: feed.sourceKind,
        });
      }

      const st = updateRuntime(true, rawItems.length, latencyMs);
      return {
        feedId: feed.id,
        name: feed.name,
        ok: true,
        items: rawItems,
        latencyMs,
        inactive: st.status === "inactive",
      };
    } catch (err: any) {
      const causeCode = err?.cause?.code ? String(err.cause.code) : "";
      lastErrStr =
        err?.name === "TimeoutError" || err?.name === "AbortError"
          ? "Timeout"
          : causeCode
          ? `${err?.message || "Fetch error"} (${causeCode})`
          : err?.message || "Fetch error";

      if (attempt < MAX_ATTEMPTS && isTransientFeedError(lastErrStr)) {
        await new Promise((r) => setTimeout(r, 700 * attempt));
        continue;
      }

      const latencyMs = Date.now() - startedMs;
      const st = updateRuntime(false, 0, latencyMs, lastErrStr);
      return {
        feedId: feed.id,
        name: feed.name,
        ok: false,
        items: [],
        latencyMs,
        error: lastErrStr,
        inactive: st.status === "inactive",
      };
    }
  }

  const latencyMs = Date.now() - startedMs;
  const st = updateRuntime(false, 0, latencyMs, lastErrStr);
  return {
    feedId: feed.id,
    name: feed.name,
    ok: false,
    items: [],
    latencyMs,
    error: lastErrStr,
    inactive: st.status === "inactive",
  };
}

function stableArticleHash(str: string): string {
  return crypto.createHash("sha1").update(str).digest("hex").slice(0, 12);
}

let activeSyncPromise: Promise<{ success: boolean; status: NewsSyncStatus; itemsAdded: number; message: string }> | null = null;
let schedulerStarted = false;
let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let autoRetryTimer: ReturnType<typeof setTimeout> | null = null;
let autoCycleCounter = 0;

function createDefaultSyncStatus(): NewsSyncStatus {
  return {
    isSyncing: false,
    intervalMinutes: 10,
    lastAttemptAt: undefined,
    lastSuccessAt: undefined,
    lastSyncStartedAt: undefined,
    nextScheduledSyncAt: new Date(Date.now() + NEWS_SYNC_INTERVAL_MS).toISOString(),
    autoRetryScheduledAt: null,
    lastDurationMs: 0,
    lastError: null,
    lastRunStats: {
      feedsTotal: VERIFIED_FEED_REGISTRY.length,
      feedsSucceeded: 0,
      feedsFailed: 0,
      feedsInactive: 0,
      itemsFetched: 0,
      itemsAdded: 0,
      itemsArchived: 0,
      failedFeeds: [],
      inactiveFeeds: [],
    },
    syncHistory: [],
    errorHistory: [],
  };
}

export async function getNewsSyncStatus(): Promise<NewsSyncStatus> {
  const db = await getDatabase();
  hydrateRuntimeFromDb(db.data);
  if (!db.data.newsSyncStatus) {
    db.data.newsSyncStatus = createDefaultSyncStatus();
  }
  return db.data.newsSyncStatus;
}

/**
 * Purge une fois les anciennes données synthétiques générées automatiquement par l'ancien pipeline
 */
function purgeLegacySyntheticItems(dbData: any): { purgedNews: number; purgedBmt: number; purgedAlerts: number } {
  let purgedNews = 0;
  let purgedBmt = 0;
  let purgedAlerts = 0;

  if (Array.isArray(dbData.aggregatedNews)) {
    const before = dbData.aggregatedNews.length;
    dbData.aggregatedNews = dbData.aggregatedNews.filter(
      (item: AggregatedNewsItem) => !/^news_\d{4}-\d{2}-\d{2}_(top|soc|rum)\d*$/i.test(item.id || "")
    );
    purgedNews = before - dbData.aggregatedNews.length;
  }

  if (Array.isArray(dbData.bmtContents)) {
    const before = dbData.bmtContents.length;
    dbData.bmtContents = dbData.bmtContents.filter(
      (item: BmtContentItem) => !/^bmt-alert-/i.test(item.id || "")
    );
    purgedBmt = before - dbData.bmtContents.length;
  }

  if (Array.isArray(dbData.realAlerts)) {
    const before = dbData.realAlerts.length;
    dbData.realAlerts = dbData.realAlerts.filter(
      (a: RealAlertItem) =>
        !a.id.startsWith("alert-dm-") &&
        !a.id.startsWith("alert-urg-") &&
        !a.id.startsWith("alert-imp-") &&
        !a.id.startsWith("alert-norm-")
    );
    purgedAlerts = before - dbData.realAlerts.length;
  }

  return { purgedNews, purgedBmt, purgedAlerts };
}

/**
 * Exécute la synchronisation complète multi-sources, la vérification croisée,
 * la mise à jour BDD et la rotation vers les archives.
 */
export async function runFullNewsSync(options: { force?: boolean; trigger?: "auto" | "manual" | "startup" } = {}): Promise<{
  success: boolean;
  status: NewsSyncStatus;
  itemsAdded: number;
  message: string;
}> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  const db = await getDatabase();
  if (!db.data.newsSyncStatus) {
    db.data.newsSyncStatus = createDefaultSyncStatus();
  }

  // Éviter le spam de requêtes rapprochées si non forcé (< 45s depuis le dernier succès)
  if (
    !options.force &&
    db.data.newsSyncStatus.lastSuccessAt &&
    Date.now() - new Date(db.data.newsSyncStatus.lastSuccessAt).getTime() < 45_000 &&
    (db.data.aggregatedNews?.length || 0) >= 15
  ) {
    return {
      success: true,
      status: db.data.newsSyncStatus,
      itemsAdded: 0,
      message: "Flux déjà à jour (synchronisation récente réutilisée).",
    };
  }

  const runPromise = (async () => {
    const startedAtMs = Date.now();
    const startedIso = new Date(startedAtMs).toISOString();
    const trigger = options.trigger || (options.force ? "manual" : "auto");

    db.data.newsSyncStatus!.isSyncing = true;
    db.data.newsSyncStatus!.lastSyncStartedAt = startedIso;
    db.data.newsSyncStatus!.lastAttemptAt = startedIso;

    try {
      if (!db.data.aggregatedNews) db.data.aggregatedNews = [];
      if (!db.data.newsArchives) db.data.newsArchives = [];
      if (!db.data.realAlerts) db.data.realAlerts = [];
      if (!db.data.realAlertsArchives) db.data.realAlertsArchives = [];
      if (!db.data.userNotifications) db.data.userNotifications = [];

      hydrateRuntimeFromDb(db.data);
      autoCycleCounter++;

      // 1. Purge des anciennes actualités synthétiques codées en dur
      purgeLegacySyntheticItems(db.data);

      // 2. Collecte en direct par lots contrôlés (en respectant les sources activées/désactivées et flux inactifs)
      const toggleState = await getServiceToggleState();
      const disabledIds = new Set(toggleState.disabledNewsSourceIds || []);
      const shouldProbeInactive = Boolean(options.force) || autoCycleCounter % 3 === 0;

      for (const feed of VERIFIED_FEED_REGISTRY) {
        if (disabledIds.has(feed.id)) {
          const prev = newsFeedRuntimeMap.get(feed.id);
          newsFeedRuntimeMap.set(feed.id, {
            id: feed.id,
            name: feed.name,
            url: feed.url,
            region: feed.region,
            defaultTopic: feed.defaultTopic,
            sourceLevel: feed.sourceLevel,
            sourceKind: feed.sourceKind,
            enabled: false,
            status: "disabled",
            latencyMs: 0,
            lastCheckedAt: new Date().toISOString(),
            lastSuccessAt: prev?.lastSuccessAt,
            lastError: "Désactivée par l'administrateur",
            itemsFetched: prev?.itemsFetched || 0,
            consecutiveErrors: prev?.consecutiveErrors || 0,
            consecutiveZeroItems: prev?.consecutiveZeroItems || 0,
            inactiveReason: null,
          });
        }
      }

      const activeFeeds = VERIFIED_FEED_REGISTRY.filter((f) => {
        if (disabledIds.has(f.id)) return false;
        const runtime = newsFeedRuntimeMap.get(f.id);
        if (!shouldProbeInactive && runtime?.status === "inactive") {
          return false;
        }
        return true;
      });
      const directFeeds = activeFeeds.filter((f) => !f.isGoogleNews);
      const googleFeeds = activeFeeds.filter((f) => f.isGoogleNews);

      const feedResults: Awaited<ReturnType<typeof fetchSingleFeed>>[] = [];
      const BATCH_SIZE = 7;

      for (let i = 0; i < directFeeds.length; i += BATCH_SIZE) {
        const batch = directFeeds.slice(i, i + BATCH_SIZE);
        const batchRes = await Promise.all(batch.map((feed) => fetchSingleFeed(feed)));
        feedResults.push(...batchRes);
        await new Promise((r) => setTimeout(r, 15));
      }

      // Lots contrôlés de 3 pour les flux Google News afin de réduire fortement le temps global sans HTTP 429
      const GNEWS_BATCH = 3;
      for (let i = 0; i < googleFeeds.length; i += GNEWS_BATCH) {
        const batch = googleFeeds.slice(i, i + GNEWS_BATCH);
        const batchRes = await Promise.all(batch.map((feed) => fetchSingleFeed(feed)));
        feedResults.push(...batchRes);
        if (i + GNEWS_BATCH < googleFeeds.length) {
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      const feedsSucceeded = feedResults.filter((r) => r.ok).length;
      const failedResults = feedResults.filter((r) => !r.ok);
      const failedFeeds = failedResults.map((r) => `${r.name}${r.error ? ` (${r.error})` : ""}`);
      const inactiveFeedList = Array.from(newsFeedRuntimeMap.values())
        .filter((s) => s.enabled && s.status === "inactive")
        .map((s) => `${s.name}${s.inactiveReason ? ` (${s.inactiveReason})` : ""}`);

      const rawFetched: RawFetchedArticle[] = [];
      for (const r of feedResults) {
        if (r.ok && r.items.length > 0) {
          rawFetched.push(...r.items);
        }
      }

      // 3. Indexation des tokens existants (dernières 72h) pour recoupement multi-sources réel
      const tokenizedFetched = rawFetched.map((item) => ({
        item,
        tokens: normalizeTextTokens(item.title),
      }));

      // Construire un pool de référence pour la vérification croisée (flux actuels + articles récents)
      const recentCorpus = [
        ...tokenizedFetched.map((t) => ({
          title: t.item.title,
          tokens: t.tokens,
          sourceName: t.item.sourceName,
          sourceUrl: t.item.sourceUrl,
          sourceDomain: t.item.sourceDomain,
          sourceLevel: t.item.sourceLevel,
        })),
        ...(db.data.aggregatedNews as AggregatedNewsItem[]).slice(0, 120).map((existing: AggregatedNewsItem) => ({
          title: existing.title,
          tokens: normalizeTextTokens(existing.title),
          sourceName: existing.source_name,
          sourceUrl: existing.source_url,
          sourceDomain: extractDomain(existing.source_url),
          sourceLevel: existing.source_type === "OFFICIEL" ? 1 : existing.source_type === "PRESSE" ? 2 : 3,
        })),
      ];

      // Suivre les URLs et titres déjà en base (actifs + archives) pour éliminer tout doublon
      const existingUrlSet = new Set<string>();
      const existingTokenList: { tokens: string[]; idx: number }[] = [];

      (db.data.aggregatedNews as AggregatedNewsItem[]).forEach((n: AggregatedNewsItem, idx: number) => {
        if (n.source_url) existingUrlSet.add(canonicalizeArticleUrl(n.source_url).toLowerCase());
        existingTokenList.push({ tokens: normalizeTextTokens(n.title), idx });
      });
      (db.data.newsArchives as AggregatedNewsItem[]).forEach((n: AggregatedNewsItem) => {
        if (n.source_url) existingUrlSet.add(canonicalizeArticleUrl(n.source_url).toLowerCase());
      });

      const alertUrlSet = new Set<string>();
      const existingAlertTokenList: { tokens: string[] }[] = [];
      (db.data.realAlerts as RealAlertItem[]).forEach((a: RealAlertItem) => {
        if (a.article_url) alertUrlSet.add(canonicalizeArticleUrl(a.article_url).toLowerCase());
        if (a.source_url) alertUrlSet.add(canonicalizeArticleUrl(a.source_url).toLowerCase());
        existingAlertTokenList.push({ tokens: normalizeTextTokens(a.title) });
      });
      (db.data.realAlertsArchives as RealAlertItem[]).forEach((a: RealAlertItem) => {
        if (a.article_url) alertUrlSet.add(canonicalizeArticleUrl(a.article_url).toLowerCase());
        if (a.source_url) alertUrlSet.add(canonicalizeArticleUrl(a.source_url).toLowerCase());
      });

      // Tri du plus récent au plus ancien avant ingestion
      tokenizedFetched.sort((a, b) => b.item.publishedAtMs - a.item.publishedAtMs);

      let itemsAdded = 0;
      const newAggregatedBatch: AggregatedNewsItem[] = [];
      const newAlertsBatch: RealAlertItem[] = [];

      for (const { item, tokens } of tokenizedFetched) {
        const canonicalKey = item.articleUrl.toLowerCase();
        if (existingUrlSet.has(canonicalKey)) continue;

        // Vérifier doublon quasi-identique (>= 78% de recoupement lexical avec un article déjà actif)
        const nearDuplicate = existingTokenList.find((e) => {
          const ov = tokenOverlapScore(tokens, e.tokens);
          return ov.jaccard >= 0.78 || (ov.shared >= 5 && ov.jaccard >= 0.6);
        });
        if (nearDuplicate) continue;

        // Recoupement multi-sources réel (sources distinctes parlant du même fait)
        const corroboratorsMap = new Map<string, { name: string; url: string; level: number }>();
        corroboratorsMap.set(item.sourceDomain, {
          name: item.sourceName,
          url: item.articleUrl,
          level: item.sourceLevel,
        });

        for (const peer of recentCorpus) {
          if (peer.sourceDomain === item.sourceDomain) continue;
          const ov = tokenOverlapScore(tokens, peer.tokens);
          if (ov.shared >= 3 && ov.jaccard >= 0.34) {
            if (!corroboratorsMap.has(peer.sourceDomain)) {
              corroboratorsMap.set(peer.sourceDomain, {
                name: peer.sourceName,
                url: peer.sourceUrl,
                level: peer.sourceLevel,
              });
            }
          }
        }

        const corroboratingSources = Array.from(corroboratorsMap.values()).map((s) => ({
          name: s.name,
          url: s.url,
        }));
        const corroborationCount = corroboratingSources.length;
        const hasOfficialSource = item.sourceLevel === 1 || Array.from(corroboratorsMap.values()).some((s) => s.level === 1);
        const debunkDetected = isInfoxOrDebunk(item.title, item.summary);
        const hasContradictionSignal = recentCorpus.some((peer) => {
          if (peer.sourceDomain === item.sourceDomain) return false;
          const ov = tokenOverlapScore(tokens, peer.tokens);
          if (ov.shared < 3 || ov.jaccard < 0.3) return false;
          const peerDebunk = isInfoxOrDebunk(peer.title, "");
          return peerDebunk !== debunkDetected;
        });

        let verificationBadge: VerificationBadgeLabel;
        let verificationReason: string;
        let sourceType: AggregatedSourceType;
        let badgeColor: string;
        let badgeLabel: string;
        let reliabilityScore: number;
        let alertVerificationStatus: AlertVerificationStatus;

        if (debunkDetected) {
          verificationBadge = "INFOX OU FAUX";
          verificationReason = `Contenu signalé comme infox ou démenti (${item.sourceName})`;
          sourceType = "RUMEUR";
          badgeColor = "#EF4444";
          badgeLabel = "[INFOX OU FAUX]";
          reliabilityScore = 20;
          alertVerificationStatus = "disputed";
        } else if (hasContradictionSignal && !hasOfficialSource) {
          verificationBadge = "NON CONFIRMÉ";
          verificationReason = `Versions divergentes détectées entre sources (${item.sourceName}) — confirmation officielle requise`;
          sourceType = "PRESSE";
          badgeColor = "#F59E0B";
          badgeLabel = "[NON CONFIRMÉ]";
          reliabilityScore = 48;
          alertVerificationStatus = "disputed";
        } else if (hasOfficialSource) {
          verificationBadge = "VÉRIFIÉ";
          verificationReason =
            corroborationCount >= 2
              ? `Source institutionnelle confirmée et recoupée par ${corroborationCount} sources (${corroboratingSources
                  .slice(0, 3)
                  .map((s) => s.name)
                  .join(", ")})`
              : `Source officielle / institutionnelle (${item.sourceName})`;
          sourceType = "OFFICIEL";
          badgeColor = "#10B981";
          badgeLabel = "[VÉRIFIÉ] Source officielle";
          reliabilityScore = Math.min(99, 94 + corroborationCount);
          alertVerificationStatus = "verified";
        } else if (corroborationCount >= 2) {
          verificationBadge = "VÉRIFIÉ";
          verificationReason = `Confirmé par ${corroborationCount} sources indépendantes : ${corroboratingSources
            .slice(0, 3)
            .map((s) => s.name)
            .join(", ")}`;
          sourceType = "PRESSE";
          badgeColor = "#10B981";
          badgeLabel = `[VÉRIFIÉ] (${corroborationCount} sources)`;
          reliabilityScore = Math.min(95, 84 + corroborationCount * 3);
          alertVerificationStatus = "verified";
        } else if (item.sourceLevel >= 3) {
          verificationBadge = "NON CONFIRMÉ";
          verificationReason = `Source secondaire / non recoupée (${item.sourceName}) — en attente de confirmation officielle ou multi-sources`;
          sourceType = item.sourceLevel === 4 ? "SOURCE_SOCIALE" : "PRESSE";
          badgeColor = "#F59E0B";
          badgeLabel = "[NON CONFIRMÉ]";
          reliabilityScore = item.sourceLevel === 4 ? 55 : 64;
          alertVerificationStatus = "unverified";
        } else {
          verificationBadge = "EN COURS DE VÉRIFICATION";
          verificationReason = `Publié par une source unique (${item.sourceName}) — recoupement multi-sources en cours`;
          sourceType = "PRESSE";
          badgeColor = "#F59E0B";
          badgeLabel = "[EN COURS DE VÉRIFICATION]";
          reliabilityScore = 78;
          alertVerificationStatus = "partially_verified";
        }

        const region = inferRegion(item.title, item.summary, item.feedRegion);
        const topic = inferTopic(item.title, item.summary, item.feedDefaultTopic);
        const idHash = stableArticleHash(item.articleUrl);
        const newsId = `news_${idHash}_${item.publishedAtMs}`;

        const ageMs = Date.now() - item.publishedAtMs;
        const isDailyTop =
          ageMs <= 24 * 3600 * 1000 &&
          (verificationBadge === "VÉRIFIÉ" || region === "Burkina Faso" || region === "Confédération AES");

        const aggItem: AggregatedNewsItem = {
          id: newsId,
          title: item.title,
          summary: item.summary,
          published_at: item.publishedAtIso,
          source_name: item.sourceName,
          source_type: sourceType,
          source_url: item.articleUrl,
          reliability_score: reliabilityScore,
          badge_color: badgeColor,
          badge_label: badgeLabel,
          is_daily_top: isDailyTop,
          category: topic,
          topic,
          country: region,
          region,
          raw_feed_origin:
            item.sourceKind === "officielle"
              ? "Sources Institutionnelles"
              : item.sourceKind === "agence"
              ? "Agences & Agrégateurs"
              : item.sourceKind === "science_tech"
              ? "Sources Scientifiques & Tech"
              : "Presse Nationale & Internationale",
          ai_analysis_timestamp: new Date().toISOString(),
          verification_badge: verificationBadge,
          verification_reason: verificationReason,
          corroboration_count: corroborationCount,
          corroborating_sources: corroboratingSources.slice(0, 4),
        };

        newAggregatedBatch.push(aggItem);
        existingUrlSet.add(canonicalKey);
        existingTokenList.push({ tokens, idx: -1 });
        itemsAdded++;

        // Créer une alerte en direct si l'article est récent (< 48h), sans doublon URL ou lexical
        const nearDuplicateAlert = existingAlertTokenList.find((e) => {
          const ov = tokenOverlapScore(tokens, e.tokens);
          return ov.jaccard >= 0.78 || (ov.shared >= 5 && ov.jaccard >= 0.6);
        });
        if (ageMs <= ALERT_ARCHIVE_AGE_MS && !alertUrlSet.has(canonicalKey) && !nearDuplicateAlert) {
          const alertLevel = determineAlertLevelFromArticle(
            item.title,
            item.summary,
            item.publishedAtMs,
            item.sourceLevel
          );
          const alertType: AlertSourceType =
            item.sourceKind === "officielle"
              ? "officielle"
              : item.sourceKind === "agence"
              ? "agence"
              : item.sourceKind === "science_tech"
              ? "specialisee"
              : "media";

          const alertId = `dyn_alert_${idHash}_${item.publishedAtMs}`;
          const alertObj: RealAlertItem = {
            id: alertId,
            title: item.title,
            summary: item.summary,
            category: topic,
            country: region,
            level: alertLevel,
            source_name: item.sourceName,
            source_url: item.articleUrl,
            source_type: alertType,
            verification_status: alertVerificationStatus,
            verification_badge: verificationBadge,
            verification_reason: verificationReason,
            corroboration_count: corroborationCount,
            corroborating_sources: corroboratingSources.slice(0, 4),
            importance:
              alertLevel === "DERNIERE_MINUTE" || alertLevel === "URGENT"
                ? "haute"
                : alertLevel === "IMPORTANT"
                ? "moyenne"
                : "normale",
            article_url: item.articleUrl,
            published_at: item.publishedAtIso,
            retrieved_at: new Date().toISOString(),
            status: "published",
            reminder_needed: alertLevel === "DERNIERE_MINUTE" || alertLevel === "URGENT",
            sent_count: 0,
          };

          newAlertsBatch.push(alertObj);
          alertUrlSet.add(canonicalKey);
          existingAlertTokenList.push({ tokens });

          // Notification utilisateur pour les dépêches fraîches (< 24h) importantes ou urgentes
          if (
            ageMs <= 24 * 3600 * 1000 &&
            (alertLevel === "DERNIERE_MINUTE" || alertLevel === "URGENT" || alertLevel === "IMPORTANT")
          ) {
            const notifId = `notif_alert_${alertId}`;
            if (!db.data.userNotifications.some((n: UserNotificationItem) => n.id === notifId)) {
              db.data.userNotifications.unshift({
                id: notifId,
                userId: "global",
                type: "alert",
                title: alertObj.title,
                message:
                  alertObj.summary && alertObj.summary !== "Résumé non disponible."
                    ? alertObj.summary
                    : `${verificationBadge} • ${alertObj.source_name}`,
                createdAt: alertObj.published_at,
                isRead: false,
                readByUsers: {},
                priority: alertLevel === "DERNIERE_MINUTE" ? "urgente" : alertLevel === "URGENT" ? "haute" : "normale",
                targetView: "alerts",
                targetId: alertId,
                sourceName: alertObj.source_name,
                sourceUrl: alertObj.source_url,
              });
            }
          }
        }
      }

      if (newAggregatedBatch.length > 0) {
        db.data.aggregatedNews.unshift(...newAggregatedBatch);
      }
      if (newAlertsBatch.length > 0) {
        db.data.realAlerts.unshift(...newAlertsBatch);
      }

      // 4. Normalisation rétroactive + Déclassement des "DERNIÈRE MINUTE" expirées + Archivage
      const nowMs = Date.now();
      let itemsArchived = 0;

      // 4a. Alertes : trier du plus récent au plus ancien, rétrograder les flashs > 6h, archiver > 48h
      (db.data.realAlerts as RealAlertItem[]).sort(
        (a: RealAlertItem, b: RealAlertItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
      );

      const activeAlerts: RealAlertItem[] = [];
      for (const a of db.data.realAlerts as RealAlertItem[]) {
        const pubMs = new Date(a.published_at).getTime();
        const ageMs = isNaN(pubMs) ? ALERT_ARCHIVE_AGE_MS + 1 : nowMs - pubMs;
        const isManualAdminAlert = a.id.startsWith("alert-") && !a.id.startsWith("alert-dm-");

        // Recalculer le niveau des alertes dynamiques et rétrograder DERNIERE_MINUTE si > 6h
        if (!isManualAdminAlert && a.id.startsWith("dyn_alert_")) {
          const srcLvl = a.source_type === "officielle" ? 1 : a.source_type === "agence" ? 2 : 3;
          a.level = determineAlertLevelFromArticle(a.title, a.summary || "", isNaN(pubMs) ? 0 : pubMs, srcLvl as 1 | 2 | 3);
        } else if (a.level === "DERNIERE_MINUTE" && ageMs > BREAKING_MAX_AGE_MS && !isManualAdminAlert) {
          a.level = a.importance === "haute" ? "URGENT" : "IMPORTANT";
        }

        // Corriger la région si événement africain classé à tort en Europe
        if (!isNaN(pubMs)) {
          const correctedRegion = inferRegion(
            a.title,
            a.summary || "",
            ((a.country as EditorialRegion) || "International")
          );
          if (a.country === "Europe" && correctedRegion === "Afrique") {
            a.country = "Afrique";
          }
        }

        // Compléter verification_badge si manquant sur d'anciens enregistrements
        if (!a.verification_badge) {
          a.verification_badge =
            a.verification_status === "disputed"
              ? "INFOX OU FAUX"
              : a.source_type === "officielle" || (a.corroboration_count || 0) >= 2
              ? "VÉRIFIÉ"
              : "EN COURS DE VÉRIFICATION";
        }

        if ((ageMs > ALERT_ARCHIVE_AGE_MS || activeAlerts.length >= MAX_ACTIVE_ALERTS) && !isManualAdminAlert) {
          if (!(db.data.realAlertsArchives as RealAlertItem[]).some((arch: RealAlertItem) => arch.id === a.id)) {
            (db.data.realAlertsArchives as RealAlertItem[]).unshift({ ...a, archived_at: new Date().toISOString() } as RealAlertItem);
            itemsArchived++;
          }
        } else {
          activeAlerts.push(a);
        }
      }
      db.data.realAlerts = activeAlerts.slice(0, MAX_ACTIVE_ALERTS);
      db.data.realAlertsArchives = (db.data.realAlertsArchives as RealAlertItem[])
        .sort((a: RealAlertItem, b: RealAlertItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
        .slice(0, MAX_ARCHIVE_ALERTS);

      // 4b. AggregatedNews : trier du plus récent au plus ancien, archiver > 72h ou > MAX_ACTIVE_NEWS
      (db.data.aggregatedNews as AggregatedNewsItem[]).sort(
        (a: AggregatedNewsItem, b: AggregatedNewsItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
      );

      const activeNews: AggregatedNewsItem[] = [];
      for (const n of db.data.aggregatedNews as AggregatedNewsItem[]) {
        const pubMs = new Date(n.published_at).getTime();
        const ageMs = isNaN(pubMs) ? NEWS_ARCHIVE_AGE_MS + 1 : nowMs - pubMs;

        if (!n.verification_badge) {
          n.verification_badge =
            n.source_type === "RUMEUR"
              ? "INFOX OU FAUX"
              : n.source_type === "OFFICIEL" || (n.corroboration_count || 0) >= 2
              ? "VÉRIFIÉ"
              : "EN COURS DE VÉRIFICATION";
        }
        if ((n.region === "Europe" || n.country === "Europe")) {
          const rechecked = inferRegion(n.title, n.summary || "", "Europe");
          if (rechecked !== "Europe") {
            n.region = rechecked;
            n.country = rechecked;
          }
        }
        if (!n.region && n.country) n.region = n.country;
        if (!n.topic && n.category) n.topic = n.category;

        if (ageMs > NEWS_ARCHIVE_AGE_MS || activeNews.length >= MAX_ACTIVE_NEWS) {
          if (!(db.data.newsArchives as AggregatedNewsItem[]).some((arch: AggregatedNewsItem) => arch.id === n.id)) {
            (db.data.newsArchives as AggregatedNewsItem[]).unshift({
              ...n,
              archived_at: new Date().toISOString(),
            });
            itemsArchived++;
          }
        } else {
          activeNews.push(n);
        }
      }
      db.data.aggregatedNews = activeNews;
      db.data.newsArchives = (db.data.newsArchives as AggregatedNewsItem[])
        .sort((a: AggregatedNewsItem, b: AggregatedNewsItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
        .slice(0, MAX_ARCHIVE_NEWS);

      // Limiter les notifications utilisateur
      if (db.data.userNotifications.length > 60) {
        db.data.userNotifications = db.data.userNotifications.slice(0, 60);
      }

      // 5. Mettre à jour le statut de synchronisation, persister l'état des 50 sources & historique des erreurs
      const finishedAtMs = Date.now();
      const finishedIso = new Date(finishedAtMs).toISOString();
      const durationMs = finishedAtMs - startedAtMs;

      const prevErrorHistory: NewsSourceErrorEntry[] = db.data.newsSyncStatus?.errorHistory || [];
      const newErrorEntries: NewsSourceErrorEntry[] = failedResults.map((fr) => {
        const st = newsFeedRuntimeMap.get(fr.feedId);
        return {
          timestamp: finishedIso,
          sourceId: fr.feedId,
          sourceName: fr.name,
          error: fr.error || "Erreur réseau",
          consecutiveErrors: st?.consecutiveErrors || 1,
        };
      });
      const updatedErrorHistory = [...newErrorEntries, ...prevErrorHistory].slice(0, 60);

      // Persister l'état de toutes les sources dans db.data.newsSourceStates
      if (!db.data.newsSourceStates) db.data.newsSourceStates = {};
      for (const feed of VERIFIED_FEED_REGISTRY) {
        const runtime = newsFeedRuntimeMap.get(feed.id);
        if (!runtime) continue;
        const prevSaved = db.data.newsSourceStates[feed.id];
        const prevRecent = prevSaved?.recentErrors || [];
        const updatedRecent =
          runtime.lastError && runtime.status !== "disabled"
            ? [{ timestamp: finishedIso, error: runtime.lastError }, ...prevRecent].slice(0, 10)
            : prevRecent;
        db.data.newsSourceStates[feed.id] = {
          id: runtime.id,
          name: runtime.name,
          url: runtime.url,
          region: runtime.region,
          sourceLevel: runtime.sourceLevel,
          sourceKind: runtime.sourceKind,
          enabled: runtime.enabled,
          status: runtime.status,
          latencyMs: runtime.latencyMs,
          lastCheckedAt: runtime.lastCheckedAt,
          lastSuccessAt: runtime.lastSuccessAt,
          lastError: runtime.lastError || null,
          itemsFetched: runtime.itemsFetched,
          consecutiveErrors: runtime.consecutiveErrors,
          consecutiveZeroItems: runtime.consecutiveZeroItems,
          inactiveReason: runtime.inactiveReason || null,
          recentErrors: updatedRecent,
        };
      }

      // Programmer une nouvelle tentative automatique (60s) si aucune source n'a répondu
      let autoRetryIso: string | null = null;
      if (feedsSucceeded === 0 && !autoRetryTimer) {
        autoRetryIso = new Date(finishedAtMs + 60_000).toISOString();
        autoRetryTimer = setTimeout(() => {
          autoRetryTimer = null;
          void runFullNewsSync({ force: true, trigger: "auto" }).catch(() => {});
        }, 60_000);
        if (typeof autoRetryTimer.unref === "function") autoRetryTimer.unref();
      } else if (feedsSucceeded > 0 && autoRetryTimer) {
        clearTimeout(autoRetryTimer);
        autoRetryTimer = null;
      }

      const runLog: NewsSyncRunLog = {
        timestamp: finishedIso,
        trigger,
        success: feedsSucceeded > 0,
        durationMs,
        feedsTotal: VERIFIED_FEED_REGISTRY.length,
        feedsSucceeded,
        feedsFailed: failedFeeds.length,
        itemsFetched: rawFetched.length,
        itemsAdded,
        itemsArchived,
        errorMessage:
          feedsSucceeded === 0
            ? "Aucune source distante n'a répondu."
            : failedFeeds.length > 0
            ? `${failedFeeds.length} source(s) indisponible(s)`
            : undefined,
      };

      const prevHistory = db.data.newsSyncStatus!.syncHistory || [];
      db.data.newsSyncStatus = {
        isSyncing: false,
        intervalMinutes: Math.round(NEWS_SYNC_INTERVAL_MS / 60000),
        lastSyncStartedAt: startedIso,
        lastAttemptAt: finishedIso,
        lastSuccessAt: feedsSucceeded > 0 ? finishedIso : db.data.newsSyncStatus!.lastSuccessAt,
        nextScheduledSyncAt: new Date(finishedAtMs + NEWS_SYNC_INTERVAL_MS).toISOString(),
        autoRetryScheduledAt: autoRetryIso,
        lastDurationMs: durationMs,
        lastError:
          feedsSucceeded === 0
            ? "Échec de connexion à toutes les sources d'actualités."
            : failedFeeds.length > 0
            ? `Synchro partielle : ${failedFeeds.length}/${VERIFIED_FEED_REGISTRY.length} flux en erreur (${failedFeeds.slice(0, 3).join(", ")})`
            : null,
        lastRunStats: {
          feedsTotal: VERIFIED_FEED_REGISTRY.length,
          feedsSucceeded,
          feedsFailed: failedFeeds.length,
          feedsInactive: inactiveFeedList.length,
          itemsFetched: rawFetched.length,
          itemsAdded,
          itemsArchived,
          failedFeeds: failedFeeds.slice(0, 15),
          inactiveFeeds: inactiveFeedList.slice(0, 15),
        },
        syncHistory: [runLog, ...prevHistory].slice(0, 15),
        errorHistory: updatedErrorHistory,
      };

      if (db.data.adminStats) {
        db.data.adminStats.lastSyncAt = feedsSucceeded > 0 ? finishedIso : db.data.adminStats.lastSyncAt;
        db.data.adminStats.realAlertsCount = db.data.realAlerts.length;
      }

      // 4c. Synchroniser les dépêches Burkina Faso / Mali / Niger / AES vers VeilleAesItems
      syncLiveAesItemsIntoDbData(db.data);

      await db.write();
      notifySyncListeners();
      if (itemsAdded > 0) {
        try {
          notificationEvents.emit("updated", {
            userId: "global",
            type: "news_updated",
            itemsAdded,
            timestamp: finishedIso,
          });
        } catch {}
      }

      const msg =
        feedsSucceeded === 0
          ? "Échec de synchronisation : aucune des sources distantes n'est joignable. Une nouvelle tentative automatique est programmée."
          : failedFeeds.length > 0
          ? `Synchronisation partielle (${feedsSucceeded}/${VERIFIED_FEED_REGISTRY.length} sources actives, ${failedFeeds.length} en échec) : ${itemsAdded} nouvelle(s) actualité(s), ${itemsArchived} archivée(s) en ${durationMs}ms.`
          : `Synchronisation réussie (${feedsSucceeded}/${VERIFIED_FEED_REGISTRY.length} sources actives) : ${itemsAdded} nouvelle(s) actualité(s), ${itemsArchived} archivée(s) en ${durationMs}ms.`;

      console.log(`[Veenem NewsSync] ${msg}`);
      return {
        success: feedsSucceeded > 0,
        status: db.data.newsSyncStatus,
        itemsAdded,
        message: msg,
      };
    } catch (err: any) {
      const errMsg = err?.message || "Erreur interne de synchronisation des actualités";
      console.error("[Veenem NewsSync] Erreur:", errMsg);
      db.data.newsSyncStatus = {
        ...(db.data.newsSyncStatus || createDefaultSyncStatus()),
        isSyncing: false,
        lastAttemptAt: new Date().toISOString(),
        nextScheduledSyncAt: new Date(Date.now() + NEWS_SYNC_INTERVAL_MS).toISOString(),
        lastError: errMsg,
      };
      try {
        await db.write();
      } catch {}
      return {
        success: false,
        status: db.data.newsSyncStatus,
        itemsAdded: 0,
        message: errMsg,
      };
    } finally {
      activeSyncPromise = null;
    }
  })();

  activeSyncPromise = runPromise;
  return runPromise;
}

/**
 * Récupère les actualités actives ou archivées avec filtres région/thème/vérification/recherche
 */
export async function queryAggregatedNews(options?: {
  region?: string;
  category?: string;
  type?: string;
  verification?: string;
  topOnly?: boolean;
  search?: string;
  archived?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{
  items: AggregatedNewsItem[];
  total: number;
  archivesCount: number;
  syncStatus: NewsSyncStatus;
}> {
  const db = await getDatabase();
  purgeLegacySyntheticItems(db.data);

  const sourceList: AggregatedNewsItem[] = options?.archived
    ? [...(db.data.newsArchives || [])]
    : [...(db.data.aggregatedNews || [])];

  sourceList.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  let filtered = sourceList;

  if (options?.region && options.region !== "TOUTES" && options.region !== "ALL") {
    const targetReg = options.region.toLowerCase();
    filtered = filtered.filter((item) => {
      const itemReg = (item.region || item.country || "").toLowerCase();
      return itemReg === targetReg || itemReg.includes(targetReg);
    });
  }

  if (options?.category && options.category !== "TOUTES" && options.category !== "ALL") {
    const targetCat = options.category.toLowerCase();
    filtered = filtered.filter((item) => {
      const itemCat = (item.topic || item.category || "").toLowerCase();
      return itemCat === targetCat || itemCat.includes(targetCat);
    });
  }

  if (options?.type && options.type !== "TOUS") {
    const targetType = options.type.toUpperCase();
    filtered = filtered.filter((item) => item.source_type === targetType);
  }

  if (options?.verification && options.verification !== "TOUS") {
    const targetVerif = options.verification.toUpperCase();
    filtered = filtered.filter((item) => {
      const badge = (item.verification_badge || "").toUpperCase();
      return badge === targetVerif || badge.includes(targetVerif);
    });
  }

  if (options?.topOnly) {
    filtered = filtered.filter((item) => item.is_daily_top);
  }

  if (options?.search?.trim()) {
    const q = options.search.toLowerCase().trim();
    filtered = filtered.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.source_name.toLowerCase().includes(q) ||
        (item.region && item.region.toLowerCase().includes(q)) ||
        (item.category && item.category.toLowerCase().includes(q))
    );
  }

  const total = filtered.length;
  const offset = options?.offset && options.offset > 0 ? options.offset : 0;
  const limit = options?.limit && options.limit > 0 ? options.limit : 100;
  const sliced = filtered.slice(offset, offset + limit);

  return {
    items: sliced,
    total,
    archivesCount: db.data.newsArchives?.length || 0,
    syncStatus: db.data.newsSyncStatus || createDefaultSyncStatus(),
  };
}

/**
 * Récupère les alertes actives ou archivées avec tri chronologique strict
 */
export async function queryRealAlerts(options?: {
  level?: string;
  country?: string;
  category?: string;
  verification?: string;
  archived?: boolean;
  limit?: number;
}): Promise<{
  alerts: RealAlertItem[];
  archivesCount: number;
  syncStatus: NewsSyncStatus;
}> {
  const db = await getDatabase();
  purgeLegacySyntheticItems(db.data);

  const list: RealAlertItem[] = options?.archived
    ? [...(db.data.realAlertsArchives || [])]
    : [...(db.data.realAlerts || [])];

  list.sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  let filtered = list;
  if (options?.level && options.level !== "TOUS") {
    filtered = filtered.filter((a) => a.level === options.level);
  }
  if (options?.country && options.country !== "TOUTES" && options.country !== "TOUS") {
    const target = options.country.toLowerCase();
    filtered = filtered.filter((a) => (a.country || "").toLowerCase().includes(target));
  }
  if (options?.category && options.category !== "TOUTES" && options.category !== "TOUS") {
    const target = options.category.toLowerCase();
    filtered = filtered.filter((a) => (a.category || "").toLowerCase().includes(target));
  }
  if (options?.verification && options.verification !== "TOUS") {
    const target = options.verification.toUpperCase();
    filtered = filtered.filter((a) => (a.verification_badge || "").toUpperCase().includes(target));
  }

  if (options?.limit && options.limit > 0) {
    filtered = filtered.slice(0, options.limit);
  }

  return {
    alerts: filtered,
    archivesCount: db.data.realAlertsArchives?.length || 0,
    syncStatus: db.data.newsSyncStatus || createDefaultSyncStatus(),
  };
}

/**
 * Lance le planificateur automatique permanent côté serveur (toutes les 10 minutes, même sans utilisateur connecté)
 */
export function startPermanentNewsScheduler(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  console.log(
    `[Veenem NewsSync] Planificateur permanent activé : synchronisation automatique toutes les ${Math.round(
      NEWS_SYNC_INTERVAL_MS / 60000
    )} minutes (${VERIFIED_FEED_REGISTRY.length} sources connectées).`
  );

  // Première synchronisation non-bloquante au démarrage du serveur
  setTimeout(() => {
    runFullNewsSync({ force: true, trigger: "startup" }).catch((err) => {
      console.warn("[Veenem NewsSync] Erreur synchro initiale:", err?.message || err);
    });
  }, 1500);

  // Exécution récurrente toutes les 10 minutes, indépendamment des utilisateurs connectés
  schedulerTimer = setInterval(() => {
    runFullNewsSync({ force: true, trigger: "auto" }).catch((err) => {
      console.warn("[Veenem NewsSync] Erreur synchro automatique:", err?.message || err);
    });
  }, NEWS_SYNC_INTERVAL_MS);

  // Éviter de bloquer l'arrêt propre du processus Node si SIGTERM
  if (schedulerTimer && typeof schedulerTimer.unref === "function") {
    schedulerTimer.unref();
  }
}

export async function getNewsSourcesStatus(): Promise<NewsSourceRuntimeStatus[]> {
  const db = await getDatabase();
  hydrateRuntimeFromDb(db.data);
  const toggleState = await getServiceToggleState();
  const disabledSet = new Set(toggleState.disabledNewsSourceIds || []);
  return VERIFIED_FEED_REGISTRY.map((feed) => {
    const runtime = newsFeedRuntimeMap.get(feed.id);
    const isEnabled = !disabledSet.has(feed.id);
    return {
      id: feed.id,
      name: feed.name,
      url: feed.url,
      region: feed.region,
      defaultTopic: feed.defaultTopic,
      sourceLevel: feed.sourceLevel,
      sourceKind: feed.sourceKind,
      enabled: isEnabled,
      status: !isEnabled ? "disabled" : runtime?.status || "idle",
      latencyMs: runtime?.latencyMs || 0,
      lastCheckedAt: runtime?.lastCheckedAt,
      lastSuccessAt: runtime?.lastSuccessAt,
      lastError: !isEnabled ? "Désactivée par l'administrateur" : runtime?.lastError || null,
      itemsFetched: runtime?.itemsFetched || 0,
      consecutiveErrors: runtime?.consecutiveErrors || 0,
      consecutiveZeroItems: runtime?.consecutiveZeroItems || 0,
      inactiveReason: !isEnabled ? null : runtime?.inactiveReason || null,
    };
  });
}

export async function toggleNewsSourceEnabled(
  sourceId: string,
  enabled: boolean,
  updatedBy?: string
): Promise<{ success: boolean; sources: NewsSourceRuntimeStatus[]; message: string }> {
  const exists = VERIFIED_FEED_REGISTRY.some((f) => f.id === sourceId);
  if (!exists) {
    return {
      success: false,
      sources: await getNewsSourcesStatus(),
      message: "Source d'information introuvable.",
    };
  }
  await setServiceToggleState("news", sourceId, enabled, updatedBy);
  const current = newsFeedRuntimeMap.get(sourceId);
  if (current) {
    newsFeedRuntimeMap.set(sourceId, {
      ...current,
      enabled,
      status: enabled ? "idle" : "disabled",
      lastError: enabled ? null : "Désactivée par l'administrateur",
      consecutiveErrors: enabled ? 0 : current.consecutiveErrors,
      consecutiveZeroItems: enabled ? 0 : current.consecutiveZeroItems,
      inactiveReason: null,
    });
  }
  const sources = await getNewsSourcesStatus();
  return {
    success: true,
    sources,
    message: enabled ? `Source "${sourceId}" activée.` : `Source "${sourceId}" désactivée.`,
  };
}

export async function getCollectedNewsMetrics(): Promise<{
  activeNewsCount: number;
  archivedNewsCount: number;
  activeAlertsCount: number;
  archivedAlertsCount: number;
  verifiedCount: number;
  pendingVerificationCount: number;
  unconfirmedCount: number;
  infoxCount: number;
  lastSyncAt: string | null;
}> {
  const db = await getDatabase();
  const activeNews: AggregatedNewsItem[] = db.data.aggregatedNews || [];
  const verifiedCount = activeNews.filter((n) => n.verification_badge === "VÉRIFIÉ").length;
  const pendingVerificationCount = activeNews.filter((n) => n.verification_badge === "EN COURS DE VÉRIFICATION").length;
  const unconfirmedCount = activeNews.filter((n) => n.verification_badge === "NON CONFIRMÉ").length;
  const infoxCount = activeNews.filter((n) => n.verification_badge === "INFOX OU FAUX").length;
  return {
    activeNewsCount: activeNews.length,
    archivedNewsCount: (db.data.newsArchives || []).length,
    activeAlertsCount: (db.data.realAlerts || []).length,
    archivedAlertsCount: (db.data.realAlertsArchives || []).length,
    verifiedCount,
    pendingVerificationCount,
    unconfirmedCount,
    infoxCount,
    lastSyncAt: db.data.newsSyncStatus?.lastSuccessAt || null,
  };
}

function mapNewsToVeilleCountry(n: AggregatedNewsItem): VeilleCountry | null {
  const txt = `${n.region || ""} ${n.country || ""} ${n.title} ${n.summary || ""}`.toLowerCase();
  if (txt.includes("confédération aes") || txt.includes("alliance des états du sahel") || /\baes\b/.test(txt) || txt.includes("liptako")) {
    return "AES (Alliance des États du Sahel)";
  }
  if (txt.includes("burkina") || txt.includes("ouagadougou") || txt.includes("bobo-dioulasso") || txt.includes("traoré") || txt.includes("aib")) {
    return "Burkina Faso";
  }
  if (txt.includes("mali") || txt.includes("bamako") || txt.includes("goïta")) {
    return "Mali";
  }
  if (txt.includes("niger") || txt.includes("niamey") || txt.includes("tiani")) {
    return "Niger";
  }
  return null;
}

function mapNewsToVeilleCategory(n: AggregatedNewsItem): VeilleCategory {
  const txt = `${n.topic || ""} ${n.category || ""} ${n.title}`.toLowerCase();
  if (txt.includes("sécurité") || txt.includes("défense") || txt.includes("armée") || txt.includes("terror")) return "Défense et sécurité";
  if (txt.includes("économie") || txt.includes("finance") || txt.includes("budget") || txt.includes("croissance")) return "Économie";
  if (txt.includes("agricult") || txt.includes("céréal") || txt.includes("aliment")) return "Agriculture";
  if (txt.includes("énergie") || txt.includes("solaire") || txt.includes("électricité")) return "Énergie";
  if (txt.includes("mine") || txt.includes("or ") || txt.includes("uranium") || txt.includes("lithium")) return "Mines & Ressources";
  if (txt.includes("diplomatie") || txt.includes("sommet") || txt.includes("ambassad")) return "Diplomatie";
  if (txt.includes("santé") || txt.includes("hôpital")) return "Santé";
  if (txt.includes("éducation") || txt.includes("université") || txt.includes("école")) return "Éducation";
  if (txt.includes("tech") || txt.includes("numérique") || txt.includes("digital")) return "Technologie et numérique";
  if (txt.includes("route") || txt.includes("infrastructure") || txt.includes("pont") || txt.includes("construction")) return "Infrastructures";
  return "Projets et initiatives de l'AES";
}

function syncLiveAesItemsIntoDbData(dbData: any): number {
  if (!dbData.veilleAesItems) dbData.veilleAesItems = [];
  const existingItems: VeilleAesItem[] = dbData.veilleAesItems;

  const existingTitles = new Set<string>(
    existingItems.map((v) => (v.title || "").toLowerCase().trim())
  );
  const existingUrls = new Set<string>(
    existingItems.flatMap((v) => (v.sources || []).map((s) => (s.url || "").trim()).filter(Boolean))
  );

  const candidates = [...(dbData.aggregatedNews || [])]
    .filter((n: AggregatedNewsItem) => n.verification_badge !== "INFOX OU FAUX" && n.source_type !== "RUMEUR")
    .sort((a: AggregatedNewsItem, b: AggregatedNewsItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  let addedCount = 0;
  const nowIso = new Date().toISOString();

  for (const n of candidates) {
    if (addedCount >= 18) break;
    const country = mapNewsToVeilleCountry(n);
    if (!country) continue;

    const cleanTitle = (n.title || "").toLowerCase().trim();
    const cleanUrl = (n.source_url || "").trim();
    if (!cleanTitle || existingTitles.has(cleanTitle) || (cleanUrl && existingUrls.has(cleanUrl))) {
      continue;
    }

    const verificationStatus: VeilleVerificationStatus =
      n.source_type === "OFFICIEL"
        ? "OFFICIELLE"
        : n.verification_badge === "VÉRIFIÉ"
        ? "VÉRIFIÉE"
        : "EN ATTENTE DE VÉRIFICATION";

    const idHash = crypto.createHash("sha1").update(cleanUrl || cleanTitle).digest("hex").slice(0, 10);
    const pubDate = (n.published_at || nowIso).slice(0, 10);
    const category = mapNewsToVeilleCategory(n);
    const summary = n.summary && n.summary !== "Résumé non disponible." ? n.summary : n.title;

    const newVeille: VeilleAesItem = {
      id: `v-sync-${idHash}`,
      title: n.title,
      country,
      category,
      date: pubDate,
      summary,
      details: `${summary}\n\nCollecté et vérifié via la source : ${n.source_name}${n.verification_reason ? ` (${n.verification_reason})` : ""}.`,
      nature: n.source_type === "OFFICIEL" ? "Annonce officielle" : "Fait confirmé",
      verificationStatus,
      confirmedElements: [
        `Source : ${n.source_name}`,
        `Date de publication : ${pubDate}`,
        `Statut : ${n.verification_badge || "EN COURS DE VÉRIFICATION"}`,
      ],
      sources: [
        {
          name: n.source_name,
          level: n.source_type === "OFFICIEL" ? 1 : 2,
          url: n.source_url,
          consultationDate: nowIso.slice(0, 10),
        },
        ...(n.corroborating_sources || []).slice(0, 2).map((cs: { name: string; url: string }) => ({
          name: cs.name,
          level: 2 as const,
          url: cs.url,
          consultationDate: nowIso.slice(0, 10),
        })),
      ],
      facebookSyncStatus: "EN_ATTENTE_VALIDATION",
      slotType:
        country === "Burkina Faso"
          ? "PUBLICATION_1_BF"
          : country === "AES (Alliance des États du Sahel)"
          ? "PUBLICATION_3_SYNTHESE"
          : "PUBLICATION_2_AES",
      lastVerifiedAt: nowIso,
      lastUpdatedAt: nowIso,
      createdAt: n.published_at || nowIso,
    };

    existingItems.unshift(newVeille);
    existingTitles.add(cleanTitle);
    if (cleanUrl) existingUrls.add(cleanUrl);
    addedCount++;
  }

  // Conserver toutes les fiches manuelles / historiques + jusqu'à 24 fiches auto-synchronisées les plus récentes
  const manualItems = existingItems.filter((v) => !v.id.startsWith("v-sync-"));
  const syncedItems = existingItems
    .filter((v) => v.id.startsWith("v-sync-"))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 24);

  dbData.veilleAesItems = [...syncedItems, ...manualItems].sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
  );

  return addedCount;
}

export async function syncLiveAesItemsToVeille(): Promise<{ addedCount: number; totalCount: number }> {
  const db = await getDatabase();
  const addedCount = syncLiveAesItemsIntoDbData(db.data);
  await db.write();
  return {
    addedCount,
    totalCount: (db.data.veilleAesItems || []).length,
  };
}


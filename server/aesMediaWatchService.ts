import crypto from "node:crypto";
import { GoogleGenAI } from "@google/genai";
import {
  getDatabase,
  createUserNotification,
  createRealAlert,
  type AesMediaCountry,
  type AesMediaSector,
  type AesMediaFormat,
  type AesMediaContentCategory,
  type AesVerificationMention,
  type AesMediaSourceRecord,
  type AesMediaItem,
  type AesTranscriptAnalysis,
  type AesContradictingVersion,
  type AesMediaSyncStatus,
  type AesMediaSyncRunLog,
  type AesMediaDashboardStats,
} from "./db.ts";
import { stripHtmlTags, decodeHtmlEntities } from "./contentSanitizer.ts";
import { runGeminiCascade } from "./geminiRetry.ts";

/**
 * SERVICE DE VEILLE MÉDIATIQUE INTÉGRALE ET PERMANENTE DE L'AES — VEENEM (BMT26)
 *
 * Couverture géographique : Burkina Faso, Mali, Niger, Confédération AES
 * Sources : Chaînes TV publiques & privées, radios, agences nationales, institutions, portails d'information
 * Règles strictes :
 *  - Zéro simulation, zéro donnée inventée, zéro statut "Opérationnel" sans sonde réelle réussie
 *  - Transcription et analyse en français (distinction stricte citation exacte vs résumé fidèle)
 *  - Détection automatique des confirmations multi-sources et des informations contradictoires
 *  - Archivage pérenne multi-annuel + planificateur autonome 24h/24
 */

export const AES_MEDIA_SYNC_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes (24h/24)
const FETCH_TIMEOUT_MS = 8500;
const MAX_ACTIVE_ITEMS = 350;
const ACTIVE_WINDOW_MS = 30 * 24 * 3600 * 1000; // 30 jours actifs -> reste archivé sans suppression
const MAX_ARCHIVE_ITEMS = 5000;

let aesSchedulerStarted = false;
let aesSchedulerTimer: ReturnType<typeof setInterval> | null = null;
let activeAesSyncPromise: Promise<AesMediaSyncResult> | null = null;

export interface AesMediaSyncResult {
  success: boolean;
  message: string;
  status: AesMediaSyncStatus;
  stats: AesMediaDashboardStats;
  itemsAdded: number;
  transcriptionsGenerated: number;
}

/**
 * Catalogue officiel de départ — Médias publics & privés (BF, Mali, Niger, Confédération AES)
 * Chaque source est sondée réellement côté serveur ; les sources injoignables remontent leur erreur exacte.
 */
const DEFAULT_AES_MEDIA_SOURCES: Array<
  Omit<AesMediaSourceRecord, "status" | "itemsCollectedCount"> & {
    status?: AesMediaSourceRecord["status"];
    itemsCollectedCount?: number;
  }
> = [
  // =====================================
  // BURKINA FASO — MÉDIAS PUBLICS & PRIVÉS
  // =====================================
  {
    id: "rtb_tv_bf",
    name: "RTB Télévision (Radiodiffusion Télévision du Burkina)",
    country: "Burkina Faso",
    sector: "public",
    format: "tv",
    websiteUrl: "https://www.rtb.bf/",
    feedUrl: "https://www.rtb.bf/index.php?rest_route=/wp/v2/posts&categories=32,27,6&per_page=15",
    feedType: "wp_rest",
    youtubeChannelUrl: "https://www.youtube.com/@rtburkina",
    streamOrReplayUrl: "https://www.rtb.bf/",
    active: true,
    addedBy: "system",
    notes: "Journaux Télévisés (13H/20H), Éditions spéciales & Émissions TV publiques.",
  },
  {
    id: "rtb_yt_bf",
    name: "RTB Officiel (Chaîne Vidéo & Reportages)",
    country: "Burkina Faso",
    sector: "public",
    format: "tv",
    websiteUrl: "https://www.rtb.bf/",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UCZl9utbYlPMssMhgrGUqXZA",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCZl9utbYlPMssMhgrGUqXZA",
    active: true,
    addedBy: "system",
    notes: "Flux vidéo officiel de la Radiodiffusion Télévision du Burkina.",
  },
  {
    id: "rtb_radio_bf",
    name: "RTB Radio (Radio Burkina — Émissions & Journaux Parlés)",
    country: "Burkina Faso",
    sector: "public",
    format: "radio",
    websiteUrl: "https://www.rtb.bf/",
    feedUrl: "https://www.rtb.bf/index.php?rest_route=/wp/v2/posts&categories=26,31&per_page=12",
    feedType: "wp_rest",
    streamOrReplayUrl: "https://www.rtb.bf/",
    active: true,
    addedBy: "system",
    notes: "Émissions radio publiques et journaux parlés (audio MP3 & fiches).",
  },
  {
    id: "rtb_comm_bf",
    name: "RTB & Conseil des Ministres (Communiqués officiels BF)",
    country: "Burkina Faso",
    sector: "public",
    format: "institution",
    websiteUrl: "https://www.rtb.bf/",
    feedUrl: "https://www.rtb.bf/index.php?rest_route=/wp/v2/posts&categories=4,149,150&per_page=12",
    feedType: "wp_rest",
    active: true,
    addedBy: "system",
    notes: "Communiqués, comptes rendus du Conseil des ministres et chroniques gouvernementales.",
  },
  {
    id: "presidence_bf",
    name: "Présidence du Faso (Communiqués & Déclarations)",
    country: "Burkina Faso",
    sector: "public",
    format: "institution",
    websiteUrl: "https://www.presidencedufaso.bf/",
    feedUrl: "https://www.presidencedufaso.bf/feed/",
    feedType: "rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCbwRWJzdwpTEQpc8-UqdkQw",
    active: true,
    addedBy: "system",
    notes: "Communiqués et allocutions officielles de la Présidence du Faso.",
  },
  {
    id: "aib_bf",
    name: "AIB — Agence d'Information du Burkina",
    country: "Burkina Faso",
    sector: "public",
    format: "agence",
    websiteUrl: "https://www.aib.media/",
    feedUrl: "https://www.aib.media/index.php?rest_route=/wp/v2/posts&per_page=15",
    feedType: "wp_rest",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCb7uGnNY6iez-Rr6DU8c39A",
    active: true,
    addedBy: "system",
    notes: "Agence de presse nationale du Burkina Faso.",
  },
  {
    id: "sidwaya_bf",
    name: "Éditions Sidwaya (Quotidien Public)",
    country: "Burkina Faso",
    sector: "public",
    format: "presse",
    websiteUrl: "https://www.sidwaya.info/",
    feedUrl: "https://www.sidwaya.info/feed/",
    feedType: "rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCpxhee6vtEJVM3aD_LO9tiQ",
    active: true,
    addedBy: "system",
    notes: "Quotidien d'État du Burkina Faso.",
  },
  {
    id: "savane_tv_bf",
    name: "Savane TV & Radio Savane FM",
    country: "Burkina Faso",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://www.youtube.com/channel/UClILPqHfnJV9ZzEcJ5XJeDA",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UClILPqHfnJV9ZzEcJ5XJeDA",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UClILPqHfnJV9ZzEcJ5XJeDA",
    active: true,
    addedBy: "system",
    notes: "Chaîne de télévision et radio privée burkinabè.",
  },
  {
    id: "3tv_bf",
    name: "3TV & Wat FM Burkina",
    country: "Burkina Faso",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://www.youtube.com/channel/UC4LFhtEqathUTtiNYf_XHGw",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UC4LFhtEqathUTtiNYf_XHGw",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UC4LFhtEqathUTtiNYf_XHGw",
    active: true,
    addedBy: "system",
    notes: "Journaux télévisés 13H/20H et émissions 3TV / Wat FM.",
  },
  {
    id: "burkina_info_bf",
    name: "Burkina Info TV",
    country: "Burkina Faso",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://www.youtube.com/channel/UCpf_uZB_T3RQT6gKhKMegOw",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UCpf_uZB_T3RQT6gKhKMegOw",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCpf_uZB_T3RQT6gKhKMegOw",
    active: true,
    addedBy: "system",
    notes: "Chaîne privée d'information continue au Burkina Faso (flux vidéo).",
  },
  {
    id: "bf1_tv_bf",
    name: "BF1 Télévision (Portail Direct)",
    country: "Burkina Faso",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://www.bf1tv.com/",
    feedUrl: "https://www.bf1tv.com/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Portail direct BF1 Télévision (sonde directe de disponibilité).",
  },
  {
    id: "bf1_gnews_bf",
    name: "BF1 Télévision (Veille Presse & Relais)",
    country: "Burkina Faso",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://news.google.com/",
    feedUrl: "https://news.google.com/rss/search?q=%22BF1%22+Burkina+Faso&hl=fr&gl=FR&ceid=FR:fr",
    feedType: "gnews_rss",
    active: true,
    isRelayFeed: true,
    addedBy: "system",
    notes: "Relais indexé des émissions et informations diffusées sur BF1.",
  },
  {
    id: "omega_bf",
    name: "Radio Omega / Omega Médias",
    country: "Burkina Faso",
    sector: "prive",
    format: "radio",
    websiteUrl: "https://www.omegamedias.info/",
    feedUrl: "https://www.omegamedias.info/blog/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Radio et média privé burkinabè.",
  },
  {
    id: "burkina24_bf",
    name: "Burkina24",
    country: "Burkina Faso",
    sector: "prive",
    format: "presse",
    websiteUrl: "https://burkina24.com/",
    feedUrl: "https://burkina24.com/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Média d'information généraliste burkinabè.",
  },
  {
    id: "lefaso_bf",
    name: "LeFaso.net",
    country: "Burkina Faso",
    sector: "prive",
    format: "presse",
    websiteUrl: "https://lefaso.net/",
    feedUrl: "https://lefaso.net/spip.php?page=backend",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Portail d'actualités et communiqués au Burkina Faso.",
  },
  {
    id: "wakatsera_bf",
    name: "Wakat Séra",
    country: "Burkina Faso",
    sector: "prive",
    format: "presse",
    websiteUrl: "https://www.wakatsera.com/",
    feedUrl: "https://www.wakatsera.com/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Média en ligne indépendant au Burkina Faso.",
  },

  // =====================================
  // MALI — MÉDIAS PUBLICS & PRIVÉS
  // =====================================
  {
    id: "amap_ml",
    name: "AMAP — Agence Malienne de Presse et de Publicité",
    country: "Mali",
    sector: "public",
    format: "agence",
    websiteUrl: "https://amap.ml/",
    feedUrl: "https://amap.ml/index.php?rest_route=/wp/v2/posts&per_page=15",
    feedType: "wp_rest",
    active: true,
    addedBy: "system",
    notes: "Agence de presse officielle de la République du Mali (relais L'Essor / institutions).",
  },
  {
    id: "ortm_tv_ml",
    name: "ORTM — Office de Radiodiffusion Télévision du Mali (Portail Direct)",
    country: "Mali",
    sector: "public",
    format: "tv",
    websiteUrl: "https://www.ortm.ml/",
    feedUrl: "https://www.ortm.ml/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Télévision & Radio nationale publique du Mali (sonde directe du site).",
  },
  {
    id: "ortm_gnews_ml",
    name: "ORTM / TM1 Mali (Veille Presse & Journaux Officiels)",
    country: "Mali",
    sector: "public",
    format: "tv",
    websiteUrl: "https://news.google.com/",
    feedUrl: "https://news.google.com/rss/search?q=ORTM+OR+%22TM1%22+Mali+communiqu%C3%A9+OR+journal&hl=fr&gl=FR&ceid=FR:fr",
    feedType: "gnews_rss",
    active: true,
    isRelayFeed: true,
    addedBy: "system",
    notes: "Relais indexé des diffusions ORTM, TM1 et communiqués nationaux maliens.",
  },
  {
    id: "essor_ml",
    name: "L'Essor (Quotidien National Public du Mali)",
    country: "Mali",
    sector: "public",
    format: "presse",
    websiteUrl: "https://www.essor.ml/",
    feedUrl: "https://www.essor.ml/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Quotidien national d'information du Mali.",
  },
  {
    id: "joliba_tv_ml",
    name: "Joliba TV News (Mali)",
    country: "Mali",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://www.jolibatv.com/",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UCY17MF-D5sFEBVxZxAl92eQ",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCY17MF-D5sFEBVxZxAl92eQ",
    active: true,
    addedBy: "system",
    notes: "Chaîne de télévision et radio privée malienne.",
  },
  {
    id: "africable_ml",
    name: "Africable Télévision (Portail Direct)",
    country: "Mali",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://www.africabletelevision.com/",
    feedUrl: "https://www.africabletelevision.com/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Chaîne panafricaine basée à Bamako (sonde directe).",
  },
  {
    id: "studiotamani_ml",
    name: "Studio Tamani (Radio & Rédaction Mali)",
    country: "Mali",
    sector: "prive",
    format: "radio",
    websiteUrl: "https://www.studiotamani.org/",
    feedUrl: "https://www.studiotamani.org/index.php/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Programme radiophonique national d'information au Mali.",
  },
  {
    id: "malijet_ml",
    name: "Malijet (Portail d'Information Mali)",
    country: "Mali",
    sector: "prive",
    format: "presse",
    websiteUrl: "https://malijet.com/",
    feedUrl: "https://malijet.com/rss",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Portail d'actualités malien en continu.",
  },
  {
    id: "mali_gnews_public",
    name: "Présidence & Gouvernement du Mali (Veille Officielle)",
    country: "Mali",
    sector: "public",
    format: "institution",
    websiteUrl: "https://news.google.com/",
    feedUrl: "https://news.google.com/rss/search?q=Mali+Conseil+des+ministres+OR+Pr%C3%A9sidence+Koulouba+OR+FAMa&hl=fr&gl=FR&ceid=FR:fr",
    feedType: "gnews_rss",
    active: true,
    isRelayFeed: true,
    addedBy: "system",
    notes: "Veille ciblée des communiqués officiels maliens et Conseils des ministres.",
  },

  // =====================================
  // NIGER — MÉDIAS PUBLICS & PRIVÉS
  // =====================================
  {
    id: "rtn_telesahel_ne",
    name: "RTN — Télé Sahel & Voix du Sahel (Chaîne Nationale Niger)",
    country: "Niger",
    sector: "public",
    format: "tv",
    websiteUrl: "https://www.youtube.com/channel/UCgWzoWsF7GFUIE7tiBK9xug",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UCgWzoWsF7GFUIE7tiBK9xug",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCgWzoWsF7GFUIE7tiBK9xug",
    active: true,
    addedBy: "system",
    notes: "Radio Télévision du Niger (Télé Sahel & Voix du Sahel — flux officiel).",
  },
  {
    id: "voix_sahel_direct_ne",
    name: "Radio Voix du Sahel (Portail Web Direct)",
    country: "Niger",
    sector: "public",
    format: "radio",
    websiteUrl: "https://voixdusahel.ne/",
    feedUrl: "https://voixdusahel.ne/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Radio nationale publique du Niger (sonde directe).",
  },
  {
    id: "anp_ne",
    name: "ANP — Agence Nigérienne de Presse",
    country: "Niger",
    sector: "public",
    format: "agence",
    websiteUrl: "https://anp.ne/",
    feedUrl: "https://anp.ne/index.php?rest_route=/wp/v2/posts&per_page=15",
    feedType: "wp_rest",
    youtubeChannelUrl: "https://www.youtube.com/@anpniger2305",
    active: true,
    addedBy: "system",
    notes: "Agence de presse officielle de la République du Niger.",
  },
  {
    id: "lesahel_ne",
    name: "Le Sahel / ONEP (Organe Officiel Niger)",
    country: "Niger",
    sector: "public",
    format: "presse",
    websiteUrl: "https://www.lesahel.org/",
    feedUrl: "https://www.lesahel.org/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Office National d'Édition et de Presse du Niger (Le Sahel / Sahel Dimanche).",
  },
  {
    id: "bonferey_ne",
    name: "Bonferey TV (Niger)",
    country: "Niger",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://bonferey.ne/",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UCNjrtrhSm6Lz3nohsxBD6ew",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCNjrtrhSm6Lz3nohsxBD6ew",
    active: true,
    addedBy: "system",
    notes: "Chaîne de télévision et radio privée nigérienne.",
  },
  {
    id: "dounia_tv_ne",
    name: "Dounia TV Niger (Portail Direct)",
    country: "Niger",
    sector: "prive",
    format: "tv",
    websiteUrl: "https://dounia-tv.ne/",
    feedUrl: "https://dounia-tv.ne/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Groupe de presse et télévision privée Dounia TV (sonde directe).",
  },
  {
    id: "studiokalangou_ne",
    name: "Studio Kalangou (Radio & Information Niger)",
    country: "Niger",
    sector: "prive",
    format: "radio",
    websiteUrl: "https://www.studiokalangou.org/",
    feedUrl: "https://www.studiokalangou.org/feed",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Programme radiophonique national d'information au Niger.",
  },
  {
    id: "nigerinter_ne",
    name: "Niger Inter",
    country: "Niger",
    sector: "prive",
    format: "presse",
    websiteUrl: "https://nigerinter.com/",
    feedUrl: "https://nigerinter.com/feed/",
    feedType: "rss",
    active: true,
    addedBy: "system",
    notes: "Média nigérien d'actualités et d'analyses.",
  },

  // =====================================
  // CONFÉDÉRATION DES ÉTATS DU SAHEL (AES)
  // =====================================
  {
    id: "aes_tv_confed",
    name: "AES TV — Alliance des États du Sahel",
    country: "Confédération AES",
    sector: "public",
    format: "tv",
    websiteUrl: "https://www.youtube.com/channel/UCU1FKauO5iOjGG_aDI-jw5Q",
    feedUrl: "https://www.youtube.com/feeds/videos.xml?channel_id=UCU1FKauO5iOjGG_aDI-jw5Q",
    feedType: "youtube_rss",
    youtubeChannelUrl: "https://www.youtube.com/channel/UCU1FKauO5iOjGG_aDI-jw5Q",
    active: true,
    addedBy: "system",
    notes: "Chaîne audiovisuelle dédiée à l'Alliance des États du Sahel.",
  },
  {
    id: "aes_confed_gnews",
    name: "Confédération AES — Sommets, Force Conjointe & Communiqués",
    country: "Confédération AES",
    sector: "public",
    format: "institution",
    websiteUrl: "https://news.google.com/",
    feedUrl: "https://news.google.com/rss/search?q=%22Conf%C3%A9d%C3%A9ration+AES%22+OR+%22Alliance+des+%C3%89tats+du+Sahel%22&hl=fr&gl=FR&ceid=FR:fr",
    feedType: "gnews_rss",
    active: true,
    isRelayFeed: true,
    addedBy: "system",
    notes: "Collecte ciblée sur la Confédération AES,Force unifiée et institutions confédérales.",
  },
];

function createDefaultAesSyncStatus(): AesMediaSyncStatus {
  return {
    isSyncing: false,
    intervalMinutes: Math.round(AES_MEDIA_SYNC_INTERVAL_MS / 60000),
    lastDurationMs: 0,
    lastError: null,
    syncHistory: [],
  };
}

function cleanText(raw: string): string {
  if (!raw) return "";
  return decodeHtmlEntities(stripHtmlTags(raw))
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTextKey(text: string): string {
  return (text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeKeywords(text: string): Set<string> {
  const stopWords = new Set([
    "dans", "pour", "avec", "sans", "sous", "entre", "vers", "chez", "plus", "tout", "tous",
    "cette", "sont", "etre", "avoir", "fait", "faire", "mais", "comme", "apres", "avant",
    "journal", "edition", "novembre", "decembre", "janvier", "fevrier", "mars", "avril",
    "burkina", "faso", "mali", "niger", "sahel", "aib", "amap", "anp", "rtb", "ortm",
    "les", "des", "une", "sur", "par", "aux", "qui", "que", "est", "ont", "etaient",
  ]);
  const words = normalizeTextKey(text).split(" ");
  const set = new Set<string>();
  for (const w of words) {
    if (w.length >= 4 && !stopWords.has(w)) {
      set.add(w);
    }
  }
  return set;
}

function safeIsoDate(input?: string): string {
  if (!input) return new Date().toISOString();
  const ms = new Date(input).getTime();
  if (!Number.isFinite(ms)) return new Date().toISOString();
  return new Date(ms).toISOString();
}

function inferAesCountry(
  title: string,
  body: string,
  sourceCountry: AesMediaCountry
): AesMediaCountry {
  const txt = normalizeTextKey(`${title} ${body}`);
  if (
    txt.includes("confederation aes") ||
    txt.includes("alliance des etats du sahel") ||
    txt.includes("force unifiee aes") ||
    txt.includes("force conjointe aes") ||
    txt.includes("passeport aes") ||
    txt.includes("parlement aes") ||
    /\baes\b/.test(txt)
  ) {
    // Si l'article parle explicitement des 3 pays ensemble ou de l'institution AES
    const mentionsBf = txt.includes("burkina");
    const mentionsMl = txt.includes("mali");
    const mentionsNe = txt.includes("niger");
    if ((mentionsBf && mentionsMl) || (mentionsBf && mentionsNe) || (mentionsMl && mentionsNe) || sourceCountry === "Confédération AES") {
      return "Confédération AES";
    }
  }
  return sourceCountry;
}

function inferCityOrRegion(title: string, body: string): string | undefined {
  const txt = `${title} ${body}`.toLowerCase();
  const cities = [
    "Ouagadougou", "Bobo-Dioulasso", "Koudougou", "Ouahigouya", "Banfora", "Kaya", "Dédougou",
    "Tenkodogo", "Fada N'Gourma", "Dori", "Gaoua", "Manga", "Ziniaré", "Bogandé",
    "Bamako", "Sikasso", "Ségou", "Mopti", "Kati", "Kayes", "Gao", "Tombouctou", "Kidal", "Ménaka",
    "Niamey", "Zinder", "Maradi", "Agadez", "Tahoua", "Dosso", "Tillabéri", "Diffa",
  ];
  for (const city of cities) {
    if (txt.includes(city.toLowerCase())) return city;
  }
  return undefined;
}

function inferAesCategory(
  title: string,
  body: string,
  source: AesMediaSourceRecord
): {
  category: AesMediaContentCategory;
  isJournalTelevise: boolean;
  isSpecialEdition: boolean;
  isOfficialCommunique: boolean;
  isUrgent: boolean;
} {
  const txt = normalizeTextKey(`${title} ${body}`);

  const isSpecialEdition =
    txt.includes("edition speciale") ||
    txt.includes("flash special") ||
    txt.includes("alerte") ||
    txt.includes("derniere minute") ||
    txt.includes("urgent");

  const isJournalTelevise =
    /\bjt\b/.test(txt) ||
    txt.includes("journal televise") ||
    txt.includes("journal 13h") ||
    txt.includes("journal de 13h") ||
    txt.includes("journal 20h") ||
    txt.includes("journal de 20h") ||
    txt.includes("journal parle") ||
    txt.includes("grande edition");

  const isOfficialCommunique =
    txt.includes("communique") ||
    txt.includes("conseil des ministres") ||
    txt.includes("decret") ||
    txt.includes("arrete") ||
    txt.includes("presidence") ||
    source.format === "institution";

  const isUrgent =
    isSpecialEdition ||
    txt.includes("communique officiel") ||
    txt.includes("conseil des ministres") ||
    txt.includes("etat major") ||
    txt.includes("neutralise") ||
    txt.includes("decision majeure");

  let category: AesMediaContentCategory = "Reportage";
  if (isSpecialEdition) category = "Édition spéciale";
  else if (isJournalTelevise) category = "Journal télévisé";
  else if (isOfficialCommunique && (txt.includes("communique") || txt.includes("conseil des ministres"))) {
    category = "Communiqué officiel";
  } else if (txt.includes("conference de presse") || txt.includes("point de presse")) {
    category = "Conférence de presse";
  } else if (txt.includes("declaration") || txt.includes("allocution") || txt.includes("discours")) {
    category = "Déclaration officielle";
  } else if (txt.includes("interview") || txt.includes("entretien exclusif")) {
    category = "Interview";
  } else if (txt.includes("debat") || txt.includes("emission") || txt.includes("questions majeures") || txt.includes("plateau")) {
    category = "Débat & émission";
  } else if (txt.includes("etat major") || txt.includes("force conjointe") || txt.includes("armee") || txt.includes("fama") || txt.includes("fds") || txt.includes("vdp")) {
    category = "Information militaire officielle";
  } else if (txt.includes("securite") || txt.includes("terror") || txt.includes("defense")) {
    category = "Sécurité";
  } else if (txt.includes("confederation aes") || txt.includes("alliance des etats du sahel")) {
    category = "Institution AES";
  } else if (txt.includes("diplomatie") || txt.includes("ambassade") || txt.includes("sommet") || txt.includes("cooperation")) {
    category = "Diplomatie";
  } else if (txt.includes("economie") || txt.includes("budget") || txt.includes("mine") || txt.includes("or ") || txt.includes("industrie") || txt.includes("finance") || txt.includes("marche")) {
    category = "Économie";
  } else if (txt.includes("science") || txt.includes("technologie") || txt.includes("numerique") || txt.includes("academie") || txt.includes("spatial")) {
    category = "Science & Technologie";
  } else if (txt.includes("administration") || txt.includes("ministere") || txt.includes("concours") || txt.includes("service public")) {
    category = "Annonce administrative";
  } else if (txt.includes("culture") || txt.includes("sante") || txt.includes("education") || txt.includes("social") || txt.includes("sport") || txt.includes("fespaco")) {
    category = "Social & Culture";
  }

  return {
    category,
    isJournalTelevise,
    isSpecialEdition,
    isOfficialCommunique,
    isUrgent,
  };
}

function extractXmlTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = block.match(re);
  if (!m) return "";
  return m[1].replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim();
}

function extractYoutubeEmbedOrAudio(html: string): {
  videoId?: string;
  embedUrl?: string;
  audioUrl?: string;
} {
  let videoId: string | undefined;
  let embedUrl: string | undefined;
  let audioUrl: string | undefined;

  const ytEmbed = html.match(/youtube\.com\/embed\/([a-zA-Z0-9_-]{8,15})/i);
  if (ytEmbed) {
    videoId = ytEmbed[1];
    embedUrl = `https://www.youtube.com/embed/${videoId}`;
  } else {
    const ytWatch = html.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{8,15})/i);
    if (ytWatch) {
      videoId = ytWatch[1];
      embedUrl = `https://www.youtube.com/embed/${videoId}`;
    }
  }

  const audioMatch = html.match(/https?:\/\/[^\s"'<>]+\.(?:mp3|m4a|ogg|aac)(?:\?[^\s"'<>]*)?/i);
  if (audioMatch) {
    audioUrl = audioMatch[0];
  }

  return { videoId, embedUrl, audioUrl };
}

interface ParsedRawEntry {
  title: string;
  summary: string;
  rawBody: string;
  sourceUrl: string;
  publishedAt: string;
  videoId?: string;
  embedUrl?: string;
  audioUrl?: string;
  mediaUrl?: string;
}

function parseRssOrAtomXml(xml: string, isYoutubeFeed: boolean, isGnews: boolean): ParsedRawEntry[] {
  const items: ParsedRawEntry[] = [];
  const isAtom = xml.includes("<entry>");
  const itemMatches = xml.match(isAtom ? /<entry>([\s\S]*?)<\/entry>/gi : /<item>([\s\S]*?)<\/item>/gi) || [];

  for (const block of itemMatches.slice(0, 20)) {
    let title = cleanText(extractXmlTag(block, "title"));
    if (!title) continue;

    // Nettoyer le suffixe " - Source" sur Google News tout en le préservant si utile
    if (isGnews) {
      const dashIdx = title.lastIndexOf(" - ");
      if (dashIdx > 20) {
        title = title.slice(0, dashIdx).trim();
      }
    }

    let sourceUrl = "";
    if (isAtom) {
      const linkMatch = block.match(/<link[^>]+href=["']([^"']+)["']/i);
      sourceUrl = linkMatch?.[1] || "";
    } else {
      sourceUrl = cleanText(extractXmlTag(block, "link"));
    }

    const ytId = extractXmlTag(block, "yt:videoId");
    const pubRaw =
      extractXmlTag(block, "pubDate") ||
      extractXmlTag(block, "published") ||
      extractXmlTag(block, "updated") ||
      extractXmlTag(block, "dc:date");
    const publishedAt = safeIsoDate(pubRaw);

    const contentRaw =
      extractXmlTag(block, "content:encoded") ||
      extractXmlTag(block, "media:description") ||
      extractXmlTag(block, "description") ||
      extractXmlTag(block, "summary") ||
      "";

    const extractedMedia = extractYoutubeEmbedOrAudio(contentRaw);
    const videoId = ytId || extractedMedia.videoId;
    const embedUrl = videoId ? `https://www.youtube.com/embed/${videoId}` : extractedMedia.embedUrl;

    const enclosureAudio = block.match(/<enclosure[^>]+url=["']([^"']+\.(?:mp3|m4a|ogg)[^"']*)["']/i)?.[1];
    const audioUrl = enclosureAudio || extractedMedia.audioUrl;

    const thumbUrl =
      block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i)?.[1] ||
      (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : undefined);

    const plainBody = cleanText(contentRaw);
    const summary = plainBody.length > 20 ? plainBody.slice(0, 420) : title;

    items.push({
      title,
      summary,
      rawBody: plainBody,
      sourceUrl: sourceUrl || (videoId ? `https://www.youtube.com/watch?v=${videoId}` : ""),
      publishedAt,
      videoId: videoId || undefined,
      embedUrl,
      audioUrl,
      mediaUrl: thumbUrl,
    });
  }

  return items;
}

async function fetchAndParseAesSource(source: AesMediaSourceRecord): Promise<{
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  error?: string;
  entries: ParsedRawEntry[];
}> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(source.feedUrl, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; VEENEM-AES-Watch/2.0; +https://blocmondetv26.com)",
        Accept: "application/json, application/rss+xml, application/atom+xml, application/xml, text/xml, text/html",
        "Accept-Language": "fr-FR,fr;q=0.9",
      },
    });
    const latencyMs = Date.now() - startedAt;

    if (!res.ok) {
      return {
        ok: false,
        httpStatus: res.status,
        latencyMs,
        error: `HTTP ${res.status} (${res.statusText || "Erreur serveur"})`,
        entries: [],
      };
    }

    const text = await res.text();

    if (source.feedType === "wp_rest") {
      if (!text.trim().startsWith("[")) {
        return {
          ok: false,
          httpStatus: res.status,
          latencyMs,
          error: "Réponse non JSON reçue depuis l'API WordPress",
          entries: [],
        };
      }
      const posts = JSON.parse(text) as any[];
      const entries: ParsedRawEntry[] = [];
      for (const p of posts) {
        const title = cleanText(p?.title?.rendered || "");
        if (!title) continue;
        const htmlContent = String(p?.content?.rendered || p?.excerpt?.rendered || "");
        const media = extractYoutubeEmbedOrAudio(htmlContent);
        const plainBody = cleanText(htmlContent);
        const plainExcerpt = cleanText(p?.excerpt?.rendered || "");
        const summary = (plainExcerpt.length > 25 ? plainExcerpt : plainBody).slice(0, 420) || title;

        entries.push({
          title,
          summary,
          rawBody: plainBody,
          sourceUrl: String(p?.link || source.websiteUrl),
          publishedAt: safeIsoDate(p?.date_gmt ? `${p.date_gmt}Z` : p?.date),
          videoId: media.videoId,
          embedUrl: media.embedUrl,
          audioUrl: media.audioUrl,
          mediaUrl: media.videoId ? `https://i.ytimg.com/vi/${media.videoId}/hqdefault.jpg` : undefined,
        });
      }
      return { ok: true, httpStatus: res.status, latencyMs, entries };
    }

    if (source.feedType === "youtube_rss" || source.feedType === "rss" || source.feedType === "gnews_rss") {
      if (!text.includes("<rss") && !text.includes("<feed") && !text.includes("<item") && !text.includes("<entry")) {
        return {
          ok: false,
          httpStatus: res.status,
          latencyMs,
          error: "Format XML/RSS invalide ou page HTML bloquante",
          entries: [],
        };
      }
      const entries = parseRssOrAtomXml(
        text,
        source.feedType === "youtube_rss",
        source.feedType === "gnews_rss"
      );
      return { ok: true, httpStatus: res.status, latencyMs, entries };
    }

    // HTML direct page link extraction (fallback)
    const linkMatches = [...text.matchAll(/<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>([^<]{18,160})<\/a>/gi)];
    const seen = new Set<string>();
    const entries: ParsedRawEntry[] = [];
    for (const m of linkMatches) {
      const link = m[1];
      const title = cleanText(m[2]);
      if (!title || seen.has(link) || link.includes("wp-login") || link.includes("facebook.com")) continue;
      seen.add(link);
      entries.push({
        title,
        summary: title,
        rawBody: title,
        sourceUrl: link,
        publishedAt: new Date().toISOString(),
      });
      if (entries.length >= 12) break;
    }

    return {
      ok: entries.length > 0,
      httpStatus: res.status,
      latencyMs,
      error: entries.length === 0 ? "Aucun article détecté sur la page HTML" : undefined,
      entries,
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startedAt;
    const code = err?.cause?.code || err?.name || "FETCH_ERROR";
    const msg =
      code === "AbortError"
        ? `Délai expiré (${FETCH_TIMEOUT_MS}ms)`
        : code === "ENOTFOUND"
        ? "Domaine introuvable (DNS ENOTFOUND)"
        : err?.message || String(code);
    return { ok: false, latencyMs, error: msg, entries: [] };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Initialise et fusionne les sources par défaut dans la base sans écraser les ajouts/suspensions admin.
 */
export async function ensureAesMediaSourcesInitialized(): Promise<AesMediaSourceRecord[]> {
  const db = await getDatabase();
  if (!db.data.aesMediaSources) db.data.aesMediaSources = [];
  const existingMap = new Map<string, AesMediaSourceRecord>(
    db.data.aesMediaSources.map((s: AesMediaSourceRecord) => [s.id, s])
  );

  let changed = false;
  for (const def of DEFAULT_AES_MEDIA_SOURCES) {
    if (!existingMap.has(def.id)) {
      db.data.aesMediaSources.push({
        ...def,
        status: def.status || "unavailable",
        itemsCollectedCount: def.itemsCollectedCount ?? 0,
      });
      changed = true;
    }
  }

  if (changed) {
    await db.write();
  }
  return db.data.aesMediaSources;
}

/**
 * Vérification croisée et détection de contradictions sur l'ensemble des items AES.
 */
function crossVerifyAndDetectContradictions(items: AesMediaItem[]): void {
  const negationPattern = /\b(dement|dementi|faux|infonde|contredit|nie|contrairement|rectificatif|fake)\b/i;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const itemTokens = tokenizeKeywords(`${item.title} ${item.summary}`);
    const itemMs = new Date(item.publishedAt).getTime();

    const corroborating: Array<{ name: string; url: string; publishedAt?: string }> = [];
    const contradicting: AesContradictingVersion[] = [];

    for (let j = 0; j < items.length; j++) {
      if (i === j) continue;
      const other = items[j];
      if (other.sourceName === item.sourceName) continue;

      const otherMs = new Date(other.publishedAt).getTime();
      if (Math.abs(itemMs - otherMs) > 72 * 3600 * 1000) continue;

      const otherTokens = tokenizeKeywords(`${other.title} ${other.summary}`);
      let overlap = 0;
      for (const t of itemTokens) {
        if (otherTokens.has(t)) overlap++;
      }

      if (overlap >= 3) {
        const itemNeg = negationPattern.test(`${item.title} ${item.summary}`);
        const otherNeg = negationPattern.test(`${other.title} ${other.summary}`);

        if (itemNeg !== otherNeg) {
          contradicting.push({
            sourceName: other.sourceName,
            sourceUrl: other.sourceUrl,
            publishedAt: other.publishedAt,
            claimSummary: other.summary || other.title,
            verificationMention: other.sourceSector === "public" && (other.sourceFormat === "institution" || other.sourceFormat === "agence")
              ? "[OFFICIEL]"
              : "[INFORMATION PUBLIÉE]",
          });
        } else if (!corroborating.some((c) => c.name === other.sourceName)) {
          corroborating.push({
            name: other.sourceName,
            url: other.sourceUrl,
            publishedAt: other.publishedAt,
          });
        }
      }
    }

    item.corroboratingSources = corroborating.slice(0, 5);
    item.contradictingVersions = contradicting.length > 0 ? contradicting.slice(0, 4) : undefined;

    if (contradicting.length > 0) {
      item.verificationMention = "[INFORMATION CONTRADICTOIRE]";
      item.verificationReason = `Divergence détectée entre ${item.sourceName} et ${contradicting.map((c) => c.sourceName).join(", ")}. Les versions sont présentées séparément.`;
    } else if (
      item.sourceSector === "public" &&
      (item.sourceFormat === "institution" ||
        item.sourceFormat === "agence" ||
        item.isOfficialCommunique ||
        item.sourceId.startsWith("rtb_") ||
        item.sourceId.startsWith("presidence_") ||
        item.sourceId.startsWith("aib_") ||
        item.sourceId.startsWith("amap_") ||
        item.sourceId.startsWith("anp_") ||
        item.sourceId.startsWith("rtn_") ||
        item.sourceId.startsWith("lesahel_"))
    ) {
      item.verificationMention = "[OFFICIEL]";
      item.verificationReason =
        corroborating.length > 0
          ? `Publication officielle (${item.sourceName}) recoupée par ${corroborating.length} autre(s) source(s).`
          : `Source publique ou institutionnelle officielle (${item.sourceName}).`;
    } else if (corroborating.length >= 1) {
      item.verificationMention = "[CONFIRMÉ PAR PLUSIEURS SOURCES]";
      item.verificationReason = `Confirmé par ${corroborating.length + 1} sources distinctes (${[item.sourceName, ...corroborating.map((c) => c.name)].join(", ")}).`;
    } else if (item.sourceFormat === "tv" || item.sourceFormat === "radio" || item.sourceFormat === "presse") {
      item.verificationMention = "[INFORMATION PUBLIÉE]";
      item.verificationReason = `Diffusé publiquement par ${item.sourceName} ; en attente de recoupement additionnel.`;
    } else {
      item.verificationMention = "[EN COURS DE VÉRIFICATION]";
      item.verificationReason = "Information collectée via relais indexé nécessitant confirmation directe.";
    }
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (
    process.env.GOOGLE_API_KEY ||
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_GENAI_API_KEY ||
    ""
  ).trim();
  if (!apiKey) return null;
  return new GoogleGenAI({ apiKey });
}

/**
 * Transcription & Analyse intelligente en français d'un contenu audiovisuel / communiqué AES.
 * Règle absolue : Ne JAMAIS présenter un résumé reformulé comme une citation exacte.
 */
export async function transcribeAndAnalyzeAesMediaItem(
  itemId: string,
  options?: { force?: boolean }
): Promise<AesMediaItem | null> {
  const db = await getDatabase();
  const activeList = db.data.aesMediaItems || [];
  const archiveList = db.data.aesMediaArchives || [];
  const item =
    activeList.find((i: AesMediaItem) => i.id === itemId) ||
    archiveList.find((i: AesMediaItem) => i.id === itemId);

  if (!item) return null;
  if (item.transcript && item.transcript.status === "available" && !options?.force) {
    return item;
  }

  const ai = getGeminiClient();
  const rawContent = (item.rawBody || item.summary || item.title || "").trim();
  const analyzedAt = new Date().toISOString();

  // 1. Si audio MP3 direct accessible (ex: RTB Radio), tenter téléchargement borné (< 7 Mo) et transcription audio réelle via Gemini
  let audioBufferBase64: string | null = null;
  let audioMimeType = "audio/mpeg";
  if (item.audioUrl && ai) {
    try {
      const audioRes = await fetch(item.audioUrl, {
        signal: AbortSignal.timeout(12000),
        headers: { "User-Agent": "VEENEM-AES-Transcriber/2.0" },
      });
      if (audioRes.ok) {
        const lenHeader = Number(audioRes.headers.get("content-length") || 0);
        if (lenHeader === 0 || lenHeader <= 7 * 1024 * 1024) {
          const arrBuf = await audioRes.arrayBuffer();
          if (arrBuf.byteLength > 1000 && arrBuf.byteLength <= 7 * 1024 * 1024) {
            audioBufferBase64 = Buffer.from(arrBuf).toString("base64");
            const ct = audioRes.headers.get("content-type");
            if (ct && ct.includes("audio/")) {
              audioMimeType = ct.split(";")[0].trim();
            }
          }
        }
      }
    } catch {
      // Fallback propre sur le texte/métadonnées disponibles
    }
  }

  // 2. Extraction d'entités basiques locales (toujours disponible sans même appeler l'IA)
  const fallbackDates = [...new Set(rawContent.match(/\b\d{1,2}\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+\d{4}\b|\b\d{2}\/\d{2}\/\d{4}\b/gi) || [])];
  const hasSubstantialText = rawContent.length >= 160;

  if (!ai) {
    const analysis: AesTranscriptAnalysis = {
      status: hasSubstantialText ? "available" : "metadata_only",
      method: hasSubstantialText ? "article_fulltext" : "metadata_summary",
      fullTranscript: hasSubstantialText
        ? rawContent
        : `Métadonnées d'émission disponibles uniquement (${item.sourceName}) :\n${item.title}${item.summary && item.summary !== item.title ? `\n\n${item.summary}` : ""}\n\n[Note : Flux audio/sous-titres bruts non fournis par la source pour une transcription mot à mot.]`,
      isVerbatimTranscript: hasSubstantialText,
      mainSubject: item.title,
      faithfulSummary: item.summary || item.title,
      notableDeclarations: [],
      entities: {
        persons: [],
        dates: fallbackDates.length > 0 ? fallbackDates : [item.publishedAt.slice(0, 10)],
        places: item.cityOrRegion ? [item.cityOrRegion, item.country] : [item.country],
        institutions: [item.sourceName],
      },
      analyzedAt,
    };
    item.transcript = analysis;
    await db.write();
    return item;
  }

  try {
    const promptInstruction = audioBufferBase64
      ? `Tu es un journaliste transcripteur francophone de VEENEM (BlocMonde TV 26). Transcris fidèlement en français l'enregistrement audio ci-joint.
RÈGLES STRICTES :
1. Ne jamais inventer de mots non entendus. Si un passage est inaudible, indique [inaudible].
2. Distingue strictement le texte transcrit intégral ("fullTranscript") du résumé fidèle ("faithfulSummary").
3. Dans "notableDeclarations", ne marque isVerbatim=true QUE pour les phrases exactes réellement prononcées dans l'audio ; si tu reformules un propos, mets isVerbatim=false.
4. Réponds UNIQUEMENT en JSON valide respectant exactement la structure :
{"fullTranscript":"...","mainSubject":"...","faithfulSummary":"...","notableDeclarations":[{"speaker":"...","text":"...","isVerbatim":true}],"entities":{"persons":[],"dates":[],"places":[],"institutions":[]}}`
      : `Tu es un analyste éditorial francophone de VEENEM (BlocMonde TV 26). Analyse strictement le contenu réel suivant issu de "${item.sourceName}" (${item.country}, publié le ${item.publishedAt}) :
Titre : ${item.title}
Contenu / Description disponible : ${rawContent}

RÈGLES STRICTES :
1. N'invente AUCUN fait, AUCUNE citation, AUCUN nom absent du texte ci-dessus.
2. Si le texte fourni est complet, reprends-le fidèlement en français structuré dans "fullTranscript". S'il s'agit uniquement d'un titre/description de JT ou vidéo, indique-le clairement sans inventer le contenu du journal télévisé.
3. Dans "notableDeclarations", mets isVerbatim=true UNIQUEMENT si la phrase apparaît mot pour mot (entre guillemets ou verbatim) dans le texte source ; sinon isVerbatim=false.
4. Réponds UNIQUEMENT en JSON valide :
{"fullTranscript":"...","mainSubject":"...","faithfulSummary":"...","notableDeclarations":[{"speaker":"","text":"...","isVerbatim":false}],"entities":{"persons":[],"dates":[],"places":[],"institutions":[]}}`;

    const parts: any[] = audioBufferBase64
      ? [
          { inlineData: { data: audioBufferBase64, mimeType: audioMimeType } },
          { text: promptInstruction },
        ]
      : [{ text: promptInstruction }];

    const cascade = await runGeminiCascade<any>({
      models: ["gemini-3.1-flash-lite", "gemini-4-hydrogen"],
      timeoutMs: 20000,
      runModel: async (model: string) => {
        const cfg: Record<string, any> = {
          responseMimeType: "application/json",
        };
        if (!model.startsWith("gemini-4-")) {
          cfg.temperature = 0.1;
        }
        return await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts }],
          config: cfg,
        });
      },
    });

    const rawJsonText = String(cascade.result?.text || "").trim();
    const parsed = JSON.parse(rawJsonText);

    const method: AesTranscriptAnalysis["method"] = audioBufferBase64
      ? "audio_gemini"
      : hasSubstantialText
      ? "article_fulltext"
      : "metadata_summary";

    const isVerbatim = Boolean(audioBufferBase64) || hasSubstantialText;

    item.transcript = {
      status: isVerbatim ? "available" : "metadata_only",
      method,
      fullTranscript:
        typeof parsed.fullTranscript === "string" && parsed.fullTranscript.trim()
          ? parsed.fullTranscript.trim()
          : rawContent,
      isVerbatimTranscript: isVerbatim,
      mainSubject: typeof parsed.mainSubject === "string" && parsed.mainSubject.trim() ? parsed.mainSubject.trim() : item.title,
      faithfulSummary:
        typeof parsed.faithfulSummary === "string" && parsed.faithfulSummary.trim()
          ? parsed.faithfulSummary.trim()
          : item.summary,
      notableDeclarations: Array.isArray(parsed.notableDeclarations)
        ? parsed.notableDeclarations.slice(0, 6).map((d: any) => ({
            speaker: d?.speaker ? String(d.speaker) : undefined,
            text: String(d?.text || "").trim(),
            isVerbatim: Boolean(d?.isVerbatim) && isVerbatim,
          })).filter((d: any) => d.text.length > 0)
        : [],
      entities: {
        persons: Array.isArray(parsed?.entities?.persons) ? parsed.entities.persons.map(String).slice(0, 12) : [],
        dates: Array.isArray(parsed?.entities?.dates) && parsed.entities.dates.length > 0
          ? parsed.entities.dates.map(String).slice(0, 8)
          : fallbackDates.length > 0 ? fallbackDates : [item.publishedAt.slice(0, 10)],
        places: Array.isArray(parsed?.entities?.places) && parsed.entities.places.length > 0
          ? parsed.entities.places.map(String).slice(0, 10)
          : item.cityOrRegion ? [item.cityOrRegion, item.country] : [item.country],
        institutions: Array.isArray(parsed?.entities?.institutions) && parsed.entities.institutions.length > 0
          ? parsed.entities.institutions.map(String).slice(0, 10)
          : [item.sourceName],
      },
      analyzedAt,
      modelUsed: cascade.model,
    };
  } catch (err: any) {
    item.transcript = {
      status: hasSubstantialText ? "available" : "metadata_only",
      method: hasSubstantialText ? "article_fulltext" : "metadata_summary",
      fullTranscript: rawContent,
      isVerbatimTranscript: hasSubstantialText,
      mainSubject: item.title,
      faithfulSummary: item.summary || item.title,
      notableDeclarations: [],
      entities: {
        persons: [],
        dates: fallbackDates.length > 0 ? fallbackDates : [item.publishedAt.slice(0, 10)],
        places: item.cityOrRegion ? [item.cityOrRegion, item.country] : [item.country],
        institutions: [item.sourceName],
      },
      analyzedAt,
      modelUsed: `fallback-extract (${err?.message?.slice(0, 40) || "no-ai"})`,
    };
  }

  await db.write();
  return item;
}

/**
 * Découverte automatique de nouveaux flux/chaînes officiels à partir des portails AES déjà connectés.
 */
export async function discoverNewAesMediaSources(): Promise<{
  checked: number;
  added: AesMediaSourceRecord[];
  message: string;
}> {
  const db = await getDatabase();
  const sources = await ensureAesMediaSourcesInitialized();
  const existingFeeds = new Set(sources.map((s) => s.feedUrl.toLowerCase()));

  const discoveryTargets: Array<{
    portalUrl: string;
    country: AesMediaCountry;
    sector: AesMediaSector;
    labelPrefix: string;
  }> = [
    { portalUrl: "https://www.rtb.bf/", country: "Burkina Faso", sector: "public", labelPrefix: "RTB" },
    { portalUrl: "https://www.aib.media/", country: "Burkina Faso", sector: "public", labelPrefix: "AIB" },
    { portalUrl: "https://www.presidencedufaso.bf/", country: "Burkina Faso", sector: "public", labelPrefix: "Présidence BF" },
    { portalUrl: "https://amap.ml/", country: "Mali", sector: "public", labelPrefix: "AMAP" },
    { portalUrl: "https://anp.ne/", country: "Niger", sector: "public", labelPrefix: "ANP" },
  ];

  const added: AesMediaSourceRecord[] = [];
  let checked = 0;

  for (const target of discoveryTargets) {
    try {
      checked++;
      const res = await fetch(target.portalUrl, {
        signal: AbortSignal.timeout(6000),
        headers: { "User-Agent": "Mozilla/5.0 VEENEM-AES-Discovery/2.0" },
      });
      if (!res.ok) continue;
      const html = await res.text();

      const ytMatches = [
        ...new Set(
          [...html.matchAll(/https?:\/\/(?:www\.)?youtube\.com\/channel\/(UC[a-zA-Z0-9_-]{18,28})/gi)].map(
            (m) => m[1]
          )
        ),
      ];

      for (const chId of ytMatches.slice(0, 2)) {
        const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${chId}`;
        if (existingFeeds.has(feedUrl.toLowerCase())) continue;

        const probeRes = await fetch(feedUrl, { signal: AbortSignal.timeout(5000) });
        if (!probeRes.ok) continue;
        const xml = await probeRes.text();
        if (!xml.includes("<entry>")) continue;
        const authorName = cleanText(extractXmlTag(xml, "title")) || `${target.labelPrefix} Vidéo`;

        const newSource: AesMediaSourceRecord = {
          id: `disc_yt_${chId.slice(-10).toLowerCase()}`,
          name: authorName,
          country: target.country,
          sector: target.sector,
          format: "tv",
          websiteUrl: target.portalUrl,
          feedUrl,
          feedType: "youtube_rss",
          youtubeChannelUrl: `https://www.youtube.com/channel/${chId}`,
          active: true,
          status: "operational",
          lastCheckedAt: new Date().toISOString(),
          lastSuccessAt: new Date().toISOString(),
          lastHttpStatus: 200,
          itemsCollectedCount: 0,
          addedBy: "auto_discovery",
          notes: `Découvert automatiquement depuis ${target.portalUrl}`,
        };

        db.data.aesMediaSources!.push(newSource);
        existingFeeds.add(feedUrl.toLowerCase());
        added.push(newSource);
      }
    } catch {
      // Ignorer silencieusement les portails temporairement injoignables lors de la découverte
    }
  }

  if (added.length > 0) {
    await db.write();
  }

  return {
    checked,
    added,
    message:
      added.length > 0
        ? `${added.length} nouveau(x) flux audiovisuel(s) AES découvert(s) et connecté(s).`
        : "Découverte exécutée : aucune nouvelle source active détectée au-delà du catalogue actuel.",
  };
}

/**
 * Calcule les statistiques réelles de la Veille Médiatique AES à partir des données persistées.
 */
export function computeAesMediaStats(
  sources: AesMediaSourceRecord[],
  activeItems: AesMediaItem[],
  archivedItems: AesMediaItem[]
): AesMediaDashboardStats {
  const allItems = [...activeItems, ...archivedItems];
  const byCountry: Record<AesMediaCountry, number> = {
    "Burkina Faso": 0,
    Mali: 0,
    Niger: 0,
    "Confédération AES": 0,
  };
  const bySector: Record<AesMediaSector, number> = {
    public: 0,
    prive: 0,
  };

  let communiquesCount = 0;
  let jtCount = 0;
  let specialEditionsCount = 0;
  let pendingVerificationCount = 0;
  let contradictoryCount = 0;
  let transcribedCount = 0;

  for (const item of allItems) {
    if (byCountry[item.country] !== undefined) byCountry[item.country]++;
    if (bySector[item.sourceSector] !== undefined) bySector[item.sourceSector]++;
    if (item.isOfficialCommunique || item.category === "Communiqué officiel") communiquesCount++;
    if (item.isJournalTelevise || item.category === "Journal télévisé") jtCount++;
    if (item.isSpecialEdition || item.category === "Édition spéciale") specialEditionsCount++;
    if (item.verificationMention === "[EN COURS DE VÉRIFICATION]") pendingVerificationCount++;
    if (item.verificationMention === "[INFORMATION CONTRADICTOIRE]") contradictoryCount++;
    if (item.transcript && item.transcript.status === "available") transcribedCount++;
  }

  return {
    totalSourcesMonitored: sources.length,
    operationalSourcesCount: sources.filter((s) => s.active && s.status === "operational").length,
    unavailableSourcesCount: sources.filter((s) => s.active && s.status === "unavailable").length,
    suspendedSourcesCount: sources.filter((s) => !s.active || s.status === "suspended").length,
    totalActiveItems: activeItems.length,
    totalArchivedItems: archivedItems.length,
    communiquesCount,
    jtCount,
    specialEditionsCount,
    pendingVerificationCount,
    contradictoryCount,
    transcribedCount,
    byCountry,
    bySector,
  };
}

/**
 * Exécute un cycle complet de collecte, vérification, transcription, alerte et archivage AES.
 */
export async function runAesMediaWatchSync(options?: {
  trigger?: "auto" | "manual" | "startup";
}): Promise<AesMediaSyncResult> {
  if (activeAesSyncPromise) {
    return activeAesSyncPromise;
  }

  const trigger = options?.trigger || "manual";

  const runPromise = (async (): Promise<AesMediaSyncResult> => {
    const db = await getDatabase();
    const sources = await ensureAesMediaSourcesInitialized();
    if (!db.data.aesMediaItems) db.data.aesMediaItems = [];
    if (!db.data.aesMediaArchives) db.data.aesMediaArchives = [];
    if (!db.data.aesMediaSyncStatus) db.data.aesMediaSyncStatus = createDefaultAesSyncStatus();

    const startedAtMs = Date.now();
    const startedIso = new Date(startedAtMs).toISOString();
    db.data.aesMediaSyncStatus.isSyncing = true;
    db.data.aesMediaSyncStatus.lastAttemptAt = startedIso;

    const activeSources = sources.filter((s) => s.active);
    const errors: Array<{ sourceId: string; sourceName: string; error: string }> = [];
    let sourcesOperational = 0;
    let sourcesUnavailable = 0;
    let totalFetched = 0;
    let itemsAdded = 0;
    let itemsArchived = 0;
    let alertsEmitted = 0;

    // Index des items existants pour déduplication stricte
    const allExisting = [...db.data.aesMediaItems, ...db.data.aesMediaArchives];
    const seenIds = new Set(allExisting.map((i) => i.id));
    const seenUrls = new Set(allExisting.map((i) => i.sourceUrl.trim().toLowerCase()).filter(Boolean));
    const seenSourceTitleKeys = new Set(
      allExisting.map((i) => `${i.sourceId}::${normalizeTextKey(i.title)}`)
    );

    // Sonde et collecte par paquets de 8 sources en parallèle
    const newlyAddedItems: AesMediaItem[] = [];
    const batchSize = 8;

    for (let i = 0; i < activeSources.length; i += batchSize) {
      const batch = activeSources.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (source) => ({
          source,
          probe: await fetchAndParseAesSource(source),
        }))
      );

      const checkedAt = new Date().toISOString();
      for (const { source, probe } of results) {
        source.lastCheckedAt = checkedAt;
        source.latencyMs = probe.latencyMs;
        source.lastHttpStatus = probe.httpStatus;

        if (!probe.ok) {
          source.status = "unavailable";
          source.lastError = probe.error || "Source inaccessible";
          sourcesUnavailable++;
          errors.push({
            sourceId: source.id,
            sourceName: source.name,
            error: source.lastError,
          });
          continue;
        }

        source.status = "operational";
        source.lastSuccessAt = checkedAt;
        source.lastError = undefined;
        sourcesOperational++;
        totalFetched += probe.entries.length;

        for (const entry of probe.entries) {
          const cleanUrl = (entry.sourceUrl || "").trim().toLowerCase();
          const titleKey = `${source.id}::${normalizeTextKey(entry.title)}`;
          if ((cleanUrl && seenUrls.has(cleanUrl)) || seenSourceTitleKeys.has(titleKey)) {
            continue;
          }

          const idHash = crypto
            .createHash("sha1")
            .update(`${source.id}|${cleanUrl || entry.title}`)
            .digest("hex")
            .slice(0, 12);
          const itemId = `aesm_${idHash}`;
          if (seenIds.has(itemId)) continue;

          const inferredCountry = inferAesCountry(entry.title, entry.rawBody, source.country);
          const cls = inferAesCategory(entry.title, entry.rawBody, source);
          const pubIso = safeIsoDate(entry.publishedAt);
          const pubYear = new Date(pubIso).getFullYear() || new Date().getFullYear();

          const newItem: AesMediaItem = {
            id: itemId,
            title: entry.title,
            summary: entry.summary || entry.title,
            rawBody: entry.rawBody,
            country: inferredCountry,
            cityOrRegion: inferCityOrRegion(entry.title, entry.rawBody),
            sourceId: source.id,
            sourceName: source.name,
            sourceSector: source.sector,
            sourceFormat: source.format,
            sourceUrl: entry.sourceUrl || source.websiteUrl,
            mediaUrl: entry.mediaUrl,
            audioUrl: entry.audioUrl,
            videoId: entry.videoId,
            embedUrl: entry.embedUrl,
            isReplay: Boolean(entry.videoId || entry.audioUrl || cls.isJournalTelevise),
            category: cls.category,
            publishedAt: pubIso,
            publishedYear: pubYear,
            collectedAt: checkedAt,
            verificationMention: "[INFORMATION PUBLIÉE]",
            verificationReason: `Collecté en direct depuis ${source.name}.`,
            corroboratingSources: [],
            isUrgent: cls.isUrgent,
            isSpecialEdition: cls.isSpecialEdition,
            isOfficialCommunique: cls.isOfficialCommunique,
            isJournalTelevise: cls.isJournalTelevise,
          };

          db.data.aesMediaItems.unshift(newItem);
          newlyAddedItems.push(newItem);
          source.itemsCollectedCount = (source.itemsCollectedCount || 0) + 1;

          seenIds.add(itemId);
          if (cleanUrl) seenUrls.add(cleanUrl);
          seenSourceTitleKeys.add(titleKey);
          itemsAdded++;
        }
      }
    }

    // Marquer les sources suspendues explicitement
    for (const s of sources) {
      if (!s.active) {
        s.status = "suspended";
      }
    }

    // Recalculer la vérification croisée & contradictions sur les items actifs
    db.data.aesMediaItems.sort(
      (a: AesMediaItem, b: AesMediaItem) =>
        new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
    );
    crossVerifyAndDetectContradictions(db.data.aesMediaItems);

    // Rotation vers archives multi-annuelles (sans jamais supprimer)
    const nowMs = Date.now();
    const stillActive: AesMediaItem[] = [];
    const archivedIds = new Set(db.data.aesMediaArchives.map((a: AesMediaItem) => a.id));

    for (const item of db.data.aesMediaItems) {
      const pubMs = new Date(item.publishedAt).getTime();
      const ageMs = Number.isFinite(pubMs) ? nowMs - pubMs : ACTIVE_WINDOW_MS + 1;
      if (ageMs > ACTIVE_WINDOW_MS || stillActive.length >= MAX_ACTIVE_ITEMS) {
        if (!archivedIds.has(item.id)) {
          db.data.aesMediaArchives.unshift({
            ...item,
            archivedAt: new Date().toISOString(),
          });
          archivedIds.add(item.id);
          itemsArchived++;
        }
      } else {
        stillActive.push(item);
      }
    }
    db.data.aesMediaItems = stillActive;
    db.data.aesMediaArchives = db.data.aesMediaArchives
      .sort(
        (a: AesMediaItem, b: AesMediaItem) =>
          new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()
      )
      .slice(0, MAX_ARCHIVE_ITEMS);

    await db.write();

    // Transcription/Analyse IA bornée (ignorée au démarrage pour préserver les quotas utilisateur, max 1 par cycle automatique)
    let transcriptionsGenerated = 0;
    const candidatesToAnalyze =
      trigger === "startup"
        ? []
        : newlyAddedItems
            .filter((it) => it.isJournalTelevise || it.isOfficialCommunique || it.isSpecialEdition || it.audioUrl)
            .slice(0, trigger === "manual" ? 2 : 1);

    for (const cand of candidatesToAnalyze) {
      try {
        const updated = await transcribeAndAnalyzeAesMediaItem(cand.id);
        if (updated?.transcript) transcriptionsGenerated++;
      } catch {}
    }

    // Émission automatique de notifications VEENEM pour communiqués urgents / JT spéciaux récents (< 24h)
    const alertCandidates = newlyAddedItems
      .filter((it) => {
        const ageMs = nowMs - new Date(it.publishedAt).getTime();
        return ageMs <= 24 * 3600 * 1000 && (it.isSpecialEdition || it.isOfficialCommunique || it.isUrgent);
      })
      .slice(0, 3);

    for (const alertItem of alertCandidates) {
      try {
        await createUserNotification({
          userId: "global",
          type: "alert",
          title: `[VEILLE AES • ${alertItem.country}] ${alertItem.title}`.slice(0, 140),
          message: `${alertItem.sourceName} • ${alertItem.verificationMention} — ${alertItem.summary}`.slice(0, 260),
          priority: alertItem.isSpecialEdition ? "urgente" : "haute",
          targetView: "aes_media",
          targetId: alertItem.id,
          sourceName: alertItem.sourceName,
          sourceUrl: alertItem.sourceUrl,
          verificationBadge: alertItem.verificationMention === "[OFFICIEL]" || alertItem.verificationMention === "[CONFIRMÉ PAR PLUSIEURS SOURCES]"
            ? "VÉRIFIÉ"
            : "EN COURS DE VÉRIFICATION",
        });
        alertsEmitted++;

        if (alertItem.isSpecialEdition && nowMs - new Date(alertItem.publishedAt).getTime() <= 12 * 3600 * 1000) {
          await createRealAlert({
            title: alertItem.title,
            summary: `${alertItem.summary}\n\nSource : ${alertItem.sourceName} (${alertItem.country}) • ${alertItem.verificationMention}`,
            category: alertItem.category,
            country: alertItem.country,
            level: "URGENT",
            source_name: alertItem.sourceName,
            source_url: alertItem.sourceUrl,
            source_type: alertItem.sourceSector === "public" ? "officielle" : "media",
            verification_status: alertItem.verificationMention === "[OFFICIEL]" ? "verified" : "partially_verified",
            importance: "haute",
            article_url: "/?tab=aes_media",
          });
        }
      } catch {}
    }

    const finishedMs = Date.now();
    const finishedIso = new Date(finishedMs).toISOString();
    const durationMs = finishedMs - startedAtMs;

    const runLog: AesMediaSyncRunLog = {
      timestamp: finishedIso,
      trigger,
      durationMs,
      sourcesChecked: activeSources.length,
      sourcesOperational,
      sourcesUnavailable,
      itemsCollected: totalFetched,
      itemsAdded,
      itemsArchived,
      transcriptionsGenerated,
      alertsEmitted,
      errors: errors.slice(0, 25),
    };

    const prevHistory = db.data.aesMediaSyncStatus.syncHistory || [];
    db.data.aesMediaSyncStatus = {
      isSyncing: false,
      intervalMinutes: Math.round(AES_MEDIA_SYNC_INTERVAL_MS / 60000),
      lastAttemptAt: finishedIso,
      lastSuccessAt: sourcesOperational > 0 ? finishedIso : db.data.aesMediaSyncStatus.lastSuccessAt,
      nextScheduledSyncAt: new Date(finishedMs + AES_MEDIA_SYNC_INTERVAL_MS).toISOString(),
      lastDurationMs: durationMs,
      lastError:
        sourcesOperational === 0
          ? "Aucune source médiatique AES accessible lors de ce cycle."
          : errors.length > 0
          ? `${errors.length} source(s) temporairement indisponible(s)`
          : null,
      syncHistory: [runLog, ...prevHistory].slice(0, 20),
    };

    await db.write();

    const stats = computeAesMediaStats(
      sources,
      db.data.aesMediaItems,
      db.data.aesMediaArchives
    );

    const msg = `Veille AES : ${sourcesOperational}/${activeSources.length} médias opérationnels, ${itemsAdded} nouveau(x) élément(s), ${transcriptionsGenerated} transcription(s) générée(s) en ${durationMs}ms.`;
    console.log(`[VEENEM AES MediaWatch] ${msg}`);

    return {
      success: sourcesOperational > 0,
      message: msg,
      status: db.data.aesMediaSyncStatus,
      stats,
      itemsAdded,
      transcriptionsGenerated,
    };
  })();

  activeAesSyncPromise = runPromise;
  try {
    return await runPromise;
  } finally {
    activeAesSyncPromise = null;
  }
}

/**
 * Recherche multi-critères sur les flux actifs et les archives multi-annuelles.
 */
export async function queryAesMediaWatch(options?: {
  country?: string;
  sector?: string;
  format?: string;
  category?: string;
  sourceId?: string;
  verification?: string;
  year?: string;
  dateFrom?: string;
  dateTo?: string;
  search?: string;
  archivesOnly?: boolean;
  includeArchives?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{
  items: AesMediaItem[];
  total: number;
  stats: AesMediaDashboardStats;
  syncStatus: AesMediaSyncStatus;
  availableYears: number[];
}> {
  const db = await getDatabase();
  const sources = await ensureAesMediaSourcesInitialized();
  const active = db.data.aesMediaItems || [];
  const archives = db.data.aesMediaArchives || [];

  let pool: AesMediaItem[] = options?.archivesOnly
    ? [...archives]
    : options?.includeArchives === false
    ? [...active]
    : [...active, ...archives];

  // Déduplication par id si concaténé
  const seen = new Set<string>();
  pool = pool.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });

  pool.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime());

  const yearsSet = new Set<number>();
  for (const it of [...active, ...archives]) {
    if (it.publishedYear) yearsSet.add(it.publishedYear);
  }
  const availableYears = [...yearsSet].sort((a, b) => b - a);

  let filtered = pool;

  if (options?.country && options.country !== "TOUS") {
    const c = options.country.toLowerCase();
    filtered = filtered.filter((it) => it.country.toLowerCase() === c || it.country.toLowerCase().includes(c));
  }

  if (options?.sector && options.sector !== "TOUS") {
    const normalizedSector =
      options.sector.toLowerCase() === "private" || options.sector.toLowerCase() === "privé"
        ? "prive"
        : options.sector.toLowerCase();
    filtered = filtered.filter((it) => it.sourceSector === normalizedSector);
  }

  if (options?.format && options.format !== "TOUS") {
    filtered = filtered.filter((it) => it.sourceFormat === options.format);
  }

  if (options?.category && options.category !== "TOUTES") {
    const cat = options.category.toLowerCase();
    if (cat === "archives audiovisuelles") {
      filtered = filtered.filter((it) => it.isReplay || it.videoId || it.audioUrl || Boolean(it.archivedAt));
    } else if (cat === "journaux télévisés") {
      filtered = filtered.filter((it) => it.isJournalTelevise || it.category === "Journal télévisé");
    } else if (cat === "communiqués officiels") {
      filtered = filtered.filter((it) => it.isOfficialCommunique || it.category === "Communiqué officiel");
    } else if (cat === "éditions spéciales") {
      filtered = filtered.filter((it) => it.isSpecialEdition || it.category === "Édition spéciale");
    } else {
      filtered = filtered.filter((it) => it.category.toLowerCase().includes(cat));
    }
  }

  if (options?.sourceId && options.sourceId !== "TOUTES") {
    filtered = filtered.filter((it) => it.sourceId === options.sourceId);
  }

  if (options?.verification && options.verification !== "TOUS") {
    const v = options.verification.toUpperCase();
    filtered = filtered.filter((it) => it.verificationMention.toUpperCase().includes(v));
  }

  if (options?.year && options.year !== "TOUTES") {
    const y = Number(options.year);
    if (Number.isFinite(y)) {
      filtered = filtered.filter((it) => it.publishedYear === y);
    }
  }

  if (options?.dateFrom) {
    const fromMs = new Date(`${options.dateFrom}T00:00:00.000Z`).getTime();
    if (Number.isFinite(fromMs)) {
      filtered = filtered.filter((it) => new Date(it.publishedAt).getTime() >= fromMs);
    }
  }

  if (options?.dateTo) {
    const toMs = new Date(`${options.dateTo}T23:59:59.999Z`).getTime();
    if (Number.isFinite(toMs)) {
      filtered = filtered.filter((it) => new Date(it.publishedAt).getTime() <= toMs);
    }
  }

  if (options?.search?.trim()) {
    const q = normalizeTextKey(options.search);
    filtered = filtered.filter((it) => {
      const hay = normalizeTextKey(
        `${it.title} ${it.summary} ${it.rawBody || ""} ${it.sourceName} ${it.country} ${it.cityOrRegion || ""} ${it.category} ${it.transcript?.fullTranscript || ""} ${(it.transcript?.entities?.persons || []).join(" ")} ${(it.transcript?.entities?.institutions || []).join(" ")}`
      );
      return hay.includes(q);
    });
  }

  const total = filtered.length;
  const offset = options?.offset && options.offset > 0 ? options.offset : 0;
  const limit = options?.limit && options.limit > 0 ? Math.min(options.limit, 200) : 60;

  return {
    items: filtered.slice(offset, offset + limit),
    total,
    stats: computeAesMediaStats(sources, active, archives),
    syncStatus: db.data.aesMediaSyncStatus || createDefaultAesSyncStatus(),
    availableYears,
  };
}

export async function addAesMediaSource(payload: {
  name: string;
  country: AesMediaCountry;
  sector: AesMediaSector;
  format: AesMediaFormat;
  websiteUrl: string;
  feedUrl: string;
  feedType?: AesMediaSourceRecord["feedType"];
  youtubeChannelUrl?: string;
  notes?: string;
}): Promise<{ source: AesMediaSourceRecord; probeOk: boolean; message: string }> {
  const db = await getDatabase();
  const sources = await ensureAesMediaSourcesInitialized();

  const idSlug = normalizeTextKey(payload.name).replace(/\s+/g, "_").slice(0, 24);
  const newSource: AesMediaSourceRecord = {
    id: `custom_${idSlug}_${Date.now().toString(36).slice(-4)}`,
    name: payload.name.trim(),
    country: payload.country,
    sector: payload.sector,
    format: payload.format,
    websiteUrl: payload.websiteUrl.trim(),
    feedUrl: payload.feedUrl.trim(),
    feedType:
      payload.feedType ||
      (payload.feedUrl.includes("youtube.com/feeds")
        ? "youtube_rss"
        : payload.feedUrl.includes("wp/v2/posts")
        ? "wp_rest"
        : payload.feedUrl.includes("news.google.com")
        ? "gnews_rss"
        : "rss"),
    youtubeChannelUrl: payload.youtubeChannelUrl?.trim(),
    active: true,
    status: "unavailable",
    itemsCollectedCount: 0,
    addedBy: "admin",
    notes: payload.notes?.trim(),
  };

  const probe = await fetchAndParseAesSource(newSource);
  newSource.lastCheckedAt = new Date().toISOString();
  newSource.latencyMs = probe.latencyMs;
  newSource.lastHttpStatus = probe.httpStatus;
  if (probe.ok) {
    newSource.status = "operational";
    newSource.lastSuccessAt = newSource.lastCheckedAt;
  } else {
    newSource.status = "unavailable";
    newSource.lastError = probe.error || "Flux non accessible lors du test initial";
  }

  sources.push(newSource);
  await db.write();

  return {
    source: newSource,
    probeOk: probe.ok,
    message: probe.ok
      ? `Source "${newSource.name}" ajoutée et vérifiée opérationnelle (${probe.entries.length} éléments détectés).`
      : `Source "${newSource.name}" ajoutée mais actuellement inaccessible : ${newSource.lastError}.`,
  };
}

export async function updateAesMediaSourceStatus(
  sourceId: string,
  updates: { active?: boolean; notes?: string; feedUrl?: string; websiteUrl?: string }
): Promise<AesMediaSourceRecord | null> {
  const db = await getDatabase();
  const sources = await ensureAesMediaSourcesInitialized();
  const source = sources.find((s) => s.id === sourceId);
  if (!source) return null;

  if (typeof updates.active === "boolean") {
    source.active = updates.active;
    source.status = updates.active ? "unavailable" : "suspended";
    if (updates.active) {
      const probe = await fetchAndParseAesSource(source);
      source.lastCheckedAt = new Date().toISOString();
      source.latencyMs = probe.latencyMs;
      source.lastHttpStatus = probe.httpStatus;
      if (probe.ok) {
        source.status = "operational";
        source.lastSuccessAt = source.lastCheckedAt;
        source.lastError = undefined;
      } else {
        source.status = "unavailable";
        source.lastError = probe.error;
      }
    }
  }
  if (typeof updates.notes === "string") source.notes = updates.notes;
  if (typeof updates.feedUrl === "string" && updates.feedUrl.trim()) source.feedUrl = updates.feedUrl.trim();
  if (typeof updates.websiteUrl === "string" && updates.websiteUrl.trim()) source.websiteUrl = updates.websiteUrl.trim();

  await db.write();
  return source;
}

export async function deleteAesMediaSource(sourceId: string): Promise<boolean> {
  const db = await getDatabase();
  const sources = await ensureAesMediaSourcesInitialized();
  const idx = sources.findIndex((s) => s.id === sourceId);
  if (idx === -1) return false;
  sources.splice(idx, 1);
  await db.write();
  return true;
}

/**
 * Démarre le planificateur permanent 24h/24 de Veille Médiatique AES côté serveur.
 */
export function startPermanentAesMediaScheduler(): void {
  if (aesSchedulerStarted) return;
  aesSchedulerStarted = true;

  console.log(
    `[VEENEM AES MediaWatch] Planificateur permanent 24h/24 activé (cycle toutes les ${Math.round(
      AES_MEDIA_SYNC_INTERVAL_MS / 60000
    )} min).`
  );

  // Premier cycle rapide après démarrage serveur sans bloquer le port 3000
  setTimeout(() => {
    runAesMediaWatchSync({ trigger: "startup" }).catch((err) => {
      console.warn("[VEENEM AES MediaWatch] Erreur cycle initial:", err?.message || err);
    });
  }, 3500);

  aesSchedulerTimer = setInterval(() => {
    runAesMediaWatchSync({ trigger: "auto" }).catch((err) => {
      console.warn("[VEENEM AES MediaWatch] Erreur cycle automatique:", err?.message || err);
    });
  }, AES_MEDIA_SYNC_INTERVAL_MS);

  if (aesSchedulerTimer && typeof aesSchedulerTimer.unref === "function") {
    aesSchedulerTimer.unref();
  }
}

import { getDatabase, type RealAlertItem, type RealAlertLevel, type UserAlertRecord, type UserNotificationItem } from "./db.ts";
import { performRealWebSearch, type RealWebSearchResultItem } from "./realWebSearchService.ts";
import { stripHtmlTags, cleanAndExtractHtml } from "./contentSanitizer.ts";

/**
 * MOTEUR DYNAMIQUE D'ALERTES ET DE FLASHS INFO — VEENEM AI (BLOCMONDE TV 26)
 *
 * Traite le cycle complet :
 * RÉCEPTION → ANALYSE RÉELLE → CLASSIFICATION DYNAMIQUE → DÉDUPLICATION → PERSISTANCE BDD
 *
 * ZÉRO simulation, ZÉRO données statiques codées en dur.
 * Sources 100% réelles issues des flux authentifiés (Google News RSS, médias accrédités, dépêches d'État).
 */

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

/**
 * Détermine le niveau d'importance éditoriale d'une dépêche en fonction de sa fraîcheur et de sa criticité
 */
function determineAlertLevel(title: string, snippet: string, timestampMs?: number): RealAlertLevel {
  const text = `${title} ${snippet}`.toLowerCase();
  const now = Date.now();
  const isFresh = timestampMs ? now - timestampMs < 6 * 3600 * 1000 : false;

  // 1. DERNIÈRE MINUTE : Événement très récent, rupture, alerte immédiate, flash
  if (
    isFresh &&
    (text.includes("flash") ||
      text.includes("alerte") ||
      text.includes("urgent") ||
      text.includes("dernière minute") ||
      text.includes("derniere minute") ||
      text.includes("attaque") ||
      text.includes("démenti") ||
      text.includes("dementi") ||
      text.includes("rupture") ||
      text.includes("communiqué d'urgence"))
  ) {
    return "DERNIERE_MINUTE";
  }

  // Si l'information a moins de 3 heures, elle relève au minimum de l'Urgence
  if (isFresh && timestampMs && now - timestampMs < 3 * 3600 * 1000) {
    return "DERNIERE_MINUTE";
  }

  // 2. URGENT : Décisions régaliennes, sécurité, présidence, armée, justice
  if (
    text.includes("présidence") ||
    text.includes("presidence") ||
    text.includes("décret") ||
    text.includes("decret") ||
    text.includes("conseil des ministres") ||
    text.includes("chef d'état") ||
    text.includes("forces armées") ||
    text.includes("état-major") ||
    text.includes("sécurité") ||
    text.includes("défense") ||
    text.includes("sommet aes") ||
    text.includes("confédération aes") ||
    text.includes("peine de mort") ||
    text.includes("code pénal") ||
    text.includes("infox")
  ) {
    return "URGENT";
  }

  // 3. IMPORTANT : Économie, diplomatie, agriculture, énergie, douanes, éducation
  if (
    text.includes("accord") ||
    text.includes("coopération") ||
    text.includes("cooperation") ||
    text.includes("économie") ||
    text.includes("economie") ||
    text.includes("agriculture") ||
    text.includes("énergie") ||
    text.includes("energie") ||
    text.includes("sonabel") ||
    text.includes("douane") ||
    text.includes("transit") ||
    text.includes("commerce") ||
    text.includes("brics") ||
    text.includes("réforme") ||
    text.includes("production")
  ) {
    return "IMPORTANT";
  }

  // 4. NORMAL : Actualité générale, culture, société, technologies
  return "NORMAL";
}

/**
 * Détermine la catégorie thématique
 */
function determineCategory(title: string, snippet: string): string {
  const text = `${title} ${snippet}`.toLowerCase();
  if (text.includes("sécurité") || text.includes("défense") || text.includes("armée") || text.includes("fds") || text.includes("vdp")) {
    return "Sécurité & Défense";
  }
  if (text.includes("aes") || text.includes("sahel") || text.includes("mali") || text.includes("niger") || text.includes("diplomatie")) {
    return "Confédération AES & Diplomatie";
  }
  if (text.includes("agriculture") || text.includes("agro") || text.includes("céréale") || text.includes("récolte") || text.includes("alimentation")) {
    return "Agriculture & Souveraineté";
  }
  if (text.includes("énergie") || text.includes("solaire") || text.includes("électricité") || text.includes("mines") || text.includes("or")) {
    return "Énergie & Ressources";
  }
  if (text.includes("économie") || text.includes("douane") || text.includes("finance") || text.includes("commerce") || text.includes("industrie")) {
    return "Économie & Commerce";
  }
  if (text.includes("science") || text.includes("concours") || text.includes("école") || text.includes("université") || text.includes("éducation")) {
    return "Éducation & Sciences";
  }
  return "Actualités Générales";
}

/**
 * Détermine le pays ou l'espace géopolitique
 */
function determineCountry(title: string, snippet: string): string {
  const text = `${title} ${snippet}`.toLowerCase();
  if (text.includes("mali") && text.includes("niger") && text.includes("burkina")) return "AES (Alliance des États du Sahel)";
  if (text.includes("burkina") || text.includes("ouaga") || text.includes("faso")) return "Burkina Faso";
  if (text.includes("mali") || text.includes("bamako")) return "Mali";
  if (text.includes("niger") || text.includes("niamey")) return "Niger";
  if (text.includes("aes") || text.includes("sahel")) return "AES";
  return "Afrique / International";
}

let isPipelineRunning = false;
let lastPipelineExecution = 0;
const MIN_INTERVAL_BETWEEN_INGESTIONS_MS = 30000; // 30 secondes minimum entre 2 analyses globales

/**
 * Exécute la collecte en temps réel des informations depuis les sources autorisées
 * - Détecte les nouvelles informations
 * - Vérifie et qualifie la source
 * - Détermine la date et l'heure réelles
 * - Détermine le niveau d'importance (Dernière minute, Urgent, Important, Normal)
 * - Génère un titre propre
 * - Génère un résumé factuel fidèle
 * - Empêche strictement les doublons
 * - Met à jour la base de données
 */
export async function refreshLiveAlerts(force = false): Promise<{
  success: boolean;
  newAlertsCount: number;
  totalAlertsCount: number;
  message: string;
}> {
  const now = Date.now();
  if (!force && now - lastPipelineExecution < MIN_INTERVAL_BETWEEN_INGESTIONS_MS) {
    const db = await getDatabase();
    return {
      success: true,
      newAlertsCount: 0,
      totalAlertsCount: db.data.realAlerts?.length || 0,
      message: "Cache d'actualités récent réutilisé.",
    };
  }

  if (isPipelineRunning) {
    const db = await getDatabase();
    return {
      success: true,
      newAlertsCount: 0,
      totalAlertsCount: db.data.realAlerts?.length || 0,
      message: "Actualisation déjà en cours.",
    };
  }

  isPipelineRunning = true;
  lastPipelineExecution = now;

  try {
    const { runFullNewsSync } = await import("./newsSyncService.ts");
    const syncResult = await runFullNewsSync({
      force,
      trigger: force ? "manual" : "auto",
    });
    const db = await getDatabase();
    return {
      success: syncResult.success,
      newAlertsCount: syncResult.itemsAdded,
      totalAlertsCount: db.data.realAlerts?.length || 0,
      message: syncResult.message,
    };
  } catch (err: any) {
    console.error("Erreur actualisation alertes dynamiques Veenem:", err);
    return {
      success: false,
      newAlertsCount: 0,
      totalAlertsCount: 0,
      message: err?.message || "Erreur lors de la récupération des alertes.",
    };
  } finally {
    isPipelineRunning = false;
  }
}

/**
 * Suggestions dynamiques basées sur l'actualité réelle et les thématiques en cours
 * - Zéro répétition
 * - Questions pertinentes découlant directement des dépêches récentes
 * - Sujets de fond si peu de nouvelles actualités
 */
export interface DynamicSuggestion {
  id: string;
  label: string;
  prompt: string;
  topic?: string;
  category: string;
  freshness: "DIRECT_ACTU" | "TENDANCE" | "FOND";
}

export async function getDynamicSuggestions(): Promise<DynamicSuggestion[]> {
  const db = await getDatabase();
  const alerts: RealAlertItem[] = db.data.realAlerts || [];

  const suggestions: DynamicSuggestion[] = [];
  const seenPrompts = new Set<string>();

  // 1. Extraire des questions dynamiques des 4 actualités les plus récentes
  const recentAlerts = alerts.slice(0, 5);

  for (const alert of recentAlerts) {
    // Nettoyer le titre pour fabriquer une question fluide
    let clean = alert.title.replace(/\s*-\s*[^-]+$/, "").trim(); // Enlever "- tv5monde" etc.
    clean = clean.replace(/^(Burkina Faso|Burkina|AES|Mali|Niger)\s*:\s*/i, "");

    const prompt1 = `Peux-tu m'expliquer les détails et le contexte concernant : "${clean}" ?`;
    const label1 = clean.length > 42 ? clean.slice(0, 42) + "..." : clean;

    if (!seenPrompts.has(prompt1)) {
      seenPrompts.add(prompt1);
      suggestions.push({
        id: `sug_${simpleHash(clean)}`,
        label: `📰 ${label1}`,
        prompt: prompt1,
        topic: alert.country,
        category: alert.category,
        freshness: "DIRECT_ACTU",
      });
    }
  }

  // 2. Compléter avec des sujets de fond géopolitiques et souverains incontournables
  const baselineSubjects: { label: string; prompt: string; category: string }[] = [
    {
      label: "🇧🇫 Souveraineté & corridors AES",
      prompt: "Quel est le point d'avancement sur les corridors commerciaux et le transit commun de la Confédération de l'AES ?",
      category: "Confédération AES",
    },
    {
      label: "🌾 Offensive Agro-pastorale",
      prompt: "Quels sont les résultats récents de l'Offensive agro-pastorale et halieutique au Burkina Faso ?",
      category: "Agriculture & Économie",
    },
    {
      label: "⚡ Autonomie énergétique & SONABEL",
      prompt: "Quels projets solaires et énergétiques récents renforcent l'autonomie du Burkina Faso ?",
      category: "Énergie",
    },
    {
      label: "🔍 Vérification d'une infox récente",
      prompt: "Quelles sont les dernières infox ou rumeurs démenties par la rédaction et les canaux officiels ?",
      category: "Fact-Check",
    },
    {
      label: "📚 Réforme éducative & sciences",
      prompt: "Quelles initiatives éducatives encouragent l'excellence scientifique et technique au Burkina Faso ?",
      category: "Éducation",
    },
  ];

  for (const item of baselineSubjects) {
    if (suggestions.length >= 8) break;
    if (!seenPrompts.has(item.prompt)) {
      seenPrompts.add(item.prompt);
      suggestions.push({
        id: `sug_base_${simpleHash(item.label)}`,
        label: item.label,
        prompt: item.prompt,
        category: item.category,
        freshness: "FOND",
      });
    }
  }

  return suggestions;
}

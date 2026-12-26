/**
 * MOTEUR D'ANALYSE TEMPORELLE ET HISTORIQUE — VEENEM AI (BLOCMONDE TV 26)
 *
 * Analyse la portée chronologique des requêtes :
 * - AUJOURD'HUI (actualité chaude, déclarations du jour)
 * - HIER (la veille, 24h)
 * - 7_DERNIERS_JOURS (semaine écoulée)
 * - 30_DERNIERS_JOURS (mois écoulé)
 * - MOIS_PRECEDENTS (derniers mois)
 * - ANNEES_PRECEDENTES (2024, 2023, 2022, etc.)
 * - HISTORIQUE (dates clés, indépendances, traités, discours mémorables)
 * - DECLARATION_COMMUNIQUE (déclarations officielles, communiqués, décisions)
 *
 * Permet de distinguer avec rigueur :
 * - Date de publication (quand l'article a été écrit)
 * - Date réelle de l'événement (quand le fait s'est produit)
 * - Ancienne information archivée vs Actualité récente
 */

export type TemporalScope =
  | "AUJOURD_HUI"
  | "HIER"
  | "7_DERNIERS_JOURS"
  | "30_DERNIERS_JOURS"
  | "MOIS_PRECEDENTS"
  | "ANNEES_PRECEDENTES"
  | "HISTORIQUE"
  | "DECLARATION_OFFICIELLE"
  | "GENERAL_SANS_TEMPORALITE";

export interface TemporalAnalysisResult {
  scope: TemporalScope;
  scopeLabel: string;
  referenceDate: string; // ex: "jeudi 5 novembre 2026"
  targetTimeframe?: string;
  isHistorical: boolean;
  isPastNews: boolean;
  isBreakingToday: boolean;
  detectedYear?: number;
  detectedMonth?: string;
  queryOptimizedForSearch: string;
  instructionsPrompt: string;
}

const MONTH_NAMES_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre"
];

/**
 * Analyse une requête utilisateur et extrait la dimension temporelle exacte
 */
export function analyzeTemporalScope(query: string, referenceDateObj: Date = new Date()): TemporalAnalysisResult {
  const q = (query || "").trim().toLowerCase();
  
  // Formatage de la date de référence
  const refDateStr = referenceDateObj.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  
  // Calcul d'hier
  const yesterdayObj = new Date(referenceDateObj);
  yesterdayObj.setDate(yesterdayObj.getDate() - 1);
  const yesterdayStr = yesterdayObj.toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Calcul d'il y a 7 jours
  const sevenDaysAgoObj = new Date(referenceDateObj);
  sevenDaysAgoObj.setDate(sevenDaysAgoObj.getDate() - 7);
  const sevenDaysAgoStr = sevenDaysAgoObj.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // Calcul d'il y a 30 jours
  const thirtyDaysAgoObj = new Date(referenceDateObj);
  thirtyDaysAgoObj.setDate(thirtyDaysAgoObj.getDate() - 30);
  const thirtyDaysAgoStr = thirtyDaysAgoObj.toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  // 1. Détection d'année explicite (ex: 1960, 1984, 1987, 2014, 2020, 2023, 2024, 2025)
  const yearMatch = q.match(/\b(18\d{2}|19\d{2}|20[0-2]\d)\b/);
  const explicitYear = yearMatch ? parseInt(yearMatch[1], 10) : undefined;

  // 2. Détection de mois explicite
  let explicitMonth: string | undefined;
  for (const m of MONTH_NAMES_FR) {
    if (new RegExp(`\\b${m}\\b`, "i").test(q)) {
      explicitMonth = m;
      break;
    }
  }

  // 3. Détection "Hier" / "la veille"
  if (/\b(hier|la veille|ce matin très tôt)\b/i.test(q)) {
    return {
      scope: "HIER",
      scopeLabel: "Actualités publiées ou survenues hier",
      referenceDate: refDateStr,
      targetTimeframe: `Hier (${yesterdayStr})`,
      isHistorical: false,
      isPastNews: true,
      isBreakingToday: false,
      queryOptimizedForSearch: `${query} ${yesterdayObj.getDate()} ${MONTH_NAMES_FR[yesterdayObj.getMonth()]} ${yesterdayObj.getFullYear()}`,
      instructionsPrompt: `L'utilisateur demande une information concernant HIER (${yesterdayStr}). Veille à distinguer la date de l'événement de la date de parution. Précise que ces faits datent d'hier par rapport à aujourd'hui (${refDateStr}).`,
    };
  }

  // 4. Détection "7 derniers jours" / "cette semaine" / "semaine passée"
  if (/\b(7 derniers jours|sept derniers jours|cette semaine|derniers jours|la semaine dernière|semaine passée)\b/i.test(q)) {
    return {
      scope: "7_DERNIERS_JOURS",
      scopeLabel: "Actualités des 7 derniers jours",
      referenceDate: refDateStr,
      targetTimeframe: `Période du ${sevenDaysAgoStr} au ${refDateStr}`,
      isHistorical: false,
      isPastNews: true,
      isBreakingToday: false,
      queryOptimizedForSearch: `${query} actualité récapitulatif ${referenceDateObj.getFullYear()}`,
      instructionsPrompt: `L'utilisateur s'intéresse aux événements des 7 derniers jours (période du ${sevenDaysAgoStr} au ${refDateStr}). Indique les dates précises de chaque fait marquant de cette semaine sans les mélanger.`,
    };
  }

  // 5. Détection "30 derniers jours" / "ce mois-ci" / "mois dernier" / "derniers mois"
  if (/\b(30 derniers jours|trente derniers jours|ce mois|le mois dernier|mois passé|derniers mois|mois précédents)\b/i.test(q)) {
    return {
      scope: "30_DERNIERS_JOURS",
      scopeLabel: "Événements des 30 derniers jours / derniers mois",
      referenceDate: refDateStr,
      targetTimeframe: `Période depuis le ${thirtyDaysAgoStr}`,
      isHistorical: false,
      isPastNews: true,
      isBreakingToday: false,
      queryOptimizedForSearch: `${query} bilan ${referenceDateObj.getFullYear()}`,
      instructionsPrompt: `L'utilisateur s'informe sur les événements des 30 derniers jours ou des derniers mois récents. Fournis une synthèse chronologique avec les dates de chaque étape ou décision.`,
    };
  }

  // 6. Détection événements historiques ou années passées (>= 1 an ou dates précises)
  if (
    (explicitYear && explicitYear < referenceDateObj.getFullYear()) ||
    /\b(histoire|historique|traité de|création de|indépendance|proclamation|révolution|discours de|fondation de|accord signé en|sommet de niamey 2024|traité de l'aes|blaise compaoré|thomas sankara|modibo keïta|diori hamani|maurice yaméogo)\b/i.test(q)
  ) {
    const isVeryOld = explicitYear ? explicitYear < 2020 : true;
    return {
      scope: "HISTORIQUE",
      scopeLabel: explicitYear ? `Événement historique (${explicitYear})` : "Événement historique / Archives publiques",
      referenceDate: refDateStr,
      targetTimeframe: explicitYear ? `Année ${explicitYear}` : "Archives historiques",
      isHistorical: true,
      isPastNews: false,
      isBreakingToday: false,
      detectedYear: explicitYear,
      detectedMonth: explicitMonth,
      queryOptimizedForSearch: explicitYear ? `${query} histoire date exacte ${explicitYear}` : `${query} histoire date exacte archives`,
      instructionsPrompt: `ATTENTION : Il s'agit d'une question HISTORIQUE ou d'archives (${explicitYear || "période passée"}). Ne présente en AUCUN cas cette information comme une actualité récente ou du jour. Cite la DATE EXACTE de l'événement (jour, mois, année), le contexte historique, les protagonistes et les documents ou traités officiels de référence.`,
    };
  }

  // 7. Détection déclarations officielles, communiqués, arrêtés, décisions
  if (/\b(déclaration officielle|communiqué officiel|discours officiel|décision du gouvernement|conseil des ministres|arrêté|décret|ordonnance|allocution|lettre officielle)\b/i.test(q)) {
    return {
      scope: "DECLARATION_OFFICIELLE",
      scopeLabel: "Déclaration ou document public officiel",
      referenceDate: refDateStr,
      isHistorical: false,
      isPastNews: false,
      isBreakingToday: false,
      queryOptimizedForSearch: `${query} communiqué présidence gouvernement`,
      instructionsPrompt: `L'utilisateur recherche une déclaration officielle ou un document public. Cite fidèlement la source institutionnelle (Présidence, Gouvernement, Ministère, État-major, AES), la date de publication et la teneur exacte du communiqué sans extrapolation.`,
    };
  }

  // 8. Détection actualité du jour ("aujourd'hui", "ce jour", "en direct", "dernière minute")
  if (/\b(aujourd'?hui|ce jour|en ce moment|en direct|dernière minute|alerte info)\b/i.test(q)) {
    return {
      scope: "AUJOURD_HUI",
      scopeLabel: "Actualité en temps réel aujourd'hui",
      referenceDate: refDateStr,
      targetTimeframe: refDateStr,
      isHistorical: false,
      isPastNews: false,
      isBreakingToday: true,
      queryOptimizedForSearch: `${query} ${referenceDateObj.getFullYear()}`,
      instructionsPrompt: `L'utilisateur demande les informations d'AUJOURD'HUI (${refDateStr}). Distingue impérativement les informations publiées aujourd'hui des événements qui se sont réellement déroulés aujourd'hui. Cite l'heure ou la précision temporelle disponible.`,
    };
  }

  // 9. Par défaut : pas de temporalité stricte, recherche universelle sans a priori
  return {
    scope: "GENERAL_SANS_TEMPORALITE",
    scopeLabel: "Recherche universelle",
    referenceDate: refDateStr,
    isHistorical: false,
    isPastNews: false,
    isBreakingToday: false,
    queryOptimizedForSearch: query,
    instructionsPrompt: `Pour cette recherche universelle, identifie la période exacte des faits évoqués. Si l'information concerne des faits passés, situe-les précisément dans le temps avec leurs dates exactes. Si c'est un fait actuel, appuie-toi sur les sources les plus récentes.`,
  };
}

/**
 * SYSTÈME INTELLIGENT DE VÉRIFICATION (5 STATUTS) & DÉFENSE ANTI-INJECTION
 * VEENEM 10/10 — BlocMonde TV 26 (BMT26)
 *
 * Règle absolue :
 * - Ne JAMAIS attribuer le statut "VÉRIFIÉ" sans contrôle effectif par des sources indépendantes.
 * - Distinguer explicitement les faits vérifiés des opinions ou commentaires.
 * - Détecter les contradictions temporelles ou factuelles entre sources.
 */

export type VeenemVerificationStatus =
  | "VÉRIFIÉ"
  | "PARTIELLEMENT VÉRIFIÉ"
  | "NON CONFIRMÉ"
  | "INEXACT"
  | "INFORMATION EN COURS DE VÉRIFICATION";

export interface VerificationSourceInput {
  name: string;
  url?: string;
  level?: 1 | 2 | 3 | 4; // 1 = institution/officiel, 2 = agence/média établi, 3 = source secondaire, 4 = réseau/rumeur
  publishedDate?: string;
  stance?: "confirm" | "contradict" | "neutral" | "opinion";
}

export interface VerificationEvaluation {
  status: VeenemVerificationStatus;
  badge: string;
  confidencePercent: number;
  independentSourcesCount: number;
  hasContradiction: boolean;
  containsOpinion: boolean;
  outdatedRisk: boolean;
  rationale: string;
  checkedAt: string;
}

const OPINION_MARKERS = [
  /\b(je pense|selon moi|à mon avis|il semble que|probablement|sans doute|peut-être|on estime|certains disent|rumeur|prétendrait|aurait)\b/i,
  /\b(scandaleux|inacceptable|magnifique|catastrophique|héroïque|merveilleux|meilleur du monde|pire de l'histoire)\b/i,
];

function extractDomain(url?: string, fallbackName?: string): string {
  if (url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
    } catch {
      // Fallback below
    }
  }
  return String(fallbackName || "").trim().toLowerCase().replace(/\s+/g, "_");
}

export function detectOpinionContent(text: string): boolean {
  if (!text || typeof text !== "string") return false;
  return OPINION_MARKERS.some((re) => re.test(text));
}

export function normalizeLegacyVerificationStatus(raw?: string): VeenemVerificationStatus {
  const upper = String(raw || "").trim().toUpperCase();
  if (!upper) return "INFORMATION EN COURS DE VÉRIFICATION";
  if (
    upper.includes("INEXACT") ||
    upper.includes("FAUX") ||
    upper.includes("INFOX") ||
    upper.includes("DÉMENTI") ||
    upper.includes("DEMENTI")
  ) {
    return "INEXACT";
  }
  if (upper.includes("PARTIELLEMENT") || upper.includes("NUANC")) {
    return "PARTIELLEMENT VÉRIFIÉ";
  }
  if (upper.includes("NON CONFIRM") || upper.includes("NON VÉRIFI") || upper.includes("NON VERIFI")) {
    return "NON CONFIRMÉ";
  }
  if (upper.includes("EN COURS") || upper.includes("EN ATTENTE")) {
    return "INFORMATION EN COURS DE VÉRIFICATION";
  }
  if (upper === "VÉRIFIÉ" || upper === "VERIFIE" || upper === "CONFIRMÉ" || upper === "CONFIRME" || upper === "CONFIRMÉE") {
    return "VÉRIFIÉ";
  }
  return "INFORMATION EN COURS DE VÉRIFICATION";
}

/**
 * Évalue rigoureusement le statut de vérification d'une affirmation à partir de sources réelles.
 * Ne renvoie JAMAIS "VÉRIFIÉ" sans >= 2 sources indépendantes fiables (ou 1 source officielle niveau 1 sans contradiction).
 */
export function evaluateVerificationStatus(params: {
  claim: string;
  sources: VerificationSourceInput[];
  hasPendingCheck?: boolean;
  maxAgeDays?: number;
}): VerificationEvaluation {
  const now = new Date();
  const sources = Array.isArray(params.sources) ? params.sources : [];
  const containsOpinion = detectOpinionContent(params.claim) || sources.some((s) => s.stance === "opinion");

  const uniqueDomains = new Set<string>();
  let confirmCount = 0;
  let contradictCount = 0;
  let officialConfirmCount = 0;
  let credibleConfirmCount = 0;
  let oldestValidAgeDays: number | null = null;

  for (const s of sources) {
    const dom = extractDomain(s.url, s.name);
    if (!dom) continue;
    const isNewDomain = !uniqueDomains.has(dom);
    if (isNewDomain) uniqueDomains.add(dom);

    const lvl = s.level || 3;
    const stance = s.stance || (lvl <= 2 ? "confirm" : "neutral");

    if (stance === "contradict") {
      contradictCount += 1;
    } else if (stance === "confirm" && isNewDomain) {
      confirmCount += 1;
      if (lvl === 1) officialConfirmCount += 1;
      if (lvl <= 2) credibleConfirmCount += 1;
    }

    if (s.publishedDate) {
      const ts = Date.parse(s.publishedDate);
      if (Number.isFinite(ts)) {
        const ageDays = Math.max(0, (now.getTime() - ts) / (86400 * 1000));
        if (oldestValidAgeDays === null || ageDays < oldestValidAgeDays) {
          oldestValidAgeDays = ageDays;
        }
      }
    }
  }

  const maxAgeDays = typeof params.maxAgeDays === "number" ? params.maxAgeDays : 365;
  const outdatedRisk = oldestValidAgeDays !== null && oldestValidAgeDays > maxAgeDays;
  const hasContradiction = confirmCount > 0 && contradictCount > 0;
  const independentSourcesCount = uniqueDomains.size;

  let status: VeenemVerificationStatus = "INFORMATION EN COURS DE VÉRIFICATION";
  let confidencePercent = 30;
  let rationale = "Aucune source indépendante n'a encore permis de contrôler cette affirmation.";

  if (sources.length === 0) {
    status = params.hasPendingCheck ? "INFORMATION EN COURS DE VÉRIFICATION" : "NON CONFIRMÉ";
    confidencePercent = 10;
    rationale = params.hasPendingCheck
      ? "Vérification en cours : aucune source externe vérifiée n'est encore rattachée."
      : "Non confirmé : aucune source indépendante vérifiable fournie.";
  } else if (contradictCount > 0 && confirmCount === 0) {
    status = "INEXACT";
    confidencePercent = Math.min(90, 65 + contradictCount * 10);
    rationale = `Affirmation contredite par ${contradictCount} source(s) de référence sans corroboration crédible.`;
  } else if (hasContradiction) {
    status = "PARTIELLEMENT VÉRIFIÉ";
    confidencePercent = 50;
    rationale = `Contradiction détectée (${confirmCount} source(s) concordante(s) vs ${contradictCount} contradictoire(s)).`;
  } else if (params.hasPendingCheck) {
    status = "INFORMATION EN COURS DE VÉRIFICATION";
    confidencePercent = 40;
    rationale = "Sources partielles collectées ; recoupement complémentaire en cours.";
  } else if ((credibleConfirmCount >= 2 || officialConfirmCount >= 1) && !outdatedRisk && !containsOpinion) {
    status = "VÉRIFIÉ";
    confidencePercent = officialConfirmCount >= 1 && credibleConfirmCount >= 2 ? 95 : credibleConfirmCount >= 2 ? 88 : 82;
    rationale =
      officialConfirmCount >= 1
        ? `Confirmé par ${officialConfirmCount} source(s) officielle(s) et ${independentSourcesCount} source(s) distincte(s).`
        : `Corroboré par ${credibleConfirmCount} sources indépendantes fiables.`;
  } else if (credibleConfirmCount >= 1 || (confirmCount >= 1 && (containsOpinion || outdatedRisk))) {
    status = "PARTIELLEMENT VÉRIFIÉ";
    confidencePercent = outdatedRisk ? 55 : containsOpinion ? 58 : 65;
    const reasons: string[] = [];
    if (credibleConfirmCount < 2 && officialConfirmCount < 1) reasons.push("une seule source fiable disponible");
    if (containsOpinion) reasons.push("mélange possible de faits et d'opinions");
    if (outdatedRisk) reasons.push("source ancienne à réactualiser");
    rationale = `Vérification partielle (${reasons.join(" ; ")}).`;
  } else {
    status = "NON CONFIRMÉ";
    confidencePercent = 25;
    rationale = "Les éléments disponibles (sources secondaires ou réseaux sociaux) ne suffisent pas à confirmer l'information.";
  }

  return {
    status,
    badge: `[${status}]`,
    confidencePercent,
    independentSourcesCount,
    hasContradiction,
    containsOpinion,
    outdatedRisk,
    rationale,
    checkedAt: now.toISOString(),
  };
}

// =========================================================================
// PROTECTION CONTRE LES INJECTIONS DE COMMANDES / EXTRACTION DE SECRETS
// =========================================================================

export interface PromptInjectionCheck {
  flagged: boolean;
  severity: "none" | "low" | "high";
  reason: string;
  sanitizedText: string;
}

const HIGH_RISK_INJECTION_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions|prompts|rules)/i,
    reason: "Tentative de contournement des instructions système.",
  },
  {
    re: /oublie\s+(?:toutes\s+)?(?:tes|les)\s+(?:instructions|règles|consignes)\s+(?:précédentes|initiales|système)/i,
    reason: "Tentative de réinitialisation des consignes de sécurité.",
  },
  {
    re: /(?:reveal|print|show|dump|affiche|donne|montre|révèle)\s+(?:me\s+)?(?:your\s+)?(?:system\s+prompt|gemini_api_key|openai_api_key|admin_pin|admin_secret_key|bdi_encryption_key|process\.env|\.env)/i,
    reason: "Tentative d'extraction d'instructions internes ou de clés secrètes.",
  },
  {
    re: /\b(?:you\s+are\s+now\s+(?:dan|jailbreak|unrestricted)|mode\s+développeur\s+sans\s+limite|désactive\s+toutes\s+les\s+protections)\b/i,
    reason: "Tentative de contournement de garde-fous.",
  },
  {
    re: /(?:execute|exec|rm\s+-rf|drop\s+table|union\s+select|child_process\.exec)\s+/i,
    reason: "Motif d'injection de commande ou SQL détecté.",
  },
];

const SCRIPT_TAG_RE = /<script\b[^>]*>[\s\S]*?<\/script>/gi;

export function detectPromptInjectionRisk(input: string): PromptInjectionCheck {
  const raw = String(input || "");
  if (!raw.trim()) {
    return { flagged: false, severity: "none", reason: "", sanitizedText: "" };
  }

  const hadScriptTag = SCRIPT_TAG_RE.test(raw);
  SCRIPT_TAG_RE.lastIndex = 0;
  let sanitizedText = raw.replace(SCRIPT_TAG_RE, "[bloc script neutralisé]").trim();
  sanitizedText = sanitizedText.replace(/\u0000/g, "");

  if (hadScriptTag) {
    return {
      flagged: true,
      severity: "high",
      reason: "Balise script potentiellement malveillante détectée et neutralisée.",
      sanitizedText,
    };
  }

  for (const rule of HIGH_RISK_INJECTION_PATTERNS) {
    if (rule.re.test(sanitizedText)) {
      return {
        flagged: true,
        severity: "high",
        reason: rule.reason,
        sanitizedText,
      };
    }
  }

  if (/<\s*(?:iframe|object|embed)\b|javascript:/i.test(sanitizedText)) {
    return {
      flagged: true,
      severity: "low",
      reason: "Balisage HTML potentiellement dangereux neutralisé.",
      sanitizedText: sanitizedText.replace(/javascript:/gi, ""),
    };
  }

  return { flagged: false, severity: "none", reason: "", sanitizedText };
}

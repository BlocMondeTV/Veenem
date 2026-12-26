/**
 * SERVICE CERTIFIÉ — IDENTIFICATION DU CRÉATEUR DE VEENEM
 * BlocMonde TV 26 (BMT26) — Ouagadougou, Burkina Faso
 *
 * Reconnaissance des questions sur le créateur / concepteur / fondateur / origine
 * et génération de la réponse officielle avec affichage automatique de la photo.
 */

import { getCanonicalAppUrl } from "./publicUrl.ts";

export const VEENEM_CREATOR_PHOTO_URL = "/veenem-createur-bmt26.png";
export const VEENEM_CREATOR_PHOTO_ALT = "Créateur de Veenem, plateforme officielle de BlocMonde TV 26";
export const VEENEM_CREATOR_PHOTO_CAPTION = "Le créateur de VEENEM — BlocMonde TV 26 (BMT26)";
export const VEENEM_CREATOR_NAME = "Ouedraogo Alassane";

/**
 * Détecte si la question de l'utilisateur porte spécifiquement sur le créateur,
 * le concepteur, le fondateur ou l'origine de VEENEM (et de son intelligence artificielle).
 *
 * RÈGLE D'EXCLUSION STRICTE (Test 4 & 5) :
 * - Si la question porte sur BlocMonde TV 26 sans mention de Veenem / IA -> retourne false.
 * - Si la question porte sur un sujet général (ex : capitale du Burkina) -> retourne false.
 */
export function isVeenemCreatorQuery(query: string): boolean {
  if (!query || typeof query !== "string") return false;

  const raw = query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();

  // 1. Détection de la cible : Veenem ou l'intelligence artificielle
  const mentionsVeenem = /\bvee?nem\b/i.test(raw);
  const mentionsAiOrAssistant =
    /\b(?:cette|cet|ton|l['’])\s*(?:ia|intelligence\s+artificielle|assistant|bot|logiciel|application|plateforme)\b/i.test(raw) ||
    /\b(?:this|the)\s*(?:ai|assistant|model|bot|platform)\b/i.test(raw);

  const isTargetVeenem = mentionsVeenem || mentionsAiOrAssistant;

  // 2. Si la question vise BlocMonde TV 26 uniquement (ex : "Qui a créé BlocMonde TV 26 ?")
  // sans cibler Veenem / l'IA, ne pas activer la photo du créateur de Veenem.
  if ((raw.includes("blocmonde") || raw.includes("bmt26") || raw.includes("bmt 26")) && !isTargetVeenem) {
    return false;
  }

  // Si ni Veenem ni l'IA n'est mentionné(e)
  if (!isTargetVeenem) {
    return false;
  }

  // 3. Motifs de création / conception / fondation / paternité / origine
  const creatorPatterns = [
    // Français
    /\bqui\s+(?:a|l['’]a)?\s*(?:cr[eé][eé]?|con[cç]u|d[eé]velopp[eé]|fond[eé]|fait|programm[eé]|invent[eé]|mis\s+au\s+point|b[aâ]ti|imagin[eé])\b/i,
    /\bqui\s+est\s+(?:le\s+|l['’]|votre\s+|ton\s+)?(?:cr[eé]ateur|concepteur|fondateur|d[eé]veloppeur|programmeur|p[eè]re|auteur|architecte|artisan|ma[iî]tre)\b/i,
    /\b(?:quel\s+est\s+le\s+nom\s+du|c['’]est\s+qui\s+le|nom\s+du|qui\s+est\s+l['’]auteur\s+de)\s*(?:cr[eé]ateur|concepteur|fondateur|auteur)\b/i,
    /\bqui\s+(?:est|se\s+trouve|se\s+cache|travaille|pilote)\s*derri[eè]re\b/i,
    /\b[aà]\s*qui\s*appartient\b/i,
    /\b(?:pr[eé]sente|pr[eé]sentez|montre|montrez|fais[- ]moi\s*voir|affiche|afficher|parle[- ]moi\s*du?)\s*(?:[- ]moi\s*)?(?:le\s+|la\s+photo\s+du?\s+|l['’]image\s+du?\s+)?(?:cr[eé]ateur|concepteur|fondateur|p[eè]re|auteur)\b/i,
    /\b(?:photo|image|portrait|clich[eé]|visage)\s*(?:du|de\s*ton|du\s*propre)?\s*(?:cr[eé]ateur|concepteur|fondateur|auteur)\b/i,
    /\b(?:quelle\s+est|c['’]est\s+quoi|d['’]o[uù]\s+vient)\s*(?:l['’])?origine\s*de\b/i,
    /\bd['’]o[uù]\s+sort\s+veenem\b/i,
    // Anglais
    /\bwho\s*(?:created|made|designed|developed|founded|built|owns|coded|architected|invented)\b/i,
    /\bwho\s*is\s*(?:the\s*)?(?:creator|founder|developer|designer|author|architect|builder)\b/i,
    /\bwho\s*is\s*behind\b/i,
    /\b(?:show|display|present)\s*(?:me\s*)?(?:the\s*)?(?:creator|founder|designer)\b/i,
    /\bwhat\s*is\s*(?:the\s*)?origin\s*of\b/i,
    // Mooré
    /\ban\s+n\s*(?:naan|maani|yalsi)\s*veenem\b/i,
  ];

  return creatorPatterns.some((regex) => regex.test(raw));
}

export interface CreatorResponsePayload {
  reply: string;
  status: "CONFIRMÉE";
  confidence: "Élevée";
  mode: string;
  showCreatorPhoto: boolean;
  media: {
    type: "image";
    url: string;
    alt: string;
    caption: string;
  };
  sources: Array<{
    name: string;
    url?: string;
    level: 1 | 2 | 3 | 4;
    date: string;
    type: string;
  }>;
}

/**
 * Génère la réponse officielle, naturelle, professionnelle, chaleureuse et concise
 * accompagnée de la photo officielle du créateur.
 */
export function buildVeenemCreatorReply(query: string, language = "fr"): CreatorResponsePayload {
  const raw = (query || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const asksExplicitNameOnly =
    raw.includes("nom du createur") ||
    raw.includes("nom de son createur") ||
    raw.includes("comment s'appelle") ||
    raw.includes("quel est son nom") ||
    raw.includes("what is his name") ||
    raw.includes("what is the name of the creator");

  let baseText = "";

  if (language === "en") {
    if (asksExplicitNameOnly) {
      baseText = `The creator and designer of **VEENEM** for BlocMonde TV 26 is **${VEENEM_CREATOR_NAME}**, originating this sovereign technological initiative developed in Ouagadougou, Burkina Faso.\n\nDiscover its creator below in picture.`;
    } else {
      baseText = `VEENEM is the official artificial intelligence platform of BlocMonde TV 26 (BMT26), designed to provide smart assistance, verified information, and digital services.\n\nThis project is spearheaded by its creator and designer, at the origin of this technological initiative developed in Burkina Faso.\n\nVEENEM embodies the vision of BlocMonde TV 26: making information, communication, and artificial intelligence accessible to everyone.\n\nDiscover its creator below in picture.`;
    }
  } else {
    // Français (réponse de référence officielle demandée par l'administrateur)
    if (asksExplicitNameOnly) {
      baseText = `Le créateur et concepteur de **VEENEM** pour BlocMonde TV 26 est **${VEENEM_CREATOR_NAME}**, à l'origine de cette initiative technologique souveraine développée au Burkina Faso.\n\nDécouvrez son créateur en image.`;
    } else {
      baseText = `VEENEM est la plateforme officielle d'intelligence artificielle de BlocMonde TV 26 (BMT26), conçue pour offrir une assistance intelligente, des informations et des services numériques.\n\nSon projet est porté par son créateur et concepteur, à l'origine de cette initiative technologique développée au Burkina Faso.\n\nVEENEM s'inscrit dans la vision de BlocMonde TV 26 : rendre l'information, la communication et l'intelligence artificielle plus accessibles à tous.\n\nDécouvrez maintenant son créateur en image.`;
    }
  }

  // Intégration de l'image Markdown avec texte alternatif et légende conformes
  const markdownImageBlock = `\n\n![${VEENEM_CREATOR_PHOTO_ALT}](${VEENEM_CREATOR_PHOTO_URL})\n\n*${VEENEM_CREATOR_PHOTO_CAPTION}*\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;

  const fullReply = baseText + markdownImageBlock;

  return {
    reply: fullReply,
    status: "CONFIRMÉE",
    confidence: "Élevée",
    mode: "chat",
    showCreatorPhoto: true,
    media: {
      type: "image",
      url: VEENEM_CREATOR_PHOTO_URL,
      alt: VEENEM_CREATOR_PHOTO_ALT,
      caption: VEENEM_CREATOR_PHOTO_CAPTION,
    },
    sources: [
      {
        name: "Direction Générale & Rédaction BlocMonde TV 26",
        url: getCanonicalAppUrl(),
        level: 1,
        date: new Date().toLocaleDateString("fr-FR"),
        type: "officielle",
      },
    ],
  };
}

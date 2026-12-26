/**
 * MODULE CENTRALISÉ DE NETTOYAGE ET SÉCURISATION HTML / FLUX RSS
 * VEENEM AI — BLOCMONDE TV 26
 *
 * Règles strictes :
 * 1. Zéro code HTML brut affiché à l'utilisateur
 * 2. Zéro URL RSS technique affichée comme texte ou résumé
 * 3. Extraction fidèle des liens réels et des sources primaires
 * 4. Gestion élégante des champs manquants ("Résumé non disponible.")
 * 5. Zéro hallucination, zéro données fictives
 */

export interface ExtractedLink {
  url: string;
  text: string;
}

export interface CleanExtractionResult {
  text: string;
  links: ExtractedLink[];
  extractedTitle?: string;
  extractedSource?: string;
}

/**
 * Décode les entités HTML et XML courantes et numériques
 */
export function decodeHtmlEntities(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&rsquo;|&lsquo;/g, "’")
    .replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&laquo;/g, "«")
    .replace(/&raquo;/g, "»")
    .replace(/&ndash;/g, "–")
    .replace(/&mdash;/g, "—")
    .replace(/&hellip;/g, "…")
    .replace(/&oelig;/g, "œ")
    .replace(/&OElig;/g, "Œ")
    .replace(/&eacute;/g, "é")
    .replace(/&egrave;/g, "è")
    .replace(/&ecirc;/g, "ê")
    .replace(/&agrave;/g, "à")
    .replace(/&acirc;/g, "â")
    .replace(/&ccedil;/g, "ç")
    .replace(/&ucirc;/g, "û")
    .replace(/&ugrave;/g, "ù")
    .replace(/&icirc;/g, "î")
    .replace(/&iuml;/g, "ï")
    .replace(/&ocirc;/g, "ô")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => {
      const num = parseInt(code, 10);
      return !isNaN(num) && num > 0 && num < 65536 ? String.fromCharCode(num) : " ";
    })
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const num = parseInt(hex, 16);
      return !isNaN(num) && num > 0 && num < 65536 ? String.fromCharCode(num) : " ";
    });
}

/**
 * Supprime toute balise HTML, scripts, styles, et normalise les espaces
 */
export function stripHtmlTags(str: string): string {
  if (!str) return "";
  // 1. Déballer les CDATA
  let clean = str.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1");
  // 2. Éliminer scripts et styles
  clean = clean
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ");
  // 3. Remplacer les balises HTML par un espace
  clean = clean.replace(/<[^>]+>/g, " ");
  // 4. Décoder les entités
  clean = decodeHtmlEntities(clean);
  // 5. Deuxième passe de sécurité contre le double encodage (&lt;a href=...)
  clean = clean.replace(/<[^>]+>/g, " ");
  // 6. Normaliser les espaces
  return clean.replace(/\s+/g, " ").trim();
}

/**
 * Analyse en profondeur un fragment HTML/XML (ex: <description> RSS Google News, dépêches d'agences)
 * Extrait les liens réels, le titre propre, la source éventuelle et le texte nettoyé.
 */
export function cleanAndExtractHtml(rawHtml: string, fallbackTitle = ""): CleanExtractionResult {
  if (!rawHtml || typeof rawHtml !== "string") {
    return { text: "", links: [], extractedTitle: fallbackTitle };
  }

  // Étape 1 : CDATA et pré-décodage des entités de base pour révéler la structure balisée
  let unescaped = rawHtml
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");

  // Étape 2 : Extraction des liens <a>
  const links: ExtractedLink[] = [];
  let extractedTitle = "";
  const linkRegex = /<a\s+[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let linkMatch;
  while ((linkMatch = linkRegex.exec(unescaped)) !== null) {
    const href = linkMatch[1]?.trim();
    const anchorText = stripHtmlTags(linkMatch[2] || "");
    if (href && !href.startsWith("javascript:")) {
      links.push({ url: href, text: anchorText });
      if (!extractedTitle && anchorText.length > 5) {
        extractedTitle = anchorText;
      }
    }
  }

  // Étape 3 : Extraction de la source dans <font color="#...">Source</font> (format Google News)
  let extractedSource = "";
  const fontMatch = /<font[^>]*>([\s\S]*?)<\/font>/i.exec(unescaped);
  if (fontMatch) {
    extractedSource = stripHtmlTags(fontMatch[1]);
  }

  // Étape 4 : Suppression de toutes les balises HTML
  let cleanText = stripHtmlTags(unescaped);

  // Étape 5 : Détection des cas où le résumé n'est en fait QUE le titre ou titre + source
  const referenceTitle = (fallbackTitle || extractedTitle).toLowerCase().trim();
  const lowerText = cleanText.toLowerCase().trim();

  if (referenceTitle && lowerText) {
    // Si le texte commence par le titre et ne contient rien d'autre que la source ou quelques mots
    if (lowerText === referenceTitle || lowerText.startsWith(referenceTitle)) {
      const remainder = lowerText.replace(referenceTitle, "").trim();
      // Si le résidu est court (nom de source) ou vide, il n'y a pas de véritable résumé
      if (remainder.length < 50) {
        cleanText = "";
      }
    }
  }

  // Étape 6 : Si le texte contient encore des résidus d'URL (ex: "https://news.google.com/...")
  if (cleanText.startsWith("http://") || cleanText.startsWith("https://")) {
    cleanText = "";
  }

  return {
    text: cleanText,
    links,
    extractedTitle,
    extractedSource,
  };
}

export interface NormalizedArticlePayload {
  title: string;
  summary: string;
  sourceName: string;
  sourceUrl: string;
  articleUrl: string;
  hasSummary: boolean;
}

/**
 * Normalise complètement une dépêche brute provenant d'un flux externe (RSS, API, Scraping)
 * Garantit qu'aucun code HTML, aucune balise ni aucune URL brute n'apparaît dans le titre ou résumé.
 */
export function normalizeExternalArticle(raw: {
  rawTitle?: string;
  rawSnippet?: string;
  itemLink?: string;
  sourceTagUrl?: string;
  sourceTagName?: string;
}): NormalizedArticlePayload {
  // 1. Nettoyage du titre
  let cleanTitle = stripHtmlTags(raw.rawTitle || "");
  let inferredSource = stripHtmlTags(raw.sourceTagName || "");

  // Si le titre contient " - NomSource"
  if (cleanTitle.includes(" - ")) {
    const parts = cleanTitle.split(" - ");
    if (parts.length >= 2) {
      const candidateSource = parts[parts.length - 1].trim();
      if (!inferredSource && candidateSource.length > 1 && candidateSource.length < 40) {
        inferredSource = candidateSource;
      }
      cleanTitle = parts.slice(0, parts.length - 1).join(" - ").trim();
    }
  }

  // 2. Nettoyage et extraction de la description
  const extraction = cleanAndExtractHtml(raw.rawSnippet || "", cleanTitle);

  // Si le titre était vide mais qu'un lien avait un titre
  if (!cleanTitle && extraction.extractedTitle) {
    cleanTitle = extraction.extractedTitle;
  }

  // Si aucun titre n'a pu être extrait, appliquer la règle 11
  if (!cleanTitle) {
    cleanTitle = "Information disponible — consulter la source";
  }

  // Source
  if (!inferredSource && extraction.extractedSource) {
    inferredSource = extraction.extractedSource;
  }
  if (!inferredSource) {
    inferredSource = "Organe de presse certifié";
  }

  // URLs : distinguer l'article et la source primaire
  const articleUrl = raw.itemLink?.trim() || extraction.links[0]?.url || "";
  let sourceUrl = raw.sourceTagUrl?.trim() || "";

  // Si sourceUrl est vide, essayer d'extraire le domaine depuis articleUrl
  if (!sourceUrl && articleUrl) {
    try {
      const u = new URL(articleUrl);
      if (!u.hostname.includes("google.com")) {
        sourceUrl = `${u.protocol}//${u.hostname}`;
      } else {
        sourceUrl = articleUrl;
      }
    } catch {
      sourceUrl = articleUrl;
    }
  }

  // Résumé : vérifier s'il existe un vrai texte
  let finalSummary = extraction.text.trim();
  const hasSummary = finalSummary.length > 25;

  if (!hasSummary) {
    finalSummary = "Résumé non disponible.";
  }

  return {
    title: cleanTitle,
    summary: finalSummary,
    sourceName: inferredSource,
    sourceUrl: sourceUrl || articleUrl,
    articleUrl: articleUrl || sourceUrl,
    hasSummary,
  };
}

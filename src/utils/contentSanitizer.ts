/**
 * UTILITAIRE FRONTEND DE SÉCURISATION ET NETTOYAGE D'AFFICHAGE
 * VEENEM AI — BLOCMONDE TV 26
 *
 * Élimine tout risque d'affichage de balises HTML, entités non décodées
 * ou URLs techniques dans les cartes et notifications.
 */

export function sanitizeText(str?: string | null): string {
  if (!str) return "";
  let clean = String(str);

  // Éliminer balises HTML
  clean = clean.replace(/<[^>]+>/g, " ");

  // Décoder entités basiques
  clean = clean
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ");

  // Deuxième passe
  clean = clean.replace(/<[^>]+>/g, " ");

  return clean.replace(/\s+/g, " ").trim();
}

export function sanitizeSummaryForDisplay(summary?: string | null, title?: string | null): string {
  if (!summary) return "Résumé non disponible.";
  const clean = sanitizeText(summary);

  // Si le résumé commence par du HTML résiduel ou une URL brute
  if (clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("<a")) {
    return "Résumé non disponible.";
  }

  // Si le résumé est vide ou trop court
  if (clean.length < 15) {
    return "Résumé non disponible.";
  }

  // Si le résumé est identique au titre
  if (title) {
    const cleanTitle = sanitizeText(title).toLowerCase();
    if (clean.toLowerCase() === cleanTitle) {
      return "Résumé non disponible.";
    }
  }

  return clean;
}

export function sanitizeTitleForDisplay(title?: string | null): string {
  if (!title) return "Information disponible — consulter la source";
  const clean = sanitizeText(title);
  if (!clean || clean.startsWith("http://") || clean.startsWith("https://") || clean.startsWith("<a")) {
    return "Information disponible — consulter la source";
  }
  return clean;
}

/**
 * Fusionne proprement une suite de réponse interrompue avec le texte déjà reçu,
 * en retirant les formules d'introduction redondantes et tout chevauchement de fin/début.
 */
export function mergeContinuationText(base: string, rawAddition: string): string {
  const cleanBase = (base || "").trimEnd();
  if (!rawAddition) return cleanBase;

  const addition = rawAddition
    .replace(
      /^(?:bien\s+s[uû]r[,\s]+)?(?:voici\s+la\s+suite|la\s+suite|suite\s+de\s+la\s+r[ée]ponse|poursuivons)\s*[:\-–—.]*\s*/i,
      ""
    )
    .replace(/^\.{3}\s*/, "");

  if (!addition.trim()) return cleanBase;
  if (!cleanBase) return addition.trimStart();

  const maxCheck = Math.min(cleanBase.length, addition.length, 240);
  const baseTail = cleanBase.slice(-maxCheck);
  let overlapLen = 0;

  for (let len = maxCheck; len >= 8; len--) {
    const suffix = baseTail.slice(baseTail.length - len);
    if (addition.startsWith(suffix)) {
      overlapLen = len;
      break;
    }
  }

  if (overlapLen === 0) {
    const lowerBaseTail = baseTail.toLowerCase();
    const lowerAddHead = addition.slice(0, maxCheck).toLowerCase();
    for (let len = maxCheck; len >= 14; len--) {
      const suffix = lowerBaseTail.slice(lowerBaseTail.length - len);
      if (lowerAddHead.startsWith(suffix)) {
        overlapLen = len;
        break;
      }
    }
  }

  const deduped = addition.slice(overlapLen);
  if (!deduped.trim()) return cleanBase;

  if (overlapLen > 0) {
    return `${cleanBase}${deduped}`;
  }

  const needsSpace =
    !/[\s\n(\[{"'«]$/.test(cleanBase) &&
    !/^[\s\n.,;:!?)\]}"'»]/.test(deduped);

  return `${cleanBase}${needsSpace ? " " : ""}${needsSpace ? deduped.replace(/^\s+/, "") : deduped}`;
}


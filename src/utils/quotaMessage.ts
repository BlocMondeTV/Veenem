/**
 * Module officiel VEENEM — Gestion du message personnalisé après épuisement du quota
 * BlocMonde TV 26 (BMT26) — Patriotisme à vie 🇧🇫
 */

/**
 * Extrait le prénom réel de l'utilisateur connecté à partir de son profil Firebase / compte.
 * Ne retourne rien (chaîne vide) si aucun prénom n'est renseigné pour éviter d'inventer une identité.
 */
export function extractUserFirstName(user?: any, profile?: any): string {
  // 1. Priorité au prénom explicite du profil
  if (profile?.firstName && typeof profile.firstName === "string" && profile.firstName.trim()) {
    return cleanFirstName(profile.firstName);
  }
  if (profile?.prenom && typeof profile.prenom === "string" && profile.prenom.trim()) {
    return cleanFirstName(profile.prenom);
  }

  // 2. Nom d'affichage (displayName / name)
  const rawDisplayName = (profile?.displayName || profile?.name || user?.displayName || "")?.trim();
  if (rawDisplayName) {
    // Si le nom contient "Alassane" (ex. "Alassane Ouedraogo" ou "Ouedraogo Alassane")
    if (/alassane/i.test(rawDisplayName)) {
      return "Alassane";
    }
    const parts = rawDisplayName.split(/[\s,]+/);
    if (parts.length > 0) {
      const firstPart = cleanFirstName(parts[0]);
      if (firstPart.length >= 2) {
        return firstPart;
      }
    }
  }

  // 3. Cas particulier du compte administrateur / utilisateur principal identifié par email
  if (user?.email) {
    const emailLower = user.email.toLowerCase();
    if (emailLower.includes("alasslcrking") || emailLower.includes("alassane")) {
      return "Alassane";
    }
  }

  return "";
}

function cleanFirstName(name: string): string {
  if (!name) return "";
  const cleaned = name.trim().replace(/^[^\p{L}]+/u, "");
  if (!cleaned) return "";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Message officiel de VEENEM avec remplacement exact de [Prénom] :
 * « 🥹 [Prénom], j'aimerais bien continuer mais le quota du jour est atteint, ça me fera plaisir que tu te recharges en VEENEM Pro pour débloquer toutes tes fonctions 🤗. Je compte sur toi pour qu'on puisse terminer ! »
 */
export function getQuotaExhaustedOfficialMessage(user?: any, profile?: any): string {
  const firstName = extractUserFirstName(user, profile);
  if (firstName) {
    return `🥹 ${firstName}, j'aimerais bien continuer mais le quota du jour est atteint, ça me fera plaisir que tu te recharges en VEENEM Pro pour débloquer toutes tes fonctions 🤗. Je compte sur toi pour qu'on puisse terminer !`;
  }
  // Formule de remplacement naturelle sans inventer d'identité
  return `🥹 J'aimerais bien continuer mais le quota du jour est atteint, ça me fera plaisir que tu te recharges en VEENEM Pro pour débloquer toutes tes fonctions 🤗. Je compte sur toi pour qu'on puisse terminer !`;
}

/**
 * Vérifie si un message est le message officiel de quota épuisé
 */
export function isQuotaExhaustedMessage(content?: string): boolean {
  if (!content) return false;
  const lower = content.toLowerCase();
  return lower.includes("j'aimerais bien continuer mais le quota du jour est atteint") &&
         lower.includes("veenem pro");
}

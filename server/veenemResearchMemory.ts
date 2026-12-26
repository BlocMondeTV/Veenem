/**
 * MÉMOIRE ET CONTINUITÉ DOCUMENTAIRE DE VEENEM AI
 * BlocMonde TV 26
 *
 * Permet de conserver l'historique structuré des recherches, documents et vérifications
 * effectuées par Veenem avec isolation stricte par utilisateur (confidentialité garantie).
 */

export interface ResearchedFactDossier {
  id: string;
  userId?: string;
  query: string;
  topic: string;
  temporalScope: string;
  referenceDate: string;
  eventDate?: string;
  publicationDate?: string;
  verificationStatus: "CONFIRMÉ" | "ANNONCÉ OFFICIELLEMENT" | "EN ATTENTE DE CONFIRMATION" | "INFORMATION NON VÉRIFIÉE" | "FAUX OU DÉMENTI";
  summary: string;
  sources: Array<{
    name: string;
    title: string;
    url: string;
    publishedDate?: string;
    level: 1 | 2 | 3 | 4;
  }>;
  researchedAt: string;
  timestampMs: number;
}

const memoryStore: ResearchedFactDossier[] = [];
const MAX_MEMORY_ITEMS = 150;

/**
 * Enregistre un dossier de recherche vérifié dans la mémoire documentaire isolée par utilisateur
 */
export function recordResearchDossier(dossier: Omit<ResearchedFactDossier, "id" | "researchedAt" | "timestampMs">): ResearchedFactDossier {
  const cleanUserId = dossier.userId ? String(dossier.userId).trim() : "__public__";
  const item: ResearchedFactDossier = {
    ...dossier,
    userId: cleanUserId,
    id: `dos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    researchedAt: new Date().toISOString(),
    timestampMs: Date.now(),
  };

  // Éviter les doublons exacts uniquement au sein du même périmètre utilisateur
  const existingIdx = memoryStore.findIndex(
    (d) =>
      (d.userId || "__public__") === cleanUserId &&
      d.query.toLowerCase() === dossier.query.toLowerCase()
  );
  if (existingIdx >= 0) {
    memoryStore[existingIdx] = item;
  } else {
    memoryStore.unshift(item);
    if (memoryStore.length > MAX_MEMORY_ITEMS) {
      memoryStore.pop();
    }
  }

  return item;
}

/**
 * Recherche dans la mémoire documentaire en respectant strictement l'isolation entre utilisateurs.
 * Un utilisateur ne voit JAMAIS les dossiers privés d'un autre utilisateur.
 */
export function findInResearchMemory(query: string, userId?: string): ResearchedFactDossier[] {
  const q = (query || "").toLowerCase().trim();
  if (!q || q.length < 3) return [];

  const scope = userId ? String(userId).trim() : "__public__";
  const words = q.split(/\s+/).filter((w) => w.length > 3);
  if (words.length === 0) return [];

  return memoryStore
    .filter((d) => {
      const owner = d.userId || "__public__";
      if (owner !== scope && owner !== "__public__") return false;
      const target = `${d.query} ${d.topic} ${d.summary}`.toLowerCase();
      return words.some((w) => target.includes(w));
    })
    .slice(0, 3);
}

/**
 * Récupère les dossiers récents accessibles à un utilisateur donné (ou publics si non précisé)
 */
export function getRecentResearchDossiers(limit = 10, userId?: string): ResearchedFactDossier[] {
  const scope = userId ? String(userId).trim() : "__public__";
  return memoryStore
    .filter((d) => {
      const owner = d.userId || "__public__";
      return owner === scope || owner === "__public__";
    })
    .slice(0, limit);
}

/**
 * Supprime intégralement les éléments de mémoire privée appartenant à un utilisateur donné
 */
export function clearUserResearchMemory(userId: string): number {
  const scope = String(userId || "").trim();
  if (!scope || scope === "__public__") return 0;
  let removed = 0;
  for (let i = memoryStore.length - 1; i >= 0; i--) {
    if (memoryStore[i].userId === scope) {
      memoryStore.splice(i, 1);
      removed += 1;
    }
  }
  return removed;
}

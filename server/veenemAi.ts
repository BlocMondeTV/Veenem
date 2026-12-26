import {
  getSystemInstruction,
  INSTITUTIONAL_SYSTEM_INSTRUCTIONS,
  sanitizeInstitutionalVocabulary,
  isSearchGroundingAvailable,
  markSearchGroundingExhausted,
} from "./institutionalRules.ts";
import {
  executeMultiEngineVerification,
  isVolatileQuery,
  requiresWebSearch,
} from "./multiEngineVerification.ts";
import { getCanonicalAppUrl } from "./publicUrl.ts";

export interface GroundingSource {
  title: string;
  url: string;
}

export interface VeenemAnswer {
  text: string;
  sources: GroundingSource[];
  modelUsed: string;
  disagreementDetected?: boolean;
}

const getVeenemCoreInstruction = () => `Tu es Veenem, l'assistant intelligent et lucide dédié au Burkina Faso, à l'AES et aux enjeux actuels, conçu sous l'écosystème BlocMonde TV 26 (BMT26).
Fournis des réponses claires, exactes, nuancées et directement utiles, avec un haut niveau de fiabilité, de discrétion technique et d'économie de tokens.
${getSystemInstruction()}`;

/**
 * Fonction principale pour générer la réponse de Veenem
 * Connectée au système multi-vérification (OpenAI Web Search + Gemini + Sources officielles).
 * 
 * @param {string} promptUtilisateur - La question posée par l'utilisateur
 * @returns {Promise<string>} La réponse textuelle de Veenem
 */
export async function poserQuestionAVeenem(
  promptUtilisateur: string
): Promise<string> {
  try {
    const multiResult = await executeMultiEngineVerification(promptUtilisateur);
    console.log("--- Réponse Multi-Vérification Veenem ---");
    console.log(multiResult.reply);

    if (multiResult.sources.length > 0) {
      console.log("\n--- Sources utilisées pour la vérification ---");
      multiResult.sources.forEach((s) => {
        console.log(`- [Niveau ${s.level}] ${s.name} : ${s.url || "Source certifiée BMT26"}`);
      });
    }

    return multiResult.reply;
  } catch (error) {
    console.error("Erreur lors de la génération de la réponse :", error);
    return `Désolé, une erreur technique est survenue lors de la consultation des sources en direct. Veenem reste à votre écoute pour toute autre demande.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }
}

/**
 * Version étendue retournant également la liste structurée des sources pour l'API
 */
export async function poserQuestionAVeenemDetaillee(
  promptUtilisateur: string
): Promise<VeenemAnswer> {
  const multiResult = await executeMultiEngineVerification(promptUtilisateur);

  const sources: GroundingSource[] = multiResult.sources.map((s) => ({
    title: s.name,
    url: s.url || getCanonicalAppUrl(),
  }));

  return {
    text: multiResult.reply,
    sources,
    modelUsed: multiResult.modelUsed,
    disagreementDetected: multiResult.disagreementDetected,
  };
}

// Exécution directe en ligne de commande si invoqué via `npx tsx server/veenemAi.ts`
if (process.argv[1]?.endsWith("veenemAi.ts")) {
  const question = process.argv[2] || "Qui est le premier ministre du Burkina Faso actuellement ?";
  console.log(`[Veenem AI] Question posée : "${question}"\n`);
  poserQuestionAVeenem(question).then(() => {
    process.exit(0);
  });
}

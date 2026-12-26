import { generateImageAi, isImageAiConfigured } from "./imageAiService.ts";

/**
 * VEENEM Context Orchestrator — BlocMonde TV 26
 * Maintient le contexte conversationnel, résout les requêtes courtes
 * et assure la stricte vérité opérationnelle des capacités IA (Zéro simulation).
 */

export interface ContextResolution {
  type: "IMAGE_INQUIRY" | "IMAGE_GENERATE" | "CONTINUATION" | "DIRECT_ANSWER" | "STANDARD";
  reply?: string;
  media?: {
    type: "image";
    url: string;
    alt: string;
    caption: string;
  };
  status?: "CONFIRMÉE" | "NON CONFIRMÉE" | "INFORMATION INSUFFISANTE";
  confidence?: "Élevée" | "Moyenne" | "Faible";
  resolvedPrompt?: string;
  augmentedUserMessage?: string;
}

/**
 * 1. Détection des questions sur la capacité de génération d'images
 * Ex: « Tu peux maintenant générer une image ? », « Peux-tu générer une image ? »
 */
export function isImageCapabilityInquiry(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  const clean = query.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const patterns = [
    /(?:tu\s+peux|peux[- ]tu|est[- ]ce\s+que\s+tu\s+peux|sais[- ]tu|es[- ]tu\s+capable\s+de)\s+(?:maintenant\s+)?(?:generer|creer|produire|faire)\s+(?:une|des)?\s*images?/i,
    /(?:tu\s+peux|peux[- ]tu|est[- ]ce\s+que\s+tu\s+peux)\s+(?:maintenant\s+)?(?:dessiner|illustrer)/i,
    /(?:generateur\s+d['’]images?|generation\s+d['’]images?|module\s+image)\s+(?:fonctionne|est\s+(?:disponible|connecte|operationnel|pret))/i,
    /^peux[- ]tu\s+generer\s+une\s+image\s*\??$/i,
    /^tu\s+peux\s+generer\s+une\s+image\s*\??$/i,
    /^tu\s+peux\s+maintenant\s+generer\s+une\s+image\s*\??$/i,
    /^tu\s+sais\s+faire\s+des\s+images\s*\??$/i,
  ];

  return patterns.some((p) => p.test(clean));
}

/**
 * 2. Détection d'une demande de génération d'image
 * Ex: « Génère un studio de télévision moderne pour BlocMonde TV 26. », « Fais-moi une couverture pour cet exposé »
 */
export function isImageGenerationCommand(query: string, history: any[] = []): { isCommand: boolean; prompt: string } {
  if (!query || typeof query !== "string") return { isCommand: false, prompt: "" };
  const clean = query.trim();
  const lower = clean.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // Cas 1 : Demande explicite avec verbe d'action de création visuelle
  const directImageRegex = /^(?:genere|cree|produis|dessine|illustre|fais[- ]moi|fais)\s+(?:moi\s+)?(?:maintenant\s+)?(?:une|un|des)?\s*(?:image|illustration|visuel|couverture|affiche|dessin|tableau|photo|studio|scene|banniere)\s+(?:pour|de|d['’]|representant|avec)?\s*(.+)/i;
  const directMatch = clean.match(directImageRegex);
  if (directMatch && directMatch[1]) {
    return { isCommand: true, prompt: clean };
  }

  // Cas 2 : Demande explicite commençant par "Génère..." pour un objet visuel (studio, portrait, drapeau, paysage, etc.)
  if (/^genere\s+(?:un|une|des)\s+(?:studio|portrait|paysage|drapeau|monument|carte|logo|visuel)/i.test(lower)) {
    return { isCommand: true, prompt: clean };
  }

  // Cas 3 : Couverture pour un travail/exposé
  if (/(?:fais[- ]moi|fais|genere|cree)\s+(?:maintenant\s+)?(?:une\s+)?couverture\s+(?:pour\s+cet\s+expose|pour\s+ce\s+document|pour\s+ce\s+memoire|pour\s+cet\s+article)/i.test(lower)) {
    // Retrouver le sujet de l'exposé dans l'historique
    let contextSubject = "Exposé académique";
    for (let i = history.length - 1; i >= 0; i--) {
      const hContent = history[i]?.content || history[i]?.parts?.[0]?.text || "";
      const subjectMatch = hContent.match(/(?:Guerre\s+d['’]Alg[ée]rie|expos[ée]\s+sur\s+([^\n.]+)|m[ée]moire\s+sur\s+([^\n.]+)|sujet\s*:\s*([^\n.]+))/i);
      if (subjectMatch) {
        contextSubject = subjectMatch[0];
        break;
      }
    }
    return {
      isCommand: true,
      prompt: `Illustration officielle et esthétique de couverture pour l'exposé : « ${contextSubject} ». Style documentaire soigné, dignité historique et académique, BlocMonde TV 26.`,
    };
  }

  // Cas 4 : Commande courte d'exécution (« Fais-le », « Génère », « Lance », « Oui ») suite à une description d'image
  const shortAffirmative = /^(?:fais[- ]le|fais le|genere[- ]le|genere|lance|vas[- ]y|execute|oui|oui fais-le|d['’]accord fais[- ]le)\b/i.test(lower);
  if (shortAffirmative && history && history.length > 0) {
    // Vérifier les derniers messages dans l'historique
    for (let i = history.length - 1; i >= 0; i--) {
      const msg = history[i];
      const text = (msg.content || msg.text || msg.parts?.[0]?.text || "").trim();
      const role = msg.role;

      // Si le dernier message utilisateur était une description d'image
      if (role === "user" && text.length > 10 && !shortAffirmative) {
        return { isCommand: true, prompt: text };
      }

      // Si l'assistant avait proposé « Dis-moi ce que tu veux créer » ou similaire
      if (role === "assistant" || role === "model") {
        if (/decris[- ]moi|que souhaites[- ]tu creer|generer une image/i.test(text)) {
          // Chercher le message utilisateur qui a fourni la description
          const prevUser = history.slice(i + 1).find((m: any) => m.role === "user");
          if (prevUser) {
            const prevText = (prevUser.content || prevUser.text || prevUser.parts?.[0]?.text || "").trim();
            if (prevText && prevText.length > 5) {
              return { isCommand: true, prompt: prevText };
            }
          }
        }
      }
    }
  }

  return { isCommand: false, prompt: "" };
}

/**
 * 3. Détection des commandes de continuation textuelle courte
 * Ex: « répond », « continue », « continue mon exposé sur la Guerre d'Algérie », « poursuis », « recommence »
 */
export function isTextContinuationCommand(query: string): boolean {
  if (!query || typeof query !== "string") return false;
  const clean = query.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const patterns = [
    /^r[ée]ponds?\b/i,
    /^continue\b/i,
    /^poursuis?\b/i,
    /^suite\b/i,
    /^termine\b/i,
    /^chapitre\s+suivant\b/i,
    /^section\s+suivante\b/i,
    /^partie\s+suivante\b/i,
    /^continue\s+mon\s+expos[ée]/i,
    /^continue\s+le\s+m[ée]moire/i,
    /^continue\s+la\s+r[ée]daction/i,
    /^recommence\b/i,
    /^modifie\b/i,
  ];

  return patterns.some((p) => p.test(clean));
}

/**
 * Résout le contexte conversationnel et orchestre la réponse appropriée
 */
export async function resolveContextualRequest(
  userMessage: string,
  history: any[] = [],
  userId: string = "user"
): Promise<ContextResolution> {
  const cleanQuery = (userMessage || "").trim();

  // 1. Question sur la capacité du générateur d'images
  if (isImageCapabilityInquiry(cleanQuery)) {
    const isEngineActive = isImageAiConfigured();
    if (isEngineActive) {
      return {
        type: "IMAGE_INQUIRY",
        reply: `Oui. Je peux générer une image. Décris-moi simplement ce que tu souhaites créer.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
        status: "CONFIRMÉE",
        confidence: "Élevée",
      };
    } else {
      return {
        type: "IMAGE_INQUIRY",
        reply: `La génération d'images n'est pas encore opérationnelle dans cette version de VEENEM. Le module doit être connecté à un véritable moteur de génération d'images avant que je puisse créer une image.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
        status: "INFORMATION INSUFFISANTE",
        confidence: "Élevée",
      };
    }
  }

  // 2. Commande d'exécution réelle d'image
  const imageCmd = isImageGenerationCommand(cleanQuery, history);
  if (imageCmd.isCommand && imageCmd.prompt) {
    const isEngineActive = isImageAiConfigured();
    if (!isEngineActive) {
      return {
        type: "IMAGE_GENERATE",
        reply: `La génération d'images n'est pas encore opérationnelle dans cette version de VEENEM. Le module doit être connecté à un véritable moteur de génération d'images avant que je puisse créer une image.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
        status: "INFORMATION INSUFFISANTE",
        confidence: "Élevée",
      };
    }

    // Appel au véritable moteur de génération d'images
    try {
      const genResult = await generateImageAi({
        prompt: imageCmd.prompt,
        format: "1:1",
        style: "professionnel",
        withLogoWatermark: true,
        userId,
      });

      if (genResult.success && genResult.creation) {
        const imageSource = genResult.creation.imageUrl;
        return {
          type: "IMAGE_GENERATE",
          reply: `Voici l'image générée selon votre description : « **${imageCmd.prompt}** ».\n\n![Image générée par intelligence artificielle — illustration](${imageSource})\n\n*Image générée par intelligence artificielle — illustration.*`,
          media: {
            type: "image",
            url: imageSource,
            alt: imageCmd.prompt,
            caption: "Image générée par intelligence artificielle — illustration VEENEM (BMT26)",
          },
          status: "CONFIRMÉE",
          confidence: "Élevée",
          resolvedPrompt: imageCmd.prompt,
        };
      } else {
        // En cas d'erreur réelle (quota dépassé ou indisponibilité)
        return {
          type: "IMAGE_GENERATE",
          reply: `⚠️ Le service de génération d'images a rencontré une limitation technique : ${genResult.message || "Erreur de connexion au fournisseur d'images"}.\n\nOrigine : ${genResult.errorType || "Fournisseur non disponible"}.\n\n*Rappel déontologique VEENEM : Aucune fausse image ni image simulée ne sera présentée sans génération authentique.*`,
          status: "NON CONFIRMÉE",
          confidence: "Faible",
        };
      }
    } catch (err: any) {
      return {
        type: "IMAGE_GENERATE",
        reply: `⚠️ Une erreur est survenue lors de l'appel au moteur de génération d'images : ${err.message}.\n\nOrigine : Erreur serveur. Aucune fausse image n'a été affichée.`,
        status: "NON CONFIRMÉE",
        confidence: "Faible",
      };
    }
  }

  // 3. Continuation textuelle avec préservation du contexte
  if (isTextContinuationCommand(cleanQuery)) {
    // Retrouver le dernier sujet ou travail dans l'historique
    let previousContext = "";
    for (let i = history.length - 1; i >= 0; i--) {
      const hText = history[i]?.content || history[i]?.parts?.[0]?.text || "";
      if (hText.length > 40) {
        previousContext = hText;
        break;
      }
    }

    const augmentedQuery = `[DEMANDE DE CONTINUATION DE L'UTILISATEUR : "${cleanQuery}"]\nContexte précédent à poursuivre immédiatement sans répétition : \n${previousContext.slice(-2500)}\n\nConsigne impérative : Poursuis rigoureusement ce travail (sections suivantes, développement et conclusion) sans phrase d'attente générique.`;

    return {
      type: "CONTINUATION",
      augmentedUserMessage: augmentedQuery,
    };
  }

  return {
    type: "STANDARD",
  };
}

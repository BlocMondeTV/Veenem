/**
 * MODULE OFFICIEL — CODES USSD ORANGE BURKINA FASO
 * Références opérationnelles certifiées pour VEENEM AI
 * 
 * Règles strictes :
 * - Ne jamais modifier, inverser ou inventer un code.
 * - Toujours distinguer « soi-même » de « autre personne ».
 * - Afficher le code exactement tel qu'il est enregistré.
 * - Avant d'expliquer une opération, préciser clairement son objectif.
 * - Si l'opération demandée n'est pas dans la base, indiquer qu'elle n'est pas disponible.
 * - Présenter les codes en texte facilement copiable (blocs mono ou mise en valeur).
 */

export interface OrangeUssdCode {
  id: string;
  category: "voix" | "internet" | "orange_money";
  operation: string;
  target?: "self" | "other";
  targetLabel?: string;
  code: string;
  usage: string;
  explanation: string;
}

export const ORANGE_BURKINA_USSD_DATABASE: OrangeUssdCode[] = [
  // 1. SOUSCRIPTION FORFAIT VOIX
  {
    id: "voix_self",
    category: "voix",
    operation: "Souscription forfait voix",
    target: "self",
    targetLabel: "Pour soi-même",
    code: "*106*1#",
    usage: "Souscrire un forfait voix Orange Burkina Faso pour son propre numéro.",
    explanation: "Pour souscrire un forfait voix Orange Burkina Faso pour toi-même, compose : `*106*1#`\nPuis suis les instructions affichées à l'écran.",
  },
  {
    id: "voix_other",
    category: "voix",
    operation: "Souscription forfait voix",
    target: "other",
    targetLabel: "Pour une autre personne",
    code: "*106*2#",
    usage: "Souscrire un forfait voix Orange Burkina Faso pour le numéro d'une autre personne.",
    explanation: "Pour souscrire un forfait voix Orange Burkina Faso pour une autre personne, compose : `*106*2#`\nPuis suis les instructions affichées à l'écran.",
  },

  // 2. SOUSCRIPTION FORFAIT INTERNET
  {
    id: "internet_self",
    category: "internet",
    operation: "Souscription forfait Internet",
    target: "self",
    targetLabel: "Pour soi-même",
    code: "*103*1#",
    usage: "Souscrire un forfait Internet Orange Burkina Faso pour son propre numéro.",
    explanation: "Pour souscrire un forfait Internet Orange Burkina Faso pour toi-même, compose : `*103*1#`\nPuis suis les instructions affichées à l'écran.",
  },
  {
    id: "internet_other",
    category: "internet",
    operation: "Souscription forfait Internet",
    target: "other",
    targetLabel: "Pour une autre personne",
    code: "*103*2#",
    usage: "Souscrire un forfait Internet Orange Burkina Faso pour le numéro d'une autre personne.",
    explanation: "Pour souscrire un forfait Internet Orange Burkina Faso pour une autre personne, compose : `*103*2#`\nPuis suis les instructions affichées à l'écran.",
  },

  // 3. ORANGE MONEY
  {
    id: "om_transfer_commercial_to_main",
    category: "orange_money",
    operation: "Transfert du compte commercial vers le compte principal",
    code: "*144*2*5*2#",
    usage: "Effectuer le transfert du compte commercial Orange Money vers le compte principal selon le menu Orange Money correspondant.",
    explanation: "Pour transférer du compte commercial Orange Money vers le compte principal, compose : `*144*2*5*2#`\nPuis suis les instructions du menu.",
  },
  {
    id: "om_free_withdrawal",
    category: "orange_money",
    operation: "Retrait gratuit",
    code: "*144*2*3*1#",
    usage: "Accéder à l'opération de retrait gratuit selon le service Orange Money correspondant.",
    explanation: "Pour accéder à l'opération de retrait gratuit Orange Money, compose : `*144*2*3*1#`\nPuis suis les instructions du menu.",
  },
  {
    id: "om_commercial_withdrawal",
    category: "orange_money",
    operation: "Retrait depuis le compte commercial",
    code: "*144*2*3*4#",
    usage: "Effectuer un retrait depuis le compte commercial Orange Money.",
    explanation: "Pour effectuer un retrait depuis le compte commercial Orange Money, compose : `*144*2*3*4#`\nPuis suis les instructions du menu.",
  },
];

/**
 * Retourne le texte officiel de référence pour les instructions système de VEENEM AI.
 */
export function getOrangeUssdInstructionText(): string {
  return `
=== MODULE OFFICIEL — CODES USSD ORANGE BURKINA FASO ===
Tu disposes de la base de référence officielle des codes USSD Orange Burkina Faso ci-dessous.
IMPORTANT :
- Ne jamais modifier, inverser ou inventer un code.
- Toujours distinguer « soi-même » de « autre personne ».
- Afficher le code exactement tel qu'il est enregistré.
- Avant d'expliquer une opération, préciser clairement son objectif.
- Si l'utilisateur demande une opération qui n'est pas présente dans cette base, ne jamais inventer un code. Indiquer expressément que le code correspondant n'est pas disponible dans la base de référence.
- Présenter impérativement les codes en texte facilement copiable (ex: \`*106*1#\`).

1. SOUSCRIPTION FORFAIT VOIX :
   * Pour soi-même : \`*106*1#\` (Souscrire un forfait voix pour son propre numéro)
   * Pour une autre personne : \`*106*2#\` (Souscrire un forfait voix pour le numéro d'une autre personne)

2. SOUSCRIPTION FORFAIT INTERNET :
   * Pour soi-même : \`*103*1#\` (Souscrire un forfait Internet pour son propre numéro)
   * Pour une autre personne : \`*103*2#\` (Souscrire un forfait Internet pour le numéro d'une autre personne)

3. ORANGE MONEY :
   * Transfert du compte commercial vers le compte principal : \`*144*2*5*2#\`
   * Retrait gratuit : \`*144*2*3*1#\`
   * Retrait depuis le compte commercial : \`*144*2*3*4#\`

RÈGLE DE RÉPONSE :
Lorsque l'utilisateur demande « Quel est le code pour... ? » ou souhaite effectuer l'une de ces actions :
Répondre directement avec :
1. Le nom de l'opération ;
2. La distinction soi-même / autre personne lorsqu'elle existe ;
3. Le code USSD exact ;
4. Une courte explication claire et bienveillante.
`;
}

/**
 * Analyse et résout de manière déterministe les demandes de codes USSD Orange Burkina Faso.
 * Retourne la réponse certifiée ou null si ce n'est pas une question sur les codes USSD Orange.
 */
export function resolveOrangeBurkinaUssdQuery(query: string): { reply: string; codeFound: boolean } | null {
  if (!query || typeof query !== "string") return null;

  const normalized = query
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();

  // Détection générale : USSD, Orange, forfait, code, orange money
  const isUssdQuery =
    /ussd|code\s*(?:pour|de|\*|orange)?|\*10[36]\*|\*144\*/i.test(normalized) ||
    /orange\s*(?:bf|burkina|money)?/i.test(normalized) ||
    /forfait\s*(?:internet|voix|appel|mega|giga)/i.test(normalized) ||
    /compte\s*commercial/i.test(normalized) ||
    /retrait\s*(?:gratuit|orange|commercial)/i.test(normalized);

  if (!isUssdQuery) return null;

  const isOther =
    /quelqu['’]?un|autre(?:\s+personne)?|ami|proche|tiers|un\s+autre|une\s+autre|pour\s+lui|pour\s+elle/i.test(
      normalized
    );
  const isSelf = /pour\s+moi|soi-?m[eê]me|mon\s+propre|pour\s+toi-?m[eê]me|mon\s+num[eé]ro/i.test(normalized);

  // 1. Forfait Voix / Appel
  if (
    /forfait\s*(?:voix|appel|communication)|acheter\s*(?:du|un)?\s*(?:credit|forfait)?\s*voix|souscrire\s*(?:un\s*forfait\s*)?voix|appeler/i.test(
      normalized
    )
  ) {
    if (isOther && !isSelf) {
      return {
        codeFound: true,
        reply: `Pour souscrire un forfait voix Orange Burkina Faso pour une autre personne, compose :
\`*106*2#\`

Puis suis les instructions affichées à l'écran.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
      };
    }
    return {
      codeFound: true,
      reply: `Pour souscrire un forfait voix Orange Burkina Faso pour toi-même, compose :
\`*106*1#\`

Puis suis les instructions affichées à l'écran.

*(Note : pour souscrire pour une autre personne, compose \`*106*2#\`)*.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  // 2. Forfait Internet / Méga / Connexion / Data
  if (
    /forfait\s*(?:internet|data|mega|go|giga|net)|acheter\s*(?:des\s+megas|un\s+forfait\s+internet|de\s+la\s+connexion)|souscrire\s*(?:un\s*forfait\s*)?internet/i.test(
      normalized
    )
  ) {
    if (isOther && !isSelf) {
      return {
        codeFound: true,
        reply: `Pour souscrire un forfait Internet Orange Burkina Faso pour une autre personne, compose :
\`*103*2#\`

Puis suis les instructions affichées à l'écran.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
      };
    }
    return {
      codeFound: true,
      reply: `Pour souscrire un forfait Internet Orange Burkina Faso pour toi-même, compose :
\`*103*1#\`

Puis suis les instructions affichées à l'écran.

*(Note : pour souscrire pour une autre personne, compose \`*103*2#\`)*.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  // 3. Orange Money : Transfert commercial vers principal
  if (
    /(?:transfert|transferer|transferez|passer)\b.*commercial.*principal|commercial\s*vers\s*principal/i.test(
      normalized
    )
  ) {
    return {
      codeFound: true,
      reply: `Pour transférer du compte commercial Orange Money vers le compte principal :
\`*144*2*5*2#\`

Puis suis les instructions du menu.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  // 4. Orange Money : Retrait gratuit
  if (/retrait\s*gratuit/i.test(normalized)) {
    return {
      codeFound: true,
      reply: `Pour accéder à l'opération de retrait gratuit selon le service Orange Money correspondant :
\`*144*2*3*1#\`

Puis suis les instructions affichées à l'écran.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  // 5. Orange Money : Retrait depuis compte commercial
  if (/retrait.*commercial/i.test(normalized)) {
    return {
      codeFound: true,
      reply: `Pour effectuer un retrait depuis le compte commercial Orange Money :
\`*144*2*3*4#\`

Puis suis les instructions du menu.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  // 6. Demande générale des codes USSD Orange Burkina Faso
  if (
    /(?:quels?\s+sont\s+les\s+codes|liste\s+des\s+codes|codes\s+ussd)\s*(?:d['’]?orange|orange\s*burkina|orange\s*bf)?/i.test(
      normalized
    )
  ) {
    return {
      codeFound: true,
      reply: `Voici la liste des codes USSD officiels Orange Burkina Faso disponibles dans la base de référence :

### 1. Souscription Forfait Voix
- **Pour soi-même** : \`*106*1#\` (Souscrire un forfait voix pour son propre numéro)
- **Pour une autre personne** : \`*106*2#\` (Souscrire un forfait voix pour un tiers)

### 2. Souscription Forfait Internet
- **Pour soi-même** : \`*103*1#\` (Souscrire un forfait Internet pour son propre numéro)
- **Pour une autre personne** : \`*103*2#\` (Souscrire un forfait Internet pour un tiers)

### 3. Orange Money
- **Transfert compte commercial vers compte principal** : \`*144*2*5*2#\`
- **Retrait gratuit** : \`*144*2*3*1#\`
- **Retrait depuis le compte commercial** : \`*144*2*3*4#\`

Tous ces codes sont au format standard et directement composables sur votre téléphone.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  // 7. Demande explicite d'un code Orange Burkina pour une opération non répertoriée
  if (
    /orange\s*(?:burkina|bf)/i.test(normalized) &&
    /code\s*(?:pour|de|\*)|quel\s+est\s+le\s+code/i.test(normalized)
  ) {
    return {
      codeFound: false,
      reply: `Le code correspondant à cette opération n'est pas disponible dans la base de référence officielle Orange Burkina Faso de VEENEM AI.

Par mesure de sécurité et de conformité, je n'invente aucun code USSD. Les opérations actuellement enregistrées et certifiées sont :
- Souscription Forfait Voix (\`*106*1#\` pour soi-même / \`*106*2#\` pour une autre personne)
- Souscription Forfait Internet (\`*103*1#\` pour soi-même / \`*103*2#\` pour une autre personne)
- Transfert Orange Money commercial vers principal (\`*144*2*5*2#\`)
- Retrait gratuit Orange Money (\`*144*2*3*1#\`)
- Retrait depuis compte commercial (\`*144*2*3*4#\`)

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
    };
  }

  return null;
}

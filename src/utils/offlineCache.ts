import { ChatMessage, VeilleItem } from "../types";

export interface CachedNewsItem {
  id: string;
  title: string;
  category: string;
  date: string;
  summary: string;
  fullText?: string;
  source: string;
  sourceLevel?: number;
  url?: string;
  tags?: string[];
  cachedAt: string;
}

export interface CachedQnA {
  id: string;
  question: string;
  keywords: string[];
  answer: string;
  category: string;
  source: string;
  date: string;
}

const STORAGE_KEYS = {
  NEWS: "bmt26_offline_news",
  CHAT: "bmt26_offline_chat_veenem",
  LEGACY_CHAT: "bmt26_offline_chat",
  VEILLE: "bmt26_offline_veille",
  META: "bmt26_offline_meta",
};

// Initial pre-seeded reference news items for immediate offline availability
const DEFAULT_PRESEEDED_NEWS: CachedNewsItem[] = [
  {
    id: "bmt-offline-001",
    title: "Confédération de l'Alliance des États du Sahel (AES) : avancées majeures de l'intégration",
    category: "AES",
    date: "2026-03-15",
    summary: "Les Chefs d'État du Burkina Faso, du Mali et du Niger ont consolidé la Force conjointe de l'AES, la mutualisation des ressources minières et l'accélération des corridors de développement endogène.",
    fullText: "Dans le cadre de la Confédération de l'Alliance des États du Sahel (AES), les instances officielles du Burkina Faso, du Mali et du Niger ont réaffirmé leurs protocoles de défense commune et d'investissements stratégiques partagés. L'autosuffisance énergétique, la création d'institutions financières souveraines et la mutualisation des ressources constituent les axes centraux du programme confédéral.",
    source: "Secrétariat Permanent de l'AES & AIB",
    sourceLevel: 1,
    tags: ["AES", "Burkina Faso", "Mali", "Niger", "Souveraineté", "Défense"],
    cachedAt: new Date().toISOString(),
  },
  {
    id: "bmt-offline-002",
    title: "Offensive Agro-Pastorale au Burkina Faso : souveraineté et autosuffisance alimentaire",
    category: "Économie",
    date: "2026-02-28",
    summary: "Le ministère en charge de l'Agriculture annonce une hausse sensible des récoltes céréalières (mil, maïs, sorgho) grâce aux aménagements hydro-agricoles et à l'implication populaire.",
    fullText: "Grâce aux aménagements hydro-agricoles et à l'appui technique massif aux producteurs burkinabè, les objectifs de souveraineté alimentaire fixés par les autorités de la Transition connaissent une progression tangible. La campagne de saison sèche renforce l'approvisionnement des marchés locaux à prix régulés.",
    source: "Ministère de l'Agriculture et de la Souveraineté alimentaire",
    sourceLevel: 1,
    tags: ["Agriculture", "Souveraineté alimentaire", "Burkina Faso", "Production locale"],
    cachedAt: new Date().toISOString(),
  },
  {
    id: "bmt-offline-003",
    title: "Géopolitique mondiale & Sud Global : consolidation du multilatéralisme et des BRICS",
    category: "International",
    date: "2026-03-01",
    summary: "Accélération des échanges commerciaux en monnaies locales et diversification des partenariats stratégiques entre pays d'Afrique, d'Amérique latine et d'Asie.",
    fullText: "La dynamique mondiale met en évidence un basculement vers un monde multipolaire. Les pays du Sud Global et de la Confédération de l'AES intensifient leurs coopérations mutuellement avantageuses, rejetant les politiques d'ingérence unilatérale et privilégiant le codéveloppement souverain.",
    source: "Analyses BlocMonde TV 26 International",
    sourceLevel: 2,
    tags: ["BRICS", "Sud Global", "Multilatéralisme", "Économie", "Géopolitique"],
    cachedAt: new Date().toISOString(),
  },
  {
    id: "bmt-offline-004",
    title: "Charte de Fact-Checking BMT26 : Les 9 critères de vérification des rumeurs",
    category: "Fact-Check",
    date: "2026-03-10",
    summary: "Méthode rigoureuse de vérification des fausses informations : confrontation aux sources primaires, analyse des canaux de diffusion et principe cardinal 'Ne jamais inventer'.",
    fullText: "Toute information examinée par BlocMonde TV 26 et Veenem est catégorisée : CONFIRMÉE, PROBABLE, NON CONFIRMÉE, CONTESTÉE, FAUSSE / DÉMENTIE ou INFORMATION INSUFFISANTE. Lorsque les preuves sont insuffisantes, la retenue et la réserve déontologique s'imposent.",
    source: "Rédaction Centrale BlocMonde TV 26",
    sourceLevel: 1,
    tags: ["Fact-Checking", "Infox", "Déontologie", "Vérification"],
    cachedAt: new Date().toISOString(),
  }
];

// Pre-seeded Q&A pairs for offline chatbot consultations
const PRESEEDED_OFFLINE_QNA: CachedQnA[] = [
  {
    id: "qna-greetings",
    question: "Salutations et accueil Veenem",
    keywords: ["bonjour", "salut", "hello", "bonsoir", "salam", "coucou", "hi", "hey"],
    answer: `Bonjour et bienvenue sur **Veenem** ! Je suis votre assistant d'information et d'analyse géopolitique, propulsé par la rédaction centrale de **BlocMonde TV 26** à Ouagadougou (Burkina Faso).\n\nJe suis à votre entière disposition pour vous renseigner sur l'actualité vérifiée du Burkina Faso, de la Confédération de l'AES (Burkina Faso, Mali, Niger) et les grands équilibres internationaux.\n\nComment puis-je vous éclairer aujourd'hui ?\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26`,
    category: "Accueil",
    source: "Rédaction Centrale BlocMonde TV 26",
    date: "2026-03-28",
  },
  {
    id: "qna-basolma-bazie",
    question: "Qui est Basolma Bazié ?",
    keywords: ["basolma", "bazie"],
    answer: `**Basolma Bazié** est une figure politique et syndicale éminente du Burkina Faso.\n\nAncien secrétaire général de la Confédération générale du travail du Burkina (CGT-B), il est un ardent défenseur des droits des travailleurs et de la justice sociale. Au sein du gouvernement burkinabè, il assume les fonctions de **ministre d'État, ministre de la Fonction publique, du Travail et de la Protection sociale**, reconnu pour son intégrité, son franc-parler et son engagement patriotique.\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26`,
    category: "Personnalité",
    source: "Rédaction Centrale BlocMonde TV 26",
    date: "2026-03-28",
  },
  {
    id: "qna-aes",
    question: "Qu'est-ce que l'Alliance des États du Sahel (AES) ?",
    keywords: ["aes", "alliance", "sahel", "burkina", "mali", "niger", "confédération"],
    answer: `L'**Alliance des États du Sahel (AES)** est une confédération souveraine créée par la Charte du Liptako-Gourma en septembre 2023, regroupant le **Burkina Faso**, le **Mali** et le **Niger**.\n\n**Ses piliers stratégiques :**\n- 🛡️ **Défense et Sécurité conjointe** : Assistance mutuelle immédiate en cas d'agression ou de menace terroriste.\n- 🤝 **Intégration politique et diplomatique** : Adoption d'une voix unique face aux organisations internationales et défense du principe de non-ingérence.\n- 📈 **Souveraineté économique & énergétique** : Mutualisation des ressources minières (or, uranium, pétrole), corridors d'exportation, banque confédérale et autonomie énergétique.`,
    category: "AES & Sahel",
    source: "Charte officielle de l'AES & Traités confédéraux",
    date: "2026-03-15",
  },
  {
    id: "qna-bf-souverainete",
    question: "Quelle est la stratégie de souveraineté du Burkina Faso ?",
    keywords: ["burkina", "faso", "souveraineté", "ibrahim", "traore", "endogène", "agriculture", "agro-pastorale"],
    answer: `La stratégie de souveraineté du **Burkina Faso** repose sur le concept de **développement endogène** et d'émancipation nationale :\n\n1. **Offensive Agro-Pastorale** : Atteindre l'autosuffisance alimentaire en produisant localement ce qui est consommé.\n2. **Récupération des ressources nationales** : Révision des codes miniers pour garantir des retombées directes au profit des populations et réhabilitation des entreprises étatiques.\n3. **Engagement citoyen & patriotisme** : Mobilisation des Volontaires pour la Défense de la Patrie (VDP) aux côtés des FDS pour le recouvrement territorial.\n4. **Diversification des partenariats internationaux** : Relations bilatérales sans alignement exclusif fondées sur le respect mutuel.`,
    category: "Burkina Faso",
    source: "Documents d'orientation stratégique de la Présidence du Faso",
    date: "2026-03-10",
  },
  {
    id: "qna-bmt26-mission",
    question: "Qui est BlocMonde TV 26 et Veenem ?",
    keywords: ["blocmonde", "tv 26", "bmt26", "veenem", "ouedraogo", "alassane", "patriotisme"],
    answer: `**BlocMonde TV 26** est un média panafricain patriotique et d'investigation rigoureuse basé à Ouagadougou (Burkina Faso).\n\n- **Auteur & Concepteur** : Ouedraogo Alassane.\n- **Slogan officiel** : « Patriotisme à vie 🇧🇫 ».\n- **Signature officielle** : « Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26 »\n- **Veenem** : Assistant virtuel d'information et d'analyse géopolitique propulsé par BlocMonde TV 26, spécialisé dans l'actualité du Burkina Faso, de la Confédération de l'AES et des enjeux géopolitiques mondiaux.`,
    category: "Institutionnel",
    source: "Rédaction BlocMonde TV 26",
    date: "2026-03-01",
  },
  {
    id: "qna-factcheck",
    question: "Comment vérifier une infox ou une rumeur ?",
    keywords: ["infox", "fake news", "rumeur", "verifier", "fact check", "critères", "sources"],
    answer: `Pour authentifier une information selon la méthodologie **Veenem / BMT26** :\n\n1. **Source primaire** : La déclaration émane-t-elle d'un communiqué officiel (Présidence, Ministères, EMGA) ou d'un canal anonyme ?\n2. **Contexte temporel et visuel** : Vérifier la date réelle des images et vidéos pour démasquer les recyclages hors-contexte.\n3. **Principe de précaution** : En cas de doute ou d'absence de preuve matérielle, l'information reste classée « EN COURS » ou « INFORMATION INSUFFISANTE ».`,
    category: "Fact-Checking",
    source: "Charte déontologique BlocMonde TV 26",
    date: "2026-03-05",
  },
];

export const OfflineCache = {
  // Save Chat Messages to Local Cache
  saveChatMessages(messages: ChatMessage[]): void {
    try {
      if (!messages || messages.length === 0) return;
      // Keep up to 60 most recent messages
      const sliced = messages.slice(-60);
      localStorage.setItem(STORAGE_KEYS.CHAT, JSON.stringify(sliced));
      this.updateMeta();
    } catch (e) {
      console.warn("Erreur mise en cache locale du chat:", e);
    }
  },

  // Load Cached Chat Messages
  loadChatMessages(): ChatMessage[] {
    try {
      // Automatically purge obsolete legacy chat cache
      if (typeof window !== "undefined" && window.localStorage) {
        localStorage.removeItem(STORAGE_KEYS.LEGACY_CHAT);
      }
      const raw = localStorage.getItem(STORAGE_KEYS.CHAT);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .filter((m: ChatMessage) => (m.content && m.content.trim().length > 0) || m.role === "user")
            .map((m: ChatMessage) => ({
              ...m,
              isStreaming: false,
              thinkingStatus: undefined,
              content: typeof m.content === "string"
                ? m.content
                    .replace(/Veemen/g, "Veenem")
                    .replace(/veemen/g, "veenem")
                    .replace(/Veenem/g, "Veenem")
                    .replace(/MEDO/g, "Veenem")
                : m.content,
            }));
        }
      }
    } catch (e) {
      console.warn("Erreur lecture cache du chat:", e);
    }
    return [];
  },

  clearChatMessages(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.CHAT);
      localStorage.removeItem(STORAGE_KEYS.LEGACY_CHAT);
    } catch (e) {}
  },

  clearAll(): void {
    try {
      localStorage.removeItem(STORAGE_KEYS.CHAT);
      localStorage.removeItem(STORAGE_KEYS.LEGACY_CHAT);
      localStorage.removeItem(STORAGE_KEYS.NEWS);
      localStorage.removeItem(STORAGE_KEYS.VEILLE);
      localStorage.removeItem(STORAGE_KEYS.META);
    } catch (e) {}
  },

  // Save News to Local Cache
  saveNews(newsList: CachedNewsItem[]): void {
    try {
      if (!Array.isArray(newsList) || newsList.length === 0) return;
      // Merge with existing preseeded
      const existing = this.loadNews();
      const map = new Map<string, CachedNewsItem>();
      existing.forEach((item) => map.set(item.id, item));
      newsList.forEach((item) => map.set(item.id, { ...item, cachedAt: new Date().toISOString() }));
      const merged = Array.from(map.values()).slice(0, 100);
      localStorage.setItem(STORAGE_KEYS.NEWS, JSON.stringify(merged));
      this.updateMeta();
    } catch (e) {
      console.warn("Erreur mise en cache locale des actualités:", e);
    }
  },

  // Load Cached News
  loadNews(): CachedNewsItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.NEWS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Erreur lecture cache des actualités:", e);
    }
    // Return preseeded if local storage is empty
    return DEFAULT_PRESEEDED_NEWS;
  },

  // Save Veille Items to Local Cache
  saveVeilleItems(items: VeilleItem[]): void {
    try {
      if (!Array.isArray(items) || items.length === 0) return;
      localStorage.setItem(STORAGE_KEYS.VEILLE, JSON.stringify(items.slice(0, 80)));
      this.updateMeta();
    } catch (e) {
      console.warn("Erreur mise en cache de la veille AES:", e);
    }
  },

  // Load Cached Veille Items
  loadVeilleItems(): VeilleItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.VEILLE);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Erreur lecture cache veille:", e);
    }
    return [];
  },

  // Update Cache Metadata
  updateMeta(): void {
    try {
      const meta = {
        lastUpdated: new Date().toISOString(),
      };
      localStorage.setItem(STORAGE_KEYS.META, JSON.stringify(meta));
    } catch (e) {
      // Ignored
    }
  },

  // Get Cache Metadata
  getCacheStatus(): {
    lastUpdated: string | null;
    newsCount: number;
    veilleCount: number;
    chatCount: number;
  } {
    let lastUpdated: string | null = null;
    try {
      const rawMeta = localStorage.getItem(STORAGE_KEYS.META);
      if (rawMeta) {
        const parsed = JSON.parse(rawMeta);
        lastUpdated = parsed.lastUpdated || null;
      }
    } catch (e) {}

    const news = this.loadNews();
    const veille = this.loadVeilleItems();
    const chat = this.loadChatMessages();

    return {
      lastUpdated: lastUpdated || (news.length > 0 ? news[0].cachedAt : null),
      newsCount: news.length,
      veilleCount: veille.length,
      chatCount: chat.length,
    };
  },

  // Find an offline answer from cached Q&A, cached chat history, and cached news
  findOfflineAnswer(userQuery: string): {
    found: boolean;
    answer: string;
    source: string;
    matchedTitle?: string;
  } {
    const qLower = userQuery.toLowerCase().trim();
    if (!qLower) {
      return {
        found: false,
        answer: "Veuillez formuler une question pour consulter la base locale hors-ligne.",
        source: "Mémoire Cache Hors-ligne BMT26",
      };
    }

    // 1. Search in curated Pre-seeded Q&A
    for (const qna of PRESEEDED_OFFLINE_QNA) {
      const matches = qna.keywords.filter((kw) => qLower.includes(kw.toLowerCase()));
      if (matches.length >= 2 || (matches.length === 1 && qLower.length < 25)) {
        return {
          found: true,
          answer: qna.answer,
          source: `${qna.source} (Cache Local Certifié)`,
          matchedTitle: qna.question,
        };
      }
    }

    // 2. Search in Cached News & Syntheses
    const cachedNews = this.loadNews();
    for (const item of cachedNews) {
      const titleLower = item.title.toLowerCase();
      const tags = (item.tags || []).map((t) => t.toLowerCase());
      const words = qLower.split(/\s+/).filter((w) => w.length > 3);

      const matchesTitle = words.some((w) => titleLower.includes(w));
      const matchesTags = tags.some((t) => qLower.includes(t));

      if (matchesTitle || matchesTags) {
        const textToDisplay = item.fullText || item.summary;
        return {
          found: true,
          answer: `**Dépêche en Cache Local : ${item.title}**\n\n*Date : ${item.date} | Catégorie : ${item.category}*\n\n${textToDisplay}\n\n**Source certifiée** : ${item.source} (Niveau ${item.sourceLevel || 1})`,
          source: `${item.source} (Mise en cache hors-ligne)`,
          matchedTitle: item.title,
        };
      }
    }

    // 3. Search in Previous Chat Messages
    const cachedMessages = this.loadChatMessages();
    for (let i = cachedMessages.length - 1; i >= 0; i--) {
      const msg = cachedMessages[i];
      if (msg.role === "assistant" && !msg.isError && msg.content) {
        const prevUserMsg = cachedMessages[i - 1];
        if (prevUserMsg && prevUserMsg.role === "user") {
          const prevQuery = prevUserMsg.content.toLowerCase();
          const userWords = qLower.split(/\s+/).filter((w) => w.length > 4);
          const hasCommonWords = userWords.filter((w) => prevQuery.includes(w)).length >= 2;
          if (hasCommonWords) {
            return {
              found: true,
              answer: msg.content,
              source: `${msg.source || "Rédaction BlocMonde TV 26"} (Historique Récent Hors-ligne)`,
              matchedTitle: prevUserMsg.content,
            };
          }
        }
      }
    }

    // 4. If no exact match, return a helpful offline overview
    const headlines = cachedNews.slice(0, 3).map((n) => `• **${n.title}** (${n.category})`).join("\n");

    return {
      found: false,
      answer: `📡 **Consultation Hors-Ligne (Mémoire Locale BMT26)**\n\nVotre appareil est actuellement hors-ligne. Aucune correspondance directe n'a été trouvée dans vos archives locales pour : *"${userQuery}"*.\n\n**Dépêches et dossiers actuellement consultables hors-ligne :**\n${headlines}\n\n*(Dès que le réseau sera rétabli, Veenem traitera votre demande en temps réel).*`,
      source: "Mémoire Cache Hors-ligne BlocMonde TV 26",
    };
  },
};

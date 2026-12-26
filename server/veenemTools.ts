import {
  searchBmtContents,
  getRealAlerts,
  getAggregatedNews,
  saveCitizenReport,
} from "./db.ts";

export const VEENEM_FUNCTION_DECLARATIONS = [
  {
    name: "search_bmt_database",
    description: "Recherche réelle dans la base de connaissances et les archives documentaires certifiées de BlocMonde TV 26.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description: "Mots-clés ou termes de recherche (ex: 'agriculture', 'souveraineté', 'AES', 'industrie')",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "get_official_alerts",
    description: "Récupère les alertes officielles et dépêches d'urgence certifiées par la rédaction de BlocMonde TV 26.",
    parameters: {
      type: "OBJECT",
      properties: {
        limit: {
          type: "INTEGER",
          description: "Nombre maximum d'alertes à récupérer (défaut : 5)",
        },
      },
    },
  },
  {
    name: "get_verified_news_feed",
    description: "Consulte le fil des actualités agrégées et qualifiées par Veenem (sources officielles, presse, fact-checking).",
    parameters: {
      type: "OBJECT",
      properties: {
        type: {
          type: "STRING",
          description: "Filtre par type de source : 'OFFICIEL', 'PRESSE', 'RESEAUX', 'RUMEUR'",
        },
      },
    },
  },
  {
    name: "submit_citizen_signalement",
    description: "Enregistre un signalement citoyen réel auprès de la rédaction de BlocMonde TV 26 pour vérification journalistique.",
    parameters: {
      type: "OBJECT",
      properties: {
        claim: { type: "STRING", description: "Information ou fait à vérifier" },
        location: { type: "STRING", description: "Localité ou ville de l'événement" },
        category: { type: "STRING", description: "Catégorie : Sécurité, Économie, Santé, Société, International, Autre" },
      },
      required: ["claim"],
    },
  },
];

/**
 * Exécuteur réel des fonctions d'outils Veenem côté backend (sans simulation)
 */
export async function executeVeenemToolCall(name: string, args: Record<string, any>): Promise<any> {
  switch (name) {
    case "search_bmt_database": {
      const query = args.query || "";
      const results = await searchBmtContents(query);
      return {
        success: true,
        action: "search_bmt_database",
        query,
        count: results.length,
        items: results.slice(0, 4).map((r) => ({
          title: r.title,
          summary: r.summary,
          date: r.date,
          source: r.source,
          url: r.url,
        })),
      };
    }
    case "get_official_alerts": {
      const limit = args.limit || 5;
      const alerts = await getRealAlerts();
      return {
        success: true,
        action: "get_official_alerts",
        count: Math.min(alerts.length, limit),
        alerts: alerts.slice(0, limit).map((a) => ({
          id: a.id,
          title: a.title,
          level: a.level,
          summary: a.summary,
          verification_status: a.verification_status,
          source: a.source_name,
          date: a.published_at,
        })),
      };
    }
    case "get_verified_news_feed": {
      const type = args.type;
      const feed = await getAggregatedNews({ type, limit: 10 });
      return {
        success: true,
        action: "get_verified_news_feed",
        count: feed.length,
        news: feed.slice(0, 5).map((n) => ({
          title: n.title,
          summary: n.summary,
          source: n.source_name,
          source_type: n.source_type,
          reliability: n.reliability_score,
          date: n.published_at,
        })),
      };
    }
    case "submit_citizen_signalement": {
      const created = await saveCitizenReport({
        claim: args.claim || "Signalement citoyen soumis via Veenem IA",
        category: (args.category as any) || "Autre",
        status: "EN COURS",
        analysis: args.location ? `Localisation signalée : ${args.location}` : undefined,
      });
      return {
        success: true,
        action: "submit_citizen_signalement",
        message: "Signalement enregistré avec succès dans la base de vérification de la rédaction.",
        reportId: created.id,
      };
    }
    default:
      return {
        success: false,
        error: `Outil inconnu : "${name}". Aucune simulation autorisée.`,
      };
  }
}

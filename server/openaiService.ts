import OpenAI from "openai";
import dotenv from "dotenv";

dotenv.config();

/**
 * Service OpenAI / ChatGPT sécurisé côté backend pour Veenem AI (BMT26).
 * RÈGLE ABSOLUE : La clé API n'est JAMAIS exposée au frontend ou aux utilisateurs.
 * Elle réside exclusivement dans les variables d'environnement du serveur (Base44).
 */

let cachedOpenAiClient: OpenAI | null = null;
let cachedOpenAiKey = "";

export function getOpenAiClient(): OpenAI | null {
  const rawKey = process.env.OPENAI_API_KEY?.trim();
  const isConfigured = Boolean(rawKey && rawKey.length > 10 && !rawKey.includes("placeholder") && !rawKey.includes("your-"));
  if (!isConfigured || !rawKey) return null;
  if (cachedOpenAiClient && cachedOpenAiKey === rawKey) {
    return cachedOpenAiClient;
  }
  cachedOpenAiKey = rawKey;
  cachedOpenAiClient = new OpenAI({ apiKey: rawKey });
  return cachedOpenAiClient;
}

export const openaiClient = getOpenAiClient();

export function isOpenAiAvailable(): boolean {
  return Boolean(getOpenAiClient());
}

export interface OpenAiWebSearchResult {
  text: string;
  sources: Array<{
    name: string;
    url: string;
    level: 1 | 2 | 3 | 4;
    date?: string;
  }>;
  model: string;
  searchUsed: boolean;
  quotaExceeded?: boolean;
  errorMessage?: string;
}

/**
 * Interroge OpenAI avec recherche Web (Responses API ou Chat Completions avec Web Search).
 * Utilisé pour vérifier les informations récentes, volatiles ou institutionnelles.
 */
export async function executeOpenAiWebSearch(
  query: string,
  options: {
    systemInstruction?: string;
    timeoutMs?: number;
    model?: string;
  } = {}
): Promise<OpenAiWebSearchResult | null> {
  const client = getOpenAiClient();
  if (!client) {
    return null;
  }

  const preferredModel = options.model || process.env.OPENAI_MODEL || "gpt-4o";
  const candidateModels = Array.from(new Set([preferredModel, "gpt-4o-mini"]));
  const timeoutMs = options.timeoutMs || 20000;
  const systemPrompt =
    options.systemInstruction ||
    `Tu es un moteur de vérification d'actualités et d'exactitude factuelle pour Veenem AI (BlocMonde TV 26).
Aujourd'hui nous sommes le ${new Date().toLocaleDateString("fr-FR", { year: "numeric", month: "long", day: "numeric" })}.
Effectue une recherche Web rigoureuse pour trouver les informations les plus récentes, vérifiables et officielles.
Cite systématiquement les sources réelles (nom du média/institution et URL).
Ne présente jamais une supposition comme un fait avéré.`;

  // 1. Tentative avec l'API Responses d'OpenAI (intégrant l'outil web_search_preview officiel)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      // @ts-ignore - l'API responses supporte web_search_preview selon la configuration du SDK
      if (typeof client.responses?.create === "function") {
        const response: any = await (client.responses as any).create(
          {
            model: preferredModel,
            input: query,
            instructions: systemPrompt,
            tools: [{ type: "web_search_preview" }],
          },
          { signal: controller.signal }
        );

        clearTimeout(timer);

        const textOutput =
          response.output_text ||
          (Array.isArray(response.output)
            ? response.output
                .map((item: any) => {
                  if (item.type === "message" && Array.isArray(item.content)) {
                    return item.content.map((c: any) => c.text || "").join("\n");
                  }
                  return "";
                })
                .join("\n")
                .trim()
            : "");

        if (textOutput) {
          const sources: Array<{ name: string; url: string; level: 1 | 2 | 3 | 4 }> = [];

          // Extraction des citations et sources web
          if (Array.isArray(response.output)) {
            for (const item of response.output) {
              if (item.type === "web_search_call" || item.type === "web_search") {
                const searchResults = item.results || item.action?.results || [];
                for (const res of searchResults) {
                  if (res.url) {
                    sources.push({
                      name: res.title || new URL(res.url).hostname,
                      url: res.url,
                      level: 2,
                    });
                  }
                }
              }
            }
          }

          // Extraction supplémentaire d'URLs markdown dans le texte
          const urlRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
          let match;
          while ((match = urlRegex.exec(textOutput)) !== null) {
            const [, title, url] = match;
            if (!sources.some((s) => s.url === url)) {
              sources.push({
                name: title.trim() || new URL(url).hostname,
                url,
                level: 2,
              });
            }
          }

          return {
            text: textOutput,
            sources,
            model: preferredModel,
            searchUsed: true,
          };
        }
      }
    } catch (responsesErr: any) {
      clearTimeout(timer);
      const rMsg = String(responsesErr?.message || responsesErr || "");
      const rLower = rMsg.toLowerCase();
      const rStatus = Number(responsesErr?.status || 0);
      if (
        rStatus === 401 ||
        rStatus === 403 ||
        rStatus === 429 ||
        rLower.includes("insufficient_quota") ||
        rLower.includes("rate_limit") ||
        rLower.includes("exceeded your current quota")
      ) {
        return {
          text: "",
          sources: [],
          model: preferredModel,
          searchUsed: false,
          quotaExceeded: rStatus === 429 || rLower.includes("quota") || rLower.includes("rate_limit"),
          errorMessage:
            rStatus === 401 || rStatus === 403
              ? "Clé API OpenAI refusée (401/403)."
              : "Quota OpenAI atteint ou épuisé (429 / insufficient_quota).",
        };
      }
      console.info(`[OpenAI Responses API] Basculement vers Chat Completions: ${rMsg.slice(0, 140)}`);
    }
  } catch (err) {
    // Continue vers le fallback Chat Completions
  }

  // 2. Fallback avec Chat Completions standard OpenAI (avec timeout et court-circuit quota)
  let lastError: any = null;
  for (const modelToTry of candidateModels) {
    try {
      const completion = await client.chat.completions.create(
        {
          model: modelToTry,
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: query },
          ],
          temperature: 0.3,
        },
        { signal: AbortSignal.timeout(timeoutMs) }
      );

      const content = completion.choices[0]?.message?.content || "";
      if (!content) continue;

      // Extraction des URLs mentionnées dans le texte
      const sources: Array<{ name: string; url: string; level: 1 | 2 | 3 | 4 }> = [];
      const urlRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>\)]+)/g;
      let match;
      while ((match = urlRegex.exec(content)) !== null) {
        const url = match[2] || match[3];
        const title = match[1] || (url ? new URL(url).hostname : "Source Web");
        if (url && !sources.some((s) => s.url === url)) {
          sources.push({
            name: title,
            url,
            level: 2,
          });
        }
      }

      return {
        text: content,
        sources,
        model: modelToTry,
        searchUsed: false,
      };
    } catch (error: any) {
      lastError = error;
    }
  }

  if (lastError) {
    const errorMsg = lastError?.message || String(lastError);
    const isQuota =
      errorMsg.includes("insufficient_quota") ||
      errorMsg.includes("quota") ||
      errorMsg.includes("rate_limit") ||
      errorMsg.includes("429");
    console.error("[OpenAI Chat Completions] Erreur lors de l'appel:", errorMsg);
    if (isQuota) {
      return {
        text: "",
        sources: [],
        model: preferredModel,
        searchUsed: false,
        quotaExceeded: true,
        errorMessage: "Quota gratuit OpenAI atteint ou épuisé (erreur 429 / insufficient_quota).",
      };
    }
  }
  return null;
}

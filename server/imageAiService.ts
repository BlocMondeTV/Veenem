import { GoogleGenAI } from "@google/genai";
import OpenAI from "openai";
import fs from "fs";
import path from "path";
import {
  getImageAiConfig,
  updateImageAiConfig,
  saveImageCreation,
  getUserImageCreations,
  getImageCreationById,
  deleteImageCreation,
  type StoredImageCreation,
  type ImageAiConfig,
  type ImageFormat,
} from "./db.ts";
import {
  isTransientGeminiError,
  isQuotaOrRateLimitError,
  formatShortGeminiReason,
  computeBackoffDelayMs,
  sleepWithAbort,
} from "./geminiRetry.ts";

export interface GenerateImageParams {
  prompt: string;
  format?: ImageFormat;
  style?: string;
  enhancePrompt?: boolean;
  withLogoWatermark?: boolean;
  watermarkPosition?: "none" | "top-right" | "bottom-right" | "bottom-left" | "center";
  watermarkOpacity?: number;
  userId?: string;
  userName?: string;
  type?: "generation" | "article_illustration" | "social_visual";
  socialPreset?: "standard" | "facebook" | "tiktok" | "instagram" | "youtube" | "bmt_affiche";
  articleContext?: {
    title?: string;
    category?: string;
  };
}

export interface EditImageParams {
  sourceImage: string; // base64 or data URL
  instructionPrompt: string;
  editType?:
    | "general"
    | "remove_element"
    | "add_element"
    | "replace_background"
    | "change_mood"
    | "style_transfer"
    | "restore_enhance";
  format?: ImageFormat;
  userId?: string;
  userName?: string;
}

export interface ImageGenerationResult {
  success: boolean;
  creation?: StoredImageCreation;
  message?: string;
  errorType?:
    | "DISABLED"
    | "EMPTY_PROMPT"
    | "API_KEY_MISSING"
    | "QUOTA_EXCEEDED"
    | "SAFETY_BLOCKED"
    | "PROVIDER_ERROR"
    | "INTERNAL_ERROR";
  debugInfo?: any;
}

/**
 * Obtenir un client GoogleGenAI configuré pour le serveur
 */
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

/**
 * Obtenir un client OpenAI si la clé est configurée
 */
function getOpenAiClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey || apiKey.trim() === "") return null;
  return new OpenAI({
    apiKey: apiKey.trim(),
  });
}

/**
 * Masquer une clé d'API pour l'affichage sécurisé dans l'interface admin
 */
export function maskApiKey(key?: string): string {
  if (!key || key.trim().length === 0) return "Non configurée";
  const trimmed = key.trim();
  if (trimmed.length <= 8) return "••••••••";
  const prefix = trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••••••${suffix}`;
}

/**
 * Vérification des clés et statut des moteurs
 */
export async function getImageAiPublicConfig() {
  const config = await getImageAiConfig();
  const geminiKey = process.env.GEMINI_API_KEY || "";
  const openaiKey = process.env.OPENAI_API_KEY || "";

  return {
    isEnabled: config.isEnabled,
    activeProvider: config.activeProvider,
    geminiModel: config.geminiModel,
    openaiModel: config.openaiModel,
    supportedResolutions: config.supportedResolutions,
    supportedFormats: config.supportedFormats,
    supportedStyles: config.supportedStyles,
    maxDailyGenerationsPerUser: config.maxDailyGenerationsPerUser,
    maxUploadSizeBytes: config.maxUploadSizeBytes,
    allowWatermarkLogo: config.allowWatermarkLogo,
    providersStatus: {
      gemini: {
        available: !!geminiKey && geminiKey.trim().length > 0,
        model: config.geminiModel,
      },
      openai: {
        available: !!openaiKey && openaiKey.trim().length > 0,
        model: config.openaiModel,
      },
    },
    officialSignature: "Image générée par intelligence artificielle — illustration VEENEM (BMT26)",
  };
}

/**
 * Vérifie si une clé réelle est présente et connectée côté serveur
 */
export function isImageAiConfigured(): boolean {
  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;
  return Boolean((geminiKey && geminiKey.trim().length > 0) || (openaiKey && openaiKey.trim().length > 0));
}

/**
 * Configuration complète pour l'administrateur avec clés masquées
 */
export async function getImageAiAdminConfig() {
  const config = await getImageAiConfig();
  const geminiKey = process.env.GEMINI_API_KEY || "";
  const openaiKey = process.env.OPENAI_API_KEY || "";

  return {
    ...config,
    apiKeyStatus: {
      geminiConfigured: !!geminiKey && geminiKey.trim().length > 0,
      geminiKeyMasked: maskApiKey(geminiKey),
      openaiConfigured: !!openaiKey && openaiKey.trim().length > 0,
      openaiKeyMasked: maskApiKey(openaiKey),
      customKeyMasked: config.customApiKey ? maskApiKey(config.customApiKey) : "Non configurée",
    },
  };
}

/**
 * Enrichissement respectueux du prompt si la description utilisateur est très courte
 */
export function enrichPromptForStyle(
  rawPrompt: string,
  style: string = "professionnel",
  format: ImageFormat = "1:1",
  socialPreset: string = "standard",
  articleContext?: { title?: string; category?: string }
): string {
  let prompt = rawPrompt.trim();

  // Si contexte d'article spécifié
  if (articleContext?.title) {
    prompt = `Editorial press illustration for article titled "${articleContext.title}". Topic: ${prompt}. Authentic journalistic aesthetic, high quality, dignified presentation.`;
  }

  // Styles spécifiques
  const styleDirectives: Record<string, string> = {
    photoréaliste: "Photorealistic style, ultra-detailed textures, authentic natural lighting, realistic depth of field, 8k resolution look.",
    photographie: "Professional documentary photography style, natural sunlight, crisp focus, true-to-life colors, Hasselblad 85mm aesthetic.",
    illustration: "High-end editorial vector and digital illustration, clean harmonious palette, elegant modern composition.",
    dessin: "Detailed hand-drawn artistic sketch, fine line work, cross-hatching, refined graphic texture.",
    peinture: "Fine art digital painting, expressive brushwork, rich color layering, museum-grade classical depth.",
    cinématographique: "Cinematic widescreen composition, 35mm film grain, volumetric atmospheric lighting, dramatic color grading, anamorphic aesthetic.",
    artistique: "Expressive artistic interpretation, creative harmony, sophisticated color balance, evocative visual storytelling.",
    professionnel: "Clean corporate and editorial high-end quality, balanced studio lighting, sharp details, impeccable visual hierarchy.",
    documentaire: "Raw, authentic photojournalism aesthetic, natural unstaged setting, respectful human dignity, realistic ambient illumination.",
    affiche: "Striking bold poster design, impactful visual focal point, graphic balance, dignified patriotic presence, high contrast.",
    infographie: "Modern infographic visual asset, clear iconography, clean isometric accents, structured graphical layout.",
  };

  const socialDirectives: Record<string, string> = {
    facebook: "Optimized for social media feed, high visual hook, vivid engagement, clean centered composition.",
    tiktok: "Vertical format 9:16, dynamic modern visual storytelling, mobile screen focus.",
    instagram: "Square feed presentation, refined aesthetic, balanced negative space.",
    youtube: "Compelling YouTube video cover / thumbnail visual, clear dominant subject, high contrast.",
    bmt_affiche: "Official BlocMonde TV 26 press graphic layout, sovereign dignity, bold Sahelian aesthetics.",
  };

  const parts: string[] = [prompt];

  if (style && styleDirectives[style.toLowerCase()]) {
    parts.push(styleDirectives[style.toLowerCase()]);
  }

  if (socialPreset && socialDirectives[socialPreset]) {
    parts.push(socialDirectives[socialPreset]);
  }

  parts.push("No digital noise, no distorted faces, no deformed anatomy. Respect cultural authenticity and natural beauty.");

  return parts.join(" ");
}

/**
 * Résolution selon format pour les modèles le supportant
 */
export function getResolutionForFormat(format: ImageFormat): string {
  switch (format) {
    case "1:1":
      return "1024x1024";
    case "16:9":
      return "1792x1024";
    case "9:16":
      return "1024x1792";
    case "4:3":
      return "1408x1024";
    case "3:4":
      return "1024x1408";
    default:
      return "1024x1024";
  }
}

/**
 * 1. GÉNÉRATION RÉELLE DE L'IMAGE (Text-to-Image)
 */
export async function generateImageAi(params: GenerateImageParams): Promise<ImageGenerationResult> {
  const config = await getImageAiConfig();

  if (!config.isEnabled) {
    return {
      success: false,
      errorType: "DISABLED",
      message: "Le service de génération d'images IA est actuellement désactivé par l'administration VEENEM.",
    };
  }

  const cleanPrompt = (params.prompt || "").trim();
  if (!cleanPrompt) {
    return {
      success: false,
      errorType: "EMPTY_PROMPT",
      message: "Veuillez renseigner une description textuelle pour générer l'image.",
    };
  }

  const format: ImageFormat = params.format || "1:1";
  const style = params.style || "professionnel";
  const socialPreset = params.socialPreset || "standard";
  const finalPrompt = params.enhancePrompt !== false
    ? enrichPromptForStyle(cleanPrompt, style, format, socialPreset, params.articleContext)
    : cleanPrompt;

  let generatedBase64: string | null = null;
  let generatedMimeType = "image/png";
  let usedModel = config.geminiModel || "gemini-3.1-flash-lite-image";
  let usedProvider: "gemini" | "openai" | "custom" = config.activeProvider;

  // TENTATIVE AVEC GOOGLE GEMINI (Par défaut et recommandé)
  if (config.activeProvider === "gemini") {
    const ai = getGeminiClient();
    if (!ai) {
      return {
        success: false,
        errorType: "API_KEY_MISSING",
        message: "Clé API Gemini absente sur le serveur. Veuillez configurer GEMINI_API_KEY dans les Secrets ou l'Administration VEENEM.",
      };
    }

    const candidateModels = [
      config.geminiModel || "gemini-3.1-flash-lite-image",
      "gemini-nano-banana-2.1",
      "gemini-3-pro-image",
    ];

    let lastError: any = null;

    for (const model of candidateModels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) {
          await sleepWithAbort(computeBackoffDelayMs(attempt - 1, 600));
        }
        try {
          console.log(`[ImageAiService] Appel Gemini génération modèle: ${model}...`);
          const response = await ai.models.generateContent({
            model,
            contents: {
              parts: [{ text: finalPrompt }],
            },
            config: {
              imageConfig: {
                aspectRatio: format,
              },
            },
          });

          const candidates = response.candidates || [];
          if (candidates.length > 0 && candidates[0]?.content?.parts) {
            for (const part of candidates[0].content.parts) {
              if (part.inlineData && part.inlineData.data) {
                generatedBase64 = part.inlineData.data;
                generatedMimeType = part.inlineData.mimeType || "image/png";
                usedModel = model;
                break;
              }
            }
          }

          if (generatedBase64) {
            break; // Succès !
          }
        } catch (err: any) {
          lastError = err;
          if (!isQuotaOrRateLimitError(err) && isTransientGeminiError(err) && attempt === 0) {
            console.info(`[ImageAiService] Reprise rapide sur ${model} (${formatShortGeminiReason(err)})...`);
            continue;
          }
          console.info(`[ImageAiService] Bascule après ${model} (${formatShortGeminiReason(err)}).`);
          break;
        }
      }
      if (generatedBase64) break;
    }

    if (!generatedBase64) {
      const errMsg = String(lastError?.message || lastError || "");
      const isQuota =
        lastError?.status === 429 ||
        lastError?.code === 429 ||
        /quota|resource_exhausted|429/i.test(errMsg);

      if (isQuota) {
        return {
          success: false,
          errorType: "QUOTA_EXCEEDED",
          message: "Quota de requêtes de génération d'images Gemini atteint (Code 429 / RESOURCE_EXHAUSTED). Le modèle d'image requiert un quota actif ou une clé payante.",
          debugInfo: errMsg.slice(0, 300),
        };
      }

      if (/safety|blocked|violation/i.test(errMsg)) {
        return {
          success: false,
          errorType: "SAFETY_BLOCKED",
          message: "La demande a été rejetée par les filtres de sécurité et de modération du fournisseur d'images.",
          debugInfo: errMsg.slice(0, 300),
        };
      }

      return {
        success: false,
        errorType: "PROVIDER_ERROR",
        message: `Erreur du moteur de génération d'images : ${errMsg.slice(0, 200) || "Service temporairement indisponible."}`,
        debugInfo: errMsg.slice(0, 300),
      };
    }
  }

  // TENTATIVE AVEC OPENAI DALL-E (Si configuré)
  else if (config.activeProvider === "openai") {
    const openai = getOpenAiClient();
    if (!openai) {
      return {
        success: false,
        errorType: "API_KEY_MISSING",
        message: "Clé API OpenAI absente sur le serveur. Veuillez configurer OPENAI_API_KEY dans l'Administration VEENEM.",
      };
    }

    try {
      usedModel = config.openaiModel || "dall-e-3";
      const sizeParam = format === "16:9" || format === "4:3" ? "1792x1024" : format === "9:16" || format === "3:4" ? "1024x1792" : "1024x1024";

      const res = await openai.images.generate({
        model: usedModel,
        prompt: finalPrompt,
        n: 1,
        size: sizeParam as any,
        response_format: "b64_json",
      });

      const b64 = res.data?.[0]?.b64_json;
      if (!b64) {
        throw new Error("Aucune donnée d'image retournée par OpenAI.");
      }

      generatedBase64 = b64;
      generatedMimeType = "image/png";
    } catch (err: any) {
      const errMsg = err?.message || String(err);
      return {
        success: false,
        errorType: "PROVIDER_ERROR",
        message: `Erreur OpenAI DALL-E : ${errMsg.slice(0, 200)}`,
        debugInfo: errMsg,
      };
    }
  }

  if (!generatedBase64) {
    return {
      success: false,
      errorType: "INTERNAL_ERROR",
      message: "La génération de l'image a échoué sans retour valide du moteur d'image.",
    };
  }

  const imageUrl = `data:${generatedMimeType};base64,${generatedBase64}`;
  const creationId = `veenem_img_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const newCreation: StoredImageCreation = {
    id: creationId,
    userId: params.userId || "visiteur_anonyme",
    userName: params.userName || "Auditeur VEENEM",
    prompt: cleanPrompt,
    enhancedPrompt: finalPrompt !== cleanPrompt ? finalPrompt : undefined,
    imageUrl,
    format,
    style,
    provider: usedProvider,
    model: usedModel,
    type: params.type || "generation",
    status: "COMPLETED",
    createdAt: new Date().toISOString(),
    hasWatermark: !!params.withLogoWatermark,
    watermarkPosition: params.watermarkPosition || (params.withLogoWatermark ? "bottom-right" : "none"),
    articleContext: params.articleContext,
    metadata: {
      socialPreset,
      engine: "VEENEM Image AI Studio",
      verifiedReal: true,
    },
  };

  await saveImageCreation(newCreation);

  return {
    success: true,
    creation: newCreation,
    message: "Image générée avec succès.",
  };
}

/**
 * 2. ÉDITION / TRANSFORMATION RÉELLE D'UNE IMAGE (Image-to-Image)
 */
export async function editImageAi(params: EditImageParams): Promise<ImageGenerationResult> {
  const config = await getImageAiConfig();

  if (!config.isEnabled) {
    return {
      success: false,
      errorType: "DISABLED",
      message: "Le service d'édition d'images IA est actuellement désactivé par l'administration VEENEM.",
    };
  }

  if (!params.sourceImage || !params.sourceImage.trim()) {
    return {
      success: false,
      errorType: "EMPTY_PROMPT",
      message: "Veuillez fournir une image source valide à éditer ou transformer.",
    };
  }

  const instruction = (params.instructionPrompt || "").trim();
  if (!instruction) {
    return {
      success: false,
      errorType: "EMPTY_PROMPT",
      message: "Veuillez indiquer la modification souhaitée (ex: supprimer un élément, changer l'arrière-plan, modifier le style).",
    };
  }

  const ai = getGeminiClient();
  if (!ai) {
    return {
      success: false,
      errorType: "API_KEY_MISSING",
      message: "Clé API Gemini absente. L'édition d'image requiert la configuration de GEMINI_API_KEY sur le serveur.",
    };
  }

  // Nettoyage de la chaîne base64
  let base64Data = params.sourceImage;
  let mimeType = "image/jpeg";

  if (base64Data.startsWith("data:")) {
    const matches = base64Data.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);
    if (matches) {
      mimeType = matches[1];
      base64Data = matches[2];
    } else {
      base64Data = base64Data.split(",")[1] || base64Data;
    }
  }

  // Construction du prompt d'édition ciblé
  const editType = params.editType || "general";
  const instructionsByType: Record<string, string> = {
    remove_element: "TASK: Seamlessly remove the specified element or object from the image. Reconstruct the background and surroundings naturally with matching textures and lighting.",
    add_element: "TASK: Add the requested element into the image naturally. Ensure perfect perspective, lighting direction, shadows, and color harmony with the rest of the scene.",
    replace_background: "TASK: Replace the entire background behind the main subject while keeping the subject completely intact and accurately isolated. Match edge lighting and environmental reflection.",
    change_mood: "TASK: Adjust the overall atmosphere, color temperature, time of day and mood of this image while keeping the core subjects and composition recognizable.",
    style_transfer: "TASK: Artistically transform the visual style of this image according to the request while preserving recognizable structures and identities.",
    restore_enhance: "TASK: High-definition restoration and enhancement. Sharpen soft details, denoise, enhance clarity, correct lighting and restore quality faithfully.",
    general: "TASK: Perform the following specific visual edit on the image accurately and realistically.",
  };

  const fullEditPrompt = `${instructionsByType[editType] || instructionsByType.general}\nUSER MODIFICATION REQUEST: "${instruction}".\nDeliver a single clean, high-resolution edited image result.`;

  const candidateModels = [
    config.geminiModel || "gemini-3.1-flash-lite-image",
    "gemini-nano-banana-2.1",
    "gemini-3-pro-image",
  ];

  let outputBase64: string | null = null;
  let outputMimeType = "image/png";
  let usedModel = candidateModels[0];
  let lastError: any = null;

  for (const model of candidateModels) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) {
        await sleepWithAbort(computeBackoffDelayMs(attempt - 1, 600));
      }
      try {
        console.log(`[ImageAiService] Exécution retouche avec le modèle ${model}...`);
        const response = await ai.models.generateContent({
          model,
          contents: {
            parts: [
              {
                inlineData: {
                  data: base64Data.trim(),
                  mimeType,
                },
              },
              {
                text: fullEditPrompt,
              },
            ],
          },
          config: {
            imageConfig: {
              aspectRatio: params.format || "1:1",
            },
          },
        });

        const candidates = response.candidates || [];
        if (candidates.length > 0 && candidates[0]?.content?.parts) {
          for (const part of candidates[0].content.parts) {
            if (part.inlineData && part.inlineData.data) {
              outputBase64 = part.inlineData.data;
              outputMimeType = part.inlineData.mimeType || "image/png";
              usedModel = model;
              break;
            }
          }
        }

        if (outputBase64) {
          break; // Réussite !
        }
      } catch (err: any) {
        lastError = err;
        if (!isQuotaOrRateLimitError(err) && isTransientGeminiError(err) && attempt === 0) {
          console.info(`[ImageAiService] Reprise rapide retouche sur ${model} (${formatShortGeminiReason(err)})...`);
          continue;
        }
        console.info(`[ImageAiService] Bascule retouche après ${model} (${formatShortGeminiReason(err)}).`);
        break;
      }
    }
    if (outputBase64) break;
  }

  if (!outputBase64) {
    const errMsg = String(lastError?.message || lastError || "");
    const isQuota =
      lastError?.status === 429 ||
      lastError?.code === 429 ||
      /quota|resource_exhausted|429/i.test(errMsg);

    if (isQuota) {
      return {
        success: false,
        errorType: "QUOTA_EXCEEDED",
        message: "Quota d'images Gemini atteint pour la retouche (Code 429). Le service nécessite un quota disponible pour opérer l'édition par IA.",
        debugInfo: errMsg.slice(0, 300),
      };
    }

    return {
      success: false,
      errorType: "PROVIDER_ERROR",
      message: `Impossible de finaliser l'édition de l'image : ${errMsg.slice(0, 200) || "Erreur de traitement IA."}`,
      debugInfo: errMsg.slice(0, 300),
    };
  }

  const imageUrl = `data:${outputMimeType};base64,${outputBase64}`;
  const creationId = `veenem_edit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

  const newCreation: StoredImageCreation = {
    id: creationId,
    userId: params.userId || "visiteur_anonyme",
    userName: params.userName || "Auditeur VEENEM",
    prompt: instruction,
    imageUrl,
    format: params.format || "1:1",
    style: "Édition / Retouche",
    provider: "gemini",
    model: usedModel,
    type: "edition",
    status: "COMPLETED",
    createdAt: new Date().toISOString(),
    sourceImage: params.sourceImage.slice(0, 200) + "...", // Aperçu résumé
    metadata: {
      editType,
      verifiedReal: true,
      originalMimeType: mimeType,
    },
  };

  await saveImageCreation(newCreation);

  return {
    success: true,
    creation: newCreation,
    message: "Image modifiée avec succès.",
  };
}

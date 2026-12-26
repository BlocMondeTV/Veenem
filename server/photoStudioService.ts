import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import {
  isTransientGeminiError,
  isQuotaOrRateLimitError,
  formatShortGeminiReason,
  computeBackoffDelayMs,
  sleepWithAbort,
} from './geminiRetry.ts';

export interface PhotoStudioRequest {
  imageBase64: string;
  mimeType: string;
  presetId?: string;
  customPrompt?: string;
  aspectRatio?: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  intensity?: 'subtle' | 'balanced' | 'creative';
  preserveIdentity?: boolean;
}

export interface PhotoStudioPreset {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  category: 'portrait' | 'aes' | 'lighting' | 'corporate' | 'art';
  badge?: string;
  recommendedAspect: '1:1' | '3:4' | '4:3' | '9:16' | '16:9';
  promptTemplate: string;
}

export const PHOTO_STUDIO_PRESETS: PhotoStudioPreset[] = [
  {
    id: 'studio-pro',
    title: 'Studio Portrait d\'Excellence',
    subtitle: 'Éclairage 3 points & bokeh soyeux',
    description: 'Transforme le portrait en cliché de photographe de mode haut de gamme. Éclairage doux, netteté chirurgicale des yeux et du regard, micro-contraste délicat, flou d\'arrière-plan crémeux.',
    category: 'portrait',
    badge: 'POPULAIRE',
    recommendedAspect: '3:4',
    promptTemplate:
      'Professional high-end studio portrait photography of the subject in the photo. High-end Hasselblad portrait quality, 85mm f/1.4 lens bokeh, soft diffused 3-point studio lighting with key and rim light. Strictly preserve the subject\'s face, exact facial features, natural skin tone and authentic identity. Remove digital compression artifacts, enhance skin texture naturally without plastic effect, sharpen gaze and eyes, enhance clothing texture. Elegant neutral minimalist studio backdrop with subtle gradient.',
  },
  {
    id: 'diplomatique-aes',
    title: 'Portrait Officiel & Diplomatique AES',
    subtitle: 'Prestance solennelle, boiserie & élégance souveraine',
    description: 'Style officiel pour personnalités, cadres et citoyens d\'honneur de la Confédération de l\'AES (Burkina Faso, Mali, Niger). Port altier, tenue raffinée ou Faso Danfani d\'apparat, décor protocolaire sobre.',
    category: 'aes',
    badge: 'OFFICIEL AES',
    recommendedAspect: '3:4',
    promptTemplate:
      'Official diplomatic and presidential portrait of the person in the photo. Solemn, prestigious and dignified atmosphere representing Burkina Faso and AES Sahel Confederation. Premium traditional woven Faso Danfani or sharp bespoke diplomatic attire, perfect posture, refined solemn background with warm mahogany woodwork and subtle national sovereignty elements. Flawless professional presidential studio lighting, exact natural skin tone preservation, majestic presence.',
  },
  {
    id: 'golden-hour-sahel',
    title: 'Lueur Dorée Sahélienne (Golden Hour)',
    subtitle: 'Chaleur crépusculaire & reflets cuivrés',
    description: 'Capture la magie de la lumière rasante sahélienne en fin d\'après-midi. Reflets dorés chaleureux sur les contours, carnation illuminée, atmosphère poétique et cinématographique.',
    category: 'lighting',
    badge: 'CHALEUREUX',
    recommendedAspect: '4:3',
    promptTemplate:
      'Cinematic golden hour Sahelian portrait of the subject. Warm sunset directional lighting glancing across the subject, golden highlights on hair and jawline, radiant warm skin tone, rich earthy tones, soft cinematic depth of field. Strictly maintain genuine facial identity, authentic expression, enhance warm natural glow without overexposure.',
  },
  {
    id: 'rembrandt-art',
    title: 'Éclairage Rembrandt Maître d\'Art',
    subtitle: 'Clair-obscur sculptural & profondeur intemporelle',
    description: 'Inspiré des plus grands maîtres peintres et photographes d\'art. Triangle de lumière caractéristique sous la joue, ombres veloutées, modelé sculptural du visage.',
    category: 'lighting',
    badge: 'ART CLASSIQUE',
    recommendedAspect: '3:4',
    promptTemplate:
      'Master fine art portrait using classical Rembrandt lighting technique. Distinct subtle light triangle on the shadowed cheek, gentle chiaroscuro shadows carving facial features with dramatic depth. Rich velvety dark background, museum grade lighting, preserving absolute facial integrity and natural expression of the person.',
  },
  {
    id: 'corporate-linkedin',
    title: 'Exécutif & Corporate Prestige',
    subtitle: 'Look influent pour dirigeants et profils LinkedIn',
    description: 'Idéal pour profils exécutifs, CV de prestige, conférences et réseaux professionnels. Clarté lumineuse, tenue de direction impeccable, fond d\'architecture contemporaine floue.',
    category: 'corporate',
    badge: 'BUSINESS',
    recommendedAspect: '1:1',
    promptTemplate:
      'Executive corporate business headshot of the subject in the photo. Polished, trustworthy, charismatic and confident. Clean modern corporate architecture background softly blurred, crisp high-definition sharpness, flattering softbox corporate lighting, tailored professional business attire, keeping natural facial identity perfectly intact.',
  },
  {
    id: 'eclat-naturel',
    title: 'Teint Sublime & Beauté Authentique',
    subtitle: 'Sublimation naturelle sans effet plastique',
    description: 'Rehausse l\'éclat naturel de la peau tout en préservant scrupuleusement la texture des pores, les grains de beauté et la carnation authentique. Regard vivifié et netteté optimisée.',
    category: 'portrait',
    badge: 'NATUREL',
    recommendedAspect: '1:1',
    promptTemplate:
      'High-end natural beauty photograph of the subject. Authentic beauty retouching that preserves pore detail, real skin texture and natural complexion without excessive digital smoothing or plastic effect. Bright sparkling eyes, natural hydrated lips, clean hair edges, balanced flattering soft beauty dish lighting.',
  },
  {
    id: 'noir-blanc-argentique',
    title: 'Noir & Blanc Argentique Haute Définition',
    subtitle: 'Contraste argentique Leica & grain d\'art',
    description: 'Hommage aux tirages photographiques noir et blanc légendaires. Noirs profonds, dégradés de gris subtils, grain argentique fin et intensité de regard inoubliable.',
    category: 'art',
    badge: 'CINÉMA',
    recommendedAspect: '3:4',
    promptTemplate:
      'Timeless black and white fine art photographic portrait. Shot on Leica Monochrom 50mm f/0.95 style, rich deep blacks, delicate silver mid-tones, crisp luminous whites, subtle artistic analog film grain. Intense emotional presence, razor sharp eyes, strictly preserving the exact facial characteristics of the person.',
  },
  {
    id: 'restauration-hd',
    title: 'Restauration & Super-Résolution HD',
    subtitle: 'Restauration de photo floue ou sombre',
    description: 'Corrige les photos prises en basse lumière, floues ou pixelisées. Débruitage intelligent, amélioration des détails et rééquilibrage photométrique fidèle à la réalité.',
    category: 'corporate',
    badge: 'RESTAURATION',
    recommendedAspect: '1:1',
    promptTemplate:
      'State-of-the-art photo restoration and super-resolution enhancement of this image. Drastically reduce digital noise, remove motion blur, sharpen facial details, restore natural lighting balance and correct underexposure. Faithful reproduction of the original person with extreme clarity, realistic skin textures, and color correction.',
  },
];

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'veenem-photo-studio',
      },
    },
  });
}

export async function handleGetStudioPresets(_req: Request, res: Response) {
  return res.json({
    success: true,
    presets: PHOTO_STUDIO_PRESETS,
    supportedAspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9'],
    engineInfo: {
      provider: 'VEENEM Studio Pro (BMT26)',
      model: 'gemini-3.1-flash-lite-image / nano-banana',
      region: 'Ouagadougou • Confédération de l\'AES',
    },
  });
}

export async function handleEnhancePhoto(req: Request, res: Response) {
  try {
    const {
      imageBase64,
      mimeType = 'image/jpeg',
      presetId = 'studio-pro',
      customPrompt,
      aspectRatio = '3:4',
      intensity = 'balanced',
      preserveIdentity = true,
    }: PhotoStudioRequest = req.body;

    if (!imageBase64) {
      return res.status(400).json({
        success: false,
        message: 'Image source manquante (imageBase64 requis).',
      });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        success: false,
        message: 'Moteur IA non configuré : GEMINI_API_KEY absente sur le serveur VEENEM.',
      });
    }

    // Clean base64 string
    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1].trim()
      : imageBase64.trim();

    // Standardize mimeType
    const normalizedMimeType = mimeType.toLowerCase().includes('png')
      ? 'image/png'
      : mimeType.toLowerCase().includes('webp')
      ? 'image/webp'
      : 'image/jpeg';

    // Find preset
    const preset = PHOTO_STUDIO_PRESETS.find((p) => p.id === presetId) || PHOTO_STUDIO_PRESETS[0];

    // Build rigorous photography prompt enforcing identity preservation and anti-distortion
    const instructions: string[] = [
      'You are the Master Photographer and Lead Retoucher for VEENEM — BlocMonde TV 26, Ouagadougou, Burkina Faso.',
      'TASK: Transform and enhance the provided photograph into an ultra-high-end professional photographic studio masterpiece.',
      `STYLE DIRECTION: ${preset.promptTemplate}`,
    ];

    if (customPrompt && typeof customPrompt === 'string' && customPrompt.trim()) {
      instructions.push(`USER SPECIFIC ENHANCEMENT REQUEST: "${customPrompt.trim()}". Prioritize applying this requested adjustment with utmost photographic artistry.`);
    }

    if (preserveIdentity) {
      instructions.push(
        'CRITICAL IDENTITY PRESERVATION RULES: Strictly preserve the person\'s real facial features, exact bone structure, authentic skin undertone and natural pigmentation, eyes shape and unique personal identity. Absolutely NO facial distortion, NO plastic blur, NO morphed hands or deformed fingers, NO exaggerated cartoonish alterations. Keep the result hyper-realistic and recognizable as the exact same person portrayed in a world-class photo studio.'
      );
    }

    if (intensity === 'subtle') {
      instructions.push('INTENSITY LEVEL: Subtle and natural retouching. Keep modifications gentle and true to the source photo while elevating exposure and optical sharpness.');
    } else if (intensity === 'creative') {
      instructions.push('INTENSITY LEVEL: Creative transformation. Create an inspired, bold editorial background and cinematic lighting flair while keeping the subject\'s face faithful.');
    } else {
      instructions.push('INTENSITY LEVEL: Balanced professional studio grade. Perfect commercial photography quality with realistic texture and depth.');
    }

    instructions.push(
      'FINAL OUTPUT: Deliver a single pristine, high-resolution, magazine-cover quality photographic portrait.'
    );

    const fullPrompt = instructions.join('\n\n');

    // Supported image models per skill guidelines
    const candidateModels = [
      'gemini-3.1-flash-lite-image',
      'gemini-nano-banana-2.1',
      'gemini-3-pro-image',
    ];

    let outputBase64: string | null = null;
    let outputMimeType = 'image/png';
    let usedModel = candidateModels[0];
    let lastError: any = null;

    for (const model of candidateModels) {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (attempt > 0) {
          await sleepWithAbort(computeBackoffDelayMs(attempt - 1, 600));
        }
        try {
          console.log(`[PhotoStudio] Exécution retouche avec le modèle ${model}...`);

          const response = await ai.models.generateContent({
            model,
            contents: {
              parts: [
                {
                  inlineData: {
                    data: cleanBase64,
                    mimeType: normalizedMimeType,
                  },
                },
                {
                  text: fullPrompt,
                },
              ],
            },
            config: {
              imageConfig: {
                aspectRatio: aspectRatio || '1:1',
              },
            },
          });

          // Search for image in parts
          const candidates = response.candidates || [];
          if (candidates.length > 0 && candidates[0]?.content?.parts) {
            for (const part of candidates[0].content.parts) {
              if (part.inlineData && part.inlineData.data) {
                outputBase64 = part.inlineData.data;
                outputMimeType = part.inlineData.mimeType || 'image/png';
                usedModel = model;
                break;
              }
            }
          }

          if (outputBase64) {
            break; // Succeeded!
          }
        } catch (err: any) {
          lastError = err;
          if (!isQuotaOrRateLimitError(err) && isTransientGeminiError(err) && attempt === 0) {
            console.info(`[PhotoStudio] Reprise rapide sur ${model} (${formatShortGeminiReason(err)})...`);
            continue;
          }
          console.info(`[PhotoStudio] Bascule après ${model} (${formatShortGeminiReason(err)}).`);
          break;
        }
      }
      if (outputBase64) break;
    }

    if (!outputBase64) {
      const errString = String(lastError?.message || lastError || '');
      const isQuotaExceeded =
        lastError?.status === 429 ||
        lastError?.code === 429 ||
        errString.includes('429') ||
        errString.includes('RESOURCE_EXHAUSTED') ||
        errString.includes('Quota exceeded') ||
        errString.includes('quota');

      if (isQuotaExceeded) {
        return res.json({
          success: false,
          quotaExceeded: true,
          requiresPaidKey: true,
          fallbackAvailable: true,
          message:
            "Le quota d'accès gratuit pour les modèles génératifs d'images Gemini est atteint (limite 0 pour le palier gratuit ou quota temporairement épuisé). Le Moteur Optique Studio VEENEM prend automatiquement le relais pour finaliser votre retouche en haute définition.",
        });
      }

      return res.status(500).json({
        success: false,
        message: 'Impossible de finaliser la retouche avec le serveur Cloud : ' + (errString.slice(0, 180)),
        error: errString.slice(0, 300),
      });
    }

    const enhancedDataUrl = `data:${outputMimeType};base64,${outputBase64}`;

    return res.json({
      success: true,
      enhancedImage: enhancedDataUrl,
      aspectRatio,
      preset: {
        id: preset.id,
        title: preset.title,
      },
      metadata: {
        timestamp: Date.now(),
        model: usedModel,
        origin: 'VEENEM — Studio Photo Professionnel (BMT26 Ouagadougou)',
        intensity,
        confederation: 'AES (Burkina Faso, Mali, Niger)',
      },
    });
  } catch (error: any) {
    console.error('[PhotoStudio] Erreur globale lors du traitement :', error);
    return res.status(500).json({
      success: false,
      message: 'Erreur interne lors du traitement de la retouche photographique.',
      error: error?.message || String(error),
    });
  }
}

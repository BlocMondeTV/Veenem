/**
 * MOTEUR INTELLIGENT DE DÉTECTION, OCR & RECONNAISSANCE VISUELLE — VEENEM RECHERCHE & ALERTES
 * BlocMonde TV 26
 *
 * Combine :
 * 1. OCR intelligent (Google GenAI Vision) pour extraire les données écrites sur les documents
 * 2. Reconnaissance visuelle pour comparer les caractéristiques d'objets et photographies
 * 3. Hachage cryptographique SHA-256 pour matching exact zéro-connaissance
 * 4. Détection de correspondances partielles et pondérées avec calcul de score de confiance (0 à 100%)
 */

import crypto from "crypto";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import dotenv from "dotenv";
import type { DeclarationCategory, DeclarationItem } from "./detectionTypes.ts";
import { runGeminiCascade, formatShortGeminiReason } from "./geminiRetry.ts";

dotenv.config();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey.trim() === "") return null;
  return new GoogleGenAI({
    apiKey: apiKey.trim(),
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

/**
 * Masquage déontologique des numéros sensibles (Cartes bancaires, passeports, CNIB)
 */
export function maskSensitiveIdentifier(raw: string, category: DeclarationCategory): string {
  if (!raw) return "";
  const cleaned = raw.replace(/\s+/g, "").trim();

  // Carte bancaire : JAMAIS de numéro complet, garder UNIQUEMENT les 4 derniers chiffres
  if (category === "CARTE_BANCAIRE") {
    if (cleaned.length >= 4) {
      const last4 = cleaned.slice(-4);
      return `**** **** **** ${last4}`;
    }
    return `**** **** **** ****`;
  }

  // CNIB, Passeport, Permis, Diplôme : Masquer le centre
  if (cleaned.length <= 4) {
    return "****";
  }
  const prefix = cleaned.slice(0, 3);
  const suffix = cleaned.slice(-2);
  const stars = "*".repeat(Math.min(cleaned.length - 5, 5));
  return `${prefix}${stars}${suffix}`;
}

/**
 * Hachage cryptographique normalisé (SHA-256) pour comparaison exacte sans stocker en clair
 */
export function hashIdentifier(raw: string): string {
  if (!raw) return "";
  const normalized = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/**
 * Normalise des mots-clés pour comparaison textuelle
 */
export function extractNormalizedTokens(text: string): string[] {
  if (!text) return [];
  const clean = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");
  return Array.from(new Set(clean.split(/\s+/).filter((t) => t.length > 2)));
}

export interface OcrAnalysisResult {
  extractedText: string;
  detectedName?: string;
  detectedIdentifier?: string;
  maskedIdentifier?: string;
  hashedIdentifier?: string;
  detectedCategory?: DeclarationCategory;
  issuingAuthority?: string;
  visualSummary: string;
  normalizedKeywords: string[];
}

/**
 * Analyse multimodale avancée : OCR et extraction visuelle via Gemini
 */
export async function analyzeDocumentImage(
  imageBase64: string,
  mimeType = "image/jpeg"
): Promise<OcrAnalysisResult> {
  const cleanBase64 = imageBase64.includes(",")
    ? imageBase64.split(",")[1].trim()
    : imageBase64.trim();

  const aiClient = getGeminiClient();

  // Repli si pas de clé IA configurée
  if (!aiClient || !cleanBase64) {
    return {
      extractedText: "Analyse OCR en attente (mode local).",
      visualSummary: "Image enregistrée pour inspection humaine et comparaison visuelle.",
      normalizedKeywords: [],
    };
  }

  try {
    const prompt = `Tu es le moteur OCR et d'analyse documentaire sécurisé de VEENEM (BlocMonde TV 26).
Analyse minutieusement cette image (document officiel, diplôme, carte, objet ou photographie).

RÈGLES STRICTES DE SÉCURITÉ :
1. Lis TOUS les textes visibles : nom, prénom, numéro de pièce, autorité de délivrance, dates, ville, etc.
2. Identifie la catégorie : CNIB_PASSEPORT, DIPLOME_ADMINISTRATIF, CARTE_BANCAIRE, TELEPHONE_OBJET, IMAGE_PHOTO, ou AUTRE.
3. Décris précisément les caractéristiques visuelles : couleur, logos, armoiries, sceaux, filigranes, état.

Réponds UNIQUEMENT au format JSON strict :
{
  "extractedText": "tout le texte visible fidèlement transcrit",
  "detectedName": "Nom et prénom visibles du titulaire ou null",
  "detectedIdentifier": "Numéro de document ou numéro de série ou null",
  "detectedCategory": "CNIB_PASSEPORT" | "DIPLOME_ADMINISTRATIF" | "CARTE_BANCAIRE" | "TELEPHONE_OBJET" | "IMAGE_PHOTO" | "AUTRE",
  "issuingAuthority": "Ministère, Présidence, Université, Banque ou null",
  "visualSummary": "Description visuelle synthétique",
  "keywords": ["motcle1", "motcle2", ...]
}`;

    const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    const { result: response } = await runGeminiCascade<any>({
      models: candidateModels,
      maxAttemptsPerModel: 2,
      baseDelayMs: 550,
      timeoutMs: 15000,
      logPrefix: "[DetectionEngine]",
      runModel: async (modelName) => {
        const cfg: any = {
          responseMimeType: "application/json",
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        };
        if (!modelName.startsWith("gemini-4-")) {
          cfg.temperature = 0.1;
        }
        const res = await aiClient.models.generateContent({
          model: modelName,
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { data: cleanBase64, mimeType } },
              ],
            },
          ],
          config: cfg,
        });
        return res?.text ? res : null;
      },
    });
    if (!response?.text) {
      throw new Error("Aucun modèle OCR disponible");
    }

    const replyText = response.text || "{}";
    const parsed = JSON.parse(replyText);

    const detectedId = parsed.detectedIdentifier ? String(parsed.detectedIdentifier).trim() : undefined;
    const cat: DeclarationCategory = parsed.detectedCategory || "AUTRE";

    return {
      extractedText: parsed.extractedText || "",
      detectedName: parsed.detectedName || undefined,
      detectedIdentifier: detectedId,
      maskedIdentifier: detectedId ? maskSensitiveIdentifier(detectedId, cat) : undefined,
      hashedIdentifier: detectedId ? hashIdentifier(detectedId) : undefined,
      detectedCategory: cat,
      issuingAuthority: parsed.issuingAuthority || undefined,
      visualSummary: parsed.visualSummary || "Image analysée par l'intelligence artificielle VEENEM.",
      normalizedKeywords: Array.isArray(parsed.keywords)
        ? parsed.keywords.map((k: string) => k.toLowerCase().trim()).filter(Boolean)
        : extractNormalizedTokens(parsed.extractedText || ""),
    };
  } catch (err) {
    console.info("[Detection Engine] Vision OCR en repli local:", formatShortGeminiReason(err));
    return {
      extractedText: "Document enregistré dans la base VEENEM.",
      visualSummary: "Image stockée pour comparaison cryptographique et visuelle.",
      normalizedKeywords: [],
    };
  }
}

export interface MatchEvaluationResult {
  isMatch: boolean;
  confidenceScore: number; // 0 à 100
  criteria: Array<"OCR_TEXT" | "IMAGE_SIMILARITY" | "EXACT_HASH" | "PERCEPTUAL_FINGERPRINT" | "NAME_AND_DATE">;
  matchedDetails: string;
  snippet?: string;
}

/**
 * Compare une déclaration avec un candidat (autre déclaration, scan partenaire, ou flux externe)
 */
export function evaluateDeclarationMatch(
  decl: DeclarationItem,
  candidate: {
    category?: DeclarationCategory;
    title?: string;
    description?: string;
    fullNameHolder?: string;
    hashedIdentifier?: string;
    ocrExtractedText?: string;
    normalizedKeywords?: string[];
    city?: string;
    country?: string;
    sourceName?: string;
  }
): MatchEvaluationResult {
  let score = 0;
  const criteria: Array<"OCR_TEXT" | "IMAGE_SIMILARITY" | "EXACT_HASH" | "PERCEPTUAL_FINGERPRINT" | "NAME_AND_DATE"> = [];
  const detailsParts: string[] = [];

  // 1. Comparaison par hachage exact (Zéro-connaissance) -> 98%
  let hashMatched = false;
  if (decl.hashedIdentifier && candidate.hashedIdentifier && decl.hashedIdentifier === candidate.hashedIdentifier) {
    hashMatched = true;
  } else if (decl.hashedIdentifier && candidate.ocrExtractedText) {
    // Tester les mots alphanumériques du texte OCR contre l'empreinte SHA-256
    const potentialTokens = candidate.ocrExtractedText.match(/[A-Za-z0-9]{5,24}/g) || [];
    for (const tok of potentialTokens) {
      if (hashIdentifier(tok) === decl.hashedIdentifier || hashIdentifier(tok.toUpperCase()) === decl.hashedIdentifier) {
        hashMatched = true;
        break;
      }
    }
  }

  if (hashMatched) {
    score += 98;
    criteria.push("EXACT_HASH");
    detailsParts.push("Concordance cryptographique exacte du numéro d'identification (empreinte SHA-256 validée)");
  }

  // 2. Comparaison Nom du titulaire (OCR ou saisi)
  const normDeclName = (decl.fullNameHolder || "").toLowerCase().trim();
  const normCandName = (candidate.fullNameHolder || "").toLowerCase().trim();
  const candOcrText = (candidate.ocrExtractedText || "").toLowerCase();

  if (normDeclName && normDeclName.length > 3) {
    if (normCandName && (normCandName.includes(normDeclName) || normDeclName.includes(normCandName))) {
      score += 45;
      criteria.push("NAME_AND_DATE");
      detailsParts.push(`Identité concordante : ${decl.fullNameHolder}`);
    } else if (candOcrText && candOcrText.includes(normDeclName)) {
      score += 40;
      criteria.push("OCR_TEXT");
      detailsParts.push(`Nom du titulaire « ${decl.fullNameHolder} » détecté par OCR dans le document scanné`);
    }
  }

  // 3. Comparaison Catégorie
  if (decl.category && candidate.category && decl.category === candidate.category) {
    score += 15;
    detailsParts.push(`Catégorie identique : ${decl.category}`);
  }

  // 4. Concordance Géographique (Ville / Pays)
  const declCity = (decl.city || "").toLowerCase().trim();
  const candCity = (candidate.city || "").toLowerCase().trim();
  if (declCity && candCity && (declCity.includes(candCity) || candCity.includes(declCity))) {
    score += 15;
    detailsParts.push(`Localisation géographique concordante : ${decl.city}`);
  }

  // 5. Mots-clés et jetons OCR
  const declTokens = new Set(decl.normalizedKeywords || []);
  const candTokens = new Set(candidate.normalizedKeywords || extractNormalizedTokens(candidate.ocrExtractedText || ""));
  
  let sharedTokensCount = 0;
  for (const token of declTokens) {
    if (candTokens.has(token) && token.length > 3) {
      sharedTokensCount++;
    }
  }

  if (sharedTokensCount >= 3) {
    score += Math.min(sharedTokensCount * 5, 25);
    criteria.push("OCR_TEXT");
    detailsParts.push(`${sharedTokensCount} termes textuels concordants dans le document`);
  }

  // Plafonner à 100%
  const finalScore = Math.min(score, 100);
  const isMatch = finalScore >= 55;

  return {
    isMatch,
    confidenceScore: finalScore,
    criteria,
    matchedDetails: detailsParts.join(" • ") || "Correspondance partielle détectée par le moteur VEENEM.",
    snippet: candidate.ocrExtractedText?.slice(0, 200),
  };
}

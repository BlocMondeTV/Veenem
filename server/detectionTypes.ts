/**
 * VEENEM RECHERCHE & ALERTES — TYPES ET MODÈLES DE DONNÉES
 * BlocMonde TV 26
 *
 * Déclarations, Moteur de détection, Scanners connectés, Géolocalisation et Alertes
 */

export type DeclarationType = "LOST" | "FOUND";
export const DeclarationType = {
  LOST: "LOST",
  FOUND: "FOUND",
} as const;

export type DeclarationCategory =
  | "CNIB_PASSEPORT"
  | "DIPLOME_ADMINISTRATIF"
  | "CARTE_BANCAIRE"
  | "TELEPHONE_OBJET"
  | "IMAGE_PHOTO"
  | "AUTRE";
export const DeclarationCategory = {
  CNIB_PASSEPORT: "CNIB_PASSEPORT",
  DIPLOME_ADMINISTRATIF: "DIPLOME_ADMINISTRATIF",
  CARTE_BANCAIRE: "CARTE_BANCAIRE",
  TELEPHONE_OBJET: "TELEPHONE_OBJET",
  IMAGE_PHOTO: "IMAGE_PHOTO",
  AUTRE: "AUTRE",
} as const;

export type DeclarationStatus =
  | "ACTIVE"
  | "POTENTIAL_MATCH"
  | "RESTITUTED"
  | "CANCELLED"
  | "SUSPENDED";
export const DeclarationStatus = {
  ACTIVE: "ACTIVE",
  POTENTIAL_MATCH: "POTENTIAL_MATCH",
  RESTITUTED: "RESTITUTED",
  CANCELLED: "CANCELLED",
  SUSPENDED: "SUSPENDED",
} as const;

export type DetectionMatchStatus =
  | "CORRESPONDANCE_A_VERIFIER"
  | "CONFIRMED_BY_ADMIN"
  | "REJECTED"
  | "RESTITUTED";
export const DetectionMatchStatus = {
  CORRESPONDANCE_A_VERIFIER: "CORRESPONDANCE_A_VERIFIER",
  CONFIRMED_BY_ADMIN: "CONFIRMED_BY_ADMIN",
  REJECTED: "REJECTED",
  RESTITUTED: "RESTITUTED",
} as const;

export type DetectionSourceType =
  | "CITIZEN_REPORT"
  | "CONNECTED_SCANNER"
  | "AUTHORIZED_EXTERNAL_FEED"
  | "PARTNER_PORTAL";
export const DetectionSourceType = {
  CITIZEN_REPORT: "CITIZEN_REPORT",
  CONNECTED_SCANNER: "CONNECTED_SCANNER",
  AUTHORIZED_EXTERNAL_FEED: "AUTHORIZED_EXTERNAL_FEED",
  PARTNER_PORTAL: "PARTNER_PORTAL",
} as const;

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
}

export interface DeclarationImageRecord {
  id: string;
  url: string; // URL ou data URL base64
  name?: string;
  mimeType?: string;
  ocrExtractedText?: string;
  visualFeaturesSummary?: string;
  perceptualHash?: string;
  uploadedAt: string;
}

export interface DeclarationItem {
  id: string; // ex: BMT-REC-2026-00451
  type: DeclarationType;
  category: DeclarationCategory;
  title: string;
  description: string;
  
  // Sécurisation des données confidentielles
  maskedIdentifier?: string; // ex: B12***45, **** **** **** 4125
  hashedIdentifier?: string; // SHA-256 pour comparaison exacte sans stocker le numéro en clair
  fullNameHolder?: string; // Nom et prénom pour matching OCR
  holderBirthDate?: string;
  
  normalizedKeywords: string[];
  lossOrFoundDate: string;
  country: string;
  city: string;
  lastKnownLocation: string;
  locationCoordinates?: GeoCoordinates;
  
  images: DeclarationImageRecord[];
  
  userId: string;
  userContactName: string;
  userContactPhone?: string;
  userContactEmail?: string;
  
  status: DeclarationStatus;
  isConfidentialProtected: boolean;
  matchCount: number;
  
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface MatchDetectionItem {
  id: string; // ex: DET-2026-0012
  declarationId: string;
  matchedDeclarationId?: string; // ID de la déclaration trouvée liée si citizen match
  
  sourceType: DetectionSourceType;
  sourceName: string;
  sourcePartnerId?: string;
  
  confidenceScore: number; // 0 à 100 %
  matchCriteria: Array<"OCR_TEXT" | "IMAGE_SIMILARITY" | "EXACT_HASH" | "PERCEPTUAL_FINGERPRINT" | "NAME_AND_DATE">;
  
  status: DetectionMatchStatus;
  detectedAt: string;
  detectionLocation: string;
  detectionCoordinates?: GeoCoordinates;
  
  matchedDetails: string;
  matchedImageUrl?: string;
  matchedOcrSnippet?: string;
  
  adminReviewNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
}

export interface DetectionAlertItem {
  id: string; // ex: ALT-2026-0034
  userId: string;
  declarationId: string;
  detectionId: string;
  title: string;
  message: string;
  confidenceScore: number;
  status: DetectionMatchStatus;
  createdAt: string;
  read: boolean;
}

export interface LocationEventPoint {
  id: string;
  type: "LOSS" | "DETECTION" | "RECOVERY";
  title: string;
  description: string;
  latitude: number;
  longitude: number;
  date: string;
  time: string;
  declarationId: string;
  category: DeclarationCategory;
  source: string;
}

export interface PartnerScannerDevice {
  id: string; // ex: SCAN-BF-OUAGA-01
  name: string;
  organization: string; // ex: Commissariat Central Ouaga, Gare Routière Bobo
  location: string;
  city: string;
  country: string;
  coordinates?: GeoCoordinates;
  apiKey: string;
  status: "ONLINE" | "OFFLINE" | "SUSPENDED";
  totalScans: number;
  matchesFound: number;
  lastHeartbeat: string;
  createdAt: string;
}

export interface DetectionStatistics {
  totalDeclarations: number;
  lostCount: number;
  foundCount: number;
  activeCount: number;
  matchesDetected: number;
  restitutedCount: number;
  connectedScannersCount: number;
  categoryBreakdown: Record<DeclarationCategory, number>;
  lastDetectionAt?: string;
}

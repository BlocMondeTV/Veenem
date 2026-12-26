export type DeclarationType = "PERDU" | "TROUVE";

export type DeclarationCategory =
  | "CNIB_PASSPORT"
  | "DIPLOME_ADMIN"
  | "CARTE_BANCAIRE"
  | "TELEPHONE_OBJET"
  | "PHOTO_RECHERCHEE"
  | "AUTRE_DOCUMENT";

export type DeclarationStatus =
  | "EN_COURS"
  | "CORRESPONDANCE_A_VERIFIER"
  | "RESTITUE"
  | "ARCHIVE";

export type DetectionMatchStatus =
  | "CORRESPONDANCE_A_VERIFIER"
  | "CONFIRMEE"
  | "REJETEE";

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export interface DeclarationItem {
  id: string; // Format BMT-REC-YYYY-XXXXX
  type: DeclarationType;
  category: DeclarationCategory;
  title: string;
  description: string;
  lossOrFoundDate: string;
  lastKnownLocation: string;
  city: string;
  country: string;
  coordinates?: GeoCoordinates;
  images: string[];
  maskedIdentifier?: string;
  hashedIdentifier?: string;
  holderName?: string;
  institution?: string;
  specificAttributes: Record<string, string>;
  status: DeclarationStatus;
  declaredByUserId?: string;
  declaredByUserName?: string;
  isAnonymous?: boolean;
  contactEmail?: string;
  contactPhone?: string;
  createdAt: string;
  updatedAt: string;
  restitutedAt?: string;
  restitutedToHandoverPoint?: string;
}

export interface MatchDetectionItem {
  id: string;
  declarationLostId: string;
  declarationFoundId?: string;
  scannerDeviceId?: string;
  scannerLocation?: string;
  confidenceScore: number;
  matchReasons: string[];
  status: DetectionMatchStatus;
  detectedAt: string;
  visualSimilarityScore?: number;
  ocrTokenMatchScore?: number;
  reviewedByAdmin?: string;
  reviewedAt?: string;
  adminNotes?: string;
  declarationTitle?: string;
  declarationType?: DeclarationType;
  declarationCategory?: DeclarationCategory;
}

export interface DetectionAlertItem {
  id: string;
  matchId: string;
  userId: string;
  declarationId: string;
  title: string;
  message: string;
  confidenceScore: number;
  status: DetectionMatchStatus;
  createdAt: string;
  read: boolean;
  sourceType: "SCANNER_PARTENAIRE" | "CITOYEN_DECLARATION" | "PARTENAIRE_EXTERNE";
}

export interface LocationEventPoint {
  id: string;
  declarationId: string;
  type: "LOSS" | "DETECTION" | "RECOVERY";
  title: string;
  category: DeclarationCategory;
  city: string;
  country: string;
  coordinates: GeoCoordinates;
  locationName: string;
  recordedAt: string;
  status: string;
}

export interface PartnerScannerDevice {
  id: string;
  name: string;
  organization: string;
  location: string;
  city: string;
  country: string;
  coordinates: GeoCoordinates;
  apiKey: string;
  status: "ONLINE" | "OFFLINE" | "MAINTENANCE";
  totalScans: number;
  matchesFound: number;
  lastHeartbeat: string;
  createdAt: string;
}

export interface DetectionStatistics {
  totalDeclarations: number;
  lostDeclarationsCount: number;
  foundDeclarationsCount: number;
  activeMatchesToVerifyCount: number;
  confirmedMatchesCount: number;
  restitutedCount: number;
  activeScannersCount: number;
  lastDetectionTimestamp?: string;
}

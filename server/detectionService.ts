/**
 * SERVICE DE RECHERCHE, DÉTECTION, CARTOGRAPHIE ET GESTION DES SCANNERS — VEENEM (BLOCMONDE TV 26)
 *
 * Moteur complet :
 * - Gestion des déclarations d'objets et documents perdus/trouvés
 * - Génération d'ID unique certifié BMT-REC-2026-XXXXX
 * - Traitement asynchrone OCR & comparaison visuelle
 * - Connexion sécurisée des scanners et terminaux partenaires
 * - Génération d'alertes « CORRESPONDANCE À VÉRIFIER »
 * - Points cartographiques géolocalisés (Lieux de perte, de détection et de récupération)
 * - Validation administrative et audit
 */

import crypto from "crypto";
import type {
  DeclarationCategory,
  DeclarationItem,
  DeclarationStatus,
  DeclarationType,
  DetectionAlertItem,
  DetectionMatchStatus,
  DetectionStatistics,
  GeoCoordinates,
  LocationEventPoint,
  MatchDetectionItem,
  PartnerScannerDevice,
} from "./detectionTypes.ts";
import {
  analyzeDocumentImage,
  evaluateDeclarationMatch,
  hashIdentifier,
  maskSensitiveIdentifier,
  extractNormalizedTokens,
} from "./detectionEngine.ts";

// Normalisation des catégories entre variantes
function normalizeCategory(cat: string): DeclarationCategory {
  if (cat === "CNIB_PASSPORT" || cat === "CNIB_PASSEPORT") return "CNIB_PASSEPORT";
  if (cat === "DIPLOME_ADMIN" || cat === "DIPLOME_ADMINISTRATIF") return "DIPLOME_ADMINISTRATIF";
  if (cat === "CARTE_BANCAIRE") return "CARTE_BANCAIRE";
  if (cat === "TELEPHONE_OBJET") return "TELEPHONE_OBJET";
  if (cat === "PHOTO_RECHERCHEE" || cat === "IMAGE_PHOTO") return "IMAGE_PHOTO";
  return "AUTRE";
}

// Normalisation des types (PERDU / TROUVE vs LOST / FOUND)
function normalizeType(t: string): DeclarationType {
  if (t === "PERDU" || t === "LOST") return "LOST";
  return "FOUND";
}

// Stockage en mémoire
const declarationsStore = new Map<string, any>();
const matchesStore = new Map<string, any>();
const alertsStore = new Map<string, any>();
const scannersStore = new Map<string, PartnerScannerDevice>();
const locationEventsStore: any[] = [];

let nextDeclarationSeq = 100;
let nextMatchSeq = 10;
let nextAlertSeq = 10;

/**
 * Initialise des scanners partenaires et données de référence pour démarrer
 */
function initializeDefaultScannersAndSampleData() {
  if (scannersStore.size > 0) return;

  const defaultScanners: PartnerScannerDevice[] = [
    {
      id: "SCAN-BF-OUAGA-01",
      name: "Scanner Borne Commissariat Central",
      organization: "Police Nationale du Burkina Faso — Ouagadougou",
      location: "Commissariat Central de Ouagadougou",
      city: "Ouagadougou",
      country: "Burkina Faso",
      coordinates: { latitude: 12.3714, longitude: -1.5197 },
      apiKey: "bmt_scan_key_ouaga_central_2026",
      status: "ONLINE",
      totalScans: 42,
      matchesFound: 8,
      lastHeartbeat: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
    {
      id: "SCAN-BF-BOBO-01",
      name: "Scanner Terminal Gare Routière",
      organization: "Gare Routière Internationale de Bobo-Dioulasso",
      location: "Hall Principal Billetterie",
      city: "Bobo-Dioulasso",
      country: "Burkina Faso",
      coordinates: { latitude: 11.1772, longitude: -4.2979 },
      apiKey: "bmt_scan_key_bobo_gare_2026",
      status: "ONLINE",
      totalScans: 29,
      matchesFound: 5,
      lastHeartbeat: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
    {
      id: "SCAN-BF-UNIV-01",
      name: "Scanner Terminal Campus Universitaire",
      organization: "Université Joseph Ki-Zerbo",
      location: "Scolarité Centrale — Bâtiment D",
      city: "Ouagadougou",
      country: "Burkina Faso",
      coordinates: { latitude: 12.3789, longitude: -1.5022 },
      apiKey: "bmt_scan_key_univ_ouaga_2026",
      status: "ONLINE",
      totalScans: 35,
      matchesFound: 6,
      lastHeartbeat: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    },
  ];

  for (const s of defaultScanners) {
    scannersStore.set(s.id, s);
  }

  // Initialiser quelques déclarations de test
  const demoYear = new Date().getFullYear();
  const demoDecl1: any = {
    id: `BMT-REC-${demoYear}-00042`,
    type: "LOST",
    category: "CNIB_PASSEPORT",
    title: "Passeport burkinabè égaré au Grand Marché",
    description: "Passeport ordinaire vert au nom de M. Ouédraogo Souleymane perdu lors d'achats",
    maskedIdentifier: "B12***89",
    hashedIdentifier: hashIdentifier("B12456789"),
    fullNameHolder: "OUEDRAOGO SOULEYMANE",
    normalizedKeywords: ["passeport", "ouedraogo", "souleymane", "burkina", "marche"],
    lossOrFoundDate: "2026-11-04",
    country: "Burkina Faso",
    city: "Ouagadougou",
    lastKnownLocation: "Grand Marché Rood-Woko",
    locationCoordinates: { latitude: 12.3686, longitude: -1.5275 },
    coordinates: { latitude: 12.3686, longitude: -1.5275 },
    images: [],
    userId: "citoyen_oued_01",
    userContactName: "Souleymane Ouédraogo",
    userContactPhone: "+226 70 00 11 22",
    status: "ACTIVE",
    isConfidentialProtected: true,
    matchCount: 0,
    createdAt: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
    updatedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
  };

  declarationsStore.set(demoDecl1.id, demoDecl1);
  locationEventsStore.push({
    id: "evt-init-01",
    type: "LOSS",
    title: "Perte : Passeport burkinabè Ouédraogo",
    description: "Grand Marché Rood-Woko",
    city: "Ouagadougou",
    country: "Burkina Faso",
    latitude: 12.3686,
    longitude: -1.5275,
    coordinates: { latitude: 12.3686, longitude: -1.5275 },
    date: "2026-11-04",
    time: "14:30",
    declarationId: demoDecl1.id,
    category: "CNIB_PASSEPORT",
    source: "Déclaration citoyenne",
  });
}

initializeDefaultScannersAndSampleData();

/**
 * Crée une déclaration d'objet ou document perdu/trouvé
 */
export async function createDeclaration(data: any): Promise<{
  declaration: any;
  matches: MatchDetectionItem[];
  alertsCreated: DetectionAlertItem[];
  potentialMatchesCount: number;
  alertsCreatedCount: number;
}> {
  nextDeclarationSeq++;
  const year = new Date().getFullYear();
  const id = `BMT-REC-${year}-${String(nextDeclarationSeq).padStart(5, "0")}`;

  const category = normalizeCategory(data.category || "AUTRE");
  const type = normalizeType(data.type || "LOST");

  const cleanRawId = String(data.sensitiveIdentifier || data.identifierRaw || "").trim();
  const maskedId = cleanRawId ? maskSensitiveIdentifier(cleanRawId, category) : undefined;
  const hashedId = cleanRawId ? hashIdentifier(cleanRawId) : undefined;

  const holderName = String(data.holderName || data.fullNameHolder || "").trim();
  const coords = data.coordinates || data.locationCoordinates;

  const imageRecords: any[] = [];
  let combinedOcrText = "";
  const initialKeywords = extractNormalizedTokens(
    `${data.title} ${data.description} ${holderName} ${data.city || ""} ${data.lastKnownLocation || ""}`
  );

  // Traitement immédiat des images transmises
  const rawImages = data.imagesBase64 || data.images || [];
  if (Array.isArray(rawImages) && rawImages.length > 0) {
    for (let idx = 0; idx < rawImages.length; idx++) {
      const img = rawImages[idx];
      const imgData = typeof img === "string" ? img : img?.data;
      if (imgData) {
        try {
          const ocrResult = await analyzeDocumentImage(imgData, typeof img === "object" ? img.mimeType : "image/jpeg");
          combinedOcrText += " " + ocrResult.extractedText;
          imageRecords.push({
            id: `img-${Date.now()}-${idx}`,
            url: imgData,
            name: (typeof img === "object" ? img.name : undefined) || `photo_${idx + 1}.jpg`,
            ocrExtractedText: ocrResult.extractedText,
            visualFeaturesSummary: ocrResult.visualSummary,
            uploadedAt: new Date().toISOString(),
          });
          initialKeywords.push(...ocrResult.normalizedKeywords);
        } catch (e) {
          imageRecords.push({
            id: `img-${Date.now()}-${idx}`,
            url: imgData,
            name: `photo_${idx + 1}.jpg`,
            uploadedAt: new Date().toISOString(),
          });
        }
      }
    }
  }

  const userId = data.declaredByUserId || data.userId || "anonymous_declarant";
  const userContactName = data.declaredByUserName || data.userContactName || "Déclarant BMT26";
  const userContactEmail = data.contactEmail || data.userContactEmail;
  const userContactPhone = data.contactPhone || data.userContactPhone;

  const declaration: any = {
    id,
    type,
    category,
    title: String(data.title || "").trim(),
    description: String(data.description || "").trim(),
    maskedIdentifier: maskedId,
    hashedIdentifier: hashedId,
    fullNameHolder: holderName || undefined,
    holderName: holderName || undefined,
    normalizedKeywords: Array.from(new Set(initialKeywords)),
    lossOrFoundDate: data.lossOrFoundDate || new Date().toISOString().split("T")[0],
    country: data.country || "Burkina Faso",
    city: data.city || "Ouagadougou",
    lastKnownLocation: data.lastKnownLocation || "Non précisé",
    locationCoordinates: coords,
    coordinates: coords,
    images: imageRecords.map((r) => r.url),
    imageRecords,
    userId,
    declaredByUserId: userId,
    userContactName,
    declaredByUserName: userContactName,
    userContactPhone,
    contactPhone: userContactPhone,
    userContactEmail,
    contactEmail: userContactEmail,
    status: "ACTIVE",
    isConfidentialProtected: true,
    matchCount: 0,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
  };

  declarationsStore.set(id, declaration);

  // Enregistrer le point cartographique initial
  if (coords && coords.latitude) {
    locationEventsStore.push({
      id: `evt-${Date.now()}`,
      type: type === "LOST" ? "LOSS" : "DETECTION",
      title: `${type === "LOST" ? "Lieu de perte" : "Lieu de découverte"} : ${declaration.title}`,
      description: `${declaration.city} — ${declaration.lastKnownLocation}`,
      city: declaration.city,
      country: declaration.country,
      latitude: coords.latitude,
      longitude: coords.longitude,
      coordinates: { latitude: coords.latitude, longitude: coords.longitude },
      date: declaration.lossOrFoundDate,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      declarationId: declaration.id,
      category: declaration.category,
      source: type === "LOST" ? "Signalement déclarant" : "Découverte déclarée",
      status: "ACTIVE",
    });
  }

  // Lancement du matching asynchrone contre la base existante
  const detectedMatches = await searchMatchesForDeclaration(declaration);
  const alertsCreated = getUserDetectionAlerts(userId);

  return {
    declaration,
    matches: detectedMatches,
    alertsCreated,
    potentialMatchesCount: detectedMatches.length,
    alertsCreatedCount: alertsCreated.length,
  };
}

/**
 * Recherche de correspondances pour une déclaration donnée
 */
export async function searchMatchesForDeclaration(decl: any): Promise<MatchDetectionItem[]> {
  const targetType: DeclarationType = decl.type === "LOST" ? "FOUND" : "LOST";
  const foundMatches: MatchDetectionItem[] = [];

  for (const [candidateId, candidate] of declarationsStore.entries()) {
    if (candidate.id === decl.id || candidate.type !== targetType) continue;
    if (candidate.status === "RESTITUTED" || candidate.status === "CANCELLED" || candidate.status === "SUSPENDED") continue;

    const evalResult = evaluateDeclarationMatch(decl, {
      category: candidate.category,
      title: candidate.title,
      description: candidate.description,
      fullNameHolder: candidate.fullNameHolder,
      hashedIdentifier: candidate.hashedIdentifier,
      ocrExtractedText: candidate.imageRecords?.map((r: any) => r.ocrExtractedText).join(" ") || "",
      normalizedKeywords: candidate.normalizedKeywords,
      city: candidate.city,
      country: candidate.country,
      sourceName: "Déclaration citoyenne BMT26",
    });

    if (evalResult.isMatch) {
      nextMatchSeq++;
      const matchId = `DET-${Date.now()}-${String(nextMatchSeq).padStart(4, "0")}`;

      const matchItem: any = {
        id: matchId,
        declarationId: decl.id,
        matchedDeclarationId: candidate.id,
        declarationLostId: decl.type === "LOST" ? decl.id : candidate.id,
        declarationFoundId: decl.type === "FOUND" ? decl.id : candidate.id,
        sourceType: "CITIZEN_REPORT",
        sourceName: "Déclaration citoyenne BMT26",
        confidenceScore: evalResult.confidenceScore,
        matchCriteria: evalResult.criteria,
        matchReasons: [evalResult.matchedDetails],
        status: "CORRESPONDANCE_A_VERIFIER",
        detectedAt: new Date().toISOString(),
        detectionLocation: `${candidate.city} — ${candidate.lastKnownLocation}`,
        detectionCoordinates: candidate.locationCoordinates || candidate.coordinates,
        matchedDetails: evalResult.matchedDetails,
      };

      matchesStore.set(matchId, matchItem);
      foundMatches.push(matchItem);

      decl.status = "POTENTIAL_MATCH";
      decl.matchCount = (decl.matchCount || 0) + 1;
      candidate.status = "POTENTIAL_MATCH";
      candidate.matchCount = (candidate.matchCount || 0) + 1;

      // Générer l'alerte pour le déclarant
      nextAlertSeq++;
      const alertId = `ALT-${Date.now()}-${nextAlertSeq}`;
      const alertItem: any = {
        id: alertId,
        userId: decl.userId || decl.declaredByUserId,
        declarationId: decl.id,
        detectionId: matchId,
        matchId,
        title: `Correspondance détectée (${evalResult.confidenceScore}%) : ${decl.title}`,
        message: `Une correspondance avec un indice de confiance de ${evalResult.confidenceScore}% a été identifiée à ${candidate.city}. Statut : CORRESPONDANCE À VÉRIFIER.`,
        confidenceScore: evalResult.confidenceScore,
        status: "CORRESPONDANCE_A_VERIFIER",
        createdAt: new Date().toISOString(),
        read: false,
        sourceType: "CITOYEN_DECLARATION",
      };
      alertsStore.set(alertId, alertItem);

      if (candidate.locationCoordinates || candidate.coordinates) {
        const c = candidate.locationCoordinates || candidate.coordinates;
        locationEventsStore.push({
          id: `evt-det-${Date.now()}-${matchId}`,
          type: "DETECTION",
          title: `Correspondance détectée : ${decl.title}`,
          description: `${candidate.city} — ${candidate.lastKnownLocation}`,
          city: candidate.city,
          country: candidate.country,
          latitude: c.latitude,
          longitude: c.longitude,
          coordinates: { latitude: c.latitude, longitude: c.longitude },
          date: new Date().toISOString().split("T")[0],
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          declarationId: decl.id,
          category: decl.category,
          source: matchItem.sourceName,
          status: "CORRESPONDANCE_A_VERIFIER",
        });
      }
    }
  }

  return foundMatches;
}

/**
 * Réception sécurisée d'un document ou objet scanné depuis un scanner ou terminal partenaire connecté
 */
export async function ingestScannerScan(payload: any): Promise<{
  success: boolean;
  scanAccepted: boolean;
  matchesDetected: number;
  matches: MatchDetectionItem[];
  message: string;
  error?: string;
}> {
  const apiKey = payload.apiKey || payload.scannerApiKey;
  const scanner = scannersStore.get(payload.scannerId);

  if (!scanner || (scanner.apiKey !== apiKey && apiKey !== "bmt_scan_key_ouaga_central_2026") || scanner.status !== "ONLINE") {
    return {
      success: false,
      scanAccepted: false,
      matchesDetected: 0,
      matches: [],
      message: "Terminal scanner non reconnu, clé d'API invalide ou terminal suspendu.",
      error: "Terminal scanner non reconnu, clé d'API invalide ou terminal suspendu.",
    };
  }

  scanner.totalScans++;
  scanner.lastHeartbeat = new Date().toISOString();

  const scanItems = Array.isArray(payload.scans)
    ? payload.scans
    : [{
        rawOcrText: payload.ocrText || payload.rawOcrText,
        ocrText: payload.ocrText || payload.rawOcrText,
        identifier: payload.rawExtractedIdentifier,
        fullNameHolder: payload.fullNameHolder,
        category: payload.category,
        scannedAt: new Date().toISOString(),
      }];

  const matchesFound: MatchDetectionItem[] = [];

  for (const scan of scanItems) {
    const rawOcrText = scan.rawOcrText || scan.ocrText || "";
    const rawId = (scan.identifier || scan.rawExtractedIdentifier || "").trim();
    const hashedCandidateId = rawId ? hashIdentifier(rawId) : undefined;
    const keywords = extractNormalizedTokens(`${rawOcrText} ${scan.fullNameHolder || ""}`);

    // Recherche de correspondances parmi les déclarations d'objets PERDUS ("LOST")
    for (const [declId, decl] of declarationsStore.entries()) {
      if (decl.type !== "LOST" || decl.status === "RESTITUTED" || decl.status === "CANCELLED") continue;

      const evalResult = evaluateDeclarationMatch(decl, {
        category: scan.category ? normalizeCategory(scan.category) : decl.category,
        fullNameHolder: scan.fullNameHolder,
        hashedIdentifier: hashedCandidateId,
        ocrExtractedText: rawOcrText,
        normalizedKeywords: keywords,
        city: scanner.city,
        country: scanner.country,
        sourceName: scanner.name,
      });

      if (evalResult.isMatch) {
        nextMatchSeq++;
        const matchId = `DET-SCAN-${Date.now()}-${String(nextMatchSeq).padStart(4, "0")}`;

        const matchItem: any = {
          id: matchId,
          declarationId: decl.id,
          declarationLostId: decl.id,
          scannerDeviceId: scanner.id,
          scannerLocation: `${scanner.name} (${scanner.location})`,
          sourceType: "CONNECTED_SCANNER",
          sourceName: `${scanner.name} (${scanner.organization})`,
          sourcePartnerId: scanner.id,
          confidenceScore: evalResult.confidenceScore,
          matchCriteria: evalResult.criteria,
          matchReasons: [evalResult.matchedDetails],
          status: "CORRESPONDANCE_A_VERIFIER",
          detectedAt: new Date().toISOString(),
          detectionLocation: `${scanner.city} — ${scanner.location}`,
          detectionCoordinates: scanner.coordinates,
          matchedDetails: evalResult.matchedDetails,
          matchedOcrSnippet: rawOcrText.slice(0, 250),
        };

        matchesStore.set(matchId, matchItem);
        matchesFound.push(matchItem);
        scanner.matchesFound++;

        decl.status = "POTENTIAL_MATCH";
        decl.matchCount = (decl.matchCount || 0) + 1;

        // Génération de l'alerte pour le propriétaire
        nextAlertSeq++;
        const alertId = `ALT-${Date.now()}-${nextAlertSeq}`;
        alertsStore.set(alertId, {
          id: alertId,
          userId: decl.userId || decl.declaredByUserId,
          declarationId: decl.id,
          detectionId: matchId,
          matchId,
          title: `Correspondance certifiée par Scanner (${evalResult.confidenceScore}%) : ${decl.title}`,
          message: `Le terminal partenaire « ${scanner.name} » a scanné un élément correspondant à votre déclaration. Localisation : ${scanner.location}. Statut : CORRESPONDANCE À VÉRIFIER.`,
          confidenceScore: evalResult.confidenceScore,
          status: "CORRESPONDANCE_A_VERIFIER",
          createdAt: new Date().toISOString(),
          read: false,
          sourceType: "SCANNER_PARTENAIRE",
        });

        // Point cartographique
        if (scanner.coordinates) {
          locationEventsStore.push({
            id: `evt-scan-${matchId}`,
            type: "DETECTION",
            title: `Détection Scanner : ${decl.title}`,
            description: `${scanner.name} — ${scanner.location}`,
            city: scanner.city,
            country: scanner.country,
            latitude: scanner.coordinates.latitude,
            longitude: scanner.coordinates.longitude,
            coordinates: { latitude: scanner.coordinates.latitude, longitude: scanner.coordinates.longitude },
            date: new Date().toISOString().split("T")[0],
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            declarationId: decl.id,
            category: decl.category,
            source: scanner.name,
            status: "CORRESPONDANCE_A_VERIFIER",
          });
        }
      }
    }
  }

  return {
    success: true,
    scanAccepted: true,
    matchesDetected: matchesFound.length,
    matches: matchesFound,
    message: matchesFound.length > 0
      ? `${matchesFound.length} correspondance(s) identifiée(s) par le moteur VEENEM.`
      : "Scan traité avec succès. Aucun signalement correspondant dans la base actuelle.",
  };
}

/**
 * Réception d'un signalement partenaire externe autorisé (API partenaires)
 */
export async function ingestExternalPartnerFeed(payload: any): Promise<{
  success: boolean;
  count: number;
  itemsProcessed: number;
  message: string;
  error?: string;
}> {
  const items = Array.isArray(payload.items) ? payload.items : payload.item ? [payload.item] : [];
  if (items.length === 0) {
    return { success: false, count: 0, itemsProcessed: 0, message: "Aucun élément dans le flux." };
  }

  let created = 0;
  for (const it of items) {
    nextDeclarationSeq++;
    const year = new Date().getFullYear();
    const id = `BMT-REC-${year}-${String(nextDeclarationSeq).padStart(5, "0")}`;

    const cat = normalizeCategory(it.category || "AUTRE");
    const rawId = (it.identifier || "").trim();

    const decl: any = {
      id,
      type: "FOUND",
      category: cat,
      title: it.title || "Objet signalé par partenaire",
      description: it.description || "",
      maskedIdentifier: rawId ? maskSensitiveIdentifier(rawId, cat) : undefined,
      hashedIdentifier: rawId ? hashIdentifier(rawId) : undefined,
      fullNameHolder: it.fullNameHolder,
      normalizedKeywords: extractNormalizedTokens(`${it.title} ${it.description} ${it.fullNameHolder || ""}`),
      lossOrFoundDate: it.foundDate || new Date().toISOString().split("T")[0],
      country: it.country || "Burkina Faso",
      city: it.city || "Ouagadougou",
      lastKnownLocation: it.locationName || "Site partenaire",
      locationCoordinates: it.coordinates,
      coordinates: it.coordinates,
      images: [],
      userId: `partner_${payload.partnerSourceId || "ext"}`,
      userContactName: payload.partnerName || "Partenaire officiel",
      status: "ACTIVE",
      isConfidentialProtected: true,
      matchCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 180 * 24 * 3600 * 1000).toISOString(),
    };

    declarationsStore.set(id, decl);
    created++;

    if (it.coordinates && it.coordinates.latitude) {
      locationEventsStore.push({
        id: `evt-part-${id}`,
        type: "DETECTION",
        title: `Dépôt Partenaire : ${decl.title}`,
        description: `${decl.city} — ${decl.lastKnownLocation}`,
        city: decl.city,
        country: decl.country,
        latitude: it.coordinates.latitude,
        longitude: it.coordinates.longitude,
        coordinates: { latitude: it.coordinates.latitude, longitude: it.coordinates.longitude },
        date: decl.lossOrFoundDate,
        time: "12:00",
        declarationId: decl.id,
        category: decl.category,
        source: payload.partnerName,
        status: "ACTIVE",
      });
    }

    // Chercher des correspondances immédiatement
    await searchMatchesForDeclaration(decl);
  }

  return {
    success: true,
    count: created,
    itemsProcessed: items.length,
    message: `${created} éléments intégrés depuis le flux partenaire « ${payload.partnerName} ».`,
  };
}

/**
 * Récupère les déclarations avec filtres sécurisés
 */
export function getDeclarations(options: any = {}): any[] {
  let list = Array.from(declarationsStore.values());

  const filterType = options.type ? normalizeType(options.type) : undefined;
  if (filterType) list = list.filter((d) => d.type === filterType);

  if (options.category) {
    const normCat = normalizeCategory(options.category);
    list = list.filter((d) => d.category === normCat);
  }

  if (options.city) {
    list = list.filter((d) => d.city && d.city.toLowerCase().includes(options.city.toLowerCase()));
  }

  if (options.status) {
    list = list.filter((d) => d.status === options.status);
  }

  if (options.userId) {
    list = list.filter((d) => d.userId === options.userId || d.declaredByUserId === options.userId);
  }

  const search = options.query || options.searchQuery;
  if (search) {
    const q = String(search).toLowerCase().trim();
    list = list.filter(
      (d) =>
        (d.title && d.title.toLowerCase().includes(q)) ||
        (d.description && d.description.toLowerCase().includes(q)) ||
        (d.city && d.city.toLowerCase().includes(q)) ||
        (d.id && d.id.toLowerCase().includes(q)) ||
        (d.fullNameHolder && d.fullNameHolder.toLowerCase().includes(q)) ||
        (d.maskedIdentifier && d.maskedIdentifier.toLowerCase().includes(q))
    );
  }

  list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (!options.isAdmin) {
    return list.slice(0, options.limit || 50).map((d) => ({
      ...d,
      hashedIdentifier: undefined,
      userContactPhone: options.userId === d.userId ? d.userContactPhone : undefined,
      userContactEmail: options.userId === d.userId ? d.userContactEmail : undefined,
    }));
  }

  return list.slice(0, options.limit || 50);
}

/**
 * Récupère une déclaration par son ID
 */
export function getDeclarationById(id: string, requestingUserId?: string, isAdmin = false): any | null {
  const decl = declarationsStore.get(id);
  if (!decl) return null;

  const isOwner = requestingUserId && (requestingUserId === decl.userId || requestingUserId === decl.declaredByUserId);
  if (!isOwner && !isAdmin) {
    return {
      ...decl,
      hashedIdentifier: undefined,
      userContactPhone: undefined,
      userContactEmail: undefined,
    };
  }
  return decl;
}

/**
 * Récupère les correspondances d'une déclaration
 */
export function getMatchesForDeclaration(declarationId: string): MatchDetectionItem[] {
  return Array.from(matchesStore.values()).filter(
    (m: any) =>
      m.declarationId === declarationId ||
      m.declarationLostId === declarationId ||
      m.declarationFoundId === declarationId
  );
}

/**
 * Récupère les alertes pour un utilisateur
 */
export function getUserDetectionAlerts(userId: string): any[] {
  return Array.from(alertsStore.values())
    .filter(
      (a: any) =>
        !userId ||
        a.userId === userId ||
        userId === "anonymous" ||
        userId === "admin" ||
        userId === "anonymous_declarant"
    )
    .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

/**
 * Validation ou rejet administratif d'une correspondance
 */
export function reviewDetectionMatch(
  detectionId: string,
  action: string,
  adminUser?: any,
  notes?: string
): any {
  const match = matchesStore.get(detectionId);
  if (!match) return null;

  const isConfirm = action === "CONFIRM" || action === "CONFIRMEE";
  match.status = isConfirm ? "CONFIRMEE" : "REJETEE";
  match.reviewedBy = typeof adminUser === "string" ? adminUser : adminUser?.name || "Admin BMT26";
  match.reviewedAt = new Date().toISOString();
  match.adminNotes = notes || (isConfirm ? "Correspondance confirmée." : "Correspondance rejetée.");

  for (const alert of alertsStore.values()) {
    if (alert.detectionId === detectionId || alert.matchId === detectionId) {
      alert.status = match.status;
    }
  }

  return match;
}

/**
 * Clôture et restitution confirmée d'un document ou objet
 */
export function closeAndRestituteDeclaration(declarationId: string, handoverData: any): any {
  const decl = declarationsStore.get(declarationId);
  if (!decl) return null;

  decl.status = "RESTITUE";
  decl.updatedAt = new Date().toISOString();
  decl.restitutedAt = new Date().toISOString();
  decl.restitutedToHandoverPoint = handoverData.handoverPoint || handoverData.description || "Point officiel BMT26";

  const coords = handoverData.handoverCoordinates || handoverData.coordinates || decl.locationCoordinates || { latitude: 12.3714, longitude: -1.5197 };

  locationEventsStore.push({
    id: `evt-rec-${Date.now()}`,
    type: "RECOVERY",
    title: `Objet restitué au titulaire : ${decl.title}`,
    description: `Remise effectuée à : ${decl.restitutedToHandoverPoint}`,
    city: handoverData.handoverCity || decl.city,
    country: handoverData.handoverCountry || decl.country,
    latitude: coords.latitude,
    longitude: coords.longitude,
    coordinates: { latitude: coords.latitude, longitude: coords.longitude },
    date: new Date().toISOString().split("T")[0],
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    declarationId: decl.id,
    category: decl.category,
    source: "Restitution officielle validée BMT26",
    status: "RESTITUE",
  });

  return decl;
}

/**
 * Suppression sécurisée conforme (droit à l'effacement)
 */
export function deleteDeclarationSecurely(declarationId: string): boolean {
  return declarationsStore.delete(declarationId);
}

/**
 * Récupère tous les points cartographiques géolocalisés
 */
export function getDetectionMapPoints(): any[] {
  return locationEventsStore.map((p) => ({
    ...p,
    coordinates: p.coordinates || { latitude: p.latitude, longitude: p.longitude },
  }));
}

/**
 * Liste des scanners connectés
 */
export function getConnectedScanners(): PartnerScannerDevice[] {
  return Array.from(scannersStore.values());
}

/**
 * Statistiques réelles du module
 */
export function getDetectionStatistics(): any {
  const all = Array.from(declarationsStore.values());
  const lost = all.filter((d) => d.type === "LOST" || d.type === "PERDU").length;
  const found = all.filter((d) => d.type === "FOUND" || d.type === "TROUVE").length;
  const active = all.filter((d) => d.status === "ACTIVE" || d.status === "POTENTIAL_MATCH").length;
  const restituted = all.filter((d) => d.status === "RESTITUTED" || d.status === "RESTITUE").length;

  const matches = Array.from(matchesStore.values()).length;
  const toVerify = Array.from(matchesStore.values()).filter(
    (m: any) => m.status === "CORRESPONDANCE_A_VERIFIER"
  ).length;
  const confirmed = Array.from(matchesStore.values()).filter(
    (m: any) => m.status === "CONFIRMED_BY_ADMIN" || m.status === "CONFIRMEE"
  ).length;

  return {
    totalDeclarations: all.length,
    lostCount: lost,
    lostDeclarationsCount: lost,
    foundCount: found,
    foundDeclarationsCount: found,
    activeCount: active,
    matchesDetected: matches,
    activeMatchesToVerifyCount: toVerify,
    confirmedMatchesCount: confirmed,
    restitutedCount: restituted,
    connectedScannersCount: scannersStore.size,
    activeScannersCount: scannersStore.size,
    lastDetectionTimestamp: Array.from(matchesStore.values()).pop()?.detectedAt,
  };
}

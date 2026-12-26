/**
 * SUITE DE TESTS END-TO-END : VEENEM RECHERCHE, DÉTECTION & ALERTES AUTOMATIQUES
 * Validation complète de tous les composants :
 * - Création de déclaration avec ID certifié BMT-REC-2026-XXXXX
 * - Chiffrement SHA-256 & Masquage de sécurité des numéros sensibles
 * - Ingestion et authentification des scanners connectés
 * - Moteur de correspondance (score 0-100%) & Alertes « CORRESPONDANCE À VÉRIFIER »
 * - Points cartographiques géolocalisés
 * - Flux partenaires externes
 * - Décision administrative et consignation de restitution
 */

import {
  createDeclaration,
  ingestScannerScan,
  ingestExternalPartnerFeed,
  getDeclarations,
  getDeclarationById,
  getMatchesForDeclaration,
  getUserDetectionAlerts,
  reviewDetectionMatch,
  closeAndRestituteDeclaration,
  getDetectionMapPoints,
  getConnectedScanners,
  getDetectionStatistics,
} from "../server/detectionService.ts";
import {
  maskSensitiveIdentifier,
  hashIdentifier,
  evaluateDeclarationMatch,
} from "../server/detectionEngine.ts";

async function runAllTests() {
  console.log("================================================================");
  console.log("🧪 DÉBUT DES TESTS DE VALIDATION : VEENEM RECHERCHE & ALERTES");
  console.log("================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName} ${detail ? `-> ${detail}` : ""}`);
      failed++;
    }
  }

  // -------------------------------------------------------------
  // TEST 1 & 2 : Hachage Zero-Knowledge et Masquage de sécurité
  // -------------------------------------------------------------
  console.log("--- TEST 1 & 2 : SÉCURITÉ, CHIFFREMENT SHA-256 ET MASQUAGE ---");
  const rawPassport = "B12984562";
  const maskedPassport = maskSensitiveIdentifier(rawPassport, "CNIB_PASSEPORT");
  const hashedPassport = hashIdentifier(rawPassport);

  assert(
    maskedPassport.startsWith("B1") && maskedPassport.endsWith("62") && maskedPassport.includes("***"),
    "Masquage du passeport préserve la confidentialité",
    `Reçu: ${maskedPassport}`
  );

  assert(
    hashedPassport.length === 64,
    "Hachage cryptographique SHA-256 valide (64 hex)",
    `Reçu: ${hashedPassport}`
  );

  const rawCreditCard = "4111 2222 3333 4589";
  const maskedCard = maskSensitiveIdentifier(rawCreditCard, "CARTE_BANCAIRE");
  assert(
    maskedCard === "**** **** **** 4589",
    "Masquage strict de carte bancaire sans CVV",
    `Reçu: ${maskedCard}`
  );

  // -------------------------------------------------------------
  // TEST 3 : Création d'une déclaration PERDU
  // -------------------------------------------------------------
  console.log("\n--- TEST 3 : CRÉATION DE DÉCLARATION PERTE (PASSEPORT BURKINABÈ) ---");
  const declLostRes = await createDeclaration({
    type: "PERDU",
    category: "CNIB_PASSPORT",
    title: "Passeport diplomatique ou ordinaire égaré",
    description: "Passeport vert burkinabè perdu dans un taxi entre Ouaga Inter et le Grand Marché",
    lossOrFoundDate: "2026-11-06",
    lastKnownLocation: "Gare de Ouagarinter",
    city: "Ouagadougou",
    country: "Burkina Faso",
    coordinates: { latitude: 12.3556, longitude: -1.5244 },
    sensitiveIdentifier: rawPassport,
    holderName: "ZONGO BOUKARY",
    contactEmail: "citoyen.zongo@example.com",
    declaredByUserId: "user_zongo_01",
    declaredByUserName: "Boukary Zongo",
  });

  const lostItem = declLostRes.declaration;
  assert(
    lostItem.id.startsWith("BMT-REC-2026-"),
    "Numérotation officielle certifiée BMT-REC-2026-XXXXX",
    `ID généré: ${lostItem.id}`
  );
  assert(
    lostItem.maskedIdentifier === maskedPassport,
    "L'identifiant stocké est masqué pour l'affichage",
    `Reçu: ${lostItem.maskedIdentifier}`
  );
  assert(
    lostItem.hashedIdentifier === hashedPassport,
    "L'empreinte SHA-256 est correctement stockée",
    `Reçu: ${lostItem.hashedIdentifier}`
  );

  // -------------------------------------------------------------
  // TEST 4 : Ingestion Scan d'un Terminal / Scanner Connecté
  // -------------------------------------------------------------
  console.log("\n--- TEST 4 : INGESTION SCAN BORNE / SCANNER PARTENAIRE CONNECTÉ ---");
  const scanResult = await ingestScannerScan({
    scannerId: "SCAN-BF-OUAGA-01",
    apiKey: "bmt_scan_key_ouaga_central_2026",
    scans: [
      {
        rawOcrText: `RÉPUBLIQUE DU BURKINA FASO PASSEPORT ORDINAIRE N° ${rawPassport} NOM: ZONGO PRENOM: BOUKARY NATIONALITE BURKINABE`,
        metadataNotes: "Document déposé au guichet objets trouvés du Commissariat",
        scannedAt: new Date().toISOString(),
      },
    ],
  });

  assert(
    scanResult.success === true,
    "Authentification et acceptation du scan par la borne partenaire",
    scanResult.error
  );
  assert(
    scanResult.matchesDetected >= 1,
    "Détection automatique d'une correspondance avec l'objet perdu",
    `Matches: ${scanResult.matchesDetected}`
  );

  // -------------------------------------------------------------
  // TEST 5 : Vérification de l'alerte « CORRESPONDANCE À VÉRIFIER »
  // -------------------------------------------------------------
  console.log("\n--- TEST 5 : STATUT IMPÉRATIF « CORRESPONDANCE À VÉRIFIER » & SCORE ---");
  const userAlerts = getUserDetectionAlerts("user_zongo_01");
  assert(
    userAlerts.length >= 1,
    "Alerte transmise au compte du citoyen propriétaire",
    `Alertes trouvées: ${userAlerts.length}`
  );

  const firstAlert = userAlerts[0];
  assert(
    firstAlert.status === "CORRESPONDANCE_A_VERIFIER",
    "Statut de l'alerte conforme à la règle d'or: 'CORRESPONDANCE_A_VERIFIER'",
    `Statut: ${firstAlert.status}`
  );
  assert(
    firstAlert.confidenceScore >= 80,
    "Score de confiance élevé grâce au hachage exact et tokens OCR",
    `Score: ${firstAlert.confidenceScore}%`
  );

  // -------------------------------------------------------------
  // TEST 6 : Points Géographiques pour la Carte
  // -------------------------------------------------------------
  console.log("\n--- TEST 6 : CARTOGRAPHIE GÉOLOCALISÉE (POINTS PERTE & SCANNER) ---");
  const mapPoints = getDetectionMapPoints();
  const lossPoints = mapPoints.filter((p) => p.type === "LOSS");
  const detectionPoints = mapPoints.filter((p) => p.type === "DETECTION");

  assert(
    lossPoints.length >= 1,
    "Point de perte géolocalisé présent sur la carte",
    `Nombre: ${lossPoints.length}`
  );
  assert(
    detectionPoints.length >= 1,
    "Point radar de détection présent sur la carte",
    `Nombre: ${detectionPoints.length}`
  );

  // -------------------------------------------------------------
  // TEST 7 : Ingestion de Flux Partenaire Externe
  // -------------------------------------------------------------
  console.log("\n--- TEST 7 : INGESTION DE FLUX EXTERNE PARTENAIRE (UNIVERSITÉ) ---");
  const partnerResult = await ingestExternalPartnerFeed({
    partnerName: "Direction de la Scolarité Université Joseph Ki-Zerbo",
    partnerSourceId: "UNIV-JKZ-2026",
    apiKey: "bmt_partner_key_univ_2026",
    feedType: "FOUND_ITEMS_FEED",
    items: [
      {
        externalRefId: "EXT-DIPLOME-4821",
        category: "DIPLOME_ADMIN",
        title: "Attestation de Licence en Sciences Économiques",
        description: "Diplôme original retrouvé en salle d'examen B2",
        holderName: "KABORE AICHA",
        identifier: "LIC-2025-0982",
        city: "Ouagadougou",
        country: "Burkina Faso",
        locationName: "Amphi A - Scolarité Centrale",
        coordinates: { latitude: 12.3791, longitude: -1.5025 },
      },
    ],
  });

  assert(
    partnerResult.success === true,
    "Ingestion du flux partenaire externe validée avec succès",
    partnerResult.error
  );

  // -------------------------------------------------------------
  // TEST 8 : Décision administrative et Modération de correspondance
  // -------------------------------------------------------------
  console.log("\n--- TEST 8 : SUPERVISION ADMINISTRATIVE & VALIDATION ---");
  const matches = getMatchesForDeclaration(lostItem.id);
  assert(matches.length >= 1, "Correspondance retrouvée pour le dossier de perte");

  const matchToReview = matches[0];
  const reviewedMatch = reviewDetectionMatch(
    matchToReview.id,
    "CONFIRMEE",
    "alasslcrking@gmail.com",
    "Correspondance confirmée suite à vérification de la pièce par le commissariat"
  );

  assert(
    reviewedMatch?.status === "CONFIRMEE",
    "Correspondance administrativement confirmée",
    `Statut: ${reviewedMatch?.status}`
  );

  // -------------------------------------------------------------
  // TEST 9 : Restitution Officielle et Archivage
  // -------------------------------------------------------------
  console.log("\n--- TEST 9 : RESTITUTION OFFICIELLE & CRÉATION DU POINT VERT ---");
  const restResult = closeAndRestituteDeclaration(lostItem.id, {
    handoverPoint: "Poste de Police Commissariat Central de Ouagadougou",
    handoverCity: "Ouagadougou",
    handoverCountry: "Burkina Faso",
    handoverCoordinates: { latitude: 12.3714, longitude: -1.5197 },
    recipientProofNotes: "Passeport remis en main propre à M. Zongo Boukary avec présentation de la CNIB originale",
    adminNotes: "Dossier clos avec succès",
  });

  assert(
    restResult?.status === "RESTITUE",
    "Déclaration marquée avec le statut 'RESTITUE'",
    `Statut: ${restResult?.status}`
  );

  const updatedMapPoints = getDetectionMapPoints();
  const recoveryPoints = updatedMapPoints.filter((p) => p.type === "RECOVERY" && p.declarationId === lostItem.id);
  assert(
    recoveryPoints.length >= 1,
    "Point vert officiel de restitution consigné sur la carte radar",
    `Points de restitution trouvés: ${recoveryPoints.length}`
  );

  // -------------------------------------------------------------
  // TEST 10 : Statistiques Globales en Temps Réel
  // -------------------------------------------------------------
  console.log("\n--- TEST 10 : STATISTIQUES GLOBALES EN TEMPS RÉEL ---");
  const stats = getDetectionStatistics();
  assert(
    stats.totalDeclarations >= 2,
    "Statistiques: Déclarations totales comptabilisées",
    `Total: ${stats.totalDeclarations}`
  );
  assert(
    stats.activeScannersCount >= 3,
    "Statistiques: Scanners partenaires en ligne",
    `Scanners: ${stats.activeScannersCount}`
  );
  assert(
    stats.restitutedCount >= 1,
    "Statistiques: Nombre d'objets restitués avec succès mis à jour",
    `Restitués: ${stats.restitutedCount}`
  );

  // -------------------------------------------------------------
  // BILAN FINAL
  // -------------------------------------------------------------
  console.log("\n================================================================");
  console.log(`📊 BILAN DES TESTS : ${passed} RÉUSSIS / ${failed} ÉCHECS`);
  console.log("================================================================");

  if (failed === 0) {
    console.log("🎉 TOUS LES TESTS SONT AU VERT ! LE MODULE EST VALIDÉ POUR PRODUCTION.");
  } else {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Erreur fatale d'exécution de la suite de tests:", err);
  process.exit(1);
});

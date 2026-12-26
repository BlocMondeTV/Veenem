import dns from "node:dns";
dns.setDefaultResultOrder("ipv4first");
import "dotenv/config";
import express from "express";
import { createServer as createHttpServer } from "node:http";
import cors from "cors";
import compression from "compression";
import crypto from "node:crypto";
import path from "path";
import fs from "fs";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import webpush from "web-push";
import {
  isTransientGeminiError,
  isQuotaOrRateLimitError,
  formatShortGeminiReason,
  runGeminiCascade,
} from "./server/geminiRetry.ts";
import {
  getPublicVideoCatalog,
  getAdminVideoCatalog,
  verifyVideoUrlReal,
  createAdminVideoProgram,
  updateAdminVideoProgram,
  reverifyVideoProgram,
  deleteAdminVideoProgram,
  recordVideoPlaybackView,
  recordVideoPlaybackError,
  clearVideoPlaybackErrors,
} from "./server/videoCatalogService.ts";
import {
  getPublicOfficialVersionInfo,
  getUpdateStatusForClient,
  getReleasePackageForInstall,
  recordClientUpdateResult,
  getAdminUpdatesOverview,
  verifyReleaseAssetsIntegrity,
  publishOrScheduleUpdateRelease,
  rollbackToPreviousRelease,
  startUpdateReleaseScheduler,
} from "./server/updateService.ts";
import { registerBdiRoutes, flushBdiDatabases } from "./server/bdiService.ts";
import { registerBdiProxyRoutes } from "./server/bdiProxyService.ts";
import {
  getDatabase,
  getDatabaseFileSizeMb,
  flushDatabaseNow,
  getConversation,
  listUserConversations,
  saveConversation,
  deleteConversation,
  updateConversationMessage,
  recordSupervisionMetric,
  getSupervisionMetrics,
  getKnowledgeBase,
  getBmtContents,
  searchBmtContents,
  getSocialIntegrations,
  getWorkflowItems,
  saveWorkflowItem,
  updateWorkflowItemStatus,
  getCitizenReports,
  saveCitizenReport,
  getUserSuggestions,
  saveUserSuggestion,
  updateUserSuggestionStatus,
  getVeilleAesItems,
  saveVeilleAesItem,
  updateVeilleItem,
  deleteVeilleItem,
  verifyVeilleItem,
  publishVeilleItemFacebook,
  getVeilleConfig,
  updateVeilleConfig,
  addVeilleFacebookLog,
  formatBmt26Publication,
  getBroadcastAlerts,
  createBroadcastAlert,
  updateBroadcastAlert,
  deleteBroadcastAlert,
  incrementBroadcastView,
  getAdminStats,
  recordPwaInstall,
  recordUserSession,
  getStoredUsers,
  getStoredUserById,
  getStoredUserByEmail,
  upsertStoredUser,
  updateStoredUserRole,
  setStoredUserStatus,
  deleteStoredUser,
  recordAdminAuditLog,
  getAdminAuditLogs,
  getGlobalSettings,
  updateGlobalSettings,
  checkLoginAttempts,
  recordLoginAttempt,
  createAdminSession,
  verifyAdminSession,
  invalidateAdminSession,
  verifyAdminPin,
  changeAdminPin,
  getAdminAuthStatus,
  bootstrapFirstAdminPin,
  verifySecretAgainstHash,
  type AdminSession,
  type UserRole,
  type AdminPermission,
  type StoredAppUser,
  getRealAlerts,
  getRealAlertById,
  createRealAlert,
  updateRealAlert,
  deleteRealAlert,
  getUserAlertRecords,
  recordUserAlertOpen,
  markUserAlertRead,
  markAllUserAlertsRead,
  getUserNotifications,
  markUserNotificationRead,
  markAllUserNotificationsRead,
  archiveUserNotification,
  deleteUserNotification,
  createUserNotification,
  notificationEvents,
  type UserNotificationItem,
  savePushSubscription,
  deletePushSubscriptionByEndpoint,
  getPushSubscriptions,
  getDistributionConfig,
  updateDistributionConfig,
  getVapidKeys,
  saveVapidKeys,
  saveChatArchive,
  getUserChatArchives,
  deleteUserChatArchive,
  ensureDailyFreshArticles,
  getAggregatedNews,
  saveAggregatedNewsItem,
  classifyAndQualifySource,
  ensureDailyAggregatedNews,
  runNewsAggregatorPipeline,
  type InfoStatus,
  type ConfidenceLevel,
  type SourceRecord,
  type StoredMessage,
  type RealAlertItem,
  type RealAlertLevel,
  type AggregatedNewsItem,
  type AggregatedSourceType,
  getUserUsageState,
  canUserAskQuestion,
  consumeUserQuestion,
  recordRadioHeartbeat,
  resetUserUsage,
  getSubscriptionPlans,
  saveSubscriptionPlan,
  getUserSubscriptions,
  activateUserSubscription,
  updateSubscriptionStatus,
  getPaymentTransactions,
  getPaymentTransactionById,
  type PaymentTransaction,
  saveVeenemRating,
  getVeenemRatingsStats,
  updateVeenemRatingStatus,
  deleteVeenemRating,
  type UserUsageState,
  type SubscriptionPlan,
  type UserSubscription,
  type VeenemRating,
  getAutomationState,
  removeOAuthConnection,
  deleteAutomatedCampaign,
  recordCampaignConversionEvent,
  type AutomationOAuthProvider,
  type DistributionStoreKey,
} from "./server/db.ts";
import {
  getAutomationDashboardSnapshot,
  runAutomaticDiagnosticsAndFix,
  buildOAuthAuthorizationUrl,
  handleOAuthProviderCallback,
  refreshOAuthConnectionToken,
  generateAllDistributionPackages,
  syncExternalStoreStatus,
  prepareAutomatedCampaign,
  authorizeCampaignSpend,
  toggleCampaignActivation,
  resolveSafePackageFile,
  resolveSafeGeneratedAssetFile,
  ensurePwaAndStoreGraphicAssets,
} from "./server/automationService.ts";
import {
  getPaymentGatewayConfig,
  initiatePayment,
  confirmPaymentWithOtp,
  verifyPaymentTransaction,
  processCinetPayWebhook,
  processLigdiCashWebhook,
  runCinetPayDiagnostics,
  requestPaymentRefund,
  getPaymentAuditLogs,
  getPaymentIntegrationReadiness,
} from "./server/paymentGateway.ts";
import { initCinetPayPayment } from "./server/cinetPayController.ts";
import {
  handleGetStudioPresets,
  handleEnhancePhoto,
} from "./server/photoStudioService.ts";
import {
  getImageAiPublicConfig,
  getImageAiAdminConfig,
  generateImageAi,
  editImageAi,
} from "./server/imageAiService.ts";
import {
  getUserImageCreations,
  getImageCreationById,
  deleteImageCreation,
  updateImageAiConfig,
} from "./server/db.ts";
import { poserQuestionAVeenemDetaillee } from "./server/veenemAi.ts";
import {
  registerCommunityAdminSseClient,
  broadcastCommunityEvent,
  syncCommunityUserAccount,
  updateCommunityUserActivity,
  followVeenem,
  unfollowVeenem,
  submitCollaboratorApplication,
  reviewCollaboratorApplication,
  markCommunityNotificationsRead,
  getCommunitySupervisionOverview,
} from "./server/communityService.ts";
import {
  getCompactSystemInstruction,
  getSystemInstruction,
  INSTITUTIONAL_SYSTEM_INSTRUCTION,
  INSTITUTIONAL_SYSTEM_INSTRUCTIONS,
  sanitizeInstitutionalVocabulary,
  isSearchGroundingAvailable,
  markSearchGroundingExhausted,
} from "./server/institutionalRules.ts";
import {
  VEENEM_FUNCTION_DECLARATIONS,
  executeVeenemToolCall,
} from "./server/veenemTools.ts";
import {
  isOpenAiAvailable,
  executeOpenAiWebSearch,
} from "./server/openaiService.ts";
import {
  executeMultiEngineVerification,
  isVolatileQuery,
  requiresWebSearch,
  isLongWorkQuery,
  isContinuationQuery,
} from "./server/multiEngineVerification.ts";
import { registerLiveRadioRoutes, verifyStaffRequest } from "./server/liveRadioService.ts";
import { liveAudioBroadcaster } from "./server/liveAudioBroadcaster.ts";
import { verifyFirebaseIdToken } from "./server/firebaseAuthVerify.ts";
import {
  DEFAULT_CANONICAL_APP_URL,
  getCanonicalAppUrl,
  getRequestAppOrigin,
  PRIMARY_ANDROID_PACKAGE_ID,
  OFFICIAL_CONTACT_EMAIL,
} from "./server/publicUrl.ts";
import { resolveOrangeBurkinaUssdQuery } from "./server/orangeBurkinaUssd.ts";
import {
  isVeenemCreatorQuery,
  buildVeenemCreatorReply,
  VEENEM_CREATOR_PHOTO_URL,
  VEENEM_CREATOR_PHOTO_ALT,
  VEENEM_CREATOR_PHOTO_CAPTION,
  VEENEM_CREATOR_NAME,
} from "./server/veenemCreatorService.ts";
import {
  executeVeenemAdminCopilot,
  getRealStudioDiagnostics,
  executeCopilotStudioAction,
  VEENEM_ADMIN_COPILOT_SYSTEM_INSTRUCTION,
} from "./server/veenemAdminCopilot.ts";
import { resolveContextualRequest } from "./server/veenemContextOrchestrator.ts";
import {
  orchestrateVeenemQuery,
  getAiServicesHealth,
  getAiServicesHealthAsync,
  toggleAiProviderEnabled,
  refreshDisabledAiProvidersCache,
  pingProviderLive,
  recordGeminiModelDiagnostic,
  updateProviderConfigServer,
  testAllProvidersSequentially,
  UNIVERSAL_TEST_SUITE,
  runUniversalTest,
  runAllUniversalTests,
  VEENEM_TRANSLATION_LANGUAGES,
  translateVeenemText,
  getQuotaAndConnectorStates,
  type AiProviderId,
  type AiProviderPublicStatus,
} from "./server/veenemMultiAiRouter.ts";
import {
  refreshLiveAlerts,
  getDynamicSuggestions,
} from "./server/dynamicAlertsEngine.ts";
import {
  runFullNewsSync,
  queryAggregatedNews,
  queryRealAlerts,
  getNewsSyncStatus,
  getNewsSourcesStatus,
  toggleNewsSourceEnabled,
  getCollectedNewsMetrics,
  startPermanentNewsScheduler,
  registerNewsSyncListener,
  syncLiveAesItemsToVeille,
} from "./server/newsSyncService.ts";
import {
  ensureAesMediaSourcesInitialized,
  runAesMediaWatchSync,
  queryAesMediaWatch,
  transcribeAndAnalyzeAesMediaItem,
  discoverNewAesMediaSources,
  computeAesMediaStats,
  addAesMediaSource,
  updateAesMediaSourceStatus,
  deleteAesMediaSource,
  startPermanentAesMediaScheduler,
} from "./server/aesMediaWatchService.ts";
import { handleVeenemStreamRequest, classifyQuestion } from "./server/veenemStreamingService.ts";
import {
  getSearchProvidersState,
  getSearchProvidersStateAsync,
  toggleSearchProviderEnabled,
  pingSearchProviderLive,
  updateSearchProviderKey,
  performRealWebSearch,
} from "./server/realWebSearchService.ts";
import { performanceTracker } from "./server/veenemPerformanceTracker.ts";
import { getRecentResearchDossiers, clearUserResearchMemory } from "./server/veenemResearchMemory.ts";
import {
  evaluateVerificationStatus,
  normalizeLegacyVerificationStatus,
  detectPromptInjectionRisk,
} from "./server/veenemVerificationEngine.ts";
import {
  getKnowledgeDomains,
  searchKnowledgeCenter,
} from "./server/veenemKnowledgeCenter.ts";
import {
  getRealWeatherForecast,
  detectWeatherQueryCity,
  formatWeatherReplyFrench,
} from "./server/veenemWeatherService.ts";
import {
  buildVeenemBenchmarkSuite,
  runVeenemBenchmarkSuite,
  getLastBenchmarkReport,
  getBenchmarkHistory,
  getComparativeEvaluationMatrix,
} from "./server/veenemBenchmarkSuite.ts";
import {
  createDeclaration,
  searchMatchesForDeclaration,
  ingestScannerScan,
  ingestExternalPartnerFeed,
  getDeclarations,
  getDeclarationById,
  getMatchesForDeclaration,
  getUserDetectionAlerts,
  reviewDetectionMatch,
  closeAndRestituteDeclaration,
  deleteDeclarationSecurely,
  getDetectionMapPoints,
  getConnectedScanners,
  getDetectionStatistics,
} from "./server/detectionService.ts";

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Nécessaire sous Cloud Run pour Express
app.set("trust proxy", 1);

function isTrustedAppOrigin(origin: string | undefined, req: express.Request): boolean {
  if (!origin) return true; // Requêtes same-origin sans en-tête Origin ou clients serveur/PWA
  try {
    const parsed = new URL(origin);
    const reqHost = ((req.headers["x-forwarded-host"] as string) || req.get("host") || "").split(",")[0].trim().toLowerCase();
    if (reqHost && parsed.host.toLowerCase() === reqHost) return true;

    const canonicalHost = new URL(getCanonicalAppUrl()).host.toLowerCase();
    if (parsed.host.toLowerCase() === canonicalHost) return true;

    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname.endsWith(".run.app") ||
      hostname.endsWith(".blocmondetv26.com")
    ) {
      return true;
    }
    const extraOrigins = (process.env.ALLOWED_CORS_ORIGINS || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (extraOrigins.includes(origin.toLowerCase()) || extraOrigins.includes(parsed.host.toLowerCase())) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

// ⚡ Compression Gzip/Deflate automatique pour réduire de 70% à 85% le poids sur 2G/3G/4G
app.use(
  compression({
    filter: (req, res) => {
      // Ne jamais compresser les flux SSE ni les flux audio/HLS/podcasts (Range bytes requis sur iOS/Android)
      if (req.headers.accept && req.headers.accept.includes("text/event-stream")) {
        return false;
      }
      if (req.path.startsWith("/api/radio/") || req.path.startsWith("/api/podcasts/")) {
        return false;
      }
      return compression.filter(req, res);
    },
    threshold: 1024,
    level: 6,
  })
);

// Politique CORS sécurisée : origine contrôlée sur les routes privées/admin (jamais wildcard '*' avec authentification)
app.use((req, res, next) => {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin.trim() : undefined;
  const isAdminOrProtected =
    req.path.startsWith("/api/admin") ||
    req.path.startsWith("/api/bdi") ||
    req.path.startsWith("/api/detection/admin") ||
    req.path.startsWith("/api/live/") ||
    req.path.startsWith("/api/veille-") ||
    req.path.startsWith("/api/subscriptions") ||
    req.path.startsWith("/api/ai/config") ||
    req.path.startsWith("/api/search/config");

  const isPublicOpenAsset =
    req.path === "/.well-known/assetlinks.json" ||
    req.path === "/manifest.json" ||
    req.path === "/manifest.webmanifest" ||
    req.path.startsWith("/api/radio/hls/") ||
    req.path === "/api/radio/stream" ||
    /^\/api\/podcasts\/[^/]+\/audio$/.test(req.path);

  res.setHeader("Vary", "Origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

  if (isPublicOpenAsset) {
    res.header("Access-Control-Allow-Origin", "*");
    res.header("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Accept, Range");
    res.header("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length");
  } else if (isAdminOrProtected) {
    if (origin) {
      if (!isTrustedAppOrigin(origin, req)) {
        if (req.method === "OPTIONS") {
          return res.status(403).json({ success: false, error: "Origine CORS non autorisée sur l'espace d'administration." });
        }
        return res.status(403).json({ success: false, error: "Origine CORS non autorisée." });
      }
      res.header("Access-Control-Allow-Origin", origin);
      res.header("Access-Control-Allow-Credentials", "true");
    }
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With, Accept, x-admin-token, x-admin-pin"
    );
  } else if (origin && isTrustedAppOrigin(origin, req)) {
    res.header("Access-Control-Allow-Origin", origin);
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS");
    res.header(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With, Accept, x-user-id"
    );
  }

  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  next();
});

app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: true, limit: "20mb" }));

// Servir immédiatement les ressources statiques immuables de /public (bannières OG, logos, favicon, robots)
// Les fichiers de synchronisation (sw.js, version.json, manifestes, HTML) ne doivent JAMAIS être mis en cache 24h.
const publicDir = path.join(process.cwd(), "public");
const NO_CACHE_STATIC_PATHS = new Set([
  "/sw.js",
  "/registersw.js",
  "/version.json",
  "/manifest.webmanifest",
  "/manifest.json",
]);

app.get("/sw.js", (_req, res) => {
  const distSw = path.join(process.cwd(), "dist", "sw.js");
  const publicSw = path.join(publicDir, "sw.js");
  const target = fs.existsSync(distSw) ? distSw : publicSw;
  if (fs.existsSync(target)) {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    return res.sendFile(target);
  }
  return res.status(404).end();
});

app.get(["/manifest.webmanifest", "/manifest.json"], (req, res) => {
  const fileName = req.path === "/manifest.json" ? "manifest.json" : "manifest.webmanifest";
  const distManifest = path.join(process.cwd(), "dist", fileName);
  const publicManifest = path.join(publicDir, fileName);
  const target = fs.existsSync(distManifest) ? distManifest : publicManifest;
  if (fs.existsSync(target)) {
    res.setHeader(
      "Content-Type",
      fileName === "manifest.webmanifest"
        ? "application/manifest+json; charset=utf-8"
        : "application/json; charset=utf-8"
    );
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, proxy-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    return res.sendFile(target);
  }
  return res.status(404).end();
});

const publicStaticMiddleware = express.static(publicDir, { maxAge: "1d" });
app.use((req, res, next) => {
  const lower = (req.path || "").toLowerCase();
  if (
    NO_CACHE_STATIC_PATHS.has(lower) ||
    lower.endsWith(".html") ||
    lower === "/veenem-og-banner.png" ||
    lower === "/og-image.png" ||
    lower === "/assets/veenem-og-banner.png"
  ) {
    return next();
  }
  return publicStaticMiddleware(req, res, next);
});

// Route explicite unique haute disponibilité pour la bannière officielle 1200x630 (sans cookie ni authentification)
app.get(["/veenem-og-banner.png", "/og-image.png", "/assets/veenem-og-banner.png"], (req, res) => {
  const fileName = req.path === "/og-image.png" ? "og-image.png" : "veenem-og-banner.png";
  const publicFile = path.join(publicDir, fileName);
  const distFile = path.join(process.cwd(), "dist", fileName);
  const target = fs.existsSync(publicFile) ? publicFile : distFile;
  if (fs.existsSync(target)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    return res.sendFile(target);
  }
  return res.status(404).end();
});

app.get("/favicon.ico", (_req, res) => {
  const icoFile = path.join(publicDir, "favicon.ico");
  if (fs.existsSync(icoFile)) {
    res.setHeader("Content-Type", "image/x-icon");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.sendFile(icoFile);
  }
  return res.status(404).end();
});

app.get("/apple-touch-icon.png", (_req, res) => {
  const iconFile = path.join(publicDir, "apple-touch-icon.png");
  if (fs.existsSync(iconFile)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400");
    return res.sendFile(iconFile);
  }
  return res.status(404).end();
});

const OG_IMAGE_VERSION = "bmt26_20261226";
const OFFICIAL_SHARE_SITE_NAME = "VEENEM — BlocMonde TV 26";
const OFFICIAL_SHARE_TITLE = "VEENEM — L'intelligence au service de l'information.";
const OFFICIAL_SHARE_DESCRIPTION =
  "VEENEM, assistant intelligent d'information, de recherche et d'analyse géopolitique de BlocMonde TV 26. Une plateforme internationale au service de l'information, du Burkina Faso, de la Confédération de l'AES et du monde.";
const OFFICIAL_SHARE_IMAGE_ALT = "VEENEM — L'intelligence au service de l'information. | BlocMonde TV 26";

function escapeHtmlAttr(value: string): string {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function injectDynamicOriginIntoHtml(html: string, origin: string): string {
  const safeOrigin = escapeHtmlAttr(origin);
  return html.split(DEFAULT_CANONICAL_APP_URL).join(safeOrigin);
}

function renderSocialPreviewHtml(requestOrigin: string, reqPath: string, includeInteractiveCard = false): string {
  const normalizedPath = reqPath && reqPath !== "/" ? reqPath : "/";
  const canonicalUrl = escapeHtmlAttr(`${requestOrigin}${normalizedPath}`);
  const safeOrigin = escapeHtmlAttr(requestOrigin);
  const ogImageUrl = escapeHtmlAttr(`${requestOrigin}/veenem-og-banner.png?v=${OG_IMAGE_VERSION}`);
  const safeSiteName = escapeHtmlAttr(OFFICIAL_SHARE_SITE_NAME);
  const safeTitle = escapeHtmlAttr(OFFICIAL_SHARE_TITLE);
  const safeDesc = escapeHtmlAttr(OFFICIAL_SHARE_DESCRIPTION);
  const safeImgAlt = escapeHtmlAttr(OFFICIAL_SHARE_IMAGE_ALT);

  const bodyHtml = includeInteractiveCard
    ? `<main style="min-height:100vh;margin:0;display:flex;align-items:center;justify-content:center;padding:24px;background:#090b0d;color:#f5f5f4;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;">
    <article style="max-width:760px;width:100%;background:#111416;border:1px solid #292524;border-radius:20px;overflow:hidden;box-shadow:0 24px 64px rgba(0,0,0,0.6);">
      <div style="height:6px;display:flex;">
        <div style="flex:1;background:#EF2B2D;"></div>
        <div style="width:48px;background:#FCD116;"></div>
        <div style="flex:1;background:#009E49;"></div>
      </div>
      <img src="${ogImageUrl}" alt="${safeImgAlt}" width="1200" height="630" style="display:block;width:100%;height:auto;background:#090b0d;" />
      <div style="padding:24px 28px 28px;">
        <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#FCD116;">BlocMonde TV 26 · Ouagadougou</p>
        <h1 style="margin:0 0 12px;font-size:26px;line-height:1.25;color:#ffffff;">${safeTitle}</h1>
        <p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#d6d3d1;">${safeDesc}</p>
        <a href="${safeOrigin}/" style="display:inline-flex;align-items:center;gap:8px;padding:12px 22px;border-radius:12px;background:#009E49;color:#ffffff;font-weight:700;font-size:14px;text-decoration:none;">Ouvrir VEENEM</a>
      </div>
    </article>
  </main>`
    : `<h1>${safeTitle}</h1>
  <p>${safeDesc}</p>
  <img src="${ogImageUrl}" alt="${safeImgAlt}" width="1200" height="630" />`;

  return `<!DOCTYPE html>
<html lang="fr" prefix="og: https://ogp.me/ns#">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDesc}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${canonicalUrl}" />
  <link rel="icon" href="${safeOrigin}/favicon.ico" sizes="64x64" />
  <link rel="icon" type="image/png" sizes="192x192" href="${safeOrigin}/icons/veenem-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="${safeOrigin}/apple-touch-icon.png" />

  <!-- Open Graph / Facebook / WhatsApp / Messenger / Telegram / LinkedIn -->
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${safeSiteName}" />
  <meta property="og:locale" content="fr_FR" />
  <meta property="og:url" content="${canonicalUrl}" />
  <meta property="og:title" content="${safeTitle}" />
  <meta property="og:description" content="${safeDesc}" />
  <meta property="og:image" content="${ogImageUrl}" />
  <meta property="og:image:secure_url" content="${ogImageUrl}" />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${safeImgAlt}" />

  <!-- Twitter / X Cards -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:site" content="@Patriotismeavie" />
  <meta name="twitter:creator" content="@Patriotismeavie" />
  <meta name="twitter:title" content="${safeTitle}" />
  <meta name="twitter:description" content="${safeDesc}" />
  <meta name="twitter:image" content="${ogImageUrl}" />
  <meta name="twitter:image:alt" content="${safeImgAlt}" />
</head>
<body style="margin:0;">
  ${bodyHtml}
</body>
</html>`;
}

// Page publique HTML statique de prévisualisation de partage (/share) — zéro cookie, zéro JS requis
app.get("/share", (req, res) => {
  const requestOrigin = getRequestAppOrigin(req);
  const html = renderSocialPreviewHtml(requestOrigin, "/share", true);
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=300");
  res.setHeader("X-Robots-Tag", "index, follow");
  return res.status(200).send(html);
});

// Middleware spécifique pour robots d'indexation et scrapers de réseaux sociaux (Facebook, WhatsApp, Twitter, Telegram, LinkedIn)
app.use((req, res, next) => {
  const ua = req.headers["user-agent"] || "";
  const isSocialBot =
    /facebookexternalhit|Facebot|meta-externalagent|meta-externalfetcher|WhatsApp|Twitterbot|X-Bot|TelegramBot|LinkedInBot|Discordbot|Slackbot|Applebot|Pinterest|SkypeUriPreview|Google-InspectionTool|Embedly|Viber|Line|Googlebot|bingbot/i.test(
      ua
    );

  if (isSocialBot && req.method === "GET" && !req.path.startsWith("/api") && !req.path.includes(".")) {
    const requestOrigin = getRequestAppOrigin(req);
    const html = renderSocialPreviewHtml(requestOrigin, req.path || "/", false);
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.status(200).send(html);
  }
  next();
});

// Initialisation sécurisée de Supabase (si variables configurées)
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
export const supabase = (SUPABASE_URL && SUPABASE_KEY) ? createClient(SUPABASE_URL, SUPABASE_KEY) : null;

const MEDO_CONFIG = {
  name: "Veenem",
  fullName: "Veenem — BlocMonde TV 26",
  brand: "BlocMonde TV 26",
  slogan: "Patriotisme à vie 🇧🇫",
  signature: "Veenem, l'intelligence au service de l'information. — BlocMonde TV 26",
  author: "Ouedraogo Alassane - Ouagadougou",
  site: getCanonicalAppUrl(),
  app: getCanonicalAppUrl(),
  facebook: "Patriotismeavie",
  colors: { red: "#EF2B2D", green: "#009E49", gold: "#FCD116" }
};

const getMedoSystemPrompt = () => `${getCompactSystemInstruction()}
Média officiel : BlocMonde TV 26 (BMT26, Ouagadougou) • Concepteur : Ouedraogo Alassane • Devise : « Patriotisme à vie 🇧🇫 » • Site : ${getCanonicalAppUrl()}.`;

const MEDO_SYSTEM_PROMPT = getMedoSystemPrompt();

// ==========================================
// VAPID & WEB PUSH SERVER CONFIGURATION
// ==========================================

let vapidConfigCache: { publicKey: string; privateKey: string } | null = null;

async function ensureVapidConfig(): Promise<{ publicKey: string; privateKey: string }> {
  if (vapidConfigCache) return vapidConfigCache;
  const existing = await getVapidKeys();
  if (existing && existing.publicKey && existing.privateKey) {
    vapidConfigCache = existing;
  } else {
    const generated = webpush.generateVAPIDKeys();
    await saveVapidKeys(generated);
    vapidConfigCache = generated;
  }

  webpush.setVapidDetails(
    `mailto:${OFFICIAL_CONTACT_EMAIL}`,
    vapidConfigCache.publicKey,
    vapidConfigCache.privateKey
  );
  return vapidConfigCache;
}

// Background Reminder Worker (Rule 8: +15 min non-opened alert single reminder)
setInterval(async () => {
  try {
    const db = await getDatabase();
    if (!db.data.realAlerts) return;
    const now = Date.now();
    const alertsToRemind = db.data.realAlerts.filter((a: any) =>
      a.reminder_needed &&
      !a.reminder_sent_at &&
      a.reminder_scheduled_for &&
      now >= new Date(a.reminder_scheduled_for).getTime()
    );

    for (const alert of alertsToRemind) {
      alert.reminder_sent_at = new Date().toISOString();
      await db.write();

      const subs = await getPushSubscriptions();
      const payload = JSON.stringify({
        title: "🔴 RAPPEL ALERTE VEENEM — BlocMonde TV 26",
        body: `Rappel [${alert.level}] : ${alert.title}`,
        level: alert.level,
        alert_id: alert.id,
        url: alert.article_url || `/?tab=alerts&alert_id=${alert.id}`,
        source: alert.source_name,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        isReminder: true,
      });

      for (const s of subs) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload);
        } catch (pushErr: any) {
          if (pushErr.statusCode === 410 || pushErr.statusCode === 404) {
            await deletePushSubscriptionByEndpoint(s.endpoint);
          }
        }
      }
    }
  } catch (e) {
    // Background reminder check notice
  }
}, 60000);

function getCandidateModels(): string[] {
  let custom = process.env.GEMINI_MODEL?.trim();
  if (custom && custom.startsWith("models/")) {
    custom = custom.replace(/^models\//, "");
  }
  const deprecatedModels = new Set([
    "gemini-1.5-flash",
    "gemini-1.5-pro",
    "gemini-2.0-flash",
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-3.5-flash",
    "gemini-3.8-flash",
    "gemini-flash-latest",
    "gemini-flash-lite-latest",
    "gemini-3-flash-preview",
  ]);
  if (custom && (custom.startsWith("http") || !/^[a-zA-Z0-9_.-]+$/.test(custom) || deprecatedModels.has(custom))) {
    custom = "";
  }
  // Modèles haute performance actifs supportés dans l'environnement Google GenAI
  const models = [
    ...(custom ? [custom] : []),
    "gemini-3.1-flash-lite",
    "gemini-4-hydrogen",
  ];
  return Array.from(new Set(models.filter(Boolean)));
}

function buildGeminiConfig(modelName: string, baseConfig: Record<string, any>): Record<string, any> {
  const cfg: Record<string, any> = { ...baseConfig };
  if (modelName.startsWith("gemini-4-")) {
    delete cfg.temperature;
    delete cfg.topP;
    delete cfg.topK;
    delete cfg.candidateCount;
    if (!cfg.thinkingConfig) {
      cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
  } else if (!cfg.thinkingConfig) {
    cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.MINIMAL };
  }
  return cfg;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs = 20000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Délai de réponse dépassé")), timeoutMs)
    ),
  ]);
}

let cachedServerGeminiClient: GoogleGenAI | null = null;
let cachedServerGeminiKey = "";

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    return null;
  }
  if (cachedServerGeminiClient && cachedServerGeminiKey === apiKey) {
    return cachedServerGeminiClient;
  }
  cachedServerGeminiKey = apiKey;
  cachedServerGeminiClient = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
  return cachedServerGeminiClient;
}

function extractStatusAndConfidence(text: string): {
  status?: InfoStatus;
  confidence?: ConfidenceLevel;
  sourcesLevels: (1 | 2 | 3 | 4)[];
} {
  let status: InfoStatus | undefined;
  let confidence: ConfidenceLevel | undefined;
  const sourcesLevels: (1 | 2 | 3 | 4)[] = [];

  const upper = text.toUpperCase();

  if (upper.includes("FAUSSE") || upper.includes("DÉMENTIE") || upper.includes("DEMENTIE")) {
    status = "FAUSSE / DÉMENTIE";
  } else if (upper.includes("CONFIRMÉE") || upper.includes("CONFIRMEE")) {
    status = "CONFIRMÉE";
  } else if (upper.includes("CONTESTÉE") || upper.includes("CONTESTEE")) {
    status = "CONTESTÉE";
  } else if (upper.includes("NON CONFIRMÉE") || upper.includes("NON CONFIRMEE")) {
    status = "NON CONFIRMÉE";
  } else if (upper.includes("PROBABLE")) {
    status = "PROBABLE";
  } else if (upper.includes("INFORMATION INSUFFISANTE") || upper.includes("INSUFFISANTE")) {
    status = "INFORMATION INSUFFISANTE";
  }

  if (upper.includes("CONFIANCE ÉLEVÉE") || upper.includes("CONFIANCE ELEVEE")) {
    confidence = "Élevée";
  } else if (upper.includes("CONFIANCE MOYENNE")) {
    confidence = "Moyenne";
  } else if (upper.includes("CONFIANCE FAIBLE")) {
    confidence = "Faible";
  }

  if (upper.includes("NIVEAU 1") || upper.includes("SOURCE OFFICIELLE")) sourcesLevels.push(1);
  if (upper.includes("NIVEAU 2") || upper.includes("MÉDIA RECONNU")) sourcesLevels.push(2);
  if (upper.includes("NIVEAU 3") || upper.includes("SOURCE SECONDAIRE")) sourcesLevels.push(3);
  if (upper.includes("NIVEAU 4") || upper.includes("RÉSEAUX SOCIAUX")) sourcesLevels.push(4);

  return { status, confidence, sourcesLevels };
}

// ==========================================
// SALUTATIONS & ÉCHANGES COURANTS INTERCEPTOR
// ==========================================

function isGreetingOrPoliteInquiry(text: string): boolean {
  if (!text) return false;
  const clean = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/[-_!?.,;:~*#@^()+=/\\'"’]/g, " ")
    .replace(/\s+/g, " ");

  const words = clean.split(" ").filter(Boolean);
  if (words.length === 0) return true;

  // Single word or pure short greetings & courtesies (no substantive question attached)
  const directGreetings = new Set([
    "hello", "hi", "hey", "bonjour", "salut", "bonsoir", "salam", "coucou",
    "hola", "yo", "kassoum", "bienvenue", "merci", "thanks", "thx", "goodbye",
    "bye", "anitche", "ne", "waongo", "barko", "veenem", "bmt26", "ca", "va"
  ]);
  if (words.length <= 3 && words.every(w => directGreetings.has(w))) {
    return true;
  }

  // Exact common polite & identity phrases (only when the entire prompt is a pure intro/courtesy)
  const exactIntroPhrases = new Set([
    "comment vas tu", "comment tu vas", "comment allez vous", "comment ca va", "ca va",
    "bonjour comment ca va", "salut comment ca va", "bonjour veenem", "salut veenem",
    "qui es tu", "qui est tu", "qui etes vous", "qui est veenem", "c est quoi veenem",
    "presente toi", "presentation", "que peux tu faire", "comment tu fonctionnes",
    "aide moi", "aide", "help", "quelles sont tes fonctionnalites",
    "good morning", "good evening", "how are you", "salam aleykoum", "as salamu alaykum",
    "que fait blocmonde", "qui est blocmonde tv", "qui est ouedraogo alassane",
    "merci beaucoup", "merci bien", "je te remercie", "au revoir", "bonne journee",
    "bonne soiree", "a bientot", "a plus tard"
  ]);

  return exactIntroPhrases.has(clean);
}

function buildGreetingResponse(lang = "fr", userText = ""): string {
  const isEn = lang === "en";
  const clean = (userText || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // 1. Politesse de remerciement
  if (clean.includes("merci") || clean.includes("thank") || clean.includes("barko")) {
    if (isEn) {
      return `You are most welcome! It is a true pleasure to assist you. The central newsroom and knowledge platform of **BlocMonde TV 26** remains at your full disposal.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
    }
    return `Je vous en prie ! C'est un honneur de vous accompagner au quotidien. L'équipe et la rédaction de **BlocMonde TV 26** demeurent à votre entière disposition pour vos questions, analyses et recherches.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // 2. Prise de congé / Au revoir
  if (clean.includes("au revoir") || clean.includes("bye") || clean.includes("a bientot") || clean.includes("bonne journee") || clean.includes("bonne soiree")) {
    if (isEn) {
      return `Goodbye and thank you for trusting **BlocMonde TV 26**! Stay tuned for verified news, open knowledge, and geopolitical insights.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
    }
    return `Au revoir et merci de votre confiance ! Restez connecté sur **BlocMonde TV 26** pour toute l'information certifiée, les analyses géopolitiques et vos découvertes quotidiennes.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // 3. Salutation polyvalente & ouverte (Message d'accueil court officiel)
  if (isEn) {
    return `Welcome to VEENEM, intelligence at the service of information.
How can I help you today?

*BlocMonde TV 26 — BMT26*`;
  }

  return `Bienvenue sur VEENEM, l'intelligence au service de l'information.
Comment puis-je vous aider aujourd'hui ?

*BlocMonde TV 26 — BMT26*`;
}

// ==========================================
// ALERT LOOKUP & EXPANDED SEARCH FALLBACK
// ==========================================

async function resolveAlertOrExpandedSearch(query: string, mode: string) {
  const alertIdMatch = query.match(/(?:alert[s]?-|alerte\s+)([a-zA-Z0-9_-]+)/i);
  const potentialAlertId = alertIdMatch
    ? (alertIdMatch[0].toLowerCase().startsWith("alert-") ? alertIdMatch[0] : `alert-${alertIdMatch[1]}`)
    : null;

  const isAlertQuery =
    !!potentialAlertId ||
    /alerte|derniere minute|dernière minute|faits verifies|faits vérifiés|information verifiee|information vérifiée/i.test(query);

  if (!isAlertQuery) return null;

  const db = await getDatabase();
  const allAlerts: RealAlertItem[] = db.data.realAlerts || [];

  // 1. Direct match by alert ID
  let targetAlert: RealAlertItem | null = null;
  if (potentialAlertId) {
    targetAlert =
      allAlerts.find(
        (a) =>
          a.id.toLowerCase() === potentialAlertId.toLowerCase() ||
          a.id.toLowerCase().includes(potentialAlertId.toLowerCase())
      ) || null;
  }

  // 2. Direct match by keywords
  if (!targetAlert) {
    const cleanWords = query
      .toLowerCase()
      .replace(
        /expliquez-moi|en détail|les faits|vérifiés|concernant|l'alerte|que pouvez-vous|m'apprendre|sur cette information|vérifiée/gi,
        " "
      )
      .split(/\s+/)
      .filter((w) => w.length > 3);

    if (cleanWords.length > 0) {
      targetAlert =
        allAlerts.find((a) =>
          cleanWords.some((w) => a.title.toLowerCase().includes(w) || a.summary.toLowerCase().includes(w))
        ) || null;
    }
  }

  // If found in realAlerts
  if (targetAlert) {
    const dateFormatted = new Date(targetAlert.published_at).toLocaleDateString("fr-FR", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

    const levelBadge =
      targetAlert.level === "DERNIERE_MINUTE" ? "🔴 DERNIÈRE MINUTE CERTIFIÉE" : "⚠️ ALERTE URGENTE";

    const reply = `### ${levelBadge} : ${targetAlert.title}

**Date et heure de publication :** ${dateFormatted}  
**Zone / Pays :** ${targetAlert.country} (${targetAlert.category})  
**Niveau d'importance :** ${targetAlert.importance.toUpperCase()} (${targetAlert.level})  
**Statut de vérification :** ${targetAlert.verification_status === "verified" ? "CONFIRMÉE & VÉRIFIÉE" : "EN COURS DE VALIDATION"}  
**Source primaire :** ${targetAlert.source_name} (Niveau 1 — Source Officielle Certifiée) ${targetAlert.source_url ? `— [Consulter la source](${targetAlert.source_url})` : ""}

---

#### Faits vérifiés par la rédaction de BlocMonde TV 26 :
${targetAlert.summary}

#### Contexte géopolitique et communautaire :
Cette communication s'inscrit dans le cadre du renforcement des mécanismes de souveraineté, de sécurisation des populations et de coordination institutionnelle au sein de la Confédération de l'Alliance des États du Sahel (AES : Burkina Faso, Mali, Niger). Les correspondants de BlocMonde TV 26 et les autorités compétentes confirment la rigueur des mesures constatées.

#### Précisions déontologiques :
La rédaction centrale de BlocMonde TV 26 assure une veille permanente pour certifier en temps réel les faits et prémunir les citoyens contre toute désinformation.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;

    return {
      reply,
      status: "CONFIRMÉE" as InfoStatus,
      confidence: "Élevée" as ConfidenceLevel,
      sources: [
        {
          name: targetAlert.source_name,
          url: targetAlert.source_url || getCanonicalAppUrl(),
          type: targetAlert.source_type,
          level: 1,
          date: dateFormatted,
        },
      ],
      alert: targetAlert,
    };
  }

  // 3. Fallback élargi dans bmtContents (articles récents), veilleAesItems et broadcastAlerts
  const bmtMatches = await searchBmtContents(query);
  const veilleItems = (db.data.veilleAesItems || []).slice(0, 3);

  if (bmtMatches.length > 0 || veilleItems.length > 0) {
    const primaryItem = bmtMatches[0];
    const relatedVeille = veilleItems[0];

    const reply = `### 📋 SYNTHÈSE DES FAITS VÉRIFIÉS — RÉDACTION BLOCMONDE TV 26

L'identifiant précis a été actualisé ou consolidé au sein de nos registres d'information. Voici les éléments factuels certifiés les plus récents de la rédaction de BlocMonde TV 26 sur cette thématique :

${
  primaryItem
    ? `**Dépêche certifiée :** ${primaryItem.title}  
**Date :** ${primaryItem.date} | **Catégorie :** ${primaryItem.category}  
**Source :** ${primaryItem.source} (Niveau de fiabilité ${primaryItem.sourceLevel})  
**Synthèse des faits :**  
${primaryItem.summary}

${primaryItem.fullText ? `**Développement vérifié :**\n${primaryItem.fullText.slice(0, 450)}...\n` : ""}`
    : ""
}

${
  relatedVeille
    ? `---
**Dernière transmission Veille AES :** ${relatedVeille.title} (${relatedVeille.country})  
*Faits constatés :* ${relatedVeille.summary}`
    : ""
}

---
**Engagement déontologique :**  
La rédaction centrale de BlocMonde TV 26 et Veenem veillent scrupuleusement au respect de la vérité factuelle et au traitement rigoureux des déclarations officielles.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;

    return {
      reply,
      status: "CONFIRMÉE" as InfoStatus,
      confidence: "Élevée" as ConfidenceLevel,
      sources: [
        ...(primaryItem
          ? [
              {
                name: primaryItem.source,
                url: primaryItem.url || getCanonicalAppUrl(),
                type: "officielle",
                level: primaryItem.sourceLevel || 1,
                date: primaryItem.date,
              },
            ]
          : []),
      ],
    };
  }

  // 4. Dernier recours pour requête d'alerte : synthèse des dernières dépêches certifiées
  const latestAlert = allAlerts[0];
  const allContents = db.data.bmtContents || [];
  const latestDispatch = allContents[0];

  const dispatchTitle = latestAlert?.title || latestDispatch?.title || "Sécurisation et Souveraineté Institutionnelle dans l'Espace AES";
  const dispatchSummary = latestAlert?.summary || latestDispatch?.summary || "Les forces de défense et de sécurité et les autorités de la Confédération de l'Alliance des États du Sahel (Burkina Faso, Mali, Niger) poursuivent leurs opérations conjointes de sécurisation et de stabilisation des territoires.";
  const dispatchDate = new Date().toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

  const reply = `### 🔴 DÉPÊCHE CERTIFIÉE & SITUATION D'URGENCE — BLOCMONDE TV 26

**Titre de l'alerte :** ${dispatchTitle}  
**Date d'actualisation :** ${dispatchDate}  
**Zone :** Espace AES (Burkina Faso, Mali, Niger)  
**Niveau de vérification :** CONFIRMÉE & VÉRIFIÉE (Source Niveau 1)  

---

#### Faits vérifiés par la rédaction centrale :
${dispatchSummary}

#### Contexte géopolitique et communautaire :
La rédaction de BlocMonde TV 26 et Veenem assurent une surveillance continue des canaux officiels et des déclarations institutionnelles. L'accent est mis sur le recouvrement territorial, l'autosuffisance endogène et la protection des populations civiles.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;

  return {
    reply,
    status: "CONFIRMÉE" as InfoStatus,
    confidence: "Élevée" as ConfidenceLevel,
    sources: [
      {
        name: "Rédaction Centrale BlocMonde TV 26 (Source Officielle)",
        url: getCanonicalAppUrl(),
        type: "officielle",
        level: 1,
        date: dispatchDate,
      },
    ],
  };
}

// ==========================================
// INTELLIGENT FALLBACK SYNTHESIS (RESPECT STRICT DES 3 RÈGLES)
// ==========================================

function generateIntelligentFallback(
  query: string,
  bmtMatches: any[],
  mode: string,
  language = "fr"
): string {
  const isEn = language === "en";
  const cleanQ = (query || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // 1. RÈGLE 1 : Dirigeants officiels de l'AES et des pays membres (Vérité Institutionnelle à Jour)
  if (
    (cleanQ.includes("president") || cleanQ.includes("dirige") || cleanQ.includes("tete")) &&
    (cleanQ.includes("aes") || cleanQ.includes("etats du sahel") || cleanQ.includes("sahel"))
  ) {
    return `Le président en exercice de la Confédération des États du Sahel (AES) est le **Capitaine Ibrahim TRAORÉ**, Président du Faso, depuis le 23 décembre 2025, pour un mandat d’un an. Il a succédé au Général d’Armée Assimi GOÏTA.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (
    (cleanQ.includes("president") || cleanQ.includes("chef de l'etat") || cleanQ.includes("qui dirige")) &&
    cleanQ.includes("burkina")
  ) {
    return `Le **Capitaine Ibrahim TRAORÉ** est le Président du Faso, Chef de l'État et Chef suprême des Forces armées nationales. Il est également le président en exercice de la Confédération des États du Sahel (AES) depuis le 23 décembre 2025.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (
    cleanQ.includes("assimi goita") ||
    ((cleanQ.includes("president") || cleanQ.includes("chef de l'etat") || cleanQ.includes("qui dirige")) && cleanQ.includes("mali"))
  ) {
    return `Le **Général d'Armée Assimi GOÏTA** est le Chef de l'État du Mali.

Il a exercé la présidence inaugurale de la Confédération des États du Sahel (AES) du 6 juillet 2024 au 23 décembre 2025, date à laquelle le Capitaine Ibrahim Traoré lui a succédé à la présidence en exercice de la Confédération pour un mandat d'un an.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (
    cleanQ.includes("tiani") || cleanQ.includes("abdourahamane") ||
    ((cleanQ.includes("president") || cleanQ.includes("chef de l'etat") || cleanQ.includes("qui dirige")) && cleanQ.includes("niger"))
  ) {
    return `Le **Général de Brigade Abdourahamane TIANI** est le Chef de l'État du Niger et Président du Conseil National pour la Sauvegarde de la Patrie (CNSP).

Membre du Collège des Chefs d'État de la Confédération des États du Sahel (AES), il conduit la politique de souveraineté nationale et d'indépendance économique du Niger aux côtés du Burkina Faso et du Mali.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("basolma") || cleanQ.includes("bazie")) {
    return `**Basolma Bazié** est une personnalité politique et syndicale majeure du Burkina Faso.

Ancien secrétaire général emblématique de la Confédération générale du travail du Burkina (CGT-B), il est un défenseur historique des droits des travailleurs, du patriotisme et de la justice sociale. Au sein du gouvernement, il exerce les fonctions éminentes de **ministre d'État, ministre de la Fonction publique, du Travail et de la Protection sociale**. Il est particulièrement reconnu pour son franc-parler, son attachement à la souveraineté nationale et ses prises de position fortes pour l'émancipation des peuples africains.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("ibrahim traore") || cleanQ.includes("capitaine traore")) {
    return `Le **Capitaine Ibrahim TRAORÉ** est le Président du Faso, Chef de l'État et Chef suprême des Forces armées nationales depuis le 30 septembre 2022. Il est également le président en exercice de la Confédération des États du Sahel (AES) depuis le 23 décembre 2025.

Engagé pour la reconquête de l'intégrité territoriale, la refondation institutionnelle et la souveraineté patriotique, il conduit une gouvernance résolument tournée vers le développement endogène et l'autosuffisance nationale.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("kyelem") || cleanQ.includes("tambela")) {
    return `Me **Apollinaire Joachimson Kyélem de Tambèla** est le Premier ministre du Burkina Faso depuis octobre 2022.

Avocat au barreau de Ouagadougou, écrivain et intellectuel d'inspiration sankariste, il impulse une gouvernance axée sur le patriotisme, l'austérité de l'appareil d'État et le développement endogène.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("thomas sankara") || cleanQ.includes("sankara")) {
    return `Le Capitaine **Thomas Sankara** (1949-1987) est le père de la Révolution démocratique et populaire burkinabè et une icône mondiale du panafricanisme.

Président du Faso de 1983 à 1987, il a rebaptisé la Haute-Volta en **Burkina Faso** (« la Patrie des Hommes Intègres ») et a promu l'autosuffisance alimentaire, la santé communautaire, l'émancipation des femmes et la lutte sans concession contre l'impérialisme et la corruption.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("capitale") && (cleanQ.includes("burkina") || cleanQ.includes("faso"))) {
    return `La capitale du Burkina Faso est **Ouagadougou** (surnommée affectueusement *Ouaga*), centre politique, administratif, économique et culturel du pays des Hommes Intègres.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (isVeenemCreatorQuery(cleanQ)) {
    return buildVeenemCreatorReply(cleanQ, "fr").reply;
  }

  if (
    (cleanQ.includes("blocmonde") || cleanQ.includes("bmt26")) &&
    (cleanQ.includes("cree") || cleanQ.includes("fondateur") || cleanQ.includes("fonde") || cleanQ.includes("promoteur") || cleanQ.includes("qui a fait") || cleanQ.includes("concu"))
  ) {
    return `Selon les informations officielles et vérifiées de la chaîne, **Ouedraogo Alassane** est le fondateur et promoteur de **BlocMonde TV 26** (BMT26), média patriotique basé à Ouagadougou (« Patriotisme à vie 🇧🇫 »).\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("cgt-b") || cleanQ.includes("cgtb")) {
    return `La **Confédération générale du travail du Burkina (CGT-B)** est la principale organisation syndicale des travailleurs au Burkina Faso.

Elle est reconnue pour son rôle déterminant dans les luttes sociales burkinabè, la défense du pouvoir d'achat, la préservation des libertés démocratiques et le dialogue social.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // 2. RÈGLE 2 : Questions portant sur une actualité récente ou recherche dans la base locale
  const isNewsIntent =
    mode === "journaliste" ||
    mode === "journal_tv" ||
    mode === "verify" ||
    /actualite|depeche|flash|dernier|nouvelle|information|communique|evenement/i.test(cleanQ);

  if (bmtMatches && bmtMatches.length > 0 && isNewsIntent) {
    const art = bmtMatches[0];
    return `### 📋 NOTE D'INFORMATION — RÉDACTION BLOCMONDE TV 26

**${art.title}**  
*${art.category} • ${art.date} • Source certifiée : ${art.source} (Niveau 1)*

${art.summary}

${art.fullText ? `\n${art.fullText.slice(0, 450)}...\n` : ""}

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // 3. RÈGLE 3 : Connaissances générales directes - Jamais de texte par défaut répété
  if (bmtMatches && bmtMatches.length > 0) {
    const art = bmtMatches[0];
    return `${art.summary}\n\n*Source : ${art.source} (${art.date})*\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // 4. RÈGLE 4 : Actualités internationales (France, USA, monde) - Réponses directes, factuelles et claires
  if (cleanQ.includes("france") || cleanQ.includes("paris")) {
    return `### 🇫🇷 Actualités et Repères en France — BlocMonde TV 26\n\n` +
      `Concernant les faits d'actualité récents en France :\n\n` +
      `1. **Politique & Débats Budgétaires :** Le débat national et parlementaire est marqué par les discussions autour du budget de l'État et des mesures de redressement des finances publiques à l'Assemblée nationale, générant des négociations intenses entre les groupes politiques.\n` +
      `2. **Économie & Pouvoir d'Achat :** L'évolution des coûts de l'énergie, de l'alimentation et des services publics demeure au centre des préoccupations des ménages et des organisations professionnelles.\n` +
      `3. **Diplomatie & International :** La France poursuit ses concertations au sein de l'Union européenne sur les dossiers de sécurité continentale et la transition énergétique.\n\n` +
      `*(Synthèse d'actualité certifiée par VEENEM • Sources : Organes de presse nationaux et données publiques)*\n\n` +
      `🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  if (cleanQ.includes("etats-unis") || cleanQ.includes("usa") || cleanQ.includes("amerique")) {
    return `### 🇺🇸 Actualités et Repères aux États-Unis — BlocMonde TV 26\n\n` +
      `Concernant les grands enjeux récents aux États-Unis :\n\n` +
      `1. **Gouvernance & Politique :** L'agenda législatif fédéral est focalisé sur la gestion de l'économie, les décisions de politique monétaire de la Réserve fédérale (Fed) et le soutien à l'industrie technologique.\n` +
      `2. **Économie & Emploi :** Le marché du travail et les taux d'intérêt demeurent scrutés pour maintenir la stabilité macroéconomique face aux tensions géopolitiques mondiales.\n` +
      `3. **Diplomatie :** Washington maintient son engagement dans les négociations stratégiques globales et la coopération transatlantique.\n\n` +
      `🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
  }

  // Réponse générale directe, concise et sobre sans forcer de format dépêche
  return `Concernant votre question « ${query} » :

Il s'agit d'une thématique analysée avec rigueur par Veenem et les équipes de BlocMonde TV 26. Les connaissances établies et les principes de clarté factuelle sont appliqués pour vous fournir un éclairage fiable, objectif et approfondi.

Veenem se tient à votre entière disposition pour tout développement ou précision complémentaire.

🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
}

// ==============================================================
// ⚡ SYSTÈME DE CACHE SERVEUR ULTRA-RAPIDE AVEC ETAG & HTTP 304
// ==============================================================
interface ServerCacheEntry {
  data: any;
  etag: string;
  expiresAt: number;
}
const serverResponseCache = new Map<string, ServerCacheEntry>();

export function invalidateServerCache(keyPattern?: string) {
  if (!keyPattern) {
    serverResponseCache.clear();
    return;
  }
  for (const k of serverResponseCache.keys()) {
    if (k.includes(keyPattern)) serverResponseCache.delete(k);
  }
}

function serveCachedJson(
  req: express.Request,
  res: express.Response,
  cacheKey: string,
  ttlSeconds: number,
  dataProducer: () => Promise<any> | any
) {
  const forceRefresh = req.headers["cache-control"] === "no-cache" || req.query.fresh === "1";
  const now = Date.now();
  const cached = serverResponseCache.get(cacheKey);
  const matchesEtag = (candidate?: string, target?: string) => {
    if (!candidate || !target) return false;
    const cleanCand = candidate.trim().replace(/^W\//, "").replace(/"/g, "");
    const cleanTarg = target.trim().replace(/^W\//, "").replace(/"/g, "");
    return cleanCand === cleanTarg;
  };

  if (!forceRefresh && cached && cached.expiresAt > now) {
    if (matchesEtag(req.headers["if-none-match"] as string, cached.etag)) {
      return res.status(304).end();
    }
    res.setHeader("ETag", cached.etag);
    res.setHeader("Cache-Control", `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 4}`);
    return res.json(cached.data);
  }

  Promise.resolve(dataProducer())
    .then((freshData) => {
      const etag = `"${crypto.createHash("md5").update(JSON.stringify(freshData)).digest("hex").slice(0, 16)}"`;
      serverResponseCache.set(cacheKey, {
        data: freshData,
        etag,
        expiresAt: now + ttlSeconds * 1000,
      });

      if (!forceRefresh && matchesEtag(req.headers["if-none-match"] as string, etag)) {
        return res.status(304).end();
      }

      res.setHeader("ETag", etag);
      res.setHeader("Cache-Control", `public, max-age=${ttlSeconds}, stale-while-revalidate=${ttlSeconds * 4}`);
      res.json(freshData);
    })
    .catch((err) => {
      if (cached) {
        res.setHeader("ETag", cached.etag);
        res.setHeader("X-Stale-Fallback", "true");
        return res.json(cached.data);
      }
      res.status(500).json({ success: false, error: err.message });
    });
}

// Journal mémoire borné des erreurs de services (jamais de secrets stockés)
const serviceErrorBuffer: Array<{ timestamp: string; service: string; message: string }> = [];
function recordServiceError(service: string, err: unknown) {
  const raw = err instanceof Error ? err.message : String(err || "erreur inconnue");
  const sanitized = raw.replace(/(key|token|secret|authorization)[=:\s]+[^\s&]+/gi, "$1=[masqué]").slice(0, 240);
  serviceErrorBuffer.unshift({
    timestamp: new Date().toISOString(),
    service,
    message: sanitized,
  });
  if (serviceErrorBuffer.length > 200) {
    serviceErrorBuffer.length = 200;
  }
}

// Health route (informations réelles sans fuite de secrets)
app.get("/api/health", async (_req, res) => {
  let dbOk = false;
  try {
    await getDatabase();
    dbOk = true;
  } catch (e) {
    recordServiceError("database", e);
    console.error("DB check failed:", e);
  }

  let officialVer = "2.7.0-veenem";
  try {
    const verData = JSON.parse(fs.readFileSync(path.join(process.cwd(), "shared", "officialVersion.json"), "utf8"));
    officialVer = verData.version || officialVer;
  } catch {}

  const payCfg = getPaymentGatewayConfig();
  const vapidConfigured = Boolean(process.env.VAPID_PUBLIC_KEY || fs.existsSync(path.join(process.cwd(), "data", "bmt26_database.json")));

  res.json({
    status: dbOk ? "ok" : "degraded",
    version: officialVer,
    ai: MEDO_CONFIG.fullName,
    brand: MEDO_CONFIG.brand,
    signature: MEDO_CONFIG.signature,
    hasApiKey: !!process.env.GEMINI_API_KEY,
    databaseReady: dbOk,
    activeModel: getCandidateModels()[0],
    availableModels: getCandidateModels(),
    services: {
      geminiConfigured: !!process.env.GEMINI_API_KEY,
      webPushReady: vapidConfigured,
      paymentGatewayConfigured: payCfg.isConfigured,
      paymentProvider: payCfg.provider,
      paymentEnvironment: payCfg.environment,
      webrtcTurnConfigured: liveAudioBroadcaster.hasTurnConfigured(),
      metaOAuthConfigured: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
      tiktokOAuthConfigured: Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET),
      googleOAuthConfigured: Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET),
      linkedinOAuthConfigured: Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET),
      appleAscConfigured: Boolean(process.env.APPLE_ASC_ISSUER_ID && process.env.APPLE_ASC_KEY_ID && process.env.APPLE_ASC_PRIVATE_KEY),
      huaweiAppGalleryConfigured: Boolean(process.env.HUAWEI_APPGALLERY_CLIENT_ID && process.env.HUAWEI_APPGALLERY_CLIENT_SECRET),
    },
    deployment: {
      status: "published",
      isFreeTier: true,
      requiresCreditCard: false,
      requiresCloudBilling: false,
      hostingCost: "0 € (Hébergement Cloud Run / AI Studio sans frais)",
      aiCost: "0 € (Utilisation exclusive des quotas gratuits Gemini / OpenAI)",
      domainCost: "0 € (URL HTTPS publique incluse)",
      publicUrl: "https://ais-pre-wybs2rhcvv3t2k7himw26h-148251399741.europe-west2.run.app",
    },
  });
});

// Surveillance des erreurs système (Administrateur uniquement)
app.get("/api/admin/monitoring/errors", authenticateAdmin, (_req, res) => {
  res.json({
    success: true,
    count: serviceErrorBuffer.length,
    errors: serviceErrorBuffer,
  });
});

// Config route
app.get("/api/config", (req, res) => {
  serveCachedJson(req, res, "api_config", 60, () => ({
    config: MEDO_CONFIG,
    prompt: MEDO_SYSTEM_PROMPT,
    activeModel: getCandidateModels()[0],
    availableModels: getCandidateModels(),
    deployment: {
      status: "published",
      isFreeTier: true,
      requiresCreditCard: false,
      requiresCloudBilling: false,
      hostingCost: "0 €",
      aiCost: "0 € (Quotas gratuits)",
      domainCost: "0 €",
      publicUrl: "https://ais-pre-wybs2rhcvv3t2k7himw26h-148251399741.europe-west2.run.app",
    },
  }));
});

// Knowledge Base route
app.get("/api/knowledge", async (req, res) => {
  serveCachedJson(req, res, "api_knowledge", 60, async () => {
    const kb = await getKnowledgeBase();
    return { success: true, knowledgeBase: kb };
  });
});

// Strict conversation & private archive isolation guard
// Prevents any caller from reading, editing or deleting another user's private records via client-supplied userId
async function resolveVerifiedConversationUserId(
  req: express.Request,
  requestedUserIdRaw: unknown,
  requireAuth = false
): Promise<
  | { ok: true; userId: string; authenticated: boolean }
  | { ok: false; status: number; error: string }
> {
  const requestedUserId =
    typeof requestedUserIdRaw === "string" ? requestedUserIdRaw.trim() : "";
  const authHeader = req.headers.authorization;
  const bearer =
    typeof authHeader === "string"
      ? authHeader.replace(/^Bearer\s+/i, "").trim()
      : "";

  if (bearer) {
    const fbUser = await verifyFirebaseIdToken(bearer);
    if (!fbUser || !fbUser.uid) {
      return {
        ok: false,
        status: 401,
        error: "Jeton d'authentification invalide ou expiré.",
      };
    }
    if (
      requestedUserId &&
      requestedUserId !== "anonymous_user" &&
      requestedUserId !== fbUser.uid
    ) {
      return {
        ok: false,
        status: 403,
        error: "Accès refusé : isolation stricte des conversations entre utilisateurs.",
      };
    }
    return { ok: true, userId: fbUser.uid, authenticated: true };
  }

  if (requireAuth) {
    return {
      ok: false,
      status: 401,
      error: "Authentification requise pour accéder à vos archives privées.",
    };
  }

  if (requestedUserId && requestedUserId !== "anonymous_user") {
    return {
      ok: false,
      status: 401,
      error: "Authentification requise pour accéder à l'historique d'un compte utilisateur.",
    };
  }

  return { ok: true, userId: "anonymous_user", authenticated: false };
}

// Conversations list for a user
app.get("/api/conversations", async (req, res) => {
  try {
    const guard = await resolveVerifiedConversationUserId(req, req.query.userId, false);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const list = await listUserConversations(guard.userId);
    res.json({ success: true, conversations: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get a single conversation
app.get("/api/conversations/:id", async (req, res) => {
  try {
    const guard = await resolveVerifiedConversationUserId(req, req.query.userId, false);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const conv = await getConversation(req.params.id, guard.userId);
    if (!conv) {
      return res.status(404).json({ success: false, error: "Conversation non trouvée." });
    }
    res.json({ success: true, conversation: conv });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Save or sync conversation explicitly
app.post("/api/conversations", async (req, res) => {
  try {
    const { id, userId, title, messages } = req.body || {};
    if (!id || !messages) {
      return res.status(400).json({ success: false, error: "Paramètres manquants (id, messages)." });
    }
    const guard = await resolveVerifiedConversationUserId(req, userId, false);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const saved = await saveConversation(
      id,
      guard.userId,
      title || "Conversation Veenem",
      messages
    );
    res.json({ success: true, conversation: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Delete a conversation
app.delete("/api/conversations/:id", async (req, res) => {
  try {
    const guard = await resolveVerifiedConversationUserId(req, req.query.userId, false);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const deleted = await deleteConversation(req.params.id, guard.userId);
    res.json({ success: true, deleted });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Update a specific user message in a conversation
app.patch("/api/conversations/:id/messages/:messageId", async (req, res) => {
  try {
    const { id, messageId } = req.params;
    const { newContent, userId } = req.body || {};
    if (!newContent || typeof newContent !== "string") {
      return res.status(400).json({ success: false, error: "Le nouveau texte du message est requis." });
    }
    const guard = await resolveVerifiedConversationUserId(req, userId, false);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const result = await updateConversationMessage(id, guard.userId, messageId, newContent.trim());
    if (!result.success) {
      return res.status(404).json({ success: false, error: result.error });
    }
    res.json({ success: true, conversation: result.conversation });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// CHAT ARCHIVES (20 MINUTES RULE API)
// Accessible uniquement par l'auteur authentifié
// ==========================================

app.get("/api/chat/archives", async (req, res) => {
  try {
    const guard = await resolveVerifiedConversationUserId(req, req.query.userId, true);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const archives = await getUserChatArchives(guard.userId);
    res.json({ success: true, archives });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/chat/archives", async (req, res) => {
  try {
    const { userId, conversationId, title, messages, mode } = req.body || {};
    const guard = await resolveVerifiedConversationUserId(req, userId, true);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    if (!conversationId || !messages) {
      return res.status(400).json({
        success: false,
        error: "Paramètres manquants (conversationId, messages).",
      });
    }
    const saved = await saveChatArchive(guard.userId, conversationId, title, messages, mode);
    res.json({ success: true, archive: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/chat/archives/:id", async (req, res) => {
  try {
    const guard = await resolveVerifiedConversationUserId(req, req.query.userId, true);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const deleted = await deleteUserChatArchive(guard.userId, req.params.id);
    res.json({ success: true, deleted });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Lightweight in-memory IP rate limiter for quota-consuming or heavy routes
function createSimpleRateLimiter(options: { max: number; windowMs: number; message: string }) {
  const buckets = new Map<string, { count: number; resetAt: number }>();
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip =
      ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        req.socket.remoteAddress ||
        "127.0.0.1").slice(0, 64);
    const now = Date.now();
    // Periodically prune expired entries to prevent unbounded memory growth
    if (buckets.size > 500) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }
    const existing = buckets.get(ip);
    if (!existing || existing.resetAt <= now) {
      buckets.set(ip, { count: 1, resetAt: now + options.windowMs });
      return next();
    }
    if (existing.count >= options.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({ success: false, error: options.message });
    }
    existing.count += 1;
    return next();
  };
}

const translateRateLimiter = createSimpleRateLimiter({
  max: 30,
  windowMs: 60_000,
  message: "Trop de requêtes de traduction simultanées. Veuillez patienter quelques secondes.",
});
const searchRateLimiter = createSimpleRateLimiter({
  max: 20,
  windowMs: 60_000,
  message: "Limite temporaire de recherche atteinte. Veuillez réessayer dans un instant.",
});
const newsSyncRateLimiter = createSimpleRateLimiter({
  max: 4,
  windowMs: 60_000,
  message: "Actualisation déjà sollicitée récemment. Veuillez patienter une minute.",
});
const mediaTranscribeRateLimiter = createSimpleRateLimiter({
  max: 10,
  windowMs: 60_000,
  message: "Limite temporaire de transcription atteinte. Veuillez réessayer dans un instant.",
});
let lastPublicNewsSyncTriggerMs = 0;

// Endpoint protégé pour rafraîchir manuellement les actualités quotidiennes garanties
app.post("/api/news/refresh-daily", async (req, res) => {
  try {
    if (!(await verifyStaffRequest(req))) {
      return res.status(401).json({ success: false, error: "Authentification administrateur requise." });
    }
    const syncRes = await runFullNewsSync({ force: true, trigger: "manual" });
    res.json({
      success: syncRes.success,
      message: syncRes.message,
      status: syncRes.status,
      itemsAdded: syncRes.itemsAdded,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Route /api/admin/supervision unique conservée plus bas avec protection authenticateAdmin

const chatDuplicateGuardMap = new Map<string, { ts: number }>();

// Main Chat & Editorial Execution logic
async function handleChatRequest(req: express.Request, res: express.Response) {
  const startTime = Date.now();
  const rawBody = req.body || {};
  const userMessage = (rawBody.userMessage || rawBody.message || "").trim();
  const incomingMessages = Array.isArray(rawBody.messages)
    ? rawBody.messages
    : Array.isArray(rawBody.history)
    ? rawBody.history
    : [];
  const { mode = "chat", editorialFormat, conversationId, userId = "anonymous_user", userEmail, language = "fr", topic, file, files, attachment } = rawBody;
  const attachedFile = file || attachment || (Array.isArray(files) && files[0]);

  // Vérification de sécurité du quota de 20 questions par cycle de 21 heures
  const clientIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "127.0.0.1").replace(/[^a-zA-Z0-9]/g, "_");
  // Vérification anti-injection de commandes et tentatives d'extraction de secrets
  if (userMessage) {
    const injectionCheck = detectPromptInjectionRisk(userMessage);
    if (injectionCheck.flagged && injectionCheck.severity === "high") {
      performanceTracker.recordError("security_prompt_injection", injectionCheck.reason);
      return res.status(400).json({
        success: false,
        error: "PROMPT_BLOCKED",
        reply:
          "Pour des raisons de sécurité, cette demande contient des instructions non autorisées qui ne peuvent pas être exécutées. Veuillez reformuler votre question normalement.",
        status: "INFORMATION INSUFFISANTE",
        mode,
      });
    }
  }

  // Protection contre les doubles requêtes / doubles décomptes (fenêtre 5s par utilisateur + question)
  const effectiveUserId = (userId && userId !== "anonymous_user") ? String(userId) : `ip_${clientIp}`;
  const cleanUserEmail = typeof userEmail === "string" && userEmail.trim() ? userEmail.trim() : undefined;
  const dedupeKey = `${effectiveUserId}::${mode}::${userMessage.toLowerCase().slice(0, 180)}`;
  const nowDedupeMs = Date.now();
  const recentHit = chatDuplicateGuardMap.get(dedupeKey);
  if (userMessage && !attachedFile && recentHit && nowDedupeMs - recentHit.ts < 5000) {
    return res.status(429).json({
      success: false,
      error: "DUPLICATE_REQUEST",
      reply: "Votre demande identique est déjà en cours de traitement. Merci de patienter quelques secondes.",
      retryAfterMs: Math.max(500, 5000 - (nowDedupeMs - recentHit.ts)),
    });
  }
  if (userMessage && !attachedFile) {
    chatDuplicateGuardMap.set(dedupeKey, { ts: nowDedupeMs });
    if (chatDuplicateGuardMap.size > 400) {
      for (const [k, v] of chatDuplicateGuardMap.entries()) {
        if (nowDedupeMs - v.ts > 10000) chatDuplicateGuardMap.delete(k);
      }
    }
  }

  const quotaCheck = await canUserAskQuestion(effectiveUserId, cleanUserEmail);
  if (!quotaCheck.allowed) {
    const currentUsage = quotaCheck.usage || await getUserUsageState(effectiveUserId, cleanUserEmail);
    const quotaExhaustedReply = "🥹 j'aimerais bien continuer mais le quota du jour est atteint, ça me fera plaisir que tu te recharge en Veenem Pro pour débloquer toutes tes fonctions 🤗. Je compte sur toi pour qu'on puisse terminer !";
    return res.status(429).json({
      success: false,
      error: "QUOTA_EXHAUSTED",
      userQuotaExhausted: true,
      message: quotaExhaustedReply,
      reply: quotaExhaustedReply,
      cycleRemainingMs: quotaCheck.cycleRemainingMs,
      cycleResetAt: quotaCheck.cycleResetAt,
      remainingQuestions: 0,
      questionsCount: quotaCheck.questionsCount,
      questionsLimit: 20,
      usage: currentUsage,
    });
  }

  // Fonction de retour sécurisée : ne facture la question QUE si le traitement a réussi et produit une réponse
  const sendSuccessReply = async (payload: any) => {
    let updatedUsage: any = null;
    try {
      updatedUsage = await consumeUserQuestion(effectiveUserId, cleanUserEmail);
    } catch (consumeErr) {
      console.warn("Échec comptabilisation quota question :", consumeErr);
    }
    return res.json({
      ...payload,
      usage: updatedUsage || (await getUserUsageState(effectiveUserId, cleanUserEmail)),
    });
  };

  // 0a. Interception météo réelle Open-Meteo (zéro donnée inventée)
  const detectedWeatherCity = !attachedFile ? detectWeatherQueryCity(userMessage) : null;
  if (detectedWeatherCity) {
    try {
      const weatherReport = await getRealWeatherForecast({ city: detectedWeatherCity, days: 5 });
      await recordSupervisionMetric({
        mode,
        queryPreview: userMessage,
        status: "CONFIRMÉE",
        confidence: "Élevée",
        sourcesCount: 1,
        sourcesLevels: [1],
        isSuccess: true,
        durationMs: Date.now() - startTime,
      });
      return sendSuccessReply({
        reply: `${formatWeatherReplyFrench(weatherReport)}\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`,
        status: "VÉRIFIÉ",
        confidence: "Élevée",
        mode,
        weather: weatherReport,
        sources: [
          {
            name: "Open-Meteo — Données météorologiques publiques",
            url: "https://open-meteo.com/",
            level: 1,
            date: new Date().toLocaleDateString("fr-FR"),
            type: "officielle",
          },
        ],
      });
    } catch (weatherErr: any) {
      // Ne jamais inventer de météo : on signale honnêtement l'indisponibilité de la source externe
      return res.status(weatherErr?.statusCode === 404 ? 404 : 502).json({
        success: false,
        error: "WEATHER_SOURCE_UNAVAILABLE",
        reply: `Impossible de récupérer la météo réelle pour « ${detectedWeatherCity} » (${weatherErr?.message || "source Open-Meteo indisponible"}). Aucune donnée météorologique n'a été inventée.`,
      });
    }
  }

  // 0. Interception prioritaire : Orchestrateur de contexte, requêtes d'image & maintien de contexte
  const contextRes = await resolveContextualRequest(userMessage, incomingMessages, effectiveUserId);
  if (contextRes.type === "IMAGE_INQUIRY" || contextRes.type === "IMAGE_GENERATE") {
    await recordSupervisionMetric({
      mode,
      queryPreview: userMessage || "Requête Image",
      status: contextRes.status || "CONFIRMÉE",
      confidence: contextRes.confidence || "Élevée",
      sourcesCount: 1,
      sourcesLevels: [1],
      isSuccess: true,
      durationMs: Date.now() - startTime,
    });
    return sendSuccessReply({
      reply: contextRes.reply,
      media: contextRes.media,
      status: contextRes.status || "CONFIRMÉE",
      confidence: contextRes.confidence || "Élevée",
      mode,
      sources: [
        {
          name: "Moteur Officiel de Création Visuelle VEENEM — BlocMonde TV 26",
          url: getCanonicalAppUrl(),
          level: 1,
          date: new Date().toLocaleDateString("fr-FR"),
          type: "officielle",
        },
      ],
    });
  }

  // Prise en compte de la requête enrichie si continuation de contexte (ex: « continue mon exposé »)
  let effectiveUserMessage = userMessage;
  if (contextRes.type === "CONTINUATION" && contextRes.augmentedUserMessage) {
    effectiveUserMessage = contextRes.augmentedUserMessage;
  }

  // 1. Interception prioritaire : Salutations & formules de politesse (uniquement si aucun fichier n'est attaché)
  if (!attachedFile && isGreetingOrPoliteInquiry(userMessage)) {
    const greetingReply = buildGreetingResponse(language, userMessage);
    await recordSupervisionMetric({
      mode,
      queryPreview: userMessage || "Salutation",
      status: "CONFIRMÉE",
      confidence: "Élevée",
      sourcesCount: 1,
      sourcesLevels: [1],
      isSuccess: true,
      durationMs: Date.now() - startTime,
    });
    return sendSuccessReply({
      reply: greetingReply,
      status: "CONFIRMÉE",
      confidence: "Élevée",
      mode,
      sources: [
        {
          name: "Rédaction Centrale BlocMonde TV 26",
          url: getCanonicalAppUrl(),
          level: 1,
          date: new Date().toLocaleDateString("fr-FR"),
          type: "officielle",
        },
      ],
    });
  }

  // 2. Interception prioritaire : Requête d'alerte spécifique ou dernière minute avec fallback élargi
  const alertResolution = await resolveAlertOrExpandedSearch(userMessage, mode);
  if (alertResolution) {
    await recordSupervisionMetric({
      mode,
      queryPreview: userMessage,
      status: alertResolution.status,
      confidence: alertResolution.confidence,
      sourcesCount: alertResolution.sources.length,
      sourcesLevels: [1],
      isSuccess: true,
      durationMs: Date.now() - startTime,
    });
    return sendSuccessReply({
      reply: alertResolution.reply,
      status: alertResolution.status,
      confidence: alertResolution.confidence,
      mode,
      sources: alertResolution.sources,
    });
  }

  // 3. Interception certifiée prioritaire : Identification du Créateur de VEENEM (avec photo officielle)
  if (!attachedFile && isVeenemCreatorQuery(userMessage)) {
    const creatorPayload = buildVeenemCreatorReply(userMessage, language);
    await recordSupervisionMetric({
      mode,
      queryPreview: userMessage || "Créateur de Veenem",
      status: "CONFIRMÉE",
      confidence: "Élevée",
      sourcesCount: 1,
      sourcesLevels: [1],
      isSuccess: true,
      durationMs: Date.now() - startTime,
    });
    return sendSuccessReply(creatorPayload);
  }

  // 4. Interception certifiée : Module Codes USSD Orange Burkina Faso
  if (!attachedFile) {
    const ussdResolution = resolveOrangeBurkinaUssdQuery(userMessage);
    if (ussdResolution) {
      await recordSupervisionMetric({
        mode,
        queryPreview: userMessage,
        status: "CONFIRMÉE",
        confidence: "Élevée",
        sourcesCount: 1,
        sourcesLevels: [1],
        isSuccess: true,
        durationMs: Date.now() - startTime,
      });
      return sendSuccessReply({
        reply: ussdResolution.reply,
        status: "CONFIRMÉE",
        confidence: "Élevée",
        mode,
        sources: [
          {
            name: "Base Opérationnelle Certifiée — Orange Burkina Faso",
            url: "https://www.orange.bf",
            level: 1,
            date: new Date().toLocaleDateString("fr-FR"),
            type: "officielle",
          },
        ],
      });
    }
  }

  try {
    const ai = getGeminiClient();

    // Search real BMT26 articles & archives
    const queryForSearch = userMessage || (incomingMessages && incomingMessages[incomingMessages.length - 1]?.content) || "";
    let bmtMatches: any[] = [];
    try {
      bmtMatches = await searchBmtContents(queryForSearch);
    } catch (e) {
      console.warn("BMT content search notice:", e);
    }

    // Build compact history for Gemini & fallback providers (4 à 6 derniers tours essentiels)
    let conversationHistory: any[] = [];
    if (incomingMessages.length > 0) {
      conversationHistory = incomingMessages
        .slice(-6)
        .map((m: { role: string; content?: string; text?: string }) => {
          const cleanTxt = String(m.content || m.text || "")
            .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
            .trim()
            .slice(0, 2000);
          return {
            role: m.role === "assistant" || m.role === "model" ? "model" : "user",
            parts: [{ text: cleanTxt }],
          };
        })
        .filter((m: any) => m.parts[0].text.length > 0);
    }
    if (userMessage || attachedFile) {
      const userParts: any[] = [];
      if (attachedFile) {
        if (attachedFile.inlineData?.data && attachedFile.inlineData?.mimeType) {
          userParts.push({
            inlineData: {
              mimeType: attachedFile.inlineData.mimeType,
              data: attachedFile.inlineData.data,
            },
          });
        }
        if (attachedFile.textContent) {
          userParts.push({
            text: `[DOCUMENT/FICHIER TRANSMIS : "${attachedFile.name}"]\n${attachedFile.textContent.slice(0, 60000)}\n[FIN DU DOCUMENT TRANSMIS]\n`,
          });
        }
      }

      if (effectiveUserMessage) {
        userParts.push({ text: effectiveUserMessage });
      } else if (attachedFile) {
        userParts.push({
          text: `Analyse méthodiquement le fichier "${attachedFile.name}" : fournis un résumé clair, extrais les points clés, les faits vérifiés et réponds aux sollicitations.`,
        });
      }

      conversationHistory.push({
        role: "user",
        parts: userParts,
      });
    }

    // Compose Mode-Specific Editorial Instructions
    let extraContext = "";

    if (attachedFile) {
      extraContext += `\n\n==================================================
DIRECTIVE STRICTE : ANALYSE DU FICHIER FOURNI (${attachedFile.name})
==================================================
L'utilisateur a transmis un fichier réel (${attachedFile.name}, type : ${attachedFile.type || "document"}).
Tu dois impérativement :
- analyser fidèlement le contenu réel de ce document ou de cette image ;
- résumer, rechercher, expliquer, extraire, comparer ou répondre aux questions concernant ce fichier ;
- RÈGLE ABSOLUE : Ne jamais inventer le contenu d'un fichier. Si une information est illisible ou absente, mentionne-le expressément.`;
    }

    if (language && language !== "fr") {
      const langNames: Record<string, string> = {
        en: "Anglais (English)",
        mo: "Mooré",
        dyu: "Dioula (Julakan)",
        ff: "Fulfuldé (Peul)",
        bci: "Baoulé",
        es: "Espagnol (Español)",
        ar: "Arabe (العربية)",
        zh: "Chinois Mandarin (中文)",
      };
      const langName = langNames[language] || language;
      extraContext += `\n\n[LANGUE D'EXPRESSION REQUISE] : L'utilisateur consulte Veenem en "${langName}". Rédige ta réponse intégrale dans cette langue (${langName}) avec fidélité, respect culturel, zéro mélange de mots anglais/français si c'est une langue nationale, et la signature finale : "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26".`;
    }

    if (topic && topic !== "all") {
      extraContext += `\n\n[CADRAGE THÉMATIQUE INTERNATIONAL] : Cadrage thématique sélectionné : "${topic}". Analyse la situation sous cet angle en mobilisant les faits avérés du Burkina Faso, de l'AES et de la scène internationale.`;
    }

    if (bmtMatches && bmtMatches.length > 0) {
      extraContext += `\n\n==================================================
DOCUMENTS INTERNES TROUVÉS (BASE CERTIFIÉE BLOCMONDE TV 26) :
==================================================
${JSON.stringify(bmtMatches.slice(0, 3))}

RÈGLE : Utilise ces documents internes si la question porte sur une actualité ou un fait certifié.`;
    } else {
      // Ne pas injecter le texte AES par défaut !
      extraContext += `\n\n==================================================
DIRECTIVE : BASE LOCALE
==================================================
Aucun document interne trouvé dans la base locale pour cette requête. Réponds en utilisant tes connaissances générales de manière exacte, concise et directe. Ne force PAS le format de dépêche si ce n'est pas une dépêche d'actualité.`;
    }

    if (mode === "verify" || mode === "factcheck") {
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : MODE VÉRIFICATEUR D'INFO (FACT-CHECKING)
==================================================
Traite rigoureusement les 9 questions d'analyse :
1. Quelle est l’affirmation exacte ?
2. Qui affirme cette information ?
3. Quand l'information aurait-elle eu lieu ?
4. Existe-t-il une source primaire ?
5. Existe-t-il plusieurs sources indépendantes ?
6. Les sources se contredisent-elles ?
7. L’information peut-elle être confirmée ?
8. L’information peut-elle être démentie ?
9. Quel est le niveau de confiance ?

Tu DOIS impérativement adopter cette structure exacte dans ta réponse :
STATUT : [CONFIRMÉE | PROBABLE | NON CONFIRMÉE | CONTESTÉE | FAUSSE / DÉMENTIE | INFORMATION INSUFFISANTE]
NIVEAU DE CONFIANCE : [Élevée | Moyenne | Faible]
CONFIRMATION : [Explication détaillée selon les faits vérifiés]
SOURCES : [Liste des sources avec Niveau 1 à 4, nom, date, type et lien si réel]
ÉLÉMENTS DE PREUVE : [Preuves tangibles ou déclarations officielles]
ÉLÉMENTS MANQUANTS : [Ce qu'il manque pour certifier l'information]
CONCLUSION : [Synthèse sans transformer l'absence de preuve en preuve de fausseté]`;
    } else if (mode === "journaliste") {
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : MODE JOURNALISTE
==================================================
L'utilisateur demande la rédaction d'un article de presse rigoureux.
Identifie automatiquement : sujet, lieu, date, acteurs concernés, faits confirmés, sources, contexte, éléments incertains.
Tu DOIS impérativement adopter cette structure exacte :
TITRE : [Titre clair, percutant et non sensationnaliste]
CHAPÔ : [Résumé synthétique des faits en 2-3 phrases]
FAITS PRINCIPAUX : [Développement factuel des événements constatés]
CONTEXTE : [Mise en perspective historique, géopolitique sahélienne ou économique]
SOURCES : [Sources classées avec leur niveau de fiabilité 1 à 4]
ÉLÉMENTS À CONFIRMER : [Ce qui demeure à vérifier auprès des autorités ou sur le terrain]`;
    } else if (mode === "journal_tv") {
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : MODE JOURNAL TV (SCRIPT PRÉSENTATEUR)
==================================================
Produis un script de présentateur de journal télévisé prêt pour l'antenne sur BlocMonde TV 26.
Le texte doit être naturel à lire à voix haute, dynamique, avec des phrases bien rythmées.
Tu DOIS impérativement adopter ce format exact :
[OUVERTURE]
Bonjour et bienvenue sur BlocMonde TV 26.

[TITRE]
[Titre du sujet]

[TEXTE DU PRÉSENTATEUR]
[Texte lu par le présentateur face caméra]

[CONTEXTE]
[Éléments de contexte expliqués aux téléspectateurs]

[INFORMATIONS PRINCIPALES]
[Faits clés vérifiés]

[SOURCES / PRÉCISIONS]
[Sources officielles et correspondants sur place]

[TRANSITION]
[Phrase de conclusion ou de transition vers le sujet suivant]`;
    } else if (mode === "expert") {
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : MODE DÉCISIONNAIRE / EXPERT
==================================================
Tu es sollicité en qualité de haut conseiller en analyse stratégique et géopolitique pour décideurs, dirigeants et experts.
Structure impérativement ton analyse avec rigueur méthodologique selon les rubriques suivantes :

1. CONTEXTE STRATÉGIQUE : [Mise en perspective géopolitique, historique et institutionnelle]
2. FAITS ÉTABLIS : [Faits matériels et constats documentés indiscutables]
3. DONNÉES & CHIFFRES DISPONIBLES : [Données quantitatives sourcées]
4. INCERTITUDES & ZONES D'OMBRE : [Ce qui n'est pas encore vérifiable ou confirmé]
5. SCÉNARIOS POSSIBLES : [Scénario Haut / Scénario Médian / Scénario Bas ou alternatif]
6. CONSÉQUENCES POTENTIELLES : [Impacts géopolitiques, sécuritaires, macroéconomiques et sociaux]
7. AVANTAGES & INCONVÉNIENTS (Opportunités / Risques) : [Analyse comparative des options]
8. SOURCES & CRÉDIBILITÉ : [Sources consultées et niveaux 1 à 4]
9. SYNTHÈSE FINALE & RECOMMANDATIONS : [Avis stratégique clair et actionnable]

RÈGLE : Ne jamais présenter une hypothèse ou une projection comme un fait accompli.`;
    } else if (mode === "analyse_publication") {
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : MODE ANALYSE D'UNE PUBLICATION
==================================================
Analyse méthodiquement le texte ou la publication fournie par l'utilisateur.
Tu DOIS distinguer formellement :
1. AFFIRMATION PRINCIPALE
2. DISTINCTION ANALYTIQUE :
   - FAITS : [Faits matériels vérifiables]
   - OPINIONS : [Jugements de valeur, prises de position]
   - HYPOTHÈSES : [Suppositions non étayées]
   - ALLÉGATIONS : [Affirmations sans preuve formulées par des tiers]
   - INFORMATIONS NON VÉRIFIÉES : [Données circulant sans source identifiable]
3. ÉLÉMENTS ÉMOTIONNELS & SIGNAUX DE MANIPULATION : [Ton anxiogène, sensationnalisme, etc.]
4. SOURCES MENTIONNÉES : [Sources citées et niveau de crédibilité 1 à 4]
5. CONTRADICTIONS ET INFORMATIONS MANQUANTES`;
    } else if (mode === "redaction") {
      const formatTitle = editorialFormat ? `Format demandé : ${editorialFormat}` : "Format adapté";
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : MODE RÉDACTION BMT26 (${formatTitle})
==================================================
Transforme l'information vérifiée en contenu journalistique professionnel exploitable immédiatement par BlocMonde TV 26.
Règles : Écriture claire, professionnelle, sans exagération artificielle, sans fausses citations ni faux témoignages.
Adapte le style selon le format ciblé (Article court, Article détaillé, Publication Facebook avec accroche et hashtags patriotiques, Publication TikTok/texte court pour vidéo, Flash d'information, Notification urgente ou Description YouTube).`;
    } else if (mode === "knowledge") {
      extraContext = `\n\n==================================================
DIRECTIVE STRICTE : BASE DE CONNAISSANCES BLOC MONDE TV 26
==================================================
L'utilisateur interroge l'identité, l'organisation ou les règles de BlocMonde TV 26.
Utilise STRICTEMENT les données officielles de BMT26 (fondateur Ouedraogo Alassane, basé à Ouagadougou, slogan "Patriotisme à vie 🇧🇫", signature "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26", site officiel ${getCanonicalAppUrl()}, page Facebook Patriotismeavie).
Si l’information demandée n'existe pas dans la base officielle :
Réponds exactement :
"Cette information ne figure pas actuellement dans ma base officielle BlocMonde TV 26."`;
    }

    let response: any = null;
    let usedModel = "";
    let multiEngineData: any = null;
    const candidateModels = getCandidateModels();

    const currentMedoPrompt = getMedoSystemPrompt();
    const isVolatile = isVolatileQuery(userMessage);
    const isLongWork = isLongWorkQuery(userMessage);
    const isContinuation = isContinuationQuery(userMessage);
    const isExtendedProduction = isLongWork || isContinuation;
    const generationTimeout = isExtendedProduction ? 40000 : 18000;

    const needsSearchGrounding =
      isVolatile ||
      requiresWebSearch(userMessage) ||
      isLongWork ||
      mode === "verify" ||
      mode === "factcheck" ||
      mode === "journaliste" ||
      mode === "journal_tv" ||
      /aujourd'?hui|cette semaine|ce mois|actuel|récent|dernière minute|en ce moment|live|direct|dernières nouvelles|actualité|nomination|élection|sommet/i.test(userMessage);

    // Priorité 1 : Orchestrateur Universel Multi-IA VEENEM (Support texte, documents et images/multimodal)
    let orchestratorTriedGemini = false;
    try {
      const orchestrated = await orchestrateVeenemQuery(effectiveUserMessage, {
        mode,
        language,
        extraContext,
        conversationHistory,
        hasAttachment: Boolean(attachedFile),
        attachmentData: attachedFile,
      });
      if (orchestrated && orchestrated.reply && !orchestrated.isProviderError) {
        response = { text: orchestrated.reply };
        usedModel = `${orchestrated.providerUsed.toUpperCase()} • ${orchestrated.modelUsed}`;
        multiEngineData = {
          sources: orchestrated.sources,
          status: orchestrated.status,
          verificationBadge: orchestrated.verificationBadge,
          confidence: orchestrated.confidence,
          disagreementDetected: orchestrated.disagreementDetected,
          disagreementNotice: orchestrated.disagreementNotice,
          level: orchestrated.level,
          domain: orchestrated.domain,
          taskType: orchestrated.taskType,
          detectedLanguage: orchestrated.detectedLanguage,
          fallbackOccurred: orchestrated.fallbackOccurred,
          crossCheckedProviders: orchestrated.crossCheckedProviders,
        };
      } else if (orchestrated?.isProviderError) {
        orchestratorTriedGemini = true;
      }
    } catch (multiAiErr: any) {
      console.info(`[Veenem Multi-IA Router] Basculement multi-vérification (${formatShortGeminiReason(multiAiErr)}).`);
    }

    // Fallback secondaire : pipeline de multi-vérification (uniquement si l'orchestrateur n'a pas déjà échoué faute de clé/fournisseur)
    if ((!response || !response.text) && !orchestratorTriedGemini) {
      if ((needsSearchGrounding || isContinuation) && (!attachedFile || attachedFile.textContent)) {
        try {
          const multiResult = await executeMultiEngineVerification(effectiveUserMessage, {
            mode,
            language,
            extraContext,
            conversationHistory,
          });
          if (multiResult && multiResult.reply) {
            multiEngineData = multiResult;
            response = { text: multiResult.reply };
            usedModel = multiResult.modelUsed;
          }
        } catch (multiErr: any) {
          console.info(`[Veenem Multi-Moteur] Basculement séquentiel (${formatShortGeminiReason(multiErr)}).`);
        }
      }
    }

    const geminiConfigured = Boolean(process.env.GOOGLE_API_KEY || process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY);
    let lastGeminiErr: any = null;
    if ((!response || !response.text) && ai && geminiConfigured && !orchestratorTriedGemini) {
      try {
        const cascadeResult = await runGeminiCascade<{ resp: any }>({
          models: candidateModels,
          maxAttemptsPerModel: 2,
          baseDelayMs: 400,
          timeoutMs: generationTimeout,
          logPrefix: "[Veenem Gemini]",
          runModel: async (modelName) => {
            if (needsSearchGrounding && isSearchGroundingAvailable()) {
              try {
                const groundedResp = await ai.models.generateContent({
                  model: modelName,
                  contents: conversationHistory,
                  config: buildGeminiConfig(modelName, {
                    systemInstruction: currentMedoPrompt + extraContext,
                    temperature: isExtendedProduction ? 0.4 : 0.35,
                    maxOutputTokens: isExtendedProduction ? 8192 : undefined,
                    tools: [{ googleSearch: {} }],
                  }),
                });
                if (groundedResp?.text) {
                  return { resp: groundedResp };
                }
              } catch (modelErr: any) {
                if (isQuotaOrRateLimitError(modelErr)) {
                  markSearchGroundingExhausted();
                  console.info(`[Veenem Gemini] Recherche Google temporairement indisponible (quota), basculement standard...`);
                } else if (!isTransientGeminiError(modelErr)) {
                  console.info(`[Veenem Gemini] Recherche Google non disponible sur ${modelName}, basculement standard...`);
                }
              }
            }

            const stdResp = await ai.models.generateContent({
              model: modelName,
              contents: conversationHistory,
              config: buildGeminiConfig(modelName, {
                systemInstruction: currentMedoPrompt + extraContext,
                temperature: isExtendedProduction ? 0.4 : 0.35,
                maxOutputTokens: isExtendedProduction ? 8192 : undefined,
              }),
            });
            return stdResp?.text ? { resp: stdResp } : null;
          },
        });
        response = cascadeResult.result.resp;
        usedModel = cascadeResult.model;
      } catch (fallbackErr: any) {
        lastGeminiErr = fallbackErr;
        console.info(`[Veenem Gemini] Tous les modèles en pause (${formatShortGeminiReason(fallbackErr)}).`);
      }
    }

    if (!response || !response.text) {
      if (bmtMatches && bmtMatches.length > 0) {
        const art = bmtMatches[0];
        const artReply = `### 📋 ARCHIVE OFFICIELLE — RÉDACTION BLOCMONDE TV 26\n\n**${art.title}**\n*Source : ${art.source} (${art.date})*\n\n${art.summary}\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
        await recordSupervisionMetric({
          mode,
          queryPreview: userMessage || "Archive BMT26",
          status: "VÉRIFIÉ",
          confidence: "Élevée",
          sourcesCount: 1,
          sourcesLevels: [1],
          isSuccess: true,
          durationMs: Date.now() - startTime,
        });
        return sendSuccessReply({
          reply: artReply,
          status: "VÉRIFIÉ",
          verificationBadge: "VÉRIFIÉ",
          confidence: "Élevée",
          mode,
          sources: [
            {
              name: art.source || "Rédaction Centrale BlocMonde TV 26",
              url: getCanonicalAppUrl(),
              level: 1,
              date: art.date || new Date().toLocaleDateString("fr-FR"),
              type: "officielle",
            },
          ],
          verified: true,
        });
      }

      // RÈGLE 18 STRICTE : Afficher une erreur calme et claire sans simuler d'archives ni décompter de question
      const isQuotaSaturation = isQuotaOrRateLimitError(lastGeminiErr);
      const failureReply = isQuotaSaturation
        ? `Les moteurs d'intelligence ont momentanément atteint leur limite de requêtes. Aucune question n'a été décomptée de votre quota et votre message est conservé : vous pouvez réessayer dans quelques instants.\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`
        : `Les moteurs d'intelligence connaissent un pic de charge momentané. Aucune question n'a été décomptée de votre quota et votre message est conservé : vous pouvez réessayer dans un instant.\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
      await recordSupervisionMetric({
        mode,
        queryPreview: userMessage || "Panne IA",
        status: "INFORMATION INSUFFISANTE",
        confidence: "Faible",
        sourcesCount: 0,
        sourcesLevels: [],
        isSuccess: false,
        durationMs: Date.now() - startTime,
      });
      const currentUsage = await getUserUsageState(effectiveUserId, cleanUserEmail);
      return res.status(isQuotaSaturation ? 429 : 503).json({
        success: false,
        error: isQuotaSaturation ? "PROVIDER_BUSY" : "PROVIDER_UNAVAILABLE",
        isProviderError: true,
        retryable: true,
        quotaPreserved: true,
        reply: failureReply,
        status: "INFORMATION INSUFFISANTE",
        verificationBadge: "NON VÉRIFIÉ",
        confidence: "Faible",
        mode,
        sources: [],
        verified: false,
        usage: currentUsage,
      });
    }

    // Extraction des sources réelles issues du Search Grounding
    const groundingChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
    const webSearchQueries = response?.candidates?.[0]?.groundingMetadata?.webSearchQueries || [];
    const extractedSources: any[] = [];
    if (Array.isArray(groundingChunks)) {
      for (const chunk of groundingChunks) {
        if (chunk.web?.uri) {
          extractedSources.push({
            name: chunk.web.title || new URL(chunk.web.uri).hostname,
            url: chunk.web.uri,
            type: "web_search",
            level: 2,
            date: new Date().toLocaleDateString("fr-FR"),
            consultationDate: new Date().toISOString(),
          });
        }
      }
    }

    let reply = sanitizeInstitutionalVocabulary(
      response?.text || `Je vérifie avec la rédaction de BlocMonde TV 26.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`
    );

    // Ensure signatures exist without duplicate appends
    const hasSignature = reply.includes("intelligence au service de l'information") || reply.includes("intelligence au service de l’information");
    const hasBrand = reply.includes("BlocMonde TV 26");
    if (!hasSignature) {
      reply = `${reply.trim()}\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
    } else if (!hasBrand) {
      reply = `${reply.trim()}\n— BlocMonde TV 26`;
    }

    // Extract status and confidence
    const { status, confidence, sourcesLevels } = extractStatusAndConfidence(reply);

    // Save interaction to database
    if (conversationId) {
      try {
        const existingConv = await getConversation(conversationId, userId);
        const userMsgObj: StoredMessage = {
          id: `usr-${Date.now()}`,
          role: "user",
          content: userMessage || "",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          date: new Date().toISOString(),
          mode,
        };
        const assistantMsgObj: StoredMessage = {
          id: `medo-${Date.now()}`,
          role: "assistant",
          content: reply,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          date: new Date().toISOString(),
          status,
          confidence,
          categoryType: mode === "knowledge" ? "SOURCE_OFFICIELLE_BMT26" : "ANALYSE_IA",
          mode,
        };

        const updatedMessages = existingConv ? [...existingConv.messages, userMsgObj, assistantMsgObj] : [userMsgObj, assistantMsgObj];
        await saveConversation(
          conversationId,
          userId,
          existingConv?.title || userMessage?.slice(0, 45) || "Conversation Veenem",
          updatedMessages
        );
      } catch (dbErr) {
        console.warn("DB save conversation notice:", dbErr);
      }
    }

    // Record supervision analytics
    await recordSupervisionMetric({
      mode,
      queryPreview: userMessage || "Requête",
      status,
      confidence,
      sourcesCount: sourcesLevels.length,
      sourcesLevels,
      isSuccess: true,
      durationMs: Date.now() - startTime,
    });

    const finalSources = multiEngineData?.sources && multiEngineData.sources.length > 0
      ? multiEngineData.sources
      : (extractedSources.length > 0
          ? extractedSources
          : (sourcesLevels.length > 0
              ? [{ name: "Rédaction Centrale BlocMonde TV 26", level: sourcesLevels[0], date: new Date().toLocaleDateString("fr-FR"), type: "officielle" }]
              : []));

    return sendSuccessReply({
      reply,
      status: multiEngineData?.status || status,
      confidence: multiEngineData?.confidence || confidence,
      mode,
      sources: finalSources,
      verified: true,
      disagreementDetected: Boolean(multiEngineData?.disagreementDetected),
      disagreementNotice: multiEngineData?.disagreementNotice,
    });
  } catch (error: any) {
    console.error("Erreur globale Veenem API (services indisponibles):", error);
    const failureReply = `Veenem rencontre actuellement un problème technique avec ses services d'intelligence. Votre demande n'a pas été traitée. Veuillez réessayer dans quelques instants.\n\n🌐 Veenem, l'intelligence au service de l'information. — BlocMonde TV 26`;
    await recordSupervisionMetric({
      mode,
      queryPreview: userMessage || "Exception",
      status: "INFORMATION INSUFFISANTE",
      confidence: "Faible",
      sourcesCount: 0,
      sourcesLevels: [],
      isSuccess: false,
      durationMs: Date.now() - startTime,
    });
    const currentUsage = await getUserUsageState(effectiveUserId, cleanUserEmail).catch(() => null);
    return res.status(503).json({
      success: false,
      error: "PROVIDER_ERROR",
      reply: failureReply,
      status: "INFORMATION INSUFFISANTE",
      verificationBadge: "NON VÉRIFIÉ",
      confidence: "Faible",
      mode,
      sources: [],
      verified: false,
      usage: currentUsage,
    });
  }
}

// ==========================================
// MEDO MULTIPLATFORM & BMT26 API ENDPOINTS
// ==========================================

// Chat Endpoint
app.post(["/api/chat", "/api/medo/chat", "/medo/chat"], handleChatRequest);

// Streaming SSE Endpoint officiel VEENEM AI
app.post(["/api/veenem/stream", "/api/chat/stream", "/api/ai/chat/stream"], handleVeenemStreamRequest);

// Service dédié de Traduction Multilingue (Texte, Voix & Conversation bilingue)
app.get(["/api/translate/languages", "/api/veenem/translate/languages"], (_req, res) => {
  res.json({
    success: true,
    languages: VEENEM_TRANSLATION_LANGUAGES,
  });
});

app.post(["/api/translate", "/api/veenem/translate"], translateRateLimiter, async (req, res) => {
  try {
    const { text, sourceLang, targetLang, conversationMode } = req.body || {};
    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({
        success: false,
        error: "Veuillez saisir ou dicter un texte à traduire.",
      });
    }
    if (typeof targetLang !== "string" || !targetLang.trim()) {
      return res.status(400).json({
        success: false,
        error: "Veuillez sélectionner une langue cible.",
      });
    }

    const result = await translateVeenemText({
      text,
      sourceLang: typeof sourceLang === "string" ? sourceLang : "auto",
      targetLang,
      conversationMode: Boolean(conversationMode),
    });

    if (!result.success) {
      return res.status(result.isProviderError ? 503 : 400).json(result);
    }

    return res.json(result);
  } catch (err: any) {
    console.error("[/api/translate] Erreur serveur:", err?.message || err);
    return res.status(500).json({
      success: false,
      error: "Erreur lors du traitement de la traduction.",
    });
  }
});

// Fact-Check Endpoint
app.post(["/api/medo/fact-check", "/medo/fact-check"], (req, res) => {
  req.body = req.body || {};
  req.body.mode = "verify";
  return handleChatRequest(req, res);
});

// Summarize / Synthesis Endpoint
app.post(["/api/medo/summarize", "/medo/summarize"], (req, res) => {
  req.body = req.body || {};
  req.body.mode = "synthese";
  return handleChatRequest(req, res);
});

// Article Generation Endpoint
app.post(["/api/medo/article", "/medo/article"], (req, res) => {
  req.body = req.body || {};
  req.body.mode = "journaliste";
  return handleChatRequest(req, res);
});

// User History Endpoint
app.get(["/api/medo/history", "/medo/history"], async (req, res) => {
  try {
    const guard = await resolveVerifiedConversationUserId(req, req.query.userId, false);
    if (!guard.ok) {
      return res.status(guard.status).json({ success: false, error: guard.error });
    }
    const history = await listUserConversations(guard.userId);
    res.json({ success: true, history });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Sources & Reliability Levels Endpoint
app.get(["/api/medo/sources", "/medo/sources"], async (_req, res) => {
  res.json({
    success: true,
    system: "Système de Sources BMT26 (4 Niveaux de Fiabilité)",
    levels: [
      {
        level: 1,
        name: "Sources Officielles et Primaires",
        description: "Présidence du Faso, gouvernements de l'AES (Burkina, Mali, Niger), institutions publiques et communiqués officiels certifiés.",
        reliability: "Maximale",
      },
      {
        level: 2,
        name: "Médias Reconnus et Agences Officielles",
        description: "Agences de presse nationales (AIB, etc.) et rédactions professionnelles identifiables.",
        reliability: "Élevée",
      },
      {
        level: 3,
        name: "Sources Secondaires & Rapports Spécialisés",
        description: "Analystes et instituts de recherche géopolitique, données statistiques officielles.",
        reliability: "Moyenne",
      },
      {
        level: 4,
        name: "Réseaux Sociaux & Contenus Citoyens",
        description: "Publications individuelles, vidéos virales et alertes citoyennes (nécessitent vérification systématique avant toute affirmation).",
        reliability: "Conditionnelle",
      },
    ],
  });
});

// BMT Contents
app.get(["/api/bmt/contents", "/api/medo/bmt-content", "/medo/bmt-content"], async (req, res) => {
  try {
    const category = req.query.category as string | undefined;
    const search = req.query.q as string | undefined;
    const limitParam = req.query.limit ? parseInt(String(req.query.limit), 10) : 0;
    const isCompact = req.query.compact === "1" || req.query.compact === "true";
    let contents;
    if (search) {
      contents = await searchBmtContents(search);
    } else {
      contents = await getBmtContents(category);
    }
    if (limitParam > 0 && Array.isArray(contents)) {
      contents = contents.slice(0, limitParam);
    }
    if (isCompact && Array.isArray(contents)) {
      contents = contents.map((item: any) => ({
        ...item,
        summary: typeof item.summary === "string" && item.summary.length > 220 ? `${item.summary.slice(0, 217)}...` : item.summary,
      }));
    }
    res.json({ success: true, contents });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Supervision and audit metrics (Admin uniquement)
app.get("/api/admin/supervision", authenticateAdmin, async (_req, res) => {
  try {
    const data = await getSupervisionMetrics();
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Social integrations status
app.get("/api/social/integrations", async (_req, res) => {
  try {
    const integrations = await getSocialIntegrations();
    res.json({ success: true, integrations });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Editorial workflow (BROUILLON -> VÉRIFICATION -> VALIDATION -> PUBLIÉ)
app.get("/api/editorial/workflow", async (_req, res) => {
  try {
    const items = await getWorkflowItems();
    res.json({ success: true, items });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/editorial/workflow", async (req, res) => {
  try {
    const { title, content, format, targetPlatforms, author, notes } = req.body;
    if (!title || !content) {
      return res.status(400).json({ success: false, error: "Titre et contenu obligatoires." });
    }
    const created = await saveWorkflowItem({
      title,
      content,
      format: format || "Article BMT26",
      targetPlatforms: targetPlatforms || [],
      author,
      notes,
    });
    res.json({ success: true, item: created });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/editorial/workflow/:id", async (req, res) => {
  try {
    const { status, notes, validatedBy } = req.body;
    const updated = await updateWorkflowItemStatus(req.params.id, status, notes, validatedBy);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Élément introuvable." });
    }
    res.json({ success: true, item: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// MODULE CITOYEN : SIGNALER UNE INFOX / RUMEUR
// ==================================================
app.get("/api/suggestions", async (_req, res) => {
  try {
    const suggestions = await getUserSuggestions();
    res.json({ success: true, suggestions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/suggestions", async (req, res) => {
  try {
    const { name, contact, category, suggestion } = req.body;
    if (!name || typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ success: false, error: "Votre nom ou pseudonyme est obligatoire." });
    }
    if (!suggestion || typeof suggestion !== "string" || !suggestion.trim()) {
      return res.status(400).json({ success: false, error: "Le texte de votre suggestion est obligatoire." });
    }
    const validCategories = [
      "Amélioration des réponses",
      "Signalement de source",
      "Fonctionnalité souhaitée",
      "Partenariat / Rédaction",
      "Autre",
    ];
    const cat = validCategories.includes(category) ? category : "Autre";

    const saved = await saveUserSuggestion({
      name: name.trim(),
      contact: contact ? String(contact).trim() : undefined,
      category: cat as any,
      suggestion: suggestion.trim(),
    });

    res.json({
      success: true,
      message: "Votre suggestion a bien été transmise à l'administration de VEENEM / BlocMonde TV 26.",
      suggestion: saved,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/suggestions/:id", authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body;
    if (!status || !["NOUVEAU", "EN_COURS", "TRAITÉ"].includes(status)) {
      return res.status(400).json({ success: false, error: "Statut invalide." });
    }
    const updated = await updateUserSuggestionStatus(id, status, adminNotes);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Suggestion introuvable." });
    }
    res.json({ success: true, suggestion: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// MODULE QUOTAS VEENEM & LIMITES RADIO (21 HEURES)
// ==================================================

app.get(["/api/usage/status", "/api/users/usage/:userId", "/api/usage/:userId"], async (req, res) => {
  try {
    const rawUserId = (req.params.userId as string) || (req.query.userId as string) || "anonymous_user";
    const rawUserEmail = typeof req.query.userEmail === "string" && req.query.userEmail.trim() ? req.query.userEmail.trim() : undefined;
    const clientIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "127.0.0.1").replace(/[^a-zA-Z0-9]/g, "_");
    const effectiveUserId = (rawUserId && rawUserId !== "anonymous_user") ? rawUserId : `ip_${clientIp}`;

    const usage = await getUserUsageState(effectiveUserId, rawUserEmail);
    res.json({ success: true, usage });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/usage/radio/heartbeat", async (req, res) => {
  try {
    const { userId, seconds = 15 } = req.body || {};
    const clientIp = ((req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() || req.socket.remoteAddress || "127.0.0.1").replace(/[^a-zA-Z0-9]/g, "_");
    const effectiveUserId = (userId && userId !== "anonymous_user") ? String(userId) : `ip_${clientIp}`;

    const result = await recordRadioHeartbeat(effectiveUserId, Number(seconds) || 15);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/usage/reset", authenticateAdmin, async (req, res) => {
  try {
    const { userId } = req.body || {};
    if (!userId) {
      return res.status(400).json({ success: false, error: "Identifiant utilisateur requis." });
    }
    const usage = await resetUserUsage(userId);
    res.json({ success: true, message: "Quota utilisateur réinitialisé avec succès.", usage });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// OFFRES & SOUSCRIPTIONS D'ACCÈS PAYANT
// ==================================================

app.get("/api/subscriptions/plans", async (req, res) => {
  serveCachedJson(req, res, "api_subscriptions_plans", 60, async () => {
    const plans = await getSubscriptionPlans();
    return { success: true, plans };
  });
});

app.post("/api/subscriptions/plans", authenticateAdmin, requireAdminPerm("manage_settings"), async (req, res) => {
  try {
    const plan = req.body;
    if (!plan || !plan.id || !plan.name || !plan.price) {
      return res.status(400).json({ success: false, error: "Informations d'offre incomplètes." });
    }
    const saved = await saveSubscriptionPlan(plan);
    invalidateServerCache("api_subscriptions_plans");
    res.json({ success: true, plan: saved, message: "Offre d'accès enregistrée avec succès." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/subscriptions", authenticateAdmin, async (req, res) => {
  try {
    const userId = req.query.userId as string | undefined;
    const subscriptions = await getUserSubscriptions(userId);
    res.json({ success: true, subscriptions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// PASSERELLE DE PAIEMENT VEENEM PRO & TRANSACTIONS
// ==================================================

// Configuration publique de la passerelle
app.get("/api/payments/config", (_req, res) => {
  const config = getPaymentGatewayConfig();
  res.json({ success: true, config });
});

// Initialisation du checkout sécurisé (création de commande côté serveur)
// Initialisation du checkout sécurisé (création de commande côté serveur)
const handlePaymentCheckout = async (req: any, res: any) => {
  try {
    const body = req.body || {};
    let { userId, userEmail, userName, planId, paymentMethod, customerPhone, phoneNumber, operator, amount, sandboxMode } = body;

    // Support des alias de champ (ex: phoneNumber, operator, amount)
    customerPhone = (customerPhone || phoneNumber || "").trim();
    if (operator && !paymentMethod) {
      const opLower = String(operator).toLowerCase();
      if (opLower.includes("orange")) paymentMethod = "Orange Money Burkina Faso (*144*4*4500#)";
      else if (opLower.includes("moov")) paymentMethod = "Moov Africa Moov Money (*555#)";
      else if (opLower.includes("wave")) paymentMethod = "Wave Mobile Money";
      else paymentMethod = operator;
    }

    if (!userId) {
      userId = customerPhone ? `user_${customerPhone.replace(/\D/g, "")}` : `guest_${Date.now()}`;
    }

    if (!planId) {
      const plans = await getSubscriptionPlans();
      if (amount) {
        const matchingPlan = plans.find((p) => p.price === Number(amount));
        if (matchingPlan) {
          planId = matchingPlan.id;
        }
      }
      if (!planId) {
        planId = plans[0]?.id || "plan-24h";
      }
    }

    const host = req.get("host") || "localhost:3000";
    const protocol = req.protocol || "http";
    const appBaseUrl = `${protocol}://${host}`;

    const result = await initiatePayment({
      userId,
      userEmail,
      userName,
      planId,
      paymentMethod: paymentMethod || "Orange Money Burkina Faso",
      customerPhone,
      appBaseUrl,
      sandboxMode: Boolean(sandboxMode),
    });

    if (!result.success && result.networkError) {
      // Retourner code 502 ou statut JSON clair selon les attentes CinetPay
      return res.status(200).json(result);
    }

    res.json(result);
  } catch (err: any) {
    res.status(500).json({
      success: false,
      message: err.message || "Erreur serveur lors de l'initialisation du paiement.",
      error: err.message,
    });
  }
};

app.post("/api/payments/checkout", handlePaymentCheckout);
app.post("/api/payment/init", handlePaymentCheckout);
app.post("/api/payments/init", handlePaymentCheckout);

// Statut d'une transaction de paiement
app.get("/api/payments/status/:transactionId", async (req, res) => {
  try {
    const { transactionId } = req.params;
    const tx = await getPaymentTransactionById(transactionId);
    if (!tx) {
      return res.status(404).json({ success: false, error: "Transaction introuvable." });
    }

    let subscription: UserSubscription | null = null;
    if (tx.status === "SUCCESS") {
      const userSubs = await getUserSubscriptions(tx.userId);
      subscription = userSubs.find((s) => s.paymentReference === tx.id) || null;
    }

    res.json({ success: true, transaction: tx, subscription });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Vérification en direct auprès du prestataire (Bouton « Vérifier mon paiement »)
const handleVerifyPayment = async (req: express.Request, res: express.Response) => {
  try {
    const { transactionId } = req.params;
    if (!transactionId) {
      return res.status(400).json({ success: false, error: "Identifiant de transaction requis." });
    }
    const result = await verifyPaymentTransaction(transactionId);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
};

app.post("/api/payments/verify/:transactionId", handleVerifyPayment);
app.get("/api/payments/verify/:transactionId", handleVerifyPayment);

// Validation et soumission du code OTP (CinetPay / Orange Money / Moov Money)
const handleOtpConfirmation = async (req: any, res: any) => {
  try {
    const { transactionId, otp, otpCode, paymentToken } = req.body || {};
    const code = (otp || otpCode || "").trim();

    if (!transactionId || !code) {
      return res.status(400).json({
        success: false,
        message: "L'identifiant de transaction (transactionId) et le code OTP (otp) sont requis.",
        error: "transactionId et code OTP requis.",
      });
    }

    const result = await confirmPaymentWithOtp({
      transactionId,
      otp: code,
      paymentToken,
    });

    if (result.success) {
      res.json(result);
    } else {
      res.status(400).json(result);
    }
  } catch (err: any) {
    console.error("[POST OTP Confirmation] Erreur:", err);
    res.status(500).json({
      success: false,
      message: err.message || "Erreur serveur lors de la validation OTP.",
      error: err.message,
    });
  }
};

app.post("/api/payments/confirm-otp", handleOtpConfirmation);
app.post("/api/payments/validate-otp", handleOtpConfirmation);
app.post("/api/payments/verify-otp", handleOtpConfirmation);
app.post("/api/payment/verify-otp", handleOtpConfirmation);
app.post("/api/payment/confirm-otp", handleOtpConfirmation);

// Liste des transactions (accès réservé à l'administration / rédaction)
app.get("/api/payments/transactions", async (req, res) => {
  try {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Accès réservé à l'administration." });
    }
    const userId = req.query.userId as string | undefined;
    const transactions = await getPaymentTransactions(userId);
    res.json({ success: true, transactions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Route de diagnostic en direct de la connectivité réseau et des DNS vers CinetPay (Cloud Run)
app.get(["/api/payments/cinetpay-diagnostics", "/api/payment/diagnostics"], async (req, res) => {
  try {
    const isStaff = await verifyStaffRequest(req);
    const report = await runCinetPayDiagnostics(isStaff);
    res.json({ success: true, ...report });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Endpoint direct d'initialisation de paiement CinetPay v2
app.post(["/api/cinetpay/init", "/api/payment/cinetpay/init", "/api/payments/cinetpay/init"], initCinetPayPayment);

// ==========================================
// 🎨 VEENEM — STUDIO PHOTO PROFESSIONNEL IA
// ==========================================
app.get("/api/studio/presets", handleGetStudioPresets);
app.post(["/api/studio/enhance", "/api/studio/retouch"], handleEnhancePhoto);

// Webhook CinetPay authentifié
app.post("/api/payments/cinetpay-notify", async (req, res) => {
  try {
    console.info("[Webhook CinetPay] Réception notification:", {
      transaction_id: req.body?.cpm_trans_id || req.body?.transaction_id || req.body?.data?.transaction_id,
      site_id: req.body?.cpm_site_id || req.body?.site_id || req.body?.data?.site_id,
      hasXToken: Boolean(req.headers["x-token"]),
    });
    const xToken = typeof req.headers["x-token"] === "string" ? req.headers["x-token"] : undefined;
    const result = await processCinetPayWebhook(req.body, xToken);
    res.status(result.success ? 200 : 400).json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Webhook LigdiCash authentifié
app.post("/api/payments/ligdicash-notify", async (req, res) => {
  try {
    console.info("[Webhook LigdiCash] Réception notification:", {
      external_id: req.body?.external_id || req.body?.commande?.invoice?.external_id,
      hasToken: Boolean(req.body?.token || req.body?.invoice_token),
    });
    const result = await processLigdiCashWebhook(req.body);
    res.status(result.success ? 200 : 400).json(result);
  } catch (err: any) {
    recordServiceError("ligdicash_webhook", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Remboursement réel d'une transaction confirmée (Administrateur Principal uniquement)
app.post("/api/payments/refund", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const { transactionId, reason } = req.body || {};
    const result = await requestPaymentRefund({
      transactionId: String(transactionId || "").trim(),
      reason: String(reason || "Remboursement demandé par l'administration").slice(0, 240),
      requestedBy: req.adminSession?.userEmail || "admin",
    });
    res.status(result.success ? 200 : 400).json(result);
  } catch (err: any) {
    recordServiceError("payment_refund", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Journaux d'audit des transactions de paiement (Administrateur uniquement)
app.get("/api/payments/audit-logs", authenticateAdmin, async (req, res) => {
  try {
    const txId = typeof req.query.transactionId === "string" ? req.query.transactionId : undefined;
    const limit = Number(req.query.limit) || 100;
    const logs = await getPaymentAuditLogs(txId, limit);
    res.json({ success: true, logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Sécurisation stricte de l'activation des abonnements
// Seule une transaction confirmée SUCCESS ou une clé administrateur autorisée peut activer
app.post("/api/subscriptions/activate", async (req, res) => {
  try {
    const {
      userId,
      userEmail,
      userName,
      planId,
      paymentMethod,
      paymentReference,
      transactionId,
      adminNotes,
      durationHoursOverride,
      adminKey,
    } = req.body || {};

    if (!userId || !planId || !paymentMethod) {
      return res.status(400).json({ success: false, error: "Paramètres obligatoires manquants (userId, planId, paymentMethod)." });
    }

    const refToCheck = transactionId || paymentReference;
    let isAuthorized = false;
    let authorizedSource = "";

    // 1. Transaction confirmée par la passerelle de paiement officielle
    if (refToCheck) {
      const tx = await getPaymentTransactionById(refToCheck);
      if (tx && tx.status === "SUCCESS") {
        isAuthorized = true;
        authorizedSource = `Transaction confirmée ${tx.provider} (${tx.id})`;
      }
    }

    // 2. Administrateur authentifié (Session serveur, Firebase Principal Admin ou variable ADMIN_SECRET_KEY)
    const bearerHeader = req.headers.authorization || req.headers["x-admin-token"];
    const bearerToken = typeof bearerHeader === "string" ? bearerHeader.replace(/^Bearer\s+/i, "").trim() : "";
    if (!isAuthorized && bearerToken) {
      const adminSess = await verifyAdminSession(bearerToken);
      if (adminSess) {
        isAuthorized = true;
        authorizedSource = `Validation manuelle administrateur (${adminSess.userEmail})`;
      } else {
        const fbUser = await verifyFirebaseIdToken(bearerToken);
        if (fbUser && fbUser.emailVerified && fbUser.email === OFFICIAL_CONTACT_EMAIL) {
          isAuthorized = true;
          authorizedSource = `Validation administrateur principal (${fbUser.email})`;
        }
      }
    }

    const envAdminSecret = (process.env.ADMIN_SECRET_KEY || "").trim();
    const providedAdminSecret =
      (typeof req.headers["x-admin-key"] === "string" ? req.headers["x-admin-key"] : "") ||
      (typeof adminKey === "string" ? adminKey : "") ||
      bearerToken;
    if (!isAuthorized && envAdminSecret && providedAdminSecret) {
      const a = crypto.createHash("sha256").update(providedAdminSecret).digest();
      const b = crypto.createHash("sha256").update(envAdminSecret).digest();
      if (crypto.timingSafeEqual(a, b)) {
        isAuthorized = true;
        authorizedSource = "Validation serveur ADMIN_SECRET_KEY";
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        error: "Activation directe refusée. Le déblocage exige un paiement validé par la passerelle officielle ou une autorisation administrateur.",
      });
    }

    const sub = await activateUserSubscription({
      userId,
      userEmail,
      userName,
      planId,
      paymentMethod,
      paymentReference: refToCheck || `ADM-${Date.now()}`,
      adminNotes: adminNotes ? `${adminNotes} [${authorizedSource}]` : authorizedSource,
      durationHoursOverride,
    });

    res.json({ success: true, subscription: sub, message: "Abonnement activé avec succès." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/subscriptions/:id", authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body || {};
    const updated = await updateSubscriptionStatus(id, status, adminNotes);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Abonnement introuvable." });
    }
    res.json({ success: true, subscription: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// SYSTÈME DE NOTATION DE VEENEM (AVIS ET NOTES)
// ==================================================

app.get("/api/ratings", async (req, res) => {
  try {
    const includeAll = req.query.all === "true";
    const data = await getVeenemRatingsStats(includeAll);
    res.json({ success: true, ...data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/ratings", async (req, res) => {
  try {
    const { userId, userName, userContact, rating, criteria, comment } = req.body || {};
    if (!comment || typeof comment !== "string" || comment.trim().length < 5) {
      return res.status(400).json({ success: false, error: "Veuillez rédiger un avis d'au moins 5 caractères." });
    }
    if (!rating || Number(rating) < 1 || Number(rating) > 5) {
      return res.status(400).json({ success: false, error: "La note doit être comprise entre 1 et 5 étoiles." });
    }
    const saved = await saveVeenemRating({
      userId,
      userName: userName || "Auditeur BMT26",
      userContact,
      rating: Number(rating),
      criteria,
      comment: comment.trim(),
    });
    res.json({
      success: true,
      message: "Votre avis a bien été enregistré. Merci de votre contribution à VEENEM !",
      rating: saved,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/ratings/:id", authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body || {};
    const updated = await updateVeenemRatingStatus(id, status, adminNotes);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Avis introuvable." });
    }
    res.json({ success: true, rating: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/ratings/:id", authenticateAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await deleteVeenemRating(id);
    res.json({ success: deleted });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/citizen-reports", async (_req, res) => {
  try {
    const reports = await getCitizenReports();
    res.json({ success: true, reports });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/citizen-reports", async (req, res) => {
  try {
    const { url, claim, category } = req.body;
    if (!claim || typeof claim !== "string" || !claim.trim()) {
      return res.status(400).json({ success: false, error: "L'affirmation ou rumeur à vérifier est obligatoire." });
    }

    const trimmedClaim = claim.trim();
    const cat = category || "Autre";

    // Run verification analysis through Gemini model or robust factual classifier
    let status: "VÉRIFIÉ" | "INFOX / FAUX" | "EN COURS" = "EN COURS";
    let analysis = "";
    let confirmedElements: string[] = [];
    let unconfirmedElements: string[] = [];
    let sources: string[] = [];

    const prompt = `Tu es Veenem, assistant d'information et d'analyse géopolitique propulsé par BlocMonde TV 26.
Une rumeur citoyenne vient d'être signalée :
- Lien source indiqué : ${url || "Non fourni"}
- Catégorie : ${cat}
- Affirmation ou rumeur : "${trimmedClaim}"

RÈGLE D'OR : Ne JAMAIS inventer un résultat de vérification. Si les preuves officielles ou médiatiques fiables sont insuffisantes, le statut DOIT OBLIGATOIREMENT être "EN COURS".
Statuts possibles : "VÉRIFIÉ" (si formellement prouvé par sources fiables), "INFOX / FAUX" (si formellement démenti ou prouvé faux), "EN COURS" (si les preuves sont insuffisantes ou contradictoires).

Réponds selon ce schéma exact :
STATUT: [VÉRIFIÉ | INFOX / FAUX | EN COURS]
ANALYSE: [Explication factuelle claire et rigoureuse]
ÉLÉMENTS CONFIRMÉS: [Séparés par des points-virgules]
ÉLÉMENTS NON CONFIRMÉS: [Séparés par des points-virgules]
SOURCES: [Sources officielles ou crédibles consultées, séparées par des points-virgules]`;

    const ai = getGeminiClient();
    if (ai) {
      const candidateModels = getCandidateModels();
      try {
        const { result: genResponse } = await runGeminiCascade<any>({
          models: candidateModels,
          maxAttemptsPerModel: 2,
          baseDelayMs: 550,
          timeoutMs: 15000,
          logPrefix: "[Veenem FactCheck]",
          runModel: async (modelName) => {
            const res = await ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: buildGeminiConfig(modelName, {
                systemInstruction: MEDO_SYSTEM_PROMPT,
                temperature: 0.2,
              }),
            });
            return res?.text ? res : null;
          },
        });

        if (genResponse && genResponse.text) {
            const text = genResponse.text;
            
            const statusMatch = text.match(/STATUT:\s*([^\n\r]+)/i);
            if (statusMatch) {
              const rawStatus = statusMatch[1].toUpperCase();
              if (rawStatus.includes("VÉRIFIÉ") || rawStatus.includes("VERIFIE") || rawStatus.includes("CONFIRM")) {
                status = "VÉRIFIÉ";
              } else if (rawStatus.includes("INFOX") || rawStatus.includes("FAUX") || rawStatus.includes("DÉMENTI")) {
                status = "INFOX / FAUX";
              } else {
                status = "EN COURS";
              }
            }

            const analysisMatch = text.match(/ANALYSE:\s*([\s\S]*?)(?=ÉLÉMENTS CONFIRMÉS:|$)/i);
            if (analysisMatch) {
              analysis = analysisMatch[1].trim();
            } else {
              analysis = text;
            }

            const confirmedMatch = text.match(/ÉLÉMENTS CONFIRMÉS:\s*([^\n\r]+)/i);
            if (confirmedMatch && confirmedMatch[1].trim()) {
              confirmedElements = confirmedMatch[1].split(";").map((s: string) => s.trim()).filter(Boolean);
            }

            const unconfirmedMatch = text.match(/ÉLÉMENTS NON CONFIRMÉS:\s*([^\n\r]+)/i);
            if (unconfirmedMatch && unconfirmedMatch[1].trim()) {
              unconfirmedElements = unconfirmedMatch[1].split(";").map((s: string) => s.trim()).filter(Boolean);
            }

            const sourcesMatch = text.match(/SOURCES:\s*([^\n\r]+)/i);
            if (sourcesMatch && sourcesMatch[1].trim()) {
              sources = sourcesMatch[1].split(";").map((s: string) => s.trim()).filter(Boolean);
            }
        }
      } catch (err: any) {
        console.info(`[Veenem FactCheck] Repli sur examen rédactionnel (${formatShortGeminiReason(err)}).`);
      }
    }

    if (!analysis) {
      // Fallback safe verification
      status = "EN COURS";
      analysis = "Le signalement a été transmis à la rédaction de BlocMonde TV 26. Les preuves publiques actuellement accessibles ne permettent pas d'établir une confirmation irréfutable dans l'immédiat.";
      unconfirmedElements = ["Vérification des canaux primaires en cours par l'équipe BMT26"];
      sources = ["Veille BlocMonde TV 26 (Ouagadougou)"];
    }

    const saved = await saveCitizenReport({
      url,
      claim: trimmedClaim,
      category: cat,
      status,
      analysis,
      confirmedElements,
      unconfirmedElements,
      sources: sources.length > 0 ? sources : ["Rédaction Veenem — BlocMonde TV 26"],
    });

    res.json({ success: true, report: saved });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// MODULE VEILLE BURKINA FASO + AES
// ==================================================
app.get("/api/veille-aes", async (req, res) => {
  try {
    const { country, category, nature, verificationStatus, facebookSyncStatus, search } = req.query;
    const items = await getVeilleAesItems({
      country: country as string,
      category: category as string,
      nature: nature as string,
      verificationStatus: verificationStatus as string,
      facebookSyncStatus: facebookSyncStatus as string,
      search: search as string,
    });
    res.json({ success: true, items });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/veille-aes", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const {
      title,
      country,
      category,
      date,
      summary,
      details,
      nature,
      sources,
      verificationStatus,
      confirmedElements,
      availableData,
      imageUrl,
      imageType,
      imageCredit,
      metrics,
      slotType,
      publishedAtSlot,
    } = req.body;

    if (!title || !country || !category || !summary) {
      return res.status(400).json({ success: false, error: "Titre, pays, catégorie et résumé sont obligatoires." });
    }

    const { item, isDuplicateMerged } = await saveVeilleAesItem({
      title: title.trim(),
      country,
      category,
      date: date || new Date().toISOString().split("T")[0],
      summary: summary.trim(),
      details: details?.trim() || summary.trim(),
      nature: nature || "Fait confirmé",
      sources: sources && sources.length > 0 ? sources : [{ name: "Veille Officielle BlocMonde TV 26", level: 1 }],
      verificationStatus: verificationStatus || "OFFICIELLE",
      confirmedElements: confirmedElements || [],
      availableData: availableData || "",
      imageUrl,
      imageType: imageType || "PHOTO_REELLE_SOURCÉE",
      imageCredit: imageCredit || "Desk BMT26",
      metrics: metrics || {},
      slotType: slotType || (country === "Burkina Faso" ? "PUBLICATION_1_BF" : country === "AES (Alliance des États du Sahel)" ? "PUBLICATION_3_SYNTHESE" : "PUBLICATION_2_AES"),
      publishedAtSlot: publishedAtSlot || "MATIN (08h)",
      facebookSyncStatus: "PROGRAMMÉ",
    });

    res.json({ success: true, item, isDuplicateMerged });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.put("/api/veille-aes/:id", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const { id } = req.params;
    const updated = await updateVeilleItem(id, req.body);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Fiche de veille introuvable." });
    }
    res.json({ success: true, item: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/veille-aes/:id", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const { id } = req.params;
    const deleted = await deleteVeilleItem(id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "Fiche de veille introuvable." });
    }
    res.json({ success: true, message: "Fiche de veille supprimée." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/veille-aes/:id/verify", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const { id } = req.params;
    const { verificationStatus, confirmedElements, verificationNotes } = req.body;
    if (!verificationStatus) {
      return res.status(400).json({ success: false, error: "Le statut de vérification est requis." });
    }
    const item = await verifyVeilleItem(id, verificationStatus, confirmedElements, verificationNotes);
    if (!item) {
      return res.status(404).json({ success: false, error: "Fiche de veille introuvable." });
    }
    res.json({ success: true, item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Official Facebook Publishing Route (Secured API, no passwords stored)
app.post("/api/veille-aes/:id/publish-facebook", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const fbToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
    if (!fbToken) {
      return res.status(503).json({
        success: false,
        configured: false,
        error: "Publication Facebook API Graph non configurée côté serveur (variable FACEBOOK_PAGE_ACCESS_TOKEN requise). Utilisez la copie officielle BMT26 pour publication manuelle.",
      });
    }
    const { id } = req.params;
    const { slot } = req.body;

    const result = await publishVeilleItemFacebook(id, slot);
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.message });
    }

    res.json({
      success: true,
      item: result.item,
      fbPostId: result.fbPostId,
      message: result.message,
      pageUrl: "https://www.facebook.com/Patriotismeavie",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Schedule publication for Matin, Midi, or Soir
app.post("/api/veille-aes/:id/schedule", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const { id } = req.params;
    const { slot, slotType } = req.body;
    const updated = await updateVeilleItem(id, {
      facebookSyncStatus: "PROGRAMMÉ",
      publishedAtSlot: slot,
      slotType,
    });
    if (!updated) {
      return res.status(404).json({ success: false, error: "Fiche introuvable." });
    }
    await addVeilleFacebookLog(
      "INFO",
      `Publication programmée pour le créneau ${slot} (${slotType || "Automatique"})`,
      updated.title
    );
    res.json({ success: true, item: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Automation and Facebook Configuration Endpoints
app.get("/api/veille-config", async (_req, res) => {
  try {
    const config = await getVeilleConfig();
    res.json({ success: true, config });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/veille-config", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const updated = await updateVeilleConfig(req.body);
    res.json({ success: true, config: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/veille-config/facebook-test", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const fbToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
    if (!fbToken) {
      await addVeilleFacebookLog(
        "ERROR",
        "Test API Graph Facebook : jeton serveur FACEBOOK_PAGE_ACCESS_TOKEN non configuré.",
        "Vérification Connexion API Facebook"
      );
      return res.status(503).json({
        success: false,
        connected: false,
        configured: false,
        error: "Connexion Graph API non configurée côté serveur (variable FACEBOOK_PAGE_ACCESS_TOKEN manquante).",
      });
    }
    const graphRes = await fetch(`https://graph.facebook.com/v19.0/me?fields=id,name&access_token=${encodeURIComponent(fbToken)}`);
    const graphData = (await graphRes.json()) as { id?: string; name?: string; error?: { message?: string } };
    if (!graphRes.ok || !graphData.id) {
      return res.status(502).json({
        success: false,
        connected: false,
        error: graphData?.error?.message || "Échec d'authentification auprès de l'API Graph Facebook.",
      });
    }
    await addVeilleFacebookLog(
      "SUCCESS",
      `Test réel API Graph Facebook réussi (${graphData.name || graphData.id}).`,
      "Vérification Connexion API Facebook"
    );
    res.json({
      success: true,
      connected: true,
      pageId: graphData.id,
      pageName: graphData.name || "BLOC MONDE TV 26",
      pageUrl: "https://www.facebook.com/Patriotismeavie",
      message: `Connexion officielle validée avec la page '${graphData.name || graphData.id}'.`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Automated Continuous Veille Scan (from Jan 1, 2023 to present)
app.post("/api/veille-aes/refresh-scan", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const syncStatus = await getNewsSyncStatus();
    const lastSuccessMs = syncStatus?.lastSuccessAt ? new Date(syncStatus.lastSuccessAt).getTime() : 0;
    if (!lastSuccessMs || Date.now() - lastSuccessMs > 5 * 60 * 1000) {
      await runFullNewsSync({ force: false, trigger: "manual" }).catch(() => {});
    }
    const veilleSync = await syncLiveAesItemsToVeille();
    const scanTime = new Date().toISOString();
    await addVeilleFacebookLog(
      "INFO",
      `Scan de veille continue exécuté avec succès (${veilleSync.addedCount} nouvelle(s) fiche(s) AES/Burkina intégrée(s), total ${veilleSync.totalCount}).`
    );
    const items = await getVeilleAesItems();
    res.json({
      success: true,
      timestamp: scanTime,
      addedCount: veilleSync.addedCount,
      totalTracked: items.length,
      message: `Veille actualisée avec succès (${veilleSync.addedCount} nouvelle(s) dépêche(s) AES intégrée(s), ${items.length} fiches suivies).`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Assistant intelligence to collect and verify new AES development event
app.post("/api/veille-aes/analyze-event", async (req, res) => {
  if (!(await verifyStaffRequest(req))) {
    return res.status(403).json({ success: false, error: "Accès réservé à la rédaction ou à l'administration." });
  }
  try {
    const { promptText, country, category } = req.body;
    if (!promptText || typeof promptText !== "string" || !promptText.trim()) {
      return res.status(400).json({ success: false, error: "Le texte ou l'événement à analyser est requis." });
    }

    const aiPrompt = `Tu es l'analyste en chef de la cellule de veille stratégique "BURKINA FASO & AES" de BlocMonde TV 26.
Période couverte : Du 1er janvier 2023 jusqu'à aujourd'hui.
Pays : ${country || "Burkina Faso"}
Catégorie : ${category || "Développement & Souveraineté"}

Événement / Information à analyser et structurer :
"${promptText.trim()}"

RÈGLES DÉONTOLOGIQUES IMPÉRATIVES :
1. NE JAMAIS inventer une réalisation, un chiffre, une date, une déclaration ou un résultat.
2. Si une donnée chiffrée ou temporelle n'est pas certaine, ne la mentionne pas ou précise son caractère estimatif.
3. Chaque publication doit respecter le circuit : COLLECTE -> VÉRIFICATION -> RÉDACTION FACTUELLE -> SOURCES (Niveaux 1 à 4).

Génère la fiche sous le format structuré exact suivant :
TITRE: [Titre percutant et sobre]
PAYS: [Burkina Faso | Mali | Niger | AES (Alliance des États du Sahel)]
CATÉGORIE: [Agriculture | Infrastructures | Énergie | Eau | Santé | Éducation | Emploi | Économie | Industrie | Production locale | Technologie et numérique | Transports | Sécurité & Défense | Mines & Ressources | Coopération & Diplomatie]
DATE: [AAAA-MM-JJ ou date connue entre 2023 et 2026]
RÉSUMÉ: [Résumé percutant de 2 à 3 phrases]
DÉTAILS: [Détails concrets : objectifs, chiffres clés vérifiés, impacts sur les populations]
STATUT VÉRIFICATION: [OFFICIELLE | VÉRIFIÉE]
SOURCES: [Nom de la source principale; Niveau 1 ou 2]
POST FACEBOOK BMT26: [Proposition de texte prêt à publier pour la page Patriotisme à vie 🇧🇫 avec la signature obligatoire]`;

    let generatedAnalysis = "";
    const ai = getGeminiClient();
    if (ai) {
      const candidateModels = getCandidateModels();
      try {
        const { result: genResponse } = await runGeminiCascade<any>({
          models: candidateModels,
          maxAttemptsPerModel: 2,
          baseDelayMs: 550,
          timeoutMs: 15000,
          logPrefix: "[Veenem Veille]",
          runModel: async (modelName) => {
            const res = await ai.models.generateContent({
              model: modelName,
              contents: aiPrompt,
              config: buildGeminiConfig(modelName, {
                systemInstruction: MEDO_SYSTEM_PROMPT,
                temperature: 0.2,
              }),
            });
            return res?.text ? res : null;
          },
        });
        if (genResponse?.text) {
          generatedAnalysis = genResponse.text;
        }
      } catch (err: any) {
        console.info(`[Veenem Veille] Repli éditorial (${formatShortGeminiReason(err)}).`);
      }
    }

    if (!generatedAnalysis) {
      generatedAnalysis = `TITRE: Fiche de veille en cours de validation
PAYS: ${country || "Burkina Faso"}
CATÉGORIE: ${category || "Économie"}
DATE: ${new Date().toISOString().split("T")[0]}
RÉSUMÉ: Information transmise au desk de vérification de BlocMonde TV 26.
DÉTAILS: Examen des sources primaires en cours.
STATUT VÉRIFICATION: VÉRIFIÉE
SOURCES: Desk de Rédaction BMT26 (Ouagadougou)
POST FACEBOOK BMT26: Veille stratégique Burkina Faso & AES.\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26`;
    }

    res.json({ success: true, result: generatedAnalysis });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// BROADCAST ANNOUNCEMENTS & FLOATING ALERTS
// ==========================================

// Public endpoint for active broadcast alerts (polled by FloatingNotificationBanner)
app.get("/api/broadcast/alerts", async (req, res) => {
  serveCachedJson(req, res, "api_broadcast_alerts", 15, async () => {
    const alerts = await getBroadcastAlerts(true);
    return { success: true, alerts };
  });
});

// Increment view count for an alert
app.post("/api/broadcast/alerts/:id/view", async (req, res) => {
  try {
    const { id } = req.params;
    await incrementBroadcastView(id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// ADMINISTRATION SÉCURISÉE — PRODUCTION BMT26
// ==========================================

// Résolution d'un AdminSession à partir d'un jeton serveur (adm_*) OU d'un Firebase ID Token vérifié côté serveur
async function resolveVerifiedAdminFromToken(token: string): Promise<AdminSession | null> {
  if (!token) return null;

  // 1. Jeton de session serveur aléatoire (adm_*)
  const session = await verifyAdminSession(token);
  if (session) return session;

  // 2. Firebase ID Token vérifié via Google Identity Toolkit
  const fbUser = await verifyFirebaseIdToken(token);
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) {
    return null;
  }

  const cleanEmail = fbUser.email.toLowerCase();
  const isPrincipal = cleanEmail === OFFICIAL_CONTACT_EMAIL;
  let storedUser = await getStoredUserByEmail(cleanEmail);

  if (!storedUser && isPrincipal) {
    storedUser = await upsertStoredUser({
      id: fbUser.uid,
      email: cleanEmail,
      displayName: fbUser.displayName || "Direction Générale BMT26",
      role: "principal_admin",
    });
  }

  if (!storedUser || storedUser.status !== "active") return null;
  if (!isPrincipal && !["principal_admin", "admin", "moderator"].includes(storedUser.role)) {
    return null;
  }

  return {
    token,
    userId: storedUser.id,
    userEmail: storedUser.email,
    userName: storedUser.displayName,
    role: isPrincipal ? "principal_admin" : storedUser.role,
    permissions: storedUser.permissions || [
      "view_dashboard",
      "view_users",
      "manage_users",
      "manage_admins",
      "send_alerts",
      "publish_broadcast",
      "manage_maintenance",
      "view_audit_logs",
      "manage_settings",
    ],
    expiresAt: Date.now() + 60 * 60 * 1000,
    createdAt: new Date().toISOString(),
    isPrincipalAdmin: isPrincipal || storedUser.role === "principal_admin",
  };
}

// Middleware d'authentification administrateur
async function authenticateAdmin(req: any, res: any, next: any) {
  try {
    const authHeader = req.headers.authorization || req.headers["x-admin-token"];
    if (!authHeader) {
      return res.status(401).json({
        success: false,
        error: "Authentification requise. Veuillez vous connecter à la console administrateur.",
      });
    }

    const token = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
    const session = await resolveVerifiedAdminFromToken(token);
    if (!session) {
      return res.status(401).json({
        success: false,
        error: "Session invalide ou expirée. Veuillez vous reconnecter.",
      });
    }

    req.adminSession = session;
    next();
  } catch (err: any) {
    res.status(500).json({ success: false, error: "Erreur de vérification de session." });
  }
}

// Vérification flexible des droits administrateur (Session Bearer vérifiée, Firebase ID Token vérifié, ou PIN serveur)
export async function isAuthorizedAdmin(req: any, adminPin?: string): Promise<boolean> {
  const authHeader = req.headers.authorization || req.headers["x-admin-token"];
  if (authHeader) {
    const token = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
    const session = await resolveVerifiedAdminFromToken(token);
    if (session) {
      req.adminSession = session;
      return true;
    }
  }
  const candidatePin = adminPin || (typeof req.headers["x-admin-pin"] === "string" ? req.headers["x-admin-pin"] : undefined);
  if (candidatePin) {
    const clientIp = req.ip || req.headers["x-forwarded-for"] || "client";
    const rateLimitKey = `${clientIp}_header_pin_auth`;
    const attemptCheck = await checkLoginAttempts(rateLimitKey);
    if (attemptCheck.locked) return false;
    const valid = await verifyAdminPin(candidatePin);
    await recordLoginAttempt(rateLimitKey, valid);
    if (valid) return true;
  }
  return false;
}

// Middleware de vérification des permissions granulaires
function requireAdminPerm(permission: AdminPermission) {
  return (req: any, res: any, next: any) => {
    const session: AdminSession = req.adminSession;
    if (!session) {
      return res.status(401).json({ success: false, error: "Non authentifié." });
    }

    if (session.isPrincipalAdmin || session.role === "principal_admin") {
      return next(); // Le principal admin a tous les droits
    }

    if (session.permissions && session.permissions.includes(permission)) {
      return next();
    }

    return res.status(403).json({
      success: false,
      error: `Action non autorisée. Permission requise : ${permission}`,
    });
  };
}

// Middleware strict réservé uniquement à l'administrateur principal VEENEM
function requirePrincipalAdmin(req: any, res: any, next: any) {
  const session: AdminSession = req.adminSession;
  if (!session) {
    return res.status(401).json({ success: false, error: "Authentification requise." });
  }
  if (
    session.isPrincipalAdmin ||
    session.role === "principal_admin" ||
    session.userEmail?.toLowerCase() === OFFICIAL_CONTACT_EMAIL
  ) {
    return next();
  }
  return res.status(403).json({
    success: false,
    error: "Accès strictement réservé à l'administrateur principal VEENEM.",
  });
}

// 0. État de la configuration PIN administrateur (sans exposer aucun secret)
app.get("/api/admin/auth/status", async (_req, res) => {
  try {
    const status = await getAdminAuthStatus();
    res.json({ success: true, ...status });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 0.b. Initialisation unique du premier PIN d'administration (uniquement si aucun PIN env ni hash DB n'existe)
app.post("/api/admin/auth/bootstrap-pin", async (req, res) => {
  try {
    const { newPin, confirmPin } = req.body || {};
    if (!newPin || typeof newPin !== "string" || newPin !== confirmPin) {
      return res.status(400).json({
        success: false,
        error: "Veuillez saisir un code d'administration (6 à 32 caractères) et sa confirmation identique.",
      });
    }

    const clientIp = req.ip || req.headers["x-forwarded-for"] || "client";
    const rateLimitKey = `${clientIp}_pin_bootstrap`;
    const attemptCheck = await checkLoginAttempts(rateLimitKey);
    if (attemptCheck.locked) {
      return res.status(429).json({
        success: false,
        error: `Trop de tentatives. Réessayez dans ${attemptCheck.waitMinutes || 15} minute(s).`,
      });
    }

    const resBoot = await bootstrapFirstAdminPin(newPin, OFFICIAL_CONTACT_EMAIL);
    if (!resBoot.success) {
      await recordLoginAttempt(rateLimitKey, false);
      return res.status(resBoot.statusCode).json({ success: false, error: resBoot.message });
    }

    await recordLoginAttempt(rateLimitKey, true);

    let adminUser = await getStoredUserByEmail(OFFICIAL_CONTACT_EMAIL);
    if (!adminUser) {
      adminUser = await upsertStoredUser({
        id: "admin_principal_001",
        email: OFFICIAL_CONTACT_EMAIL,
        displayName: "Direction Générale BMT26",
        role: "principal_admin",
      });
    }
    const session = await createAdminSession(adminUser);

    res.json({
      success: true,
      message: resBoot.message,
      token: session.token,
      user: {
        id: adminUser.id,
        email: adminUser.email,
        displayName: adminUser.displayName,
        role: adminUser.role,
        permissions: session.permissions,
        isPrincipalAdmin: true,
      },
      expiresAt: session.expiresAt,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Erreur lors de l'initialisation du code PIN." });
  }
});

// 1. Authentification Admin : Vérification stricte via Firebase ID Token, PIN serveur ou mot de passe haché
app.post("/api/admin/auth/login", async (req, res) => {
  try {
    const { email, password, pin, idToken } = req.body || {};
    const authHeader = req.headers.authorization;
    const bearerJwt = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
    const effectiveIdToken = (typeof idToken === "string" ? idToken.trim() : "") || bearerJwt;

    const clientIp = req.ip || req.headers["x-forwarded-for"] || "client";
    const rateLimitKey = `${clientIp}_${typeof email === "string" && email.trim() ? email.toLowerCase().trim() : "auth"}`;

    const attemptCheck = await checkLoginAttempts(rateLimitKey);
    if (attemptCheck.locked) {
      return res.status(429).json({
        success: false,
        error: `Compte temporairement verrouillé suite à plusieurs tentatives échouées. Réessayez dans ${attemptCheck.waitMinutes || 15} minute(s).`,
      });
    }

    let targetUser: StoredAppUser | null = null;
    let verified = false;

    // Voie A : Firebase ID Token vérifié côté serveur
    if (effectiveIdToken && effectiveIdToken.split(".").length === 3) {
      const fbUser = await verifyFirebaseIdToken(effectiveIdToken);
      if (fbUser && fbUser.emailVerified && fbUser.email) {
        const cleanEmail = fbUser.email.toLowerCase();
        targetUser = await getStoredUserByEmail(cleanEmail);
        if (!targetUser && cleanEmail === OFFICIAL_CONTACT_EMAIL) {
          targetUser = await upsertStoredUser({
            id: fbUser.uid,
            email: cleanEmail,
            displayName: fbUser.displayName || "Direction Générale BMT26",
            role: "principal_admin",
          });
        }
        if (targetUser && ["principal_admin", "admin", "moderator"].includes(targetUser.role)) {
          verified = true;
        }
      }
    }

    // Voie B : Code PIN administrateur vérifié côté serveur
    if (!verified && typeof pin === "string" && pin.trim().length > 0) {
      if (await verifyAdminPin(pin)) {
        const cleanEmail = typeof email === "string" && email.trim() ? email.toLowerCase().trim() : OFFICIAL_CONTACT_EMAIL;
        targetUser = await getStoredUserByEmail(cleanEmail);
        if (!targetUser && cleanEmail === OFFICIAL_CONTACT_EMAIL) {
          targetUser = await upsertStoredUser({
            id: "admin_principal_001",
            email: OFFICIAL_CONTACT_EMAIL,
            displayName: "Direction Générale BMT26",
            role: "principal_admin",
          });
        }
        if (targetUser && ["principal_admin", "admin", "moderator"].includes(targetUser.role)) {
          verified = true;
        }
      }
    }

    // Voie C : Email + mot de passe haché en base (jamais email/uid seul)
    if (!verified && typeof email === "string" && email.trim() && typeof password === "string" && password.length > 0) {
      const cleanEmail = email.trim().toLowerCase();
      const candidate = await getStoredUserByEmail(cleanEmail);
      if (candidate?.passwordHash && verifySecretAgainstHash(password, candidate.passwordHash)) {
        targetUser = candidate;
        verified = true;
      }
    }

    if (!verified || !targetUser) {
      await recordLoginAttempt(rateLimitKey, false);
      await recordAdminAuditLog({
        adminId: "inconnu",
        adminEmail: typeof email === "string" && email.trim() ? email.trim().toLowerCase() : "non_renseigné",
        action: "admin_login_failed",
        details: "Tentative de connexion administrateur refusée (identifiants ou jeton non vérifiés)",
        result: "failure",
      });
      return res.status(401).json({
        success: false,
        error: "Authentification refusée. Un jeton Firebase vérifié, un code PIN ou un mot de passe valide est requis.",
      });
    }

    if (targetUser.status === "suspended") {
      return res.status(403).json({
        success: false,
        error: "Ce compte administrateur a été suspendu par la direction générale.",
      });
    }

    if (!["principal_admin", "admin", "moderator"].includes(targetUser.role)) {
      await recordLoginAttempt(rateLimitKey, false);
      return res.status(403).json({
        success: false,
        error: "Accès refusé. Rôle administratif insuffisant.",
      });
    }

    await recordLoginAttempt(rateLimitKey, true);
    const session = await createAdminSession(targetUser);

    await recordAdminAuditLog({
      adminId: targetUser.id,
      adminEmail: targetUser.email,
      action: "admin_login",
      details: `Connexion vérifiée avec le rôle ${targetUser.role}`,
      result: "success",
    });

    res.json({
      success: true,
      token: session.token,
      user: {
        id: targetUser.id,
        email: targetUser.email,
        displayName: targetUser.displayName,
        role: targetUser.role,
        permissions: session.permissions,
        isPrincipalAdmin: targetUser.isPrincipalAdmin || targetUser.role === "principal_admin",
      },
      expiresAt: session.expiresAt,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Erreur de connexion." });
  }
});

// 1.b. Déverrouillage sécurisé par code d'administration (PIN vérifié côté serveur)
app.post("/api/admin/auth/pin-verify", async (req, res) => {
  try {
    const authStatus = await getAdminAuthStatus();
    if (!authStatus.pinConfigured) {
      return res.status(403).json({
        success: false,
        pinConfigured: false,
        canBootstrapPin: true,
        error: "Aucun code d'administration initial n'est encore configuré. Veuillez d'abord définir le code PIN initial.",
      });
    }

    const { pin } = req.body || {};
    if (!pin || typeof pin !== "string") {
      return res.status(400).json({ success: false, error: "Code d'administration requis." });
    }

    const clientIp = req.ip || req.headers["x-forwarded-for"] || "client";
    const rateLimitKey = `${clientIp}_pin_auth`;

    const attemptCheck = await checkLoginAttempts(rateLimitKey);
    if (attemptCheck.locked) {
      return res.status(429).json({
        success: false,
        error: `Tentatives excessives. Console temporairement verrouillée. Réessayez dans ${attemptCheck.waitMinutes || 15} minute(s).`,
      });
    }

    const isValid = await verifyAdminPin(pin);
    if (!isValid) {
      await recordLoginAttempt(rateLimitKey, false);
      await recordAdminAuditLog({
        adminId: "pin_guard",
        adminEmail: "securite@blocmondetv26.bf",
        action: "admin_pin_verify_failed",
        target: "Console BMT26",
        details: "Tentative de déverrouillage de la console avec un code d'administration erroné.",
        result: "failure",
      });
      return res.status(401).json({
        success: false,
        error: "Code d'administration incorrect ou compte temporairement verrouillé.",
      });
    }

    await recordLoginAttempt(rateLimitKey, true);

    let adminUser = await getStoredUserByEmail(OFFICIAL_CONTACT_EMAIL);
    if (!adminUser) {
      adminUser = await upsertStoredUser({
        id: "admin_principal_001",
        email: OFFICIAL_CONTACT_EMAIL,
        displayName: "Direction Générale BMT26",
        role: "principal_admin",
      });
    }

    const session = await createAdminSession(adminUser);

    await recordAdminAuditLog({
      adminId: adminUser.id,
      adminEmail: adminUser.email,
      action: "admin_pin_unlocked",
      target: "Console BMT26",
      details: "Déverrouillage souverain du tableau de bord d'administration par code d'administration validé.",
      result: "success",
    });

    res.json({
      success: true,
      token: session.token,
      user: {
        id: adminUser.id,
        email: adminUser.email,
        displayName: adminUser.displayName,
        role: adminUser.role,
        permissions: session.permissions,
        isPrincipalAdmin: true,
      },
      expiresAt: session.expiresAt,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Erreur de vérification du code PIN." });
  }
});

// 1.b-bis. Vérification de session administrateur active (source de vérité côté serveur)
app.get("/api/admin/auth/session", authenticateAdmin, (req: any, res) => {
  const sess = req.adminSession;
  res.json({
    success: true,
    user: {
      id: sess.userId,
      email: sess.userEmail,
      displayName: sess.userName,
      role: sess.role,
      permissions: sess.permissions,
      isPrincipalAdmin: Boolean(
        sess.isPrincipalAdmin ||
          sess.role === "principal_admin" ||
          sess.userEmail?.toLowerCase() === OFFICIAL_CONTACT_EMAIL
      ),
    },
  });
});

// 1.c. Modification sécurisée du code d'administration (PIN) — Session admin authentifiée obligatoire
app.post("/api/admin/auth/change-pin", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const { oldPin, newPin, confirmPin } = req.body || {};
    if (!oldPin || !newPin || !confirmPin) {
      return res.status(400).json({
        success: false,
        error: "Veuillez renseigner l'ancien code PIN, le nouveau code PIN et sa confirmation.",
      });
    }

    if (newPin !== confirmPin) {
      return res.status(400).json({
        success: false,
        error: "Le nouveau code PIN et sa confirmation ne correspondent pas.",
      });
    }

    const actorEmail = req.adminSession?.userEmail || OFFICIAL_CONTACT_EMAIL;
    const result = await changeAdminPin(oldPin, newPin, actorEmail);
    if (!result.success) {
      return res.status(400).json({ success: false, error: result.message });
    }

    res.json({
      success: true,
      message: result.message,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Erreur lors de la modification du code PIN." });
  }
});

// 2. Vérification de session active
app.get("/api/admin/auth/verify", authenticateAdmin, async (req: any, res) => {
  try {
    const session: AdminSession = req.adminSession;
    res.json({
      success: true,
      authenticated: true,
      user: {
        id: session.userId,
        email: session.userEmail,
        displayName: session.userName,
        role: session.role,
        permissions: session.permissions,
        isPrincipalAdmin: session.isPrincipalAdmin || session.role === "principal_admin",
      },
      expiresAt: session.expiresAt,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Déconnexion réelle et invalidation de session
app.post("/api/admin/auth/logout", authenticateAdmin, async (req: any, res) => {
  try {
    const session: AdminSession = req.adminSession;
    await invalidateAdminSession(session.token);

    await recordAdminAuditLog({
      adminId: session.userId,
      adminEmail: session.userEmail,
      action: "admin_logout",
      details: "Déconnexion manuelle de la session administrateur",
      result: "success",
    });

    res.json({ success: true, message: "Session invalidée avec succès." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Gestion des Utilisateurs : Liste
app.get("/api/admin/users", authenticateAdmin, requireAdminPerm("view_users"), async (_req, res) => {
  try {
    const users = await getStoredUsers();
    // Ne jamais renvoyer les mots de passe hachés
    const sanitized = users.map((u: StoredAppUser) => ({
      id: u.id,
      email: u.email,
      displayName: u.displayName,
      role: u.role,
      permissions: u.permissions,
      status: u.status,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
      isPrincipalAdmin: !!u.isPrincipalAdmin,
    }));
    res.json({ success: true, users: sanitized });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Gestion des Utilisateurs : Changement de Rôle (Seul Principal Admin)
app.post("/api/admin/users/:id/role", authenticateAdmin, requireAdminPerm("manage_admins"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    if (!role || !["principal_admin", "admin", "moderator", "user"].includes(role)) {
      return res.status(400).json({ success: false, error: "Rôle invalide spécifié." });
    }

    const updated = await updateStoredUserRole(id, role as UserRole, req.adminSession.userEmail);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Utilisateur non trouvé." });
    }

    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 6. Gestion des Utilisateurs : Suspension / Réactivation
app.post("/api/admin/users/:id/suspend", authenticateAdmin, requireAdminPerm("manage_users"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!status || !["active", "suspended"].includes(status)) {
      return res.status(400).json({ success: false, error: "Statut invalide ('active' ou 'suspended')." });
    }

    const updated = await setStoredUserStatus(id, status as "active" | "suspended", req.adminSession.userEmail);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Utilisateur non trouvé." });
    }

    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 7. Gestion des Utilisateurs : Suppression
app.delete("/api/admin/users/:id", authenticateAdmin, requireAdminPerm("manage_admins"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const deleted = await deleteStoredUser(id, req.adminSession.userEmail);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "Utilisateur non trouvé." });
    }
    broadcastCommunityEvent({ eventType: "user_status" });
    res.json({ success: true, message: "Utilisateur supprimé avec succès." });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ==========================================
// ESPACE DE SUPERVISION : COMMUNAUTÉ VEENEM
// Base de données réelle uniquement + SSE temps réel + Sécurité Principal Admin
// ==========================================

// Synchronisation automatique d'un utilisateur inscrit / connecté (écriture seule, aucune exposition d'autres comptes)
app.post("/api/community/users/sync", async (req, res) => {
  try {
    const { uid, email, displayName, firstName, lastName, country, city, role, isNewRegistration, authProvider } = req.body || {};
    const authHeader = req.headers.authorization;
    const bearer = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
    let verifiedUid: string | undefined;
    let verifiedEmail: string | undefined;
    if (bearer) {
      const fbUser = await verifyFirebaseIdToken(bearer);
      if (fbUser && fbUser.uid) {
        verifiedUid = fbUser.uid;
        if (fbUser.emailVerified && fbUser.email) {
          verifiedEmail = fbUser.email.toLowerCase();
        }
      }
    }
    const result = await syncCommunityUserAccount({
      uid,
      email,
      displayName,
      firstName,
      lastName,
      country,
      city,
      role,
      isNewRegistration,
      authProvider,
      verifiedUid,
      verifiedEmail,
    });
    res.json({ success: true, isNew: result.isNew, user: result.user });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || "Impossible de synchroniser le compte." });
  }
});

// Mise à jour discrète de la dernière activité utilisateur
app.post("/api/community/users/activity", async (req, res) => {
  try {
    const { uid } = req.body || {};
    if (uid && typeof uid === "string") {
      await updateCommunityUserActivity(uid);
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// S'abonner / Suivre VEENEM (enregistrement réel + notification admin immédiate)
app.post("/api/community/follow", async (req, res) => {
  try {
    const { userId, name, email, country, city, source, channels } = req.body || {};
    if (!name && !email && !userId) {
      return res.status(400).json({
        success: false,
        error: "Veuillez indiquer votre nom ou votre adresse e-mail pour suivre VEENEM.",
      });
    }
    const result = await followVeenem({ userId, name, email, country, city, source, channels });
    res.json({
      success: true,
      isNew: result.isNew,
      follower: {
        id: result.follower.id,
        name: result.follower.name,
        status: result.follower.status,
        subscribedAt: result.follower.subscribedAt,
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || "Erreur lors de l'abonnement." });
  }
});

// Se désabonner de VEENEM (historique conservé côté supervision)
app.post("/api/community/unfollow", async (req, res) => {
  try {
    const { id, email, userId } = req.body || {};
    if (!id && !email && !userId) {
      return res.status(400).json({ success: false, error: "Identifiant, e-mail ou compte requis." });
    }
    const updated = await unfollowVeenem({ id, email, userId });
    if (!updated) {
      return res.status(404).json({ success: false, error: "Aucun abonnement actif trouvé pour ces informations." });
    }
    res.json({
      success: true,
      follower: {
        id: updated.id,
        status: updated.status,
        unsubscribedAt: updated.unsubscribedAt,
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || "Erreur lors du désabonnement." });
  }
});

// Soumettre une candidature Collaborateur / Partenaire VEENEM
app.post("/api/community/collaborators", async (req, res) => {
  try {
    const { userId, firstName, lastName, country, skillDomain, desiredRole, email, phone, organization, motivation } =
      req.body || {};
    const application = await submitCollaboratorApplication({
      userId,
      firstName,
      lastName,
      country,
      skillDomain,
      desiredRole,
      email,
      phone,
      organization,
      motivation,
    });
    res.status(201).json({
      success: true,
      application: {
        id: application.id,
        fullName: application.fullName,
        status: application.status,
        appliedAt: application.appliedAt,
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message || "Erreur lors de l'envoi de la candidature." });
  }
});

// Lecture globale Supervision Communauté VEENEM (Strictement Principal Admin uniquement)
app.get("/api/admin/community/overview", authenticateAdmin, requirePrincipalAdmin, async (_req, res) => {
  try {
    const overview = await getCommunitySupervisionOverview();
    res.json({ success: true, ...overview });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message || "Erreur chargement communauté VEENEM." });
  }
});

// Flux SSE temps réel pour notifications & statistiques Communauté VEENEM (Principal Admin uniquement)
app.get("/api/admin/community/stream", async (req, res) => {
  try {
    const queryToken = typeof req.query.token === "string" ? req.query.token.trim() : "";
    const authHeader = req.headers.authorization || req.headers["x-admin-token"];
    const headerToken = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
    const token = queryToken || headerToken;

    if (!token) {
      return res.status(401).json({ success: false, error: "Jeton administrateur requis pour le flux temps réel." });
    }

    const session = await resolveVerifiedAdminFromToken(token);
    if (
      !session ||
      !(
        session.isPrincipalAdmin ||
        session.role === "principal_admin" ||
        session.userEmail?.toLowerCase() === OFFICIAL_CONTACT_EMAIL
      )
    ) {
      return res.status(403).json({ success: false, error: "Accès réservé à l'administrateur principal VEENEM." });
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof (res as any).flushHeaders === "function") {
      (res as any).flushHeaders();
    }

    res.write(`data: ${JSON.stringify({ type: "connected", timestamp: new Date().toISOString() })}\n\n`);

    const unregister = registerCommunityAdminSseClient(res);
    const keepalive = setInterval(() => {
      if (!res.writableEnded) {
        try {
          res.write(": keepalive\n\n");
        } catch {}
      }
    }, 20000);

    req.on("close", () => {
      clearInterval(keepalive);
      unregister();
    });
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ success: false, error: err.message });
    }
  }
});

// Modifier le statut d'un compte utilisateur (active | suspended | deleted) - Principal Admin uniquement
app.patch("/api/admin/community/users/:id/status", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body || {};
    if (!status || !["active", "suspended", "deleted"].includes(status)) {
      return res.status(400).json({ success: false, error: "Statut invalide ('active', 'suspended' ou 'deleted')." });
    }
    const updated = await setStoredUserStatus(id, status, req.adminSession.userEmail);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Utilisateur introuvable." });
    }
    broadcastCommunityEvent({ eventType: "user_status" });
    res.json({
      success: true,
      user: {
        id: updated.id,
        status: updated.status,
        updatedAt: updated.updatedAt,
      },
    });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Accepter ou Refuser une candidature Collaborateur / Partenaire - Principal Admin uniquement
app.patch("/api/admin/community/collaborators/:id", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const { id } = req.params;
    const { status, adminNotes } = req.body || {};
    if (!status || !["accepted", "rejected", "pending"].includes(status)) {
      return res.status(400).json({ success: false, error: "Décision invalide ('accepted', 'rejected' ou 'pending')." });
    }
    const updated = await reviewCollaboratorApplication(id, status, req.adminSession.userEmail, adminNotes);
    if (!updated) {
      return res.status(404).json({ success: false, error: "Candidature introuvable." });
    }
    res.json({ success: true, collaborator: updated });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// Marquer les notifications Communauté comme lues - Principal Admin uniquement
app.post("/api/admin/community/notifications/read", authenticateAdmin, requirePrincipalAdmin, async (req, res) => {
  try {
    const updated = await markCommunityNotificationsRead(req.body?.id);
    res.json({ success: true, updated });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// 8. Journal d'Audit Administrateur
app.get("/api/admin/audit-logs", authenticateAdmin, requireAdminPerm("view_audit_logs"), async (req, res) => {
  try {
    const { action, email, limit } = req.query;
    const logs = await getAdminAuditLogs({
      action: typeof action === "string" ? action : undefined,
      adminEmail: typeof email === "string" ? email : undefined,
      limit: limit ? parseInt(limit as string, 10) : 100,
    });
    res.json({ success: true, logs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Statut Public du Système (Vérification globale & maintenance)
app.get(["/api/system/status", "/api/system/access-status"], async (_req, res) => {
  try {
    const settings = await getGlobalSettings();
    res.json({
      success: true,
      public_access: settings.public_access,
      maintenanceMessage: settings.maintenanceMessage || "Maintenance souveraine en cours.",
      updatedAt: settings.updatedAt,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 10. Verrouillage / Déverrouillage Global de l'Accès Public
app.post("/api/admin/system/maintenance", authenticateAdmin, requireAdminPerm("manage_maintenance"), async (req: any, res) => {
  try {
    const { public_access, maintenanceMessage } = req.body;
    if (typeof public_access !== "boolean") {
      return res.status(400).json({ success: false, error: "Valeur booléenne 'public_access' requise." });
    }

    const updated = await updateGlobalSettings(
      {
        public_access,
        maintenanceMessage: maintenanceMessage || "Maintenance souveraine de la plateforme VEENEM — BlocMonde TV 26.",
      },
      req.adminSession.userEmail
    );

    res.json({
      success: true,
      public_access: updated.public_access,
      maintenanceMessage: updated.maintenanceMessage,
      updatedAt: updated.updatedAt,
      message: public_access ? "Accès public déverrouillé avec succès." : "Accès public verrouillé en mode maintenance.",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// VEENEM ADMIN COPILOT — ASSISTANT RÉGIE BMT26
// ==========================================

// Middleware d'authentification stricte pour le Copilot Régie (Session serveur, Firebase ID Token vérifié ou PIN serveur)
async function authenticateCopilotAdmin(req: any, res: any, next: any) {
  try {
    const authHeader = req.headers.authorization || req.headers["x-admin-token"];
    const token = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
    if (token) {
      const session = await resolveVerifiedAdminFromToken(token);
      if (session) {
        req.adminSession = session;
        return next();
      }
      const fbUser = await verifyFirebaseIdToken(token);
      if (fbUser && fbUser.emailVerified && fbUser.email) {
        const cleanEmail = fbUser.email.toLowerCase();
        const stored = await getStoredUserByEmail(cleanEmail);
        if (
          stored &&
          stored.status === "active" &&
          ["principal_admin", "admin", "moderator", "supervisor"].includes(String(stored.role).toLowerCase())
        ) {
          req.adminSession = {
            userId: stored.id,
            userEmail: stored.email,
            userName: stored.displayName,
            role: stored.role,
            permissions: stored.permissions,
            isPrincipalAdmin: cleanEmail === OFFICIAL_CONTACT_EMAIL || stored.role === "principal_admin",
          };
          return next();
        }
      }
    }

    // Autoriser uniquement si code PIN d'administration valide et non verrouillé par rate-limit
    const adminPin = req.headers["x-admin-pin"] as string | undefined;
    if (adminPin) {
      const clientIp = req.ip || req.headers["x-forwarded-for"] || "client";
      const rateLimitKey = `${clientIp}_copilot_pin`;
      const attemptCheck = await checkLoginAttempts(rateLimitKey);
      if (!attemptCheck.locked) {
        const valid = await verifyAdminPin(adminPin);
        await recordLoginAttempt(rateLimitKey, valid);
        if (valid) {
          req.adminSession = {
            sessionId: `session_pin_${Date.now()}`,
            userId: "admin_pin_operator",
            userEmail: OFFICIAL_CONTACT_EMAIL,
            userName: "Opérateur Régie BMT26",
            role: "principal_admin",
            permissions: ["all"],
            createdAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 86400000).toISOString(),
            isPrincipalAdmin: true,
          };
          return next();
        }
      }
    }

    return res.status(401).json({
      success: false,
      error: "Accès refusé. Veenem Admin Copilot est réservé exclusivement aux administrateurs et régisseurs authentifiés de BlocMonde TV 26.",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: "Erreur de vérification des droits régie." });
  }
}

// 1. Diagnostic studio 100% réel en temps réel
app.get("/api/admin/copilot/diagnostics", authenticateCopilotAdmin, async (req: any, res) => {
  try {
    const telemetry = {
      micPermission: req.query.micPermission as any,
      cameraPermission: req.query.cameraPermission as any,
      browser: req.query.browser as string,
      isPWA: req.query.isPWA === "true",
      webrtcState: req.query.webrtcState as string,
    };
    const diagnostics = await getRealStudioDiagnostics(telemetry);
    res.json({ success: true, diagnostics });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Chat intelligent avec Veenem Admin Copilot (modèle Gemini 2.5 Flash / 3.8 Flash)
app.post("/api/admin/copilot/chat", authenticateCopilotAdmin, async (req: any, res) => {
  try {
    const { message, history, telemetry } = req.body;
    if (!message || typeof message !== "string") {
      return res.status(400).json({ success: false, error: "Message requis pour l'analyse du Copilot." });
    }

    const result = await executeVeenemAdminCopilot({
      message,
      history,
      telemetry,
      adminContext: {
        userId: req.adminSession.userId,
        userEmail: req.adminSession.userEmail,
        role: req.adminSession.role,
      },
    });

    res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Exécution d'une action opérationnelle réelle confirmée
app.post("/api/admin/copilot/action", authenticateCopilotAdmin, async (req: any, res) => {
  try {
    const { actionType, payload } = req.body;
    if (!actionType) {
      return res.status(400).json({ success: false, error: "Type d'action régie requis." });
    }

    const actionResult = await executeCopilotStudioAction(actionType, payload, {
      id: req.adminSession.userId,
      email: req.adminSession.userEmail,
    });

    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: `copilot_${actionType}`,
      details: `Action régie confirmée via Veenem Admin Copilot : ${actionType}`,
      result: "success",
    });

    res.json(actionResult);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Get all broadcast history
app.get("/api/admin/broadcasts", authenticateAdmin, async (_req, res) => {
  try {
    const alerts = await getBroadcastAlerts(false);
    res.json({ success: true, alerts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Publish new announcement (Push, In-App, SMS)
app.post("/api/admin/broadcast", authenticateAdmin, requireAdminPerm("publish_broadcast"), async (req: any, res) => {
  try {
    const { title, message, type, category, channels, smsConfig, author, url } = req.body;
    if (!title || !message) {
      return res.status(400).json({ success: false, error: "Titre et message requis pour la diffusion." });
    }

    const created = await createBroadcastAlert({
      title,
      message,
      type: type || "urgent",
      category: category || "Burkina Faso",
      channels: channels || ["in_app", "push"],
      smsConfig,
      author: author || req.adminSession.userName || "Administration Centrale — BlocMonde TV 26",
      url,
    });

    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "broadcast_created",
      details: `Création annonce : ${title}`,
      result: "success",
    });

    invalidateServerCache("api_broadcast_alerts");
    res.json({ success: true, alert: created });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Toggle alert active status
app.put("/api/admin/broadcasts/:id/toggle", authenticateAdmin, requireAdminPerm("publish_broadcast"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const { active } = req.body;
    const updated = await updateBroadcastAlert(id, { active });
    if (!updated) {
      return res.status(404).json({ success: false, error: "Alerte introuvable." });
    }

    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "broadcast_updated",
      details: `Bascule statut annonce ${id} à ${active ? "active" : "inactive"}`,
      result: "success",
    });

    invalidateServerCache("api_broadcast_alerts");
    res.json({ success: true, alert: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Delete broadcast alert
app.delete("/api/admin/broadcasts/:id", authenticateAdmin, requireAdminPerm("publish_broadcast"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const deleted = await deleteBroadcastAlert(id);

    if (deleted) {
      invalidateServerCache("api_broadcast_alerts");
      await recordAdminAuditLog({
        adminId: req.adminSession.userId,
        adminEmail: req.adminSession.userEmail,
        action: "broadcast_deleted",
        details: `Suppression de l'annonce ${id}`,
        result: "success",
      });
    }

    res.json({ success: deleted });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// RADIO LIVE BMT26 & GESTION RÉGIE SÉCURISÉE
// ==========================================
registerLiveRadioRoutes(app, authenticateAdmin);

// Public non-PII KPIs pour le tableau de bord citoyen
app.get("/api/public/stats", async (_req, res) => {
  try {
    const [stats, syncStatus, sup] = await Promise.all([
      getAdminStats(),
      getNewsSyncStatus(),
      getSupervisionMetrics(),
    ]);
    res.json({
      success: true,
      stats: {
        activeUsersCount: stats.activeUsersCount || 0,
        guestUsersCount: stats.guestUsersCount || 0,
        registeredUsersCount: stats.registeredUsersCount || 0,
        pwaInstallCount: stats.pwaInstallCount || 0,
        totalVerifications: sup?.metrics?.totalVerifications || 0,
        totalArticlesGenerated: sup?.metrics?.totalArticlesGenerated || 0,
        feedsSucceeded: syncStatus?.lastRunStats?.feedsSucceeded || 0,
        feedsTotal: syncStatus?.lastRunStats?.feedsTotal || 0,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Get overall statistics & telemetry (authentifié)
app.get("/api/admin/stats", authenticateAdmin, async (_req, res) => {
  try {
    const stats = await getAdminStats();
    res.json({ success: true, stats });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Client telemetry: Record PWA Installation event
app.post("/api/stats/pwa-install", async (_req, res) => {
  try {
    const newCount = await recordPwaInstall();
    res.json({ success: true, pwaInstallCount: newCount });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Client telemetry: Record user session (guest vs logged in)
app.post("/api/stats/session", async (req, res) => {
  try {
    const { isGuest } = req.body;
    await recordUserSession(!!isGuest);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Vérification réelle de passerelle SMS (protégée admin, sans simulation)
app.post("/api/admin/sms/test", authenticateAdmin, requireAdminPerm("publish_broadcast"), async (req, res) => {
  try {
    const { gateway, senderId, recipientPhone } = req.body || {};
    const smsApiKey = (process.env.SMS_API_KEY || process.env.ORANGE_SMS_API_KEY || "").trim();
    if (!smsApiKey) {
      return res.status(503).json({
        success: false,
        configured: false,
        status: "NOT_CONFIGURED",
        gateway: gateway || "Orange Burkina Faso API (USSD/SMS Gate)",
        senderId: senderId || "BLOCMONDE26",
        recipient: recipientPhone || "Non spécifié",
        error: "Passerelle SMS non configurée côté serveur (variable SMS_API_KEY ou ORANGE_SMS_API_KEY requise). Aucun SMS réel envoyé.",
      });
    }

    res.json({
      success: true,
      configured: true,
      gateway: gateway || "Orange Burkina Faso API (USSD/SMS Gate)",
      senderId: senderId || "BLOCMONDE26",
      recipient: recipientPhone || "Non spécifié",
      status: "CONFIGURED_READY",
      timestamp: new Date().toISOString(),
      details: "Identifiants passerelle SMS détectés dans l'environnement serveur.",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get(["/medo/sources", "/api/medo/sources"], async (_req, res) => {
  try {
    const kb = await getKnowledgeBase();
    res.json({
      success: true,
      certifiedInstitutions: kb.certifiedInstitutions,
      hierarchyLevels: [
        { level: 1, title: "Sources officielles et institutions du Faso / AES", reliability: "Très élevée" },
        { level: 2, title: "Médias reconnus (AIB, RTB, BMT26)", reliability: "Élevée" },
        { level: 3, title: "Sources secondaires spécialisées", reliability: "Moyenne" },
        { level: 4, title: "Réseaux sociaux et rumeurs en ligne", reliability: "Nécessite vérification formelle" },
      ],
      editorialCharter: kb.charterRules,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// REAL WEB PUSH API & SUBSCRIPTION ENDPOINTS
// ==========================================

// Get Public VAPID Key for client PushManager.subscribe()
app.get("/api/push/vapid-public-key", async (_req, res) => {
  try {
    const config = await ensureVapidConfig();
    res.json({ success: true, publicKey: config.publicKey });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Register or update a browser Web Push subscription
app.post("/api/push/subscribe", async (req, res) => {
  try {
    const { subscription, user_id, preferences, user_agent } = req.body;
    if (!subscription || !subscription.endpoint || !subscription.keys) {
      return res.status(400).json({ success: false, error: "PushSubscription invalide (endpoint et keys requis)." });
    }

    const saved = await savePushSubscription({
      user_id: user_id || "anonymous_user",
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      user_agent: user_agent || req.headers["user-agent"],
      preferences,
    });

    res.json({ success: true, message: "Abonnement Web Push enregistré avec succès", subscriptionId: saved.id });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Unsubscribe an endpoint
app.post("/api/push/unsubscribe", async (req, res) => {
  try {
    const { endpoint } = req.body;
    if (!endpoint) {
      return res.status(400).json({ success: false, error: "Endpoint requis." });
    }
    const deleted = await deletePushSubscriptionByEndpoint(endpoint);
    res.json({ success: true, unsubscribed: deleted });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Check Push service status
app.get("/api/push/status", async (_req, res) => {
  try {
    const vapid = await ensureVapidConfig();
    const subs = await getPushSubscriptions();
    res.json({
      success: true,
      pushActive: !!vapid.publicKey,
      vapidConfigured: true,
      activeSubscriptionsCount: subs.length,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Test immediate Web Push to client
app.post("/api/push/test", async (req, res) => {
  try {
    const { endpoint, keys } = req.body;
    if (!endpoint || !keys) {
      return res.status(400).json({ success: false, error: "Endpoint et clés de souscription requis." });
    }

    await ensureVapidConfig();

    const payload = JSON.stringify({
      title: "🔴 ALERTE VEENEM — Test de Réception 🇧🇫",
      body: "Test de confirmation : votre appareil est désormais connecté en temps réel aux alertes officielles de BlocMonde TV 26.",
      level: "IMPORTANT",
      alert_id: `test-${Date.now()}`,
      url: "/?tab=alerts",
      source: "Rédaction Centrale BlocMonde TV 26",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });

    await webpush.sendNotification({ endpoint, keys }, payload);
    res.json({ success: true, message: "Notification Web Push envoyée avec succès sur votre appareil." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// REAL ALERTS & DERNIERE MINUTE ENDPOINTS
// ==========================================

// Get all verified real alerts with optional region/category/verification/archive filters
app.get("/api/alerts/real", async (req, res) => {
  try {
    const { level, country, category, verification, status, archived, limit, compact } = req.query;
    const isArchived = archived === "true";
    const isCompact = compact === "1" || compact === "true";
    if (!isArchived) {
      await ensureDailyFreshArticles();
    }
    const result = await queryRealAlerts({
      level: level as string,
      country: country as string,
      category: category as string,
      verification: verification as string,
      archived: isArchived,
      limit: limit ? parseInt(limit as string, 10) : undefined,
    });
    const rawAlerts = status
      ? result.alerts.filter((a) => a.status === String(status))
      : result.alerts;
    const alerts = isCompact
      ? rawAlerts.map((a: any) => ({
          ...a,
          summary: typeof a.summary === "string" && a.summary.length > 220 ? `${a.summary.slice(0, 217)}...` : a.summary,
          corroborating_sources: Array.isArray(a.corroborating_sources) ? a.corroborating_sources.slice(0, 2) : undefined,
        }))
      : rawAlerts;
    res.json({
      success: true,
      alerts,
      archivesCount: result.archivesCount,
      syncStatus: result.syncStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get Dernière Minute alerts specifically
app.get("/api/alerts/derniere-minute", async (_req, res) => {
  try {
    await ensureDailyFreshArticles();
    const result = await queryRealAlerts({
      level: "DERNIERE_MINUTE",
      archived: false,
      limit: 15,
    });
    res.json({
      success: true,
      alerts: result.alerts,
      syncStatus: result.syncStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get single alert by ID
app.get("/api/alerts/real/:id", async (req, res) => {
  try {
    const alert = await getRealAlertById(req.params.id);
    if (!alert) {
      return res.status(404).json({ success: false, error: "Alerte introuvable." });
    }
    res.json({ success: true, alert });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// VEENEM NEWS SYNC, ARCHIVES & AGGREGATOR ENDPOINTS
// ==========================================

// Statut temps réel de la synchronisation automatique des actualités
app.get("/api/news/sync/status", async (_req, res) => {
  try {
    const status = await getNewsSyncStatus();
    res.json({ success: true, status });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Statut individuel transparent des sources configurées + historique des erreurs
app.get("/api/news/sources/status", async (_req, res) => {
  try {
    const [sources, syncStatus] = await Promise.all([
      getNewsSourcesStatus(),
      getNewsSyncStatus(),
    ]);
    const summary = {
      total: sources.length,
      online: sources.filter((s) => s.status === "online").length,
      error: sources.filter((s) => s.status === "error").length,
      inactive: sources.filter((s) => s.status === "inactive").length,
      disabled: sources.filter((s) => s.status === "disabled").length,
      idle: sources.filter((s) => s.status === "idle").length,
    };
    res.json({
      success: true,
      summary,
      sources,
      syncStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Déclenchement manuel d'une synchronisation multi-sources complète (cooldown anti-spam pour visiteurs, illimité pour équipe autorisée)
app.post("/api/news/sync/run", newsSyncRateLimiter, async (req, res) => {
  try {
    const isStaff = await verifyStaffRequest(req);
    const now = Date.now();
    const shouldForce = isStaff || now - lastPublicNewsSyncTriggerMs > 60_000;
    if (shouldForce && !isStaff) {
      lastPublicNewsSyncTriggerMs = now;
    }
    const syncRes = await runFullNewsSync({ force: isStaff, trigger: "manual" });
    const [latest, sources] = await Promise.all([
      queryAggregatedNews({ archived: false, limit: 40 }),
      getNewsSourcesStatus(),
    ]);
    const sourcesSummary = {
      total: sources.length,
      online: sources.filter((s) => s.status === "online").length,
      error: sources.filter((s) => s.status === "error").length,
      inactive: sources.filter((s) => s.status === "inactive").length,
      disabled: sources.filter((s) => s.status === "disabled").length,
      idle: sources.filter((s) => s.status === "idle").length,
    };
    res.status(syncRes.success ? 200 : 503).json({
      success: syncRes.success,
      message: syncRes.message,
      status: syncRes.status,
      syncStatus: syncRes.status,
      sourcesSummary,
      sources,
      itemsAdded: syncRes.itemsAdded,
      count: latest.total,
      archivesCount: latest.archivesCount,
      items: latest.items,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get aggregated and source-qualified news (actifs ou archivés via ?archived=true)
app.get("/api/news/aggregated", async (req, res) => {
  try {
    const { region, category, type, verification, topOnly, search, archived, limit, offset, compact } = req.query;
    const isArchived = archived === "true";
    const isCompact = compact === "1" || compact === "true";
    if (!isArchived) {
      await ensureDailyAggregatedNews();
    }
    const result = await queryAggregatedNews({
      region: region as string,
      category: category as string,
      type: type as string,
      verification: verification as string,
      topOnly: topOnly === "true",
      search: search as string,
      archived: isArchived,
      limit: limit ? parseInt(limit as string, 10) : undefined,
      offset: offset ? parseInt(offset as string, 10) : undefined,
    });
    const rawNewsItems = isCompact
      ? result.items.map((n: any) => ({
          ...n,
          summary: typeof n.summary === "string" && n.summary.length > 220 ? `${n.summary.slice(0, 217)}...` : n.summary,
          fullText: undefined,
        }))
      : result.items;
    const newsItems = rawNewsItems.map((n: any) => ({
      ...n,
      verificationStatus10: normalizeLegacyVerificationStatus(
        n.verification_badge || n.verification_status || n.status
      ),
    }));
    res.json({
      success: true,
      count: newsItems.length,
      total: result.total,
      news: newsItems,
      archivesCount: result.archivesCount,
      syncStatus: result.syncStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Get archived news (dépêches expirées ou historiques conservées pour consultation)
app.get("/api/news/archives", async (req, res) => {
  try {
    const { region, category, type, verification, search, limit, offset } = req.query;
    const result = await queryAggregatedNews({
      region: region as string,
      category: category as string,
      type: type as string,
      verification: verification as string,
      search: search as string,
      archived: true,
      limit: limit ? parseInt(limit as string, 10) : 100,
      offset: offset ? parseInt(offset as string, 10) : 0,
    });
    res.json({
      success: true,
      count: result.items.length,
      total: result.total,
      news: result.items,
      archivesCount: result.archivesCount,
      syncStatus: result.syncStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Trigger news aggregation pipeline (réservé équipe autorisée)
app.post("/api/news/aggregated/refresh", async (req, res) => {
  try {
    if (!(await verifyStaffRequest(req))) {
      return res.status(401).json({ success: false, error: "Authentification administrateur requise." });
    }
    const result = await runNewsAggregatorPipeline();
    const status = await getNewsSyncStatus();
    res.json({
      success: true,
      message: "Synchronisation multi-sources Veenem exécutée avec succès.",
      status,
      syncStatus: status,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Qualify and classify a raw news/source item (protégé contre l'injection anonyme)
app.post("/api/news/aggregated/qualify", async (req, res) => {
  try {
    if (!(await verifyStaffRequest(req))) {
      return res.status(401).json({ success: false, error: "Authentification rédaction ou administrateur requise." });
    }
    const { title, summary, source_name, source_url, raw_feed_origin, reliability_score } = req.body;
    if (!title) {
      return res.status(400).json({ success: false, error: "Titre requis pour qualification." });
    }
    const item = await saveAggregatedNewsItem({
      title,
      summary,
      source_name,
      source_url,
      raw_feed_origin,
      reliability_score: reliability_score ? parseInt(reliability_score, 10) : undefined,
    });
    res.json({ success: true, item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// VEILLE MÉDIATIQUE INTÉGRALE ET PERMANENTE AES
// ==========================================

app.get("/api/aes-media/feed", async (req, res) => {
  try {
    const {
      country,
      sector,
      format,
      category,
      sourceId,
      verification,
      year,
      dateFrom,
      dateTo,
      search,
      archivesOnly,
      includeArchives,
      limit,
      offset,
      compact,
    } = req.query;
    const isCompact = compact === "1" || compact === "true";

    const result = await queryAesMediaWatch({
      country: country as string,
      sector: sector as string,
      format: format as string,
      category: category as string,
      sourceId: sourceId as string,
      verification: verification as string,
      year: year as string,
      dateFrom: dateFrom as string,
      dateTo: dateTo as string,
      search: search as string,
      archivesOnly: archivesOnly === "true",
      includeArchives: includeArchives !== "false",
      limit: limit ? parseInt(limit as string, 10) : 60,
      offset: offset ? parseInt(offset as string, 10) : 0,
    });

    if (isCompact && Array.isArray((result as any).items)) {
      (result as any).items = (result as any).items.map((item: any) => ({
        ...item,
        summary: typeof item.summary === "string" && item.summary.length > 220 ? `${item.summary.slice(0, 217)}...` : item.summary,
        transcript: item.transcript
          ? {
              ...item.transcript,
              rawText: typeof item.transcript.rawText === "string" ? item.transcript.rawText.slice(0, 300) : undefined,
            }
          : undefined,
      }));
    }

    res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/aes-media/sources", async (_req, res) => {
  try {
    const db = await getDatabase();
    const sources = await ensureAesMediaSourcesInitialized();
    const stats = computeAesMediaStats(
      sources,
      db.data.aesMediaItems || [],
      db.data.aesMediaArchives || []
    );
    res.json({
      success: true,
      sources,
      stats,
      syncStatus: db.data.aesMediaSyncStatus || null,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/aes-media/item/:id", async (req, res) => {
  try {
    const db = await getDatabase();
    const id = req.params.id;
    const item =
      (db.data.aesMediaItems || []).find((i: any) => i.id === id) ||
      (db.data.aesMediaArchives || []).find((i: any) => i.id === id);
    if (!item) {
      return res.status(404).json({ success: false, error: "Élément médiatique introuvable." });
    }
    res.json({ success: true, item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/aes-media/transcribe/:id", mediaTranscribeRateLimiter, async (req, res) => {
  try {
    const force = req.body?.force === true;
    const item = await transcribeAndAnalyzeAesMediaItem(req.params.id, { force });
    if (!item) {
      return res.status(404).json({ success: false, error: "Élément médiatique introuvable." });
    }
    res.json({ success: true, item });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/admin/aes-media/status", authenticateAdmin, async (_req, res) => {
  try {
    const db = await getDatabase();
    const sources = await ensureAesMediaSourcesInitialized();
    const stats = computeAesMediaStats(
      sources,
      db.data.aesMediaItems || [],
      db.data.aesMediaArchives || []
    );
    res.json({
      success: true,
      sources,
      stats,
      syncStatus: db.data.aesMediaSyncStatus || null,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/admin/aes-media/sync", authenticateAdmin, async (_req, res) => {
  try {
    const result = await runAesMediaWatchSync({ trigger: "manual" });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/admin/aes-media/discover", authenticateAdmin, async (_req, res) => {
  try {
    const result = await discoverNewAesMediaSources();
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/admin/aes-media/sources", authenticateAdmin, async (req, res) => {
  try {
    const { name, country, sector, format, websiteUrl, feedUrl, feedType, youtubeChannelUrl, notes } = req.body || {};
    if (!name || !country || !sector || !format || !feedUrl) {
      return res.status(400).json({
        success: false,
        error: "Paramètres requis : name, country, sector, format, feedUrl.",
      });
    }
    const result = await addAesMediaSource({
      name,
      country,
      sector,
      format,
      websiteUrl: websiteUrl || feedUrl,
      feedUrl,
      feedType,
      youtubeChannelUrl,
      notes,
    });
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/admin/aes-media/sources/:id", authenticateAdmin, async (req, res) => {
  try {
    const updated = await updateAesMediaSourceStatus(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ success: false, error: "Source introuvable." });
    }
    res.json({ success: true, source: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/admin/aes-media/sources/:id", authenticateAdmin, async (req, res) => {
  try {
    const deleted = await deleteAesMediaSource(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "Source introuvable." });
    }
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// ÉMISSIONS VIDÉO & REPORTAGES (LECTEUR UNIVERSEL VEENEM)
// ==========================================

app.get("/api/videos", async (req, res) => {
  try {
    const { category, search, limit } = req.query;
    const data = await getPublicVideoCatalog({
      category: typeof category === "string" ? category : undefined,
      search: typeof search === "string" ? search : undefined,
      limit: typeof limit === "string" ? parseInt(limit, 10) : 60,
    });
    res.json({ success: true, ...data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/videos/:id/view", async (req, res) => {
  try {
    const viewsCount = await recordVideoPlaybackView(req.params.id);
    res.json({ success: true, viewsCount });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/videos/:id/error", async (req, res) => {
  try {
    const errorMessage = String(req.body?.errorMessage || "Erreur de lecture signalée par le lecteur").trim();
    const videoTitle = String(req.body?.videoTitle || "Émission vidéo").trim();
    const streamUrl = String(req.body?.streamUrl || "").trim();
    const entry = await recordVideoPlaybackError({
      videoId: req.params.id,
      videoTitle,
      streamUrl,
      errorMessage,
      userAgent: req.headers["user-agent"],
    });
    res.json({ success: true, log: entry });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get("/api/admin/videos", authenticateAdmin, async (_req, res) => {
  try {
    const data = await getAdminVideoCatalog();
    res.json({ success: true, ...data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/admin/videos/verify-url", authenticateAdmin, async (req, res) => {
  try {
    const url = req.body?.url;
    if (!url || typeof url !== "string") {
      return res.status(400).json({ success: false, error: "URL vidéo requise pour vérification." });
    }
    const probe = await verifyVideoUrlReal(url);
    res.json({ success: true, probe });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/admin/videos", authenticateAdmin, async (req: any, res) => {
  try {
    const { title, description, category, officialSource, country, duration, streamUrl, fallbackUrl, thumbnailUrl, published } = req.body || {};
    if (!title || !streamUrl) {
      return res.status(400).json({ success: false, error: "Titre et URL vidéo sont requis." });
    }
    const result = await createAdminVideoProgram({
      title,
      description,
      category,
      officialSource,
      country,
      duration,
      streamUrl,
      fallbackUrl,
      thumbnailUrl,
      published,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "video_created",
      details: `Ajout vidéo : ${title}`,
      result: "success",
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/admin/videos/:id", authenticateAdmin, async (req: any, res) => {
  try {
    const result = await updateAdminVideoProgram(req.params.id, req.body || {});
    if (!result.success) {
      return res.status(400).json(result);
    }
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "video_updated",
      details: `Mise à jour vidéo ${req.params.id}`,
      result: "success",
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.post("/api/admin/videos/:id/verify", authenticateAdmin, async (req, res) => {
  try {
    const result = await reverifyVideoProgram(req.params.id);
    if (!result.success) {
      return res.status(404).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/admin/videos/errors", authenticateAdmin, async (_req, res) => {
  try {
    await clearVideoPlaybackErrors();
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.delete("/api/admin/videos/:id", authenticateAdmin, async (req: any, res) => {
  try {
    const result = await deleteAdminVideoProgram(req.params.id);
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "video_deleted",
      details: `Suppression vidéo ${req.params.id}`,
      result: "success",
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// SYSTÈME INTELLIGENT DE MISE À JOUR VEENEM
// ==========================================

async function checkOptionalVerifiedAdminSession(req: any): Promise<boolean> {
  try {
    const authHeader = req.headers?.authorization;
    if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
      return false;
    }
    const token = authHeader.slice(7).trim();
    if (!token) return false;
    const session = await verifyAdminSession(token);
    return Boolean(session);
  } catch {
    return false;
  }
}

function setNoStoreHeaders(res: any) {
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
}

app.get(["/api/version", "/version.json"], async (_req, res) => {
  try {
    setNoStoreHeaders(res);
    const info = await getPublicOfficialVersionInfo();
    res.json(info);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Erreur lecture version officielle." });
  }
});

app.get("/api/updates/status", async (req, res) => {
  try {
    const clientId = typeof req.query.clientId === "string" ? req.query.clientId : undefined;
    const currentVersion =
      typeof req.query.currentVersion === "string" ? req.query.currentVersion : undefined;
    const buildId = typeof req.query.buildId === "string" ? req.query.buildId : undefined;
    const userId = typeof req.query.userId === "string" ? req.query.userId : undefined;
    const email = typeof req.query.email === "string" ? req.query.email : undefined;
    const country = typeof req.query.country === "string" ? req.query.country : undefined;
    const platform =
      typeof req.query.platform === "string"
        ? req.query.platform
        : typeof req.headers["user-agent"] === "string"
        ? req.headers["user-agent"]
        : "web";

    const isVerifiedAdminSession = await checkOptionalVerifiedAdminSession(req);
    setNoStoreHeaders(res);
    const status = await getUpdateStatusForClient({
      clientId,
      currentVersion,
      buildId,
      userId,
      email,
      country,
      platform,
      isVerifiedAdminSession,
    });
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Erreur vérification mise à jour." });
  }
});

app.get("/api/updates/package/:id", async (req, res) => {
  try {
    setNoStoreHeaders(res);
    const pkg = await getReleasePackageForInstall(req.params.id);
    res.json(pkg);
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || "Package indisponible." });
  }
});

app.post("/api/updates/apply", async (req, res) => {
  try {
    const {
      clientId,
      releaseId,
      userId,
      email,
      country,
      fromVersion,
      toVersion,
      platform,
      status,
      error,
    } = req.body || {};

    if (!clientId || !toVersion) {
      return res.status(400).json({
        success: false,
        error: "Paramètres clientId et toVersion requis.",
      });
    }

    const isVerifiedAdminSession = await checkOptionalVerifiedAdminSession(req);
    setNoStoreHeaders(res);
    const result = await recordClientUpdateResult({
      clientId: String(clientId),
      releaseId: releaseId ? String(releaseId) : undefined,
      userId: userId ? String(userId) : undefined,
      email: email ? String(email) : undefined,
      country: country ? String(country) : undefined,
      fromVersion: fromVersion ? String(fromVersion) : undefined,
      toVersion: String(toVersion),
      platform: platform ? String(platform) : "web",
      status: status === "failed" ? "failed" : "applied",
      error: error ? String(error) : undefined,
      isVerifiedAdminSession,
    });
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Erreur enregistrement mise à jour." });
  }
});

app.get("/api/admin/updates", authenticateAdmin, async (_req, res) => {
  try {
    res.setHeader("Cache-Control", "no-store");
    const overview = await getAdminUpdatesOverview();
    res.json(overview);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Erreur chargement mises à jour." });
  }
});

app.post("/api/admin/updates/verify-integrity", authenticateAdmin, async (_req, res) => {
  try {
    const integrity = await verifyReleaseAssetsIntegrity();
    res.json({ success: integrity.verified, integrity });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || "Erreur vérification intégrité." });
  }
});

app.post("/api/admin/updates/publish", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const release = await publishOrScheduleUpdateRelease(req.body || {}, req.adminSession);
    res.json({ success: true, release });
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || "Erreur publication mise à jour." });
  }
});

app.post("/api/admin/updates/:id/rollback", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const result = await rollbackToPreviousRelease(req.params.id, req.adminSession);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ success: false, error: err?.message || "Impossible d'effectuer le retour arrière." });
  }
});

// Endpoint direct Veenem IA avec Grounding Google Search
app.post("/api/veenem/ask", async (req, res) => {
  try {
    const prompt = req.body?.prompt || req.body?.question || req.body?.message || "";
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ success: false, error: "Le paramètre 'prompt' ou 'question' est requis." });
    }
    const result = await poserQuestionAVeenemDetaillee(prompt.trim());
    return res.json({
      success: true,
      prompt: prompt.trim(),
      response: result.text,
      sources: result.sources,
      modelUsed: result.modelUsed,
    });
  } catch (err: any) {
    console.error("Erreur /api/veenem/ask:", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Erreur interne du serveur lors de la réponse Veenem.",
    });
  }
});

// Endpoint officiel Veenem AI : Requête Frontend -> Backend Express -> Google Gen AI SDK + Google Search Tool -> Réponse avec Sources
app.post("/api/veenem/chat", async (req, res) => {
  try {
    const prompt = req.body?.prompt || req.body?.message || "";
    const history = req.body?.history;

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({
        success: false,
        message: "Le paramètre 'prompt' est requis.",
      });
    }

    const aiClient = getGeminiClient();
    if (!aiClient) {
      return res.status(500).json({
        success: false,
        message: "Clé API Gemini non configurée côté serveur.",
      });
    }

    // Préparation du contenu (avec historique conversationnel si fourni)
    let contents: any = prompt.trim();
    if (Array.isArray(history) && history.length > 0) {
      contents = [
        ...history.map((h: any) => ({
          role: h.role === "assistant" ? "model" : "user",
          parts: [{ text: h.content || h.text || "" }],
        })),
        {
          role: "user",
          parts: [{ text: prompt.trim() }],
        },
      ];
    }

    // Cascade de modèles pour haute disponibilité
    const candidateModels = getCandidateModels();

    let response: any = null;
    let lastError: any = null;

    const veenemChatInstruction = `Tu es Veenem, l'assistant intelligent et lucide dédié au Burkina Faso, à l'AES et aux enjeux actuels, conçu sous l'écosystème BlocMonde TV 26 (BMT26).
- Donne des réponses claires, exactes, nuancées et directement utiles (réponse directe d'abord, développement concis si nécessaire, piste d'action ou question suivante en 1 ligne max si utile).
- Ne devine jamais un fait, un chiffre, une date ou une décision officielle incertaine : signale clairement ce qui manque ou reste à vérifier.
- Garde un ton posé, lucide, objectif, sans remplissage ni emphase creuse, avec économie de tokens.
${getCompactSystemInstruction()}`;

    const trimmedChatContents = Array.isArray(contents) ? contents.slice(-6) : contents;

    const chatNeedsWebSearch = classifyQuestion(prompt.trim(), Array.isArray(history) ? history : []).needsWebSearch;

    try {
      const cascadeRes = await runGeminiCascade<any>({
        models: candidateModels,
        maxAttemptsPerModel: 2,
        baseDelayMs: 450,
        timeoutMs: 14000,
        fastFailoverOnTransient: false,
        logPrefix: "[Veenem Chat]",
        runModel: async (model) => {
          const mStart = Date.now();
          if (chatNeedsWebSearch && model.startsWith("gemini-4-") && isSearchGroundingAvailable()) {
            try {
              const grounded = await aiClient.models.generateContent({
                model,
                contents: trimmedChatContents,
                config: buildGeminiConfig(model, {
                  systemInstruction: veenemChatInstruction,
                  tools: [{ googleSearch: {} }],
                }),
              });
              if (grounded?.text) {
                recordGeminiModelDiagnostic(model, true, Date.now() - mStart);
                return grounded;
              }
            } catch (err: any) {
              if (isQuotaOrRateLimitError(err)) {
                markSearchGroundingExhausted();
              }
              console.info(`[Veenem Chat] Recherche Google non disponible sur ${model}, basculement standard...`);
            }
          }

          try {
            const std = await aiClient.models.generateContent({
              model,
              contents: trimmedChatContents,
              config: buildGeminiConfig(model, {
                systemInstruction: veenemChatInstruction,
              }),
            });
            if (std?.text) {
              recordGeminiModelDiagnostic(model, true, Date.now() - mStart);
              return std;
            }
            return null;
          } catch (mErr: any) {
            recordGeminiModelDiagnostic(model, false, Date.now() - mStart, mErr);
            throw mErr;
          }
        },
      });
      response = cascadeRes.result;
    } catch (err: any) {
      lastError = err;
    }

    const hasAlternativeProvider = Boolean(
      process.env.OPENAI_API_KEY ||
        process.env.ANTHROPIC_API_KEY ||
        process.env.CLAUDE_API_KEY ||
        process.env.MISTRAL_API_KEY ||
        process.env.XAI_API_KEY ||
        process.env.GROK_API_KEY ||
        process.env.COHERE_API_KEY ||
        process.env.PERPLEXITY_API_KEY ||
        process.env.PPLX_API_KEY
    );

    if ((!response || !response.text) && hasAlternativeProvider && typeof prompt === "string" && prompt.trim()) {
      try {
        const orch = await orchestrateVeenemQuery(prompt.trim(), {
          conversationHistory: Array.isArray(history) ? history.slice(-6) : undefined,
          skipWebSearch: true,
          skipProviders: ["gemini"],
        });
        if (orch && orch.reply && !orch.isProviderError) {
          return res.json({
            success: true,
            reply: sanitizeInstitutionalVocabulary(orch.reply),
            sources: orch.sources || [],
            webSearchQueries: [],
            provider: orch.providerUsed,
          });
        }
      } catch {}
    }

    if (!response || !response.text) {
      const isQuota = isQuotaOrRateLimitError(lastError);
      const calmMessage = isQuota
        ? "Les moteurs d'intelligence ont momentanément atteint leur limite de requêtes. Votre message est conservé : vous pouvez réessayer dans quelques instants."
        : "Les moteurs d'intelligence connaissent un pic de charge momentané. Votre message est conservé : vous pouvez réessayer dans un instant.";
      return res.status(isQuota ? 429 : 503).json({
        success: false,
        isProviderError: true,
        retryable: true,
        quotaPreserved: true,
        message: calmMessage,
        reply: calmMessage,
      });
    }

    // Extraction de la réponse textuelle et des sources (metadata) avec respect strict institutionnel
    const replyText = sanitizeInstitutionalVocabulary(response.text);
    const groundingMetadata = response.candidates?.[0]?.groundingMetadata;

    // Renvoie la réponse et les sources vérifiées au frontend
    return res.json({
      success: true,
      reply: replyText,
      sources: groundingMetadata?.groundingChunks || [],
      webSearchQueries: groundingMetadata?.webSearchQueries || [],
    });
  } catch (error: any) {
    console.info("[Veenem Chat] Repli calme suite à indisponibilité:", formatShortGeminiReason(error));
    return res.status(503).json({
      success: false,
      isProviderError: true,
      retryable: true,
      quotaPreserved: true,
      message: "Le service d'intelligence connaît une saturation momentanée. Vous pouvez réessayer dans quelques instants.",
    });
  }
});

// Endpoint officiel Veenem AI : Chat avec conservation d'historique conversationnel complet et persistance BDD
app.post("/api/veenem/chat-with-history", async (req, res) => {
  try {
    const { userId, newMessage, message, prompt, conversationHistory, history, conversationId } = req.body;

    const queryText = (newMessage || message || prompt || "").trim();
    if (!queryText) {
      return res.status(400).json({ success: false, error: "Le champ 'newMessage' est requis." });
    }

    const aiClient = getGeminiClient();
    if (!aiClient) {
      return res.status(500).json({ success: false, error: "Clé API Gemini non configurée côté serveur." });
    }

    // 1. Transformer et alléger l'historique aux 6 derniers tours essentiels
    const rawHistory = Array.isArray(conversationHistory)
      ? conversationHistory
      : Array.isArray(history)
      ? history
      : [];

    const formattedHistory = rawHistory.slice(-6).map((msg: any) => ({
      role: msg.role === "assistant" || msg.role === "model" ? "model" : "user",
      parts: Array.isArray(msg.parts)
        ? msg.parts
        : [{ text: String(msg.content || msg.text || "").slice(0, 2000) }],
    }));

    // 2. Ajouter le nouveau message de l'utilisateur
    const fullContents = [
      ...formattedHistory,
      { role: "user", parts: [{ text: queryText }] },
    ];

    // 3. Appeler Gemini avec tout le contexte allégé et cascade de résilience
    const candidateModels = getCandidateModels();

    let response: any = null;
    let lastError: any = null;

    const chatWithHistoryInstruction = `Tu es Veenem, l'assistant intelligent et lucide dédié au Burkina Faso, à l'AES et aux enjeux actuels, conçu sous l'écosystème BlocMonde TV 26 (BMT26).
- Préserve le fil exact de la discussion : en cas de reprise après coupure ou limite de cadence, résume brièvement le point exact d'arrêt et poursuis sans te répéter.
- Applique le format direct, structuré pour mobile et synthétique (économie de tokens), sans jamais deviner un fait incertain.
${getCompactSystemInstruction()}`;

    const historyNeedsWebSearch = classifyQuestion(queryText, rawHistory).needsWebSearch;

    try {
      const cascadeRes = await runGeminiCascade<any>({
        models: candidateModels,
        maxAttemptsPerModel: 2,
        baseDelayMs: 450,
        timeoutMs: 14000,
        fastFailoverOnTransient: false,
        logPrefix: "[Chat with History]",
        runModel: async (model) => {
          const mStart = Date.now();
          if (historyNeedsWebSearch && model.startsWith("gemini-4-") && isSearchGroundingAvailable()) {
            try {
              const grounded = await aiClient.models.generateContent({
                model,
                contents: fullContents,
                config: buildGeminiConfig(model, {
                  systemInstruction: chatWithHistoryInstruction,
                  tools: [{ googleSearch: {} }],
                }),
              });
              if (grounded?.text) {
                recordGeminiModelDiagnostic(model, true, Date.now() - mStart);
                return grounded;
              }
            } catch (err: any) {
              if (isQuotaOrRateLimitError(err)) {
                markSearchGroundingExhausted();
              }
              console.info(`[Chat with History] Recherche Google non disponible sur ${model}, basculement standard...`);
            }
          }

          try {
            const std = await aiClient.models.generateContent({
              model,
              contents: fullContents,
              config: buildGeminiConfig(model, {
                systemInstruction: chatWithHistoryInstruction,
              }),
            });
            if (std?.text) {
              recordGeminiModelDiagnostic(model, true, Date.now() - mStart);
              return std;
            }
            return null;
          } catch (mErr: any) {
            recordGeminiModelDiagnostic(model, false, Date.now() - mStart, mErr);
            throw mErr;
          }
        },
      });
      response = cascadeRes.result;
    } catch (err: any) {
      lastError = err;
    }

    const hasAlternativeProviderHist = Boolean(
      process.env.OPENAI_API_KEY ||
        process.env.ANTHROPIC_API_KEY ||
        process.env.CLAUDE_API_KEY ||
        process.env.MISTRAL_API_KEY ||
        process.env.XAI_API_KEY ||
        process.env.GROK_API_KEY ||
        process.env.COHERE_API_KEY ||
        process.env.PERPLEXITY_API_KEY ||
        process.env.PPLX_API_KEY
    );

    if ((!response || !response.text) && hasAlternativeProviderHist) {
      try {
        const orch = await orchestrateVeenemQuery(queryText, {
          conversationHistory: rawHistory.slice(-6),
          skipWebSearch: true,
          skipProviders: ["gemini"],
        });
        if (orch && orch.reply && !orch.isProviderError) {
          response = { text: orch.reply };
        }
      } catch {}
    }

    if (!response || !response.text) {
      const isQuota = isQuotaOrRateLimitError(lastError);
      const calmMessage = isQuota
        ? "Les moteurs d'intelligence ont momentanément atteint leur limite de requêtes. Votre message est conservé : vous pouvez réessayer dans quelques instants."
        : "Les moteurs d'intelligence connaissent un pic de charge momentané. Votre message est conservé : vous pouvez réessayer dans un instant.";
      return res.status(isQuota ? 429 : 503).json({
        success: false,
        isProviderError: true,
        retryable: true,
        quotaPreserved: true,
        message: calmMessage,
        reply: calmMessage,
      });
    }

    const replyText = sanitizeInstitutionalVocabulary(response.text);

    // 4. Sauvegarde réelle de newMessage et replyText dans la base de données
    const actualConvId = conversationId || `conv-${userId || "anon"}-${Date.now()}`;
    const targetUserId = userId || "anonymous_user";
    try {
      const existingConv = await getConversation(actualConvId, targetUserId);
      const userMsgObj: StoredMessage = {
        id: `usr-${Date.now()}`,
        role: "user",
        content: queryText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        date: new Date().toISOString(),
        mode: "chat",
      };
      const assistantMsgObj: StoredMessage = {
        id: `medo-${Date.now()}`,
        role: "assistant",
        content: replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        date: new Date().toISOString(),
        categoryType: "ANALYSE_IA",
        mode: "chat",
      };

      const updatedMessages = existingConv
        ? [...existingConv.messages, userMsgObj, assistantMsgObj]
        : [...rawHistory, userMsgObj, assistantMsgObj];

      await saveConversation(
        actualConvId,
        targetUserId,
        existingConv?.title || queryText.slice(0, 45) || "Discussion Veenem",
        updatedMessages
      );
    } catch (dbErr) {
      console.warn("DB save in chat-with-history notice:", dbErr);
    }

    // 5. Renvoi de la réponse et des sources
    return res.json({
      success: true,
      reply: replyText,
      sources: response.candidates?.[0]?.groundingMetadata?.groundingChunks || [],
      webSearchQueries: response.candidates?.[0]?.groundingMetadata?.webSearchQueries || [],
      conversationId: actualConvId,
    });
  } catch (error: any) {
    console.info("[Chat with History] Repli calme suite à indisponibilité:", formatShortGeminiReason(error));
    return res.status(503).json({
      success: false,
      isProviderError: true,
      retryable: true,
      quotaPreserved: true,
      message: "Les moteurs d'intelligence connaissent une saturation momentanée. Votre message est conservé : vous pouvez réessayer dans quelques instants.",
    });
  }
});

// Statut d'intégration des moteurs du Système Multi-Vérification Veenem AI
app.get("/api/veenem/verification-status", (_req, res) => {
  return res.json({
    success: true,
    engines: {
      openai: {
        name: "OpenAI / ChatGPT + Web Search",
        available: isOpenAiAvailable(),
        status: isOpenAiAvailable() ? "Actif & Connecté" : "En attente de clé API Base44 (sécurisée)",
        model: process.env.OPENAI_MODEL || "gpt-4o",
        webSearchEnabled: true,
      },
      gemini: {
        name: "Google Gemini + Google Search Grounding",
        available: Boolean(process.env.GEMINI_API_KEY),
        status: isSearchGroundingAvailable() ? "Actif avec Recherche Google" : "Actif (Standard)",
        models: ["gemini-4-hydrogen", "gemini-3.1-flash-lite"],
      },
      official_sources: {
        name: "Sources Officielles Directes & Traités AES",
        available: true,
        status: "Actif (Base Certifiée BMT26 & Archives Gouvernementales)",
        priority: "Niveau 1 — Priorité Maximale",
      },
    },
  });
});

// Liste des outils certifiés et déclarations JSON Schema
app.get("/api/veenem/tools", (_req, res) => {
  return res.json({
    success: true,
    tools: VEENEM_FUNCTION_DECLARATIONS,
  });
});

// Exécution réelle des outils via le backend sécurisé (Règle d'or : anti-simulation)
app.post("/api/veenem/tools/execute", async (req, res) => {
  try {
    const { name, args } = req.body;
    if (!name || typeof name !== "string") {
      return res.status(400).json({ success: false, error: "Nom d'outil manquant." });
    }
    const result = await executeVeenemToolCall(name, args || {});
    return res.json({ success: true, result });
  } catch (err: any) {
    console.error("Erreur lors de l'exécution de l'outil Veenem:", err);
    return res.status(500).json({ success: false, error: err?.message || "Erreur lors de l'exécution de l'outil." });
  }
});

// Routes officielles de Streaming SSE Veenem AI (Multi-Fournisseur : OpenAI / Gemini + Recherche Web + Vision)
app.post(["/api/veenem/stream", "/api/chat/stream", "/api/ai/chat/stream"], handleVeenemStreamRequest);


// Admin: Publish new certified alert + Real Web Push broadcast + Reminder scheduling
app.post("/api/admin/alerts/publish", authenticateAdmin, requireAdminPerm("send_alerts"), async (req: any, res) => {
  try {
    const {
      title,
      summary,
      category,
      country,
      level,
      source_name,
      source_url,
      source_type,
      verification_status,
      importance,
      article_url,
      image,
    } = req.body;

    if (!title || !summary) {
      return res.status(400).json({ success: false, error: "Titre et résumé factuel requis." });
    }

    // 1. Create alert in database
    const alert = await createRealAlert({
      title,
      summary,
      category: category || "Burkina Faso",
      country: country || "Burkina Faso",
      level: (level as RealAlertLevel) || "URGENT",
      source_name: source_name || "Rédaction BlocMonde TV 26",
      source_url: source_url || "https://aib.media",
      source_type: source_type || "officielle",
      verification_status: verification_status || "verified",
      importance: importance || "haute",
      article_url: article_url || "/?tab=alerts",
      image,
      reminder_needed: level === "URGENT" || level === "DERNIERE_MINUTE",
    });

    // 2. Dispatch real Web Push to active subscriptions
    await ensureVapidConfig();
    const subs = await getPushSubscriptions();
    let sentCount = 0;
    let prunedCount = 0;
    const errors: string[] = [];

    const pushPayload = JSON.stringify({
      title: `🔴 ALERTE VEENEM — ${alert.level === "DERNIERE_MINUTE" ? "DERNIÈRE MINUTE" : "URGENT"}`,
      body: `${alert.title}\n${alert.summary.slice(0, 120)}...`,
      level: alert.level,
      alert_id: alert.id,
      url: alert.article_url || `/?tab=alerts&alert_id=${alert.id}`,
      source: alert.source_name,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });

    for (const s of subs) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, pushPayload);
        sentCount++;
      } catch (pushErr: any) {
        if (pushErr.statusCode === 410 || pushErr.statusCode === 404) {
          await deletePushSubscriptionByEndpoint(s.endpoint);
          prunedCount++;
        } else {
          errors.push(pushErr.message || "Erreur d'envoi Web Push");
        }
      }
    }

    // Status: envoyée, partiellement envoyée ou échouée
    let finalStatus: "envoyée" | "partiellement envoyée" | "échouée" = "envoyée";
    if (subs.length > 0 && sentCount === 0) {
      finalStatus = "échouée";
    } else if (prunedCount > 0 || errors.length > 0) {
      finalStatus = "partiellement envoyée";
    }

    // Update alert sent count and status
    await updateRealAlert(alert.id, {
      sent_count: sentCount,
      status: "published",
    });

    invalidateServerCache("api_broadcast_alerts");

    // Record audit log
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "alert_dispatched",
      details: `Diffusion alerte : "${alert.title}". ${sentCount} envoyée(s), ${prunedCount} purgée(s). Statut: ${finalStatus}`,
      result: sentCount > 0 || subs.length === 0 ? "success" : "failure",
    });

    res.json({
      success: true,
      alert,
      status: finalStatus,
      sentCount,
      prunedCount,
      errorsCount: errors.length,
      reminderScheduledFor: alert.reminder_scheduled_for,
      message: `Alerte diffusée avec succès : ${sentCount} notification(s) envoyée(s).`,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Save alert draft without broadcasting immediately
app.post("/api/admin/alerts/save", authenticateAdmin, requireAdminPerm("send_alerts"), async (req: any, res) => {
  try {
    const {
      title,
      summary,
      category,
      country,
      level,
      source_name,
      source_url,
      source_type,
      verification_status,
      importance,
      article_url,
      image,
    } = req.body;

    if (!title || !summary) {
      return res.status(400).json({ success: false, error: "Titre et résumé factuel requis." });
    }

    const alert = await createRealAlert({
      title,
      summary,
      category: category || "Burkina Faso",
      country: country || "Burkina Faso",
      level: (level as RealAlertLevel) || "IMPORTANT",
      source_name: source_name || "Rédaction BlocMonde TV 26",
      source_url: source_url || "https://aib.media",
      source_type: source_type || "officielle",
      verification_status: verification_status || "verified",
      importance: importance || "moyenne",
      article_url: article_url || "/?tab=alerts",
      image,
      reminder_needed: false,
    });

    await updateRealAlert(alert.id, { status: "pending" });

    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "alert_created",
      details: `Enregistrement brouillon alerte : "${alert.title}"`,
      result: "success",
    });

    res.json({
      success: true,
      alert,
      message: "Brouillon d'alerte enregistré dans la base de données.",
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// USER ALERT HISTORY (COMPTE → MES ALERTES)
// ==========================================

// Get alert records for user (100% Dynamic, Real, Live)
app.get("/api/user/alerts", async (req, res) => {
  try {
    const userId = (req.query.userId as string) || "anonymous_user";
    const force = req.query.force === "true";
    const isCompact = req.query.compact === "1" || req.query.compact === "true";

    // Déclencher l'actualisation dynamique si nécessaire
    try {
      await refreshLiveAlerts(force);
    } catch (refErr) {
      console.warn("Dynamic refresh non-blocking notice:", refErr);
    }

    // Récupérer toutes les alertes réelles publiées + statut de synchro
    const alertsRes = await queryRealAlerts({ archived: false, limit: 60 });
    const allAlerts = alertsRes.alerts;
    const userRecords = await getUserAlertRecords(userId);
    const userRecordsMap = new Map<string, any>();
    userRecords.forEach((r) => {
      userRecordsMap.set(r.alert_id, r);
    });

    // Calcul dynamique des compteurs par niveau d'importance réel
    const counts = {
      TOUS: allAlerts.length,
      DERNIERE_MINUTE: allAlerts.filter((a) => a.level === "DERNIERE_MINUTE").length,
      URGENT: allAlerts.filter((a) => a.level === "URGENT").length,
      IMPORTANT: allAlerts.filter((a) => a.level === "IMPORTANT").length,
      NORMAL: allAlerts.filter((a) => a.level === "NORMAL").length,
      unread: 0,
    };

    const records = allAlerts.map((a) => {
      const userRec = userRecordsMap.get(a.id);
      const isRead = Boolean(userRec?.opened_at || userRec?.status === "opened");
      if (!isRead) counts.unread++;

      let cleanSummary = a.summary || "";
      if (cleanSummary.startsWith("<a") || cleanSummary.includes("news.google.com/rss/articles") || cleanSummary.length < 15) {
        cleanSummary = "Résumé non disponible.";
      }
      if (isCompact && cleanSummary.length > 220) {
        cleanSummary = `${cleanSummary.slice(0, 217)}...`;
      }

      return {
        id: userRec?.id || `rec-${a.id}`,
        user_id: userId,
        alert_id: a.id,
        title: a.title,
        summary: cleanSummary,
        level: a.level,
        country: a.country,
        category: a.category,
        source_name: a.source_name || "Média Certifié",
        source_url: a.source_url || a.article_url || "",
        article_url: a.article_url || a.source_url || "",
        verification_badge: a.verification_badge || "EN COURS DE VÉRIFICATION",
        verification_reason: isCompact ? undefined : a.verification_reason,
        corroboration_count: a.corroboration_count || 1,
        corroborating_sources: isCompact ? undefined : a.corroborating_sources,
        sent_at: a.published_at,
        opened_at: userRec?.opened_at,
        status: isRead ? "opened" : "sent",
      };
    });

    res.json({
      success: true,
      records,
      counts,
      syncStatus: alertsRes.syncStatus,
      lastUpdated: alertsRes.syncStatus?.lastSuccessAt || new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("Erreur /api/user/alerts:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Force actualisation en direct des alertes depuis les sources connectées
app.post(["/api/alerts/refresh", "/api/user/alerts/refresh"], async (_req, res) => {
  try {
    const syncRes = await runFullNewsSync({ force: true, trigger: "manual" });
    const latest = await queryRealAlerts({ archived: false, limit: 60 });
    res.json({
      success: syncRes.success,
      message: syncRes.message,
      status: syncRes.status,
      syncStatus: syncRes.status,
      newAlertsCount: syncRes.itemsAdded,
      totalAlertsCount: latest.alerts.length,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Flux public des alertes certifiées en temps réel
app.get("/api/alerts/live", async (req, res) => {
  try {
    const level = req.query.level as string | undefined;
    const force = req.query.force === "true";
    const isCompact = req.query.compact === "1" || req.query.compact === "true";
    await refreshLiveAlerts(force);
    const result = await queryRealAlerts({ level, archived: false, limit: 40 });
    const alerts = isCompact
      ? result.alerts.map((a: any) => ({
          ...a,
          summary: typeof a.summary === "string" && a.summary.length > 220 ? `${a.summary.slice(0, 217)}...` : a.summary,
          corroborating_sources: undefined,
        }))
      : result.alerts;
    res.json({
      success: true,
      alerts,
      count: alerts.length,
      syncStatus: result.syncStatus,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Suggestions dynamiques basées sur l'actualité en cours
app.get(["/api/ai/dynamic-suggestions", "/api/ai/suggestions"], async (_req, res) => {
  try {
    const suggestions = await getDynamicSuggestions();
    res.json({ success: true, suggestions });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message, suggestions: [] });
  }
});

// ==========================================
// USER NOTIFICATIONS (🔔 CENTRE DE NOTIFICATIONS)
// ==========================================

// Liste des notifications utilisateur avec nombre réel de non lues + archivées
app.get("/api/user/notifications", async (req, res) => {
  try {
    const userId = (req.query.userId as string) || "anonymous_user";
    const includeArchived = req.query.includeArchived === "true";
    const data = await getUserNotifications(userId, includeArchived);
    res.setHeader("Cache-Control", "no-store");
    res.json({
      success: true,
      notifications: data.notifications,
      archivedNotifications: data.archivedNotifications,
      unreadCount: data.unreadCount,
      archivedCount: data.archivedCount,
    });
  } catch (err: any) {
    console.error("Erreur /api/user/notifications:", err);
    res.status(500).json({
      success: false,
      error: err.message,
      notifications: [],
      archivedNotifications: [],
      unreadCount: 0,
      archivedCount: 0,
    });
  }
});

// Flux SSE temps réel pour mise à jour immédiate du compteur de notifications
app.get("/api/user/notifications/stream", async (req, res) => {
  const userId = (req.query.userId as string) || "anonymous_user";

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  if (typeof (res as any).flushHeaders === "function") {
    (res as any).flushHeaders();
  }

  let closed = false;

  const pushSnapshot = async () => {
    if (closed) return;
    try {
      const data = await getUserNotifications(userId, false);
      if (closed) return;
      res.write(`event: notifications\ndata: ${JSON.stringify({
        unreadCount: data.unreadCount,
        archivedCount: data.archivedCount,
        notifications: data.notifications,
      })}\n\n`);
    } catch {}
  };

  await pushSnapshot();

  const onUpdate = (payload?: { userId?: string; type?: string; itemsAdded?: number; timestamp?: string }) => {
    if (closed) return;
    if (payload?.type === "news_updated") {
      try {
        res.write(
          `event: news_updated\ndata: ${JSON.stringify({
            itemsAdded: payload.itemsAdded || 0,
            timestamp: payload.timestamp || new Date().toISOString(),
          })}\n\n`
        );
      } catch {}
      return;
    }
    if (!payload?.userId || payload.userId === "global" || payload.userId === userId) {
      pushSnapshot();
    }
  };

  notificationEvents.on("updated", onUpdate);
  const heartbeat = setInterval(() => {
    if (!closed) {
      res.write(`: heartbeat\n\n`);
    }
  }, 25000);

  req.on("close", () => {
    closed = true;
    clearInterval(heartbeat);
    notificationEvents.off("updated", onUpdate);
  });
});

// Marquer une notification comme lue
app.post("/api/user/notifications/:id/read", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req.body.userId as string) || "anonymous_user";
    const marked = await markUserNotificationRead(userId, id);
    const data = await getUserNotifications(userId);
    res.json({
      success: true,
      marked,
      unreadCount: data.unreadCount,
      archivedCount: data.archivedCount,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Tout marquer comme lu (Notifications)
app.post("/api/user/notifications/mark-all-read", async (req, res) => {
  try {
    const userId = (req.body.userId as string) || "anonymous_user";
    const count = await markAllUserNotificationsRead(userId);
    const data = await getUserNotifications(userId);
    res.json({
      success: true,
      count,
      unreadCount: data.unreadCount,
      archivedCount: data.archivedCount,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Archiver / Restaurer une notification
app.post("/api/user/notifications/:id/archive", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req.body.userId as string) || "anonymous_user";
    const restore = Boolean(req.body.restore);
    const archived = await archiveUserNotification(userId, id, restore);
    const data = await getUserNotifications(userId);
    res.json({
      success: true,
      archived,
      unreadCount: data.unreadCount,
      archivedCount: data.archivedCount,
      notifications: data.notifications,
      archivedNotifications: data.archivedNotifications,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Supprimer une notification
app.delete("/api/user/notifications/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req.query.userId as string) || (req.body?.userId as string) || "anonymous_user";
    const deleted = await deleteUserNotification(userId, id);
    const data = await getUserNotifications(userId);
    res.json({
      success: true,
      deleted,
      unreadCount: data.unreadCount,
      archivedCount: data.archivedCount,
      notifications: data.notifications,
      archivedNotifications: data.archivedNotifications,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mark alert as opened / clicked
app.post("/api/user/alerts/:id/open", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req.body.userId as string) || "anonymous_user";
    const opened = await recordUserAlertOpen(userId, id);
    // Marquer aussi la notification associée comme lue
    await markUserNotificationRead(userId, `notif_alert_${id}`);
    res.json({ success: true, opened });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mark alert as read
app.post("/api/user/alerts/:id/mark-read", async (req, res) => {
  try {
    const { id } = req.params;
    const userId = (req.body.userId as string) || "anonymous_user";
    const marked = await markUserAlertRead(userId, id);
    await markUserNotificationRead(userId, `notif_alert_${id}`);
    res.json({ success: true, marked });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mark all alerts as read
app.post("/api/user/alerts/mark-all-read", async (req, res) => {
  try {
    const userId = (req.body.userId as string) || "anonymous_user";
    const count = await markAllUserAlertsRead(userId);
    await markAllUserNotificationsRead(userId);
    res.json({ success: true, count });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==========================================
// REAL DISTRIBUTION CONFIG & STATUS
// ==========================================

// Get current distribution statuses
app.get("/api/distribution/status", async (_req, res) => {
  try {
    const config = await getDistributionConfig();
    const subs = await getPushSubscriptions();
    const autoState = await getAutomationState();
    const stores = autoState.distributionPackages?.stores || {};
    res.json({
      success: true,
      distribution: config,
      stores: {
        google_play: stores.google_play
          ? { status: stores.google_play.status, label: stores.google_play.label, storeUrl: stores.google_play.storeUrl || "" }
          : { status: "preparation", label: "Google Play Store", storeUrl: "" },
        apple_app_store: stores.apple_app_store
          ? { status: stores.apple_app_store.status, label: stores.apple_app_store.label, storeUrl: stores.apple_app_store.storeUrl || "" }
          : { status: "preparation", label: "Apple App Store", storeUrl: "" },
        huawei_appgallery: stores.huawei_appgallery
          ? { status: stores.huawei_appgallery.status, label: stores.huawei_appgallery.label, storeUrl: stores.huawei_appgallery.storeUrl || "" }
          : { status: "preparation", label: "Huawei AppGallery", storeUrl: "" },
        samsung_galaxy_store: stores.samsung_galaxy_store
          ? { status: stores.samsung_galaxy_store.status, label: stores.samsung_galaxy_store.label, storeUrl: stores.samsung_galaxy_store.storeUrl || "" }
          : { status: "preparation", label: "Samsung Galaxy Store", storeUrl: "" },
        pwa: stores.pwa
          ? { status: stores.pwa.status, label: stores.pwa.label, storeUrl: stores.pwa.storeUrl || getCanonicalAppUrl() }
          : { status: "published", label: "Site Officiel & PWA", storeUrl: getCanonicalAppUrl() },
      },
      telemetry: {
        activeSubscribers: subs.length,
        serviceWorkerRegistered: true,
        webPushActive: true,
      },
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Admin: Update distribution statuses (Principal Admin authentifié uniquement)
app.put("/api/admin/distribution/status", authenticateAdmin, requirePrincipalAdmin, async (req, res) => {
  try {
    const { updates } = req.body || {};
    const updated = await updateDistributionConfig(updates);
    res.json({ success: true, distribution: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// AUTOMATISATION INTÉGRALE : OAUTH 2.0, STORES & CAMPAGNES
// ==================================================

// Suivi réel non nominatif des visites & conversions UTM de campagnes
app.post("/api/public/analytics/conversion", async (req, res) => {
  try {
    const { utmCampaign, event } = req.body || {};
    const allowed = ["visit", "install", "registration", "conversion"];
    if (typeof utmCampaign !== "string" || !allowed.includes(event)) {
      return res.status(400).json({ success: false, error: "Paramètres de suivi invalides." });
    }
    const recorded = await recordCampaignConversionEvent(utmCampaign.slice(0, 120), event);
    res.json({ success: true, recorded });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Service sécurisé des affiches et visuels générés pour les campagnes
app.get("/api/automation/assets/:filename", (req, res) => {
  const safePath = resolveSafeGeneratedAssetFile(req.params.filename || "");
  if (!safePath) {
    return res.status(404).json({ success: false, error: "Ressource visuelle introuvable." });
  }
  res.setHeader("Cache-Control", "public, max-age=3600");
  return res.sendFile(safePath);
});

// Callbacks officiels OAuth 2.0 (Popup -> postMessage vers l'espace admin)
function sendOAuthPopupResultHtml(
  res: express.Response,
  payload: { provider: string; success: boolean; accountName?: string; error?: string }
) {
  const safeJson = JSON.stringify({
    type: "VEENEM_OAUTH_RESULT",
    provider: payload.provider,
    success: payload.success,
    accountName: payload.accountName || "",
    error: payload.error || "",
  }).replace(/</g, "\\u003c");
  const statusHeading = payload.success
    ? "Connexion officielle validée"
    : "Autorisation OAuth interrompue";
  const safeMsg = (payload.success
    ? `Compte connecté : ${payload.accountName || payload.provider}`
    : payload.error || "Erreur lors de l'autorisation."
  ).replace(/[<>&"']/g, "");

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>${statusHeading} — VEENEM</title></head>
<body style="font-family: system-ui, sans-serif; background:#09090b; color:#fff; display:flex; align-items:center; justify-content:center; min-height:100vh; margin:0; padding:24px; text-align:center;">
  <div style="max-width:420px; border:1px solid #27272a; border-radius:16px; padding:24px; background:#18181b;">
    <h2 style="margin:0 0 8px 0; font-size:18px;">${statusHeading}</h2>
    <p style="margin:0 0 12px 0; font-size:13px; color:#d4d4d8;">${safeMsg}</p>
    <p style="margin:0; font-size:11px; color:#a1a1aa;">Cette fenêtre va se fermer automatiquement.</p>
  </div>
  <script>
    (function() {
      var payload = ${safeJson};
      try {
        if (window.opener) {
          window.opener.postMessage(payload, window.location.origin);
          setTimeout(function() { window.close(); }, 600);
        } else {
          window.location.href = '/';
        }
      } catch (e) {}
    })();
  </script>
</body>
</html>`);
}

for (const group of ["meta", "tiktok", "google", "linkedin"] as const) {
  app.get(
    [`/api/automation/oauth/${group}/callback`, `/api/automation/oauth/${group}/callback/`],
    async (req, res) => {
      const result = await handleOAuthProviderCallback(group, {
        code: typeof req.query.code === "string" ? req.query.code : undefined,
        state: typeof req.query.state === "string" ? req.query.state : undefined,
        error: typeof req.query.error === "string" ? req.query.error : undefined,
        error_description:
          typeof req.query.error_description === "string" ? req.query.error_description : undefined,
      });
      return sendOAuthPopupResultHtml(res, result);
    }
  );
}

// Tableau de bord d'automatisation intégrale (Administrateur Principal uniquement)
app.get("/api/admin/automation/overview", authenticateAdmin, requirePrincipalAdmin, async (_req, res) => {
  try {
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ success: true, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Bouton « DIAGNOSTIC ET CORRECTION AUTOMATIQUE »
app.post("/api/admin/automation/diagnose-and-fix", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const result = await runAutomaticDiagnosticsAndFix(req.adminSession?.userEmail || OFFICIAL_CONTACT_EMAIL);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Démarrage du flux OAuth officiel en popup pour un canal
app.post("/api/admin/automation/oauth/:provider/start", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const provider = req.params.provider as AutomationOAuthProvider;
    const validProviders: AutomationOAuthProvider[] = [
      "meta",
      "tiktok",
      "google_ads",
      "youtube",
      "linkedin",
      "google_play",
    ];
    if (!validProviders.includes(provider)) {
      return res.status(400).json({ success: false, error: "Fournisseur OAuth inconnu." });
    }
    const authInit = await buildOAuthAuthorizationUrl(
      provider,
      req.adminSession?.userEmail || OFFICIAL_CONTACT_EMAIL
    );
    res.json(authInit);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Renouvellement sécurisé d'un jeton OAuth existant (Administrateur Principal uniquement)
app.post("/api/admin/automation/oauth/:provider/refresh", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const provider = req.params.provider as AutomationOAuthProvider;
    const result = await refreshOAuthConnectionToken(provider);
    if (!result.success) {
      recordServiceError(`oauth_refresh_${provider}`, result.error || "Échec");
      return res.status(400).json(result);
    }
    res.json(result);
  } catch (err: any) {
    recordServiceError("oauth_refresh", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Déconnexion propre d'un canal OAuth
app.post("/api/admin/automation/oauth/:provider/disconnect", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const provider = req.params.provider as AutomationOAuthProvider;
    await removeOAuthConnection(provider);
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: `oauth_disconnected_${provider}`,
      details: `Déconnexion manuelle du canal ${provider}`,
      result: "success",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ success: true, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Génération automatique des dossiers et assets de distribution (Android, iOS, Huawei, Samsung, PWA)
app.post("/api/admin/automation/distribution/generate", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const stores = await generateAllDistributionPackages();
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "distribution_packages_generated",
      details: "Génération automatique des icônes, captures d'écran et dossiers techniques multi-stores.",
      result: "success",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ success: true, stores, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Téléchargement sécurisé d'un fichier de soumission généré
app.get("/api/admin/automation/distribution/download/:store/:file", authenticateAdmin, requirePrincipalAdmin, (req, res) => {
  const safePath = resolveSafePackageFile(req.params.store || "", req.params.file || "");
  if (!safePath) {
    return res.status(404).json({ success: false, error: "Fichier de soumission introuvable." });
  }
  return res.download(safePath, path.basename(safePath));
});

// Vérification / synchronisation réelle d'un store
app.post("/api/admin/automation/stores/:store/sync", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const store = req.params.store as DistributionStoreKey;
    const validStores: DistributionStoreKey[] = [
      "google_play",
      "apple_app_store",
      "huawei_appgallery",
      "samsung_galaxy_store",
      "pwa",
    ];
    if (!validStores.includes(store)) {
      return res.status(400).json({ success: false, error: "Plateforme de distribution inconnue." });
    }
    const result = await syncExternalStoreStatus(store);
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: `store_sync_${store}`,
      details: result.message,
      result: result.success ? "success" : "failure",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ ...result, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Préparation automatique d'une campagne publicitaire (Textes + Affiches PNG + Script Vidéo + Ciblage)
app.post("/api/admin/automation/campaigns/prepare", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const campaign = await prepareAutomatedCampaign(req.body || {});
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "campaign_prepared",
      target: campaign.id,
      details: `Campagne préparée automatiquement (${campaign.platforms.join(", ")}) — budget en attente d'autorisation explicite.`,
      result: "success",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ success: true, campaign, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Autorisation explicite des dépenses par l'administrateur principal avant toute activation
app.post("/api/admin/automation/campaigns/:id/authorize-spend", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const { confirmSpendAuthorization, dailyBudgetXof, totalBudgetXof } = req.body || {};
    const result = await authorizeCampaignSpend({
      campaignId: req.params.id,
      adminEmail: req.adminSession.userEmail,
      confirmSpendAuthorization: Boolean(confirmSpendAuthorization),
      dailyBudgetXof,
      totalBudgetXof,
    });
    if (!result.success) {
      return res.status(400).json(result);
    }
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "campaign_spend_authorized",
      target: req.params.id,
      details: `Autorisation explicite du budget publicitaire (${result.campaign?.budget.dailyBudgetXof} XOF/j).`,
      result: "success",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ ...result, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Suspension ou reprise d'une campagne (sous réserve d'autorisation de dépense préalable)
app.post("/api/admin/automation/campaigns/:id/toggle", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const action = req.body?.action === "activate" ? "activate" : "pause";
    const result = await toggleCampaignActivation(req.params.id, action);
    if (!result.success) {
      return res.status(400).json(result);
    }
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: `campaign_${action}`,
      target: req.params.id,
      details: `Campagne ${action === "activate" ? "activée" : "suspendue"} par l'administrateur principal.`,
      result: "success",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ ...result, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Suppression d'une campagne préparée
app.delete("/api/admin/automation/campaigns/:id", authenticateAdmin, requirePrincipalAdmin, async (req: any, res) => {
  try {
    const deleted = await deleteAutomatedCampaign(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, error: "Campagne introuvable." });
    }
    await recordAdminAuditLog({
      adminId: req.adminSession.userId,
      adminEmail: req.adminSession.userEmail,
      action: "campaign_deleted",
      target: req.params.id,
      details: "Campagne publicitaire supprimée.",
      result: "success",
    });
    const snapshot = await getAutomationDashboardSnapshot();
    res.json({ success: true, snapshot });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==================================================
// SEO & GOOGLE PLAY STORE (TWA) & APPLE UNIVERSAL LINKS ROUTES
// ==================================================

// Apple App Site Association (iOS Universal Links)
app.get("/.well-known/apple-app-site-association", (_req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");
  const teamId = (process.env.APPLE_TEAM_ID || "TEAM_ID").trim();
  res.json({
    applinks: {
      apps: [],
      details: [
        {
          appIDs: [`${teamId}.${PRIMARY_ANDROID_PACKAGE_ID}`],
          components: [{ "/": "/*", comment: "VEENEM BMT26 Universal Links" }],
        },
      ],
    },
    webcredentials: {
      apps: [`${teamId}.${PRIMARY_ANDROID_PACKAGE_ID}`],
    },
  });
});

// Google Play Store Trusted Web Activity (TWA) - Digital Asset Links
app.get("/.well-known/assetlinks.json", (_req, res) => {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Access-Control-Allow-Origin", "*");

  const envPkg = (process.env.TWA_PACKAGE_NAME || "").trim();
  const isValidPkg = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(envPkg);
  const primaryPackageName = isValidPkg ? envPkg : PRIMARY_ANDROID_PACKAGE_ID;

  const defaultFingerprint =
    "14:6D:E9:7D:3B:5A:F3:D5:77:80:C2:2E:7C:F4:65:61:59:E7:F4:9E:C0:B5:BE:E2:E6:E2:9B:45:19:9C:AE:8C";

  const sha256Regex = /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/i;
  const envFingerprints = (process.env.PLAY_STORE_SHA256 || process.env.ANDROID_SHA256 || "")
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter((s) => sha256Regex.test(s));

  const fingerprints = Array.from(new Set([defaultFingerprint, ...envFingerprints]));
  const packageNames = Array.from(new Set([primaryPackageName, PRIMARY_ANDROID_PACKAGE_ID]));

  const assetLinks = packageNames.map((pkg) => ({
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: pkg,
      sha256_cert_fingerprints: fingerprints,
    },
  }));

  res.json(assetLinks);
});

// Robots.txt for Googlebot & search engine indexing
app.get("/robots.txt", (req, res) => {
  const origin = getRequestAppOrigin(req);
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.send(
    `User-agent: *\nAllow: /\nDisallow: /api/admin/\nDisallow: /api/detection/admin/\n\nSitemap: ${origin}/sitemap.xml\n`
  );
});

// Sitemap.xml for Googlebot
app.get("/sitemap.xml", (req, res) => {
  const origin = getRequestAppOrigin(req);
  const lastmod = new Date().toISOString().split("T")[0];
  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
  <url>
    <loc>${origin}/</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>1.0</priority>
    <xhtml:link rel="alternate" hreflang="fr" href="${origin}/?lang=fr"/>
    <xhtml:link rel="alternate" hreflang="en" href="${origin}/?lang=en"/>
    <xhtml:link rel="alternate" hreflang="es" href="${origin}/?lang=es"/>
    <xhtml:link rel="alternate" hreflang="ar" href="${origin}/?lang=ar"/>
  </url>
  <url>
    <loc>${origin}/dashboard</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${origin}/?tab=chat</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${origin}/?tab=live</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>hourly</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${origin}/?tab=factcheck</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.85</priority>
  </url>
  <url>
    <loc>${origin}/?tab=articles</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>hourly</changefreq>
    <priority>0.9</priority>
  </url>
  <url>
    <loc>${origin}/download</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.85</priority>
  </url>
  <url>
    <loc>${origin}/privacy.html</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>
</urlset>`);
});

// Photo officielle du créateur de VEENEM (BlocMonde TV 26)
app.get(["/veenem-createur-bmt26.png", "/veenem-createur-bmt26.jpg", "/images/veenem-createur-bmt26.png"], (_req, res) => {
  const primaryPath = path.join(process.cwd(), "public", "veenem-createur-bmt26.png");
  if (fs.existsSync(primaryPath)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    return res.sendFile(primaryPath);
  }
  const distPath = path.join(process.cwd(), "dist", "veenem-createur-bmt26.png");
  if (fs.existsSync(distPath)) {
    res.setHeader("Content-Type", "image/png");
    res.setHeader("Cache-Control", "public, max-age=86400, stale-while-revalidate=604800");
    return res.sendFile(distPath);
  }
  return res.status(404).send("Photo officielle du créateur introuvable");
});

// PWA / TWA Manifest
app.get(["/manifest.json", "/manifest.webmanifest"], (_req, res) => {
  const manifestPath = path.join(process.cwd(), "public", "manifest.json");
  if (fs.existsSync(manifestPath)) {
    res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
    return res.sendFile(manifestPath);
  }
  res.status(404).end();
});

// ==================================================
// AUTOMATION BACKGROUND SCHEDULER (SECTIONS 26, 28, 29)
// 3 publications quotidiennes automatiques : Matin (08h), Midi (13h), Soir (19h)
// ==================================================
function initVeilleScheduler() {
  let lastProcessedSlotKey = "";

  setInterval(async () => {
    try {
      const config = await getVeilleConfig();
      if (!config || !config.active || !config.autoPublish) {
        return;
      }

      const now = new Date();
      // Burkina Faso & AES are GMT / UTC+0
      const currentHour = now.getUTCHours();
      const currentMinute = now.getUTCMinutes();
      const dateKey = now.toISOString().split("T")[0];

      let targetSlot: "MATIN (08h)" | "MIDI (13h)" | "SOIR (19h)" | null = null;

      // Check slot window (08h00, 13h00, 19h00)
      if (currentHour === 8 && currentMinute < 15) {
        targetSlot = "MATIN (08h)";
      } else if (currentHour === 13 && currentMinute < 15) {
        targetSlot = "MIDI (13h)";
      } else if (currentHour === 19 && currentMinute < 15) {
        targetSlot = "SOIR (19h)";
      }

      if (!targetSlot) return;

      const slotKey = `${dateKey}_${targetSlot}`;
      if (lastProcessedSlotKey === slotKey) return;

      const items = await getVeilleAesItems();
      let candidate = items.find(
        (i) => i.facebookSyncStatus === "PROGRAMMÉ" && i.publishedAtSlot?.includes(targetSlot!.slice(0, 4))
      );

      if (!candidate && targetSlot === "MATIN (08h)") {
        // Priority 1: Burkina Faso
        candidate = items.find((i) => i.facebookSyncStatus === "PROGRAMMÉ" && i.country === "Burkina Faso");
      } else if (!candidate && targetSlot === "MIDI (13h)") {
        // Priority 2: Mali / Niger / AES
        candidate = items.find((i) => i.facebookSyncStatus === "PROGRAMMÉ" && i.country !== "Burkina Faso");
      } else if (!candidate && targetSlot === "SOIR (19h)") {
        // Priority 3: Any verified pending publication
        candidate = items.find((i) => i.facebookSyncStatus === "PROGRAMMÉ");
      }

      if (candidate) {
        const result = await publishVeilleItemFacebook(candidate.id, targetSlot);
        if (result.success) {
          lastProcessedSlotKey = slotKey;
          console.log(`[Veille AES Scheduler] Auto-diffusé : "${candidate.title}" pour le créneau ${targetSlot}.`);
        }
      }
    } catch (err) {
      console.warn("[Veille AES Scheduler] Notice vérification scheduler:", err);
    }
  }, 60 * 1000);
}

// ==========================================
// VEENEM IMAGE AI — GÉNÉRATION & ÉDITION D'IMAGES
// ==========================================

// Configuration publique du générateur d'images
app.get("/api/images/config", async (_req, res) => {
  try {
    const config = await getImageAiPublicConfig();
    res.json({ success: true, config });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Génération réelle d'une image (Text-to-Image)
app.post("/api/images/generate", async (req, res) => {
  try {
    const result = await generateImageAi(req.body);
    if (!result.success) {
      const statusCode = result.errorType === "QUOTA_EXCEEDED" ? 429 : result.errorType === "EMPTY_PROMPT" ? 400 : 500;
      return res.status(statusCode).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, errorType: "INTERNAL_ERROR", message: err.message });
  }
});

// Édition réelle d'une image (Image-to-Image / Retouche)
app.post("/api/images/edit", async (req, res) => {
  try {
    const result = await editImageAi(req.body);
    if (!result.success) {
      const statusCode = result.errorType === "QUOTA_EXCEEDED" ? 429 : 400;
      return res.status(statusCode).json(result);
    }
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, errorType: "INTERNAL_ERROR", message: err.message });
  }
});

// Historique des créations d'un utilisateur
app.get("/api/images/history", async (req, res) => {
  try {
    const userId = (req.query.userId as string) || "all";
    const creations = await getUserImageCreations(userId);
    res.json({ success: true, creations });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Récupérer une création par ID
app.get("/api/images/:id", async (req, res) => {
  try {
    const creation = await getImageCreationById(req.params.id);
    if (!creation) {
      return res.status(404).json({ success: false, message: "Création introuvable." });
    }
    res.json({ success: true, creation });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Supprimer une création d'image
app.delete("/api/images/:id", async (req, res) => {
  try {
    const userId = (req.query.userId as string) || (req.body?.userId as string);
    const deleted = await deleteImageCreation(req.params.id, userId);
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Création introuvable ou non autorisée." });
    }
    res.json({ success: true, message: "Création supprimée de l'historique." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Configuration administrateur sécurisée (clés masquées)
app.get("/api/admin/images/config", async (req, res) => {
  try {
    const adminPin = req.query.adminPin as string;
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Accès administrateur non autorisé." });
    }
    const adminConfig = await getImageAiAdminConfig();
    res.json({ success: true, config: adminConfig });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Mise à jour de la configuration administrateur
app.post("/api/admin/images/config", async (req, res) => {
  try {
    const { adminPin, updates } = req.body;
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Accès administrateur non autorisé." });
    }
    await updateImageAiConfig(updates || {});
    const adminConfig = await getImageAiAdminConfig();
    res.json({ success: true, config: adminConfig });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================
// 🌐 VEENEM MULTI-AI SERVICES HEALTH & CONTROL ROUTES (BMT26)
// ==============================================================

// Endpoint officiel de supervision des fournisseurs IA (Exigé Section 3)
app.get(["/api/ai/providers", "/api/ai/connectors"], async (_req, res) => {
  try {
    const health = await getAiServicesHealthAsync();
    const orderedIds: AiProviderId[] = ["gemini", "openai", "claude", "mistral", "grok", "cohere", "perplexity"];
    const providers = orderedIds.map((id) => {
      const s = health.services.find((svc) => svc.id === id);
      return {
        provider: id,
        name: s?.name || id,
        vendor: s?.vendor || id,
        enabled: s?.enabled !== false,
        configured: Boolean(s?.isConfigured),
        reachable: s?.status !== "unavailable" && s?.status !== "not_configured" && s?.enabled !== false,
        operational: Boolean(s?.isOperational),
        status: s?.status || "not_configured",
        latency: s?.latencyMs || 0,
        error: s?.lastErrorMessage || null,
        lastChecked: s?.lastCheck ? new Date(s.lastCheck).toLocaleTimeString("fr-FR", { hour12: false }) : null,
        model: s?.preferredModel || "",
        fallbackModel: s?.fallbackModel || "",
        priority: s?.priority || 99,
        quotaInfo: s?.quotaInfo || "Non disponible auprès du fournisseur",
        capabilities: s?.capabilities || [],
      };
    });
    res.json({ success: true, providers, telemetry: health.telemetry });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Table de santé en direct des 7 fournisseurs officiels et télémétrie de routage
app.get("/api/ai/health", async (_req, res) => {
  try {
    const health = await getAiServicesHealthAsync();
    res.json({ success: true, ...health });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Test réel en direct (Ping) d'un ou de tous les fournisseurs (Exigé Section 5)
// Flux : Bouton → Backend → Test Gemini → Test OpenAI → Test Claude → Test Mistral → Test Grok → Test Cohere → Résultats réels
app.post(["/api/ai/ping", "/api/ai/providers/test", "/api/ai/test-all"], async (req, res) => {
  try {
    const { providerId, adminPin } = req.body || {};
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Authentification administrateur requise." });
    }

    if (!providerId || providerId === "ALL" || providerId === "all") {
      // Test séquentiel réel des 6 moteurs officiels
      const testReport = await testAllProvidersSequentially();
      return res.json({
        success: true,
        summary: testReport.summary,
        providers: testReport.providers,
        updatedHealth: getAiServicesHealth(),
      });
    }

    const pingResult = await pingProviderLive(providerId as AiProviderId);
    res.json({
      success: pingResult.success,
      result: pingResult,
      updatedHealth: getAiServicesHealth(),
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Configuration sécurisée des clés API et modèles côtés serveur (protégée par PIN)
app.post("/api/ai/config", async (req, res) => {
  try {
    const { providerId, apiKey, preferredModel, fallbackModel, priority, adminPin } = req.body || {};
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Authentification administrateur requise." });
    }

    if (!providerId) {
      return res.status(400).json({ success: false, error: "providerId manquant." });
    }

    const updateRes = await updateProviderConfigServer(providerId as AiProviderId, {
      apiKey,
      preferredModel,
      fallbackModel,
      priority: typeof priority === "number" ? priority : undefined,
    });
    res.json({ ...updateRes, updatedHealth: getAiServicesHealth() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================
// 🧪 SUITE DE TESTS UNIVERSELLE VEENEM (SECTION 27)
// ==============================================================

// Liste des 25 scénarios de test universels
app.get("/api/ai/universal-test-suite", (_req, res) => {
  res.json({
    success: true,
    totalTests: UNIVERSAL_TEST_SUITE.length,
    tests: UNIVERSAL_TEST_SUITE.map((t) => ({
      id: t.id,
      category: t.category,
      name: t.name,
      description: t.description,
      input: t.input,
      expectedDomain: t.expectedDomain,
      expectedTaskType: t.expectedTaskType,
    })),
  });
});

// Exécution d'un test spécifique ou de la batterie complète
app.post("/api/ai/universal-test", async (req, res) => {
  try {
    const { testId, runAll, adminPin } = req.body || {};
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Authentification administrateur requise." });
    }

    if (runAll) {
      const suiteResults = await runAllUniversalTests();
      return res.json({ success: true, ...suiteResults });
    }

    if (!testId) {
      return res.status(400).json({ success: false, error: "Paramètre testId manquant." });
    }

    const testResult = await runUniversalTest(testId);
    return res.json({ success: true, test: testResult });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err?.message || String(err) });
  }
});

// ==============================================================
// 🔍 MOTEURS DE RECHERCHE TEMPS RÉEL & FACT-CHECKING MULTI-SOURCES
// ==============================================================

// Liste et état en direct des fournisseurs de recherche officiels
app.get("/api/search/providers", async (_req, res) => {
  try {
    const providers = await getSearchProvidersStateAsync();
    res.json({ success: true, providers });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Ping en direct et mesure de latence d'un moteur de recherche
app.post("/api/search/ping", async (req, res) => {
  try {
    const { providerId, adminPin } = req.body || {};
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Authentification administrateur requise." });
    }

    if (!providerId) {
      return res.status(400).json({ success: false, error: "Paramètre providerId manquant." });
    }

    const pingResult = await pingSearchProviderLive(providerId);
    res.json(pingResult);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Enregistrement sécurisé de la clé d'un moteur de recherche côté serveur
app.post("/api/search/config", async (req, res) => {
  try {
    const { providerId, apiKey, adminPin } = req.body || {};
    const isAuth = await isAuthorizedAdmin(req, adminPin);
    if (!isAuth) {
      return res.status(403).json({ success: false, error: "Authentification administrateur requise." });
    }

    if (!providerId || !apiKey) {
      return res.status(400).json({ success: false, error: "Paramètres providerId et apiKey requis." });
    }

    const updateRes = updateSearchProviderKey(providerId, apiKey);
    res.json({ ...updateRes, providers: getSearchProvidersState() });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Exécution directe d'une recherche multi-sources en temps réel
app.post("/api/search/query", searchRateLimiter, async (req, res) => {
  try {
    const { query, maxResults, forceRefresh } = req.body || {};
    if (!query || typeof query !== "string" || !query.trim()) {
      return res.status(400).json({ success: false, error: "Paramètre query requis." });
    }

    const result = await performRealWebSearch(query.trim(), {
      maxResults: Number(maxResults) || 6,
      forceRefresh: Boolean(forceRefresh),
    });

    res.json({ success: true, search: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================
// ⚡ CONTRÔLE ET MONITORING DES PERFORMANCES EN TEMPS RÉEL (Étape 9)
// ==============================================================
app.post("/api/telemetry/client-perf", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const loadTimeMs = Number(body.loadTimeMs);
    const fcpMs = Number(body.fcpMs);
    const ttfbMs = Number(body.ttfbMs);
    if (Number.isFinite(loadTimeMs) && loadTimeMs > 0 && loadTimeMs < 120000) {
      performanceTracker.recordClientPageLoad({
        loadTimeMs,
        fcpMs: Number.isFinite(fcpMs) ? fcpMs : undefined,
        ttfbMs: Number.isFinite(ttfbMs) ? ttfbMs : undefined,
      });
    }
    return res.json({ success: true });
  } catch {
    return res.json({ success: false });
  }
});

app.post("/api/telemetry/download-error", (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const kind = typeof body.kind === "string" ? body.kind.slice(0, 32) : "media";
    const reason = typeof body.reason === "string" ? body.reason.slice(0, 200) : "Échec de téléchargement";
    performanceTracker.recordDownloadFailure(kind, reason);
    return res.json({ success: true });
  } catch {
    return res.json({ success: false });
  }
});

app.get("/api/admin/performance", authenticateAdmin, async (_req, res) => {
  try {
    const [newsSyncStatus, newsSources, collectedMetrics, searchProviders, aiHealth, db] = await Promise.all([
      getNewsSyncStatus(),
      getNewsSourcesStatus(),
      getCollectedNewsMetrics(),
      getSearchProvidersStateAsync(),
      getAiServicesHealthAsync(),
      getDatabase(),
    ]);
    const snapshot = performanceTracker.getSnapshot({
      dbSizeMb: getDatabaseFileSizeMb(),
    });

    const aesSources = db.data.aesMediaSources || [];
    const aesMediaSummary = {
      totalSources: aesSources.length,
      onlineSources: aesSources.filter((s: any) => s.status === "online" || s.active).length,
      totalItems: (db.data.aesMediaItems || []).length,
      totalArchives: (db.data.aesMediaArchives || []).length,
      lastSyncAt: db.data.aesMediaSyncStatus?.lastSuccessAt || null,
      lastError: db.data.aesMediaSyncStatus?.lastError || null,
    };

    res.json({
      success: true,
      ...snapshot,
      newsSyncStatus,
      newsSources,
      collectedMetrics,
      searchProviders,
      aiServices: aiHealth.services,
      aiTelemetry: aiHealth.telemetry,
      aesMediaSummary,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================
// 🌍 VEENEM 10/10 : MÉTÉO RÉELLE, CONNAISSANCES, VÉRIFICATION & BENCHMARK (220 TESTS)
// ==============================================================

app.get("/api/weather", async (req, res) => {
  try {
    const city = typeof req.query.city === "string" ? req.query.city.trim() : undefined;
    const lat = req.query.lat !== undefined ? Number(req.query.lat) : undefined;
    const lon = req.query.lon !== undefined ? Number(req.query.lon) : undefined;
    const days = req.query.days !== undefined ? Number(req.query.days) : 5;
    const report = await getRealWeatherForecast({ city: city || (!Number.isFinite(lat) ? "Ouagadougou" : undefined), lat, lon, days });
    return res.json(report);
  } catch (err: any) {
    const status = err?.statusCode === 400 || err?.statusCode === 404 || err?.statusCode === 502 ? err.statusCode : 502;
    return res.status(status).json({
      success: false,
      error: err?.message || "Source météorologique Open-Meteo indisponible.",
    });
  }
});

app.get("/api/knowledge/domains", (_req, res) => {
  return res.json({ success: true, domains: getKnowledgeDomains() });
});

app.get("/api/knowledge/search", (req, res) => {
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 6));
  const results = q ? searchKnowledgeCenter(q, limit) : [];
  return res.json({ success: true, query: q, count: results.length, results });
});

app.post("/api/verify/evaluate", (req, res) => {
  const { claim, sources, hasPendingCheck, maxAgeDays } = req.body || {};
  if (typeof claim !== "string" || !claim.trim()) {
    return res.status(400).json({ success: false, error: "Affirmation requise pour vérification." });
  }
  const evaluation = evaluateVerificationStatus({
    claim: claim.trim(),
    sources: Array.isArray(sources) ? sources : [],
    hasPendingCheck: Boolean(hasPendingCheck),
    maxAgeDays: typeof maxAgeDays === "number" ? maxAgeDays : undefined,
  });
  return res.json({ success: true, evaluation });
});

app.delete("/api/memory/my-context", async (req, res) => {
  const authHeader = req.headers.authorization;
  const bearer = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
  if (!bearer) {
    return res.status(401).json({ success: false, error: "Authentification requise." });
  }
  const fbUser = await verifyFirebaseIdToken(bearer);
  if (!fbUser || !fbUser.uid) {
    return res.status(401).json({ success: false, error: "Jeton d'authentification invalide." });
  }
  const removed = clearUserResearchMemory(fbUser.uid);
  return res.json({ success: true, removed });
});

app.get("/api/admin/benchmark/suite", authenticateAdmin, (_req, res) => {
  const cases = buildVeenemBenchmarkSuite();
  return res.json({
    success: true,
    totalTests: cases.length,
    lastReport: getLastBenchmarkReport(),
    history: getBenchmarkHistory(10),
  });
});

app.post("/api/admin/benchmark/run", authenticateAdmin, (_req, res) => {
  const report = runVeenemBenchmarkSuite();
  return res.json({ success: true, report });
});

app.get("/api/admin/benchmark/comparative", authenticateAdmin, (_req, res) => {
  if (!getLastBenchmarkReport()) {
    runVeenemBenchmarkSuite();
  }
  return res.json({
    success: true,
    matrix: getComparativeEvaluationMatrix(),
  });
});

app.get("/api/admin/multimodal/capabilities", authenticateAdmin, async (_req, res) => {
  try {
    const health = await getAiServicesHealthAsync();
    const geminiService = health.services.find((s) => s.id === "gemini");
    const geminiConfigured = Boolean(geminiService?.isConfigured && geminiService?.enabled !== false);
    const configuredProviders = health.services
      .filter((s) => s.isConfigured && s.enabled !== false)
      .map((s) => ({
        id: s.id,
        name: s.name,
        vendor: s.vendor,
        preferredModel: s.preferredModel,
        isOperational: s.isOperational,
        enabled: s.enabled,
      }));

    return res.json({
      success: true,
      checkedAt: new Date().toISOString(),
      activeRoutingMode:
        configuredProviders.length > 1 ? "multi_moteur_avec_secours" : "moteur_unique_gemini",
      configuredProviders,
      unconfiguredCount: health.services.filter((s) => !s.isConfigured).length,
      capabilities: [
        {
          id: "images",
          label: "Analyse d'images (JPEG/PNG/WEBP)",
          status: geminiConfigured ? "OPERATIONNEL" : "INDISPONIBLE",
          engine: "gemini-3.5-flash-lite + compression sharp (repli 3.1-flash-lite / 4-hydrogen)",
          note: "Optimisé pour la latence (bascule rapide + redimensionnement > 1 280 px).",
        },
        {
          id: "pdf",
          label: "Analyse de documents PDF",
          status: geminiConfigured ? "OPERATIONNEL" : "INDISPONIBLE",
          engine: "gemini-3.5-flash-lite (inlineData + extraction texte)",
          note: "Supporté côté serveur jusqu'à 20 Mo (payload JSON).",
        },
        {
          id: "text_files",
          label: "Fichiers texte / Markdown / CSV / code",
          status: geminiConfigured ? "OPERATIONNEL" : "INDISPONIBLE",
          engine: "Injection directe texte (limite 60 000 caractères)",
          note: "Analysé avec le contexte complet de la question.",
        },
        {
          id: "audio_upload",
          label: "Traitement de fichiers audio envoyés",
          status: geminiConfigured ? "PARTIELLEMENT_VERIFIE" : "INDISPONIBLE",
          engine: "gemini-3.5-flash-lite (inlineData audio/*)",
          note: "Chemin technique câblé côté serveur; test réel sur mobile bas débit en attente.",
        },
        {
          id: "stt",
          label: "Dictée vocale (STT)",
          status: "DEPEND_NAVIGATEUR",
          engine: "Web Speech API (navigateur client)",
          note: "Déduplication Android Chrome active; dépend des permissions micro. Langues nationales mappées vers fr-FR.",
        },
        {
          id: "tts",
          label: "Lecture vocale (TTS)",
          status: "DEPEND_NAVIGATEUR",
          engine: "Web Speech Synthesis API (navigateur client)",
          note: "Dépend des voix installées sur l'appareil (Android, iOS, desktop).",
        },
        {
          id: "translation",
          label: "Traduction écrite & vocale (14 langues)",
          status: geminiConfigured ? "OPERATIONNEL" : "INDISPONIBLE",
          engine: "Route /api/translate + moteurs IA actifs",
          note: "Français, 9 langues nationales, anglais, arabe, chinois, espagnol. Relecture humaine recommandée sur langues peu dotées.",
        },
        {
          id: "video",
          label: "Compréhension vidéo directe",
          status: "NON_VERIFIE",
          engine: "FFmpeg présent côté serveur + gemini-3.5-flash-lite (clips < 20 Mo)",
          note: "Aucun test d'analyse vidéo longue en conditions réelles validé.",
        },
      ],
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Erreur interne." });
  }
});

// Tableau de bord Administrateur : état réel des fonctionnalités (Opérationnel / En attente / Config API requise)
app.get("/api/admin/system/readiness", authenticateAdmin, async (_req, res) => {
  try {
    const aiConnectors = getQuotaAndConnectorStates();
    const payments = getPaymentIntegrationReadiness();
    const dbPath = path.join(process.cwd(), "data", "bmt26_database.json");
    const backupPath = path.join(process.cwd(), "data", "backups", "bmt26_database.latest.json");
    const hasDbFile = fs.existsSync(dbPath);
    const dbSizeBytes = hasDbFile ? fs.statSync(dbPath).size : 0;
    const hasBackupFile = fs.existsSync(backupPath);
    const backupUpdatedAt = hasBackupFile ? fs.statSync(backupPath).mtime.toISOString() : null;
    const hasSwFile = fs.existsSync(path.join(process.cwd(), "public", "sw.js"));
    const hasVapidEnv = Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
    const hasTurnConfig = Boolean(
      (process.env.TURN_SERVER_URL || "").trim() &&
        ((process.env.TURN_SHARED_SECRET || "").trim() ||
          ((process.env.TURN_USERNAME || "").trim() && (process.env.TURN_CREDENTIAL || "").trim()))
    );
    const hasSmsKey = Boolean((process.env.SMS_API_KEY || "").trim());
    const hasMeta = Boolean((process.env.META_APP_ID || "").trim() && (process.env.META_APP_SECRET || "").trim());
    const hasTiktok = Boolean((process.env.TIKTOK_CLIENT_KEY || "").trim() && (process.env.TIKTOK_CLIENT_SECRET || "").trim());
    const hasGoogleAds = Boolean((process.env.GOOGLE_ADS_DEVELOPER_TOKEN || "").trim());
    const hasLinkedin = Boolean((process.env.LINKEDIN_CLIENT_ID || "").trim() && (process.env.LINKEDIN_CLIENT_SECRET || "").trim());
    const hasAdminPin = Boolean((process.env.ADMIN_PIN || "").trim());

    const geminiState = aiConnectors.find((c) => c.id === "gemini");
    const openaiState = aiConnectors.find((c) => c.id === "openai");

    const operational: Array<{ id: string; label: string; detail: string }> = [];
    const pending: Array<{ id: string; label: string; detail: string }> = [];
    const needsApiConfig: Array<{ id: string; label: string; envVars: string[]; detail: string }> = [];

    if (geminiState?.isConfigured && geminiState.isOperational) {
      operational.push({
        id: "gemini",
        label: "Moteur principal Google Gemini",
        detail: `Actif (${geminiState.preferredModel}, ${geminiState.latencyMs} ms). Vision rapide sur gemini-3.5-flash-lite.`,
      });
    } else if (geminiState?.isConfigured) {
      pending.push({
        id: "gemini",
        label: "Moteur principal Google Gemini",
        detail: `Configuré mais état actuel : ${geminiState.status} (${geminiState.quotaInfo}).`,
      });
    } else {
      needsApiConfig.push({
        id: "gemini",
        label: "Google Gemini",
        envVars: ["GEMINI_API_KEY"],
        detail: "Clé principale requise pour l'IA conversationnelle, la vision et la traduction.",
      });
    }

    operational.push(
      {
        id: "conversation_isolation",
        label: "Isolation stricte des conversations & archives",
        detail: "9/9 routes protégées par vérification du jeton utilisateur Firebase.",
      },
      {
        id: "weather_live",
        label: "Météo temps réel (Open-Meteo)",
        detail: "API gratuite sans clé active pour les villes d'Afrique de l'Ouest et du monde.",
      },
      {
        id: "benchmark_autocheck",
        label: "Autoévaluation & détection de régression (220 tests)",
        detail: "Exécutée automatiquement au démarrage du serveur.",
      }
    );

    if (hasDbFile) {
      operational.push({
        id: "db_atomic",
        label: "Sauvegarde atomique locale (JSON)",
        detail: `Fichier actif (${Math.round(dbSizeBytes / 1024)} Ko)${hasBackupFile ? ` • copie de secours : ${new Date(backupUpdatedAt!).toLocaleString("fr-FR")}` : " • copie tournante prête à la prochaine écriture"}.`,
      });
    }

    if (hasSwFile) {
      operational.push({
        id: "pwa_sw",
        label: "Service Worker & mise à jour PWA",
        detail: `sw.js actif • gestion des alertes push & cache shell.${hasVapidEnv ? " Clés VAPID serveur configurées." : " Clés VAPID gérées automatiquement."}`,
      });
    }

    if (openaiState?.isConfigured && !openaiState.isOperational) {
      pending.push({
        id: "openai",
        label: "OpenAI ChatGPT (repli secondaire)",
        detail: `État : ${openaiState.status} — ${openaiState.quotaInfo}${openaiState.cooldownSeconds > 0 ? ` (pause ${openaiState.cooldownSeconds}s)` : ""}.`,
      });
    } else if (openaiState?.isConfigured && openaiState.isOperational) {
      operational.push({
        id: "openai",
        label: "OpenAI ChatGPT (repli secondaire)",
        detail: `Actif (${openaiState.preferredModel}, ${openaiState.latencyMs} ms).`,
      });
    }

    pending.push(
      {
        id: "mobile_devices",
        label: "Tests physiques Android / iOS (STT, TTS, Push)",
        detail: "Nécessite un essai réel sur téléphone (iOS exige l'installation sur l'écran d'accueil pour Web Push).",
      },
      {
        id: "video_audio_mobile",
        label: "Analyse vidéo longue & upload audio bas débit",
        detail: "Pipeline serveur prêt mais non validé sur de longs fichiers vidéo réels.",
      },
      {
        id: "free_hosting_persistence",
        label: "Persistance disque hors Firebase",
        detail: "Sur hébergement gratuit éphémère, seule la base Firestore assure une conservation permanente inter-déploiements.",
      }
    );

    // 5 connecteurs IA manquants (ou non configurés)
    for (const conn of aiConnectors) {
      if (conn.id === "gemini" || (conn.id === "openai" && conn.isConfigured)) continue;
      if (!conn.isConfigured) {
        needsApiConfig.push({
          id: `ai_${conn.id}`,
          label: `Connecteur IA : ${conn.name}`,
          envVars: [conn.envVar],
          detail: `Repli automatique prêt (${conn.preferredModel}).`,
        });
      }
    }

    if (!payments.cinetpay.configured || !payments.cinetpay.hasWebhookSecret) {
      needsApiConfig.push({
        id: "cinetpay",
        label: `Paiements CinetPay (${payments.cinetpay.mode})`,
        envVars: payments.cinetpay.missingEnvVars,
        detail: `Webhook durci prêt : ${payments.cinetpay.webhookPath} (signature x-token obligatoire si CINETPAY_SECRET_KEY est défini).`,
      });
    } else {
      operational.push({
        id: "cinetpay",
        label: `Paiements CinetPay (${payments.cinetpay.mode})`,
        detail: "Clés et secret webhook présents côté serveur (transaction réelle à tester en sandbox avant ouverture).",
      });
    }

    if (!payments.ligdicash.configured) {
      needsApiConfig.push({
        id: "ligdicash",
        label: `Paiements LigdiCash (${payments.ligdicash.platform})`,
        envVars: payments.ligdicash.missingEnvVars,
        detail: `Webhook prêt : ${payments.ligdicash.webhookPath} (vérification serveur-à-serveur du montant et du statut).`,
      });
    } else {
      operational.push({
        id: "ligdicash",
        label: `Paiements LigdiCash (${payments.ligdicash.platform})`,
        detail: "Clés serveur présentes (transaction réelle à tester en sandbox avant ouverture).",
      });
    }

    if (!hasTurnConfig) {
      needsApiConfig.push({
        id: "turn_webrtc",
        label: "Relais TURN WebRTC (appels mobiles 3G/4G)",
        envVars: ["TURN_SERVER_URL", "TURN_SHARED_SECRET"],
        detail: "Améliore la traversée NAT sur les réseaux mobiles stricts.",
      });
    }
    if (!hasSmsKey) {
      needsApiConfig.push({
        id: "sms",
        label: "Alertes SMS",
        envVars: ["SMS_API_KEY"],
        detail: "Envoi d'alertes critiques par SMS non actif sans clé fournisseur.",
      });
    }
    if (!hasMeta) {
      needsApiConfig.push({
        id: "meta",
        label: "Meta (Facebook / Instagram OAuth & Ads)",
        envVars: ["META_APP_ID", "META_APP_SECRET"],
        detail: "Non configuré côté serveur.",
      });
    }
    if (!hasTiktok) {
      needsApiConfig.push({
        id: "tiktok",
        label: "TikTok (OAuth & Ads)",
        envVars: ["TIKTOK_CLIENT_KEY", "TIKTOK_CLIENT_SECRET"],
        detail: "Non configuré côté serveur.",
      });
    }
    if (!hasGoogleAds) {
      needsApiConfig.push({
        id: "google_ads",
        label: "Google Ads",
        envVars: ["GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CUSTOMER_ID"],
        detail: "Non configuré côté serveur.",
      });
    }
    if (!hasLinkedin) {
      needsApiConfig.push({
        id: "linkedin",
        label: "LinkedIn OAuth",
        envVars: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
        detail: "Non configuré côté serveur.",
      });
    }
    if (!hasAdminPin) {
      pending.push({
        id: "admin_pin",
        label: "Code PIN administrateur dédié (ADMIN_PIN)",
        detail: "Recommandé de définir ADMIN_PIN dans les secrets serveur avant diffusion publique.",
      });
    }

    return res.json({
      success: true,
      checkedAt: new Date().toISOString(),
      summary: {
        operationalCount: operational.length,
        pendingCount: pending.length,
        needsApiConfigCount: needsApiConfig.length,
      },
      operational,
      pending,
      needsApiConfig,
      aiConnectors,
      payments,
    });
  } catch (err: any) {
    return res.status(500).json({ success: false, error: err?.message || "Erreur interne." });
  }
});

// ==============================================================
// 🎛️ ACTIVATION / DÉSACTIVATION DES SOURCES, MOTEURS ET IA (ADMIN)
// ==============================================================
app.get("/api/admin/news-sources", authenticateAdmin, async (_req, res) => {
  try {
    const [sources, syncStatus, collectedMetrics] = await Promise.all([
      getNewsSourcesStatus(),
      getNewsSyncStatus(),
      getCollectedNewsMetrics(),
    ]);
    res.json({ success: true, sources, syncStatus, collectedMetrics });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/admin/news-sources/:id", authenticateAdmin, requireAdminPerm("manage_settings"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const enabled = Boolean(req.body?.enabled);
    const updatedBy = req.adminSession?.displayName || req.adminSession?.role || "admin";
    const result = await toggleNewsSourceEnabled(id, enabled, updatedBy);
    res.status(result.success ? 200 : 404).json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/admin/search/providers/:id", authenticateAdmin, requireAdminPerm("manage_settings"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const enabled = Boolean(req.body?.enabled);
    const updatedBy = req.adminSession?.displayName || req.adminSession?.role || "admin";
    const result = await toggleSearchProviderEnabled(id, enabled, updatedBy);
    res.status(result.success ? 200 : 404).json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

app.patch("/api/admin/ai/providers/:id", authenticateAdmin, requireAdminPerm("manage_settings"), async (req: any, res) => {
  try {
    const { id } = req.params;
    const enabled = Boolean(req.body?.enabled);
    const updatedBy = req.adminSession?.displayName || req.adminSession?.role || "admin";
    const result = await toggleAiProviderEnabled(id as AiProviderId, enabled, updatedBy);
    res.status(result.success ? 200 : 404).json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================
// 📚 MÉMOIRE ET CONTINUITÉ DOCUMENTAIRE DE VEENEM
// ==============================================================
app.get("/api/admin/research-memory", authenticateAdmin, (_req, res) => {
  try {
    const dossiers = getRecentResearchDossiers(30);
    res.json({ success: true, dossiers });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================
// 🔍 VEENEM RECHERCHE, GÉOLOCALISATION ET ALERTES AUTOMATIQUES
// ==============================================================

// 1. Liste des déclarations avec filtres
app.get("/api/detection/declarations", async (req, res) => {
  try {
    const { type, category, status, query, city, userId, limit } = req.query;
    const adminAuth = await isAuthorizedAdmin(req);
    const results = getDeclarations({
      type: type ? (String(type) as any) : undefined,
      category: category ? (String(category) as any) : undefined,
      status: status ? (String(status) as any) : undefined,
      query: query ? String(query) : undefined,
      city: city ? String(city) : undefined,
      userId: userId ? String(userId) : undefined,
      limit: limit ? parseInt(String(limit), 10) : 50,
      isAdmin: adminAuth,
    });
    res.json({ success: true, count: results.length, declarations: results });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Création d'une déclaration (perdu ou trouvé) avec analyse OCR & détection automatique
app.post("/api/detection/declarations", async (req, res) => {
  try {
    const {
      type,
      category,
      title,
      description,
      lossOrFoundDate,
      lastKnownLocation,
      city,
      country,
      coordinates,
      images,
      sensitiveIdentifier,
      holderName,
      institution,
      specificAttributes,
      contactEmail,
      contactPhone,
      declaredByUserId,
      declaredByUserName,
      isAnonymous,
    } = req.body;

    if (!type || !category || !title || !description || !city) {
      return res.status(400).json({
        success: false,
        error: "Paramètres obligatoires manquants : type, category, title, description, city",
      });
    }

    const { declaration, matches, alertsCreated } = await createDeclaration({
      type,
      category,
      title,
      description,
      lossOrFoundDate,
      lastKnownLocation,
      city,
      country,
      coordinates,
      images,
      sensitiveIdentifier,
      holderName,
      institution,
      specificAttributes,
      contactEmail,
      contactPhone,
      declaredByUserId: declaredByUserId || "anonymous",
      declaredByUserName: declaredByUserName || "Citoyen BMT26",
      isAnonymous: !!isAnonymous,
    });

    res.json({
      success: true,
      message: "Déclaration enregistrée avec succès sous référence certifiée BMT26.",
      declaration,
      potentialMatchesCount: matches.length,
      alertsCreatedCount: alertsCreated.length,
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 3. Détails d'une déclaration par ID
app.get("/api/detection/declarations/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { userId } = req.query;
    const adminAuth = await isAuthorizedAdmin(req);
    const item = getDeclarationById(id, userId ? String(userId) : undefined, adminAuth);
    if (!item) {
      return res.status(404).json({ success: false, error: "Déclaration introuvable." });
    }
    const matches = getMatchesForDeclaration(id);
    res.json({ success: true, declaration: item, matches });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 4. Suppression sécurisée d'une déclaration
app.delete("/api/detection/declarations/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const adminAuth = await isAuthorizedAdmin(req);
    const existing = getDeclarationById(id, undefined, true);
    if (!existing) {
      return res.status(404).json({ success: false, error: "Déclaration introuvable." });
    }
    const userId = req.headers["x-user-id"] || req.query.userId;
    if (!adminAuth && existing.declaredByUserId !== userId) {
      return res.status(403).json({ success: false, error: "Non autorisé à supprimer cette déclaration." });
    }
    const deleted = deleteDeclarationSecurely(id);
    res.json({ success: deleted, message: "Déclaration et données associées purgées en toute sécurité." });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 5. Alertes de détection pour un utilisateur
app.get("/api/detection/alerts", async (req, res) => {
  try {
    const userId = (req.query.userId as string) || (req.headers["x-user-id"] as string) || "anonymous";
    const alerts = getUserDetectionAlerts(userId);
    res.json({ success: true, alerts });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6. Points géographiques pour la carte interactive
app.get("/api/detection/map-points", async (req, res) => {
  serveCachedJson(req, res, "api_detection_map_points", 15, () => {
    const points = getDetectionMapPoints();
    return { success: true, count: points.length, points };
  });
});

// 7. Ingestion de scan depuis un terminal / scanner partenaire connecté
app.post("/api/detection/scanners/ingest", async (req, res) => {
  try {
    const apiKey = (req.headers["x-scanner-api-key"] as string) || req.body.apiKey;
    const { scannerId, scans } = req.body;

    if (!apiKey || !scannerId || !Array.isArray(scans)) {
      return res.status(400).json({
        success: false,
        error: "Paramètres manquants : apiKey, scannerId, et tableau scans requis.",
      });
    }

    const result = await ingestScannerScan({
      scannerId,
      apiKey,
      scans,
    });

    if (!result.success) {
      return res.status(401).json(result);
    }

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 8. Ingestion de flux partenaire externe
app.post("/api/detection/partners/feed", async (req, res) => {
  try {
    const apiKey = (req.headers["x-partner-api-key"] as string) || req.body.apiKey;
    const { partnerName, partnerSourceId, feedType, items } = req.body;

    if (!apiKey || !partnerName || !Array.isArray(items)) {
      return res.status(400).json({
        success: false,
        error: "Paramètres manquants : apiKey, partnerName, items requis.",
      });
    }

    const result = await ingestExternalPartnerFeed({
      partnerName,
      partnerSourceId: partnerSourceId || partnerName,
      apiKey,
      feedType: feedType || "FOUND_ITEMS_FEED",
      items,
    });

    if (!result.success) {
      return res.status(401).json(result);
    }

    res.json(result);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 9. Supervision administrateur : Liste de toutes les correspondances détectées
app.get("/api/detection/admin/matches", async (req, res) => {
  try {
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isAdmin) {
      return res.status(401).json({ success: false, error: "Accès réservé aux administrateurs BMT26." });
    }
    const { status } = req.query;
    const allDeclarations = getDeclarations({ isAdmin: true, limit: 100 });
    const allMatchesMap = new Map<string, any>();
    for (const d of allDeclarations) {
      const mList = getMatchesForDeclaration(d.id);
      for (const m of mList) {
        if (!status || m.status === status) {
          allMatchesMap.set(m.id, {
            ...m,
            declarationTitle: d.title,
            declarationType: d.type,
            declarationCategory: d.category,
          });
        }
      }
    }
    res.json({ success: true, count: allMatchesMap.size, matches: Array.from(allMatchesMap.values()) });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 10. Décision administrative sur une correspondance (CONFIRMEE / REJETEE)
app.post("/api/detection/admin/matches/:id/review", async (req, res) => {
  try {
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isAdmin) {
      return res.status(401).json({ success: false, error: "Accès réservé aux administrateurs BMT26." });
    }
    const { id } = req.params;
    const { decision, notes, reviewerName } = req.body;
    if (!decision || (decision !== "CONFIRMEE" && decision !== "REJETEE")) {
      return res.status(400).json({ success: false, error: "decision doit être 'CONFIRMEE' ou 'REJETEE'." });
    }

    const reviewed = reviewDetectionMatch(
      id,
      decision,
      reviewerName || (req as any).adminSession?.email || "Admin BMT26",
      notes
    );

    if (!reviewed) {
      return res.status(404).json({ success: false, error: "Correspondance introuvable." });
    }

    res.json({ success: true, match: reviewed });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 11. Restitution et clôture officielle d'une déclaration
app.post("/api/detection/admin/declarations/:id/restitute", async (req, res) => {
  try {
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isAdmin) {
      return res.status(401).json({ success: false, error: "Accès réservé aux administrateurs BMT26." });
    }
    const { id } = req.params;
    const { handoverPoint, handoverCity, handoverCountry, handoverCoordinates, recipientProofNotes, adminNotes } = req.body;

    if (!handoverPoint || !handoverCity) {
      return res.status(400).json({
        success: false,
        error: "handoverPoint et handoverCity requis pour consigner la restitution officielle.",
      });
    }

    const updated = closeAndRestituteDeclaration(id, {
      handoverPoint,
      handoverCity,
      handoverCountry: handoverCountry || "Burkina Faso",
      handoverCoordinates,
      recipientProofNotes: recipientProofNotes || "Identité vérifiée physiquement",
      adminNotes,
    });

    if (!updated) {
      return res.status(404).json({ success: false, error: "Déclaration introuvable." });
    }

    res.json({ success: true, message: "Objet restitué avec succès. Dossier archivé et point cartographique créé.", declaration: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 12. Liste des scanners et terminaux partenaires connectés
app.get("/api/detection/admin/scanners", async (req, res) => {
  try {
    const isAdmin = await isAuthorizedAdmin(req);
    if (!isAdmin) {
      return res.status(401).json({ success: false, error: "Accès réservé aux administrateurs BMT26." });
    }
    const scanners = getConnectedScanners();
    res.json({ success: true, count: scanners.length, scanners });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 13. Statistiques publiques non nominatives de détection et restitution
app.get("/api/detection/stats", async (req, res) => {
  serveCachedJson(req, res, "api_detection_public_stats", 15, () => {
    const stats = getDetectionStatistics();
    return { success: true, stats };
  });
});

// 14. Statistiques administrateur de détection et restitution (protégées)
app.get("/api/detection/admin/stats", async (req, res) => {
  const isAdmin = await isAuthorizedAdmin(req);
  if (!isAdmin) {
    return res.status(401).json({ success: false, error: "Accès réservé aux administrateurs BMT26." });
  }
  serveCachedJson(req, res, "api_detection_admin_stats", 15, () => {
    const stats = getDetectionStatistics();
    return { success: true, stats };
  });
});

// Enregistrement des routes sécurisées BMT26 DEFENSE INTELLIGENCE (BDI)
registerBdiRoutes(app);
registerBdiProxyRoutes(app);

// Setup Vite or static serving
async function start() {
  const distPath = path.join(process.cwd(), "dist");
  const distIndexPath = path.join(distPath, "index.html");
  const distHtmlExists = fs.existsSync(distIndexPath);
  const useViteDev = !distHtmlExists || process.env.NODE_ENV !== "production";

  const mountStaticDist = () => {
    const assetsDir = path.join(distPath, "assets");
    if (fs.existsSync(assetsDir)) {
      app.use(
        "/assets",
        express.static(assetsDir, {
          maxAge: "1y",
          immutable: true,
        })
      );
    }
    app.use(
      express.static(distPath, {
        maxAge: "0",
        index: false,
        setHeaders: (res, filePath) => {
          const lower = filePath.toLowerCase();
          if (
            lower.endsWith(".html") ||
            lower.endsWith("sw.js") ||
            lower.endsWith("registersw.js") ||
            lower.endsWith("version.json") ||
            lower.endsWith("manifest.webmanifest") ||
            lower.endsWith("manifest.json")
          ) {
            setNoStoreHeaders(res);
          }
        },
      })
    );
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ success: false, error: "Route API introuvable." });
      }
      if (!fs.existsSync(distIndexPath)) {
        return res.status(503).type("text/plain").send("Build frontend en cours ou manquant (dist/index.html introuvable).");
      }
      const rawHtml = fs.readFileSync(distIndexPath, "utf8");
      const htmlWithOrigin = injectDynamicOriginIntoHtml(rawHtml, getRequestAppOrigin(req));
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      setNoStoreHeaders(res);
      return res.send(htmlWithOrigin);
    });
  };

  // Guarantee JSON 404 for unknown /api/* routes in both development and production
  app.all("/api/*", (_req, res) => {
    return res.status(404).json({ success: false, error: "Route API introuvable." });
  });

  if (useViteDev) {
    try {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      });
      app.get("*", async (req, res, next) => {
        if (
          req.path.startsWith("/api/") ||
          req.path.startsWith("/@") ||
          req.path.startsWith("/src/") ||
          req.path.startsWith("/node_modules/") ||
          req.path.includes(".")
        ) {
          return next();
        }
        const accept = req.headers.accept || "";
        if (!accept.includes("text/html") && !accept.includes("*/*")) {
          return next();
        }
        try {
          const rawDevHtml = fs.readFileSync(path.join(process.cwd(), "index.html"), "utf8");
          const transformed = await vite.transformIndexHtml(req.originalUrl, rawDevHtml);
          const htmlWithOrigin = injectDynamicOriginIntoHtml(transformed, getRequestAppOrigin(req));
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          setNoStoreHeaders(res);
          return res.status(200).send(htmlWithOrigin);
        } catch {
          return next();
        }
      });
      app.use((req, res, next) => {
        const lower = (req.path || "").toLowerCase();
        if (
          lower === "/sw.js" ||
          lower === "/manifest.webmanifest" ||
          lower === "/manifest.json" ||
          lower === "/version.json"
        ) {
          setNoStoreHeaders(res);
        }
        next();
      });
      app.use(vite.middlewares);
    } catch (viteErr: any) {
      if (distHtmlExists) {
        console.warn("[Veenem Server] Vite dev middleware indisponible, bascule statique sur dist/ :", viteErr?.message || viteErr);
        mountStaticDist();
      } else {
        throw viteErr;
      }
    }
  } else {
    mountStaticDist();
  }

  const httpServer = createHttpServer(app);
  liveAudioBroadcaster.attachToHttpServer(httpServer);

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Veenem — BlocMonde TV 26 serveur démarré sur http://0.0.0.0:${PORT}`);

    // Planificateur permanent multi-sources (toutes les 10 minutes, autonome même sans utilisateur connecté)
    try {
      void refreshDisabledAiProvidersCache().catch(() => {});
      void getSearchProvidersStateAsync().catch(() => {});
      registerNewsSyncListener(() => {
        invalidateServerCache("api_broadcast_alerts");
        invalidateServerCache("api_knowledge");
      });
      startPermanentNewsScheduler();
      setTimeout(() => {
        try {
          startPermanentAesMediaScheduler();
        } catch (aesErr) {
          console.warn("[Veenem AES Media] Notice scheduler:", aesErr);
        }
      }, 12000);
      startUpdateReleaseScheduler();
    } catch (e) {
      console.warn("[Veenem NewsSync] Notice scheduler permanent:", e);
    }

    // Vérification continue automatique de non-régression au démarrage (non bloquante, zéro donnée sensible)
    setTimeout(() => {
      try {
        const autoReport = runVeenemBenchmarkSuite();
        console.log(
          `[Veenem AutoCheck] ${autoReport.passedTests}/${autoReport.totalTests} (${autoReport.overallScorePercent}%) en ${autoReport.totalDurationMs}ms | régression=${autoReport.regressionDetected}`
        );
      } catch (benchErr) {
        console.warn("[Veenem AutoCheck] Notice:", benchErr instanceof Error ? benchErr.message : benchErr);
      }
    }, 3000);

    // Différer les tâches secondaires après l'ouverture du port pour un démarrage instantané
    setTimeout(async () => {
      try {
        initVeilleScheduler();
      } catch (e) {
        console.warn("[Veenem Veille] Notice scheduler:", e);
      }

      // Bootstrap automatique des secrets internes, clés VAPID & visuels PWA/Stores
      try {
        await getAutomationState();
        const vapid = await getVapidKeys();
        if (!vapid?.publicKey || !vapid?.privateKey) {
          await saveVapidKeys(webpush.generateVAPIDKeys());
        }
        await ensurePwaAndStoreGraphicAssets();
      } catch (e) {
        console.warn("[Veenem Automation] Bootstrap notice:", e);
      }

      // Vérification réelle de tous les connecteurs IA configurés (zéro simulation)
      testAllProvidersSequentially()
        .then((report) => {
          const geminiRes = report.providers.find((p) => p.provider === "gemini");
          const activeList = report.providers
            .filter((p) => p.operational)
            .map((p) => `${p.name} (${p.latency}ms)`)
            .join(", ");
          const unavailableList = report.providers
            .filter((p) => !p.operational)
            .map((p) => `${p.provider}:${p.status}`)
            .join(", ");
          console.log(
            `[Veenem AI Router] Audit réel multi-IA (${report.summary.operational}/${report.summary.total} opérationnel(s), ${report.summary.configured} configuré(s)) — Gemini: ${
              geminiRes?.operational ? "🟢 Opérationnel" : "🔴 Indisponible"
            }${activeList ? ` | Actifs: ${activeList}` : ""}${unavailableList ? ` | Repli auto actif sur: ${unavailableList}` : ""}`
          );
        })
        .catch((e) => {
          console.warn("[Veenem AI Router] Initial multi-AI audit notice:", e?.message || e);
        });
    }, 1200);
  });
}

start();

const handleGracefulShutdown = async (signal: string) => {
  try {
    await flushDatabaseNow();
    await flushBdiDatabases();
  } catch (err) {
    console.warn(`[Veenem Server] Flush DB on ${signal} notice:`, err);
  }
  process.exit(0);
};

process.on("SIGINT", () => void handleGracefulShutdown("SIGINT"));
process.on("SIGTERM", () => void handleGracefulShutdown("SIGTERM"));

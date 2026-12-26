export interface MedoConfig {
  name: string;
  fullName: string;
  brand: string;
  slogan: string;
  signature: string;
  author: string;
  site: string;
  app: string;
  facebook: string;
  colors: {
    red: string;
    green: string;
    gold: string;
  };
}

export type InfoStatus =
  | "CONFIRMÉE"
  | "PROBABLE"
  | "NON CONFIRMÉE"
  | "CONTESTÉE"
  | "FAUSSE / DÉMENTIE"
  | "INFORMATION INSUFFISANTE"
  | "VÉRIFIÉ"
  | "À CONFIRMER"
  | "NON VÉRIFIÉ";

export type ConfidenceLevel = "Élevée" | "Moyenne" | "Faible";

export interface SourceItem {
  name: string;
  title?: string;
  url?: string;
  date?: string;
  consultationDate?: string;
  type?: string;
  level: 1 | 2 | 3 | 4; // 1: Officielle, 2: Média reconnu, 3: Secondaire spécialisée, 4: Réseau social
}

export type EditorialFormat =
  | "article_court"
  | "article_detaille"
  | "post_facebook"
  | "post_tiktok"
  | "texte_video"
  | "script_journal_tv"
  | "flash_info"
  | "notification_urgente"
  | "description_youtube";

export type InteractionMode =
  | "chat"
  | "factcheck"
  | "verify"
  | "expert" // Mode Décisionnaire / Expert
  | "journaliste"
  | "journal_tv"
  | "analyse_publication"
  | "redaction"
  | "knowledge";

export interface CitizenReport {
  id: string;
  url?: string;
  claim: string;
  category: "Politique" | "Sécurité" | "International" | "Économie" | "Société" | "Santé" | "Technologie" | "Autre";
  status: "VÉRIFIÉ" | "INFOX / FAUX" | "EN COURS";
  analysis?: string;
  confirmedElements?: string[];
  unconfirmedElements?: string[];
  sources?: string[];
  createdAt: string;
  verifiedAt?: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  createdAtMs?: number;
  editedAt?: string;
  isEdited?: boolean;
  archived?: boolean;
  date?: string;
  isFactCheck?: boolean;
  source?: string;
  isError?: boolean;
  isQuotaMessage?: boolean;
  status?: InfoStatus;
  confidence?: ConfidenceLevel;
  sources?: SourceItem[];
  categoryType?: "SOURCE_OFFICIELLE_BMT26" | "SOURCE_EXTERNE" | "ANALYSE_IA";
  mode?: InteractionMode;
  fileAttachment?: {
    name: string;
    type: string;
    size: number;
    url?: string;
  };
  images?: Array<{
    name: string;
    url: string;
    size?: number;
    type?: string;
  }>;
  showCreatorPhoto?: boolean;
  media?: {
    type: "image";
    url: string;
    alt: string;
    caption: string;
  };
  isStreaming?: boolean;
  isInterrupted?: boolean;
  partialContent?: string;
  thinkingStatus?: string;
  originalPrompt?: string;
}

export interface ChatArchiveSession {
  id: string;
  userId: string;
  title: string;
  archivedAt: string;
  createdAt: string;
  messages: ChatMessage[];
  mode?: string;
  messageCount: number;
}

export type InternationalTopic =
  | "all"
  | "geopolitics"
  | "economy"
  | "innovation"
  | "aes"
  | "factcheck";

export interface QuickPrompt {
  id: string;
  label: string;
  prompt: string;
  category: "news" | "factcheck" | "sovereignty" | "media" | "editorial" | "tv" | "geopolitics" | "economy" | "innovation" | "aes";
  topic?: InternationalTopic;
  iconName: string;
  mode?: InteractionMode;
}

export interface FactCheckReport {
  id: string;
  claim: string;
  status: InfoStatus;
  confidence: ConfidenceLevel;
  summary: string;
  officialSource: string;
  date: string;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
  messageCount: number;
}

export interface SupervisionMetrics {
  totalQueries: number;
  totalVerifications: number;
  totalArticlesGenerated: number;
  totalTvScriptsGenerated: number;
  totalPublicationsAnalyzed: number;
  totalErrors: number;
  sourcesUsedCount: {
    level1: number;
    level2: number;
    level3: number;
    level4: number;
  };
}

export interface ActivityLogItem {
  id: string;
  timestamp: string;
  mode: string;
  queryPreview: string;
  status?: InfoStatus;
  confidence?: ConfidenceLevel;
  sourcesCount: number;
  isSuccess: boolean;
  durationMs?: number;
}

export interface BmtContent {
  id: string;
  title: string;
  category: "Actualités" | "AES" | "Fact-Check" | "Économie" | "Communiqué Officiel";
  date: string;
  summary: string;
  fullText: string;
  source: string;
  sourceLevel: 1 | 2 | 3;
  url?: string;
  tags: string[];
}

export interface SocialPlatform {
  id: "facebook" | "tiktok" | "youtube" | "instagram" | "whatsapp" | "telegram";
  name: string;
  status: "configured" | "not_configured";
  officialApiUrl: string;
  authRequiredNotice: string;
  channelName?: string;
}

export interface EditorialWorkflow {
  id: string;
  title: string;
  content: string;
  format: string;
  status: "BROUILLON" | "VÉRIFICATION" | "VALIDATION" | "PUBLIÉ";
  createdAt: string;
  updatedAt: string;
  targetPlatforms: string[];
  author: string;
  validatedBy?: string;
  notes?: string;
}

export interface UserProfile {
  id: string;
  name: string;
  role: "Journaliste" | "Rédacteur en Chef" | "Fact-Checker" | "Citoyen Patriote";
  email: string;
  isBmtStaff: boolean;
}

export type VeilleCountry = "Burkina Faso" | "Mali" | "Niger" | "AES (Alliance des États du Sahel)";

export type VeilleCategory =
  | "Agriculture"
  | "Infrastructures"
  | "Énergie"
  | "Eau"
  | "Santé"
  | "Éducation"
  | "Emploi"
  | "Économie"
  | "Industrie"
  | "Production locale"
  | "Technologie et numérique"
  | "Transports"
  | "Routes et infrastructures"
  | "Autosuffisance alimentaire"
  | "Finances publiques"
  | "Diplomatie"
  | "Coopération internationale"
  | "Défense et sécurité"
  | "Actions sociales"
  | "Administration publique"
  | "Coopération Burkina-Mali-Niger"
  | "Projets et initiatives de l'AES"
  | "Mines & Ressources";

export type VeilleNature =
  | "Fait confirmé"
  | "Annonce officielle"
  | "Projet"
  | "Réalisation en cours"
  | "Réalisation achevée"
  | "Déclaration"
  | "Résultat constaté";

export type VeilleVerificationStatus =
  | "OFFICIELLE"
  | "CONFIRMÉE"
  | "VÉRIFIÉE"
  | "EN ATTENTE DE VÉRIFICATION"
  | "À VALIDER";

export interface VeilleSource {
  name: string;
  level: 1 | 2 | 3 | 4;
  url?: string;
  consultationDate?: string;
}

export interface VeilleItem {
  id: string;
  title: string;
  country: VeilleCountry;
  category: VeilleCategory;
  date: string; // Depuis 2023 jusqu'à présent
  summary: string;
  details: string;
  nature: VeilleNature;
  verificationStatus: VeilleVerificationStatus;
  confirmedElements: string[];
  availableData?: string;
  sources: VeilleSource[];
  imageUrl?: string;
  imageType?: "PHOTO_REELLE_SOURCÉE" | "ILLUSTRATION_IA_SYMBOLIQUE";
  imageCredit?: string;
  formattedPublicationText?: string;
  metrics?: {
    investedAmount?: string;
    jobsCreated?: string;
    beneficiaries?: string;
    completionPercent?: number;
  };
  facebookSyncStatus: "PROGRAMMÉ" | "PUBLIÉ" | "EN_ATTENTE_VALIDATION" | "SUSPENDU";
  publishedAtSlot?: "MATIN (08h)" | "MIDI (13h)" | "SOIR (19h)" | string;
  facebookPostId?: string;
  slotType?: "PUBLICATION_1_BF" | "PUBLICATION_2_AES" | "PUBLICATION_3_SYNTHESE";
  lastVerifiedAt: string;
  lastUpdatedAt: string;
  createdAt: string;
}

export interface VeilleFacebookLog {
  id: string;
  timestamp: string;
  type: "SUCCESS" | "ERROR" | "WARNING" | "INFO";
  message: string;
  itemTitle?: string;
}

export interface VeilleConfig {
  active: boolean;
  autoPublish: boolean;
  slotTimes: {
    morning: string; // ex "08:00"
    midday: string;  // ex "13:00"
    evening: string; // ex "19:00"
  };
  facebook: {
    pageId: string;
    pageName: string;
    pageUrl: string;
    connected: boolean;
    connectedAt?: string;
    tokenMasked?: string;
    logs: VeilleFacebookLog[];
  };
}

export type AlertUrgency = "urgent" | "breaking" | "info" | "event";

export interface BroadcastAlert {
  id: string;
  title: string;
  message: string;
  type: AlertUrgency;
  category: string;
  channels: ("push" | "in_app" | "sms")[];
  smsConfig?: {
    gateway: string;
    recipientGroup: string;
    senderId: string;
    recipientCount: number;
    deliveredCount: number;
    estimatedCostXof: number;
    status: "envoyé" | "en_cours" | "simulé" | "échoué";
  };
  author: string;
  createdAt: string;
  active: boolean;
  viewsCount: number;
  url?: string;
}

export interface AdminStats {
  activeUsersCount: number;
  guestUsersCount: number;
  registeredUsersCount: number;
  recentlyConnectedUsersCount?: number;
  pwaInstallCount: number;
  pwaPromptShownCount?: number;
  notificationsSentCount: number;
  smsBroadcastsCount: number;
  totalBroadcasts: number;
  realAlertsCount?: number;
  suspendedUsersCount?: number;
  adminsCount?: number;
  engineStatus?: string;
  recentActivityCount?: number;
  lastBroadcastAt?: string;
  lastTelemetryPing: string;
  lastSyncAt?: string;
}

export type UserRole = "principal_admin" | "admin" | "moderator" | "user";

export type AdminPermission =
  | "view_dashboard"
  | "view_users"
  | "manage_users"
  | "manage_admins"
  | "send_alerts"
  | "publish_broadcast"
  | "manage_maintenance"
  | "view_audit_logs"
  | "manage_settings";

export interface StoredAppUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  permissions: AdminPermission[];
  status: "active" | "suspended";
  lastLoginAt?: string;
  createdAt: string;
  updatedAt: string;
  isPrincipalAdmin?: boolean;
}

export interface AdminAuditLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  target?: string;
  details: string;
  result: "success" | "failure";
  timestamp: string;
}

export interface GlobalSettings {
  public_access: boolean;
  maintenanceMessage?: string;
  updatedAt: string;
  updatedBy: string;
}

export type RealAlertLevel = "NORMAL" | "IMPORTANT" | "URGENT" | "DERNIERE_MINUTE";
export type AlertVerificationStatus = "verified" | "partially_verified" | "unverified" | "disputed";
export type AlertSourceType = "officielle" | "agence" | "media" | "specialisee" | "autre";

export type VerificationBadgeLabel =
  | "VÉRIFIÉ"
  | "NON CONFIRMÉ"
  | "EN COURS DE VÉRIFICATION"
  | "INFOX OU FAUX";

export interface NewsSyncRunLog {
  timestamp: string;
  trigger: "auto" | "manual" | "startup";
  success: boolean;
  durationMs: number;
  feedsTotal: number;
  feedsSucceeded: number;
  feedsFailed: number;
  itemsFetched: number;
  itemsAdded: number;
  itemsArchived: number;
  errorMessage?: string;
}

export interface NewsSourceErrorEntry {
  timestamp: string;
  sourceId: string;
  sourceName: string;
  error: string;
  consecutiveErrors: number;
}

export interface NewsSourcePublicStatus {
  id: string;
  name: string;
  url: string;
  region: string;
  defaultTopic?: string;
  sourceLevel: 1 | 2 | 3;
  sourceKind: "media" | "agence" | "officielle" | "science_tech";
  enabled: boolean;
  status: "online" | "error" | "inactive" | "disabled" | "idle";
  latencyMs: number;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastError?: string | null;
  itemsFetched: number;
  consecutiveErrors: number;
  consecutiveZeroItems?: number;
  inactiveReason?: string | null;
}

export interface NewsSyncStatus {
  isSyncing: boolean;
  intervalMinutes: number;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  lastSyncStartedAt?: string;
  nextScheduledSyncAt?: string;
  autoRetryScheduledAt?: string | null;
  lastDurationMs: number;
  lastError: string | null;
  lastRunStats: {
    feedsTotal: number;
    feedsSucceeded: number;
    feedsFailed: number;
    feedsInactive?: number;
    itemsFetched: number;
    itemsAdded: number;
    itemsArchived: number;
    failedFeeds: string[];
    inactiveFeeds?: string[];
  };
  syncHistory: NewsSyncRunLog[];
  errorHistory?: NewsSourceErrorEntry[];
}

export interface RealAlertItem {
  id: string; // alert_id
  title: string;
  summary: string;
  category: string;
  country: string;
  level: RealAlertLevel;
  source_name: string;
  source_url: string;
  source_type: AlertSourceType;
  verification_status: AlertVerificationStatus;
  verification_badge?: VerificationBadgeLabel;
  verification_reason?: string;
  corroboration_count?: number;
  corroborating_sources?: { name: string; url: string }[];
  importance: "haute" | "moyenne" | "normale";
  article_url?: string;
  image?: string;
  published_at: string;
  retrieved_at: string;
  archived_at?: string;
  status: "pending" | "published" | "cancelled";
  reminder_needed: boolean;
  reminder_scheduled_for?: string;
  reminder_sent_at?: string;
  sent_count: number;
}

export interface UserAlertRecord {
  id: string;
  user_id: string;
  alert_id: string;
  title: string;
  summary: string;
  level: RealAlertLevel;
  source_name: string;
  source_url: string;
  sent_at: string;
  opened_at?: string;
  reminder_sent_at?: string;
  status: "pending" | "sent" | "opened" | "reminded" | "expired";
}

export interface PushSubscriptionItem {
  id: string;
  user_id: string;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  user_agent?: string;
  created_at: string;
  updated_at: string;
  preferences: {
    important_alerts: boolean;
    breaking_news: boolean;
    news: boolean;
    publications: boolean;
    calls: boolean;
    messages: boolean;
  };
}

export interface DistributionPlatformState {
  platform: "WEB" | "PWA" | "ANDROID" | "GOOGLE_PLAY";
  url: string;
  status: "available" | "unavailable" | "pending";
  version: string;
  updated_at: string;
  package_id?: string;
  notes?: string;
}

export interface DistributionConfig {
  web: DistributionPlatformState;
  pwa: DistributionPlatformState;
  android: DistributionPlatformState;
  google_play: DistributionPlatformState;
}

// ==========================================
// VEENEM NEWS AGGREGATOR MODULE
// ==========================================

export type AggregatedSourceType = "OFFICIEL" | "PRESSE" | "SOURCE_SOCIALE" | "RUMEUR";

export interface AggregatedNewsItem {
  id: string;
  title: string;
  summary: string;
  published_at: string;
  source_name: string;
  source_type: AggregatedSourceType;
  source_url: string;
  reliability_score: number; // 0 - 100
  badge_color: string; // #10B981 | #2563EB | #F59E0B | #EF4444
  badge_label?: string;
  is_daily_top: boolean;
  category?: string;
  topic?: string;
  country?: string;
  region?: string;
  raw_feed_origin?: string;
  ai_analysis_timestamp?: string;
  verification_badge?: VerificationBadgeLabel;
  verification_reason?: string;
  corroboration_count?: number;
  corroborating_sources?: { name: string; url: string }[];
  archived_at?: string;
}

// ==========================================
// QUOTAS, ABONNEMENTS ET NOTATION VEENEM
// ==========================================

export interface UserUsageState {
  userId: string;
  cycleStartedAt: number;
  cycleResetAt: number;
  cycleRemainingMs: number;
  questionsCount: number;
  questionsLimit: number; // 20
  remainingQuestions: number;
  radioSeconds: number;
  radioLimitSeconds: number; // 5400
  remainingRadioSeconds: number;
  isUnlimited: boolean;
  subscription: UserSubscription | null;
  serverTime: number;
  questionsRemaining?: number;
  radioSecondsRemaining?: number;
  resetInFormatted?: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  durationHours: number;
  durationLabel?: string;
  features: string[];
  paymentMethods?: string[];
  isActive?: boolean;
  active?: boolean;
  isPopular?: boolean;
  highlight?: boolean;
  questionsIncluded?: string;
  radioIncluded?: string;
}

export interface UserSubscription {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: string;
  planName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  paymentReference?: string;
  status: "ACTIVE" | "PENDING" | "EXPIRED" | "CANCELLED";
  activatedAt: number;
  expiresAt: number;
  createdAt: string;
  adminNotes?: string;
}

export interface PaymentTransaction {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: string;
  planName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  customerPhone?: string;
  status: "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED" | "PENDING_MERCHANT_CONFIG" | "REFUND_PENDING" | "REFUNDED";
  provider: "ligdicash" | "cinetpay" | "manual_admin" | "unconfigured";
  providerRef?: string;
  providerPaymentUrl?: string;
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
  confirmedAt?: string;
  refundedAt?: string;
  refundReason?: string;
  refundRef?: string;
  failureReason?: string;
}

export interface VeenemRating {
  id: string;
  userId: string;
  userName: string;
  userContact?: string;
  rating: number;
  criteria?: {
    accuracy?: number;
    speed?: number;
    aesCoverage?: number;
    clarity?: number;
    relevance?: number;
  };
  comment: string;
  timestamp?: string;
  createdAt: number | string;
  status: "APPROVED" | "PENDING" | "ARCHIVED";
  adminNotes?: string;
}

export interface VeenemRatingStats {
  ratings: VeenemRating[];
  average: number;
  count: number;
  breakdown: Record<number, number>;
}

// ==========================================
// VEILLE MÉDIATIQUE INTÉGRALE ET PERMANENTE AES
// ==========================================

export type AesMediaCountry = "Burkina Faso" | "Mali" | "Niger" | "Confédération AES";
export type AesMediaSector = "public" | "prive";
export type AesMediaFormat = "tv" | "radio" | "agence" | "institution" | "presse";

export type AesMediaContentCategory =
  | "Journal télévisé"
  | "Édition spéciale"
  | "Communiqué officiel"
  | "Déclaration officielle"
  | "Conférence de presse"
  | "Interview"
  | "Reportage"
  | "Débat & émission"
  | "Économie"
  | "Sécurité"
  | "Diplomatie"
  | "Information militaire officielle"
  | "Social & Culture"
  | "Annonce administrative"
  | "Institution AES"
  | "Science & Technologie"
  | "Archive audiovisuelle";

export type AesVerificationMention =
  | "[OFFICIEL]"
  | "[INFORMATION PUBLIÉE]"
  | "[EN COURS DE VÉRIFICATION]"
  | "[CONFIRMÉ PAR PLUSIEURS SOURCES]"
  | "[INFORMATION CONTRADICTOIRE]";

export interface AesMediaSourceRecord {
  id: string;
  name: string;
  country: AesMediaCountry;
  sector: AesMediaSector;
  format: AesMediaFormat;
  websiteUrl: string;
  feedUrl: string;
  feedType: "wp_rest" | "rss" | "youtube_rss" | "html" | "gnews_rss";
  youtubeChannelUrl?: string;
  streamOrReplayUrl?: string;
  active: boolean;
  status: "operational" | "unavailable" | "suspended";
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  lastHttpStatus?: number;
  latencyMs?: number;
  itemsCollectedCount: number;
  addedBy?: "system" | "auto_discovery" | "admin";
  isRelayFeed?: boolean;
  notes?: string;
}

export interface AesTranscriptAnalysis {
  status: "available" | "metadata_only" | "failed" | "pending";
  method: "captions_track" | "audio_gemini" | "article_fulltext" | "metadata_summary";
  fullTranscript: string;
  isVerbatimTranscript: boolean;
  mainSubject: string;
  faithfulSummary: string;
  notableDeclarations: Array<{
    speaker?: string;
    text: string;
    isVerbatim: boolean;
  }>;
  entities: {
    persons: string[];
    dates: string[];
    places: string[];
    institutions: string[];
  };
  analyzedAt: string;
  modelUsed?: string;
}

export interface AesContradictingVersion {
  sourceName: string;
  sourceUrl: string;
  publishedAt: string;
  claimSummary: string;
  verificationMention: AesVerificationMention;
}

export interface AesMediaItem {
  id: string;
  title: string;
  summary: string;
  rawBody?: string;
  country: AesMediaCountry;
  cityOrRegion?: string;
  sourceId: string;
  sourceName: string;
  sourceSector: AesMediaSector;
  sourceFormat: AesMediaFormat;
  sourceUrl: string;
  mediaUrl?: string;
  audioUrl?: string;
  videoId?: string;
  embedUrl?: string;
  isReplay?: boolean;
  category: AesMediaContentCategory;
  publishedAt: string;
  publishedYear: number;
  collectedAt: string;
  verificationMention: AesVerificationMention;
  verificationReason: string;
  corroboratingSources: Array<{ name: string; url: string; publishedAt?: string }>;
  contradictingVersions?: AesContradictingVersion[];
  isUrgent?: boolean;
  isSpecialEdition?: boolean;
  isOfficialCommunique?: boolean;
  isJournalTelevise?: boolean;
  transcript?: AesTranscriptAnalysis;
  archivedAt?: string;
}

export interface AesMediaSyncRunLog {
  timestamp: string;
  trigger: "auto" | "manual" | "startup";
  durationMs: number;
  sourcesChecked: number;
  sourcesOperational: number;
  sourcesUnavailable: number;
  itemsCollected: number;
  itemsAdded: number;
  itemsArchived: number;
  transcriptionsGenerated: number;
  alertsEmitted: number;
  errors: Array<{ sourceId: string; sourceName: string; error: string }>;
}

export interface AesMediaSyncStatus {
  isSyncing: boolean;
  intervalMinutes: number;
  lastAttemptAt?: string;
  lastSuccessAt?: string;
  nextScheduledSyncAt?: string;
  lastDurationMs: number;
  lastError: string | null;
  syncHistory: AesMediaSyncRunLog[];
}

export interface AesMediaDashboardStats {
  totalSourcesMonitored: number;
  operationalSourcesCount: number;
  unavailableSourcesCount: number;
  suspendedSourcesCount: number;
  totalActiveItems: number;
  totalArchivedItems: number;
  communiquesCount: number;
  jtCount: number;
  specialEditionsCount: number;
  pendingVerificationCount: number;
  contradictoryCount: number;
  transcribedCount: number;
  byCountry: Record<AesMediaCountry, number>;
  bySector: Record<AesMediaSector, number>;
}

export type VideoFormatType =
  | "mp4"
  | "hls"
  | "webm"
  | "youtube"
  | "external_embed"
  | "unknown";

export interface VideoVerificationReport {
  checkedAt: string;
  reachable: boolean;
  httpStatus?: number;
  contentType?: string;
  formatDetected: VideoFormatType;
  corsAllowed: boolean | "not_applicable";
  rangeSupported?: boolean;
  embeddable?: boolean;
  mobileCompatible: boolean;
  latencyMs?: number;
  error?: string;
  warnings?: string[];
}

export interface VideoPlaybackErrorLog {
  id: string;
  videoId: string;
  videoTitle: string;
  streamUrl: string;
  errorMessage: string;
  userAgent?: string;
  deviceType?: string;
  timestamp: string;
}

export interface VideoProgramItem {
  id: string;
  title: string;
  description: string;
  category: string;
  officialSource: string;
  country?: string;
  publishedAt: string;
  duration?: string;
  streamUrl: string;
  fallbackUrl?: string;
  embedUrl?: string;
  videoId?: string;
  thumbnailUrl?: string;
  sourcePageUrl?: string;
  format: VideoFormatType;
  origin: "admin" | "aes_media";
  published: boolean;
  verification?: VideoVerificationReport;
  viewsCount: number;
  createdAt: string;
  updatedAt: string;
}

// ==========================================
// SYSTÈME INTELLIGENT DE MISE À JOUR VEENEM
// ==========================================

export type VeenemUpdateType = "important" | "normal" | "security";

export interface VeenemReleaseIntegrity {
  checkedAt: string;
  verified: boolean;
  filesChecked: string[];
  sha256ManifestHash: string;
  buildMode: "dist" | "vite-dev";
  error?: string;
}

export interface VeenemReleaseRecord {
  id: string;
  version: string;
  previousVersion?: string;
  type: VeenemUpdateType;
  mandatory: boolean;
  title: string;
  summary: string;
  novelties: string[];
  fixes: string[];
  targetRoles: string[];
  targetUserIds: string[];
  targetCountries: string[];
  enabledFeatures: string[];
  integrityCheck: VeenemReleaseIntegrity;
  status: "draft" | "scheduled" | "published" | "rolled_back";
  scheduledFor?: string;
  publishedAt?: string;
  publishedBy?: string;
  rolledBackAt?: string;
  rolledBackBy?: string;
  notifiedUsersCount: number;
  appliedUsersCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface VeenemUserEntitlements {
  userId: string;
  email?: string;
  role: string;
  isAdmin: boolean;
  isPrincipalAdmin: boolean;
  permissions: string[];
  country: string;
  subscriptionPlan?: string | null;
  subscriptionExpiresAt?: number | null;
  isUnlimited: boolean;
  enabledFeatures: string[];
  preservedServices: string[];
}

export interface VeenemClientVersionRecord {
  clientId: string;
  userId?: string;
  email?: string;
  displayName?: string;
  role: string;
  country: string;
  currentVersion: string;
  lastAppliedReleaseId?: string;
  platform: string;
  status: "up_to_date" | "outdated" | "updating" | "failed";
  lastSeenAt: string;
  lastUpdatedAt?: string;
  lastError?: string;
}

export interface VeenemUpdateStatusResponse {
  success: boolean;
  currentRunningVersion: string;
  displayVersion?: string;
  buildId?: string;
  channel?: string;
  releaseDate?: string;
  publishedAt?: string;
  clientVersion: string;
  clientBuildId?: string;
  updateAvailable: boolean;
  updateReason?: "new_version" | "new_build" | "rollback" | "up_to_date";
  isRollbackUpdate?: boolean;
  latestRelease: VeenemReleaseRecord | null;
  entitlements: VeenemUserEntitlements;
  releaseHistory: VeenemReleaseRecord[];
  storeGuidance: {
    isStoreContainerPossible: boolean;
    androidPackageId: string;
    googlePlayUrl?: string;
    pwaUrl: string;
    webUrl: string;
  };
  serverIntegrityVerified: boolean;
  checkedAt: string;
}

// ==========================================
// STUDIO RADIO BMT26, PODCASTS & REPLAYS
// ==========================================

export interface RadioStudioTelemetry {
  sessionId: string | null;
  sessionTitle: string;
  hostName: string;
  startedAt: number | null;
  micActive: boolean;
  hostConnected: boolean;
  streamTransmitting: boolean;
  hlsPlaylistReady: boolean;
  hlsSegmentCount: number;
  progressiveMp3Ready: boolean;
  streamAvailable: boolean;
  recordingActive: boolean;
  recordingId: string | null;
  recordingStatus: string | null;
  bytesReceived: number;
  lastChunkTimestamp: number;
  listenerCount: number;
  hlsUrl: string;
  progressiveUrl: string;
}

export interface RadioResumeEntry {
  recordingId: string;
  positionSeconds: number;
  durationSeconds: number;
  completed: boolean;
  updatedAt: string;
}

export type RadioRecordingStatus =
  | "RECORDING"
  | "PROCESSING"
  | "PUBLISHED"
  | "UNPUBLISHED"
  | "ARCHIVED"
  | "FAILED";

export interface RadioRecordingItem {
  id: string;
  sessionId: string;
  title: string;
  description?: string;
  hostUserId: string;
  hostName: string;
  startedAt: string;
  endedAt?: string;
  durationSeconds: number;
  fileName: string;
  filePath: string;
  fileSizeBytes: number;
  mimeType: string;
  codec?: string;
  status: RadioRecordingStatus;
  downloadAllowed: boolean;
  playsCount: number;
  totalListenSeconds: number;
  verifiedIntegrity: boolean;
  integrityError?: string;
  createdAt: string;
  updatedAt: string;
  audioUrl?: string;
  downloadUrl?: string | null;
  resume?: RadioResumeEntry | null;
  fileExistsOnDisk?: boolean;
}

export interface RadioListenHistoryItem {
  recording: RadioRecordingItem;
  resume: RadioResumeEntry | null;
  lastListenedAt: string;
  totalUserListenSeconds: number;
}

export interface RadioAdminStats {
  concurrentListeners: number;
  totalPlays: number;
  totalListenSeconds: number;
  broadcastsAiredCount: number;
  broadcastsRecordedCount: number;
  liveSessionsActiveCount: number;
  publishedShowsCount: number;
  archivedShowsCount: number;
  unpublishedShowsCount: number;
  failedRecordingsCount: number;
  totalRecordingStorageBytes: number;
}


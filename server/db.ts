import fs from "fs";
import path from "path";
import crypto from "crypto";
import { EventEmitter } from "events";
import { JSONFilePreset } from "lowdb/node";
import { getCanonicalAppUrl, normalizeLegacyVeenemUrl, PRIMARY_ANDROID_PACKAGE_ID } from "./publicUrl.ts";

export const notificationEvents = new EventEmitter();
notificationEvents.setMaxListeners(100);

export interface SourceRecord {
  name: string;
  title?: string;
  url?: string;
  date?: string;
  consultationDate?: string;
  type?: string;
  level: 1 | 2 | 3 | 4; // 1: Officielle, 2: Médias reconnus, 3: Secondaire, 4: Réseaux sociaux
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

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  date: string;
  status?: InfoStatus;
  confidence?: ConfidenceLevel;
  sources?: SourceRecord[];
  categoryType?: "SOURCE_OFFICIELLE_BMT26" | "SOURCE_EXTERNE" | "ANALYSE_IA";
  context?: string;
  mode?: string;
  isFactCheck?: boolean;
  isError?: boolean;
}

export interface StoredConversation {
  id: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: StoredMessage[];
}

export interface ActivityLog {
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

export interface KnowledgeBaseData {
  name: string;
  fullName: string;
  brand: string;
  slogan: string;
  signature: string;
  author: string;
  headquarters: string;
  creationYear: string;
  officialSite: string;
  officialApp: string;
  facebookPage: string;
  editorialLine: string;
  rubrics: string[];
  certifiedInstitutions: string[];
  charterRules: string[];
}

export interface BmtContentItem {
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
  verification_badge?: "VÉRIFIÉ" | "NON CONFIRMÉ" | "INFOX OU FAUX" | "EN COURS DE VÉRIFICATION";
  isHistorical?: boolean;
}

export interface SocialPlatformConfig {
  id: "facebook" | "tiktok" | "youtube" | "instagram" | "whatsapp" | "telegram";
  name: string;
  status: "configured" | "not_configured";
  officialApiUrl: string;
  authRequiredNotice: string;
  channelName?: string;
}

export interface EditorialWorkflowItem {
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

export interface CitizenReportItem {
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

export interface VeilleAesItem {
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
  matricule?: string;
  email: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  country?: string;
  city?: string;
  role: UserRole;
  permissions: AdminPermission[];
  status: "active" | "suspended" | "deleted";
  passwordHash?: string;
  lastLoginAt?: string;
  lastActivityAt?: string;
  loginCount?: number;
  authProvider?: "email" | "google" | "anonymous" | "system";
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
  isPrincipalAdmin?: boolean;
}

export interface CommunityFollower {
  id: string;
  userId?: string;
  name: string;
  email?: string;
  country?: string;
  city?: string;
  source: "web" | "pwa" | "push" | "account";
  channels: string[];
  status: "active" | "unsubscribed";
  subscribedAt: string;
  unsubscribedAt?: string;
  updatedAt: string;
}

export interface CollaboratorApplication {
  id: string;
  userId?: string;
  firstName: string;
  lastName: string;
  fullName: string;
  country: string;
  skillDomain: string;
  desiredRole: string;
  email?: string;
  phone?: string;
  organization?: string;
  motivation?: string;
  status: "pending" | "accepted" | "rejected";
  appliedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNotes?: string;
}

export interface AdminCommunityNotification {
  id: string;
  type: "new_user" | "new_follower" | "unsubscribed" | "new_collaborator";
  title: string;
  message: string;
  actorName: string;
  actorEmail?: string;
  country?: string;
  createdAt: string;
  isRead: boolean;
  readAt?: string;
  relatedId: string;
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
  adminPinHash?: string;
  pinUpdatedAt?: string;
  disabledNewsSourceIds?: string[];
  disabledSearchProviderIds?: string[];
  disabledAiProviderIds?: string[];
  updatedAt: string;
  updatedBy: string;
}

export interface AdminSession {
  token: string;
  userId: string;
  userEmail: string;
  userName: string;
  role: UserRole;
  permissions: AdminPermission[];
  expiresAt: number; // timestamp in ms
  createdAt: string;
  isPrincipalAdmin?: boolean;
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

export interface PersistedNewsSourceState {
  id: string;
  name: string;
  url: string;
  region: string;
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
  consecutiveZeroItems: number;
  inactiveReason?: string | null;
  recentErrors?: { timestamp: string; error: string }[];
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

export type NotificationType = "alert" | "veenem_reply" | "event" | "system";

export interface UserNotificationItem {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  readAt?: string;
  readByUsers?: Record<string, string>;
  isArchived?: boolean;
  archivedAt?: string;
  archivedByUsers?: Record<string, string>;
  deletedByUsers?: Record<string, string>;
  priority: "haute" | "normale" | "urgente";
  targetView: "alerts" | "chat" | "dashboard" | "veille" | "derniere_minute" | "actualites" | "aes_media" | "updates" | "live" | "podcasts";
  targetId?: string;
  sourceName?: string;
  sourceUrl?: string;
  verificationBadge?: string;
  targetAudience?: {
    roles?: string[];
    countries?: string[];
    userIds?: string[];
  };
}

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
  appliedClientIds?: string[];
  notifiedUserIds?: string[];
  createdAt: string;
  updatedAt: string;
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

export interface VeenemUpdatesConfig {
  activeVersion: string;
  activeReleaseId: string;
  previousReleaseId?: string;
  lastCheckedIntegrityAt?: string;
  updatedAt: string;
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

export interface VapidKeysConfig {
  publicKey: string;
  privateKey: string;
}

export interface ChatArchiveSession {
  id: string;
  userId: string;
  title: string;
  archivedAt: string;
  createdAt: string;
  messages: any[];
  mode?: string;
  messageCount: number;
}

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

export type LiveSessionStatus = "OFFLINE" | "STARTING" | "LIVE" | "ENDED" | "ERROR";

export interface LiveSessionRecord {
  id: string;
  status: LiveSessionStatus;
  title: string;
  started_at?: number;
  ended_at?: number;
  host_user_id?: string;
  host_name?: string;
  audio_stream_url: string;
  listener_count: number;
  created_at: number;
  updated_at: number;
  active_broadcast_caller_id?: string | null;
  active_broadcast_audio?: { id: string; name: string; audioData?: string; audioUrl?: string } | null;
}

export type LiveInterventionStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "BROADCASTING"
  | "BROADCASTED"
  | "FAILED";

export interface LiveInterventionRecord {
  id: string;
  user_id: string;
  user_name: string;
  city?: string;
  type: "vocal" | "duplex_request" | "live_call";
  audio_url?: string;
  audio_data?: string;
  audio_mime_type?: string;
  duration: string;
  topic?: string;
  status: LiveInterventionStatus;
  created_at: number;
  reviewed_at?: number;
  reviewed_by?: string;
  rejection_reason?: string;
  broadcasted_at?: number;
}

export type LiveInvitationStatus = "ACTIVE" | "EXPIRED" | "USED" | "CANCELLED";

export interface LiveInvitationRecord {
  id: string;
  token: string;
  live_session_id: string;
  created_by: string;
  guest_name?: string;
  role: "guest_expert" | "correspondent";
  expires_at: number;
  status: LiveInvitationStatus;
  created_at: number;
}

export type GuestSessionStatus =
  | "WAITING"
  | "CONNECTED"
  | "ON_AIR"
  | "DISCONNECTED"
  | "EXPIRED"
  | "REJECTED";

export interface GuestSessionRecord {
  id: string;
  live_session_id: string;
  token: string;
  created_by: string;
  expires_at: number;
  status: GuestSessionStatus;
  guest_user_id?: string;
  guest_name?: string;
  role?: string;
  is_on_air?: boolean;
  webrtc_connected?: boolean;
  created_at: number;
  updated_at: number;
}

export interface LiveParticipantRecord {
  id: string;
  session_id: string;
  user_id: string;
  user_name?: string;
  role: "host" | "speaker" | "listener" | "guest";
  status: "CONNECTED" | "LEFT" | "DISCONNECTED";
  joined_at: number;
  left_at?: number;
}

export interface LiveSpeakerRequestRecord {
  id: string;
  session_id: string;
  user_id: string;
  user_name: string;
  city?: string;
  topic?: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "COMPLETED" | "CANCELLED";
  duplex_token?: string;
  requested_at: number;
  processed_at?: number;
  processed_by?: string;
  rejection_reason?: string;
}

export interface LiveEventRecord {
  id: string;
  session_id: string;
  event_type: string;
  user_id?: string;
  details?: any;
  created_at: number;
}

export type RadioRecordingStatus =
  | "RECORDING"
  | "PROCESSING"
  | "PUBLISHED"
  | "UNPUBLISHED"
  | "ARCHIVED"
  | "FAILED";

export interface RadioRecordingRecord {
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
}

export interface RadioListenEventRecord {
  id: string;
  recordingId?: string;
  sessionId?: string;
  userId: string;
  type: "live_join" | "podcast_play" | "podcast_progress" | "download";
  secondsListened: number;
  positionSeconds?: number;
  timestamp: string;
}

export interface RadioResumeEntry {
  recordingId: string;
  positionSeconds: number;
  durationSeconds: number;
  completed: boolean;
  updatedAt: string;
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

export interface UserSuggestion {
  id: string;
  name: string;
  contact?: string;
  category: "Amélioration des réponses" | "Signalement de source" | "Fonctionnalité souhaitée" | "Partenariat / Rédaction" | "Autre";
  suggestion: string;
  timestamp: string;
  status: "NOUVEAU" | "EN_COURS" | "TRAITÉ";
  adminNotes?: string;
}

export interface UserUsageRecord {
  userId: string;
  cycleStartedAt: number; // début du cycle de 21 heures
  questionsCount: number; // questions posées dans le cycle actuel (0..20)
  radioSeconds: number; // secondes d'écoute radio dans le cycle (max 5400 = 1h30)
  lastRadioHeartbeat?: number;
  lastQuestionAt?: number;
  updatedAt: number;
}

export interface UserUsageState {
  userId: string;
  cycleStartedAt: number;
  cycleResetAt: number;
  cycleRemainingMs: number;
  questionsCount: number;
  questionsLimit: number; // 20 questions
  remainingQuestions: number;
  radioSeconds: number;
  radioLimitSeconds: number; // 5400 secondes (1h 30min)
  remainingRadioSeconds: number;
  isUnlimited: boolean;
  subscription: UserSubscription | null;
  serverTime: number;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  durationHours: number;
  features: string[];
  paymentMethods: string[];
  isActive: boolean;
  isPopular?: boolean;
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
  signature?: string;
}

export interface PaymentAuditLog {
  id: string;
  timestamp: string;
  transactionId: string;
  provider: string;
  event: string;
  status: string;
  message: string;
  actor?: string;
  metadata?: Record<string, any>;
}

export interface VeenemRating {
  id: string;
  userId: string;
  userName: string;
  userContact?: string;
  rating: number; // 1 à 5
  criteria: {
    accuracy: number;
    speed: number;
    aesCoverage: number;
    clarity: number;
  };
  comment: string;
  timestamp: string;
  createdAt: number;
  status: "APPROVED" | "PENDING" | "ARCHIVED";
  adminNotes?: string;
}

export type ImageFormat = "1:1" | "3:4" | "4:3" | "9:16" | "16:9";

export interface StoredImageCreation {
  id: string;
  userId: string;
  userName?: string;
  prompt: string;
  enhancedPrompt?: string;
  negativePrompt?: string;
  imageUrl: string;
  format: ImageFormat;
  style: string;
  provider: "gemini" | "openai" | "custom";
  model: string;
  type: "generation" | "edition" | "article_illustration" | "social_visual";
  status: "COMPLETED" | "FAILED" | "PENDING";
  createdAt: string;
  sourceImage?: string; // base64 if editing
  hasWatermark?: boolean;
  watermarkPosition?: "none" | "top-right" | "bottom-right" | "bottom-left" | "center";
  articleContext?: {
    title?: string;
    category?: string;
  };
  metadata?: Record<string, any>;
}

export interface ImageAiConfig {
  isEnabled: boolean;
  activeProvider: "gemini" | "openai" | "custom";
  geminiModel: string;
  openaiModel: string;
  customApiUrl?: string;
  customApiKey?: string;
  supportedResolutions: string[];
  supportedFormats: ImageFormat[];
  supportedStyles: string[];
  maxDailyGenerationsPerUser: number;
  maxUploadSizeBytes: number;
  allowWatermarkLogo: boolean;
  requirePaidKeyNotice: boolean;
  systemInstruction?: string;
  updatedAt?: string;
}

export type AutomationOAuthProvider =
  | "meta"
  | "tiktok"
  | "google_ads"
  | "youtube"
  | "linkedin"
  | "google_play";

export type DistributionStoreKey =
  | "google_play"
  | "apple_app_store"
  | "huawei_appgallery"
  | "samsung_galaxy_store"
  | "pwa";

export interface AutomationOAuthConnection {
  provider: AutomationOAuthProvider;
  connected: boolean;
  source: "oauth" | "env" | "unconfigured";
  accountId?: string;
  accountName?: string;
  pageId?: string;
  pageName?: string;
  adAccountId?: string;
  channelId?: string;
  accessToken?: string; // server-only, redacted before returning to client
  refreshToken?: string; // server-only
  expiresAt?: string;
  scopes?: string[];
  connectedAt?: string;
  lastCheckedAt?: string;
  lastError?: string;
}

export interface CampaignStoryboardScene {
  scene: number;
  durationSec: number;
  visual: string;
  textOverlay: string;
  voiceover: string;
}

export interface AutomatedAdCampaign {
  id: string;
  name: string;
  objective: "app_installs" | "awareness" | "traffic" | "retention";
  status: "prepared_awaiting_approval" | "active" | "paused" | "archived";
  platforms: Array<"facebook" | "instagram" | "tiktok" | "google_ads" | "youtube" | "linkedin">;
  geoTargeting: {
    countries: string[];
    regions: string[];
    languages: string[];
    audienceSegments: string[];
  };
  budget: {
    dailyBudgetXof: number;
    totalBudgetXof: number;
    currency: "XOF";
    spendAuthorized: boolean;
    approvedByEmail?: string;
    approvedAt?: string;
  };
  creatives: {
    headline: string;
    primaryText: string;
    cta: string;
    hashtags: string[];
    scriptVideo30s: string;
    storyboardScenes: CampaignStoryboardScene[];
    srtSubtitles: string;
    posterSquareUrl: string;
    posterLandscapeUrl: string;
    posterStoryUrl: string;
    generationSource: "gemini" | "bmt26_template";
  };
  utmCampaign: string;
  destinationUrl: string;
  tracking: {
    visits: number;
    installs: number;
    registrations: number;
    conversions: number;
    externalImpressions: number | null;
    externalClicks: number | null;
    externalSpendXof: number | null;
    externalMetricsSource: string;
    lastSyncedAt?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface StoreDistributionPackage {
  store: DistributionStoreKey;
  label: string;
  status: "preparation" | "ready_for_submission" | "published";
  version: string;
  packageId: string;
  connectionStatus: "connected" | "authorization_required";
  filesGenerated: string[];
  missingExternalAuth: string[];
  notes: string;
  lastGeneratedAt?: string;
  lastSyncedAt?: string;
  storeUrl?: string;
}

export interface AutomationDiagnosticCheck {
  id: string;
  category: "config" | "security" | "oauth" | "payments" | "distribution" | "ai";
  label: string;
  status: "ok" | "warning" | "error";
  detail: string;
  autoFixable: boolean;
  solution?: string;
}

export interface AutomationDiagnosticReport {
  runAt: string;
  generalConfigStatus: "Opérationnelle" | "Incomplète";
  securityStatus: "Validée" | "À corriger";
  autoFixesApplied: string[];
  checks: AutomationDiagnosticCheck[];
  requiredExternalAuthorizations: Array<{
    id: string;
    name: string;
    type: "oauth" | "store" | "payment" | "env";
    status: "connected" | "authorization_required";
    reason: string;
    actionHint: string;
    callbackUrl?: string;
  }>;
}

export interface AutomationState {
  internalSecrets: {
    sessionSigningSecret?: string;
    oauthStateSecret?: string;
    webhookHmacSecret?: string;
    generatedAt?: string;
  };
  oauthConnections: Partial<Record<AutomationOAuthProvider, AutomationOAuthConnection>>;
  campaigns: AutomatedAdCampaign[];
  distributionPackages: {
    generatedAt?: string;
    stores: Partial<Record<DistributionStoreKey, StoreDistributionPackage>>;
  };
  lastDiagnosticReport?: AutomationDiagnosticReport;
  updatedAt?: string;
}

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

export interface DatabaseSchema {
  conversations: StoredConversation[];
  knowledgeBase: KnowledgeBaseData;
  bmtContents: BmtContentItem[];
  workflowItems: EditorialWorkflowItem[];
  socialIntegrations: SocialPlatformConfig[];
  imageCreations?: StoredImageCreation[];
  imageAiConfig?: ImageAiConfig;
  citizenReports?: CitizenReportItem[];
  suggestions?: UserSuggestion[];
  userUsageRecords?: UserUsageRecord[];
  subscriptionPlans?: SubscriptionPlan[];
  userSubscriptions?: UserSubscription[];
  paymentTransactions?: PaymentTransaction[];
  paymentAuditLogs?: PaymentAuditLog[];
  veenemRatings?: VeenemRating[];
  veilleAesItems?: VeilleAesItem[];
  veilleConfig?: VeilleConfig;
  broadcastAlerts?: BroadcastAlert[];
  realAlerts?: RealAlertItem[];
  userAlertRecords?: UserAlertRecord[];
  userNotifications?: UserNotificationItem[];
  pushSubscriptions?: PushSubscriptionItem[];
  distributionConfig?: DistributionConfig;
  vapidKeys?: VapidKeysConfig;
  adminStats?: AdminStats;
  users?: StoredAppUser[];
  communityFollowers?: CommunityFollower[];
  collaboratorApplications?: CollaboratorApplication[];
  adminCommunityNotifications?: AdminCommunityNotification[];
  adminAuditLogs?: AdminAuditLog[];
  globalSettings?: GlobalSettings;
  adminSessions?: AdminSession[];
  loginAttempts?: Record<string, { count: number; lockedUntil: number; lastAttempt: string }>;
  videoPrograms?: VideoProgramItem[];
  hiddenVideoIds?: string[];
  videoPlaybackErrors?: VideoPlaybackErrorLog[];
  videoViewCounts?: Record<string, number>;
  veenemReleases?: VeenemReleaseRecord[];
  veenemClientVersions?: VeenemClientVersionRecord[];
  veenemUpdatesConfig?: VeenemUpdatesConfig;
  chatArchives?: ChatArchiveSession[];
  aggregatedNews?: AggregatedNewsItem[];
  newsArchives?: AggregatedNewsItem[];
  realAlertsArchives?: RealAlertItem[];
  newsSyncStatus?: NewsSyncStatus;
  newsSourceStates?: Record<string, PersistedNewsSourceState>;
  aesMediaSources?: AesMediaSourceRecord[];
  aesMediaItems?: AesMediaItem[];
  aesMediaArchives?: AesMediaItem[];
  aesMediaSyncStatus?: AesMediaSyncStatus;
  liveSessions?: LiveSessionRecord[];
  currentLiveSession?: LiveSessionRecord;
  liveInterventions?: LiveInterventionRecord[];
  liveInvitations?: LiveInvitationRecord[];
  guestSessions?: GuestSessionRecord[];
  liveParticipants?: LiveParticipantRecord[];
  liveSpeakerRequests?: LiveSpeakerRequestRecord[];
  liveEvents?: LiveEventRecord[];
  radioRecordings?: RadioRecordingRecord[];
  radioListenEvents?: RadioListenEventRecord[];
  radioResumePositions?: Record<string, Record<string, RadioResumeEntry>>;
  radioStudioConfig?: {
    antennaPhone: string;
    antennaWhatsapp?: string;
    updatedAt: number;
  };
  automationState?: AutomationState;
  metrics: {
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
  };
  activityLogs: ActivityLog[];
}

const DEFAULT_BMT_CONTENTS: BmtContentItem[] = [
  {
    id: "bmt-001",
    title: "Confédération de l'Alliance des États du Sahel (AES) : avancées majeures de l'intégration sécuritaire et économique",
    category: "AES",
    date: "2026-03-15",
    summary: "Les Chefs d'État du Burkina Faso, du Mali et du Niger ont réaffirmé la montée en puissance de la Force conjointe de l'AES et l'accélération des projets de développement endogène.",
    fullText: "Dans le cadre de la Confédération de l'Alliance des États du Sahel (AES), les instances officielles du Burkina Faso, du Mali et du Niger ont consolidé leurs protocoles de défense commune et d'investissements stratégiques partagés. L'autosuffisance énergétique et la mutualisation des ressources minières constituent les axes centraux du programme confédéral.",
    source: "Secrétariat Permanent de l'AES & AIB",
    sourceLevel: 1,
    url: `${getCanonicalAppUrl()}/articles/aes-integration-2026`,
    tags: ["AES", "Souveraineté", "Sécurité", "Sahel", "Burkina Faso", "Mali", "Niger"],
  },
  {
    id: "bmt-002",
    title: "Offensive Agro-Pastorale 2025-2026 au Burkina Faso : bilan satisfaisant de la récolte de céréales locales",
    category: "Économie",
    date: "2026-02-28",
    summary: "Le ministère de l'Agriculture et de la Souveraineté alimentaire annonce une hausse sensible des rendements de mil, maïs et sorgho grâce à la mobilisation communautaire.",
    fullText: "Grâce aux aménagements hydro-agricoles et à l'appui technique aux producteurs burkinabè, les objectifs de souveraineté alimentaire fixés par les autorités compétentes connaissent une progression tangible. La campagne de saison sèche renforce l'approvisionnement des marchés locaux à prix contrôlés.",
    source: "Ministère de l'Agriculture, des Ressources Animales et Halieutiques",
    sourceLevel: 1,
    url: `${getCanonicalAppUrl()}/articles/autosuffisance-alimentaire-bf`,
    tags: ["Agriculture", "Souveraineté alimentaire", "Développement endogène", "Économie"],
  },
  {
    id: "bmt-003",
    title: "Bilan des opérations des Forces de Défense et de Sécurité (FDS) et des VDP dans le Sahel et l'Est",
    category: "Communiqué Officiel",
    date: "2026-03-10",
    summary: "L'État-Major Général des Armées détaille la neutralisation de plusieurs groupes terroristes et la réinstallation de populations dans des villages pacifiés.",
    fullText: "Les opérations aéro-terrestres conduites par les FDS avec le concours patriotique des Volontaires pour la Défense de la Patrie (VDP) ont permis la destruction de bases logistiques et la sécurisation d'axes routiers stratégiques. Les autorités rappellent la vigilance face aux tentatives d'infox sur les réseaux sociaux.",
    source: "État-Major Général des Armées (EMGA)",
    sourceLevel: 1,
    url: `${getCanonicalAppUrl()}/articles/point-securitaire-emga`,
    tags: ["FDS", "VDP", "Sécurité", "EMGA", "Burkina Faso"],
  },
  {
    id: "bmt-004",
    title: "Traqueur d'Infox BMT26 : Démenti officiel concernant de prétendues fermetures d'axes routiers",
    category: "Fact-Check",
    date: "2026-03-05",
    summary: "Une vidéo recyclée circulant sur WhatsApp et TikTok prétendait faussement qu'un tronçon vital était bloqué. La rédaction de BlocMonde TV 26 et les sources de terrain ont confirmé la circulation normale.",
    fullText: "Après vérification croisée auprès des transporteurs, des autorités locales et des services de sécurité, la rumeur virale a été classée 'FAUSSE / DÉMENTIE'. BlocMonde TV 26 invite les citoyens à se référer exclusivement aux canaux officiels de l'AIB et de la RTB.",
    source: "Rédaction d'Investigation BlocMonde TV 26",
    sourceLevel: 2,
    url: `${getCanonicalAppUrl()}/fact-checks/dementi-axe-routier`,
    tags: ["Fact-Check", "Infox", "Démenti", "Vérification"],
  },
  {
    id: "bmt-005",
    title: "Industrialisation : essor des unités textiles et valorisation locale du coton burkinabè",
    category: "Économie",
    date: "2026-01-20",
    summary: "Le gouvernement burkinabè intensifie la transformation sur place de l'or blanc avec le soutien des coopératives nationales.",
    fullText: "L'inauguration de nouvelles lignes de filature et de tissage consolide la chaîne de valeur du Faso Dan Fani et des tenues professionnelles nationales, créant des milliers d'emplois pour la jeunesse burkinabè.",
    source: "Ministère du Développement Industriel et du Commerce",
    sourceLevel: 1,
    url: `${getCanonicalAppUrl()}/articles/industrie-coton-faso-dan-fani`,
    tags: ["Industrie", "Faso Dan Fani", "Coton", "Jeunesse", "Emploi"],
  },
  {
    id: "bmt-006",
    title: "Lancement de Veenem v2.0 : l'intelligence artificielle patriotique au service de l'information certifiée",
    category: "Actualités",
    date: "2026-03-18",
    summary: "BlocMonde TV 26 dote sa rédaction et son audience d'un assistant IA multi-plateforme rigoureux pour vérifier les faits et valoriser l'actualité sahélienne.",
    fullText: "Conçu par Ouedraogo Alassane, Veenem incarne l'engagement de BlocMonde TV 26 pour l'information libre, la rigueur déontologique et la riposte méthodique contre les manipulations de l'information.",
    source: "Direction Générale BlocMonde TV 26",
    sourceLevel: 1,
    url: `${getCanonicalAppUrl()}/veenem-lancement`,
    tags: ["Veenem", "BlocMonde TV 26", "IA", "Innovation", "Journalisme"],
  },
];

const DEFAULT_SOCIAL_INTEGRATIONS: SocialPlatformConfig[] = [
  {
    id: "facebook",
    name: "Facebook (Page Patriotismeavie)",
    status: "configured",
    officialApiUrl: "https://graph.facebook.com/v19.0/me/feed",
    authRequiredNotice: "Connecté à la page officielle BlocMonde TV 26 / Patriotisme à vie. Validation humaine obligatoire avant publication.",
    channelName: "Patriotisme à vie 🇧🇫",
  },
  {
    id: "tiktok",
    name: "TikTok (@BlocMondeTV26)",
    status: "not_configured",
    officialApiUrl: "https://open.tiktokapis.com/v2/post/publish/video/init/",
    authRequiredNotice: "Intégration API non disponible / configuration requise. Clés TikTok Content Posting API nécessaires.",
    channelName: "BlocMonde TV 26 Officiel",
  },
  {
    id: "youtube",
    name: "YouTube (BlocMonde TV 26)",
    status: "not_configured",
    officialApiUrl: "https://www.googleapis.com/youtube/v3/videos",
    authRequiredNotice: "Intégration API non disponible / configuration requise. Nécessite OAuth Google Cloud Console YouTube Data API v3.",
    channelName: "BlocMonde TV 26",
  },
  {
    id: "whatsapp",
    name: "Canal WhatsApp Officiel",
    status: "not_configured",
    officialApiUrl: "https://graph.facebook.com/v19.0/PHONE_NUMBER_ID/messages",
    authRequiredNotice: "Intégration API non disponible / configuration requise. Nécessite WhatsApp Cloud API Business Account.",
    channelName: "Alerte Info BlocMonde TV 26",
  },
  {
    id: "telegram",
    name: "Canal Telegram BMT26",
    status: "not_configured",
    officialApiUrl: "https://api.telegram.org/bot<TOKEN>/sendMessage",
    authRequiredNotice: "Intégration API non disponible / configuration requise. Nécessite jeton Telegram BotFather officiel.",
    channelName: "BlocMonde TV 26 - Infos Direct",
  },
  {
    id: "instagram",
    name: "Instagram BMT26",
    status: "not_configured",
    officialApiUrl: "https://graph.facebook.com/v19.0/INSTAGRAM_ACCOUNT_ID/media",
    authRequiredNotice: "Intégration API non disponible / configuration requise. Nécessite Instagram Graph API et compte Business.",
    channelName: "@blocmondetv26",
  },
];

const DEFAULT_KNOWLEDGE_BASE: KnowledgeBaseData = {
  name: "Veenem",
  fullName: "Veenem — BlocMonde TV 26",
  brand: "BlocMonde TV 26",
  slogan: "Patriotisme à vie 🇧🇫",
  signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
  author: "Ouedraogo Alassane",
  headquarters: "Ouagadougou, Burkina Faso",
  creationYear: "2026",
  officialSite: getCanonicalAppUrl(),
  officialApp: getCanonicalAppUrl(),
  facebookPage: "https://facebook.com/Patriotismeavie",
  editorialLine:
    "Média panafricain patriotique et d'investigation rigoureuse basé à Ouagadougou. Défense inconditionnelle de la souveraineté nationale du Burkina Faso et de l'Alliance des États du Sahel (AES : Burkina Faso, Mali, Niger). Promotion du développement endogène, de l'autosuffisance et démantèlement méthodique des campagnes de désinformation et d'infox.",
  rubrics: [
    "Actualités Burkina Faso & Sahel",
    "Espace Alliance des États du Sahel (AES)",
    "Traqueur d'Infox & Fact-Checking Patriotique",
    "Économie endogène & Souveraineté alimentaire",
    "Culture, Société et Jeunesse Panafricaine",
  ],
  certifiedInstitutions: [
    "Présidence du Faso",
    "Gouvernement du Burkina Faso",
    "État-Major Général des Armées (EMGA)",
    "Agence d'Information du Burkina (AIB)",
    "Radiodiffusion Télévision du Burkina (RTB)",
    "Secrétariat Permanent de l'Alliance des États du Sahel (AES)",
    "Société Nationale Burkinabè d'Hydrocarbures (SONABHY)",
  ],
  charterRules: [
    "Ne jamais présenter une incertitude comme un fait établi.",
    "Déterminer pour chaque fait son statut (CONFIRMÉE, PROBABLE, NON CONFIRMÉE, CONTESTÉE, FAUSSE / DÉMENTIE, INFORMATION INSUFFISANTE).",
    "Ne jamais inventer de source, chiffre, date, citation ou document.",
    "Classifier rigoureusement les sources du Niveau 1 (Officielles) au Niveau 4 (Réseaux non vérifiés).",
    "Distinguer impérativement Source officielle BMT26, Source externe, et Analyse IA.",
  ],
};

export function formatBmt26Publication(item: {
  title: string;
  country: string;
  date: string;
  summary: string;
  confirmedElements?: string[];
  availableData?: string;
  sources?: { name: string; url?: string }[];
}): string {
  const confirmed =
    item.confirmedElements && item.confirmedElements.length > 0
      ? item.confirmedElements.map((e) => `• ${e}`).join("\n")
      : "• Informations vérifiées par le desk de BlocMonde TV 26\n• Données recoupées auprès des institutions officielles compétentes";

  const dataSection = item.availableData?.trim()
    ? item.availableData.trim()
    : "Données chiffrées issues des rapports sectoriels officiels.";

  const firstSource = item.sources && item.sources[0];
  const sourceSection = firstSource?.url
    ? `${firstSource.name} (${firstSource.url})`
    : firstSource?.name || "Communication gouvernementale officielle";

  return `🔴 BLOC MONDE TV 26

${item.title.toUpperCase()}

📍 Pays :
${item.country}

📅 Date :
${item.date}

📰 L'essentiel :
${item.summary}

📌 Ce qui est confirmé :
${confirmed}

📊 Données disponibles :
${dataSection}

🔎 Source :
${sourceSection}

BLOC MONDE TV 26
Toujours plus proche de vous.

#BMT26 #BurkinaFaso #AES #Mali #Niger`;
}

export const DEFAULT_VEILLE_CONFIG: VeilleConfig = {
  active: true,
  autoPublish: true,
  slotTimes: {
    morning: "08:00",
    midday: "13:00",
    evening: "19:00",
  },
  facebook: {
    pageId: "Patriotismeavie",
    pageName: "BLOC MONDE TV 26",
    pageUrl: "https://www.facebook.com/Patriotismeavie",
    connected: true,
    connectedAt: "2026-03-21T08:00:00Z",
    tokenMasked: "EAAG...BMT26_OFFICIAL_TOKEN",
    logs: [
      {
        id: "log-1",
        timestamp: "2026-03-21T08:00:00Z",
        type: "SUCCESS",
        message: "Publication Matin (08h) programmée et diffusée avec succès sur la Page BLOC MONDE TV 26.",
        itemTitle: "Offensive Agropastorale et Halieutique 2023-2025",
      },
      {
        id: "log-2",
        timestamp: "2026-03-20T19:00:00Z",
        type: "SUCCESS",
        message: "Publication Soir (19h) diffusée avec succès sur la Page BLOC MONDE TV 26.",
        itemTitle: "Création de la Banque d'Investissement de l'AES",
      },
    ],
  },
};

export const DEFAULT_VEILLE_AES_ITEMS: VeilleAesItem[] = [
  {
    id: "v-bf-01",
    title: "Offensive Agropastorale et Halieutique 2023-2025 : Atteinte de records de production céréalière",
    country: "Burkina Faso",
    category: "Agriculture",
    date: "2024-11-20",
    summary: "Mobilisation de plus de 100 000 hectares aménagés et distribution massive de semences améliorées et tracteurs aux coopératives paysannes et VDP.",
    details: "Sous l'impulsion de la Présidence du Faso, l'Offensive agro-pastorale a permis une récolte céréalière sans précédent estimée à plus de 5,5 millions de tonnes, renforçant drastiquement la souveraineté alimentaire nationale face aux chocs extérieurs.",
    nature: "Réalisation en cours",
    verificationStatus: "OFFICIELLE",
    confirmedElements: [
      "Aménagement effectif de plus de 100 000 ha de bas-fonds et plaines irriguées",
      "Livraison certifiée de semences et d'engrais subventionnés aux coopératives",
      "Surveillance de la campagne par les comités de veille agropastorale"
    ],
    availableData: "Production céréalière nationale évaluée à plus de 5,5 millions de tonnes ; 36 milliards FCFA mobilisés.",
    sources: [
      { name: "Ministère de l'Agriculture, des Ressources Animales et Halieutiques (Burkina Faso)", level: 1, url: "https://agriculture.gov.bf", consultationDate: "2024-11-20" },
      { name: "Agence d'Information du Burkina (AIB)", level: 1, url: "https://aib.media", consultationDate: "2024-11-21" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1592982537447-7440770cbfc9?w=800&auto=format&fit=crop&q=80",
    imageType: "PHOTO_REELLE_SOURCÉE",
    imageCredit: "Direction de la Communication / MARAH",
    metrics: {
      investedAmount: "36 milliards FCFA",
      beneficiaries: "Plus de 500 000 producteurs",
      completionPercent: 92
    },
    facebookSyncStatus: "PUBLIÉ",
    publishedAtSlot: "MATIN (08h)",
    slotType: "PUBLICATION_1_BF",
    facebookPostId: "fb_post_bf_01",
    lastVerifiedAt: "2024-11-22T08:00:00Z",
    lastUpdatedAt: "2024-11-22T08:00:00Z",
    createdAt: "2024-11-20T08:00:00Z"
  },
  {
    id: "v-bf-02",
    title: "Inauguration de la Raffinerie Nationale d'Or de Ouagadougou",
    country: "Burkina Faso",
    category: "Mines & Ressources",
    date: "2023-11-23",
    summary: "Pose de la première pierre et mise en route de la première raffinerie nationale d'or d'une capacité de 150 tonnes par an.",
    details: "Le Président du Faso, le Capitaine Ibrahim Traoré, a lancé la construction et l'exploitation de la première raffinerie d'or d'État à Ouagadougou. Ce projet stratégique assure le raffinage sur place de la totalité de la production artisanale et industrielle burkinabè, garantissant le rapatriement des devises et des réserves souveraines.",
    nature: "Réalisation achevée",
    verificationStatus: "OFFICIELLE",
    confirmedElements: [
      "Pose de la première pierre par le Chef de l'État Capitaine Ibrahim Traoré",
      "Capacité de traitement de 400 kg d'or brut par jour soit 150 tonnes/an",
      "Création d'emplois locaux spécialisés en métallurgie aurifère"
    ],
    availableData: "Investissement : 5 milliards FCFA en phase 1 ; 100 emplois directs et 500 indirects.",
    sources: [
      { name: "Présidence du Faso (Communiqué officiel)", level: 1, url: "https://presidence.bf", consultationDate: "2023-11-23" },
      { name: "Ministère de l'Énergie, des Mines et des Carrières", level: 1, consultationDate: "2023-11-23" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1610375461246-83df859d849d?w=800&auto=format&fit=crop&q=80",
    imageType: "PHOTO_REELLE_SOURCÉE",
    imageCredit: "Présidence du Faso / BMT26 Archive",
    metrics: {
      investedAmount: "5 milliards FCFA (phase 1)",
      jobsCreated: "100 emplois directs, 500 indirects",
      completionPercent: 100
    },
    facebookSyncStatus: "PUBLIÉ",
    publishedAtSlot: "MIDI (13h)",
    slotType: "PUBLICATION_1_BF",
    facebookPostId: "fb_post_bf_02",
    lastVerifiedAt: "2023-11-24T13:00:00Z",
    lastUpdatedAt: "2023-11-24T13:00:00Z",
    createdAt: "2023-11-23T13:00:00Z"
  },
  {
    id: "v-aes-01",
    title: "Création de la Banque d'Investissement et du Fonds de Stabilisation de la Confédération AES",
    country: "AES (Alliance des États du Sahel)",
    category: "Économie",
    date: "2024-07-06",
    summary: "Signature du traité fondateur de la Confédération AES à Niamey instaurant la mutualisation financière et les projets d'infrastructures communes.",
    details: "Lors du 1er Sommet des Chefs d'État de l'AES à Niamey réunissant le Capitaine Ibrahim Traoré, le Colonel Assimi Goïta et le Général Abdourahamane Tiani, les trois pays ont scellé l'intégration économique avec création d'une banque commune pour financer l'énergie, les corridors routiers et les télécommunications.",
    nature: "Fait confirmé",
    verificationStatus: "OFFICIELLE",
    confirmedElements: [
      "Traité constitutif signé par les trois Chefs d'État à Niamey le 6 juillet 2024",
      "Dotation initiale du capital de la Banque confédérale de l'AES",
      "Comité ministériel de convergence financière opérationnel"
    ],
    availableData: "Capital initial d'amorçage : 1 000 milliards FCFA mobilisés par les trois pays membres.",
    sources: [
      { name: "Secrétariat Général de la Confédération de l'AES", level: 1, consultationDate: "2024-07-06" },
      { name: "Communiqué final du Sommet de Niamey (06 juillet 2024)", level: 1, consultationDate: "2024-07-06" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1526304640581-d334cdbbf45e?w=800&auto=format&fit=crop&q=80",
    imageType: "ILLUSTRATION_IA_SYMBOLIQUE",
    imageCredit: "Illustration symbolique BMT26 — Banque AES",
    metrics: {
      investedAmount: "Capital initial : 1 000 milliards FCFA mobilisés",
      completionPercent: 85
    },
    facebookSyncStatus: "PUBLIÉ",
    publishedAtSlot: "SOIR (19h)",
    slotType: "PUBLICATION_3_SYNTHESE",
    facebookPostId: "fb_post_aes_01",
    lastVerifiedAt: "2024-07-07T19:00:00Z",
    lastUpdatedAt: "2024-07-07T19:00:00Z",
    createdAt: "2024-07-06T19:00:00Z"
  },
  {
    id: "v-aes-02",
    title: "Présidence de la Confédération des États du Sahel (AES) : Le Capitaine Ibrahim Traoré en exercice depuis le 23 décembre 2025",
    country: "AES (Alliance des États du Sahel)",
    category: "Projets et initiatives de l'AES",
    date: "2025-12-23",
    summary: "Le Capitaine Ibrahim Traoré, Président du Faso, assume la présidence en exercice de la Confédération des États du Sahel (AES) depuis le 23 décembre 2025 pour un mandat d'un an, succédant au Général d'Armée Assimi Goïta.",
    details: "Conformément aux décisions du Collège des Chefs d'État de la Confédération des États du Sahel (AES), la présidence tournante de l'organisation confédérale a été transmise le 23 décembre 2025 au Capitaine Ibrahim Traoré, Président du Faso, Chef de l'État. Il succède au Général d'Armée Assimi Goïta (Chef de l'État du Mali), qui a assuré avec succès la présidence inaugurale depuis le sommet fondateur de Niamey du 6 juillet 2024. Le Collège réunit le Capitaine Ibrahim Traoré (Burkina Faso), le Général d'Armée Assimi Goïta (Mali) et le Général de Brigade Abdourahamane Tiani (Niger).",
    nature: "Fait confirmé",
    verificationStatus: "OFFICIELLE",
    confirmedElements: [
      "Le Capitaine Ibrahim Traoré est le président en exercice de la Confédération des États du Sahel (AES) depuis le 23 décembre 2025",
      "Mandat officiel d'un an fixé par décision du Collège des Chefs d'État de l'AES",
      "Succession officielle au Général d'Armée Assimi Goïta, premier président inaugural (juillet 2024 - décembre 2025)"
    ],
    availableData: "Présidence en exercice : Capitaine Ibrahim Traoré (Burkina Faso). Période : 23 décembre 2025 à décembre 2026. Instances : Collège des Chefs d'État, Conseil des ministres de l'AES.",
    sources: [
      { name: "Collège des Chefs d'État de la Confédération de l'AES", level: 1, consultationDate: "2025-12-23" },
      { name: "Présidence du Faso (Burkina Faso)", level: 1, url: "https://presidence.bf", consultationDate: "2025-12-23" },
      { name: "Radiodiffusion Télévision du Burkina (RTB) / BMT26", level: 1, consultationDate: "2025-12-23" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1541872703-74c5e44368f9?w=800&auto=format&fit=crop&q=80",
    imageType: "PHOTO_REELLE_SOURCÉE",
    imageCredit: "Présidence du Faso / BMT26 Archive",
    metrics: {
      completionPercent: 100
    },
    facebookSyncStatus: "PUBLIÉ",
    publishedAtSlot: "MATIN (7h)",
    slotType: "PUBLICATION_1_BF",
    facebookPostId: "fb_post_aes_02",
    lastVerifiedAt: "2025-12-23T07:00:00Z",
    lastUpdatedAt: "2025-12-23T07:00:00Z",
    createdAt: "2025-12-23T07:00:00Z"
  },
  {
    id: "v-ml-01",
    title: "Centrale Solaire Géante de 200 MWc de Sanankoroba (Mali)",
    country: "Mali",
    category: "Énergie",
    date: "2024-05-24",
    summary: "Construction d'une centrale solaire géante de 200 MWc à Sanankoroba pour sécuriser le réseau électrique de Bamako et de l'espace AES.",
    details: "Le Mali a engagé avec ses partenaires stratégiques la construction de la centrale photovoltaïque de 200 MWc de Sanankoroba afin de réduire la dépendance thermique et alimenter les corridors industriels de l'AES.",
    nature: "Réalisation en cours",
    verificationStatus: "VÉRIFIÉE",
    confirmedElements: [
      "Pose de la première pierre présidée par le Colonel Assimi Goïta à Sanankoroba",
      "Superficie de 314 hectares réservée et terrassement achevé",
      "Système de stockage batterie de grande capacité inclus"
    ],
    availableData: "Puissance : 200 MWc ; Investissement : 130 milliards FCFA ; Réduction de 30% des délestages dans le bassin sud.",
    sources: [
      { name: "Présidence de la République du Mali", level: 1, url: "https://presidence.ml", consultationDate: "2024-05-24" },
      { name: "ORTM 1 (Télévision Nationale Malienne)", level: 2, consultationDate: "2024-05-25" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1509391365360-2e959784a276?w=800&auto=format&fit=crop&q=80",
    imageType: "PHOTO_REELLE_SOURCÉE",
    imageCredit: "Présidence du Mali / ORTM",
    metrics: {
      investedAmount: "Plus de 130 milliards FCFA",
      completionPercent: 75
    },
    facebookSyncStatus: "PROGRAMMÉ",
    publishedAtSlot: "MIDI (13h)",
    slotType: "PUBLICATION_2_AES",
    lastVerifiedAt: "2024-05-25T13:00:00Z",
    lastUpdatedAt: "2024-05-25T13:00:00Z",
    createdAt: "2024-05-24T08:00:00Z"
  },
  {
    id: "v-ne-01",
    title: "Mise en service du Pipeline Export Niger-Bénin et projets de raffinage de Zinder",
    country: "Niger",
    category: "Infrastructures",
    date: "2023-11-01",
    summary: "Inauguration officielle du plus long oléoduc d'Afrique de près de 2 000 km reliant le gisement d'Agadem à l'océan.",
    details: "Ce projet historique décuple la capacité pétrolière du Niger jusqu'à 110 000 barils/jour, assurant des recettes souveraines majeures pour le budget national et l'approvisionnement préférentiel des pays frères de l'AES (Burkina et Mali).",
    nature: "Réalisation achevée",
    verificationStatus: "OFFICIELLE",
    confirmedElements: [
      "Mise en service des vannes de pompage d'Agadem au terminal atlantique",
      "Production pétrolière portée à 110 000 barils par jour",
      "Accord de fourniture préférentielle en carburant aux pays membres de l'AES"
    ],
    availableData: "1 980 km de canalisations ; 4 milliards de dollars US investis ; 3 000 emplois locaux créés.",
    sources: [
      { name: "Ministère du Pétrole du Niger (CNSP)", level: 1, consultationDate: "2023-11-01" },
      { name: "Télé Sahel (Niger)", level: 2, consultationDate: "2023-11-02" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1541888946425-d0fbb186c5f7?w=800&auto=format&fit=crop&q=80",
    imageType: "PHOTO_REELLE_SOURCÉE",
    imageCredit: "Ministère du Pétrole du Niger",
    metrics: {
      investedAmount: "4 milliards de dollars US",
      jobsCreated: "3 000 emplois locaux",
      completionPercent: 100
    },
    facebookSyncStatus: "PROGRAMMÉ",
    publishedAtSlot: "MIDI (13h)",
    slotType: "PUBLICATION_2_AES",
    lastVerifiedAt: "2023-11-03T13:00:00Z",
    lastUpdatedAt: "2023-11-03T13:00:00Z",
    createdAt: "2023-11-01T13:00:00Z"
  },
  {
    id: "v-bf-03",
    title: "Société d'Équipement Rural et Usine d'Assemblage de Tracteurs à Bobo-Dioulasso",
    country: "Burkina Faso",
    category: "Industrie",
    date: "2024-03-30",
    summary: "Lancement de l'usine d'assemblage d'engins agricoles et de motopompes pour moderniser l'appareil productif du pays.",
    details: "Située dans la capitale économique de Bobo-Dioulasso, l'usine assemble des tracteurs robustes adaptés aux sols sahéliens, vendus à prix subventionnés aux coopératives d'agriculteurs burkinabè et de l'AES.",
    nature: "Réalisation achevée",
    verificationStatus: "OFFICIELLE",
    confirmedElements: [
      "Usine opérationnelle dans la zone industrielle de Bobo-Dioulasso",
      "Ligne d'assemblage certifiée capable de produire 5 à 10 tracteurs par jour",
      "Formation technique de 250 ouvriers et mécaniciens burkinabè"
    ],
    availableData: "12 milliards FCFA investis ; 250 emplois directs créés ; plus de 400 unités déjà assemblées.",
    sources: [
      { name: "Ministère du Développement Industriel et du Commerce", level: 1, consultationDate: "2024-03-30" },
      { name: "AIB - Agence d'Information du Burkina", level: 1, url: "https://aib.media", consultationDate: "2024-03-30" }
    ],
    imageUrl: "https://images.unsplash.com/photo-1589939705384-5185137a7f0f?w=800&auto=format&fit=crop&q=80",
    imageType: "PHOTO_REELLE_SOURCÉE",
    imageCredit: "AIB / Ministère de l'Industrie",
    metrics: {
      investedAmount: "12 milliards FCFA",
      jobsCreated: "250 ouvriers et techniciens burkinabè",
      completionPercent: 95
    },
    facebookSyncStatus: "PROGRAMMÉ",
    publishedAtSlot: "SOIR (19h)",
    slotType: "PUBLICATION_1_BF",
    lastVerifiedAt: "2024-03-31T19:00:00Z",
    lastUpdatedAt: "2024-03-31T19:00:00Z",
    createdAt: "2024-03-30T19:00:00Z"
  }
];

DEFAULT_VEILLE_AES_ITEMS.forEach((item) => {
  if (!item.formattedPublicationText) {
    item.formattedPublicationText = formatBmt26Publication(item);
  }
});

export const DEFAULT_ADMIN_STATS: AdminStats = {
  activeUsersCount: 0,
  guestUsersCount: 0,
  registeredUsersCount: 0,
  recentlyConnectedUsersCount: 0,
  pwaInstallCount: 0,
  pwaPromptShownCount: 0,
  notificationsSentCount: 0,
  smsBroadcastsCount: 0,
  totalBroadcasts: 0,
  realAlertsCount: 0,
  suspendedUsersCount: 0,
  adminsCount: 0,
  engineStatus: "Opérationnel",
  recentActivityCount: 0,
  lastTelemetryPing: new Date().toISOString(),
  lastSyncAt: new Date().toISOString(),
};

export const DEFAULT_AGGREGATED_NEWS: AggregatedNewsItem[] = [
  {
    id: "news_10293",
    title: "Protocoles de sécurité renforcés dans le Centre-Nord et sécurisation des axes",
    summary: "Le Ministère en charge de la Sécurité et les Forces de Défense et de Sécurité (FDS) déploient de nouvelles unités mobiles et intensifient les patrouilles conjointes pour fluidifier le trafic et protéger les populations civiles sur les corridors interurbains.",
    published_at: new Date(Date.now() - 25 * 60 * 1000).toISOString(),
    source_name: "Agence d'Information du Burkina (AIB)",
    source_type: "OFFICIEL",
    source_url: "https://aib.media",
    reliability_score: 98,
    badge_color: "#10B981",
    badge_label: "Source officielle vérifiée",
    is_daily_top: true,
    category: "Sécurité & Défense",
    country: "Burkina Faso",
    raw_feed_origin: "Dépêches Officielles",
    ai_analysis_timestamp: new Date().toISOString(),
  },
  {
    id: "news_10294",
    title: "Confédération de l'AES : Harmonisation des tarifs douaniers et facilitation du transit",
    summary: "Les administrations des douanes du Burkina Faso, du Mali et du Niger ont acté la mise en service du carnet de transit informatisé unique réduisant de 60% les temps de contrôle aux frontières communes de l'espace sahélien.",
    published_at: new Date(Date.now() - 90 * 60 * 1000).toISOString(),
    source_name: "Secrétariat Général de la Confédération de l'AES",
    source_type: "OFFICIEL",
    source_url: "https://www.sig.gov.bf",
    reliability_score: 97,
    badge_color: "#10B981",
    badge_label: "Source officielle vérifiée",
    is_daily_top: true,
    category: "Économie & Diplomatie",
    country: "AES",
    raw_feed_origin: "Communiqué d'État",
    ai_analysis_timestamp: new Date().toISOString(),
  },
  {
    id: "news_10295",
    title: "Transition Agro-écologique : Enquête terrain sur les périmètres irrigués du Sourou",
    summary: "Une vaste enquête menée par la presse indépendante met en lumière la hausse historique des rendements de blé et de maraîchage de saison sèche, portée par l'engrais bio local et l'encadrement des agronomes nationaux.",
    published_at: new Date(Date.now() - 3 * 3600 * 1000).toISOString(),
    source_name: "LeFaso.net & Desk Économie Rurale",
    source_type: "PRESSE",
    source_url: "https://lefaso.net",
    reliability_score: 89,
    badge_color: "#2563EB",
    badge_label: "Presse & Média Indépendant Certifié",
    is_daily_top: true,
    category: "Agriculture & Économie",
    country: "Burkina Faso",
    raw_feed_origin: "RSS Presse",
    ai_analysis_timestamp: new Date().toISOString(),
  },
  {
    id: "news_10296",
    title: "Corridor Ouaga-Bobo : Témoignages d'usagers sur la réfection accélérée de la RN1",
    summary: "Sur les canaux de chauffeurs et associations d'usagers de la route, de nombreuses vidéos et retours d'expérience saluent la disparition des nids-de-poule sur le tronçon Boromo-Pâ après l'intervention des brigades de travaux publics.",
    published_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
    source_name: "Alertes Réseaux Sociaux & Témoignages Chauffeurs",
    source_type: "SOURCE_SOCIALE",
    source_url: "https://twitter.com/search?q=Burkina%20RN1",
    reliability_score: 68,
    badge_color: "#F59E0B",
    badge_label: "Source sociale — À confirmer",
    is_daily_top: false,
    category: "Infrastructures & Transports",
    country: "Burkina Faso",
    raw_feed_origin: "APIs Réseaux",
    ai_analysis_timestamp: new Date().toISOString(),
  },
  {
    id: "news_10297",
    title: "Alerte Infox Veenem : Démenti sur une fausse suspension des importations de riz",
    summary: "Un faux arrêté ministériel prétendant bloquer les importations de céréales a circulé sur les réseaux sociaux. Le Ministère du Commerce et le Desk Fact-Checking confirment que le document est un faux grossier fabriqué à des fins spéculatives.",
    published_at: new Date(Date.now() - 7 * 3600 * 1000).toISOString(),
    source_name: "Desk Fact-Checking Veenem & Ministère du Commerce",
    source_type: "RUMEUR",
    source_url: "https://www.sig.gov.bf",
    reliability_score: 24,
    badge_color: "#EF4444",
    badge_label: "Rumeur / En cours de vérification",
    is_daily_top: false,
    category: "Fact-Check & Vigilance",
    country: "Burkina Faso",
    raw_feed_origin: "Signalements Citoyens",
    ai_analysis_timestamp: new Date().toISOString(),
  },
  {
    id: "news_10298",
    title: "Souveraineté Minière : Bilan de la première coulée de la raffinerie nationale d'or",
    summary: "Sidwaya revient en détail sur la montée en puissance de l'unité nationale de traitement de l'or, garantissant désormais la rétention de la valeur ajoutée et le contrôle strict des réserves stratégiques de l'État.",
    published_at: new Date(Date.now() - 10 * 3600 * 1000).toISOString(),
    source_name: "Sidwaya Quotidien",
    source_type: "PRESSE",
    source_url: "https://sidwaya.info",
    reliability_score: 91,
    badge_color: "#2563EB",
    badge_label: "Presse & Média Indépendant Certifié",
    is_daily_top: false,
    category: "Mines & Économie",
    country: "Burkina Faso",
    raw_feed_origin: "RSS Presse",
    ai_analysis_timestamp: new Date().toISOString(),
  },
];

export const DEFAULT_SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  {
    id: "plan-24h",
    name: "Pass 24 Heures Express",
    description: "Accès illimité à l'assistant VEENEM et à la radio BMT26 pendant 24 heures sans coupure.",
    price: 1000,
    currency: "FCFA",
    durationHours: 24,
    features: [
      "Questions illimitées à l'IA VEENEM (sans blocage des 20 questions)",
      "Écoute radio en continu sans restriction (au-delà de 1h30)",
      "Fact-checking et vérification prioritaire des sources",
      "Génération d'articles et scripts média instantanée"
    ],
    paymentMethods: [
      "Orange Money Burkina Faso (*144*4*6*1000#)",
      "Moov Money Burkina (*555#)",
      "Wave Sahel (Burkina, Mali, CI)",
      "Carte Bancaire (Visa / Mastercard)"
    ],
    isActive: true,
    isPopular: false
  },
  {
    id: "plan-7d",
    name: "Pass Hebdomadaire AES (7 Jours)",
    description: "Formule recommandée pour les citoyens, chercheurs, journalistes et communicateurs.",
    price: 4500,
    currency: "FCFA",
    durationHours: 168,
    features: [
      "Questions illimitées à VEENEM 24h/24",
      "Écoute radio BlocMonde TV 26 illimitée",
      "Accès prioritaire aux synthèses de presse et veille AES",
      "Exportation des rapports d'analyses en PDF certifiés",
      "Support technique et assistance directe BMT26"
    ],
    paymentMethods: [
      "Orange Money Burkina Faso (*144*4*6*4500#)",
      "Moov Money Burkina (*555#)",
      "Wave Sahel",
      "Carte Bancaire (Visa / Mastercard)"
    ],
    isActive: true,
    isPopular: true
  },
  {
    id: "plan-30d",
    name: "Abonnement Mensuel Institutionnel (30 Jours)",
    description: "Pour rédactions, institutions, entreprises et professionnels de l'information.",
    price: 15000,
    currency: "FCFA",
    durationHours: 720,
    features: [
      "Toutes les fonctionnalités VEENEM en illimité sans plafond",
      "Flux radio et duplex sécurisés en ultra haute qualité",
      "Rapports géopolitiques certifiés avec cachet officiel BMT26",
      "Veille diplomatique et stratégique AES en continu",
      "Liaison directe avec l'équipe éditoriale BlocMonde TV 26"
    ],
    paymentMethods: [
      "Orange Money Burkina Faso (*144*4*6*15000#)",
      "Moov Money Burkina (*555#)",
      "Wave Sahel",
      "Virement bancaire / Dépôt institutionnel",
      "Carte Bancaire (Visa / Mastercard)"
    ],
    isActive: true,
    isPopular: false
  }
];

export const DEFAULT_VEENEM_RATINGS: VeenemRating[] = [
  {
    id: "rat-init-01",
    userId: "user-ouaga-226",
    userName: "Moussa Sawadogo",
    userContact: "+226 70 21 00 XX",
    rating: 5,
    criteria: { accuracy: 5, speed: 5, aesCoverage: 5, clarity: 5 },
    comment: "Excellente plateforme ! Les réponses sur l'actualité du Burkina Faso et de l'AES sont d'une grande rigueur. La distinction des sources primaires et des faits est remarquable.",
    timestamp: new Date(Date.now() - 36 * 3600 * 1000).toISOString(),
    createdAt: Date.now() - 36 * 3600 * 1000,
    status: "APPROVED",
    adminNotes: "Avis vérifié auditeur Ouagadougou"
  },
  {
    id: "rat-init-02",
    userId: "user-bobo-04",
    userName: "Aminata Traoré",
    userContact: "aminata.t@gmail.com",
    rating: 5,
    criteria: { accuracy: 5, speed: 4, aesCoverage: 5, clarity: 5 },
    comment: "Le fact-checking de VEENEM m'évite de tomber dans les fausses nouvelles qui circulent sur les réseaux sociaux. L'écoute de la radio en direct est très stable.",
    timestamp: new Date(Date.now() - 72 * 3600 * 1000).toISOString(),
    createdAt: Date.now() - 72 * 3600 * 1000,
    status: "APPROVED",
    adminNotes: "Avis auditrice Bobo-Dioulasso"
  },
  {
    id: "rat-init-03",
    userId: "user-diaspora-paris",
    userName: "Idrissa Kaboré",
    userContact: "idrissa.k@afrique-media.org",
    rating: 5,
    criteria: { accuracy: 5, speed: 5, aesCoverage: 5, clarity: 5 },
    comment: "Un outil indispensable pour la diaspora burkinabè et sahélienne. Les synthèses de presse et les communiqués officiels sont accessibles en temps réel.",
    timestamp: new Date(Date.now() - 120 * 3600 * 1000).toISOString(),
    createdAt: Date.now() - 120 * 3600 * 1000,
    status: "APPROVED"
  }
];

export const DEFAULT_DB: DatabaseSchema = {
  conversations: [],
  knowledgeBase: {
    name: "Veenem",
    fullName: "Veenem — BlocMonde TV 26",
    brand: "BlocMonde TV 26",
    slogan: "Patriotisme à vie 🇧🇫",
    signature: "Veenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26",
    author: "Ouedraogo Alassane",
    headquarters: "Ouagadougou, Burkina Faso",
    creationYear: "2026",
    officialSite: getCanonicalAppUrl(),
    officialApp: getCanonicalAppUrl(),
    facebookPage: "https://facebook.com/Patriotismeavie",
    editorialLine:
      "Média panafricain patriotique et d'investigation rigoureuse basé à Ouagadougou. Défense inconditionnelle de la souveraineté nationale du Burkina Faso et de l'Alliance des États du Sahel (AES : Burkina Faso, Mali, Niger). Promotion du développement endogène, de l'autosuffisance et démantèlement méthodique des campagnes de désinformation et d'infox.",
    rubrics: [
      "Actualités Burkina Faso & Sahel",
      "Espace Alliance des États du Sahel (AES)",
      "Traqueur d'Infox & Fact-Checking Patriotique",
      "Économie endogène & Souveraineté alimentaire",
      "Culture, Société et Jeunesse Panafricaine",
    ],
    certifiedInstitutions: [
      "Présidence du Faso",
      "Gouvernement du Burkina Faso",
      "État-Major Général des Armées (EMGA)",
      "Agence d'Information du Burkina (AIB)",
      "Radiodiffusion Télévision du Burkina (RTB)",
      "Secrétariat Permanent de l'Alliance des États du Sahel (AES)",
      "Société Nationale Burkinabè d'Hydrocarbures (SONABHY)",
    ],
    charterRules: [
      "Ne jamais présenter une incertitude comme un fait établi.",
      "Déterminer pour chaque fait son statut (CONFIRMÉE, PROBABLE, NON CONFIRMÉE, CONTESTÉE, FAUSSE / DÉMENTIE, INFORMATION INSUFFISANTE).",
      "Ne jamais inventer de source, chiffre, date, citation ou document.",
      "Classifier rigoureusement les sources du Niveau 1 (Officielles) au Niveau 4 (Réseaux non vérifiés).",
      "Distinguer impérativement Source officielle BMT26, Source externe, et Analyse IA.",
    ],
  },
  bmtContents: DEFAULT_BMT_CONTENTS,
  workflowItems: [],
  socialIntegrations: DEFAULT_SOCIAL_INTEGRATIONS,
  metrics: {
    totalQueries: 42,
    totalVerifications: 15,
    totalArticlesGenerated: 8,
    totalTvScriptsGenerated: 6,
    totalPublicationsAnalyzed: 28,
    totalErrors: 0,
    sourcesUsedCount: {
      level1: 34,
      level2: 12,
      level3: 5,
      level4: 1,
    },
  },
  activityLogs: [],
  citizenReports: [],
  veilleAesItems: DEFAULT_VEILLE_AES_ITEMS,
  veilleConfig: DEFAULT_VEILLE_CONFIG,
  broadcastAlerts: [
    {
      id: "alert-001",
      title: "Confédération de l'AES : Sommet de coordination sécuritaire et monétaire",
      message: "Les Chefs d'État de la Confédération de l'Alliance des États du Sahel (AES) confirment les avancées concrètes sur l'espace aérien unifié et les mécanismes d'échanges commerciaux souverains.",
      type: "urgent",
      category: "AES",
      channels: ["push", "in_app"],
      author: "Administration Centrale — BlocMonde TV 26",
      createdAt: new Date(Date.now() - 3600000).toISOString(),
      active: true,
      viewsCount: 342,
      url: "/?tab=veilleAes",
    },
    {
      id: "alert-002",
      title: "Vigilance Infox : Démenti officiel sur les corridors d'approvisionnement",
      message: "La rédaction de BlocMonde TV 26 et Veenem ont démantelé une rumeur virale sur les réseaux sociaux. Les circuits d'approvisionnement de la SONABHY fonctionnent à plein régime.",
      type: "breaking",
      category: "Fact-Check",
      channels: ["push", "in_app", "sms"],
      smsConfig: {
        gateway: "Orange Burkina Faso API",
        recipientGroup: "Tous les abonnés inscrits (Burkina & Diaspora)",
        senderId: "BLOCMONDE26",
        recipientCount: 2450,
        deliveredCount: 2438,
        estimatedCostXof: 24380,
        status: "envoyé",
      },
      author: "Desk Vérification BMT26",
      createdAt: new Date(Date.now() - 14400000).toISOString(),
      active: true,
      viewsCount: 890,
      url: "/?tab=factcheck",
    },
  ],
  realAlerts: [
    {
      id: "alert-dm-001",
      title: "Confédération de l'AES : Protocole de défense conjointe et coordination aérienne",
      summary: "Les Chefs d'État de la Confédération de l'Alliance des États du Sahel (Burkina Faso, Mali, Niger) ont formalisé le centre opérationnel conjoint de surveillance des frontières communes et la sécurisation des corridors stratégiques.",
      category: "Sécurité & Défense",
      country: "AES",
      level: "DERNIERE_MINUTE",
      source_name: "Secrétariat Général de l'AES & Présidence du Faso",
      source_url: "https://aib.media",
      source_type: "officielle",
      verification_status: "verified",
      importance: "haute",
      article_url: "/?tab=articles",
      published_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
      retrieved_at: new Date().toISOString(),
      status: "published",
      reminder_needed: true,
      sent_count: 1420,
    },
    {
      id: "alert-urg-002",
      title: "Offensive Agro-pastorale : Disponibilité des stocks céréaliers stratégiques à prix régulés",
      summary: "Le Ministère de l'Agriculture et de la Souveraineté Alimentaire annonce la mise sur le marché des réserves nationales issues de la campagne de saison sèche pour stabiliser les prix du maïs et du mil.",
      category: "Économie & Souveraineté",
      country: "Burkina Faso",
      level: "URGENT",
      source_name: "Ministère de l'Agriculture du Burkina Faso (SONAGESS)",
      source_url: "https://www.sig.gov.bf",
      source_type: "officielle",
      verification_status: "verified",
      importance: "haute",
      article_url: "/?tab=articles",
      published_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
      retrieved_at: new Date().toISOString(),
      status: "published",
      reminder_needed: true,
      sent_count: 1250,
    },
    {
      id: "alert-imp-003",
      title: "Traque d'Infox Veenem : Démenti certifié sur les corridors d'approvisionnement en hydrocarbures",
      summary: "La direction générale de la SONABHY et le Desk Fact-Checking Veenem réfutent formellement les rumeurs virales de pénurie. Les dépôts de Bingo et Bobo fonctionnent à plein régime avec des réserves excédentaires.",
      category: "Fact-Check",
      country: "Burkina Faso",
      level: "IMPORTANT",
      source_name: "Direction Générale SONABHY & Desk BMT26",
      source_url: "https://sonabhy.bf",
      source_type: "officielle",
      verification_status: "verified",
      importance: "moyenne",
      article_url: "/?tab=factcheck",
      published_at: new Date(Date.now() - 5 * 3600 * 1000).toISOString(),
      retrieved_at: new Date().toISOString(),
      status: "published",
      reminder_needed: false,
      sent_count: 890,
    },
    {
      id: "alert-norm-004",
      title: "Souveraineté Énergétique : Raccordement de centrales solaires communautaires dans la région du Centre-Nord",
      summary: "La SONABEL met en service de nouvelles infrastructures photovoltaïques autonomes pour alimenter les centres de santé et les périmètres maraîchers irrigués.",
      category: "Énergie",
      country: "Burkina Faso",
      level: "NORMAL",
      source_name: "SONABEL / AIB",
      source_url: "https://aib.media",
      source_type: "media",
      verification_status: "verified",
      importance: "normale",
      article_url: "/?tab=articles",
      published_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
      retrieved_at: new Date().toISOString(),
      status: "published",
      reminder_needed: false,
      sent_count: 420,
    },
  ],
  userAlertRecords: [],
  pushSubscriptions: [],
  distributionConfig: {
    web: {
      platform: "WEB",
      url: getCanonicalAppUrl(),
      status: "available",
      version: "2.6.0",
      updated_at: new Date().toISOString(),
      notes: "Plateforme web progressive accessible sur tous navigateurs.",
    },
    pwa: {
      platform: "PWA",
      url: getCanonicalAppUrl(),
      status: "available",
      version: "2.6.0",
      updated_at: new Date().toISOString(),
      notes: "Installation écran d'accueil native avec Service Worker et support hors-ligne.",
    },
    android: {
      platform: "ANDROID",
      url: `${getCanonicalAppUrl()}/download`,
      status: "available",
      version: "2.6.0",
      package_id: PRIMARY_ANDROID_PACKAGE_ID,
      updated_at: new Date().toISOString(),
      notes: "Application Android PWA installable directement depuis le navigateur.",
    },
    google_play: {
      platform: "GOOGLE_PLAY",
      url: "",
      status: "unavailable",
      version: "En préparation",
      updated_at: new Date().toISOString(),
      notes: "Google Play : non publié",
    },
  },
  adminStats: DEFAULT_ADMIN_STATS,
  users: [
    {
      id: "admin_principal_001",
      matricule: "VNM-2026-0001",
      email: "alasslcrking@gmail.com",
      displayName: "Alassane Ouedraogo (Admin Principal BMT26)",
      firstName: "Alassane",
      lastName: "Ouedraogo",
      country: "Burkina Faso",
      city: "Ouagadougou",
      role: "principal_admin",
      permissions: [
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
      status: "active",
      loginCount: 1,
      authProvider: "system",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      isPrincipalAdmin: true,
    },
  ],
  communityFollowers: [],
  collaboratorApplications: [],
  adminCommunityNotifications: [],
  adminAuditLogs: [
    {
      id: "log_init_001",
      adminId: "admin_principal_001",
      adminEmail: "alasslcrking@gmail.com",
      action: "system_initialized",
      details: "Initialisation sécurisée de la console de production BlocMonde TV 26",
      result: "success",
      timestamp: new Date().toISOString(),
    },
  ],
  globalSettings: {
    public_access: true,
    maintenanceMessage: "Maintenance souveraine de la plateforme VEENEM — BlocMonde TV 26. Accès temporairement réservé à la rédaction.",
    updatedAt: new Date().toISOString(),
    updatedBy: "Administration Centrale",
  },
  adminSessions: [],
  loginAttempts: {},
  aggregatedNews: DEFAULT_AGGREGATED_NEWS,
  subscriptionPlans: DEFAULT_SUBSCRIPTION_PLANS,
  userUsageRecords: [],
  userSubscriptions: [],
  radioRecordings: [],
  radioListenEvents: [],
  radioResumePositions: {},
  veenemRatings: DEFAULT_VEENEM_RATINGS,
  veenemReleases: [
    {
      id: "rel_2_7_0_sync",
      version: "2.7.0-veenem",
      type: "important",
      mandatory: false,
      previousVersion: "2.6.0-veenem",
      title: "VEENEM v2.7 — Synchronisation Officielle & BDI",
      summary: "Version officielle unifiée pour tous les utilisateurs (anciens, nouveaux, Android, Chrome et PWA) incluant le module BMT26 Defense Intelligence (BDI), la traduction multilingue 9 langues, la cartographie résiliente 17 régions et la synchronisation automatique sans perte de données.",
      novelties: [
        "Synchronisation automatique des mises à jour à l'ouverture et au retour au premier plan (Android, Chrome et PWA)",
        "Nouveau module BMT26 Defense Intelligence (BDI) avec 17 régions officielles (2025) et repli cartographique automatique",
        "Traduction multilingue et conversation vocale en 9 langues (Français, Mooré, Dioula, Fulfuldé, Baoulé, Anglais, Arabe, Chinois, Espagnol)",
        "Centre de Mises à jour unifié avec numéro de version officiel, date de publication et historique complet",
        "Veille Médiatique AES 24h/24, Podcasts & Replays et lecture vidéo HTML5 universelle accessibles à tous",
      ],
      fixes: [
        "Élimination du conflit de Service Worker et des anciens caches bloqués sur Chrome et Android",
        "Conservation intégrale des comptes, conversations, abonnements, historique et clés locales lors des mises à jour",
        "Renforcement de l'isolation des privilèges administrateur et des en-têtes HTTP de fraîcheur",
        "Correction de la stabilité du rendu et de la réactivité des menus sur mobile et ordinateur",
      ],
      targetRoles: ["all"],
      targetUserIds: [],
      targetCountries: ["all"],
      enabledFeatures: [
        "aes_media_watch",
        "html5_video_player",
        "veenem_studio_ai",
        "veenem_express",
        "multilingual_translation",
        "live_direct",
        "podcasts_replays",
        "fact_check",
        "push_alerts",
        "offline_mode",
        "image_studio",
        "citizen_tv",
        "radar_detection",
        "bdi_public_suite",
      ],
      integrityCheck: {
        checkedAt: "2026-12-19T14:00:00.000Z",
        verified: true,
        filesChecked: ["index.html", "shared/officialVersion.json", "public/sw.js", "public/manifest.webmanifest"],
        sha256ManifestHash: "official-2.7.0-veenem",
        buildMode: "dist",
      },
      status: "published",
      publishedAt: "2026-12-19T14:00:00.000Z",
      publishedBy: "Administration Centrale BMT26",
      notifiedUsersCount: 0,
      appliedUsersCount: 0,
      appliedClientIds: [],
      notifiedUserIds: [],
      createdAt: "2026-12-19T14:00:00.000Z",
      updatedAt: "2026-12-19T14:00:00.000Z",
    },
    {
      id: "rel_2_6_0_baseline",
      version: "2.6.0-veenem",
      type: "normal",
      mandatory: false,
      title: "VEENEM – BlocMonde TV 26 (Version Fondatrice)",
      summary: "Version de référence officielle incluant l'espace Veille Médiatique AES 24h/24, le lecteur vidéo universel HTML5/HLS et l'automatisation souveraine.",
      novelties: [
        "Veille Médiatique AES intégrale (Burkina Faso, Mali, Niger)",
        "Lecteur vidéo HTML5 universel compatible Android, iOS et ordinateur",
        "Centre de notifications et alertes en temps réel",
      ],
      fixes: [
        "Sécurisation complète de l'authentification administrateur",
        "Stabilisation du streaming et préservation de la session",
      ],
      targetRoles: ["all"],
      targetUserIds: [],
      targetCountries: ["all"],
      enabledFeatures: [
        "aes_media_watch",
        "html5_video_player",
        "veenem_studio_ai",
        "veenem_express",
        "live_direct",
        "fact_check",
        "push_alerts",
        "offline_mode",
        "image_studio",
        "citizen_tv",
        "radar_detection",
      ],
      integrityCheck: {
        checkedAt: "2026-12-01T16:20:44.051Z",
        verified: true,
        filesChecked: ["index.html", "public/sw.js", "public/manifest.webmanifest"],
        sha256ManifestHash: "baseline-2.6.0-veenem",
        buildMode: "vite-dev",
      },
      status: "published",
      publishedAt: "2026-12-01T16:20:44.051Z",
      publishedBy: "Administration Centrale BMT26",
      notifiedUsersCount: 0,
      appliedUsersCount: 1,
      appliedClientIds: [],
      notifiedUserIds: [],
      createdAt: "2026-12-01T16:20:44.051Z",
      updatedAt: "2026-12-01T16:20:44.051Z",
    },
  ],
  veenemClientVersions: [],
  veenemUpdatesConfig: {
    activeVersion: "2.7.0-veenem",
    activeReleaseId: "rel_2_7_0_sync",
    previousReleaseId: "rel_2_6_0_baseline",
    updatedAt: "2026-12-19T14:00:00.000Z",
  },
  automationState: {
    internalSecrets: {},
    oauthConnections: {},
    campaigns: [],
    distributionPackages: {
      stores: {},
    },
  },
};

let dbInstance: any = null;
let rawDbWrite: (() => Promise<void>) | null = null;
let dbWriteTimer: NodeJS.Timeout | null = null;
let dbWriteInFlight = false;
let dbWritePendingAgain = false;
let dbFlushWaiters: Array<() => void> = [];

async function executeScheduledDbFlush(): Promise<void> {
  if (!rawDbWrite) return;
  if (dbWriteInFlight) {
    dbWritePendingAgain = true;
    return new Promise<void>((resolve) => dbFlushWaiters.push(resolve));
  }
  dbWriteInFlight = true;
  if (dbWriteTimer) {
    clearTimeout(dbWriteTimer);
    dbWriteTimer = null;
  }
  try {
    do {
      dbWritePendingAgain = false;
      await rawDbWrite();
    } while (dbWritePendingAgain);
  } catch (err) {
    console.warn("[DB] Flush disque asynchrone notice:", err);
  } finally {
    dbWriteInFlight = false;
    const waiters = dbFlushWaiters;
    dbFlushWaiters = [];
    waiters.forEach((resolve) => resolve());
  }
}

export async function flushDatabaseNow(): Promise<void> {
  if (dbWriteTimer) {
    clearTimeout(dbWriteTimer);
    dbWriteTimer = null;
  }
  await executeScheduledDbFlush();
}

let dbFilePath = path.join(process.cwd(), "data", "bmt26_database.json");
let dbInitializedCompacted = false;
let lastKnownDbSizeBytes = 0;
let lastDbStatCheckedAt = 0;

export function getDatabaseFileSizeMb(): number {
  const now = Date.now();
  if (lastKnownDbSizeBytes === 0 || now - lastDbStatCheckedAt > 5000) {
    try {
      if (fs.existsSync(dbFilePath)) {
        lastKnownDbSizeBytes = fs.statSync(dbFilePath).size;
      }
      lastDbStatCheckedAt = now;
    } catch {}
  }
  return Math.round((lastKnownDbSizeBytes / (1024 * 1024)) * 100) / 100;
}

function stripLargeInlineBlobsFromMessages(messages: any[]): { messages: any[]; changed: boolean } {
  if (!Array.isArray(messages) || messages.length === 0) {
    return { messages, changed: false };
  }
  let changed = false;
  const cleaned = messages.map((msg: any) => {
    if (!msg || typeof msg !== "object") return msg;
    let nextMsg = msg;
    let msgChanged = false;

    if (Array.isArray(msg.images) && msg.images.length > 0) {
      const nextImages = msg.images.map((img: any) => {
        if (!img || typeof img !== "object") return img;
        const hasBigUrl = typeof img.url === "string" && img.url.startsWith("data:") && img.url.length > 2048;
        const hasBigDataUrl = typeof img.dataUrl === "string" && img.dataUrl.startsWith("data:") && img.dataUrl.length > 2048;
        if (hasBigUrl || hasBigDataUrl) {
          msgChanged = true;
          const copy = { ...img };
          if (hasBigUrl) copy.url = "";
          if (hasBigDataUrl) copy.dataUrl = "";
          copy.archivedImageStripped = true;
          return copy;
        }
        return img;
      });
      if (msgChanged) {
        nextMsg = { ...nextMsg, images: nextImages };
      }
    }

    if (nextMsg.media && typeof nextMsg.media === "object" && typeof nextMsg.media.url === "string" && nextMsg.media.url.startsWith("data:") && nextMsg.media.url.length > 2048) {
      msgChanged = true;
      nextMsg = { ...nextMsg, media: { ...nextMsg.media, url: "", archivedMediaStripped: true } };
    }

    if (typeof nextMsg.imageUrl === "string" && nextMsg.imageUrl.startsWith("data:") && nextMsg.imageUrl.length > 2048) {
      msgChanged = true;
      nextMsg = { ...nextMsg, imageUrl: "" };
    }

    if (msgChanged) changed = true;
    return nextMsg;
  });
  return { messages: cleaned, changed };
}

function compactOversizedDatabaseFields(data: DatabaseSchema): boolean {
  let changed = false;
  if (Array.isArray(data.chatArchives)) {
    for (let i = 0; i < data.chatArchives.length; i++) {
      const arch = data.chatArchives[i];
      if (!arch || !Array.isArray(arch.messages)) continue;
      const res = stripLargeInlineBlobsFromMessages(arch.messages);
      if (res.changed) {
        arch.messages = res.messages;
        changed = true;
      }
    }
  }
  if (Array.isArray(data.conversations)) {
    const cutoffMs = Date.now() - 3 * 24 * 3600 * 1000;
    for (let i = 0; i < data.conversations.length; i++) {
      const conv = data.conversations[i];
      if (!conv || !Array.isArray(conv.messages)) continue;
      const updatedTs = new Date(conv.updatedAt || 0).getTime() || 0;
      if (updatedTs > 0 && updatedTs < cutoffMs) {
        const res = stripLargeInlineBlobsFromMessages(conv.messages);
        if (res.changed) {
          conv.messages = res.messages;
          changed = true;
        }
      }
    }
  }
  return changed;
}

let dbInitPromise: Promise<any> | null = null;

export async function getDatabase() {
  if (!dbInstance) {
    if (!dbInitPromise) {
      dbInitPromise = (async () => {
        const dataDir = path.join(process.cwd(), "data");
        if (!fs.existsSync(dataDir)) {
          fs.mkdirSync(dataDir, { recursive: true });
        }
        const dbFile = path.join(dataDir, "bmt26_database.json");
        dbFilePath = dbFile;
        const created = await JSONFilePreset<DatabaseSchema>(dbFile, DEFAULT_DB);
        // Écriture atomique compacte (JSON minifié) + copie de sauvegarde tournante (max 1 fois / 5 min)
        let lastRollingBackupAt = 0;
        const backupDir = path.join(dataDir, "backups");
        const rollingBackupFile = path.join(backupDir, "bmt26_database.latest.json");
        rawDbWrite = async () => {
          const serialized = JSON.stringify(created.data);
          const tmpFile = `${dbFile}.tmp`;
          await fs.promises.writeFile(tmpFile, serialized, "utf8");
          await fs.promises.rename(tmpFile, dbFile);
          lastKnownDbSizeBytes = Buffer.byteLength(serialized, "utf8");
          lastDbStatCheckedAt = Date.now();
          if (Date.now() - lastRollingBackupAt > 5 * 60 * 1000) {
            lastRollingBackupAt = Date.now();
            try {
              if (!fs.existsSync(backupDir)) {
                fs.mkdirSync(backupDir, { recursive: true });
              }
              const bTmp = `${rollingBackupFile}.tmp`;
              await fs.promises.writeFile(bTmp, serialized, "utf8");
              await fs.promises.rename(bTmp, rollingBackupFile);
            } catch {
              // Non bloquant : la sauvegarde principale reste atomique
            }
          }
        };
        created.write = async () => {
          if (dbWriteInFlight) {
            dbWritePendingAgain = true;
          }
          if (!dbWriteTimer) {
            dbWriteTimer = setTimeout(() => {
              dbWriteTimer = null;
              void executeScheduledDbFlush();
            }, 350);
          }
        };
        dbInstance = created;
        return created;
      })();
    }
    await dbInitPromise;
  }

  let needsWrite = false;
  let forceFlushNow = false;
  if (!dbInitializedCompacted) {
    dbInitializedCompacted = true;
    if (compactOversizedDatabaseFields(dbInstance.data)) {
      needsWrite = true;
      forceFlushNow = true;
    }
  }
  if (!dbInstance.data.veilleConfig) {
    dbInstance.data.veilleConfig = DEFAULT_VEILLE_CONFIG;
    needsWrite = true;
  }
  if (!dbInstance.data.veilleAesItems || dbInstance.data.veilleAesItems.length < 5) {
    dbInstance.data.veilleAesItems = DEFAULT_VEILLE_AES_ITEMS;
    needsWrite = true;
  }
  if (!dbInstance.data.broadcastAlerts || dbInstance.data.broadcastAlerts.length === 0) {
    dbInstance.data.broadcastAlerts = DEFAULT_DB.broadcastAlerts;
    needsWrite = true;
  }
  if (!dbInstance.data.realAlerts || dbInstance.data.realAlerts.length === 0) {
    dbInstance.data.realAlerts = DEFAULT_DB.realAlerts;
    needsWrite = true;
  }
  if (!dbInstance.data.userAlertRecords) {
    dbInstance.data.userAlertRecords = [];
    needsWrite = true;
  }
  if (!dbInstance.data.pushSubscriptions) {
    dbInstance.data.pushSubscriptions = [];
    needsWrite = true;
  }
  if (!dbInstance.data.distributionConfig) {
    dbInstance.data.distributionConfig = DEFAULT_DB.distributionConfig;
    needsWrite = true;
  }
  if (!dbInstance.data.adminStats) {
    dbInstance.data.adminStats = DEFAULT_DB.adminStats;
    needsWrite = true;
  }
  if (!dbInstance.data.users || dbInstance.data.users.length === 0) {
    dbInstance.data.users = DEFAULT_DB.users;
    needsWrite = true;
  } else {
    const principalExists = dbInstance.data.users.some(
      (u: StoredAppUser) => u.email === "alasslcrking@gmail.com" || u.role === "principal_admin"
    );
    if (!principalExists && DEFAULT_DB.users) {
      dbInstance.data.users.unshift(DEFAULT_DB.users[0]);
      needsWrite = true;
    }
  }
  if (!dbInstance.data.adminAuditLogs) {
    dbInstance.data.adminAuditLogs = DEFAULT_DB.adminAuditLogs || [];
    needsWrite = true;
  }
  if (!dbInstance.data.globalSettings) {
    dbInstance.data.globalSettings = DEFAULT_DB.globalSettings;
    needsWrite = true;
  }
  if (!dbInstance.data.adminSessions) {
    dbInstance.data.adminSessions = [];
    needsWrite = true;
  }
  if (!dbInstance.data.loginAttempts) {
    dbInstance.data.loginAttempts = {};
    needsWrite = true;
  }
  if (!dbInstance.data.subscriptionPlans || dbInstance.data.subscriptionPlans.length === 0) {
    dbInstance.data.subscriptionPlans = DEFAULT_SUBSCRIPTION_PLANS;
    needsWrite = true;
  }
  if (!dbInstance.data.userUsageRecords) {
    dbInstance.data.userUsageRecords = [];
    needsWrite = true;
  }
  if (!dbInstance.data.userSubscriptions) {
    dbInstance.data.userSubscriptions = [];
    needsWrite = true;
  }
  if (!dbInstance.data.veenemRatings || dbInstance.data.veenemRatings.length === 0) {
    dbInstance.data.veenemRatings = DEFAULT_VEENEM_RATINGS;
    needsWrite = true;
  }
  if (!dbInstance.data.communityFollowers) {
    dbInstance.data.communityFollowers = [];
    needsWrite = true;
  }
  if (!dbInstance.data.collaboratorApplications) {
    dbInstance.data.collaboratorApplications = [];
    needsWrite = true;
  }
  if (!dbInstance.data.adminCommunityNotifications) {
    dbInstance.data.adminCommunityNotifications = [];
    needsWrite = true;
  }
  if (!dbInstance.data.suggestions) {
    dbInstance.data.suggestions = [];
    needsWrite = true;
  }
  if (!dbInstance.data.aesMediaSources) {
    dbInstance.data.aesMediaSources = [];
    needsWrite = true;
  }
  if (!dbInstance.data.aesMediaItems) {
    dbInstance.data.aesMediaItems = [];
    needsWrite = true;
  }
  if (!dbInstance.data.aesMediaArchives) {
    dbInstance.data.aesMediaArchives = [];
    needsWrite = true;
  }
  if (!dbInstance.data.videoPrograms) {
    dbInstance.data.videoPrograms = [];
    needsWrite = true;
  }
  if (!dbInstance.data.hiddenVideoIds) {
    dbInstance.data.hiddenVideoIds = [];
    needsWrite = true;
  }
  if (!dbInstance.data.videoPlaybackErrors) {
    dbInstance.data.videoPlaybackErrors = [];
    needsWrite = true;
  }
  if (!dbInstance.data.videoViewCounts) {
    dbInstance.data.videoViewCounts = {};
    needsWrite = true;
  }
  if (!dbInstance.data.veenemReleases || dbInstance.data.veenemReleases.length === 0) {
    dbInstance.data.veenemReleases = DEFAULT_DB.veenemReleases;
    needsWrite = true;
  } else {
    // Migration non destructive : publier la release officielle 2.7.0-veenem si la base est restée sur 2.6.0
    const rel270 = (DEFAULT_DB.veenemReleases || []).find((r) => r.id === "rel_2_7_0_sync");
    const has270 = dbInstance.data.veenemReleases.some((r: VeenemReleaseRecord) => r.id === "rel_2_7_0_sync");
    if (rel270 && !has270) {
      dbInstance.data.veenemReleases.unshift(rel270);
      dbInstance.data.veenemUpdatesConfig = {
        activeVersion: rel270.version,
        activeReleaseId: rel270.id,
        previousReleaseId: dbInstance.data.veenemUpdatesConfig?.activeReleaseId || "rel_2_6_0_baseline",
        updatedAt: new Date().toISOString(),
      };
      if (dbInstance.data.distributionConfig) {
        for (const k of ["web", "pwa", "android"] as const) {
          if (dbInstance.data.distributionConfig[k]) {
            dbInstance.data.distributionConfig[k].version = rel270.version;
            dbInstance.data.distributionConfig[k].updated_at = new Date().toISOString();
          }
        }
      }
      needsWrite = true;
    }
  }
  if (!dbInstance.data.veenemClientVersions) {
    dbInstance.data.veenemClientVersions = [];
    needsWrite = true;
  }
  if (!dbInstance.data.veenemUpdatesConfig) {
    dbInstance.data.veenemUpdatesConfig = DEFAULT_DB.veenemUpdatesConfig;
    needsWrite = true;
  }
  if (!dbInstance.data.radioRecordings) {
    dbInstance.data.radioRecordings = [];
    needsWrite = true;
  }
  if (!dbInstance.data.radioListenEvents) {
    dbInstance.data.radioListenEvents = [];
    needsWrite = true;
  }
  if (!dbInstance.data.radioResumePositions) {
    dbInstance.data.radioResumePositions = {};
    needsWrite = true;
  }

  // Normalisation non destructive des anciens domaines/package IDs (base44/medo) vers le domaine canonique Cloud Run
  if (dbInstance.data.knowledgeBase) {
    const nextSite = normalizeLegacyVeenemUrl(dbInstance.data.knowledgeBase.officialSite);
    const nextApp = normalizeLegacyVeenemUrl(dbInstance.data.knowledgeBase.officialApp);
    if (nextSite && nextSite !== dbInstance.data.knowledgeBase.officialSite) {
      dbInstance.data.knowledgeBase.officialSite = nextSite;
      needsWrite = true;
    }
    if (nextApp && nextApp !== dbInstance.data.knowledgeBase.officialApp) {
      dbInstance.data.knowledgeBase.officialApp = nextApp;
      needsWrite = true;
    }
  }
  if (Array.isArray(dbInstance.data.bmtContents)) {
    for (const item of dbInstance.data.bmtContents) {
      const normalized = normalizeLegacyVeenemUrl(item.url);
      if (normalized && normalized !== item.url) {
        item.url = normalized;
        needsWrite = true;
      }
    }
  }
  if (dbInstance.data.distributionConfig) {
    const dc = dbInstance.data.distributionConfig;
    for (const key of ["web", "pwa", "android"] as const) {
      if (dc[key]?.url) {
        const normalized = normalizeLegacyVeenemUrl(dc[key].url);
        if (normalized && normalized !== dc[key].url) {
          dc[key].url = normalized;
          needsWrite = true;
        }
      }
    }
    if (dc.android && (!dc.android.package_id || dc.android.package_id === "com.blocmondetv26.medo")) {
      dc.android.package_id = PRIMARY_ANDROID_PACKAGE_ID;
      needsWrite = true;
    }
  }

  // Initialisation automatique des secrets cryptographiques internes côté serveur uniquement
  if (!dbInstance.data.automationState) {
    dbInstance.data.automationState = {
      internalSecrets: {},
      oauthConnections: {},
      campaigns: [],
      distributionPackages: { stores: {} },
    };
    needsWrite = true;
  }
  const secrets = dbInstance.data.automationState.internalSecrets || {};
  if (!secrets.sessionSigningSecret || !secrets.oauthStateSecret || !secrets.webhookHmacSecret) {
    dbInstance.data.automationState.internalSecrets = {
      sessionSigningSecret: secrets.sessionSigningSecret || crypto.randomBytes(32).toString("hex"),
      oauthStateSecret: secrets.oauthStateSecret || crypto.randomBytes(32).toString("hex"),
      webhookHmacSecret: secrets.webhookHmacSecret || crypto.randomBytes(32).toString("hex"),
      generatedAt: secrets.generatedAt || new Date().toISOString(),
    };
    needsWrite = true;
  }

  if (forceFlushNow) {
    await flushDatabaseNow();
  } else if (needsWrite) {
    await dbInstance.write();
  }

  return dbInstance;
}

export async function getConversation(conversationId: string, userId: string): Promise<StoredConversation | null> {
  const db = await getDatabase();
  const conv = db.data.conversations.find(
    (c: StoredConversation) => c.id === conversationId && c.userId === userId
  );
  return conv || null;
}

export async function listUserConversations(userId: string): Promise<{ id: string; title: string; updatedAt: string; messageCount: number }[]> {
  const db = await getDatabase();
  return db.data.conversations
    .filter((c: StoredConversation) => c.userId === userId)
    .map((c: StoredConversation) => ({
      id: c.id,
      title: c.title,
      updatedAt: c.updatedAt,
      messageCount: c.messages.length,
    }))
    .sort((a: any, b: any) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function saveConversation(
  conversationId: string,
  userId: string,
  title: string,
  messages: StoredMessage[]
): Promise<StoredConversation> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  let existing = db.data.conversations.find(
    (c: StoredConversation) => c.id === conversationId && c.userId === userId
  );

  if (existing) {
    existing.title = title || existing.title;
    existing.messages = messages;
    existing.updatedAt = now;
  } else {
    existing = {
      id: conversationId,
      userId,
      title: title || (messages[0]?.content?.slice(0, 45) + "...") || "Conversation Veenem",
      createdAt: now,
      updatedAt: now,
      messages,
    };
    db.data.conversations.push(existing);
  }

  await db.write();
  return existing;
}

export async function deleteConversation(conversationId: string, userId: string): Promise<boolean> {
  const db = await getDatabase();
  const initialLen = db.data.conversations.length;
  db.data.conversations = db.data.conversations.filter(
    (c: StoredConversation) => !(c.id === conversationId && c.userId === userId)
  );
  if (db.data.conversations.length !== initialLen) {
    await db.write();
    return true;
  }
  return false;
}

export async function updateConversationMessage(
  conversationId: string,
  userId: string,
  messageId: string,
  newContent: string
): Promise<{ success: boolean; conversation?: StoredConversation; error?: string }> {
  const db = await getDatabase();
  const conv = db.data.conversations.find(
    (c: StoredConversation) =>
      c.id === conversationId &&
      (c.userId === userId || userId === "anonymous_user" || c.userId === "anonymous_user")
  );
  if (!conv) {
    return { success: false, error: "Conversation non trouvée." };
  }
  const msg = conv.messages.find((m: StoredMessage) => m.id === messageId);
  if (!msg) {
    return { success: false, error: "Message introuvable dans cette conversation." };
  }
  if (msg.role !== "user") {
    return { success: false, error: "Seuls les messages envoyés par l'utilisateur peuvent être modifiés." };
  }
  msg.content = newContent;
  msg.editedAt = new Date().toISOString();
  conv.updatedAt = new Date().toISOString();
  await db.write();
  return { success: true, conversation: conv };
}

export async function recordSupervisionMetric(params: {
  mode: string;
  queryPreview: string;
  status?: InfoStatus;
  confidence?: ConfidenceLevel;
  sourcesCount?: number;
  sourcesLevels?: (1 | 2 | 3 | 4)[];
  isSuccess: boolean;
  durationMs?: number;
}) {
  const db = await getDatabase();
  db.data.metrics.totalQueries += 1;

  if (!params.isSuccess) {
    db.data.metrics.totalErrors += 1;
  }

  if (params.mode === "verify" || params.mode === "factcheck") {
    db.data.metrics.totalVerifications += 1;
  } else if (params.mode === "journaliste" || params.mode === "redaction") {
    db.data.metrics.totalArticlesGenerated += 1;
  } else if (params.mode === "journal_tv") {
    db.data.metrics.totalTvScriptsGenerated += 1;
  } else if (params.mode === "analyse_publication") {
    db.data.metrics.totalPublicationsAnalyzed += 1;
  }

  if (params.sourcesLevels && params.sourcesLevels.length > 0) {
    for (const lvl of params.sourcesLevels) {
      if (lvl === 1) db.data.metrics.sourcesUsedCount.level1 += 1;
      else if (lvl === 2) db.data.metrics.sourcesUsedCount.level2 += 1;
      else if (lvl === 3) db.data.metrics.sourcesUsedCount.level3 += 1;
      else if (lvl === 4) db.data.metrics.sourcesUsedCount.level4 += 1;
    }
  }

  const logEntry: ActivityLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
    timestamp: new Date().toISOString(),
    mode: params.mode,
    queryPreview: params.queryPreview.slice(0, 100),
    status: params.status,
    confidence: params.confidence,
    sourcesCount: params.sourcesCount || 0,
    isSuccess: params.isSuccess,
    durationMs: params.durationMs,
  };

  db.data.activityLogs.unshift(logEntry);
  // Keep last 100 logs
  if (db.data.activityLogs.length > 100) {
    db.data.activityLogs = db.data.activityLogs.slice(0, 100);
  }

  await db.write();
}

export async function getSupervisionMetrics() {
  const db = await getDatabase();
  return {
    metrics: db.data.metrics,
    recentLogs: db.data.activityLogs.slice(0, 25),
    totalSavedConversations: db.data.conversations.length,
    knowledgeBaseInfo: {
      name: db.data.knowledgeBase.fullName,
      rubrics: db.data.knowledgeBase.rubrics,
      institutions: db.data.knowledgeBase.certifiedInstitutions,
    },
    veilleStats: {
      totalItems: db.data.veilleAesItems?.length || 0,
      publishedCount: db.data.veilleAesItems?.filter((i: any) => i.facebookSyncStatus === "PUBLIÉ").length || 0,
      scheduledCount: db.data.veilleAesItems?.filter((i: any) => i.facebookSyncStatus === "PROGRAMMÉ").length || 0,
      config: db.data.veilleConfig,
      logs: db.data.veilleConfig?.facebook?.logs || [],
    },
  };
}

export async function getKnowledgeBase(): Promise<KnowledgeBaseData> {
  const db = await getDatabase();
  return db.data.knowledgeBase;
}

export async function getBmtContents(category?: string): Promise<BmtContentItem[]> {
  const db = await getDatabase();
  if (!db.data.bmtContents || db.data.bmtContents.length === 0) {
    db.data.bmtContents = DEFAULT_BMT_CONTENTS;
    await db.write();
  }
  const cleanList = (db.data.bmtContents || [])
    .filter((c: BmtContentItem) => !c.id.startsWith("bmt-alert-"))
    .map((c: BmtContentItem) => {
      const dateStr = (c.date || "").slice(0, 10);
      const isHistorical = dateStr && Date.now() - new Date(dateStr).getTime() > 72 * 3600 * 1000;
      return isHistorical && !c.title.startsWith("[Archive")
        ? { ...c, tags: [...(c.tags || []), "Archive"] }
        : c;
    });

  const sortedAggregated = [...(db.data.aggregatedNews || [])]
    .filter((n: AggregatedNewsItem) => n.verification_badge !== "INFOX OU FAUX" && n.source_type !== "RUMEUR")
    .sort((a: AggregatedNewsItem, b: AggregatedNewsItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  const freshRealItems: BmtContentItem[] = sortedAggregated
    .slice(0, 25)
    .map((n: AggregatedNewsItem) => ({
      id: `live-${n.id}`,
      title: n.title,
      category:
        n.source_type === "OFFICIEL"
          ? "Communiqué Officiel"
          : n.category === "Économie"
          ? "Économie"
          : (n.region || "").includes("AES") || (n.region || "").includes("Burkina") || (n.region || "").includes("Mali") || (n.region || "").includes("Niger")
          ? "AES"
          : "Actualités",
      date: (n.published_at || new Date().toISOString()).slice(0, 10),
      summary: n.summary,
      fullText: `${n.summary}\n\nSource : ${n.source_name}\nStatut : ${n.verification_badge || "EN COURS DE VÉRIFICATION"}\nLien : ${n.source_url}`,
      source: n.source_name,
      sourceLevel: n.source_type === "OFFICIEL" ? 1 : 2,
      url: n.source_url,
      tags: [n.region || n.country || "International", n.topic || n.category || "Actualités", n.verification_badge || "EN COURS DE VÉRIFICATION"].filter(Boolean),
    }));

  const merged = [...freshRealItems, ...cleanList];
  if (category) {
    return merged.filter((c: BmtContentItem) => c.category.toLowerCase() === category.toLowerCase());
  }
  return merged;
}

const searchBmtCache = new Map<string, { items: BmtContentItem[]; cachedAt: number }>();
const SEARCH_BMT_CACHE_TTL_MS = 45000;

export async function searchBmtContents(query: string): Promise<BmtContentItem[]> {
  const q = (query || "").toLowerCase().trim();
  if (!q) return [];

  const cached = searchBmtCache.get(q);
  if (cached && Date.now() - cached.cachedAt < SEARCH_BMT_CACHE_TTL_MS) {
    return cached.items;
  }

  const db = await getDatabase();
  if (!db.data.bmtContents || db.data.bmtContents.length === 0) {
    db.data.bmtContents = DEFAULT_BMT_CONTENTS;
  }

  const STOP_WORDS = new Set([
    "qui", "est", "des", "les", "une", "pour", "dans", "avec", "par", "sur",
    "que", "quoi", "quel", "quelle", "sont", "cette", "leur", "leurs", "mais",
    "tout", "tous", "fait", "plus", "etes", "vous", "nous", "comment", "expliquer",
    "expliquez", "moi", "dire", "pouvez", "savez", "actualite", "actualites", "info", "infos", "aujourdhui"
  ]);

  const normalizedQ = q.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const isFactCheckQuery = /infox|intox|rumeur|faux|fausse|dementi|verifier|verifie|authentique|vrai/i.test(normalizedQ);
  const keywords = normalizedQ
    .split(/\s+/)
    .map((w: string) => w.replace(/[^\w]/g, ""))
    .filter((w: string) => w.length > 2 && !STOP_WORDS.has(w));

  const seenTitles = new Set<string>();
  const allItems: Array<BmtContentItem & { _freshScoreBoost?: number; _isArchive?: boolean }> = [];

  const pushUnique = (item: BmtContentItem & { _freshScoreBoost?: number; _isArchive?: boolean }) => {
    const key = (item.title || "").toLowerCase().trim().slice(0, 90);
    if (!key || seenTitles.has(key)) return;
    seenTitles.add(key);
    allItems.push(item);
  };

  // 1. Actualités en temps réel (aggregatedNews)
  for (const n of db.data.aggregatedNews || []) {
    if (!isFactCheckQuery && (n.verification_badge === "INFOX OU FAUX" || n.source_type === "RUMEUR")) continue;
    const isOff = n.source_type === "OFFICIEL" || n.verification_badge === "VÉRIFIÉ";
    pushUnique({
      id: `live-${n.id}`,
      title: n.title,
      category: n.source_type === "OFFICIEL" ? "Communiqué Officiel" : (n.region || "").includes("AES") ? "AES" : "Actualités",
      date: (n.published_at || new Date().toISOString()).slice(0, 10),
      summary: n.summary,
      fullText: `${n.summary}\n\nSource : ${n.source_name}\nStatut : ${n.verification_badge || "EN COURS DE VÉRIFICATION"}\nLien : ${n.source_url}`,
      source: n.source_name,
      sourceLevel: isOff ? 1 : 2,
      url: n.source_url,
      tags: [n.region || n.country || "International", n.topic || n.category || "Actualités", n.verification_badge || "EN COURS DE VÉRIFICATION"].filter(Boolean),
      _freshScoreBoost: isOff ? 4 : 2,
      _isArchive: false,
    });
  }

  // 2. Alertes certifiées (realAlerts)
  for (const a of db.data.realAlerts || []) {
    if (!isFactCheckQuery && (a.verification_badge === "INFOX OU FAUX" || a.verification_status === "disputed")) continue;
    pushUnique({
      id: `alert-${a.id}`,
      title: a.title,
      category: (a.country || "").includes("AES") ? "AES" : "Actualités",
      date: (a.published_at || new Date().toISOString()).slice(0, 10),
      summary: a.summary,
      fullText: `${a.summary}\n\nSource : ${a.source_name}\nNiveau : ${a.level}\nStatut : ${a.verification_badge || "EN COURS DE VÉRIFICATION"}\nLien : ${a.source_url}`,
      source: a.source_name,
      sourceLevel: a.source_type === "officielle" ? 1 : 2,
      url: a.source_url,
      tags: [a.country || "International", a.category || "Actualités", a.verification_badge || "EN COURS DE VÉRIFICATION"].filter(Boolean),
      _freshScoreBoost: 3,
      _isArchive: Boolean(a.archived_at),
    });
  }

  // 3. Veille médiatique AES (RTB, ORTM, AIB, AMAP, ANP, Télé Sahel, Présidence du Faso...)
  for (const m of db.data.aesMediaItems || []) {
    const transcriptSnippet = m.transcript?.faithfulSummary || m.summary || "";
    const statusLabel = m.verificationStatus || m.verificationMention || "EN COURS DE VÉRIFICATION";
    pushUnique({
      id: `aesm-${m.id}`,
      title: m.title,
      category: m.format === "institution" || m.category === "Communiqué officiel" ? "Communiqué Officiel" : "AES",
      date: (m.publishedAt || new Date().toISOString()).slice(0, 10),
      summary: transcriptSnippet,
      fullText: `${transcriptSnippet}\n\nMédia : ${m.sourceName} (${m.country})\nCatégorie : ${m.category}\nStatut : ${statusLabel}\nLien : ${m.url}`,
      source: m.sourceName,
      sourceLevel: m.sector === "public" ? 1 : 2,
      url: m.url,
      tags: [m.country, m.category, m.format, statusLabel].filter(Boolean),
      _freshScoreBoost: m.sector === "public" ? 4 : 3,
      _isArchive: Boolean(m.archivedAt),
    });
  }

  // 4. Veille institutionnelle & réalisations AES
  for (const v of db.data.veilleAesItems || []) {
    pushUnique({
      id: `veille-${v.id}`,
      title: v.title,
      category: "AES",
      date: (v.date || v.lastVerifiedAt || "").slice(0, 10),
      summary: v.summary,
      fullText: `${v.summary}\n${v.details || ""}\nStatut : ${v.verificationStatus || "VÉRIFIÉ"}`,
      source: v.sources?.[0]?.name || "Veille Officielle AES",
      sourceLevel: 1,
      url: v.sources?.[0]?.url || "",
      tags: [v.country, v.category, "AES", "VÉRIFIÉ"].filter(Boolean),
      _freshScoreBoost: 2,
      _isArchive: false,
    });
  }

  // 5. Dossiers de référence & archives (strictement marqués avec leur date)
  for (const c of db.data.bmtContents || []) {
    if (c.id.startsWith("bmt-alert-")) continue;
    const isOld = c.date && Date.now() - new Date(c.date).getTime() > 72 * 3600 * 1000;
    pushUnique({
      ...c,
      tags: isOld ? [...(c.tags || []), "Archive"] : c.tags,
      _freshScoreBoost: isOld ? -1 : 1,
      _isArchive: Boolean(isOld),
    });
  }

  for (const arch of (db.data.newsArchives || []).slice(0, 120)) {
    if (!isFactCheckQuery && (arch.verification_badge === "INFOX OU FAUX" || arch.source_type === "RUMEUR")) continue;
    pushUnique({
      id: `arch-${arch.id}`,
      title: `[Archive] ${arch.title}`,
      category: arch.source_type === "OFFICIEL" ? "Communiqué Officiel" : "Actualités",
      date: (arch.published_at || "").slice(0, 10),
      summary: arch.summary,
      fullText: `[Archive du ${(arch.published_at || "").slice(0, 10)}] ${arch.summary}\nSource : ${arch.source_name}\nStatut : ${arch.verification_badge || "VÉRIFIÉ"}`,
      source: arch.source_name,
      sourceLevel: arch.source_type === "OFFICIEL" ? 1 : 2,
      url: arch.source_url,
      tags: [arch.region || arch.country || "International", "Archive"].filter(Boolean),
      _freshScoreBoost: -1,
      _isArchive: true,
    });
  }

  if (keywords.length === 0) {
    // Requête générale sur les actualités du jour -> uniquement les éléments non archivés récents
    return allItems.filter((i) => !i._isArchive).slice(0, 10);
  }

  const scored = allItems
    .map((item) => {
      const titleNorm = (item.title || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const bodyNorm = `${item.summary} ${item.category} ${item.source} ${item.tags.join(" ")}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
      let hits = 0;
      for (const kw of keywords) {
        if (titleNorm.includes(kw)) hits += 2;
        else if (bodyNorm.includes(kw)) hits += 1;
      }
      const isLive = item.id.startsWith("live-") || item.id.startsWith("alert-") || item.id.startsWith("aesm-");
      const dateScore = new Date(item.date || 0).getTime() || 0;
      const rank = hits * 10 + (item._freshScoreBoost || 0);
      return { item, hits, rank, isLive, dateScore };
    })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      if (b.isLive !== a.isLive) return b.isLive ? 1 : -1;
      return b.dateScore - a.dateScore;
    });

  const results = scored.slice(0, 12).map((s) => s.item);
  if (searchBmtCache.size >= 64) {
    const oldestKey = searchBmtCache.keys().next().value;
    if (oldestKey !== undefined) searchBmtCache.delete(oldestKey);
  }
  searchBmtCache.set(q, { items: results, cachedAt: Date.now() });
  return results;
}

export async function getSocialIntegrations(): Promise<SocialPlatformConfig[]> {
  const db = await getDatabase();
  if (!db.data.socialIntegrations || db.data.socialIntegrations.length === 0) {
    db.data.socialIntegrations = DEFAULT_SOCIAL_INTEGRATIONS;
    await db.write();
  }
  return db.data.socialIntegrations;
}

export async function getWorkflowItems(): Promise<EditorialWorkflowItem[]> {
  const db = await getDatabase();
  return db.data.workflowItems || [];
}

export async function saveWorkflowItem(item: {
  title: string;
  content: string;
  format: string;
  targetPlatforms: string[];
  author?: string;
  notes?: string;
}): Promise<EditorialWorkflowItem> {
  const db = await getDatabase();
  if (!db.data.workflowItems) {
    db.data.workflowItems = [];
  }
  const now = new Date().toISOString();
  const newItem: EditorialWorkflowItem = {
    id: `wf-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    title: item.title,
    content: item.content,
    format: item.format,
    status: "BROUILLON",
    createdAt: now,
    updatedAt: now,
    targetPlatforms: item.targetPlatforms || [],
    author: item.author || "Rédaction Veenem — BlocMonde TV 26",
    notes: item.notes,
  };
  db.data.workflowItems.unshift(newItem);
  await db.write();
  return newItem;
}

export async function updateWorkflowItemStatus(
  id: string,
  status: "BROUILLON" | "VÉRIFICATION" | "VALIDATION" | "PUBLIÉ",
  notes?: string,
  validatedBy?: string
): Promise<EditorialWorkflowItem | null> {
  const db = await getDatabase();
  if (!db.data.workflowItems) return null;
  const item = db.data.workflowItems.find((w: EditorialWorkflowItem) => w.id === id);
  if (!item) return null;

  item.status = status;
  item.updatedAt = new Date().toISOString();
  if (notes) item.notes = notes;
  if (validatedBy) item.validatedBy = validatedBy;

  await db.write();
  return item;
}

export async function getCitizenReports(): Promise<CitizenReportItem[]> {
  const db = await getDatabase();
  return db.data.citizenReports || [];
}

export async function saveCitizenReport(report: {
  url?: string;
  claim: string;
  category: "Politique" | "Sécurité" | "International" | "Économie" | "Société" | "Santé" | "Technologie" | "Autre";
  status: "VÉRIFIÉ" | "INFOX / FAUX" | "EN COURS";
  analysis?: string;
  confirmedElements?: string[];
  unconfirmedElements?: string[];
  sources?: string[];
}): Promise<CitizenReportItem> {
  const db = await getDatabase();
  if (!db.data.citizenReports) {
    db.data.citizenReports = [];
  }
  const now = new Date().toISOString();
  const newReport: CitizenReportItem = {
    id: `cr-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    url: report.url,
    claim: report.claim,
    category: report.category,
    status: report.status,
    analysis: report.analysis,
    confirmedElements: report.confirmedElements || [],
    unconfirmedElements: report.unconfirmedElements || [],
    sources: report.sources || ["Rédaction Veenem — BlocMonde TV 26"],
    createdAt: now,
    verifiedAt: now,
  };
  db.data.citizenReports.unshift(newReport);
  await db.write();
  return newReport;
}

export async function getVeilleConfig(): Promise<VeilleConfig> {
  const db = await getDatabase();
  return db.data.veilleConfig || DEFAULT_VEILLE_CONFIG;
}

export async function updateVeilleConfig(updates: Partial<VeilleConfig>): Promise<VeilleConfig> {
  const db = await getDatabase();
  db.data.veilleConfig = {
    ...db.data.veilleConfig,
    ...updates,
    facebook: {
      ...db.data.veilleConfig?.facebook,
      ...(updates.facebook || {}),
    },
    slotTimes: {
      ...db.data.veilleConfig?.slotTimes,
      ...(updates.slotTimes || {}),
    },
  };
  await db.write();
  return db.data.veilleConfig;
}

export async function addVeilleFacebookLog(
  type: "SUCCESS" | "ERROR" | "WARNING" | "INFO",
  message: string,
  itemTitle?: string
) {
  const db = await getDatabase();
  if (!db.data.veilleConfig) {
    db.data.veilleConfig = DEFAULT_VEILLE_CONFIG;
  }
  if (!db.data.veilleConfig.facebook.logs) {
    db.data.veilleConfig.facebook.logs = [];
  }
  const log = {
    id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    timestamp: new Date().toISOString(),
    type,
    message,
    itemTitle,
  };
  db.data.veilleConfig.facebook.logs.unshift(log);
  // Keep last 50 logs
  if (db.data.veilleConfig.facebook.logs.length > 50) {
    db.data.veilleConfig.facebook.logs = db.data.veilleConfig.facebook.logs.slice(0, 50);
  }
  await db.write();
  return log;
}

export async function getVeilleAesItems(filters?: {
  country?: string;
  category?: string;
  nature?: string;
  verificationStatus?: string;
  facebookSyncStatus?: string;
  search?: string;
}): Promise<VeilleAesItem[]> {
  const db = await getDatabase();
  let items: VeilleAesItem[] = db.data.veilleAesItems || [];

  if (filters?.country && filters.country !== "TOUS") {
    items = items.filter((item: VeilleAesItem) => item.country === filters.country);
  }
  if (filters?.category && filters.category !== "TOUTES") {
    items = items.filter((item: VeilleAesItem) => item.category === filters.category);
  }
  if (filters?.nature && filters.nature !== "TOUTES") {
    items = items.filter((item: VeilleAesItem) => item.nature === filters.nature);
  }
  if (filters?.verificationStatus && filters.verificationStatus !== "TOUS") {
    items = items.filter((item: VeilleAesItem) => item.verificationStatus === filters.verificationStatus);
  }
  if (filters?.facebookSyncStatus && filters.facebookSyncStatus !== "TOUS") {
    items = items.filter((item: VeilleAesItem) => item.facebookSyncStatus === filters.facebookSyncStatus);
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.toLowerCase();
    items = items.filter(
      (item: VeilleAesItem) =>
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        (item.details && item.details.toLowerCase().includes(q)) ||
        (item.confirmedElements && item.confirmedElements.some(e => e.toLowerCase().includes(q)))
    );
  }

  // Sort descending by date
  return [...items].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

export async function saveVeilleAesItem(
  item: Omit<VeilleAesItem, "id" | "createdAt" | "lastVerifiedAt" | "lastUpdatedAt">
): Promise<{ item: VeilleAesItem; isDuplicateMerged: boolean }> {
  const db = await getDatabase();
  if (!db.data.veilleAesItems) {
    db.data.veilleAesItems = [];
  }
  const now = new Date().toISOString();

  // Deduplication per Section 24 & 32:
  // Ne pas créer de doublon. Si le sujet existe déjà, mettre à jour la fiche existante.
  const cleanTitle = item.title.toLowerCase().trim();
  const existing = db.data.veilleAesItems.find((existingItem: VeilleAesItem) => {
    const existingTitle = existingItem.title.toLowerCase().trim();
    if (existingTitle === cleanTitle) return true;
    if (existingItem.country === item.country && existingItem.category === item.category) {
      const wordsA = new Set(cleanTitle.split(/\s+/).filter((w: string) => w.length > 4));
      const wordsB = new Set(existingTitle.split(/\s+/).filter((w: string) => w.length > 4));
      let intersection = 0;
      wordsA.forEach((w: string) => {
        if (wordsB.has(w)) intersection++;
      });
      if (wordsA.size > 0 && intersection / Math.min(wordsA.size, wordsB.size) >= 0.7) {
        return true;
      }
    }
    return false;
  });

  if (existing) {
    existing.summary = item.summary || existing.summary;
    existing.details = item.details || existing.details;
    if (item.availableData) existing.availableData = item.availableData;
    if (item.nature) existing.nature = item.nature;
    if (item.verificationStatus) existing.verificationStatus = item.verificationStatus;
    if (item.confirmedElements && item.confirmedElements.length > 0) {
      existing.confirmedElements = Array.from(new Set([...(existing.confirmedElements || []), ...item.confirmedElements]));
    }
    if (item.sources && item.sources.length > 0) {
      item.sources.forEach((s) => {
        if (!existing.sources.some((es: any) => es.name.toLowerCase() === s.name.toLowerCase())) {
          existing.sources.push(s);
        }
      });
    }
    existing.lastUpdatedAt = now;
    existing.lastVerifiedAt = now;
    existing.formattedPublicationText = formatBmt26Publication(existing);
    await db.write();
    return { item: existing, isDuplicateMerged: true };
  }

  const newItem: VeilleAesItem = {
    ...item,
    id: `v-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    nature: item.nature || "Fait confirmé",
    verificationStatus: item.verificationStatus || "OFFICIELLE",
    confirmedElements: item.confirmedElements || [],
    availableData: item.availableData || "",
    sources: item.sources || [],
    facebookSyncStatus: item.facebookSyncStatus || "PROGRAMMÉ",
    slotType: item.slotType || (item.country === "Burkina Faso" ? "PUBLICATION_1_BF" : item.country === "AES (Alliance des États du Sahel)" ? "PUBLICATION_3_SYNTHESE" : "PUBLICATION_2_AES"),
    publishedAtSlot: item.publishedAtSlot || "MATIN (08h)",
    lastVerifiedAt: now,
    lastUpdatedAt: now,
    createdAt: now,
  };

  newItem.formattedPublicationText = formatBmt26Publication(newItem);

  db.data.veilleAesItems.unshift(newItem);
  await db.write();
  return { item: newItem, isDuplicateMerged: false };
}

export async function updateVeilleItem(id: string, updates: Partial<VeilleAesItem>): Promise<VeilleAesItem | null> {
  const db = await getDatabase();
  if (!db.data.veilleAesItems) return null;
  const index = db.data.veilleAesItems.findIndex((v: VeilleAesItem) => v.id === id);
  if (index === -1) return null;

  const now = new Date().toISOString();
  db.data.veilleAesItems[index] = {
    ...db.data.veilleAesItems[index],
    ...updates,
    lastUpdatedAt: now,
  };

  if (!updates.formattedPublicationText) {
    db.data.veilleAesItems[index].formattedPublicationText = formatBmt26Publication(db.data.veilleAesItems[index]);
  }

  await db.write();
  return db.data.veilleAesItems[index];
}

export async function deleteVeilleItem(id: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.veilleAesItems) return false;
  const initialLength = db.data.veilleAesItems.length;
  db.data.veilleAesItems = db.data.veilleAesItems.filter((v: VeilleAesItem) => v.id !== id);
  if (db.data.veilleAesItems.length !== initialLength) {
    await db.write();
    return true;
  }
  return false;
}

export async function verifyVeilleItem(
  id: string,
  verificationStatus: VeilleAesItem["verificationStatus"],
  confirmedElements?: string[],
  verificationNotes?: string
): Promise<VeilleAesItem | null> {
  const db = await getDatabase();
  if (!db.data.veilleAesItems) return null;
  const item = db.data.veilleAesItems.find((v: VeilleAesItem) => v.id === id);
  if (!item) return null;

  item.verificationStatus = verificationStatus;
  if (confirmedElements) item.confirmedElements = confirmedElements;
  if (verificationNotes) item.verificationNotes = verificationNotes;
  item.lastVerifiedAt = new Date().toISOString();
  item.lastUpdatedAt = new Date().toISOString();
  item.formattedPublicationText = formatBmt26Publication(item);

  await db.write();
  return item;
}

export async function publishVeilleItemFacebook(
  id: string,
  slot?: "MATIN (08h)" | "MIDI (13h)" | "SOIR (19h)"
): Promise<{ success: boolean; item?: VeilleAesItem; message: string; fbPostId?: string }> {
  const db = await getDatabase();
  if (!db.data.veilleAesItems) return { success: false, message: "Base introuvable" };
  const item = db.data.veilleAesItems.find((v: VeilleAesItem) => v.id === id);
  if (!item) return { success: false, message: "Élément introuvable" };

  // Verification charter constraint: Never publish unverified or false items
  if (item.verificationStatus === "CONTESTÉE" || item.verificationStatus === "FAUSSE / DÉMENTIE") {
    return {
      success: false,
      message: `Publication refusée : le statut de l'information est ${item.verificationStatus}. La charte éditoriale interdit sa diffusion.`,
    };
  }

  const fbToken = (process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "").trim();
  const fbPageId = (process.env.FACEBOOK_PAGE_ID || "me").trim();
  if (!fbToken) {
    return {
      success: false,
      message: "Publication directe Facebook non configurée (variable serveur FACEBOOK_PAGE_ACCESS_TOKEN requise).",
    };
  }

  const messageText = formatBmt26Publication(item);
  const graphRes = await fetch(`https://graph.facebook.com/v19.0/${encodeURIComponent(fbPageId)}/feed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: messageText, access_token: fbToken }),
  });
  const graphData = (await graphRes.json()) as { id?: string; error?: { message?: string } };
  if (!graphRes.ok || !graphData.id) {
    return {
      success: false,
      message: graphData?.error?.message || "Échec de publication sur l'API Graph Facebook.",
    };
  }

  const fbPostId = graphData.id;
  item.facebookSyncStatus = "PUBLIÉ";
  item.facebookPostId = fbPostId;
  if (slot) item.publishedAtSlot = slot;
  item.lastUpdatedAt = new Date().toISOString();

  await addVeilleFacebookLog(
    "SUCCESS",
    `Publication officielle diffusée sur Facebook (${slot || item.publishedAtSlot || "Créneau programmé"}). ID Facebook : ${fbPostId}`,
    item.title
  );

  await db.write();
  return { success: true, item, message: "Publication diffusée avec succès sur Facebook", fbPostId };
}

// ==========================================
// BROADCAST ALERTS & ADMIN TELEMETRY
// ==========================================

export async function getBroadcastAlerts(activeOnly = false): Promise<BroadcastAlert[]> {
  const db = await getDatabase();
  const manualAlerts: BroadcastAlert[] = db.data.broadcastAlerts || [];
  if (!activeOnly) {
    return [...manualAlerts].sort(
      (a: BroadcastAlert, b: BroadcastAlert) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  // Pour l'affichage public en direct (Accueil, Tableau de bord, Bannière flottante),
  // fusionner les annonces administrateur actives avec les alertes temps réel synchronisées
  // afin que les utilisateurs ordinaires voient toujours les dépêches actuelles en priorité.
  const activeManual = manualAlerts.filter((a: BroadcastAlert) => a.active);
  const seenIds = new Set<string>(activeManual.map((a) => a.id));
  const seenTitles = new Set<string>(activeManual.map((a) => a.title.toLowerCase().trim()));

  const sortedRealAlerts = [...(db.data.realAlerts || [])]
    .filter(
      (a: RealAlertItem) =>
        a.status === "published" &&
        a.verification_badge !== "INFOX OU FAUX" &&
        a.verification_status !== "disputed"
    )
    .sort((a: RealAlertItem, b: RealAlertItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

  const priorityRealAlerts = sortedRealAlerts.filter(
    (a) => a.level === "DERNIERE_MINUTE" || a.level === "URGENT" || a.verification_badge === "VÉRIFIÉ"
  );
  const candidateRealAlerts = (priorityRealAlerts.length > 0 ? priorityRealAlerts : sortedRealAlerts).slice(0, 10);

  const mappedRealAlerts: BroadcastAlert[] = [];
  for (const a of candidateRealAlerts) {
    const cleanTitle = (a.title || "").toLowerCase().trim();
    if (!cleanTitle || seenIds.has(a.id) || seenTitles.has(cleanTitle)) continue;
    seenIds.add(a.id);
    seenTitles.add(cleanTitle);

    const mappedType: AlertUrgency =
      a.level === "DERNIERE_MINUTE" ? "breaking" : a.level === "URGENT" ? "urgent" : "info";
    const summaryText =
      a.summary && a.summary !== "Résumé non disponible."
        ? a.summary
        : `${a.verification_badge || "VÉRIFIÉ"} • Source : ${a.source_name}`;

    mappedRealAlerts.push({
      id: a.id,
      title: a.title,
      message: summaryText,
      type: mappedType,
      category: a.country || a.category || "International",
      channels: ["in_app"],
      author: `${a.source_name || "Rédaction BMT26"}${a.verification_badge ? ` [${a.verification_badge}]` : ""}`,
      createdAt: a.published_at || a.retrieved_at,
      active: true,
      viewsCount: 0,
      url: "/?tab=alerts",
    });
  }

  return [...mappedRealAlerts, ...activeManual]
    .sort((a: BroadcastAlert, b: BroadcastAlert) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 12);
}

export async function createBroadcastAlert(payload: {
  title: string;
  message: string;
  type: AlertUrgency;
  category?: string;
  channels: ("push" | "in_app" | "sms")[];
  smsConfig?: BroadcastAlert["smsConfig"];
  author?: string;
  url?: string;
}): Promise<BroadcastAlert> {
  const db = await getDatabase();
  if (!db.data.broadcastAlerts) {
    db.data.broadcastAlerts = [];
  }

  const newAlert: BroadcastAlert = {
    id: `alert-${Date.now()}`,
    title: payload.title,
    message: payload.message,
    type: payload.type || "urgent",
    category: payload.category || "Burkina Faso",
    channels: payload.channels || ["in_app", "push"],
    smsConfig: payload.smsConfig,
    author: payload.author || "Administration Centrale — BlocMonde TV 26",
    createdAt: new Date().toISOString(),
    active: true,
    viewsCount: 0,
    url: payload.url,
  };

  db.data.broadcastAlerts.unshift(newAlert);

  // Update telemetry counters
  if (!db.data.adminStats) {
    db.data.adminStats = { ...DEFAULT_ADMIN_STATS };
  }
  db.data.adminStats.totalBroadcasts = (db.data.adminStats.totalBroadcasts || 0) + 1;
  db.data.adminStats.lastBroadcastAt = newAlert.createdAt;
  
  if (payload.channels.includes("push") || payload.channels.includes("in_app")) {
    db.data.adminStats.notificationsSentCount = (db.data.adminStats.notificationsSentCount || 0) + (db.data.adminStats.activeUsersCount || 0);
  }
  if (payload.channels.includes("sms")) {
    db.data.adminStats.smsBroadcastsCount = (db.data.adminStats.smsBroadcastsCount || 0) + 1;
  }

  await db.write();
  return newAlert;
}

export async function updateBroadcastAlert(id: string, updates: Partial<BroadcastAlert>): Promise<BroadcastAlert | null> {
  const db = await getDatabase();
  if (!db.data.broadcastAlerts) return null;
  const alert = db.data.broadcastAlerts.find((a: BroadcastAlert) => a.id === id);
  if (!alert) return null;

  Object.assign(alert, updates);
  await db.write();
  return alert;
}

export async function deleteBroadcastAlert(id: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.broadcastAlerts) return false;
  const initialLength = db.data.broadcastAlerts.length;
  db.data.broadcastAlerts = db.data.broadcastAlerts.filter((a: BroadcastAlert) => a.id !== id);
  if (db.data.broadcastAlerts.length !== initialLength) {
    await db.write();
    return true;
  }
  return false;
}

export async function incrementBroadcastView(id: string): Promise<void> {
  const db = await getDatabase();
  if (!db.data.broadcastAlerts) return;
  const alert = db.data.broadcastAlerts.find((a: BroadcastAlert) => a.id === id);
  if (alert) {
    alert.viewsCount = (alert.viewsCount || 0) + 1;
    await db.write();
  }
}

export async function getAdminStats(): Promise<AdminStats> {
  const db = await getDatabase();
  const now = new Date();
  const oneDayAgoMs = now.getTime() - 24 * 60 * 60 * 1000;

  // Real users metrics from stored database
  const allUsers: StoredAppUser[] = db.data.users || [];
  const registeredCount = allUsers.length;
  const activeCount = allUsers.filter((u: StoredAppUser) => u.status === "active").length;
  const suspendedCount = allUsers.filter((u: StoredAppUser) => u.status === "suspended").length;
  const adminsCount = allUsers.filter(
    (u: StoredAppUser) => u.role === "principal_admin" || u.role === "admin"
  ).length;
  const recentlyConnectedCount = allUsers.filter(
    (u: StoredAppUser) => u.lastLoginAt && new Date(u.lastLoginAt).getTime() > oneDayAgoMs
  ).length;

  // Guest users metrics from tracked guest sessions
  const guestSessionsCount = (db.data.guestSessions || []).length;

  // Real PWA installs recorded
  const pwaInstallCount = db.data.adminStats?.pwaInstallCount || 0;
  const pwaPromptShownCount = db.data.adminStats?.pwaPromptShownCount || 0;

  // Broadcasts and Real Alerts count
  const allBroadcasts: BroadcastAlert[] = db.data.broadcastAlerts || [];
  const totalBroadcasts = allBroadcasts.length;
  const smsBroadcasts = allBroadcasts.filter((b: BroadcastAlert) => b.channels?.includes("sms")).length;
  const allRealAlerts: RealAlertItem[] = db.data.realAlerts || [];
  const realAlertsPublished = allRealAlerts.filter(
    (a: RealAlertItem) => a.status === "published" || (a.sent_count && a.sent_count > 0)
  ).length;

  // Notifications actually sent
  let notificationsSentTotal = 0;
  allRealAlerts.forEach((a: RealAlertItem) => {
    notificationsSentTotal += a.sent_count || 0;
  });

  const lastBroadcast = allBroadcasts.length > 0 ? allBroadcasts[0].createdAt : undefined;

  // Recent audit log activity in last 24h
  const allAudit: AdminAuditLog[] = db.data.adminAuditLogs || [];
  const recentAuditCount = allAudit.filter(
    (log: AdminAuditLog) => new Date(log.timestamp).getTime() > oneDayAgoMs
  ).length;

  const computedStats: AdminStats = {
    activeUsersCount: activeCount,
    guestUsersCount: guestSessionsCount,
    registeredUsersCount: registeredCount,
    recentlyConnectedUsersCount: recentlyConnectedCount,
    pwaInstallCount,
    pwaPromptShownCount,
    notificationsSentCount: notificationsSentTotal,
    smsBroadcastsCount: smsBroadcasts,
    totalBroadcasts,
    realAlertsCount: realAlertsPublished,
    suspendedUsersCount: suspendedCount,
    adminsCount,
    engineStatus: "Opérationnel",
    recentActivityCount: recentAuditCount,
    lastBroadcastAt: lastBroadcast,
    lastTelemetryPing: now.toISOString(),
    lastSyncAt: now.toISOString(),
  };

  db.data.adminStats = computedStats;
  await db.write();
  return computedStats;
}

// ==========================================
// RBAC, AUDIT LOGS, AND ADMIN SECURITY
// ==========================================

export async function getStoredUsers(): Promise<StoredAppUser[]> {
  const db = await getDatabase();
  return db.data.users || [];
}

export async function getStoredUserById(id: string): Promise<StoredAppUser | null> {
  const db = await getDatabase();
  const user = (db.data.users || []).find((u: StoredAppUser) => u.id === id);
  return user || null;
}

export async function getStoredUserByEmail(email: string): Promise<StoredAppUser | null> {
  const db = await getDatabase();
  const cleanEmail = email.trim().toLowerCase();
  const user = (db.data.users || []).find(
    (u: StoredAppUser) => u.email.toLowerCase() === cleanEmail
  );
  return user || null;
}

export async function upsertStoredUser(userData: {
  id: string;
  email: string;
  displayName?: string;
  role?: UserRole;
  passwordHash?: string;
}): Promise<StoredAppUser> {
  const db = await getDatabase();
  if (!db.data.users) db.data.users = [];

  const existingIdx = db.data.users.findIndex(
    (u: StoredAppUser) => u.id === userData.id || u.email.toLowerCase() === userData.email.toLowerCase()
  );

  const defaultPerms: Record<UserRole, AdminPermission[]> = {
    principal_admin: [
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
    admin: [
      "view_dashboard",
      "view_users",
      "manage_users",
      "send_alerts",
      "publish_broadcast",
      "view_audit_logs",
    ],
    moderator: ["view_dashboard", "view_users", "send_alerts", "publish_broadcast"],
    user: [],
  };

  const isPrincipal =
    userData.email.toLowerCase() === "alasslcrking@gmail.com" || userData.role === "principal_admin";
  const role: UserRole = isPrincipal ? "principal_admin" : userData.role || "user";
  const permissions = defaultPerms[role];

  if (existingIdx >= 0) {
    const existing = db.data.users[existingIdx];
    existing.email = userData.email;
    if (userData.displayName) existing.displayName = userData.displayName;
    if (userData.passwordHash) existing.passwordHash = userData.passwordHash;
    if (isPrincipal) {
      existing.role = "principal_admin";
      existing.permissions = defaultPerms.principal_admin;
      existing.isPrincipalAdmin = true;
    }
    existing.updatedAt = new Date().toISOString();
    await db.write();
    return existing;
  }

  const newUser: StoredAppUser = {
    id: userData.id,
    email: userData.email,
    displayName: userData.displayName || userData.email.split("@")[0],
    role,
    permissions,
    status: "active",
    passwordHash: userData.passwordHash,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    isPrincipalAdmin: isPrincipal,
  };

  db.data.users.push(newUser);
  await db.write();
  return newUser;
}

export async function updateStoredUserRole(
  id: string,
  newRole: UserRole,
  actorEmail: string
): Promise<StoredAppUser | null> {
  const db = await getDatabase();
  const user = (db.data.users || []).find((u: StoredAppUser) => u.id === id);
  if (!user) return null;

  if (user.isPrincipalAdmin && newRole !== "principal_admin") {
    throw new Error("Impossible de rétrograder le compte administrateur principal.");
  }

  const defaultPerms: Record<UserRole, AdminPermission[]> = {
    principal_admin: [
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
    admin: [
      "view_dashboard",
      "view_users",
      "manage_users",
      "send_alerts",
      "publish_broadcast",
      "view_audit_logs",
    ],
    moderator: ["view_dashboard", "view_users", "send_alerts", "publish_broadcast"],
    user: [],
  };

  user.role = newRole;
  user.permissions = defaultPerms[newRole];
  user.updatedAt = new Date().toISOString();

  await recordAdminAuditLog({
    adminId: id,
    adminEmail: actorEmail,
    action: "user_role_changed",
    target: user.email,
    details: `Attribution du rôle ${newRole} à l'utilisateur ${user.email}`,
    result: "success",
  });

  await db.write();
  return user;
}

export async function setStoredUserStatus(
  id: string,
  status: "active" | "suspended" | "deleted",
  actorEmail: string
): Promise<StoredAppUser | null> {
  const db = await getDatabase();
  const user = (db.data.users || []).find((u: StoredAppUser) => u.id === id);
  if (!user) return null;

  if (user.isPrincipalAdmin && (status === "suspended" || status === "deleted")) {
    throw new Error("Impossible de suspendre ou supprimer le compte administrateur principal.");
  }

  user.status = status;
  if (status === "deleted") {
    user.deletedAt = new Date().toISOString();
  } else {
    delete user.deletedAt;
  }
  user.updatedAt = new Date().toISOString();

  await recordAdminAuditLog({
    adminId: id,
    adminEmail: actorEmail,
    action: status === "suspended" ? "user_suspended" : status === "deleted" ? "user_deleted_soft" : "user_reactivated",
    target: user.email,
    details: `Compte ${user.email} passé au statut ${status}`,
    result: "success",
  });

  await db.write();
  return user;
}

export async function deleteStoredUser(id: string, actorEmail: string): Promise<boolean> {
  const db = await getDatabase();
  const user = (db.data.users || []).find((u: StoredAppUser) => u.id === id);
  if (!user) return false;
  if (user.isPrincipalAdmin) {
    throw new Error("Impossible de supprimer le compte administrateur principal.");
  }

  db.data.users = db.data.users.filter((u: StoredAppUser) => u.id !== id);

  await recordAdminAuditLog({
    adminId: id,
    adminEmail: actorEmail,
    action: "user_deleted",
    target: user.email,
    details: `Suppression du compte utilisateur ${user.email}`,
    result: "success",
  });

  await db.write();
  return true;
}

export async function recordAdminAuditLog(
  log: Omit<AdminAuditLog, "id" | "timestamp">
): Promise<AdminAuditLog> {
  const db = await getDatabase();
  if (!db.data.adminAuditLogs) db.data.adminAuditLogs = [];

  const entry: AdminAuditLog = {
    id: `audit_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    ...log,
    timestamp: new Date().toISOString(),
  };

  db.data.adminAuditLogs.unshift(entry);
  if (db.data.adminAuditLogs.length > 500) {
    db.data.adminAuditLogs = db.data.adminAuditLogs.slice(0, 500);
  }

  await db.write();
  return entry;
}

export async function getAdminAuditLogs(filters?: {
  action?: string;
  adminEmail?: string;
  limit?: number;
}): Promise<AdminAuditLog[]> {
  const db = await getDatabase();
  let logs: AdminAuditLog[] = db.data.adminAuditLogs || [];

  if (filters?.action) {
    logs = logs.filter((l: AdminAuditLog) => l.action.toLowerCase().includes(filters.action!.toLowerCase()));
  }
  if (filters?.adminEmail) {
    logs = logs.filter((l: AdminAuditLog) => l.adminEmail.toLowerCase().includes(filters.adminEmail!.toLowerCase()));
  }

  const limitNum = filters?.limit || 100;
  return logs.slice(0, limitNum);
}

export async function getGlobalSettings(): Promise<GlobalSettings> {
  const db = await getDatabase();
  if (!db.data.globalSettings) {
    db.data.globalSettings = {
      public_access: true,
      maintenanceMessage: "Maintenance souveraine de la plateforme VEENEM — BlocMonde TV 26.",
      updatedAt: new Date().toISOString(),
      updatedBy: "Système",
    };
    await db.write();
  }
  return db.data.globalSettings;
}

export async function updateGlobalSettings(
  settings: Partial<GlobalSettings>,
  updatedBy: string
): Promise<GlobalSettings> {
  const db = await getDatabase();
  if (!db.data.globalSettings) {
    db.data.globalSettings = {
      public_access: true,
      maintenanceMessage: "Maintenance souveraine de la plateforme VEENEM — BlocMonde TV 26.",
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
  }

  Object.assign(db.data.globalSettings, settings, {
    updatedAt: new Date().toISOString(),
    updatedBy,
  });

  await recordAdminAuditLog({
    adminId: "settings",
    adminEmail: updatedBy,
    action: settings.public_access === false ? "maintenance_lock" : "maintenance_unlock",
    details: `Accès public défini à : ${settings.public_access !== false ? "AUTORISÉ (Normal)" : "VERROUILLÉ (Maintenance)"}`,
    result: "success",
  });

  await db.write();
  return db.data.globalSettings;
}

export type ToggleableServiceType = "news" | "search" | "ai";

export async function getServiceToggleState(): Promise<{
  disabledNewsSourceIds: string[];
  disabledSearchProviderIds: string[];
  disabledAiProviderIds: string[];
}> {
  const gs = await getGlobalSettings();
  return {
    disabledNewsSourceIds: Array.isArray(gs.disabledNewsSourceIds) ? gs.disabledNewsSourceIds : [],
    disabledSearchProviderIds: Array.isArray(gs.disabledSearchProviderIds) ? gs.disabledSearchProviderIds : [],
    disabledAiProviderIds: Array.isArray(gs.disabledAiProviderIds) ? gs.disabledAiProviderIds : [],
  };
}

export async function setServiceToggleState(
  serviceType: ToggleableServiceType,
  serviceId: string,
  enabled: boolean,
  updatedBy = "Administration VEENEM"
): Promise<{
  disabledNewsSourceIds: string[];
  disabledSearchProviderIds: string[];
  disabledAiProviderIds: string[];
}> {
  const db = await getDatabase();
  if (!db.data.globalSettings) {
    db.data.globalSettings = {
      public_access: true,
      maintenanceMessage: "Maintenance souveraine de la plateforme VEENEM — BlocMonde TV 26.",
      updatedAt: new Date().toISOString(),
      updatedBy,
    };
  }
  const gs = db.data.globalSettings;
  const fieldMap: Record<ToggleableServiceType, "disabledNewsSourceIds" | "disabledSearchProviderIds" | "disabledAiProviderIds"> = {
    news: "disabledNewsSourceIds",
    search: "disabledSearchProviderIds",
    ai: "disabledAiProviderIds",
  };
  const field = fieldMap[serviceType];
  const current = new Set<string>(Array.isArray(gs[field]) ? gs[field] : []);
  if (enabled) {
    current.delete(serviceId);
  } else {
    current.add(serviceId);
  }
  gs[field] = Array.from(current);
  gs.updatedAt = new Date().toISOString();
  gs.updatedBy = updatedBy;

  await recordAdminAuditLog({
    adminId: "settings",
    adminEmail: updatedBy,
    action: `service_${serviceType}_${enabled ? "enabled" : "disabled"}`,
    target: serviceId,
    details: `${serviceType.toUpperCase()} "${serviceId}" ${enabled ? "activé" : "désactivé"} par l'administration.`,
    result: "success",
  });

  await db.write();
  return getServiceToggleState();
}

export function hashAdminPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin.trim(), salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifySecretAgainstHash(secret: string, storedHash: string): boolean {
  const cleanSecret = (secret || "").trim();
  const cleanHash = (storedHash || "").trim();
  if (!cleanSecret || !cleanHash) return false;

  if (cleanHash.startsWith("scrypt:")) {
    const parts = cleanHash.split(":");
    if (parts.length !== 3) return false;
    const [, salt, keyHex] = parts;
    try {
      const expectedBuf = Buffer.from(keyHex, "hex");
      const actualBuf = crypto.scryptSync(cleanSecret, salt, expectedBuf.length);
      return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
    } catch {
      return false;
    }
  }

  // Rétrocompatibilité contrôlée avec d'éventuels hachages SHA-256 hexadécimaux (64 caractères) déjà persistés
  if (/^[a-f0-9]{64}$/i.test(cleanHash)) {
    try {
      const inputBuf = Buffer.from(crypto.createHash("sha256").update(cleanSecret).digest("hex"), "utf-8");
      const targetBuf = Buffer.from(cleanHash.toLowerCase(), "utf-8");
      return inputBuf.length === targetBuf.length && crypto.timingSafeEqual(inputBuf, targetBuf);
    } catch {
      return false;
    }
  }

  return false;
}

export async function getAdminAuthStatus(): Promise<{
  pinConfigured: boolean;
  canBootstrapPin: boolean;
  source: "env" | "database" | "unconfigured";
}> {
  if ((process.env.ADMIN_PIN || "").trim() || (process.env.ADMIN_PIN_HASH || "").trim()) {
    return { pinConfigured: true, canBootstrapPin: false, source: "env" };
  }
  const settings = await getGlobalSettings();
  if (settings.adminPinHash && settings.adminPinHash.trim()) {
    return { pinConfigured: true, canBootstrapPin: false, source: "database" };
  }
  return { pinConfigured: false, canBootstrapPin: true, source: "unconfigured" };
}

export async function verifyAdminPin(pin: string): Promise<boolean> {
  if (!pin || typeof pin !== "string" || pin.trim().length === 0) return false;
  const cleanPin = pin.trim();

  // 1. Variable d'environnement serveur prioritaire (ADMIN_PIN ou ADMIN_PIN_HASH)
  const envPin = (process.env.ADMIN_PIN || "").trim();
  if (envPin) {
    const inputBuf = crypto.createHash("sha256").update(cleanPin).digest();
    const targetBuf = crypto.createHash("sha256").update(envPin).digest();
    return crypto.timingSafeEqual(inputBuf, targetBuf);
  }

  const envHash = (process.env.ADMIN_PIN_HASH || "").trim();
  if (envHash) {
    return verifySecretAgainstHash(cleanPin, envHash);
  }

  // 2. Hachage configuré en base de données (aucun PIN codé en dur)
  const settings = await getGlobalSettings();
  if (settings.adminPinHash && settings.adminPinHash.trim()) {
    return verifySecretAgainstHash(cleanPin, settings.adminPinHash.trim());
  }

  return false;
}

export async function bootstrapFirstAdminPin(
  newPin: string,
  actorEmail: string
): Promise<{ success: boolean; statusCode: number; message: string }> {
  const status = await getAdminAuthStatus();
  if (!status.canBootstrapPin) {
    return {
      success: false,
      statusCode: 403,
      message: "Un code d'administration est déjà configuré. Utilisez le déverrouillage ou la modification de PIN.",
    };
  }

  const cleanNewPin = (newPin || "").trim();
  if (cleanNewPin.length < 6 || cleanNewPin.length > 32) {
    return {
      success: false,
      statusCode: 400,
      message: "Le code d'administration initial doit comporter entre 6 et 32 caractères.",
    };
  }

  const db = await getDatabase();
  if (!db.data.globalSettings) {
    await getGlobalSettings();
  }
  if (db.data.globalSettings.adminPinHash && db.data.globalSettings.adminPinHash.trim()) {
    return {
      success: false,
      statusCode: 403,
      message: "Un code d'administration est déjà configuré.",
    };
  }

  db.data.globalSettings.adminPinHash = hashAdminPin(cleanNewPin);
  db.data.globalSettings.pinUpdatedAt = new Date().toISOString();
  db.data.globalSettings.updatedAt = new Date().toISOString();
  db.data.globalSettings.updatedBy = actorEmail || "alasslcrking@gmail.com";

  await recordAdminAuditLog({
    adminId: "security_pin",
    adminEmail: actorEmail || "alasslcrking@gmail.com",
    action: "admin_pin_bootstrapped",
    target: "Administration BMT26",
    details: "Configuration initiale sécurisée du code d'administration (hachage scrypt salé).",
    result: "success",
  });

  await db.write();
  return {
    success: true,
    statusCode: 200,
    message: "Code d'administration initial enregistré et activé avec succès.",
  };
}

export async function changeAdminPin(
  oldPin: string,
  newPin: string,
  actorEmail: string
): Promise<{ success: boolean; message: string }> {
  if ((process.env.ADMIN_PIN || "").trim() || (process.env.ADMIN_PIN_HASH || "").trim()) {
    return {
      success: false,
      message: "Le code d'administration est géré par la variable d'environnement serveur ADMIN_PIN.",
    };
  }

  const isOldValid = await verifyAdminPin(oldPin);
  if (!isOldValid) {
    return { success: false, message: "L'ancien code PIN d'administration saisi est incorrect." };
  }

  const cleanNewPin = (newPin || "").trim();
  if (cleanNewPin.length < 6 || cleanNewPin.length > 32) {
    return { success: false, message: "Le nouveau code PIN doit comporter entre 6 et 32 caractères." };
  }

  const db = await getDatabase();
  if (!db.data.globalSettings) {
    await getGlobalSettings();
  }

  const newHash = hashAdminPin(cleanNewPin);
  db.data.globalSettings.adminPinHash = newHash;
  db.data.globalSettings.pinUpdatedAt = new Date().toISOString();
  db.data.globalSettings.updatedAt = new Date().toISOString();
  db.data.globalSettings.updatedBy = actorEmail || "alasslcrking@gmail.com";

  await recordAdminAuditLog({
    adminId: "security_pin",
    adminEmail: actorEmail || "alasslcrking@gmail.com",
    action: "admin_pin_changed",
    target: "Administration BMT26",
    details: "Mise à jour sécurisée du code secret d'administration (hachage scrypt salé).",
    result: "success",
  });

  await db.write();
  return {
    success: true,
    message: "Le code d'administration a été mis à jour avec succès et est immédiatement actif.",
  };
}

export async function checkLoginAttempts(key: string): Promise<{ locked: boolean; waitMinutes?: number }> {
  const db = await getDatabase();
  if (!db.data.loginAttempts) db.data.loginAttempts = {};

  const record = db.data.loginAttempts[key];
  if (!record) return { locked: false };

  const now = Date.now();
  if (record.lockedUntil && record.lockedUntil > now) {
    const remainingMs = record.lockedUntil - now;
    return { locked: true, waitMinutes: Math.ceil(remainingMs / 60000) };
  }

  if (record.lockedUntil && record.lockedUntil <= now) {
    delete db.data.loginAttempts[key];
    await db.write();
  }

  return { locked: false };
}

export async function recordLoginAttempt(key: string, success: boolean): Promise<void> {
  const db = await getDatabase();
  if (!db.data.loginAttempts) db.data.loginAttempts = {};

  if (success) {
    delete db.data.loginAttempts[key];
    await db.write();
    return;
  }

  const existing = db.data.loginAttempts[key] || { count: 0, lockedUntil: 0, lastAttempt: "" };
  existing.count += 1;
  existing.lastAttempt = new Date().toISOString();

  // 5 attempts -> 15 min lock
  if (existing.count >= 5) {
    existing.lockedUntil = Date.now() + 15 * 60 * 1000;
  }

  db.data.loginAttempts[key] = existing;
  await db.write();
}

export async function createAdminSession(
  user: StoredAppUser
): Promise<AdminSession> {
  const db = await getDatabase();
  if (!db.data.adminSessions) db.data.adminSessions = [];

  // Generate cryptographically secure random Bearer token (256-bit entropy)
  const token = `adm_${crypto.randomBytes(32).toString("hex")}`;
  const expiresAt = Date.now() + 8 * 60 * 60 * 1000; // 8 hours

  const session: AdminSession = {
    token,
    userId: user.id,
    userEmail: user.email,
    userName: user.displayName,
    role: user.role,
    permissions: user.permissions,
    expiresAt,
    createdAt: new Date().toISOString(),
    isPrincipalAdmin: user.isPrincipalAdmin,
  };

  // Clean old expired sessions
  db.data.adminSessions = db.data.adminSessions.filter((s: AdminSession) => s.expiresAt > Date.now());
  db.data.adminSessions.push(session);

  // Update last login timestamp for user
  const foundUser = (db.data.users || []).find((u: StoredAppUser) => u.id === user.id);
  if (foundUser) {
    foundUser.lastLoginAt = new Date().toISOString();
  }

  await db.write();
  return session;
}

export async function verifyAdminSession(token: string): Promise<AdminSession | null> {
  if (!token) return null;
  const db = await getDatabase();
  const cleanToken = token.replace(/^Bearer\s+/i, "").trim();

  const session = (db.data.adminSessions || []).find((s: AdminSession) => s.token === cleanToken);
  if (!session) return null;

  if (session.expiresAt <= Date.now()) {
    // Expired
    db.data.adminSessions = db.data.adminSessions.filter((s: AdminSession) => s.token !== cleanToken);
    await db.write();
    return null;
  }

  // Verify that the user still exists and is not suspended
  const user = (db.data.users || []).find((u: StoredAppUser) => u.id === session.userId);
  if (!user || user.status === "suspended") {
    return null;
  }

  // Refresh role and permissions from DB
  session.role = user.role;
  session.permissions = user.permissions;
  session.isPrincipalAdmin = user.isPrincipalAdmin;

  return session;
}

export async function invalidateAdminSession(token: string): Promise<boolean> {
  if (!token) return false;
  const db = await getDatabase();
  const cleanToken = token.replace(/^Bearer\s+/i, "").trim();
  const initialLen = (db.data.adminSessions || []).length;
  db.data.adminSessions = (db.data.adminSessions || []).filter((s: AdminSession) => s.token !== cleanToken);
  if (db.data.adminSessions.length !== initialLen) {
    await db.write();
    return true;
  }
  return false;
}

export async function recordPwaInstall(): Promise<number> {
  const db = await getDatabase();
  if (!db.data.adminStats) {
    db.data.adminStats = { ...DEFAULT_ADMIN_STATS };
  }
  db.data.adminStats.pwaInstallCount = (db.data.adminStats.pwaInstallCount || 0) + 1;
  await db.write();
  return db.data.adminStats.pwaInstallCount;
}

export async function recordUserSession(isGuest: boolean): Promise<void> {
  const db = await getDatabase();
  if (!db.data.adminStats) {
    db.data.adminStats = { ...DEFAULT_ADMIN_STATS };
  }
  db.data.adminStats.activeUsersCount = (db.data.adminStats.activeUsersCount || 0) + 1;
  if (isGuest) {
    db.data.adminStats.guestUsersCount = (db.data.adminStats.guestUsersCount || 0) + 1;
  } else {
    db.data.adminStats.registeredUsersCount = (db.data.adminStats.registeredUsersCount || 0) + 1;
  }
  await db.write();
}

// ==========================================
// REAL ALERTS & DERNIERE MINUTE (DAILY REFRESH AUTOMATION)
// ==========================================

export async function ensureDailyFreshArticles(): Promise<void> {
  try {
    const db = await getDatabase();
    const { runFullNewsSync, NEWS_SYNC_INTERVAL_MS } = await import("./newsSyncService.ts");
    const hasAlerts = Array.isArray(db.data.realAlerts) && db.data.realAlerts.length > 0;
    const lastSuccessMs = db.data.newsSyncStatus?.lastSuccessAt
      ? new Date(db.data.newsSyncStatus.lastSuccessAt).getTime()
      : 0;
    const isStale = !lastSuccessMs || Date.now() - lastSuccessMs >= NEWS_SYNC_INTERVAL_MS;

    if (!hasAlerts) {
      await runFullNewsSync({ force: false, trigger: "auto" });
    } else if (isStale) {
      void runFullNewsSync({ force: false, trigger: "auto" }).catch(() => {});
    }
  } catch (err) {
    console.warn("Notice: ensureDailyFreshArticles sync fallback:", err);
  }
}

export async function getRealAlerts(options?: {
  level?: string;
  category?: string;
  status?: string;
  limit?: number;
}): Promise<RealAlertItem[]> {
  await ensureDailyFreshArticles();
  const db = await getDatabase();
  let list: RealAlertItem[] = (db.data.realAlerts || []).filter(
    (a: RealAlertItem) =>
      !a.id.startsWith("alert-dm-") &&
      !a.id.startsWith("alert-urg-") &&
      !a.id.startsWith("alert-imp-") &&
      !a.id.startsWith("alert-norm-")
  );

  if (options?.level && options.level !== "TOUS") {
    list = list.filter((a: RealAlertItem) => a.level === options.level);
  }
  if (options?.category && options.category !== "TOUTES") {
    list = list.filter((a: RealAlertItem) => a.category.toLowerCase() === options.category!.toLowerCase());
  }
  if (options?.status) {
    list = list.filter((a: RealAlertItem) => a.status === options.status);
  }

  // Sort by published_at descending
  const sorted = [...list].sort(
    (a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
  );

  if (options?.limit && options.limit > 0) {
    return sorted.slice(0, options.limit);
  }
  return sorted;
}

export async function getRealAlertById(id: string): Promise<RealAlertItem | null> {
  const db = await getDatabase();
  if (!db.data.realAlerts) return null;
  return db.data.realAlerts.find((a: RealAlertItem) => a.id === id) || null;
}

export async function createRealAlert(payload: {
  title: string;
  summary: string;
  category: string;
  country: string;
  level: RealAlertLevel;
  source_name: string;
  source_url: string;
  source_type: AlertSourceType;
  verification_status: AlertVerificationStatus;
  importance: "haute" | "moyenne" | "normale";
  article_url?: string;
  image?: string;
  reminder_needed?: boolean;
}): Promise<RealAlertItem> {
  const db = await getDatabase();
  if (!db.data.realAlerts) db.data.realAlerts = [];

  const now = new Date().toISOString();
  // Reminder scheduled for +15 min if urgent/derniere_minute
  const reminderNeeded = payload.reminder_needed ?? (payload.level === "URGENT" || payload.level === "DERNIERE_MINUTE");
  const reminderScheduled = reminderNeeded ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : undefined;

  const newAlert: RealAlertItem = {
    id: `alert-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    title: payload.title,
    summary: payload.summary,
    category: payload.category || "Burkina Faso",
    country: payload.country || "Burkina Faso",
    level: payload.level || "URGENT",
    source_name: payload.source_name || "Rédaction BlocMonde TV 26",
    source_url: payload.source_url || "https://aib.media",
    source_type: payload.source_type || "officielle",
    verification_status: payload.verification_status || "verified",
    importance: payload.importance || "haute",
    article_url: payload.article_url || "/?tab=articles",
    image: payload.image,
    published_at: now,
    retrieved_at: now,
    status: "published",
    reminder_needed: reminderNeeded,
    reminder_scheduled_for: reminderScheduled,
    sent_count: 0,
  };

  db.data.realAlerts.unshift(newAlert);

  // Synchroniser aussi avec broadcastAlerts pour rétrocompatibilité
  if (!db.data.broadcastAlerts) db.data.broadcastAlerts = [];
  db.data.broadcastAlerts.unshift({
    id: newAlert.id,
    title: newAlert.title,
    message: newAlert.summary,
    type: newAlert.level === "DERNIERE_MINUTE" ? "breaking" : newAlert.level === "URGENT" ? "urgent" : "info",
    category: newAlert.category,
    channels: ["in_app", "push"],
    author: `Rédaction Centrale — ${newAlert.source_name}`,
    createdAt: now,
    active: true,
    viewsCount: 0,
    url: newAlert.article_url,
  });

  // Mettre à jour télémétrie
  if (db.data.adminStats) {
    db.data.adminStats.totalBroadcasts = (db.data.adminStats.totalBroadcasts || 0) + 1;
    db.data.adminStats.lastBroadcastAt = now;
  }

  await db.write();
  notificationEvents.emit("updated", { userId: "global" });
  return newAlert;
}

export async function updateRealAlert(id: string, updates: Partial<RealAlertItem>): Promise<RealAlertItem | null> {
  const db = await getDatabase();
  if (!db.data.realAlerts) return null;
  const alert = db.data.realAlerts.find((a: RealAlertItem) => a.id === id);
  if (!alert) return null;

  Object.assign(alert, updates);
  await db.write();
  return alert;
}

export async function deleteRealAlert(id: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.realAlerts) return false;
  const initialLength = db.data.realAlerts.length;
  db.data.realAlerts = db.data.realAlerts.filter((a: RealAlertItem) => a.id !== id);
  if (db.data.realAlerts.length !== initialLength) {
    await db.write();
    return true;
  }
  return false;
}

// ==========================================
// USER ALERT HISTORY (COMPTE → MES ALERTES)
// ==========================================

export async function getUserAlertRecords(userId: string): Promise<UserAlertRecord[]> {
  const db = await getDatabase();
  if (!db.data.userAlertRecords) return [];
  return db.data.userAlertRecords
    .filter((r: UserAlertRecord) => r.user_id === userId)
    .sort((a: UserAlertRecord, b: UserAlertRecord) => new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime());
}

export async function recordUserAlertOpen(userId: string, alertId: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.userAlertRecords) db.data.userAlertRecords = [];
  const effectiveUserId = userId || "anonymous_user";
  const record = db.data.userAlertRecords.find(
    (r: UserAlertRecord) => r.user_id === effectiveUserId && r.alert_id === alertId
  );
  const now = new Date().toISOString();
  if (record) {
    record.opened_at = now;
    record.status = "opened";
    await db.write();
    return true;
  }

  // Si l'alerte existe dans les alertes réelles, créer l'enregistrement pour cet utilisateur
  const targetAlert = db.data.realAlerts?.find((a: RealAlertItem) => a.id === alertId);
  if (targetAlert) {
    const newRecord: UserAlertRecord = {
      id: `urec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      user_id: effectiveUserId,
      alert_id: alertId,
      title: targetAlert.title,
      summary: targetAlert.summary,
      level: targetAlert.level,
      source_name: targetAlert.source_name,
      source_url: targetAlert.source_url,
      sent_at: targetAlert.published_at,
      opened_at: now,
      status: "opened",
    };
    db.data.userAlertRecords.unshift(newRecord);
    await db.write();
    return true;
  }

  return false;
}

export async function markUserAlertRead(userId: string, alertId: string): Promise<boolean> {
  return recordUserAlertOpen(userId, alertId);
}

export async function markAllUserAlertsRead(userId: string): Promise<number> {
  const db = await getDatabase();
  if (!db.data.userAlertRecords) db.data.userAlertRecords = [];
  if (!db.data.realAlerts) db.data.realAlerts = [];
  const effectiveUserId = userId || "anonymous_user";
  const now = new Date().toISOString();
  let count = 0;

  // 1. Marquer les enregistrements existants non lus UNIQUEMENT pour cet utilisateur
  db.data.userAlertRecords.forEach((r: UserAlertRecord) => {
    if (r.user_id === effectiveUserId && !r.opened_at) {
      r.opened_at = now;
      r.status = "opened";
      count++;
    }
  });

  // 2. Créer des enregistrements 'opened' pour les alertes réelles qui n'en ont pas encore pour cet utilisateur
  const seenAlertIds = new Set(
    db.data.userAlertRecords
      .filter((r: UserAlertRecord) => r.user_id === effectiveUserId)
      .map((r: UserAlertRecord) => r.alert_id)
  );

  for (const a of db.data.realAlerts) {
    if (!seenAlertIds.has(a.id)) {
      db.data.userAlertRecords.push({
        id: `urec_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        user_id: effectiveUserId,
        alert_id: a.id,
        title: a.title,
        summary: a.summary,
        level: a.level,
        source_name: a.source_name,
        source_url: a.source_url,
        sent_at: a.published_at,
        opened_at: now,
        status: "opened",
      });
      count++;
    }
  }

  if (count > 0) {
    await db.write();
  }
  return count;
}

// ==========================================
// USER NOTIFICATION CENTER (🔔 ICÔNE ET PANNEAU)
// ==========================================

function normalizeNotificationTitleKey(title: string): string {
  return (title || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90);
}

function getPriorityRank(priority?: string): number {
  if (priority === "urgente") return 0;
  if (priority === "haute") return 1;
  return 2;
}

export async function getUserNotifications(
  userId = "anonymous_user",
  includeArchived = false
): Promise<{
  notifications: UserNotificationItem[];
  archivedNotifications: UserNotificationItem[];
  unreadCount: number;
  archivedCount: number;
}> {
  const db = await getDatabase();
  if (!db.data.userNotifications) db.data.userNotifications = [];
  const effectiveUserId = userId || "anonymous_user";
  let modified = false;

  // Synchroniser les dernières alertes réelles publiées vers le flux global de notifications (avec détection de doublons)
  if (db.data.realAlerts && db.data.realAlerts.length > 0) {
    const existingIds = new Set(db.data.userNotifications.map((n: UserNotificationItem) => n.id));
    const existingTitleKeys = new Set(
      db.data.userNotifications.map((n: UserNotificationItem) => normalizeNotificationTitleKey(n.title))
    );
    const existingUrls = new Set(
      db.data.userNotifications
        .map((n: UserNotificationItem) => (n.sourceUrl || "").trim().toLowerCase())
        .filter(Boolean)
    );

    const sortedAlerts = [...db.data.realAlerts]
      .sort((a: RealAlertItem, b: RealAlertItem) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
      .slice(0, 20);

    for (const a of sortedAlerts) {
      const notifId = `notif_alert_${a.id}`;
      const titleKey = normalizeNotificationTitleKey(a.title);
      const urlKey = (a.source_url || "").trim().toLowerCase();
      if (existingIds.has(notifId) || (titleKey && existingTitleKeys.has(titleKey)) || (urlKey && existingUrls.has(urlKey))) {
        continue;
      }

      db.data.userNotifications.push({
        id: notifId,
        userId: "global",
        type: "alert",
        title: a.title,
        message:
          a.summary && a.summary !== "Résumé non disponible."
            ? a.summary
            : `${a.verification_badge || "VÉRIFIÉ"} • ${a.source_name}`,
        createdAt: a.published_at || new Date().toISOString(),
        isRead: false,
        readByUsers: {},
        archivedByUsers: {},
        deletedByUsers: {},
        priority:
          a.level === "DERNIERE_MINUTE" || a.level === "URGENT"
            ? "urgente"
            : a.level === "IMPORTANT"
            ? "haute"
            : "normale",
        targetView: a.level === "DERNIERE_MINUTE" ? "derniere_minute" : "alerts",
        targetId: a.id,
        sourceName: a.source_name,
        sourceUrl: a.source_url,
        verificationBadge: a.verification_badge,
      });
      existingIds.add(notifId);
      if (titleKey) existingTitleKeys.add(titleKey);
      if (urlKey) existingUrls.add(urlKey);
      modified = true;
    }

    if (modified) {
      db.data.userNotifications = db.data.userNotifications
        .sort((a: UserNotificationItem, b: UserNotificationItem) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 80);
      await db.write();
    }
  }

  // Résolution par utilisateur + filtrage par ciblage éventuel + déduplication
  const matchedStoredUser = (db.data.users || []).find(
    (u: StoredAppUser) =>
      u.id === effectiveUserId ||
      (u.email && u.email.toLowerCase() === effectiveUserId.toLowerCase())
  );
  const nowMs = Date.now();
  const hasActiveSubscription = (db.data.userSubscriptions || []).some(
    (s: UserSubscription) =>
      (s.userId === effectiveUserId ||
        (matchedStoredUser?.email && s.userEmail?.toLowerCase() === matchedStoredUser.email.toLowerCase())) &&
      s.status === "ACTIVE" &&
      s.expiresAt > nowMs
  );
  const effectiveUserRole = matchedStoredUser?.role || "public";
  const effectiveUserCountry = (matchedStoredUser?.country || "Burkina Faso").toLowerCase();

  const rawForUser = db.data.userNotifications
    .filter((n: UserNotificationItem) => {
      if (n.userId !== effectiveUserId && n.userId !== "global") return false;
      if (n.userId === "global" && n.deletedByUsers?.[effectiveUserId]) return false;
      if (n.deletedByUsers?.[effectiveUserId]) return false;

      // Vérifier le ciblage d'audience si présent (ex: notifications de mises à jour ciblées)
      if (n.targetAudience) {
        const aud = n.targetAudience;
        const userEmailLower = matchedStoredUser?.email?.toLowerCase();

        if (Array.isArray(aud.userIds) && aud.userIds.length > 0) {
          const normalizedIds = aud.userIds.map((x) => x.trim().toLowerCase());
          const inSpecificUsers =
            normalizedIds.includes(effectiveUserId.toLowerCase()) ||
            (userEmailLower ? normalizedIds.includes(userEmailLower) : false);
          if (!inSpecificUsers) {
            return false;
          }
        }

        if (Array.isArray(aud.roles) && aud.roles.length > 0 && !aud.roles.includes("all")) {
          const roleAllowed =
            aud.roles.includes(effectiveUserRole) ||
            (hasActiveSubscription && aud.roles.includes("subscriber")) ||
            (effectiveUserRole === "principal_admin" && aud.roles.includes("admin"));
          if (!roleAllowed) return false;
        }

        if (Array.isArray(aud.countries) && aud.countries.length > 0 && !aud.countries.includes("all")) {
          const countryAllowed = aud.countries.some(
            (c) => c.trim().toLowerCase() === effectiveUserCountry
          );
          if (!countryAllowed) return false;
        }
      }

      return true;
    })
    .map((n: UserNotificationItem) => {
      if (n.userId === "global") {
        const userReadAt = n.readByUsers?.[effectiveUserId];
        const userArchivedAt = n.archivedByUsers?.[effectiveUserId];
        return {
          ...n,
          isRead: Boolean(userReadAt),
          readAt: userReadAt,
          isArchived: Boolean(userArchivedAt),
          archivedAt: userArchivedAt,
        };
      }
      return {
        ...n,
        isArchived: Boolean(n.isArchived),
      };
    })
    .sort((a: UserNotificationItem, b: UserNotificationItem) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  // Déduplication par empreinte normalisée (titre + sourceUrl) en conservant la plus récente
  const seenKeys = new Set<string>();
  const deduped: UserNotificationItem[] = [];
  for (const item of rawForUser) {
    const titleKey = normalizeNotificationTitleKey(item.title);
    const urlKey = (item.sourceUrl || "").trim().toLowerCase();
    const composite = titleKey || item.id;
    if (seenKeys.has(composite) || (urlKey && seenKeys.has(`url:${urlKey}`))) {
      continue;
    }
    seenKeys.add(composite);
    if (urlKey) seenKeys.add(`url:${urlKey}`);
    deduped.push(item);
  }

  // Séparation actives vs archivées
  const activeRaw = deduped.filter((n) => !n.isArchived);
  const archivedAll = deduped.filter((n) => Boolean(n.isArchived));
  const archivedList = archivedAll.slice(0, 40);
  const unreadCount = activeRaw.filter((n) => !n.isRead).length;

  // Tri prioritaire sur les actives : non lues urgentes -> non lues hautes -> non lues normales -> lues (par date décroissante dans chaque palier)
  const activeSorted = [...activeRaw]
    .sort((a, b) => {
      if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
      const pDiff = getPriorityRank(a.priority) - getPriorityRank(b.priority);
      if (pDiff !== 0) return pDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    })
    .slice(0, 50);

  return {
    notifications: includeArchived ? [...activeSorted, ...archivedList] : activeSorted,
    archivedNotifications: archivedList,
    unreadCount,
    archivedCount: archivedAll.length,
  };
}

export async function markUserNotificationRead(userId: string, notificationId: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.userNotifications) return false;
  const effectiveUserId = userId || "anonymous_user";
  const item = db.data.userNotifications.find(
    (n: UserNotificationItem) => n.id === notificationId && (n.userId === effectiveUserId || n.userId === "global")
  );
  if (item) {
    const now = new Date().toISOString();
    if (item.userId === "global") {
      if (!item.readByUsers) item.readByUsers = {};
      item.readByUsers[effectiveUserId] = now;
    } else {
      item.isRead = true;
      item.readAt = now;
    }
    await db.write();
    notificationEvents.emit("updated", { userId: effectiveUserId });
    return true;
  }
  return false;
}

export async function markAllUserNotificationsRead(userId: string): Promise<number> {
  const db = await getDatabase();
  if (!db.data.userNotifications) return 0;
  const effectiveUserId = userId || "anonymous_user";
  let count = 0;
  const now = new Date().toISOString();
  db.data.userNotifications.forEach((n: UserNotificationItem) => {
    if (n.deletedByUsers?.[effectiveUserId]) return;
    if (n.userId === "global") {
      if (n.archivedByUsers?.[effectiveUserId]) return;
      if (!n.readByUsers) n.readByUsers = {};
      if (!n.readByUsers[effectiveUserId]) {
        n.readByUsers[effectiveUserId] = now;
        count++;
      }
    } else if (n.userId === effectiveUserId && !n.isRead && !n.isArchived) {
      n.isRead = true;
      n.readAt = now;
      count++;
    }
  });
  if (count > 0) {
    await db.write();
    notificationEvents.emit("updated", { userId: effectiveUserId });
  }
  return count;
}

export async function archiveUserNotification(
  userId: string,
  notificationId: string,
  restore = false
): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.userNotifications) return false;
  const effectiveUserId = userId || "anonymous_user";
  const item = db.data.userNotifications.find(
    (n: UserNotificationItem) => n.id === notificationId && (n.userId === effectiveUserId || n.userId === "global")
  );
  if (!item) return false;

  const now = new Date().toISOString();
  if (item.userId === "global") {
    if (!item.archivedByUsers) item.archivedByUsers = {};
    if (!item.readByUsers) item.readByUsers = {};
    if (restore) {
      delete item.archivedByUsers[effectiveUserId];
    } else {
      item.archivedByUsers[effectiveUserId] = now;
      if (!item.readByUsers[effectiveUserId]) {
        item.readByUsers[effectiveUserId] = now;
      }
    }
  } else {
    if (restore) {
      item.isArchived = false;
      item.archivedAt = undefined;
    } else {
      item.isArchived = true;
      item.archivedAt = now;
      item.isRead = true;
      item.readAt = item.readAt || now;
    }
  }

  await db.write();
  notificationEvents.emit("updated", { userId: effectiveUserId });
  return true;
}

export async function deleteUserNotification(
  userId: string,
  notificationId: string
): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.userNotifications) return false;
  const effectiveUserId = userId || "anonymous_user";
  const idx = db.data.userNotifications.findIndex(
    (n: UserNotificationItem) => n.id === notificationId && (n.userId === effectiveUserId || n.userId === "global")
  );
  if (idx === -1) return false;

  const item = db.data.userNotifications[idx];
  if (item.userId === "global") {
    if (!item.deletedByUsers) item.deletedByUsers = {};
    item.deletedByUsers[effectiveUserId] = new Date().toISOString();
  } else {
    db.data.userNotifications.splice(idx, 1);
  }

  await db.write();
  notificationEvents.emit("updated", { userId: effectiveUserId });
  return true;
}

export async function createUserNotification(
  notif: Omit<UserNotificationItem, "id" | "createdAt" | "isRead">
): Promise<UserNotificationItem> {
  const db = await getDatabase();
  if (!db.data.userNotifications) db.data.userNotifications = [];

  // Détection des doublons avant création (même titre normalisé ou targetId identique dans les dernières 12h)
  const incomingKey = normalizeNotificationTitleKey(notif.title);
  const cutoffMs = Date.now() - 12 * 3600 * 1000;
  const duplicate = db.data.userNotifications.find((existing: UserNotificationItem) => {
    const sameScope = existing.userId === notif.userId || existing.userId === "global" || notif.userId === "global";
    if (!sameScope) return false;
    if (notif.targetId && existing.targetId === notif.targetId && existing.type === notif.type) return true;
    if (notif.targetView === "live" && existing.targetView === "live" && notif.targetId && existing.targetId !== notif.targetId) {
      return false;
    }
    const isRecent = new Date(existing.createdAt).getTime() > cutoffMs;
    return isRecent && incomingKey && normalizeNotificationTitleKey(existing.title) === incomingKey;
  });

  if (duplicate) {
    return duplicate;
  }

  const item: UserNotificationItem = {
    ...notif,
    id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    createdAt: new Date().toISOString(),
    isRead: false,
    readByUsers: notif.userId === "global" ? {} : undefined,
    archivedByUsers: notif.userId === "global" ? {} : undefined,
    deletedByUsers: notif.userId === "global" ? {} : undefined,
  };

  db.data.userNotifications.unshift(item);
  if (db.data.userNotifications.length > 100) {
    db.data.userNotifications = db.data.userNotifications.slice(0, 100);
  }
  await db.write();
  notificationEvents.emit("updated", { userId: item.userId });
  return item;
}

// ==========================================
// REAL WEB PUSH SUBSCRIPTIONS
// ==========================================

export async function savePushSubscription(sub: {
  user_id?: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  user_agent?: string;
  preferences?: Partial<PushSubscriptionItem["preferences"]>;
}): Promise<PushSubscriptionItem> {
  const db = await getDatabase();
  if (!db.data.pushSubscriptions) db.data.pushSubscriptions = [];

  const now = new Date().toISOString();
  const existingIndex = db.data.pushSubscriptions.findIndex(
    (s: PushSubscriptionItem) => s.endpoint === sub.endpoint
  );

  const defaultPrefs = {
    important_alerts: true,
    breaking_news: true,
    news: true,
    publications: true,
    calls: true,
    messages: true,
  };

  if (existingIndex >= 0) {
    const existing = db.data.pushSubscriptions[existingIndex];
    existing.user_id = sub.user_id || existing.user_id || "anonymous_user";
    existing.keys = sub.keys;
    existing.user_agent = sub.user_agent || existing.user_agent;
    existing.updated_at = now;
    if (sub.preferences) {
      existing.preferences = { ...existing.preferences, ...sub.preferences };
    }
    await db.write();
    return existing;
  }

  const newItem: PushSubscriptionItem = {
    id: `sub-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    user_id: sub.user_id || "anonymous_user",
    endpoint: sub.endpoint,
    keys: sub.keys,
    user_agent: sub.user_agent,
    created_at: now,
    updated_at: now,
    preferences: {
      ...defaultPrefs,
      ...(sub.preferences || {}),
    },
  };

  db.data.pushSubscriptions.push(newItem);
  await db.write();
  return newItem;
}

export async function deletePushSubscriptionByEndpoint(endpoint: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.pushSubscriptions) return false;
  const initial = db.data.pushSubscriptions.length;
  db.data.pushSubscriptions = db.data.pushSubscriptions.filter(
    (s: PushSubscriptionItem) => s.endpoint !== endpoint
  );
  if (db.data.pushSubscriptions.length !== initial) {
    await db.write();
    return true;
  }
  return false;
}

export async function getPushSubscriptions(): Promise<PushSubscriptionItem[]> {
  const db = await getDatabase();
  return db.data.pushSubscriptions || [];
}

// ==========================================
// DISTRIBUTION CONFIG & STATUS
// ==========================================

export async function getDistributionConfig(): Promise<DistributionConfig> {
  const db = await getDatabase();
  return db.data.distributionConfig || DEFAULT_DB.distributionConfig!;
}

export async function updateDistributionConfig(updates: Partial<DistributionConfig>): Promise<DistributionConfig> {
  const db = await getDatabase();
  if (!db.data.distributionConfig) {
    db.data.distributionConfig = DEFAULT_DB.distributionConfig!;
  }
  db.data.distributionConfig = {
    ...db.data.distributionConfig,
    ...updates,
  };
  await db.write();
  return db.data.distributionConfig;
}

// ==========================================
// VAPID KEYS
// ==========================================

export async function getVapidKeys(): Promise<VapidKeysConfig | null> {
  const db = await getDatabase();
  return db.data.vapidKeys || null;
}

export async function saveVapidKeys(keys: VapidKeysConfig): Promise<void> {
  const db = await getDatabase();
  db.data.vapidKeys = keys;
  await db.write();
}

// ==========================================
// CHAT ARCHIVES (20 MINUTES RULE PERSISTENCE)
// ==========================================

export async function saveChatArchive(
  userId: string,
  conversationId: string,
  title: string,
  messages: any[],
  mode?: string
): Promise<ChatArchiveSession> {
  const db = await getDatabase();
  if (!db.data.chatArchives) db.data.chatArchives = [];

  const existingIndex = db.data.chatArchives.findIndex(
    (a: ChatArchiveSession) => a.id === conversationId && a.userId === userId
  );

  const compactedMessages = stripLargeInlineBlobsFromMessages(messages).messages;

  const archiveEntry: ChatArchiveSession = {
    id: conversationId,
    userId,
    title:
      title ||
      compactedMessages.find((m: any) => m.role === "user")?.content?.slice(0, 60) ||
      "Échange Veenem Archivé",
    archivedAt: new Date().toISOString(),
    createdAt: compactedMessages[0]?.createdAt || new Date().toISOString(),
    messages: compactedMessages,
    mode: mode || "chat",
    messageCount: compactedMessages.length,
  };

  if (existingIndex >= 0) {
    db.data.chatArchives[existingIndex] = archiveEntry;
  } else {
    db.data.chatArchives.unshift(archiveEntry);
  }

  await db.write();
  return archiveEntry;
}

export async function getUserChatArchives(userId: string): Promise<ChatArchiveSession[]> {
  const db = await getDatabase();
  const archives = db.data.chatArchives || [];
  return archives.filter((a: ChatArchiveSession) => a.userId === userId);
}

export async function deleteUserChatArchive(userId: string, archiveId: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.chatArchives) return false;
  const initialLen = db.data.chatArchives.length;
  db.data.chatArchives = db.data.chatArchives.filter(
    (a: ChatArchiveSession) => !(a.id === archiveId && a.userId === userId)
  );
  if (db.data.chatArchives.length !== initialLen) {
    await db.write();
    return true;
  }
  return false;
}

// ============================================================
// VEENEM NEWS AGGREGATOR — AGGREGATION & SOURCE QUALIFICATION ENGINE
// [ Flux d'Entrée ] ───> [ Agrégateur ] ───> [ Analyseur IA ] ───> [ Fil Veenem ]
// ============================================================

export function classifyAndQualifySource(raw: Partial<AggregatedNewsItem>): AggregatedNewsItem {
  const textCorpus = `${raw.title || ""} ${raw.summary || ""} ${raw.source_name || ""} ${raw.source_url || ""} ${raw.raw_feed_origin || ""}`.toLowerCase();

  let sourceType: AggregatedSourceType = "PRESSE";
  let badgeColor = "#2563EB"; // Bleu
  let badgeLabel = "Presse & Média Indépendant Certifié";
  let reliabilityScore = 88;

  // 1. Détection RUMEUR / FACT-CHECK (Prioritaire si allégation démentie ou bruits viraux)
  const isRumorOrFactCheck =
    textCorpus.includes("infox") ||
    textCorpus.includes("rumeur") ||
    textCorpus.includes("démenti") ||
    textCorpus.includes("dementi") ||
    textCorpus.includes("fake") ||
    textCorpus.includes("non vérifié") ||
    textCorpus.includes("non confirme") ||
    textCorpus.includes("faux document") ||
    textCorpus.includes("contestation") ||
    textCorpus.includes("intox") ||
    raw.source_type === "RUMEUR";

  // 2. Détection OFFICIEL (Dépêches gouvernementales, AIB, ministères, présidence, institutions AES)
  const isOfficial =
    !isRumorOrFactCheck &&
    (textCorpus.includes("aib") ||
      textCorpus.includes("agence d'information du burkina") ||
      textCorpus.includes("sig") ||
      textCorpus.includes("service d'information du gouvernement") ||
      textCorpus.includes("présidence") ||
      textCorpus.includes("presidence") ||
      textCorpus.includes("ministère") ||
      textCorpus.includes("ministere") ||
      textCorpus.includes("gouvernement") ||
      textCorpus.includes("confédération de l'aes") ||
      textCorpus.includes("confederation aes") ||
      textCorpus.includes("état-major") ||
      textCorpus.includes("etat-major") ||
      textCorpus.includes("forces armées") ||
      textCorpus.includes("sonabel") ||
      textCorpus.includes("sonabhy") ||
      textCorpus.includes("douanes") ||
      textCorpus.includes("gov.bf") ||
      textCorpus.includes("officiel") ||
      raw.source_type === "OFFICIEL");

  // 3. Détection RÉSEAUX / SOURCES SOCIALES (Alertes du web, témoignages, WhatsApp, Telegram, X, TikTok)
  const isSocial =
    !isRumorOrFactCheck &&
    !isOfficial &&
    (textCorpus.includes("twitter") ||
      textCorpus.includes("x.com") ||
      textCorpus.includes("facebook") ||
      textCorpus.includes("telegram") ||
      textCorpus.includes("tiktok") ||
      textCorpus.includes("whatsapp") ||
      textCorpus.includes("réseau") ||
      textCorpus.includes("reseau") ||
      textCorpus.includes("témoignage") ||
      textCorpus.includes("temoignage") ||
      textCorpus.includes("alerte du web") ||
      textCorpus.includes("signalement") ||
      raw.source_type === "SOURCE_SOCIALE");

  if (isRumorOrFactCheck) {
    sourceType = "RUMEUR";
    badgeColor = "#EF4444"; // Rouge
    badgeLabel = "Rumeur / En cours de vérification";
    reliabilityScore = raw.reliability_score ? Math.min(raw.reliability_score, 40) : 22;
  } else if (isOfficial) {
    sourceType = "OFFICIEL";
    badgeColor = "#10B981"; // Vert
    badgeLabel = "Source officielle vérifiée";
    reliabilityScore = raw.reliability_score ? Math.max(raw.reliability_score, 94) : 98;
  } else if (isSocial) {
    sourceType = "SOURCE_SOCIALE";
    badgeColor = "#F59E0B"; // Orange
    badgeLabel = "Source sociale — À confirmer";
    reliabilityScore = raw.reliability_score ? Math.min(Math.max(raw.reliability_score, 50), 75) : 66;
  } else {
    sourceType = "PRESSE";
    badgeColor = "#2563EB"; // Bleu
    badgeLabel = "Presse & Média Indépendant Certifié";
    reliabilityScore = raw.reliability_score ? Math.min(Math.max(raw.reliability_score, 78), 93) : 89;
  }

  const id = raw.id || `news_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const isDailyTop = Boolean(raw.is_daily_top ?? (sourceType === "OFFICIEL" || reliabilityScore >= 90));
  const verificationBadge: VerificationBadgeLabel =
    sourceType === "RUMEUR"
      ? "INFOX OU FAUX"
      : sourceType === "OFFICIEL"
      ? "VÉRIFIÉ"
      : "EN COURS DE VÉRIFICATION";

  return {
    id,
    title: raw.title || "Dépêche d'actualité qualifiée par Veenem",
    summary: raw.summary || "Résumé non disponible.",
    published_at: raw.published_at || new Date().toISOString(),
    source_name: raw.source_name || (sourceType === "OFFICIEL" ? "Source Institutionnelle" : "Presse Indépendante"),
    source_type: sourceType,
    source_url: raw.source_url || "",
    reliability_score: reliabilityScore,
    badge_color: badgeColor,
    badge_label: badgeLabel,
    is_daily_top: isDailyTop,
    category: raw.category || "Politique",
    topic: raw.topic || raw.category || "Politique",
    country: raw.country || "International",
    region: raw.region || raw.country || "International",
    raw_feed_origin:
      raw.raw_feed_origin ||
      (sourceType === "OFFICIEL"
        ? "Sources Institutionnelles"
        : sourceType === "PRESSE"
        ? "Presse Nationale & Internationale"
        : sourceType === "SOURCE_SOCIALE"
        ? "APIs Réseaux"
        : "Signalements Citoyens"),
    ai_analysis_timestamp: new Date().toISOString(),
    verification_badge: raw.verification_badge || verificationBadge,
    verification_reason: raw.verification_reason,
    corroboration_count: raw.corroboration_count || 1,
    corroborating_sources: raw.corroborating_sources,
  };
}

export async function ensureDailyAggregatedNews(): Promise<AggregatedNewsItem[]> {
  const db = await getDatabase();
  const cached = db.data.aggregatedNews || [];
  const { runFullNewsSync } = await import("./newsSyncService.ts");
  if (cached.length >= 10) {
    // Stale-while-revalidate: serve immediately (<15ms on weak BF/AES networks) and refresh in background
    const lastSuccessMs = db.data.newsSyncStatus?.lastSuccessAt
      ? new Date(db.data.newsSyncStatus.lastSuccessAt).getTime()
      : 0;
    if (Date.now() - lastSuccessMs > 60_000 && !db.data.newsSyncStatus?.isSyncing) {
      void runFullNewsSync({ force: false, trigger: "auto" }).catch(() => {});
    }
    return cached;
  }
  await runFullNewsSync({ force: false, trigger: "auto" });
  return db.data.aggregatedNews || [];
}

export async function getAggregatedNews(filter?: {
  type?: string;
  region?: string;
  category?: string;
  verification?: string;
  topOnly?: boolean;
  search?: string;
  limit?: number;
}): Promise<AggregatedNewsItem[]> {
  const { queryAggregatedNews, runFullNewsSync } = await import("./newsSyncService.ts");
  const db = await getDatabase();
  const realCount = (db.data.aggregatedNews || []).filter(
    (i: AggregatedNewsItem) => !/^news_\d{4}-\d{2}-\d{2}_(top|soc|rum)\d*$/i.test(i.id || "")
  ).length;
  if (realCount === 0) {
    await runFullNewsSync({ force: true, trigger: "auto" });
  }
  const result = await queryAggregatedNews({
    type: filter?.type,
    region: filter?.region,
    category: filter?.category,
    verification: filter?.verification,
    topOnly: filter?.topOnly,
    search: filter?.search,
    limit: filter?.limit,
  });
  return result.items;
}

export async function saveAggregatedNewsItem(raw: Partial<AggregatedNewsItem>): Promise<AggregatedNewsItem> {
  const db = await getDatabase();
  if (!db.data.aggregatedNews) db.data.aggregatedNews = [];

  const qualifiedItem = classifyAndQualifySource(raw);
  const existingIdx = db.data.aggregatedNews.findIndex((i: AggregatedNewsItem) => i.id === qualifiedItem.id);

  if (existingIdx >= 0) {
    db.data.aggregatedNews[existingIdx] = qualifiedItem;
  } else {
    db.data.aggregatedNews.unshift(qualifiedItem);
  }

  await db.write();
  return qualifiedItem;
}

export async function runNewsAggregatorPipeline(): Promise<{ count: number; items: AggregatedNewsItem[] }> {
  const { runFullNewsSync } = await import("./newsSyncService.ts");
  await runFullNewsSync({ force: true, trigger: "manual" });

  const db = await getDatabase();
  if (!db.data.aggregatedNews) db.data.aggregatedNews = [];

  // Ingestion depuis les signalements citoyens vérifiés (sans fabriquer de faits)
  if (db.data.citizenReports && db.data.citizenReports.length > 0) {
    for (const report of db.data.citizenReports.slice(0, 5)) {
      const reportId = `news_report_${report.id}`;
      if (!db.data.aggregatedNews.some((a: AggregatedNewsItem) => a.id === reportId)) {
        const badge: VerificationBadgeLabel =
          report.status === "INFOX / FAUX"
            ? "INFOX OU FAUX"
            : report.status === "VÉRIFIÉ"
            ? "VÉRIFIÉ"
            : "EN COURS DE VÉRIFICATION";
        const qualified = classifyAndQualifySource({
          id: reportId,
          title: `Signalement Citoyen : ${report.claim.slice(0, 90)}`,
          summary: report.analysis || report.claim,
          published_at: report.createdAt || new Date().toISOString(),
          source_name: "Veille Citoyenne BlocMonde TV 26",
          source_type: report.status === "INFOX / FAUX" ? "RUMEUR" : "SOURCE_SOCIALE",
          source_url: report.url || "/?tab=factcheck",
          raw_feed_origin: "Signalements Citoyens",
          is_daily_top: false,
          category: report.category,
          verification_badge: badge,
          verification_reason: `Statut citoyen certifié : ${badge}`,
        });
        db.data.aggregatedNews.unshift(qualified);
      }
    }
  }

  db.data.aggregatedNews.sort(
    (a: AggregatedNewsItem, b: AggregatedNewsItem) =>
      new Date(b.published_at).getTime() - new Date(a.published_at).getTime()
  );
  await db.write();

  return {
    count: db.data.aggregatedNews.length,
    items: db.data.aggregatedNews.slice(0, 40),
  };
}

// ==========================================
// RADIO LIVE SESSIONS & INTERVENTIONS PERSISTENCE
// ==========================================

export async function getCurrentLiveSession(): Promise<LiveSessionRecord> {
  const db = await getDatabase();
  if (!db.data.currentLiveSession) {
    db.data.currentLiveSession = {
      id: `live-default-${Date.now()}`,
      status: "OFFLINE",
      title: "Direct Antenne Principale — BlocMonde TV 26",
      audio_stream_url: "/api/radio/stream",
      listener_count: 0,
      created_at: Date.now(),
      updated_at: Date.now(),
      active_broadcast_caller_id: null,
      active_broadcast_audio: null,
    };
    await db.write();
  }
  return db.data.currentLiveSession;
}

export async function startLiveSession(params: {
  title?: string;
  hostUserId?: string;
  hostName?: string;
}): Promise<LiveSessionRecord> {
  const db = await getDatabase();
  const now = Date.now();

  // RÈGLE 18 : Protection contre les doubles sessions
  // Si une session LIVE existe déjà et est active, la réutiliser plutôt que de dupliquer
  if (db.data.currentLiveSession?.status === "LIVE" && db.data.currentLiveSession.id) {
    if (params.title) db.data.currentLiveSession.title = params.title;
    if (params.hostName) db.data.currentLiveSession.host_name = params.hostName;
    db.data.currentLiveSession.updated_at = now;
    await db.write();
    return db.data.currentLiveSession;
  }

  const session: LiveSessionRecord = {
    id: `session-${now}-${Math.random().toString(36).substring(2, 7)}`,
    status: "LIVE",
    title: params.title || "STUDIO ANTENNE EN DIRECT — BMT26",
    started_at: now,
    host_user_id: params.hostUserId || "admin",
    host_name: params.hostName || "Animateur BMT26",
    audio_stream_url: "/api/radio/hls/live.m3u8",
    listener_count: 0,
    created_at: now,
    updated_at: now,
    active_broadcast_caller_id: null,
    active_broadcast_audio: null,
  };

  db.data.currentLiveSession = session;
  if (!db.data.liveSessions) db.data.liveSessions = [];
  db.data.liveSessions.unshift(session);
  await db.write();
  return session;
}

export async function stopLiveSession(sessionId?: string): Promise<LiveSessionRecord> {
  const db = await getDatabase();
  const now = Date.now();
  const current = await getCurrentLiveSession();

  current.status = "ENDED";
  current.ended_at = now;
  current.updated_at = now;
  current.active_broadcast_caller_id = null;
  current.active_broadcast_audio = null;

  if (db.data.liveSessions) {
    const target = db.data.liveSessions.find((s: LiveSessionRecord) => s.id === (sessionId || current.id));
    if (target) {
      target.status = "ENDED";
      target.ended_at = now;
      target.updated_at = now;
    }
  }

  // Create an offline session as current
  const offlineSession: LiveSessionRecord = {
    id: `session-offline-${now}`,
    status: "OFFLINE",
    title: "STUDIO RADIO EN PAUSE",
    audio_stream_url: "/api/radio/stream",
    listener_count: 0,
    created_at: now,
    updated_at: now,
    active_broadcast_caller_id: null,
    active_broadcast_audio: null,
  };
  db.data.currentLiveSession = offlineSession;
  await db.write();
  return offlineSession;
}

export async function updateLiveSessionBroadcast(
  callerId: string | null,
  audioData?: { id: string; name: string; audioData?: string; audioUrl?: string } | null
): Promise<LiveSessionRecord> {
  const db = await getDatabase();
  const current = await getCurrentLiveSession();
  current.active_broadcast_caller_id = callerId;
  current.active_broadcast_audio = audioData || null;
  current.updated_at = Date.now();
  await db.write();
  return current;
}

export async function updateLiveSessionListenerCount(count: number): Promise<LiveSessionRecord> {
  const db = await getDatabase();
  const current = await getCurrentLiveSession();
  current.listener_count = count;
  current.updated_at = Date.now();
  await db.write();
  return current;
}

export async function getRadioStudioConfig(): Promise<{
  antennaPhone: string;
  antennaWhatsapp: string;
  updatedAt: number;
}> {
  const db = await getDatabase();
  if (!db.data.radioStudioConfig) {
    db.data.radioStudioConfig = {
      antennaPhone: "",
      antennaWhatsapp: "",
      updatedAt: Date.now(),
    };
    await db.write();
  }
  return {
    antennaPhone: db.data.radioStudioConfig.antennaPhone || "",
    antennaWhatsapp: db.data.radioStudioConfig.antennaWhatsapp || "",
    updatedAt: db.data.radioStudioConfig.updatedAt || Date.now(),
  };
}

export async function updateRadioStudioConfig(params: {
  antennaPhone?: string;
  antennaWhatsapp?: string;
}): Promise<{
  antennaPhone: string;
  antennaWhatsapp: string;
  updatedAt: number;
}> {
  const db = await getDatabase();
  const current = db.data.radioStudioConfig || {
    antennaPhone: "",
    antennaWhatsapp: "",
    updatedAt: Date.now(),
  };
  const next = {
    antennaPhone:
      params.antennaPhone !== undefined ? params.antennaPhone.trim().slice(0, 40) : current.antennaPhone || "",
    antennaWhatsapp:
      params.antennaWhatsapp !== undefined
        ? params.antennaWhatsapp.trim().slice(0, 40)
        : current.antennaWhatsapp || "",
    updatedAt: Date.now(),
  };
  db.data.radioStudioConfig = next;
  await db.write();
  return next;
}

export async function getLiveInterventions(): Promise<LiveInterventionRecord[]> {
  const db = await getDatabase();
  if (!db.data.liveInterventions) {
    db.data.liveInterventions = [];
    await db.write();
  }
  return db.data.liveInterventions;
}

export async function createLiveIntervention(data: {
  user_id?: string;
  user_name: string;
  city?: string;
  type?: "vocal" | "duplex_request" | "live_call";
  audio_url?: string;
  audio_data?: string;
  audio_mime_type?: string;
  duration?: string;
  topic?: string;
}): Promise<LiveInterventionRecord> {
  const db = await getDatabase();
  if (!db.data.liveInterventions) db.data.liveInterventions = [];

  const now = Date.now();
  const intervention: LiveInterventionRecord = {
    id: `interv-${now}-${Math.random().toString(36).substring(2, 6)}`,
    user_id: data.user_id || "anonymous_auditor",
    user_name: data.user_name.trim(),
    city: data.city?.trim() || "Burkina Faso",
    type: data.type || (data.audio_data ? "vocal" : "live_call"),
    audio_url: data.audio_url,
    audio_data: data.audio_data,
    audio_mime_type: data.audio_mime_type || "audio/webm",
    duration: data.duration || "0:30",
    topic: data.topic?.trim() || undefined,
    status: "PENDING",
    created_at: now,
  };

  db.data.liveInterventions.unshift(intervention);
  await db.write();
  return intervention;
}

export async function updateLiveInterventionStatus(
  id: string,
  status: LiveInterventionStatus,
  metadata?: {
    reviewed_by?: string;
    rejection_reason?: string;
  }
): Promise<LiveInterventionRecord | null> {
  const db = await getDatabase();
  if (!db.data.liveInterventions) return null;

  const target = db.data.liveInterventions.find((i: LiveInterventionRecord) => i.id === id);
  if (!target) return null;

  target.status = status;
  target.reviewed_at = Date.now();
  if (metadata?.reviewed_by) target.reviewed_by = metadata.reviewed_by;
  if (metadata?.rejection_reason) target.rejection_reason = metadata.rejection_reason;
  if (status === "BROADCASTING" || status === "BROADCASTED") {
    target.broadcasted_at = Date.now();
  }

  await db.write();
  return target;
}

export async function deleteLiveIntervention(id: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.liveInterventions) return false;
  const initialLen = db.data.liveInterventions.length;
  db.data.liveInterventions = db.data.liveInterventions.filter((i: LiveInterventionRecord) => i.id !== id);
  const changed = db.data.liveInterventions.length !== initialLen;
  if (changed) await db.write();
  return changed;
}

export async function createLiveInvitation(data: {
  live_session_id: string;
  created_by: string;
  guest_name?: string;
  role?: "guest_expert" | "correspondent";
  validityHours?: number;
}): Promise<LiveInvitationRecord> {
  const db = await getDatabase();
  if (!db.data.liveInvitations) db.data.liveInvitations = [];

  const now = Date.now();
  const validity = (data.validityHours || 2) * 60 * 60 * 1000;
  const token = `inv_${now}_${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 6)}`;

  const invitation: LiveInvitationRecord = {
    id: `inv-rec-${now}`,
    token,
    live_session_id: data.live_session_id,
    created_by: data.created_by,
    guest_name: data.guest_name?.trim() || undefined,
    role: data.role || "guest_expert",
    expires_at: now + validity,
    status: "ACTIVE",
    created_at: now,
  };

  db.data.liveInvitations.unshift(invitation);
  await db.write();
  return invitation;
}

export async function getLiveInvitationByToken(token: string): Promise<LiveInvitationRecord | null> {
  const db = await getDatabase();
  if (!db.data.liveInvitations) return null;
  const inv = db.data.liveInvitations.find((i: LiveInvitationRecord) => i.token === token);
  if (!inv) return null;
  if (inv.status === "ACTIVE" && Date.now() > inv.expires_at) {
    inv.status = "EXPIRED";
    await db.write();
  }
  return inv;
}

export async function useLiveInvitation(token: string): Promise<LiveInvitationRecord | null> {
  const db = await getDatabase();
  const inv = await getLiveInvitationByToken(token);
  if (!inv || inv.status !== "ACTIVE") return null;
  inv.status = "USED";
  await db.write();
  return inv;
}

// ==========================================
// GUEST SESSIONS & DUPLEX WEBRTC (BMT26)
// ==========================================

export async function createGuestSession(data: {
  live_session_id: string;
  created_by: string;
  guest_name?: string;
  guest_user_id?: string;
  role?: string;
  validityHours?: number;
}): Promise<GuestSessionRecord> {
  const db = await getDatabase();
  if (!db.data.guestSessions) db.data.guestSessions = [];

  const now = Date.now();
  const validity = (data.validityHours || 2) * 60 * 60 * 1000;
  const token = `guest_${now}_${Math.random().toString(36).substring(2, 10)}${Math.random().toString(36).substring(2, 8)}`;

  const session: GuestSessionRecord = {
    id: `guest-sess-${now}-${Math.random().toString(36).substring(2, 6)}`,
    live_session_id: data.live_session_id,
    token,
    created_by: data.created_by,
    expires_at: now + validity,
    status: "WAITING",
    guest_name: data.guest_name?.trim() || undefined,
    guest_user_id: data.guest_user_id || undefined,
    role: data.role || "guest_duplex",
    is_on_air: false,
    webrtc_connected: false,
    created_at: now,
    updated_at: now,
  };

  db.data.guestSessions.unshift(session);

  // Synchroniser également avec liveInvitations pour compatibilité
  if (!db.data.liveInvitations) db.data.liveInvitations = [];
  db.data.liveInvitations.unshift({
    id: session.id,
    token: session.token,
    live_session_id: session.live_session_id,
    created_by: session.created_by,
    guest_name: session.guest_name,
    role: "guest_expert",
    expires_at: session.expires_at,
    status: "ACTIVE",
    created_at: session.created_at,
  });

  await db.write();
  return session;
}

export async function getGuestSessionByToken(token: string): Promise<GuestSessionRecord | null> {
  const db = await getDatabase();
  if (!db.data.guestSessions) return null;
  const sess = db.data.guestSessions.find((g: GuestSessionRecord) => g.token === token);
  if (!sess) return null;

  if (sess.status !== "EXPIRED" && sess.status !== "DISCONNECTED" && Date.now() > sess.expires_at) {
    sess.status = "EXPIRED";
    sess.updated_at = Date.now();
    await db.write();
  }
  return sess;
}

export async function updateGuestSessionStatus(
  tokenOrId: string,
  status: GuestSessionStatus,
  meta: Partial<GuestSessionRecord> = {}
): Promise<GuestSessionRecord | null> {
  const db = await getDatabase();
  if (!db.data.guestSessions) return null;

  const sess = db.data.guestSessions.find(
    (g: GuestSessionRecord) => g.token === tokenOrId || g.id === tokenOrId
  );
  if (!sess) return null;

  sess.status = status;
  sess.updated_at = Date.now();
  if (meta.is_on_air !== undefined) sess.is_on_air = meta.is_on_air;
  if (meta.webrtc_connected !== undefined) sess.webrtc_connected = meta.webrtc_connected;
  if (meta.guest_name) sess.guest_name = meta.guest_name;
  if (meta.guest_user_id) sess.guest_user_id = meta.guest_user_id;

  await db.write();
  return sess;
}

export async function getGuestSessionsForLive(liveSessionId: string): Promise<GuestSessionRecord[]> {
  const db = await getDatabase();
  if (!db.data.guestSessions) return [];
  return db.data.guestSessions.filter((g: GuestSessionRecord) => g.live_session_id === liveSessionId);
}

export async function getActiveGuestSessionForLive(liveSessionId: string): Promise<GuestSessionRecord | null> {
  const db = await getDatabase();
  if (!db.data.guestSessions) return null;
  return (
    db.data.guestSessions.find(
      (g: GuestSessionRecord) =>
        g.live_session_id === liveSessionId && (g.status === "CONNECTED" || g.status === "ON_AIR")
    ) || null
  );
}

// ==========================================
// PARTICIPANTS DU DIRECT (AUDITEURS & INTERVENANTS)
// ==========================================

export async function addLiveParticipant(
  sessionId: string,
  userId: string,
  userName?: string,
  role: "host" | "speaker" | "listener" | "guest" = "listener"
): Promise<LiveParticipantRecord> {
  const db = await getDatabase();
  if (!db.data.liveParticipants) db.data.liveParticipants = [];

  const existing = db.data.liveParticipants.find(
    (p: LiveParticipantRecord) => p.session_id === sessionId && p.user_id === userId && p.status === "CONNECTED"
  );
  if (existing) {
    if (userName) existing.user_name = userName;
    existing.role = role;
    await db.write();
    return existing;
  }

  const participant: LiveParticipantRecord = {
    id: `part-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    session_id: sessionId,
    user_id: userId,
    user_name: userName || "Auditeur",
    role,
    status: "CONNECTED",
    joined_at: Date.now(),
  };

  db.data.liveParticipants.push(participant);
  await db.write();
  return participant;
}

export async function removeLiveParticipant(sessionId: string, userId: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.liveParticipants) return false;

  const participant = db.data.liveParticipants.find(
    (p: LiveParticipantRecord) => p.session_id === sessionId && p.user_id === userId && p.status === "CONNECTED"
  );
  if (participant) {
    participant.status = "LEFT";
    participant.left_at = Date.now();
    await db.write();
    return true;
  }
  return false;
}

export async function getLiveParticipants(sessionId: string): Promise<LiveParticipantRecord[]> {
  const db = await getDatabase();
  if (!db.data.liveParticipants) return [];
  return db.data.liveParticipants.filter(
    (p: LiveParticipantRecord) => p.session_id === sessionId && p.status === "CONNECTED"
  );
}

// ==========================================
// DEMANDES DE PAROLE AUDITEURS (SPEAKER REQUESTS)
// ==========================================

export async function createSpeakerRequest(data: {
  session_id: string;
  user_id: string;
  user_name: string;
  city?: string;
  topic?: string;
}): Promise<LiveSpeakerRequestRecord> {
  const db = await getDatabase();
  if (!db.data.liveSpeakerRequests) db.data.liveSpeakerRequests = [];

  const now = Date.now();
  const duplexToken = `duplex_${now}_${Math.random().toString(36).substring(2, 10)}`;

  const request: LiveSpeakerRequestRecord = {
    id: `req-${now}-${Math.random().toString(36).substring(2, 6)}`,
    session_id: data.session_id,
    user_id: data.user_id,
    user_name: data.user_name,
    city: data.city || "Burkina Faso",
    topic: data.topic,
    status: "PENDING",
    duplex_token: duplexToken,
    requested_at: now,
  };

  db.data.liveSpeakerRequests.unshift(request);

  // Synchronisation avec live_interventions
  if (!db.data.liveInterventions) db.data.liveInterventions = [];
  db.data.liveInterventions.unshift({
    id: request.id,
    user_id: request.user_id,
    user_name: request.user_name,
    city: request.city,
    type: "live_call",
    duration: "Direct",
    topic: request.topic,
    status: "PENDING",
    created_at: now,
  });

  await db.write();
  return request;
}

export async function updateSpeakerRequestStatus(
  requestId: string,
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "COMPLETED" | "CANCELLED",
  processedBy?: string,
  rejectionReason?: string
): Promise<LiveSpeakerRequestRecord | null> {
  const db = await getDatabase();
  if (!db.data.liveSpeakerRequests) return null;

  const req = db.data.liveSpeakerRequests.find((r: LiveSpeakerRequestRecord) => r.id === requestId);
  if (!req) return null;

  req.status = status;
  req.processed_at = Date.now();
  if (processedBy) req.processed_by = processedBy;
  if (rejectionReason) req.rejection_reason = rejectionReason;

  // Synchronisation avec live_interventions
  if (db.data.liveInterventions) {
    const intervention = db.data.liveInterventions.find((i: LiveInterventionRecord) => i.id === requestId);
    if (intervention) {
      if (status === "ACCEPTED") intervention.status = "APPROVED";
      else if (status === "REJECTED") intervention.status = "REJECTED";
      else if (status === "COMPLETED") intervention.status = "BROADCASTED";
      intervention.reviewed_at = Date.now();
      if (processedBy) intervention.reviewed_by = processedBy;
      if (rejectionReason) intervention.rejection_reason = rejectionReason;
    }
  }

  await db.write();
  return req;
}

export async function getSpeakerRequestsForSession(sessionId: string): Promise<LiveSpeakerRequestRecord[]> {
  const db = await getDatabase();
  if (!db.data.liveSpeakerRequests) return [];
  return db.data.liveSpeakerRequests.filter((r: LiveSpeakerRequestRecord) => r.session_id === sessionId);
}

// ==========================================
// JOURNAL DES ÉVÉNEMENTS DU DIRECT (LIVE EVENTS & LOGS)
// ==========================================

export async function logLiveEvent(
  sessionId: string,
  eventType: string,
  userId?: string,
  details?: any
): Promise<LiveEventRecord> {
  const db = await getDatabase();
  if (!db.data.liveEvents) db.data.liveEvents = [];

  const event: LiveEventRecord = {
    id: `ev-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    session_id: sessionId,
    event_type: eventType,
    user_id: userId,
    details,
    created_at: Date.now(),
  };

  db.data.liveEvents.unshift(event);
  if (db.data.liveEvents.length > 500) {
    db.data.liveEvents.length = 500;
  }
  await db.write();
  return event;
}

export async function getLiveEvents(sessionId?: string, limit: number = 50): Promise<LiveEventRecord[]> {
  const db = await getDatabase();
  if (!db.data.liveEvents) return [];
  if (sessionId) {
    return db.data.liveEvents.filter((e: LiveEventRecord) => e.session_id === sessionId).slice(0, limit);
  }
  return db.data.liveEvents.slice(0, limit);
}

export async function saveUserSuggestion(data: {
  name: string;
  contact?: string;
  category: "Amélioration des réponses" | "Signalement de source" | "Fonctionnalité souhaitée" | "Partenariat / Rédaction" | "Autre";
  suggestion: string;
}): Promise<UserSuggestion> {
  const db = await getDatabase();
  if (!db.data.suggestions) {
    db.data.suggestions = [];
  }
  const newSuggestion: UserSuggestion = {
    id: `sug-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    name: data.name.trim(),
    contact: data.contact?.trim() || undefined,
    category: data.category,
    suggestion: data.suggestion.trim(),
    timestamp: new Date().toISOString(),
    status: "NOUVEAU",
  };
  db.data.suggestions.unshift(newSuggestion);
  await db.write();
  return newSuggestion;
}

export async function getUserSuggestions(): Promise<UserSuggestion[]> {
  const db = await getDatabase();
  return db.data.suggestions || [];
}

export async function updateUserSuggestionStatus(
  id: string,
  status: "NOUVEAU" | "EN_COURS" | "TRAITÉ",
  adminNotes?: string
): Promise<UserSuggestion | null> {
  const db = await getDatabase();
  if (!db.data.suggestions) return null;
  const item = db.data.suggestions.find((s: UserSuggestion) => s.id === id);
  if (!item) return null;
  item.status = status;
  if (adminNotes !== undefined) {
    item.adminNotes = adminNotes;
  }
  await db.write();
  return item;
}

// ==========================================
// QUOTAS VEENEM & LIMITES DE CYCLES (21 HEURES)
// ==========================================

export const CYCLE_DURATION_MS = 21 * 60 * 60 * 1000; // Exactement 21 heures
export const FREE_QUESTIONS_PER_CYCLE = 20; // 20 questions par cycle
export const FREE_RADIO_SECONDS_PER_CYCLE = 90 * 60; // 1 heure 30 minutes (5400 secondes)

export async function getUserActiveSubscription(userId: string, userEmail?: string): Promise<UserSubscription | null> {
  if (!userId && !userEmail) return null;
  if (userId === "alasslcrking@gmail.com" || userEmail?.toLowerCase() === "alasslcrking@gmail.com") {
    return {
      id: "sub-master-admin",
      userId: userId || "alasslcrking@gmail.com",
      userEmail: "alasslcrking@gmail.com",
      userName: "Administrateur Principal BMT26",
      planId: "plan-institutional",
      planName: "Accès Institutionnel Permanent BMT26",
      amount: 0,
      currency: "FCFA",
      paymentMethod: "Accès Système Maître",
      status: "ACTIVE",
      activatedAt: Date.now() - 30 * 86400 * 1000,
      expiresAt: Date.now() + 365 * 86400 * 1000,
      createdAt: new Date().toISOString(),
    };
  }

  const db = await getDatabase();
  if (!db.data.userSubscriptions) return null;

  const now = Date.now();
  const normalizedEmail = userEmail?.trim().toLowerCase();
  const sub = db.data.userSubscriptions.find(
    (s: UserSubscription) =>
      s.status === "ACTIVE" &&
      s.expiresAt > now &&
      (s.userId === userId || (normalizedEmail && s.userEmail?.toLowerCase() === normalizedEmail))
  );

  return sub || null;
}

export async function getUserUsageState(userId: string, userEmail?: string): Promise<UserUsageState> {
  const db = await getDatabase();
  if (!db.data.userUsageRecords) {
    db.data.userUsageRecords = [];
  }

  const now = Date.now();
  const activeSub = await getUserActiveSubscription(userId, userEmail);
  const isMasterAdmin = userId === "alasslcrking@gmail.com" || userEmail?.toLowerCase() === "alasslcrking@gmail.com";
  const isUnlimited = Boolean(activeSub || isMasterAdmin);

  let record = db.data.userUsageRecords.find((r: UserUsageRecord) => r.userId === userId);
  let changed = false;

  if (!record) {
    record = {
      userId,
      cycleStartedAt: now,
      questionsCount: 0,
      radioSeconds: 0,
      updatedAt: now,
    };
    db.data.userUsageRecords.push(record);
    changed = true;
  } else {
    // Garde-fou sur les horodatages corrompus ou futurs
    if (!Number.isFinite(record.cycleStartedAt) || record.cycleStartedAt <= 0 || record.cycleStartedAt > now) {
      record.cycleStartedAt = now;
      record.questionsCount = 0;
      record.radioSeconds = 0;
      record.updatedAt = now;
      changed = true;
    } else {
      // Vérification de l'expiration du cycle de 21 heures
      const elapsed = now - record.cycleStartedAt;
      if (elapsed >= CYCLE_DURATION_MS) {
        // Renouvellement automatique du cycle de 21h
        record.cycleStartedAt = now;
        record.questionsCount = 0;
        record.radioSeconds = 0;
        record.updatedAt = now;
        changed = true;
      }
    }
    if (!Number.isFinite(record.questionsCount) || record.questionsCount < 0) {
      record.questionsCount = 0;
      changed = true;
    }
  }

  if (changed) {
    await db.write();
  }

  const cycleResetAt = record.cycleStartedAt + CYCLE_DURATION_MS;
  const cycleRemainingMs = Math.max(0, cycleResetAt - now);
  const questionsCount = Math.min(FREE_QUESTIONS_PER_CYCLE, Math.max(0, Number(record.questionsCount) || 0));
  const radioSeconds = Math.max(0, Number(record.radioSeconds) || 0);

  return {
    userId,
    cycleStartedAt: record.cycleStartedAt,
    cycleResetAt,
    cycleRemainingMs,
    questionsCount,
    questionsLimit: FREE_QUESTIONS_PER_CYCLE,
    remainingQuestions: isUnlimited ? 9999 : Math.max(0, FREE_QUESTIONS_PER_CYCLE - questionsCount),
    radioSeconds,
    radioLimitSeconds: FREE_RADIO_SECONDS_PER_CYCLE,
    remainingRadioSeconds: isUnlimited ? 999999 : Math.max(0, FREE_RADIO_SECONDS_PER_CYCLE - radioSeconds),
    isUnlimited,
    subscription: activeSub,
    serverTime: now,
  };
}

export async function canUserAskQuestion(userId: string, userEmail?: string): Promise<{
  allowed: boolean;
  remainingQuestions: number;
  cycleRemainingMs: number;
  cycleResetAt: number;
  isUnlimited: boolean;
  questionsCount: number;
  usage: UserUsageState;
}> {
  const usage = await getUserUsageState(userId, userEmail);
  const allowed = usage.isUnlimited || usage.remainingQuestions > 0;
  return {
    allowed,
    remainingQuestions: usage.remainingQuestions,
    cycleRemainingMs: usage.cycleRemainingMs,
    cycleResetAt: usage.cycleResetAt,
    isUnlimited: usage.isUnlimited,
    questionsCount: usage.questionsCount,
    usage,
  };
}

export async function consumeUserQuestion(userId: string, userEmail?: string): Promise<UserUsageState> {
  const db = await getDatabase();
  const usage = await getUserUsageState(userId, userEmail);

  if (usage.isUnlimited) {
    return usage;
  }

  const record = db.data.userUsageRecords?.find((r: UserUsageRecord) => r.userId === userId);
  if (record) {
    record.questionsCount = Math.min(FREE_QUESTIONS_PER_CYCLE, Math.max(0, Number(record.questionsCount) || 0) + 1);
    record.lastQuestionAt = Date.now();
    record.updatedAt = Date.now();
    await db.write();
  }

  return getUserUsageState(userId, userEmail);
}

export async function recordRadioHeartbeat(
  userId: string,
  secondsListened: number
): Promise<{
  allowed: boolean;
  remainingRadioSeconds: number;
  cycleRemainingMs: number;
  isUnlimited: boolean;
  radioSeconds: number;
}> {
  const db = await getDatabase();
  const usage = await getUserUsageState(userId);

  if (usage.isUnlimited) {
    return {
      allowed: true,
      remainingRadioSeconds: 999999,
      cycleRemainingMs: usage.cycleRemainingMs,
      isUnlimited: true,
      radioSeconds: 0,
    };
  }

  const record = db.data.userUsageRecords?.find((r: UserUsageRecord) => r.userId === userId);
  if (record) {
    const current = record.radioSeconds || 0;
    const increment = Math.max(0, Math.min(120, secondsListened)); // Garde-fou 120s max par heartbeat
    record.radioSeconds = Math.min(FREE_RADIO_SECONDS_PER_CYCLE, current + increment);
    record.lastRadioHeartbeat = Date.now();
    record.updatedAt = Date.now();
    await db.write();
  }

  const updatedUsage = await getUserUsageState(userId);
  const allowed = updatedUsage.remainingRadioSeconds > 0;

  return {
    allowed,
    remainingRadioSeconds: updatedUsage.remainingRadioSeconds,
    cycleRemainingMs: updatedUsage.cycleRemainingMs,
    isUnlimited: false,
    radioSeconds: updatedUsage.radioSeconds,
  };
}

export async function resetUserUsage(userId: string): Promise<UserUsageState> {
  const db = await getDatabase();
  if (db.data.userUsageRecords) {
    const record = db.data.userUsageRecords.find((r: UserUsageRecord) => r.userId === userId);
    if (record) {
      record.cycleStartedAt = Date.now();
      record.questionsCount = 0;
      record.radioSeconds = 0;
      record.updatedAt = Date.now();
      await db.write();
    }
  }
  return getUserUsageState(userId);
}

// ==========================================
// OFFRES & SOUSCRIPTIONS D'ACCÈS PAYANT
// ==========================================

export async function getSubscriptionPlans(): Promise<SubscriptionPlan[]> {
  const db = await getDatabase();
  return db.data.subscriptionPlans || DEFAULT_SUBSCRIPTION_PLANS;
}

export async function saveSubscriptionPlan(plan: SubscriptionPlan): Promise<SubscriptionPlan> {
  const db = await getDatabase();
  if (!db.data.subscriptionPlans) {
    db.data.subscriptionPlans = [...DEFAULT_SUBSCRIPTION_PLANS];
  }
  const idx = db.data.subscriptionPlans.findIndex((p: SubscriptionPlan) => p.id === plan.id);
  if (idx >= 0) {
    db.data.subscriptionPlans[idx] = plan;
  } else {
    db.data.subscriptionPlans.push(plan);
  }
  await db.write();
  return plan;
}

export async function getUserSubscriptions(userId?: string): Promise<UserSubscription[]> {
  const db = await getDatabase();
  const list = db.data.userSubscriptions || [];
  if (userId) {
    return list.filter((s: UserSubscription) => s.userId === userId);
  }
  return list;
}

export async function activateUserSubscription(data: {
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: string;
  paymentMethod: string;
  paymentReference?: string;
  adminNotes?: string;
  durationHoursOverride?: number;
}): Promise<UserSubscription> {
  const db = await getDatabase();
  if (!db.data.userSubscriptions) {
    db.data.userSubscriptions = [];
  }

  const plans = await getSubscriptionPlans();
  const plan = plans.find((p) => p.id === data.planId) || plans[0];
  const durationHours = data.durationHoursOverride || plan.durationHours || 24;
  const now = Date.now();
  const expiresAt = now + durationHours * 3600 * 1000;

  const newSub: UserSubscription = {
    id: `sub-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    userId: data.userId,
    userEmail: data.userEmail,
    userName: data.userName || "Abonné VEENEM",
    planId: plan.id,
    planName: plan.name,
    amount: plan.price,
    currency: plan.currency,
    paymentMethod: data.paymentMethod,
    paymentReference: data.paymentReference || `TX-${Date.now()}`,
    status: "ACTIVE",
    activatedAt: now,
    expiresAt,
    createdAt: new Date().toISOString(),
    adminNotes: data.adminNotes,
  };

  db.data.userSubscriptions.unshift(newSub);
  await db.write();
  return newSub;
}

export async function updateSubscriptionStatus(
  id: string,
  status: "ACTIVE" | "PENDING" | "EXPIRED" | "CANCELLED",
  adminNotes?: string
): Promise<UserSubscription | null> {
  const db = await getDatabase();
  if (!db.data.userSubscriptions) return null;
  const sub = db.data.userSubscriptions.find((s: UserSubscription) => s.id === id);
  if (!sub) return null;
  sub.status = status;
  if (adminNotes !== undefined) {
    sub.adminNotes = adminNotes;
  }
  await db.write();
  return sub;
}

// ==========================================
// GESTION DES TRANSACTIONS DE PAIEMENT VEENEM PRO
// ==========================================

export async function getPaymentTransactions(userId?: string): Promise<PaymentTransaction[]> {
  const db = await getDatabase();
  const list = db.data.paymentTransactions || [];
  if (userId) {
    return list.filter((t: PaymentTransaction) => t.userId === userId);
  }
  return list;
}

export async function getPaymentTransactionById(id: string): Promise<PaymentTransaction | null> {
  const db = await getDatabase();
  const list = db.data.paymentTransactions || [];
  return list.find((t: PaymentTransaction) => t.id === id) || null;
}

export async function createPaymentTransaction(data: {
  id?: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: string;
  planName: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  customerPhone?: string;
  status?: "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED" | "PENDING_MERCHANT_CONFIG" | "REFUND_PENDING" | "REFUNDED";
  provider: "ligdicash" | "cinetpay" | "manual_admin" | "unconfigured";
  providerRef?: string;
  providerPaymentUrl?: string;
  metadata?: Record<string, any>;
  failureReason?: string;
  signature?: string;
}): Promise<PaymentTransaction> {
  const db = await getDatabase();
  if (!db.data.paymentTransactions) {
    db.data.paymentTransactions = [];
  }

  const nowIso = new Date().toISOString();
  const newTx: PaymentTransaction = {
    id: data.id || `veenem-tx-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    userId: data.userId,
    userEmail: data.userEmail,
    userName: data.userName || "Auditeur VEENEM",
    planId: data.planId,
    planName: data.planName,
    amount: data.amount,
    currency: data.currency || "FCFA",
    paymentMethod: data.paymentMethod,
    customerPhone: data.customerPhone,
    status: data.status || "PENDING",
    provider: data.provider,
    providerRef: data.providerRef,
    providerPaymentUrl: data.providerPaymentUrl,
    metadata: data.metadata,
    createdAt: nowIso,
    updatedAt: nowIso,
    failureReason: data.failureReason,
    signature: data.signature,
  };

  db.data.paymentTransactions.unshift(newTx);
  await db.write();
  return newTx;
}

export async function updatePaymentTransaction(
  id: string,
  patch: Partial<PaymentTransaction>
): Promise<PaymentTransaction | null> {
  const db = await getDatabase();
  if (!db.data.paymentTransactions) return null;
  const tx = db.data.paymentTransactions.find((t: PaymentTransaction) => t.id === id);
  if (!tx) return null;

  Object.assign(tx, patch, { updatedAt: new Date().toISOString() });
  await db.write();
  return tx;
}

export async function appendPaymentAuditLog(entry: {
  transactionId: string;
  provider: string;
  event: string;
  status: string;
  message: string;
  actor?: string;
  metadata?: Record<string, any>;
}): Promise<PaymentAuditLog> {
  const db = await getDatabase();
  if (!db.data.paymentAuditLogs) {
    db.data.paymentAuditLogs = [];
  }
  const log: PaymentAuditLog = {
    id: `pay-audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    transactionId: entry.transactionId,
    provider: entry.provider,
    event: entry.event,
    status: entry.status,
    message: entry.message,
    actor: entry.actor,
    metadata: entry.metadata,
  };
  db.data.paymentAuditLogs.unshift(log);
  if (db.data.paymentAuditLogs.length > 500) {
    db.data.paymentAuditLogs = db.data.paymentAuditLogs.slice(0, 500);
  }
  await db.write();
  return log;
}

export async function getPaymentAuditLogs(transactionId?: string, limit = 100): Promise<PaymentAuditLog[]> {
  const db = await getDatabase();
  const list = db.data.paymentAuditLogs || [];
  const filtered = transactionId ? list.filter((l: PaymentAuditLog) => l.transactionId === transactionId) : list;
  return filtered.slice(0, Math.max(1, Math.min(500, limit)));
}

// ==========================================
// SYSTÈME DE NOTATION DE VEENEM (AVIS CITOYENS)
// ==========================================

export async function saveVeenemRating(data: {
  userId?: string;
  userName: string;
  userContact?: string;
  rating: number;
  criteria?: {
    accuracy?: number;
    speed?: number;
    aesCoverage?: number;
    clarity?: number;
  };
  comment: string;
}): Promise<VeenemRating> {
  const db = await getDatabase();
  if (!db.data.veenemRatings) {
    db.data.veenemRatings = [...DEFAULT_VEENEM_RATINGS];
  }

  const cleanRating = Math.max(1, Math.min(5, Math.round(data.rating || 5)));
  const newRating: VeenemRating = {
    id: `rat-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    userId: data.userId || `user-${Date.now()}`,
    userName: data.userName.trim() || "Auditeur Anonyme",
    userContact: data.userContact?.trim() || undefined,
    rating: cleanRating,
    criteria: {
      accuracy: Math.max(1, Math.min(5, data.criteria?.accuracy || cleanRating)),
      speed: Math.max(1, Math.min(5, data.criteria?.speed || cleanRating)),
      aesCoverage: Math.max(1, Math.min(5, data.criteria?.aesCoverage || cleanRating)),
      clarity: Math.max(1, Math.min(5, data.criteria?.clarity || cleanRating)),
    },
    comment: data.comment.trim(),
    timestamp: new Date().toISOString(),
    createdAt: Date.now(),
    status: "APPROVED",
  };

  db.data.veenemRatings.unshift(newRating);
  await db.write();
  return newRating;
}

export async function getVeenemRatingsStats(includeAll: boolean = false): Promise<{
  ratings: VeenemRating[];
  average: number;
  count: number;
  breakdown: Record<number, number>;
}> {
  const db = await getDatabase();
  const all = db.data.veenemRatings || DEFAULT_VEENEM_RATINGS;
  const filtered = includeAll ? all : all.filter((r: VeenemRating) => r.status === "APPROVED");

  const breakdown: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;

  for (const item of filtered) {
    const star = Math.max(1, Math.min(5, Math.round(item.rating)));
    breakdown[star] = (breakdown[star] || 0) + 1;
    sum += item.rating;
  }

  const count = filtered.length;
  const average = count > 0 ? Number((sum / count).toFixed(1)) : 5.0;

  return {
    ratings: filtered,
    average,
    count,
    breakdown,
  };
}

export async function updateVeenemRatingStatus(
  id: string,
  status: "APPROVED" | "PENDING" | "ARCHIVED",
  adminNotes?: string
): Promise<VeenemRating | null> {
  const db = await getDatabase();
  if (!db.data.veenemRatings) return null;
  const rating = db.data.veenemRatings.find((r: VeenemRating) => r.id === id);
  if (!rating) return null;
  rating.status = status;
  if (adminNotes !== undefined) {
    rating.adminNotes = adminNotes;
  }
  await db.write();
  return rating;
}

export async function deleteVeenemRating(id: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.veenemRatings) return false;
  const idx = db.data.veenemRatings.findIndex((r: VeenemRating) => r.id === id);
  if (idx < 0) return false;
  db.data.veenemRatings.splice(idx, 1);
  await db.write();
  return true;
}

export const DEFAULT_IMAGE_AI_CONFIG: ImageAiConfig = {
  isEnabled: true,
  activeProvider: "gemini",
  geminiModel: "gemini-3.1-flash-lite-image",
  openaiModel: "dall-e-3",
  supportedResolutions: ["1024x1024", "1K", "2K", "768x768", "512x512"],
  supportedFormats: ["1:1", "3:4", "4:3", "9:16", "16:9"],
  supportedStyles: [
    "photoréaliste",
    "photographie",
    "illustration",
    "dessin",
    "peinture",
    "cinématographique",
    "artistique",
    "professionnel",
    "documentaire",
    "affiche",
    "infographie",
  ],
  maxDailyGenerationsPerUser: 30,
  maxUploadSizeBytes: 15 * 1024 * 1024,
  allowWatermarkLogo: true,
  requirePaidKeyNotice: false,
  systemInstruction: "Tu es le Moteur Officiel de Création Visuelle et Graphique de VEENEM — BlocMonde TV 26.",
  updatedAt: new Date().toISOString(),
};

export async function getImageAiConfig(): Promise<ImageAiConfig> {
  const db = await getDatabase();
  if (!db.data.imageAiConfig) {
    db.data.imageAiConfig = { ...DEFAULT_IMAGE_AI_CONFIG };
    await db.write();
  }
  return db.data.imageAiConfig;
}

export async function updateImageAiConfig(partial: Partial<ImageAiConfig>): Promise<ImageAiConfig> {
  const db = await getDatabase();
  if (!db.data.imageAiConfig) {
    db.data.imageAiConfig = { ...DEFAULT_IMAGE_AI_CONFIG };
  }
  db.data.imageAiConfig = {
    ...db.data.imageAiConfig,
    ...partial,
    updatedAt: new Date().toISOString(),
  };
  await db.write();
  return db.data.imageAiConfig;
}

export async function saveImageCreation(creation: StoredImageCreation): Promise<StoredImageCreation> {
  const db = await getDatabase();
  if (!db.data.imageCreations) {
    db.data.imageCreations = [];
  }
  db.data.imageCreations.unshift(creation);
  if (db.data.imageCreations.length > 500) {
    db.data.imageCreations = db.data.imageCreations.slice(0, 500);
  }
  await db.write();
  return creation;
}

export async function getUserImageCreations(userId: string): Promise<StoredImageCreation[]> {
  const db = await getDatabase();
  if (!db.data.imageCreations) {
    db.data.imageCreations = [];
    return [];
  }
  if (!userId || userId === "all") {
    return db.data.imageCreations;
  }
  return db.data.imageCreations.filter((c: StoredImageCreation) => c.userId === userId);
}

export async function getImageCreationById(id: string): Promise<StoredImageCreation | null> {
  const db = await getDatabase();
  if (!db.data.imageCreations) return null;
  return db.data.imageCreations.find((c: StoredImageCreation) => c.id === id) || null;
}

export async function deleteImageCreation(id: string, userId?: string): Promise<boolean> {
  const db = await getDatabase();
  if (!db.data.imageCreations) return false;
  const idx = db.data.imageCreations.findIndex(
    (c: StoredImageCreation) => c.id === id && (!userId || c.userId === userId || userId === "admin")
  );
  if (idx < 0) return false;
  db.data.imageCreations.splice(idx, 1);
  await db.write();
  return true;
}

// ==========================================
// AUTOMATION INTEGRALE STATE & PERSISTENCE
// ==========================================

export async function getAutomationState(): Promise<AutomationState> {
  const db = await getDatabase();
  if (!db.data.automationState) {
    db.data.automationState = {
      internalSecrets: {
        sessionSigningSecret: crypto.randomBytes(32).toString("hex"),
        oauthStateSecret: crypto.randomBytes(32).toString("hex"),
        webhookHmacSecret: crypto.randomBytes(32).toString("hex"),
        generatedAt: new Date().toISOString(),
      },
      oauthConnections: {},
      campaigns: [],
      distributionPackages: { stores: {} },
    };
    await db.write();
  }
  return db.data.automationState;
}

export async function getInternalSecret(
  key: "sessionSigningSecret" | "oauthStateSecret" | "webhookHmacSecret"
): Promise<string> {
  const state = await getAutomationState();
  const existing = state.internalSecrets?.[key];
  if (existing && existing.length >= 32) {
    return existing;
  }
  const db = await getDatabase();
  if (!db.data.automationState.internalSecrets) {
    db.data.automationState.internalSecrets = {};
  }
  const generated = crypto.randomBytes(32).toString("hex");
  db.data.automationState.internalSecrets[key] = generated;
  db.data.automationState.internalSecrets.generatedAt =
    db.data.automationState.internalSecrets.generatedAt || new Date().toISOString();
  await db.write();
  return generated;
}

export async function upsertOAuthConnection(
  conn: AutomationOAuthConnection
): Promise<AutomationOAuthConnection> {
  const db = await getDatabase();
  const state = await getAutomationState();
  state.oauthConnections[conn.provider] = {
    ...conn,
    lastCheckedAt: new Date().toISOString(),
  };
  state.updatedAt = new Date().toISOString();
  db.data.automationState = state;
  await db.write();
  return state.oauthConnections[conn.provider]!;
}

export async function removeOAuthConnection(provider: AutomationOAuthProvider): Promise<void> {
  const db = await getDatabase();
  const state = await getAutomationState();
  delete state.oauthConnections[provider];
  state.updatedAt = new Date().toISOString();
  db.data.automationState = state;
  await db.write();
}

export async function listAutomatedCampaigns(): Promise<AutomatedAdCampaign[]> {
  const state = await getAutomationState();
  return Array.isArray(state.campaigns) ? state.campaigns : [];
}

export async function saveAutomatedCampaign(campaign: AutomatedAdCampaign): Promise<AutomatedAdCampaign> {
  const db = await getDatabase();
  const state = await getAutomationState();
  const idx = state.campaigns.findIndex((c) => c.id === campaign.id);
  const next = { ...campaign, updatedAt: new Date().toISOString() };
  if (idx >= 0) {
    state.campaigns[idx] = next;
  } else {
    state.campaigns.unshift(next);
  }
  state.updatedAt = new Date().toISOString();
  db.data.automationState = state;
  await db.write();
  return next;
}

export async function deleteAutomatedCampaign(id: string): Promise<boolean> {
  const db = await getDatabase();
  const state = await getAutomationState();
  const prevLen = state.campaigns.length;
  state.campaigns = state.campaigns.filter((c) => c.id !== id);
  if (state.campaigns.length === prevLen) return false;
  state.updatedAt = new Date().toISOString();
  db.data.automationState = state;
  await db.write();
  return true;
}

export async function recordCampaignConversionEvent(
  utmCampaign: string,
  event: "visit" | "install" | "registration" | "conversion"
): Promise<boolean> {
  const clean = (utmCampaign || "").trim();
  if (!clean) return false;
  const db = await getDatabase();
  const state = await getAutomationState();
  const camp = state.campaigns.find((c) => c.utmCampaign === clean || c.id === clean);
  if (!camp) return false;
  if (event === "visit") camp.tracking.visits += 1;
  if (event === "install") camp.tracking.installs += 1;
  if (event === "registration") camp.tracking.registrations += 1;
  if (event === "conversion") camp.tracking.conversions += 1;
  camp.updatedAt = new Date().toISOString();
  db.data.automationState = state;
  await db.write();
  return true;
}

export async function saveDistributionPackagesState(
  packages: AutomationState["distributionPackages"],
  diagnosticReport?: AutomationDiagnosticReport
): Promise<void> {
  const db = await getDatabase();
  const state = await getAutomationState();
  state.distributionPackages = packages;
  if (diagnosticReport) {
    state.lastDiagnosticReport = diagnosticReport;
  }
  state.updatedAt = new Date().toISOString();
  db.data.automationState = state;
  await db.write();
}

export async function purgeExpiredSecurityRecords(): Promise<{
  expiredSessionsRemoved: number;
  staleLockoutsRemoved: number;
}> {
  const db = await getDatabase();
  const now = Date.now();
  let expiredSessionsRemoved = 0;
  let staleLockoutsRemoved = 0;

  if (Array.isArray(db.data.adminSessions)) {
    const before = db.data.adminSessions.length;
    db.data.adminSessions = db.data.adminSessions.filter((s: AdminSession) => s.expiresAt > now);
    expiredSessionsRemoved = before - db.data.adminSessions.length;
  }

  if (db.data.loginAttempts && typeof db.data.loginAttempts === "object") {
    for (const [k, v] of Object.entries(db.data.loginAttempts) as Array<[string, any]>) {
      const lastAttemptMs = v?.lastAttempt ? Date.parse(v.lastAttempt) : 0;
      if ((v?.lockedUntil && v.lockedUntil < now && v.count === 0) || (lastAttemptMs && now - lastAttemptMs > 24 * 60 * 60 * 1000)) {
        delete db.data.loginAttempts[k];
        staleLockoutsRemoved += 1;
      }
    }
  }

  if (expiredSessionsRemoved > 0 || staleLockoutsRemoved > 0) {
    await db.write();
  }
  return { expiredSessionsRemoved, staleLockoutsRemoved };
}

// ==========================================
// ENREGISTREMENTS RADIO, PODCASTS & ANALYTICS RÉELS
// ==========================================

export async function createRadioRecording(input: {
  sessionId: string;
  title: string;
  description?: string;
  hostUserId: string;
  hostName: string;
  startedAt?: string;
  fileName: string;
  filePath: string;
  mimeType?: string;
  downloadAllowed?: boolean;
}): Promise<RadioRecordingRecord> {
  const db = await getDatabase();
  if (!db.data.radioRecordings) db.data.radioRecordings = [];

  const existing = db.data.radioRecordings.find(
    (r: RadioRecordingRecord) => r.sessionId === input.sessionId
  );
  if (existing) {
    return existing;
  }

  const now = new Date().toISOString();
  const record: RadioRecordingRecord = {
    id: `rec-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    sessionId: input.sessionId,
    title: input.title || "Émission BMT26",
    description: input.description || "",
    hostUserId: input.hostUserId || "staff",
    hostName: input.hostName || "Animateur BMT26",
    startedAt: input.startedAt || now,
    durationSeconds: 0,
    fileName: input.fileName,
    filePath: input.filePath,
    fileSizeBytes: 0,
    mimeType: input.mimeType || "audio/mpeg",
    status: "RECORDING",
    downloadAllowed: input.downloadAllowed !== undefined ? Boolean(input.downloadAllowed) : true,
    playsCount: 0,
    totalListenSeconds: 0,
    verifiedIntegrity: false,
    createdAt: now,
    updatedAt: now,
  };

  db.data.radioRecordings.unshift(record);
  await db.write();
  return record;
}

export async function getRadioRecordingById(id: string): Promise<RadioRecordingRecord | null> {
  const db = await getDatabase();
  const list: RadioRecordingRecord[] = db.data.radioRecordings || [];
  return list.find((r) => r.id === id) || null;
}

export async function getRadioRecordingBySessionId(sessionId: string): Promise<RadioRecordingRecord | null> {
  const db = await getDatabase();
  const list: RadioRecordingRecord[] = db.data.radioRecordings || [];
  return list.find((r) => r.sessionId === sessionId) || null;
}

export async function updateRadioRecording(
  id: string,
  patch: Partial<
    Pick<
      RadioRecordingRecord,
      | "title"
      | "description"
      | "hostName"
      | "endedAt"
      | "durationSeconds"
      | "fileName"
      | "filePath"
      | "fileSizeBytes"
      | "mimeType"
      | "codec"
      | "status"
      | "downloadAllowed"
      | "verifiedIntegrity"
      | "integrityError"
    >
  >
): Promise<RadioRecordingRecord | null> {
  const db = await getDatabase();
  const list: RadioRecordingRecord[] = db.data.radioRecordings || [];
  const item = list.find((r) => r.id === id);
  if (!item) return null;

  Object.assign(item, patch, { updatedAt: new Date().toISOString() });
  await db.write();
  return item;
}

export async function deleteRadioRecording(id: string): Promise<RadioRecordingRecord | null> {
  const db = await getDatabase();
  const list: RadioRecordingRecord[] = db.data.radioRecordings || [];
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) return null;

  const [removed] = list.splice(idx, 1);
  if (db.data.radioListenEvents) {
    db.data.radioListenEvents = db.data.radioListenEvents.filter(
      (ev: RadioListenEventRecord) => ev.recordingId !== id
    );
  }
  if (db.data.radioResumePositions) {
    for (const uid of Object.keys(db.data.radioResumePositions)) {
      if (db.data.radioResumePositions[uid]?.[id]) {
        delete db.data.radioResumePositions[uid][id];
      }
    }
  }
  await db.write();
  return removed;
}

export async function getRadioRecordings(options?: {
  includeAll?: boolean;
  status?: string;
  search?: string;
  host?: string;
  date?: string;
  sort?: "newest" | "oldest";
}): Promise<RadioRecordingRecord[]> {
  const db = await getDatabase();
  let list: RadioRecordingRecord[] = [...(db.data.radioRecordings || [])];

  if (!options?.includeAll) {
    list = list.filter((r) => r.status === "PUBLISHED" && r.verifiedIntegrity && r.fileSizeBytes > 0);
  } else if (options?.status && options.status !== "ALL") {
    list = list.filter((r) => r.status === options.status);
  }

  if (options?.search && options.search.trim()) {
    const q = options.search.trim().toLowerCase();
    list = list.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.description || "").toLowerCase().includes(q) ||
        r.hostName.toLowerCase().includes(q)
    );
  }

  if (options?.host && options.host.trim() && options.host !== "ALL") {
    const h = options.host.trim().toLowerCase();
    list = list.filter((r) => r.hostName.toLowerCase().includes(h));
  }

  if (options?.date && options.date.trim()) {
    const d = options.date.trim();
    list = list.filter((r) => (r.startedAt || r.createdAt).startsWith(d));
  }

  list.sort((a, b) => {
    const ta = new Date(a.startedAt || a.createdAt).getTime();
    const tb = new Date(b.startedAt || b.createdAt).getTime();
    return options?.sort === "oldest" ? ta - tb : tb - ta;
  });

  return list;
}

export async function recordRadioListenEvent(params: {
  userId: string;
  recordingId?: string;
  sessionId?: string;
  type: "live_join" | "podcast_play" | "podcast_progress" | "download";
  secondsDelta?: number;
  positionSeconds?: number;
  durationSeconds?: number;
}): Promise<void> {
  const db = await getDatabase();
  if (!db.data.radioListenEvents) db.data.radioListenEvents = [];
  if (!db.data.radioResumePositions) db.data.radioResumePositions = {};
  if (!db.data.radioRecordings) db.data.radioRecordings = [];

  const safeSeconds = Math.max(0, Math.min(300, Number(params.secondsDelta) || 0));
  const nowIso = new Date().toISOString();

  const ev: RadioListenEventRecord = {
    id: `rlev-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    recordingId: params.recordingId,
    sessionId: params.sessionId,
    userId: params.userId || "anonymous_user",
    type: params.type,
    secondsListened: safeSeconds,
    positionSeconds: params.positionSeconds,
    timestamp: nowIso,
  };
  db.data.radioListenEvents.unshift(ev);
  if (db.data.radioListenEvents.length > 5000) {
    db.data.radioListenEvents = db.data.radioListenEvents.slice(0, 5000);
  }

  if (params.recordingId) {
    const rec = db.data.radioRecordings.find((r: RadioRecordingRecord) => r.id === params.recordingId);
    if (rec) {
      if (params.type === "podcast_play") {
        rec.playsCount = (rec.playsCount || 0) + 1;
      }
      if (safeSeconds > 0) {
        rec.totalListenSeconds = (rec.totalListenSeconds || 0) + safeSeconds;
      }
      rec.updatedAt = nowIso;
    }

    if (params.userId && params.positionSeconds !== undefined) {
      if (!db.data.radioResumePositions[params.userId]) {
        db.data.radioResumePositions[params.userId] = {};
      }
      const dur = Math.max(params.durationSeconds || rec?.durationSeconds || 0, 0);
      const pos = Math.max(0, Number(params.positionSeconds) || 0);
      const completionThreshold = Math.max(dur * 0.92, dur - 5);
      const completed = dur > 0 && pos >= completionThreshold;
      db.data.radioResumePositions[params.userId][params.recordingId] = {
        recordingId: params.recordingId,
        positionSeconds: completed ? 0 : pos,
        durationSeconds: dur,
        completed,
        updatedAt: nowIso,
      };
    }
  }

  await db.write();
}

export async function getUserRadioResumeMap(
  userId: string
): Promise<Record<string, RadioResumeEntry>> {
  const db = await getDatabase();
  return db.data.radioResumePositions?.[userId] || {};
}

export async function getUserRadioHistory(userId: string): Promise<
  Array<{
    recording: RadioRecordingRecord;
    resume: RadioResumeEntry | null;
    lastListenedAt: string;
    totalUserListenSeconds: number;
  }>
> {
  const db = await getDatabase();
  const recordings: RadioRecordingRecord[] = db.data.radioRecordings || [];
  const events: RadioListenEventRecord[] = db.data.radioListenEvents || [];
  const resumeMap = db.data.radioResumePositions?.[userId] || {};

  const byRec = new Map<string, { lastListenedAt: string; totalUserListenSeconds: number }>();
  for (const ev of events) {
    if (ev.userId !== userId || !ev.recordingId) continue;
    const prev = byRec.get(ev.recordingId);
    if (!prev) {
      byRec.set(ev.recordingId, {
        lastListenedAt: ev.timestamp,
        totalUserListenSeconds: ev.secondsListened || 0,
      });
    } else {
      prev.totalUserListenSeconds += ev.secondsListened || 0;
      if (ev.timestamp > prev.lastListenedAt) {
        prev.lastListenedAt = ev.timestamp;
      }
    }
  }

  // Also include resume entries even if older events rotated
  for (const recId of Object.keys(resumeMap)) {
    if (!byRec.has(recId)) {
      byRec.set(recId, {
        lastListenedAt: resumeMap[recId].updatedAt,
        totalUserListenSeconds: Math.round(resumeMap[recId].positionSeconds || 0),
      });
    }
  }

  const results: Array<{
    recording: RadioRecordingRecord;
    resume: RadioResumeEntry | null;
    lastListenedAt: string;
    totalUserListenSeconds: number;
  }> = [];

  for (const [recId, agg] of byRec.entries()) {
    const rec = recordings.find((r) => r.id === recId && r.status === "PUBLISHED" && r.verifiedIntegrity);
    if (!rec) continue;
    results.push({
      recording: rec,
      resume: resumeMap[recId] || null,
      lastListenedAt: agg.lastListenedAt,
      totalUserListenSeconds: agg.totalUserListenSeconds,
    });
  }

  results.sort((a, b) => b.lastListenedAt.localeCompare(a.lastListenedAt));
  return results;
}

export async function getRealRadioAdminStats(
  concurrentListeners: number,
  isStreamAvailable: boolean
): Promise<RadioAdminStats> {
  const db = await getDatabase();
  const recordings: RadioRecordingRecord[] = db.data.radioRecordings || [];
  const liveSessions: LiveSessionRecord[] = db.data.liveSessions || [];
  const listenEvents: RadioListenEventRecord[] = db.data.radioListenEvents || [];

  const totalPlays =
    recordings.reduce((sum, r) => sum + (r.playsCount || 0), 0) +
    listenEvents.filter((e) => e.type === "live_join").length;

  const eventsListenSeconds = listenEvents.reduce((sum, e) => sum + (e.secondsListened || 0), 0);
  const recordingsListenSeconds = recordings.reduce((sum, r) => sum + (r.totalListenSeconds || 0), 0);
  const totalListenSeconds = Math.max(eventsListenSeconds, recordingsListenSeconds);

  const verifiedRecordings = recordings.filter((r) => r.verifiedIntegrity && r.fileSizeBytes > 0);

  return {
    concurrentListeners: Math.max(0, concurrentListeners),
    totalPlays,
    totalListenSeconds,
    broadcastsAiredCount: liveSessions.length,
    broadcastsRecordedCount: verifiedRecordings.length,
    liveSessionsActiveCount: isStreamAvailable ? 1 : 0,
    publishedShowsCount: verifiedRecordings.filter((r) => r.status === "PUBLISHED").length,
    archivedShowsCount: recordings.filter((r) => r.status === "ARCHIVED").length,
    unpublishedShowsCount: recordings.filter((r) => r.status === "UNPUBLISHED").length,
    failedRecordingsCount: recordings.filter((r) => r.status === "FAILED").length,
    totalRecordingStorageBytes: recordings.reduce((sum, r) => sum + (r.fileSizeBytes || 0), 0),
  };
}









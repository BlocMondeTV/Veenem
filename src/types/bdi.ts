export type BdiCompartment = "civil" | "military";

export type BdiRole = "observer" | "analyst" | "operator" | "commander" | "auditor";

export type BdiModuleId =
  | "command"
  | "watch"
  | "sat"
  | "shield"
  | "alert"
  | "intelligence"
  | "connect";

export interface BurkinaRegionInfo {
  id: string;
  name: string;
  formerName?: string;
  capital: string;
  lat: number;
  lng: number;
  isNew2025?: boolean;
}

export type BdiIncidentSeverity = "critique" | "eleve" | "modere" | "info";
export type BdiIncidentSource = "USGS" | "GDACS" | "CISA KEV" | "Open-Meteo" | "Observation interne";
export type BdiVerificationStatus =
  | "Donnée publique vérifiée"
  | "Saisie analyste interne"
  | "En attente de confirmation";

export interface BdiArchivedIncident {
  id: string;
  externalId: string;
  source: BdiIncidentSource;
  sourceUrl: string;
  title: string;
  eventType: string;
  severity: BdiIncidentSeverity;
  magnitudeOrLevel: string;
  lat: number;
  lon: number;
  country?: string;
  regionName?: string;
  compartment: BdiCompartment;
  sourceEmittedAtUtc: string;
  receivedAtUtc: string;
  verificationStatus: BdiVerificationStatus;
  sha256: string;
}

export interface BdiAuthorizedUser {
  id: string;
  userId?: string;
  email: string;
  displayName: string;
  organization: string;
  role: BdiRole;
  compartments: BdiCompartment[];
  status: "active" | "pending" | "suspended";
  justification?: string;
  requestedAt: string;
  approvedAt?: string;
  approvedBy?: string;
  updatedAt: string;
}

export interface BdiSessionActor {
  authenticated: boolean;
  hasAccess: boolean;
  uid: string;
  email: string;
  displayName: string;
  role: BdiRole;
  compartments: BdiCompartment[];
  status: "active" | "pending" | "suspended" | "unauthenticated" | "unauthorized";
  isPrincipalAdmin: boolean;
  authMethod: "admin_session" | "firebase_token" | "none";
}

export type BdiInfrastructureStatus = "NOMINAL" | "DEGRADED" | "INCIDENT" | "MAINTENANCE";

export interface BdiInfrastructure {
  id: string;
  compartment: BdiCompartment;
  name: string;
  category: "energie" | "eau" | "transport" | "sante" | "telecom" | "administration" | "autre";
  regionId: string;
  regionName: string;
  province: string;
  lat: number;
  lng: number;
  status: BdiInfrastructureStatus;
  notes: string;
  lastInspectionAt: string;
  updatedBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface BdiWatchIncident {
  id: string;
  compartment: BdiCompartment;
  infrastructureId?: string;
  infrastructureName?: string;
  title: string;
  category: "infrastructure" | "incendie" | "inondation" | "environnement" | "autre";
  regionId: string;
  regionName: string;
  lat?: number;
  lng?: number;
  severity: "FAIBLE" | "MOYENNE" | "HAUTE" | "CRITIQUE";
  status: "OPEN" | "VERIFIED" | "IN_PROGRESS" | "CLOSED";
  description: string;
  reportedBy: string;
  verifiedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BdiSatReport {
  id: string;
  compartment: BdiCompartment;
  title: string;
  regionId: string;
  regionName: string;
  sourceType: "open_meteo" | "copernicus_manual" | "terrain_geo" | "other_public";
  observationType: "occupation_sols" | "inondation" | "feu" | "degradation" | "cartographie";
  coordinatesSummary: string;
  areaKm2?: number;
  summary: string;
  sourceUrl?: string;
  createdBy: string;
  createdAt: string;
}

export interface BdiWeatherObservation {
  regionId: string;
  regionName: string;
  capital: string;
  lat: number;
  lng: number;
  fetchedAt: string;
  source: string;
  temperatureC: number | null;
  humidityPercent: number | null;
  precipitationMm: number | null;
  windSpeedKmh: number | null;
  dailyPrecipitationSumMm: number | null;
}

export interface BdiAlertItem {
  id: string;
  compartment: BdiCompartment;
  title: string;
  message: string;
  regionId: string;
  regionName: string;
  category: "catastrophe" | "infrastructure" | "securite_civile" | "cyber" | "environnement";
  priority: "INFO" | "VIGILANCE" | "URGENT" | "CRITIQUE";
  verificationStatus: "UNVERIFIED" | "VERIFIED" | "DISPATCHED" | "RESOLVED";
  instructions: string;
  lat?: number;
  lng?: number;
  geoConsentBasis: "explicit_consent" | "legal_mandate" | "none";
  channels: Array<"bdi_portal" | "app_notification">;
  createdBy: string;
  verifiedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BdiConnectMessage {
  id: string;
  compartment: BdiCompartment;
  channel: string;
  senderEmail: string;
  senderName: string;
  subject: string;
  body: string;
  priority: "NORMALE" | "PRIORITAIRE" | "URGENTE";
  encryptedAtRest: boolean;
  transferredFrom?: BdiCompartment;
  createdAt: string;
  readBy: string[];
}

export interface BdiIntelligenceReport {
  id: string;
  compartment: BdiCompartment;
  taskType: "synthese" | "traduction" | "classification" | "verification_sources" | "incoherences";
  title: string;
  inputPreview: string;
  output: string;
  targetLanguage?: string;
  providerUsed: string;
  humanValidated: boolean;
  validatedBy?: string;
  createdBy: string;
  createdAt: string;
}

export interface BdiAuditEntry {
  id: string;
  seq: number;
  compartment: BdiCompartment | "system";
  actorEmail: string;
  actorRole: string;
  action: string;
  resource: string;
  result: "success" | "denied" | "error";
  details: string;
  timestamp: string;
  prevHash: string;
  entryHash: string;
}

export interface BdiBackupRecord {
  id: string;
  filename: string;
  compartmentScope: "civil" | "military" | "all";
  sizeBytes: number;
  sha256: string;
  createdBy: string;
  createdAt: string;
  fileExists?: boolean;
}

export interface BdiSecuritySettings {
  requireMfaNotice: boolean;
  retentionDaysAudit: number;
  retentionDaysAlerts: number;
  allowExternalWeatherApi: boolean;
  allowAiAssistance: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface BdiShieldTelemetry {
  serverTime: string;
  nodeVersion: string;
  platform: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  heapUsedMb: number;
  systemTotalMemMb: number;
  systemFreeMemMb: number;
  cpuCount: number;
  loadAvg1m: number;
  civilDbSizeBytes: number;
  militaryDbSizeBytes: number | null;
  deniedRequestsCount: number;
  auditIntegrity: {
    valid: boolean;
    checkedCount: number;
    brokenAtSeq?: number;
  };
  securityChecks: Array<{
    id: string;
    label: string;
    status: "ok" | "warning";
    detail: string;
  }>;
}

export interface BdiCompartmentDashboardData {
  compartment: BdiCompartment;
  stats: {
    infrastructuresTotal: number;
    infrastructuresNominal: number;
    infrastructuresDegradedOrIncident: number;
    incidentsOpen: number;
    alertsTotal: number;
    alertsVerified: number;
    alertsCritical: number;
    satReportsTotal: number;
    intelligenceReportsTotal: number;
    connectMessagesTotal: number;
    auditLogsTotal: number;
  };
  infrastructures: BdiInfrastructure[];
  watchIncidents: BdiWatchIncident[];
  satReports: BdiSatReport[];
  alerts: BdiAlertItem[];
  connectMessages: BdiConnectMessage[];
  intelligenceReports: BdiIntelligenceReport[];
  auditLogs: BdiAuditEntry[];
  settings: BdiSecuritySettings;
  regions: BurkinaRegionInfo[];
  limitations: Record<string, string>;
}

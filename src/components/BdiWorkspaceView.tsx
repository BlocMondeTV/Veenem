import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  Command,
  Eye,
  Lock,
  Network,
  RefreshCw,
  Satellite,
  Shield,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import {
  getInMemoryAdminToken,
  getInMemoryFirebaseIdToken,
  setInMemoryFirebaseIdToken,
  subscribeAdminSession,
} from "../utils/adminSession";
import type {
  BdiAuditEntry,
  BdiCompartment,
  BdiCompartmentDashboardData,
  BdiModuleId,
  BdiSessionActor,
} from "../types/bdi";
import type { ActiveGeoPoint } from "../utils/bdiGeo";
import { bdiProxyUrl } from "../utils/bdiGeo";
import { isBurkinaOrNearRegion, isWestAfricaRegion } from "../utils/bdiGeoData";
import { BdiSatMapPanel, GeoEventFeature } from "./bdi/BdiSatMapPanel";
import {
  BdiAlertLivePanel,
  BdiConnectE2eePanel,
  BdiIntelligenceLivePanel,
  BdiShieldLivePanel,
  BdiWatchLivePanel,
  ShieldLiveSnapshot,
  WatchLiveSnapshot,
} from "./bdi/BdiRealtimePanels";
import {
  BdiAlertView,
  BdiCommandView,
  BdiConnectView,
  BdiIntelligenceView,
  BdiSatView,
  BdiShieldView,
  BdiWatchView,
} from "./bdi/BdiModuleViews";

interface BdiWorkspaceViewProps {
  initialModule?: BdiModuleId;
  onSelectModuleTab?: (moduleId: BdiModuleId) => void;
  onOpenAuth: () => void;
}

const MODULE_TABS: Array<{
  id: BdiModuleId;
  label: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "command", label: "Commandement", badge: "HABILITÉ", icon: Command },
  { id: "watch", label: "Veille", badge: "INFRA", icon: Eye },
  { id: "sat", label: "Carte & Satellite", badge: "SIG", icon: Satellite },
  { id: "shield", label: "Sécurité & Intégrité", badge: "CYBER", icon: ShieldCheck },
  { id: "alert", label: "Alertes & Incidents", badge: "ALERTE", icon: AlertTriangle },
  { id: "intelligence", label: "Analyse IA", badge: "AIDE IA", icon: BrainCircuit },
  { id: "connect", label: "Liaison chiffrée", badge: "CHIFFRÉ", icon: Network },
];

interface ConnectivityItem {
  module: string;
  label: string;
  endpoint: string;
  httpStatus: number;
  ok: boolean;
  latencyMs: number;
  checkedAtUtc: string;
  detail: string;
}

function getClearanceLabel(actor: BdiSessionActor | null): string {
  if (!actor || !actor.authenticated) return "Visiteur (lecture sources publiques)";
  if (actor.hasAccess && (actor.role === "commander" || actor.isPrincipalAdmin)) {
    return "Administrateur habilité";
  }
  if (actor.hasAccess && (actor.role === "operator" || actor.role === "analyst")) {
    return "Éditeur habilité";
  }
  if (actor.hasAccess) return `Lecteur habilité (${actor.role})`;
  return "Authentifié (en attente d'habilitation)";
}

function levelToSeverityKey(level?: string): "critique" | "eleve" | "modere" | "info" {
  const l = String(level || "").toLowerCase();
  if (l === "red" || l === "critique") return "critique";
  if (l === "orange" || l === "eleve") return "eleve";
  if (l === "green" || l === "modere") return "modere";
  return "info";
}

export const BdiWorkspaceView: React.FC<BdiWorkspaceViewProps> = ({
  initialModule = "command",
  onSelectModuleTab,
  onOpenAuth,
}) => {
  const { user } = useAuth();
  const [activeModule, setActiveModule] = useState<BdiModuleId>(initialModule);
  const [viewMode, setViewMode] = useState<"realtime" | "registre">("realtime");
  const [compartment, setCompartment] = useState<BdiCompartment>("civil");
  const [actor, setActor] = useState<BdiSessionActor | null>(null);
  const [dashboardData, setDashboardData] = useState<BdiCompartmentDashboardData | null>(null);
  const [loadingSession, setLoadingSession] = useState<boolean>(true);
  const [errorBanner, setErrorBanner] = useState<string>("");
  const [successBanner, setSuccessBanner] = useState<string>("");
  const [sessionTick, setSessionTick] = useState(0);

  // État temps réel partagé entre les 7 modules
  const [activePoint, setActivePoint] = useState<ActiveGeoPoint | null>(null);
  const [userGpsPoint, setUserGpsPoint] = useState<ActiveGeoPoint | null>(null);
  const [pendingAiPrompt, setPendingAiPrompt] = useState<string>("");

  const [events, setEvents] = useState<GeoEventFeature[]>([]);
  const [incidentsLoading, setIncidentsLoading] = useState(false);
  const [usgsError, setUsgsError] = useState("");
  const [gdacsError, setGdacsError] = useState("");
  const [lastSyncUtc, setLastSyncUtc] = useState("");
  const [autoRefreshMinutes, setAutoRefreshMinutes] = useState<number>(5);
  const [newAlertBanner, setNewAlertBanner] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const seenEventIdsRef = useRef<Set<string>>(new Set());
  const firstFetchDoneRef = useRef<boolean>(false);

  const [focusEvent, setFocusEvent] = useState<GeoEventFeature | null>(null);
  const [watchSnapshot, setWatchSnapshot] = useState<WatchLiveSnapshot | null>(null);
  const [shieldSnapshot, setShieldSnapshot] = useState<ShieldLiveSnapshot | null>(null);

  // Connectivité temps réel des 6 modules (Commandement)
  const [connectivity, setConnectivity] = useState<ConnectivityItem[]>([]);
  const [connectivityLoading, setConnectivityLoading] = useState(false);
  const [connectivityError, setConnectivityError] = useState("");
  const [auditSummary, setAuditSummary] = useState<{
    readOnly: boolean;
    auditLogs: BdiAuditEntry[];
    integrity: { valid: boolean; checkedCount: number };
  } | null>(null);

  useEffect(() => {
    setActiveModule(initialModule);
  }, [initialModule]);

  useEffect(() => {
    return subscribeAdminSession(() => {
      setSessionTick((t) => t + 1);
    });
  }, []);

  // Réinitialiser les bannières de confirmation/erreur lors du changement Civil / Militaire
  const handleSwitchCompartment = (next: BdiCompartment) => {
    if (next === compartment) return;
    setErrorBanner("");
    setSuccessBanner("");
    setCompartment(next);
  };

  const getHeaders = useCallback(async (): Promise<Record<string, string>> => {
    let bearer = getInMemoryAdminToken() || getInMemoryFirebaseIdToken();
    if (!bearer && user) {
      try {
        const freshToken = await user.getIdToken();
        if (freshToken) {
          setInMemoryFirebaseIdToken(freshToken);
          bearer = freshToken;
        }
      } catch {
        // Ignore refresh error
      }
    }
    return {
      "Content-Type": "application/json",
      "X-Requested-With": "VEENEM-BDI",
      ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}),
    };
  }, [user]);

  const loadSessionAndDashboard = useCallback(async () => {
    setLoadingSession(true);
    try {
      const headers = await getHeaders();
      const sesRes = await fetch("/api/bdi/session", { headers });
      const sesJson = await sesRes.json().catch(() => ({}));

      if (sesRes.status === 401 || !sesJson.actor?.authenticated) {
        setActor(sesJson.actor || null);
        setDashboardData(null);
      } else {
        const resolvedActor: BdiSessionActor = sesJson.actor;
        setActor(resolvedActor);
        if (resolvedActor.hasAccess) {
          const safeCompartment: BdiCompartment =
            compartment === "military" && resolvedActor.compartments.includes("military")
              ? "military"
              : "civil";
          if (safeCompartment !== compartment) setCompartment(safeCompartment);
          const dashRes = await fetch(`/api/bdi/dashboard?compartment=${safeCompartment}`, { headers });
          const dashJson = await dashRes.json().catch(() => ({}));
          if (dashRes.ok && dashJson.success) {
            setDashboardData(dashJson.data);
          }
        } else {
          setDashboardData(null);
        }
      }

      const audRes = await fetch("/api/bdi/command/audit-summary", { headers });
      if (audRes.ok) {
        const audJson = await audRes.json();
        if (audJson.success) {
          setAuditSummary({
            readOnly: audJson.readOnly,
            auditLogs: audJson.auditLogs || [],
            integrity: audJson.integrity,
          });
        }
      }
    } catch {
      // Ne jamais bloquer l'accès aux sources publiques ouvertes
    } finally {
      setLoadingSession(false);
    }
  }, [compartment, getHeaders]);

  const runConnectivityProbe = useCallback(async () => {
    setConnectivityLoading(true);
    setConnectivityError("");
    try {
      const res = await fetch("/api/bdi-proxy/connectivity");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setConnectivityError(json?.error || `HTTP ${res.status}`);
        return;
      }
      setConnectivity(json.modules || []);
    } catch (err: any) {
      setConnectivityError(err?.message || "Erreur réseau sonde de connectivité.");
    } finally {
      setConnectivityLoading(false);
    }
  }, []);

  const fetchRealIncidents = useCallback(
    async (range: "day" | "week" = "day") => {
      setIncidentsLoading(true);
      setUsgsError("");
      setGdacsError("");
      const collected: GeoEventFeature[] = [];

      const usgsUrl =
        range === "week"
          ? "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.geojson"
          : "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
      const gdacsUrl =
        "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=EQ;TC;FL;VO;DR;WF&alertlevel=red;orange;green";

      await Promise.all([
        (async () => {
          try {
            const res = await fetch(bdiProxyUrl(usgsUrl));
            if (!res.ok) throw new Error(`USGS HTTP ${res.status}`);
            const json = await res.json();
            const features = Array.isArray(json?.features) ? json.features : [];
            for (const f of features.slice(0, 180)) {
              const coords = f?.geometry?.coordinates;
              if (!Array.isArray(coords) || coords.length < 2) continue;
              const mag = f?.properties?.mag;
              collected.push({
                id: `usgs_${f.id}`,
                source: "USGS",
                title: String(f?.properties?.title || f?.properties?.place || "Séisme"),
                lon: Number(coords[0]),
                lat: Number(coords[1]),
                magnitudeOrLevel: typeof mag === "number" ? `M ${mag.toFixed(1)}` : "N/D",
                eventType: "EQ",
                timeUtc: f?.properties?.time
                  ? new Date(f.properties.time).toISOString().slice(0, 16).replace("T", " ") + " UTC"
                  : "",
                url: typeof f?.properties?.url === "string" ? f.properties.url : undefined,
                alertLevel:
                  typeof mag === "number" && mag >= 6
                    ? "red"
                    : typeof mag === "number" && mag >= 4.5
                    ? "orange"
                    : "green",
              });
            }
          } catch (err: any) {
            setUsgsError(err?.message || "Erreur lors du chargement des flux USGS.");
          }
        })(),
        (async () => {
          try {
            const res = await fetch(bdiProxyUrl(gdacsUrl));
            if (!res.ok) throw new Error(`GDACS HTTP ${res.status}`);
            const json = await res.json();
            const features = Array.isArray(json?.features) ? json.features : [];
            for (const f of features.slice(0, 150)) {
              const coords = f?.geometry?.coordinates;
              if (!Array.isArray(coords) || coords.length < 2) continue;
              const level = String(f?.properties?.alertlevel || "green").toLowerCase();
              const labelFr =
                level === "red" ? "Critique" : level === "orange" ? "Élevé" : "Modéré";
              collected.push({
                id: `gdacs_${f?.properties?.eventid || `${coords[0]}_${coords[1]}`}`,
                source: "GDACS",
                title: String(
                  f?.properties?.name || f?.properties?.eventname || f?.properties?.description || "Événement GDACS"
                ),
                lon: Number(coords[0]),
                lat: Number(coords[1]),
                magnitudeOrLevel: `Alerte ${labelFr}`,
                eventType: String(f?.properties?.eventtype || "INFO").toUpperCase(),
                timeUtc: String(f?.properties?.fromdate || "").slice(0, 16).replace("T", " "),
                url: typeof f?.properties?.url?.report === "string" ? f.properties.url.report : undefined,
                alertLevel: level,
              });
            }
          } catch (err: any) {
            setGdacsError(err?.message || "Erreur lors du chargement des flux GDACS.");
          }
        })(),
      ]);

      const nowIso = new Date().toISOString();
      setLastSyncUtc(nowIso);
      setEvents(collected);
      setIncidentsLoading(false);

      // Détection de nouveaux incidents après le premier chargement
      if (collected.length > 0) {
        const newlyArrived = collected.filter((ev) => !seenEventIdsRef.current.has(ev.id));
        if (firstFetchDoneRef.current && newlyArrived.length > 0) {
          const priorityEv =
            newlyArrived.find((e) => isBurkinaOrNearRegion(e.lat, e.lon)) ||
            newlyArrived.find((e) => isWestAfricaRegion(e.lat, e.lon)) ||
            newlyArrived[0];
          const isPriorityZone =
            isBurkinaOrNearRegion(priorityEv.lat, priorityEv.lon) ||
            isWestAfricaRegion(priorityEv.lat, priorityEv.lon);
          const msg = `${newlyArrived.length} nouvel(s) incident(s) — ${
            isPriorityZone ? "Priorité Burkina Faso / Afrique de l'Ouest : " : ""
          }${priorityEv.title} (${priorityEv.source})`;
          setNewAlertBanner(msg);

          if (
            notificationsEnabled &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
            try {
              new Notification("BMT26 — Alerte publique", { body: msg });
            } catch {
              // Ignorer si les notifications natives sont restreintes dans l'iframe
            }
          }
        }
        collected.forEach((ev) => seenEventIdsRef.current.add(ev.id));
        firstFetchDoneRef.current = true;

        // Archivage serveur dédupliqué (sans bloquer l'interface)
        fetch("/api/bdi/incidents/archive", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            incidents: collected.slice(0, 180).map((ev) => ({
              externalId: ev.id,
              source: ev.source,
              sourceUrl: ev.url || "",
              title: ev.title,
              eventType: ev.eventType,
              severity: levelToSeverityKey(ev.alertLevel),
              magnitudeOrLevel: ev.magnitudeOrLevel,
              lat: ev.lat,
              lon: ev.lon,
              sourceEmittedAtUtc: ev.timeUtc
                ? ev.timeUtc.replace(" UTC", "").replace(" ", "T") + ":00Z"
                : nowIso,
            })),
          }),
        }).catch(() => {});
      }
    },
    [notificationsEnabled]
  );

  const handleToggleNotifications = async () => {
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    if (typeof Notification === "undefined") {
      setErrorBanner("Les notifications navigateur ne sont pas prises en charge sur cet appareil.");
      return;
    }
    try {
      const perm =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (perm === "granted") {
        setNotificationsEnabled(true);
        setSuccessBanner("Alertes navigateur activées (uniquement sur cet appareil).");
      } else {
        setErrorBanner("Autorisation des notifications refusée par le navigateur.");
      }
    } catch {
      setErrorBanner("Impossible d'activer les notifications dans cet environnement.");
    }
  };

  useEffect(() => {
    void loadSessionAndDashboard();
  }, [loadSessionAndDashboard, user, sessionTick]);

  // Chargement immédiat de Ouagadougou (Open-Meteo Geocoding), connectivité et incidents réels USGS/GDACS
  useEffect(() => {
    void runConnectivityProbe();
    void fetchRealIncidents("day");
    if (!activePoint) {
      const geoUrl =
        "https://geocoding-api.open-meteo.com/v1/search?name=Ouagadougou&count=1&language=fr&format=json";
      fetch(bdiProxyUrl(geoUrl))
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          const first = j?.results?.[0];
          if (first && typeof first.latitude === "number" && typeof first.longitude === "number") {
            setActivePoint({
              name: first.name,
              country: first.country,
              countryCode: first.country_code,
              admin1: first.admin1,
              altitudeM: typeof first.elevation === "number" ? first.elevation : null,
              timezone: first.timezone,
              lat: first.latitude,
              lon: first.longitude,
              source: "geocoding",
            });
          }
        })
        .catch(() => {});
    }
  }, []);

  // Actualisation automatique configurable des flux USGS/GDACS
  useEffect(() => {
    if (!autoRefreshMinutes || autoRefreshMinutes <= 0) return;
    const id = window.setInterval(() => {
      void fetchRealIncidents("day");
    }, autoRefreshMinutes * 60 * 1000);
    return () => window.clearInterval(id);
  }, [autoRefreshMinutes, fetchRealIncidents]);

  const handleSelectModule = (mod: BdiModuleId) => {
    setActiveModule(mod);
    onSelectModuleTab?.(mod);
  };

  const handleViewEventOnSat = (ev: GeoEventFeature) => {
    setFocusEvent(ev);
    handleSelectModule("sat");
  };

  const handleAnalyzePlaceWithAi = (placeContext: string) => {
    setPendingAiPrompt(placeContext);
    handleSelectModule("intelligence");
  };

  const handleRefreshDashboard = async () => {
    await loadSessionAndDashboard();
  };

  const canAccessMilitary = Boolean(actor?.hasAccess && actor.compartments.includes("military"));

  return (
    <div className="min-h-full bg-black text-stone-100">
      <div className="max-w-7xl mx-auto w-full px-3 sm:px-6 py-5 space-y-4">
        {/* En-tête sombre or/noir Veenem 2.0 • BMT26 DEFENSE INTELLIGENCE */}
        <header className="rounded-xl border border-stone-800 bg-stone-950 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Shield className="w-5 h-5 text-[#FCD116] shrink-0" />
              <h1 className="text-base sm:text-lg font-black tracking-tight text-white">
                BMT26 DEFENSE INTELLIGENCE (BDI)
              </h1>
            </div>
            <p className="text-xs text-stone-400">
              Veenem 2.0 · BlocMonde TV 26 · Données publiques temps réel, SIG civil, diagnostic d'infrastructure et sécurité défensive
            </p>
            <div className="text-[11px] text-stone-400">
              Stockage serveur local chiffré (Supabase non raccordé)
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {actor?.hasAccess && (
              <div className="inline-flex rounded-lg border border-stone-800 bg-stone-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode("realtime")}
                  className={`min-h-[36px] px-3 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer ${
                    viewMode === "realtime" ? "bg-[#FCD116] text-stone-950" : "text-stone-300"
                  }`}
                >
                  Sources temps réel
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("registre")}
                  className={`min-h-[36px] px-3 rounded-md text-xs font-bold whitespace-nowrap cursor-pointer ${
                    viewMode === "registre" ? "bg-[#FCD116] text-stone-950" : "text-stone-300"
                  }`}
                >
                  Registre interne BDI
                </button>
              </div>
            )}

            {!actor?.authenticated ? (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[40px] px-4 rounded-lg bg-[#FCD116] hover:bg-amber-400 text-stone-950 text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                Connexion habilitée
              </button>
            ) : (
              <span className="text-xs font-mono text-stone-300 px-2">
                {actor.email} · {getClearanceLabel(actor)}
              </span>
            )}
          </div>
        </header>

        {/* Barre des 7 modules en français (lisible sur Android Chrome / PWA) */}
        <nav
          aria-label="Modules BDI"
          className="rounded-xl border border-stone-800 bg-stone-950 p-1.5 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {MODULE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeModule === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectModule(tab.id)}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                  active
                    ? "bg-[#FCD116] text-stone-950"
                    : "text-stone-300 hover:bg-stone-900 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {(errorBanner || successBanner) && (
          <div className="space-y-2">
            {errorBanner && (
              <div className="rounded-xl border border-red-900 bg-red-950/60 px-4 py-3 text-xs text-red-200 flex items-center justify-between gap-2">
                <span>{errorBanner}</span>
                <button type="button" onClick={() => setErrorBanner("")} className="underline font-bold cursor-pointer">
                  Fermer
                </button>
              </div>
            )}
            {successBanner && (
              <div className="rounded-xl border border-emerald-900 bg-emerald-950/50 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-2">
                <span>{successBanner}</span>
                <button type="button" onClick={() => setSuccessBanner("")} className="underline font-bold cursor-pointer">
                  Fermer
                </button>
              </div>
            )}
          </div>
        )}

        {/* Mode Registre Interne BDI (CRUD privé / Militaire isolé pour utilisateurs habilités) */}
        {viewMode === "registre" && actor?.hasAccess && dashboardData && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
              <div className="inline-flex rounded-lg border border-stone-800 bg-stone-950 p-0.5">
                <button
                  type="button"
                  onClick={() => handleSwitchCompartment("civil")}
                  className={`min-h-[34px] px-3 rounded-md font-bold cursor-pointer ${
                    compartment === "civil" ? "bg-[#009E49] text-white" : "text-stone-300"
                  }`}
                >
                  Espace Civil
                </button>
                <button
                  type="button"
                  disabled={!canAccessMilitary}
                  onClick={() => canAccessMilitary && handleSwitchCompartment("military")}
                  className={`min-h-[34px] px-3 rounded-md font-bold flex items-center gap-1 ${
                    !canAccessMilitary
                      ? "opacity-40 cursor-not-allowed text-stone-500"
                      : compartment === "military"
                      ? "bg-[#FCD116] text-stone-950 cursor-pointer"
                      : "text-stone-300 cursor-pointer"
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  Espace Militaire
                </button>
              </div>
              <button
                type="button"
                onClick={handleRefreshDashboard}
                className="min-h-[34px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-stone-100 hover:bg-stone-800 flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Actualiser
              </button>
            </div>

            {activeModule === "command" && (
              <BdiCommandView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
            {activeModule === "watch" && (
              <BdiWatchView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
            {activeModule === "sat" && (
              <BdiSatView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
            {activeModule === "shield" && (
              <BdiShieldView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
            {activeModule === "alert" && (
              <BdiAlertView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
            {activeModule === "intelligence" && (
              <BdiIntelligenceView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
            {activeModule === "connect" && (
              <BdiConnectView
                actor={actor}
                compartment={compartment}
                data={dashboardData}
                getHeaders={getHeaders}
                onRefresh={handleRefreshDashboard}
                onError={setErrorBanner}
                onSuccess={setSuccessBanner}
              />
            )}
          </div>
        )}

        {/* Mode Sources Temps Réel (actif par défaut pour tous les modules) */}
        {(viewMode === "realtime" || !actor?.hasAccess || !dashboardData) && (
          <>
            {activeModule === "command" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="text-stone-400 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-[#FCD116]" /> Session active
                    </div>
                    <div className="font-bold text-white text-sm">
                      {loadingSession ? "Vérification..." : actor?.authenticated ? actor.email : "Non authentifié"}
                    </div>
                    <div className="text-stone-400">
                      Méthode :{" "}
                      {actor?.authMethod === "admin_session"
                        ? "Session administrateur BMT26"
                        : actor?.authMethod === "firebase_token"
                        ? "Compte Firebase vérifié"
                        : "Aucune"}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-stone-400">Niveau d'habilitation</div>
                    <div className="font-bold text-[#FCD116] text-sm">{getClearanceLabel(actor)}</div>
                    <div className="text-stone-400">
                      {actor?.hasAccess
                        ? `Espaces : ${actor.compartments
                            .map((c) => (c === "military" ? "Militaire" : "Civil"))
                            .join(" + ")}`
                        : "Actions sensibles verrouillées côté serveur (HTTP 401/403)"}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center md:justify-end gap-2">
                    {!actor?.authenticated ? (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="min-h-[42px] px-4 rounded-lg bg-[#FCD116] text-stone-950 font-bold cursor-pointer"
                      >
                        Se connecter
                      </button>
                    ) : actor.hasAccess ? (
                      <button
                        type="button"
                        onClick={() => setViewMode("registre")}
                        className="min-h-[42px] px-4 rounded-lg bg-[#009E49] text-white font-bold cursor-pointer"
                      >
                        Ouvrir gestion & PDF
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onOpenAuth}
                        className="min-h-[42px] px-4 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 font-semibold cursor-pointer"
                      >
                        Changer de compte
                      </button>
                    )}
                  </div>
                </div>

                {/* État réel de connectivité des 6 autres modules */}
                <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white">
                      Connectivité temps réel des 6 modules BDI
                    </h2>
                    <button
                      type="button"
                      onClick={runConnectivityProbe}
                      disabled={connectivityLoading}
                      className="min-h-[38px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-200 flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${connectivityLoading ? "animate-spin" : ""}`} />
                      Tester maintenant
                    </button>
                  </div>

                  {connectivityError && (
                    <div className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2">
                      {connectivityError}
                    </div>
                  )}

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-stone-800 text-stone-400 text-left">
                          <th className="py-2 pr-3 font-semibold">Module</th>
                          <th className="py-2 pr-3 font-semibold">Statut HTTP</th>
                          <th className="py-2 pr-3 font-semibold text-right">Latence</th>
                          <th className="py-2 pr-3 font-semibold">Date (UTC / GMT)</th>
                          <th className="py-2 font-semibold">Détail</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-900">
                        {connectivity.map((item) => (
                          <tr key={item.module}>
                            <td className="py-2.5 pr-3 font-semibold text-white">
                              <button
                                type="button"
                                onClick={() => handleSelectModule(item.module as BdiModuleId)}
                                className="hover:text-[#FCD116] hover:underline cursor-pointer text-left"
                              >
                                {item.label}
                              </button>
                            </td>
                            <td className="py-2.5 pr-3 font-mono tabular-nums">
                              <span className={item.ok ? "text-emerald-400 font-bold" : "text-red-400 font-bold"}>
                                {item.httpStatus ? `HTTP ${item.httpStatus}` : "ERREUR"}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-stone-300">
                              {item.latencyMs} ms
                            </td>
                            <td className="py-2.5 pr-3 font-mono tabular-nums text-stone-400 whitespace-nowrap">
                              {item.checkedAtUtc.slice(0, 19).replace("T", " ")} UTC / GMT
                            </td>
                            <td className="py-2.5 text-stone-400">{item.detail}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Journal d'audit horodaté */}
                <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white">
                      Journal d'audit horodaté SHA-256{" "}
                      <span className="text-xs font-normal text-stone-400">
                        ({auditSummary?.readOnly ? "lecture seule — données personnelles masquées" : "accès administrateur complet"})
                      </span>
                    </h2>
                    {auditSummary?.integrity && (
                      <span
                        className={`text-xs font-mono font-bold ${
                          auditSummary.integrity.valid ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        Chaîne : {auditSummary.integrity.valid ? "Intègre" : "Rupture"} ({auditSummary.integrity.checkedCount})
                      </span>
                    )}
                  </div>

                  {!auditSummary || auditSummary.auditLogs.length === 0 ? (
                    <div className="text-xs text-stone-400 py-4 text-center">
                      Aucune action d'audit enregistrée pour le moment.
                    </div>
                  ) : (
                    <div className="divide-y divide-stone-900 max-h-64 overflow-y-auto text-xs">
                      {auditSummary.auditLogs.map((l) => (
                        <div key={l.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-stone-400 mr-2">#{l.seq}</span>
                            <span className="font-bold text-white">{l.action}</span>
                            <span className="text-stone-400">
                              {" "}
                              · {l.actorEmail} ({l.result === "denied" ? "refusé" : "autorisé"})
                            </span>
                          </div>
                          <span className="font-mono text-[11px] text-stone-400 tabular-nums">
                            {new Date(l.timestamp).toISOString().slice(0, 19).replace("T", " ")} UTC / GMT
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeModule === "watch" && (
              <BdiWatchLivePanel activePoint={activePoint} onSnapshot={setWatchSnapshot} />
            )}

            {activeModule === "sat" && (
              <BdiSatMapPanel
                activePoint={activePoint}
                onChangeActivePoint={setActivePoint}
                events={events}
                focusEvent={focusEvent}
                onClearFocusEvent={() => setFocusEvent(null)}
                userGpsPoint={userGpsPoint}
                onUpdateUserGps={setUserGpsPoint}
                onAnalyzeWithAi={handleAnalyzePlaceWithAi}
                onRefreshIncidents={() => void fetchRealIncidents("day")}
                incidentsLoading={incidentsLoading}
              />
            )}

            {activeModule === "shield" && (
              <BdiShieldLivePanel onSnapshot={setShieldSnapshot} />
            )}

            {activeModule === "alert" && (
              <BdiAlertLivePanel
                activePoint={activePoint}
                userGpsPoint={userGpsPoint}
                compartment={compartment}
                events={events}
                loading={incidentsLoading}
                usgsError={usgsError}
                gdacsError={gdacsError}
                lastSyncUtc={lastSyncUtc}
                autoRefreshMinutes={autoRefreshMinutes}
                onChangeAutoRefresh={setAutoRefreshMinutes}
                onRefreshFeeds={(range) => void fetchRealIncidents(range)}
                newAlertBanner={newAlertBanner}
                onDismissNewAlertBanner={() => setNewAlertBanner("")}
                notificationsEnabled={notificationsEnabled}
                onToggleNotifications={handleToggleNotifications}
                getHeaders={getHeaders}
                onViewOnSat={handleViewEventOnSat}
              />
            )}

            {activeModule === "intelligence" && (
              <BdiIntelligenceLivePanel
                actor={actor}
                compartment={compartment}
                activePoint={activePoint}
                watchSnapshot={watchSnapshot}
                shieldSnapshot={shieldSnapshot}
                events={events}
                initialPrompt={pendingAiPrompt}
                onClearInitialPrompt={() => setPendingAiPrompt("")}
                getHeaders={getHeaders}
                onOpenAuth={onOpenAuth}
              />
            )}

            {activeModule === "connect" && (
              <BdiConnectE2eePanel
                actor={actor}
                compartment={compartment}
                getHeaders={getHeaders}
                onOpenAuth={onOpenAuth}
              />
            )}
          </>
        )}

        {/* Pied de panneau discret : attributions officielles et mode de stockage */}
        <footer className="pt-2 border-t border-stone-900 text-[11px] text-stone-500 flex flex-wrap items-center justify-between gap-2">
          <span>
            Veenem 2.0 • BlocMonde TV 26 — BDI (périmètre légal, civil et défensif) · Stockage serveur local chiffré (Supabase non raccordé)
          </span>
          <span>
            Sources : OpenFreeMap / © OpenStreetMap · NASA GIBS · Open-Meteo (CC BY 4.0) / CAMS · USGS · GDACS · CISA · Cloudflare DoH · crt.sh
          </span>
        </footer>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  Bell,
  BellOff,
  BrainCircuit,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  Globe,
  KeyRound,
  Lock,
  MapPin,
  RefreshCw,
  RotateCw,
  Search,
  Send,
  ShieldCheck,
  Thermometer,
  Wind,
} from "lucide-react";
import type { BdiArchivedIncident, BdiCompartment, BdiSessionActor } from "../../types/bdi";
import type { GeoEventFeature } from "./BdiSatMapPanel";
import {
  ActiveGeoPoint,
  SUPABASE_BDI_SQL_SCHEMA,
  bdiProxyUrl,
  formatDD,
  haversineDistanceKm,
  weatherCodeToLabel,
} from "../../utils/bdiGeo";
import {
  csvEscape,
  downloadTextFile,
  isBurkinaOrNearRegion,
  isWestAfricaRegion,
  sha256HexBrowser,
} from "../../utils/bdiGeoData";
import {
  BdiE2eeEnvelope,
  BdiE2eeKeyInfo,
  computePublicKeyFingerprint,
  decryptE2eeMessage,
  encryptE2eeMessage,
  getOrCreateLocalKeyPair,
} from "../../utils/bdiCrypto";

// ============================================================================
// 1. BDI WATCH — Cloudflare DoH DNS, RDAP IANA, Plateforme BMT26, Météo & Qualité de l'Air
// ============================================================================

export interface WatchLiveSnapshot {
  domain: string;
  dnsRecords: Array<{ type: string; value: string; ttl: number }>;
  dnssecAd: boolean | null;
  weather: {
    temperatureC: number | null;
    humidity: number | null;
    windKmh: number | null;
    windDir: number | null;
    weatherLabel: string;
    time: string;
  } | null;
  airQuality: {
    pm10: number | null;
    pm25: number | null;
    dust: number | null;
    uvIndex: number | null;
    europeanAqi: number | null;
  } | null;
}

interface BdiWatchLivePanelProps {
  activePoint: ActiveGeoPoint | null;
  onSnapshot: (snap: WatchLiveSnapshot) => void;
}

const DNS_TYPES = ["A", "AAAA", "MX", "NS", "TXT"] as const;

export const BdiWatchLivePanel: React.FC<BdiWatchLivePanelProps> = ({ activePoint, onSnapshot }) => {
  const [domainInput, setDomainInput] = useState("blocmondetv26.org");
  const [dnsLoading, setDnsLoading] = useState(false);
  const [dnsError, setDnsError] = useState("");
  const [dnssecAd, setDnssecAd] = useState<boolean | null>(null);
  const [dnsRows, setDnsRows] = useState<Array<{ type: string; value: string; ttl: number }>>([]);
  const [dnsStatusText, setDnsStatusText] = useState("");

  const [rdapType, setRdapType] = useState<"domain" | "ip" | "autnum">("domain");
  const [rdapInput, setRdapInput] = useState("cloudflare.com");
  const [rdapLoading, setRdapLoading] = useState(false);
  const [rdapError, setRdapError] = useState("");
  const [rdapData, setRdapData] = useState<any>(null);
  const [rdapMeta, setRdapMeta] = useState<{ registry: string; note?: string; latencyMs: number } | null>(null);

  const [platformLoading, setPlatformLoading] = useState(false);
  const [platformError, setPlatformError] = useState("");
  const [platformData, setPlatformData] = useState<any>(null);

  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState("");
  const [weather, setWeather] = useState<WatchLiveSnapshot["weather"]>(null);
  const [airQuality, setAirQuality] = useState<WatchLiveSnapshot["airQuality"]>(null);

  const runDnsLookup = async (rawDomain?: string) => {
    const clean = (rawDomain ?? domainInput).trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (!clean) return;
    setDnsLoading(true);
    setDnsError("");
    setDnsRows([]);
    try {
      const results = await Promise.all(
        DNS_TYPES.map(async (t) => {
          const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(clean)}&type=${t}`;
          const res = await fetch(bdiProxyUrl(url));
          if (!res.ok) {
            throw new Error(`DoH HTTP ${res.status} (${t})`);
          }
          const json = await res.json();
          return { type: t, json };
        })
      );
      const rows: Array<{ type: string; value: string; ttl: number }> = [];
      let adFlag: boolean | null = null;
      let statusLabel = "";
      for (const { type, json } of results) {
        if (typeof json?.AD === "boolean") adFlag = adFlag === null ? json.AD : adFlag && json.AD;
        if (json?.Status === 3) statusLabel = "NXDOMAIN (domaine non résolu)";
        if (Array.isArray(json?.Answer)) {
          for (const ans of json.Answer) {
            rows.push({ type, value: String(ans.data || ""), ttl: Number(ans.TTL || 0) });
          }
        }
      }
      setDnssecAd(adFlag);
      setDnsRows(rows);
      setDnsStatusText(
        rows.length > 0
          ? `${rows.length} enregistrement(s) résolu(s) pour ${clean}`
          : statusLabel || `Aucun enregistrement public trouvé pour ${clean}`
      );
      onSnapshot({ domain: clean, dnsRecords: rows, dnssecAd: adFlag, weather, airQuality });
    } catch (err: any) {
      setDnsError(err?.message || "Erreur lors de la résolution Cloudflare DoH.");
    } finally {
      setDnsLoading(false);
    }
  };

  const runRdapLookup = async () => {
    const clean = rdapInput.trim();
    if (!clean) return;
    setRdapLoading(true);
    setRdapError("");
    setRdapData(null);
    setRdapMeta(null);
    try {
      const res = await fetch(
        `/api/bdi-proxy/rdap?type=${encodeURIComponent(rdapType)}&identifier=${encodeURIComponent(clean)}`
      );
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setRdapError(`HTTP ${res.status} — ${json?.error || "Requête RDAP refusée ou introuvable."}`);
        return;
      }
      setRdapData(json.data);
      setRdapMeta({ registry: json.registry, note: json.note, latencyMs: json.latencyMs });
    } catch (err: any) {
      setRdapError(err?.message || "Erreur réseau RDAP.");
    } finally {
      setRdapLoading(false);
    }
  };

  const fetchPlatformStatus = async () => {
    setPlatformLoading(true);
    setPlatformError("");
    try {
      const res = await fetch("/api/bdi-proxy/platform-status");
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setPlatformError(json?.error || `HTTP ${res.status}`);
        return;
      }
      setPlatformData(json);
    } catch (err: any) {
      setPlatformError(err?.message || "Erreur réseau contrôle plateforme.");
    } finally {
      setPlatformLoading(false);
    }
  };

  const fetchWeatherAndAir = async (point: ActiveGeoPoint) => {
    setWeatherLoading(true);
    setWeatherError("");
    try {
      const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${point.lat}&longitude=${point.lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,weather_code&timezone=auto`;
      const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${point.lat}&longitude=${point.lon}&current=pm10,pm2_5,dust,uv_index,european_aqi&timezone=auto`;

      const [wRes, aqRes] = await Promise.all([fetch(bdiProxyUrl(wUrl)), fetch(bdiProxyUrl(aqUrl))]);
      if (!wRes.ok) throw new Error(`Open-Meteo Météo HTTP ${wRes.status}`);
      if (!aqRes.ok) throw new Error(`Open-Meteo Air Quality HTTP ${aqRes.status}`);

      const wJson = await wRes.json();
      const aqJson = await aqRes.json();

      const wParsed: WatchLiveSnapshot["weather"] = {
        temperatureC: wJson?.current?.temperature_2m ?? null,
        humidity: wJson?.current?.relative_humidity_2m ?? null,
        windKmh: wJson?.current?.wind_speed_10m ?? null,
        windDir: wJson?.current?.wind_direction_10m ?? null,
        weatherLabel: weatherCodeToLabel(wJson?.current?.weather_code),
        time: wJson?.current?.time || new Date().toISOString(),
      };
      const aqParsed: WatchLiveSnapshot["airQuality"] = {
        pm10: aqJson?.current?.pm10 ?? null,
        pm25: aqJson?.current?.pm2_5 ?? null,
        dust: aqJson?.current?.dust ?? null,
        uvIndex: aqJson?.current?.uv_index ?? null,
        europeanAqi: aqJson?.current?.european_aqi ?? null,
      };
      setWeather(wParsed);
      setAirQuality(aqParsed);
      onSnapshot({ domain: domainInput, dnsRecords: dnsRows, dnssecAd, weather: wParsed, airQuality: aqParsed });
    } catch (err: any) {
      setWeatherError(err?.message || "Impossible de récupérer météo / qualité de l'air.");
    } finally {
      setWeatherLoading(false);
    }
  };

  useEffect(() => {
    void fetchPlatformStatus();
    void runDnsLookup("blocmondetv26.org");
  }, []);

  useEffect(() => {
    if (activePoint) {
      void fetchWeatherAndAir(activePoint);
    }
  }, [activePoint?.lat, activePoint?.lon]);

  return (
    <div className="space-y-4">
      {/* Disponibilité plateforme BlocMonde TV 26 */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white">Disponibilité temps réel BlocMonde TV 26</h3>
          <button
            type="button"
            onClick={fetchPlatformStatus}
            disabled={platformLoading}
            className="min-h-[36px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${platformLoading ? "animate-spin" : ""}`} />
            Rafraîchir
          </button>
        </div>

        {platformError && (
          <div className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{platformError}</span>
            <button type="button" onClick={fetchPlatformStatus} className="underline font-bold cursor-pointer">
              Réessayer
            </button>
          </div>
        )}

        {platformData?.services && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {Object.entries(platformData.services).map(([key, svc]: [string, any]) => (
              <div key={key} className="border-t border-stone-800 pt-2.5 space-y-1 text-xs">
                <div className="text-stone-400">{svc.label}</div>
                <div className="font-mono tabular-nums font-bold text-sm flex items-center gap-2">
                  <span className={svc.ok ? "text-emerald-400" : "text-amber-400"}>
                    {svc.status ? `HTTP ${svc.status}` : "Non configuré"}
                  </span>
                  {typeof svc.latencyMs === "number" && (
                    <span className="text-stone-400 font-normal text-xs">{svc.latencyMs} ms</span>
                  )}
                </div>
                {svc.detail && <div className="text-[11px] text-stone-400">{svc.detail}</div>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Météo & Qualité de l'air Open-Meteo */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Thermometer className="w-4 h-4 text-[#FCD116]" />
              Météo & Qualité de l'air ({activePoint ? activePoint.name : "En attente de géocodage..."})
            </h3>
            {activePoint && (
              <p className="text-[11px] font-mono text-stone-400">
                Point actif : {formatDD(activePoint.lat, activePoint.lon)} · Open-Meteo & CAMS
              </p>
            )}
          </div>
          {activePoint && (
            <button
              type="button"
              onClick={() => fetchWeatherAndAir(activePoint)}
              disabled={weatherLoading}
              className="min-h-[36px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? "animate-spin" : ""}`} />
              Actualiser
            </button>
          )}
        </div>

        {weatherError && (
          <div className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{weatherError}</span>
            {activePoint && (
              <button
                type="button"
                onClick={() => fetchWeatherAndAir(activePoint)}
                className="underline font-bold cursor-pointer"
              >
                Réessayer
              </button>
            )}
          </div>
        )}

        {weather && airQuality && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 text-xs">
            <div className="border-t border-stone-800 pt-2">
              <div className="text-stone-400">Température</div>
              <div className="text-lg font-mono tabular-nums font-bold text-white">
                {weather.temperatureC !== null ? `${weather.temperatureC} °C` : "N/D"}
              </div>
              <div className="text-[11px] text-stone-400">{weather.weatherLabel}</div>
            </div>
            <div className="border-t border-stone-800 pt-2">
              <div className="text-stone-400">Humidité / Vent</div>
              <div className="text-lg font-mono tabular-nums font-bold text-white flex items-center gap-1">
                <Wind className="w-4 h-4 text-[#FCD116]" />
                {weather.windKmh !== null ? `${weather.windKmh}` : "N/D"}{" "}
                <span className="text-xs font-normal text-stone-400">km/h</span>
              </div>
              <div className="text-[11px] text-stone-400">
                Hum. {weather.humidity ?? "N/D"}% · Dir. {weather.windDir ?? "N/D"}°
              </div>
            </div>
            <div className="border-t border-stone-800 pt-2">
              <div className="text-stone-400">Particules PM2.5 / PM10</div>
              <div className="text-lg font-mono tabular-nums font-bold text-white">
                {airQuality.pm25 ?? "N/D"} / {airQuality.pm10 ?? "N/D"}
              </div>
              <div className="text-[11px] text-stone-400">µg/m³</div>
            </div>
            <div className="border-t border-stone-800 pt-2">
              <div className="text-stone-400">Poussière sahélienne</div>
              <div className="text-lg font-mono tabular-nums font-bold text-white">
                {airQuality.dust ?? "N/D"} <span className="text-xs font-normal text-stone-400">µg/m³</span>
              </div>
              <div className="text-[11px] text-stone-400">Indice UV : {airQuality.uvIndex ?? "N/D"}</div>
            </div>
            <div className="border-t border-stone-800 pt-2">
              <div className="text-stone-400">Indice AQI Européen</div>
              <div className="text-lg font-mono tabular-nums font-bold text-[#FCD116]">
                {airQuality.europeanAqi ?? "N/D"}
              </div>
              <div className="text-[11px] text-stone-400">CAMS temps réel</div>
            </div>
          </div>
        )}
      </div>

      {/* Résolution DNS-over-HTTPS Cloudflare */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#FCD116]" />
          Résolution DNS en temps réel (Cloudflare DoH)
        </h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runDnsLookup();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="Ex. blocmondetv26.org, cloudflare.com"
            className="flex-1 min-h-[44px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-sm text-white focus:outline-none focus:border-[#FCD116]"
          />
          <button
            type="submit"
            disabled={dnsLoading}
            className="min-h-[44px] px-4 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {dnsLoading ? "Résolution..." : "Résoudre DNS"}
          </button>
        </form>

        {dnsError && (
          <div className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{dnsError}</span>
            <button type="button" onClick={() => runDnsLookup()} className="underline font-bold cursor-pointer">
              Réessayer
            </button>
          </div>
        )}

        {dnsStatusText && (
          <div className="text-xs text-stone-400">
            {dnsStatusText}
            {dnssecAd !== null && (
              <>
                {" · "}
                <strong className={dnssecAd ? "text-emerald-400" : "text-stone-300"}>
                  DNSSEC AD : {dnssecAd ? "Authentifié" : "Non signé / non validé"}
                </strong>
              </>
            )}
          </div>
        )}

        {dnsRows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-800 text-stone-400 text-left">
                  <th className="py-2 pr-3 font-semibold">Type</th>
                  <th className="py-2 pr-3 font-semibold">Valeur</th>
                  <th className="py-2 font-semibold text-right">TTL (s)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-900 font-mono">
                {dnsRows.map((row, idx) => (
                  <tr key={`${row.type}-${idx}`} className="text-stone-200">
                    <td className="py-2 pr-3 text-[#FCD116] font-bold">{row.type}</td>
                    <td className="py-2 pr-3 break-all">{row.value}</td>
                    <td className="py-2 text-right tabular-nums text-stone-400">{row.ttl}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* RDAP Domaine / IP / ASN */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white">Fiche d'enregistrement RDAP (Domaine / IP / ASN)</h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <select
            value={rdapType}
            onChange={(e) => {
              const t = e.target.value as "domain" | "ip" | "autnum";
              setRdapType(t);
              if (t === "ip") setRdapInput("1.1.1.1");
              else if (t === "autnum") setRdapInput("13335");
              else setRdapInput("cloudflare.com");
            }}
            className="min-h-[44px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-xs text-white"
          >
            <option value="domain">Domaine</option>
            <option value="ip">Adresse IP</option>
            <option value="autnum">ASN (Autnum)</option>
          </select>
          <input
            type="text"
            value={rdapInput}
            onChange={(e) => setRdapInput(e.target.value)}
            placeholder="Ex. cloudflare.com, 1.1.1.1, 13335"
            className="flex-1 min-h-[44px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-sm text-white focus:outline-none focus:border-[#FCD116]"
          />
          <button
            type="button"
            onClick={runRdapLookup}
            disabled={rdapLoading}
            className="min-h-[44px] px-4 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {rdapLoading ? "Consultation..." : "Consulter RDAP"}
          </button>
        </div>

        {rdapError && (
          <div className="text-xs text-amber-200 bg-amber-950/40 border border-amber-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{rdapError}</span>
            <button type="button" onClick={runRdapLookup} className="underline font-bold cursor-pointer">
              Réessayer
            </button>
          </div>
        )}

        {rdapData && (
          <div className="text-xs space-y-2 border-t border-stone-800 pt-3">
            <div className="text-stone-400">
              Registre : <strong className="text-white">{rdapMeta?.registry}</strong> · Latence :{" "}
              <span className="font-mono tabular-nums">{rdapMeta?.latencyMs} ms</span>
            </div>
            {rdapMeta?.note && <div className="text-[11px] text-stone-500">{rdapMeta.note}</div>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-stone-200">
              <div>Nom / Handle : {rdapData.ldhName || rdapData.name || rdapData.handle || "N/D"}</div>
              <div>Pays / Plage : {rdapData.country || `${rdapData.startAddress || ""} ${rdapData.endAddress || ""}`.trim() || "N/D"}</div>
              <div>Statuts : {Array.isArray(rdapData.status) ? rdapData.status.join(", ") : "N/D"}</div>
              <div>
                Serveurs DNS :{" "}
                {Array.isArray(rdapData.nameservers)
                  ? rdapData.nameservers.map((n: any) => n.ldhName).filter(Boolean).join(", ")
                  : "N/D"}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="text-[11px] text-stone-500 px-1">
        Attributions : Cloudflare DNS-over-HTTPS · IANA RDAP Bootstrap (max 10 req / 10 s) · Open-Meteo (CC BY 4.0) / CAMS
      </div>
    </div>
  );
};

// ============================================================================
// 2. BDI SHIELD — CISA KEV, crt.sh Certificate Transparency & Contrôle sécurité HTTP
// ============================================================================

export interface ShieldLiveSnapshot {
  cisaTotal: number;
  recentCves: Array<{ cveID: string; vendorProject: string; product: string; dateAdded: string; ransomware: string }>;
  crtDomain: string;
  crtCount: number;
  crtError?: string;
}

interface BdiShieldLivePanelProps {
  onSnapshot: (snap: ShieldLiveSnapshot) => void;
}

export const BdiShieldLivePanel: React.FC<BdiShieldLivePanelProps> = ({ onSnapshot }) => {
  const [cisaLoading, setCisaLoading] = useState(false);
  const [cisaError, setCisaError] = useState("");
  const [cisaCatalogMeta, setCisaCatalogMeta] = useState<{ version: string; dateReleased: string; count: number } | null>(null);
  const [cisaItems, setCisaItems] = useState<any[]>([]);
  const [cisaQuery, setCisaQuery] = useState("");
  const [onlyRansomware, setOnlyRansomware] = useState(false);

  const [crtDomain, setCrtDomain] = useState("blocmondetv26.org");
  const [crtLoading, setCrtLoading] = useState(false);
  const [crtError, setCrtError] = useState("");
  const [crtStaleNotice, setCrtStaleNotice] = useState("");
  const [crtRows, setCrtRows] = useState<any[]>([]);
  const [crtTruncated, setCrtTruncated] = useState(false);

  const [secHeaders, setSecHeaders] = useState<any>(null);

  const fetchCisaKev = async () => {
    setCisaLoading(true);
    setCisaError("");
    try {
      const upstream = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json";
      const res = await fetch(bdiProxyUrl(upstream));
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setCisaError(err?.error || `HTTP ${res.status} — Catalogue CISA KEV indisponible.`);
        return;
      }
      const json = await res.json();
      const vulns = Array.isArray(json?.vulnerabilities)
        ? [...json.vulnerabilities].sort((a, b) => String(b.dateAdded || "").localeCompare(String(a.dateAdded || "")))
        : [];
      setCisaCatalogMeta({
        version: String(json?.catalogVersion || ""),
        dateReleased: String(json?.dateReleased || ""),
        count: vulns.length,
      });
      setCisaItems(vulns);
      onSnapshot({
        cisaTotal: vulns.length,
        recentCves: vulns.slice(0, 10).map((v) => ({
          cveID: v.cveID,
          vendorProject: v.vendorProject,
          product: v.product,
          dateAdded: v.dateAdded,
          ransomware: v.knownRansomwareCampaignUse,
        })),
        crtDomain,
        crtCount: crtRows.length,
        crtError: crtError || undefined,
      });
    } catch (err: any) {
      setCisaError(err?.message || "Erreur réseau lors du chargement CISA KEV.");
    } finally {
      setCisaLoading(false);
    }
  };

  const fetchCrtSh = async (target?: string) => {
    const clean = (target ?? crtDomain).trim().toLowerCase().replace(/^https?:\/\//, "").split("/")[0];
    if (!clean) return;
    setCrtLoading(true);
    setCrtError("");
    setCrtStaleNotice("");
    setCrtTruncated(false);
    try {
      const upstream = `https://crt.sh/?q=${encodeURIComponent(clean)}&output=json&exclude=expired`;
      const res = await fetch(bdiProxyUrl(upstream));
      const isStale = res.headers.get("X-BDI-Proxy-Stale") === "true";
      setCrtTruncated(res.headers.get("X-BDI-Crt-Truncated") === "true");
      if (!res.ok) {
        if (crtRows.length > 0) {
          setCrtStaleNotice("Source crt.sh momentanément indisponible — cache conservé");
        } else {
          setCrtError("Source crt.sh momentanément indisponible — réessayez dans quelques instants.");
        }
        return;
      }
      const json = await res.json();
      const list = Array.isArray(json) ? json : [];
      setCrtRows(list.slice(0, 100));
      if (isStale) {
        setCrtStaleNotice("Source crt.sh momentanément indisponible — cache conservé");
      }
      if (list.length >= 990) setCrtTruncated(true);
    } catch {
      if (crtRows.length > 0) {
        setCrtStaleNotice("Source crt.sh momentanément indisponible — cache conservé");
      } else {
        setCrtError("Source crt.sh momentanément indisponible — aucune donnée en cache.");
      }
    } finally {
      setCrtLoading(false);
    }
  };

  useEffect(() => {
    void fetchCisaKev();
    fetch("/api/bdi-proxy/platform-status")
      .then((r) => r.json())
      .then((j) => {
        if (j?.securityHeaders) setSecHeaders(j.securityHeaders);
      })
      .catch(() => {});
  }, []);

  const filteredCisa = useMemo(() => {
    const q = cisaQuery.trim().toLowerCase();
    return cisaItems
      .filter((item) => {
        if (onlyRansomware && item.knownRansomwareCampaignUse !== "Known") return false;
        if (!q) return true;
        return `${item.cveID} ${item.vendorProject} ${item.product} ${item.vulnerabilityName}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 40);
  }, [cisaItems, cisaQuery, onlyRansomware]);

  return (
    <div className="space-y-4">
      {/* Contrôle de sécurité de l'application courante */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#FCD116]" />
          Vérification défensive de l'application courante
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="border-t border-stone-800 pt-2">
            <div className="text-stone-400">Contexte sécurisé</div>
            <div className={`font-bold ${window.isSecureContext ? "text-emerald-400" : "text-red-400"}`}>
              {window.isSecureContext ? "Actif (HTTPS / localhost)" : "Inactif (HTTP non sécurisé)"}
            </div>
          </div>
          <div className="border-t border-stone-800 pt-2">
            <div className="text-stone-400">Protocole navigateur</div>
            <div className="font-mono text-white">{window.location.protocol}</div>
          </div>
          <div className="border-t border-stone-800 pt-2">
            <div className="text-stone-400">Protection MIME</div>
            <div className="font-mono text-white">{String(secHeaders?.xContentTypeOptions || "nosniff")}</div>
          </div>
          <div className="border-t border-stone-800 pt-2">
            <div className="text-stone-400">Politique d'accès API</div>
            <div className="text-stone-200">{String(secHeaders?.accessControlAllowOrigin || "Restreint")}</div>
          </div>
        </div>
      </div>

      {/* Catalogue officiel CISA KEV */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Catalogue CISA — Vulnérabilités exploitées (KEV)</h3>
            {cisaCatalogMeta && (
              <p className="text-[11px] text-stone-400 font-mono tabular-nums">
                {cisaCatalogMeta.count} CVE activement exploitées · Version {cisaCatalogMeta.version} · cache 1 h
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={fetchCisaKev}
            disabled={cisaLoading}
            className="min-h-[36px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${cisaLoading ? "animate-spin" : ""}`} />
            Actualiser
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2 text-xs">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={cisaQuery}
              onChange={(e) => setCisaQuery(e.target.value)}
              placeholder="Filtrer par CVE, éditeur, produit..."
              className="w-full min-h-[42px] pl-9 pr-3 rounded-lg bg-stone-900 border border-stone-700 text-white"
            />
          </div>
          <label className="min-h-[42px] px-3 rounded-lg border border-stone-700 bg-stone-900 flex items-center gap-2 text-stone-200 cursor-pointer shrink-0">
            <input type="checkbox" checked={onlyRansomware} onChange={(e) => setOnlyRansomware(e.target.checked)} />
            <span>Ransomware connu uniquement</span>
          </label>
        </div>

        {cisaError && (
          <div className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{cisaError}</span>
            <button type="button" onClick={fetchCisaKev} className="underline font-bold cursor-pointer">
              Réessayer
            </button>
          </div>
        )}

        <div className="divide-y divide-stone-900 max-h-[380px] overflow-y-auto">
          {filteredCisa.map((v) => (
            <div key={v.cveID} className="py-3 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono font-bold text-[#FCD116]">
                  {v.cveID} · {v.vendorProject} / {v.product}
                </span>
                <span className="font-mono tabular-nums text-[11px] text-stone-400">
                  Ajouté : {v.dateAdded} · Rançongiciel :{" "}
                  <strong className={v.knownRansomwareCampaignUse === "Known" ? "text-red-400" : "text-stone-300"}>
                    {v.knownRansomwareCampaignUse === "Known" ? "Oui (connu)" : "Inconnu"}
                  </strong>
                </span>
              </div>
              <div className="text-white font-semibold">{v.vulnerabilityName}</div>
              <div className="text-stone-400">{v.requiredAction}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Journaux Certificate Transparency crt.sh */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white">Transparence des certificats SSL/TLS publics (crt.sh)</h3>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void fetchCrtSh();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            value={crtDomain}
            onChange={(e) => setCrtDomain(e.target.value)}
            placeholder="Domaine public (ex. blocmondetv26.org)"
            className="flex-1 min-h-[44px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-sm text-white placeholder-stone-400"
          />
          <button
            type="submit"
            disabled={crtLoading}
            className="min-h-[44px] px-4 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {crtLoading ? "Interrogation (max 12 s)..." : "Inspecter les certificats"}
          </button>
        </form>

        {crtStaleNotice && (
          <div className="text-xs text-amber-200 bg-amber-950/35 border border-amber-800/70 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{crtStaleNotice}</span>
            <button type="button" onClick={() => fetchCrtSh()} className="underline font-bold cursor-pointer">
              Réessayer
            </button>
          </div>
        )}

        {crtError && (
          <div className="text-xs text-amber-200 bg-amber-950/40 border border-amber-800 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
            <span>{crtError}</span>
            <button type="button" onClick={() => fetchCrtSh()} className="underline font-bold cursor-pointer">
              Réessayer
            </button>
          </div>
        )}

        {crtTruncated && (
          <div className="text-[11px] text-amber-300">
            Indicateur de troncature : crt.sh a retourné ~999+ lignes (affichage limité aux certificats les plus récents).
          </div>
        )}

        {crtRows.length > 0 && (
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-stone-800 text-stone-400 text-left">
                  <th className="py-2 pr-3 font-semibold">Nom / Sous-domaine</th>
                  <th className="py-2 pr-3 font-semibold">Émetteur</th>
                  <th className="py-2 font-semibold">Validité</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-900 font-mono text-[11px] text-stone-200">
                {crtRows.map((c, idx) => (
                  <tr key={`${c.id || idx}-${idx}`}>
                    <td className="py-2 pr-3 break-all">{String(c.common_name || c.name_value || "")}</td>
                    <td className="py-2 pr-3 text-stone-400">{String(c.issuer_name || "").slice(0, 60)}</td>
                    <td className="py-2 tabular-nums whitespace-nowrap">
                      {String(c.not_before || "").slice(0, 10)} → {String(c.not_after || "").slice(0, 10)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="text-[11px] text-stone-500 px-1">
        Attributions : CISA Known Exploited Vulnerabilities Catalog · crt.sh (Sectigo Certificate Transparency)
      </div>
    </div>
  );
};

// ============================================================================
// 3. Alertes & Incidents — En direct, Historique & Archives, Traces & Faits SHA-256
// ============================================================================

const SEVERITY_LABEL_FR: Record<string, string> = {
  critique: "Critique",
  eleve: "Élevé",
  modere: "Modéré",
  info: "Information",
};

function levelToSeverity(alertLevel?: string): "critique" | "eleve" | "modere" | "info" {
  const l = String(alertLevel || "").toLowerCase();
  if (l === "red" || l === "critique") return "critique";
  if (l === "orange" || l === "eleve") return "eleve";
  if (l === "green" || l === "modere") return "modere";
  return "info";
}

function formatAlertLevelFr(level?: string): string {
  const sev = levelToSeverity(level);
  if (sev === "critique") return "Critique";
  if (sev === "eleve") return "Élevé";
  if (sev === "modere") return "Modéré";
  return "Information";
}

interface BdiAlertLivePanelProps {
  activePoint: ActiveGeoPoint | null;
  userGpsPoint: ActiveGeoPoint | null;
  compartment: BdiCompartment;
  events: GeoEventFeature[];
  loading: boolean;
  usgsError: string;
  gdacsError: string;
  lastSyncUtc: string;
  autoRefreshMinutes: number;
  onChangeAutoRefresh: (minutes: number) => void;
  onRefreshFeeds: (range: "day" | "week") => void;
  newAlertBanner: string;
  onDismissNewAlertBanner: () => void;
  notificationsEnabled: boolean;
  onToggleNotifications: () => void;
  getHeaders: () => Promise<Record<string, string>>;
  onViewOnSat: (ev: GeoEventFeature) => void;
}

export const BdiAlertLivePanel: React.FC<BdiAlertLivePanelProps> = ({
  activePoint,
  userGpsPoint,
  compartment,
  events,
  loading,
  usgsError,
  gdacsError,
  lastSyncUtc,
  autoRefreshMinutes,
  onChangeAutoRefresh,
  onRefreshFeeds,
  newAlertBanner,
  onDismissNewAlertBanner,
  notificationsEnabled,
  onToggleNotifications,
  getHeaders,
  onViewOnSat,
}) => {
  const [subTab, setSubTab] = useState<"live" | "archive">("live");
  const [usgsRange, setUsgsRange] = useState<"day" | "week">("day");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "USGS" | "GDACS">("ALL");
  const [zoneFilter, setZoneFilter] = useState<"ALL" | "BF" | "WA" | "WORLD">("ALL");
  const [severityFilter, setSeverityFilter] = useState<"all" | "critique" | "eleve" | "modere">("all");
  const [gdacsType, setGdacsType] = useState<string>("ALL");
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [liveHashes, setLiveHashes] = useState<Record<string, string>>({});
  const [showSql, setShowSql] = useState(false);

  // Historique & Archives serveur
  const [archivePeriod, setArchivePeriod] = useState<"1" | "7" | "30" | "custom">("7");
  const [archiveFrom, setArchiveFrom] = useState("");
  const [archiveTo, setArchiveTo] = useState("");
  const [archiveZone, setArchiveZone] = useState<"ALL" | "BF" | "WA" | "WORLD">("ALL");
  const [archiveSource, setArchiveSource] = useState("TOUTES");
  const [archiveSeverity, setArchiveSeverity] = useState("tous");
  const [archiveQuery, setArchiveQuery] = useState("");
  const [archiveItems, setArchiveItems] = useState<BdiArchivedIncident[]>([]);
  const [archiveStorageMode, setArchiveStorageMode] = useState("Stockage serveur local chiffré (Supabase non raccordé)");
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState("");

  const refPoint = userGpsPoint || activePoint;

  const burkinaCount = useMemo(
    () => events.filter((ev) => isBurkinaOrNearRegion(ev.lat, ev.lon)).length,
    [events]
  );
  const worldCount = Math.max(0, events.length - burkinaCount);

  const loadArchive = async () => {
    setArchiveLoading(true);
    setArchiveError("");
    try {
      const params = new URLSearchParams();
      if (archivePeriod !== "custom") {
        params.set("days", archivePeriod);
      } else {
        if (archiveFrom) params.set("from", archiveFrom);
        if (archiveTo) params.set("to", archiveTo);
      }
      if (archiveSource !== "TOUTES") params.set("source", archiveSource);
      if (archiveSeverity !== "tous") params.set("severity", archiveSeverity);
      if (archiveQuery.trim()) params.set("q", archiveQuery.trim());

      const headers = await getHeaders().catch(() => ({} as Record<string, string>));
      const res = await fetch(`/api/bdi/incidents/archive?${params.toString()}`, { headers });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setArchiveError(json?.error || `HTTP ${res.status} — Historique indisponible.`);
        return;
      }
      setArchiveItems(Array.isArray(json.incidents) ? json.incidents : []);
      if (json.storageMode) setArchiveStorageMode(json.storageMode);
    } catch (err: any) {
      setArchiveError(err?.message || "Erreur réseau lors du chargement des archives.");
    } finally {
      setArchiveLoading(false);
    }
  };

  useEffect(() => {
    if (subTab === "archive") {
      void loadArchive();
    }
  }, [subTab, archivePeriod, archiveSource, archiveSeverity]);

  const filteredLive = useMemo(() => {
    return events
      .filter((ev) => {
        if (sourceFilter !== "ALL" && ev.source !== sourceFilter) return false;
        const sev = levelToSeverity(ev.alertLevel);
        if (severityFilter !== "all" && sev !== severityFilter) return false;
        if (gdacsType !== "ALL" && ev.eventType !== gdacsType) return false;
        const nearBf = isBurkinaOrNearRegion(ev.lat, ev.lon);
        const inWa = isWestAfricaRegion(ev.lat, ev.lon);
        if (zoneFilter === "BF" && !nearBf) return false;
        if (zoneFilter === "WA" && !inWa) return false;
        if (zoneFilter === "WORLD" && nearBf) return false;
        return true;
      })
      .map((ev) => ({
        ...ev,
        isNearBf: isBurkinaOrNearRegion(ev.lat, ev.lon),
        distanceKm: refPoint ? haversineDistanceKm(refPoint.lat, refPoint.lon, ev.lat, ev.lon) : null,
      }))
      .sort((a, b) => {
        if (a.isNearBf !== b.isNearBf) return a.isNearBf ? -1 : 1;
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        return 0;
      })
      .slice(0, 80);
  }, [events, sourceFilter, severityFilter, gdacsType, zoneFilter, refPoint]);

  const filteredArchive = useMemo(() => {
    return archiveItems.filter((item) => {
      const nearBf = isBurkinaOrNearRegion(item.lat, item.lon);
      const inWa = isWestAfricaRegion(item.lat, item.lon);
      if (archiveZone === "BF" && !nearBf) return false;
      if (archiveZone === "WA" && !inWa) return false;
      if (archiveZone === "WORLD" && nearBf) return false;
      return true;
    });
  }, [archiveItems, archiveZone]);

  const toggleLiveTrace = async (ev: GeoEventFeature) => {
    if (expandedTraceId === ev.id) {
      setExpandedTraceId(null);
      return;
    }
    setExpandedTraceId(ev.id);
    if (!liveHashes[ev.id]) {
      const hash = await sha256HexBrowser(
        JSON.stringify({
          id: ev.id,
          source: ev.source,
          title: ev.title,
          lat: ev.lat,
          lon: ev.lon,
          timeUtc: ev.timeUtc,
          url: ev.url || "",
        })
      );
      setLiveHashes((prev) => ({ ...prev, [ev.id]: hash }));
    }
  };

  const handleExport = (format: "json" | "csv" | "geojson") => {
    const rows =
      subTab === "archive"
        ? filteredArchive.map((i) => ({
            id: i.id,
            source: i.source,
            title: i.title,
            eventType: i.eventType,
            severity: SEVERITY_LABEL_FR[i.severity] || i.severity,
            magnitudeOrLevel: i.magnitudeOrLevel,
            lat: i.lat,
            lon: i.lon,
            sourceEmittedAtUtc: i.sourceEmittedAtUtc,
            receivedAtUtc: i.receivedAtUtc,
            sourceUrl: i.sourceUrl,
            verificationStatus: i.verificationStatus,
            compartment: i.compartment,
            sha256: i.sha256,
          }))
        : filteredLive.map((ev) => ({
            id: ev.id,
            source: ev.source,
            title: ev.title,
            eventType: ev.eventType,
            severity: formatAlertLevelFr(ev.alertLevel),
            magnitudeOrLevel: ev.magnitudeOrLevel,
            lat: ev.lat,
            lon: ev.lon,
            sourceEmittedAtUtc: ev.timeUtc,
            receivedAtUtc: lastSyncUtc || new Date().toISOString(),
            sourceUrl: ev.url || "",
            verificationStatus: "Donnée publique vérifiée",
            compartment: "civil",
            sha256: liveHashes[ev.id] || "Calculé à l'ouverture de Traces & Faits",
          }));

    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "json") {
      downloadTextFile(`bdi_incidents_${subTab}_${stamp}.json`, JSON.stringify(rows, null, 2), "application/json");
    } else if (format === "csv") {
      const headers = [
        "id",
        "source",
        "titre",
        "type",
        "gravite",
        "niveau",
        "latitude",
        "longitude",
        "emission_utc_gmt",
        "reception_serveur_utc_gmt",
        "lien_source",
        "statut_verification",
        "perimetre",
        "sha256",
      ];
      const csvRows = rows.map((r) =>
        [
          r.id,
          r.source,
          r.title,
          r.eventType,
          r.severity,
          r.magnitudeOrLevel,
          r.lat,
          r.lon,
          r.sourceEmittedAtUtc,
          r.receivedAtUtc,
          r.sourceUrl,
          r.verificationStatus,
          r.compartment,
          r.sha256,
        ]
          .map(csvEscape)
          .join(",")
      );
      downloadTextFile(
        `bdi_incidents_${subTab}_${stamp}.csv`,
        [headers.join(","), ...csvRows].join("\n"),
        "text/csv;charset=utf-8"
      );
    } else {
      const fc = {
        type: "FeatureCollection",
        features: rows.map((r) => ({
          type: "Feature",
          geometry: { type: "Point", coordinates: [r.lon, r.lat] },
          properties: r,
        })),
      };
      downloadTextFile(`bdi_incidents_${subTab}_${stamp}.geojson`, JSON.stringify(fc, null, 2), "application/geo+json");
    }
  };

  return (
    <div className="space-y-4">
      {newAlertBanner && (
        <div
          role="alert"
          className="rounded-xl border border-[#FCD116]/70 bg-amber-950/60 px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="font-semibold flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#FCD116] shrink-0" />
            {newAlertBanner}
          </span>
          <button
            type="button"
            onClick={onDismissNewAlertBanner}
            className="underline font-bold text-[#FCD116] cursor-pointer"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Barre de sous-onglets + compteurs Burkina / Monde */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab("live")}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === "live" ? "bg-[#FCD116] text-stone-950" : "bg-stone-900 text-stone-200 hover:bg-stone-800"
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            Incidents en direct ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("archive")}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
              subTab === "archive" ? "bg-[#FCD116] text-stone-950" : "bg-stone-900 text-stone-200 hover:bg-stone-800"
            }`}
          >
            <Archive className="w-3.5 h-3.5" />
            Historique & Archives
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded border border-[#009E49]/60 bg-[#009E49]/15 text-emerald-300 font-semibold">
            Burkina Faso & région proche ({burkinaCount})
          </span>
          <span className="px-2.5 py-1 rounded border border-stone-700 bg-stone-900 text-stone-300 font-semibold">
            Reste du monde ({worldCount})
          </span>
        </div>
      </div>

      {/* Contrôles communs : actualisation auto, notifications opt-in, exports */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-stone-300">
            <span>Actualisation auto :</span>
            <select
              value={autoRefreshMinutes}
              onChange={(e) => onChangeAutoRefresh(Number(e.target.value))}
              className="min-h-[34px] rounded-lg bg-stone-900 border border-stone-700 px-2 text-white"
            >
              <option value={0}>Manuel</option>
              <option value={1}>1 min</option>
              <option value={5}>5 min</option>
              <option value={15}>15 min</option>
            </select>
          </label>
          <button
            type="button"
            onClick={onToggleNotifications}
            className={`min-h-[34px] px-2.5 rounded-lg border flex items-center gap-1.5 cursor-pointer font-semibold ${
              notificationsEnabled
                ? "border-emerald-700 bg-emerald-950/50 text-emerald-300"
                : "border-stone-700 bg-stone-900 text-stone-300 hover:bg-stone-800"
            }`}
          >
            {notificationsEnabled ? <Bell className="w-3.5 h-3.5" /> : <BellOff className="w-3.5 h-3.5" />}
            {notificationsEnabled ? "Alertes navigateur actives" : "Activer les alertes navigateur"}
          </button>
          <span className="text-[11px] text-stone-400">
            {archiveStorageMode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleExport("json")}
            className="min-h-[34px] px-2.5 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> JSON
          </button>
          <button
            type="button"
            onClick={() => handleExport("csv")}
            className="min-h-[34px] px-2.5 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport("geojson")}
            className="min-h-[34px] px-2.5 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> GeoJSON
          </button>
        </div>
      </div>

      {subTab === "live" && (
        <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#EF2B2D]" />
                Flux mondial en direct — Catastrophes & séismes (USGS & GDACS)
              </h3>
              <p className="text-[11px] text-stone-400">
                {refPoint
                  ? `Distances calculées depuis ${refPoint.name} (${formatDD(refPoint.lat, refPoint.lon)})`
                  : "En attente d'un point actif pour le tri par distance."}
                {lastSyncUtc ? ` · Dernière synchro : ${lastSyncUtc.slice(0, 19).replace("T", " ")} UTC / GMT` : ""}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value={usgsRange}
                onChange={(e) => {
                  const next = e.target.value as "day" | "week";
                  setUsgsRange(next);
                  onRefreshFeeds(next);
                }}
                className="min-h-[38px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-xs text-white"
              >
                <option value="day">USGS : 24 heures</option>
                <option value="week">USGS : 7 jours</option>
              </select>
              <button
                type="button"
                onClick={() => onRefreshFeeds(usgsRange)}
                disabled={loading}
                className="min-h-[38px] px-3 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Actualiser
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {(["ALL", "USGS", "GDACS"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSourceFilter(s)}
                className={`min-h-[36px] px-3 rounded-lg border font-semibold cursor-pointer ${
                  sourceFilter === s
                    ? "bg-[#FCD116] border-[#FCD116] text-stone-950"
                    : "bg-stone-900 border-stone-700 text-stone-200 hover:bg-stone-800"
                }`}
              >
                {s === "ALL" ? `Toutes (${events.length})` : s}
              </button>
            ))}
            <select
              value={zoneFilter}
              onChange={(e) => setZoneFilter(e.target.value as any)}
              className="min-h-[36px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="ALL">Zone : Monde entier</option>
              <option value="BF">Zone : Burkina Faso & proche</option>
              <option value="WA">Zone : Afrique de l'Ouest</option>
              <option value="WORLD">Zone : Reste du monde</option>
            </select>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as any)}
              className="min-h-[36px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="all">Gravité : Toutes</option>
              <option value="critique">Critique</option>
              <option value="eleve">Élevé</option>
              <option value="modere">Modéré</option>
            </select>
            <select
              value={gdacsType}
              onChange={(e) => setGdacsType(e.target.value)}
              className="min-h-[36px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="ALL">Type : Tous</option>
              <option value="EQ">Séismes (EQ)</option>
              <option value="FL">Inondations (FL)</option>
              <option value="TC">Cyclones (TC)</option>
              <option value="VO">Volcans (VO)</option>
              <option value="DR">Sécheresses (DR)</option>
              <option value="WF">Feux (WF)</option>
            </select>
          </div>

          {(usgsError || gdacsError) && (
            <div className="space-y-1 text-xs text-red-300 bg-red-950/40 border border-red-900 rounded-lg px-3 py-2">
              {usgsError && <div>{usgsError}</div>}
              {gdacsError && <div>{gdacsError}</div>}
            </div>
          )}

          {filteredLive.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-400">
              {loading
                ? "Chargement des flux publics USGS et GDACS..."
                : "Aucun incident ne correspond aux filtres sélectionnés."}
            </div>
          ) : (
            <div className="divide-y divide-stone-900 max-h-[460px] overflow-y-auto">
              {filteredLive.map((ev) => {
                const isExpanded = expandedTraceId === ev.id;
                const sevLabel = formatAlertLevelFr(ev.alertLevel);
                return (
                  <div key={ev.id} className="py-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-white flex flex-wrap items-center gap-2">
                          <span>{ev.title}</span>
                          {ev.isNearBf && (
                            <span className="px-1.5 py-0.5 rounded bg-[#009E49]/20 border border-[#009E49]/60 text-emerald-300 text-[10px] font-bold">
                              Burkina / proche
                            </span>
                          )}
                          <span
                            className={`font-mono text-[11px] ${
                              ev.alertLevel === "red"
                                ? "text-red-400"
                                : ev.alertLevel === "orange"
                                ? "text-amber-400"
                                : "text-emerald-400"
                            }`}
                          >
                            {ev.source} · {sevLabel} ({ev.magnitudeOrLevel})
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-stone-400 tabular-nums">
                          {ev.eventType} · {formatDD(ev.lat, ev.lon)}
                          {ev.distanceKm !== null ? ` · ${Math.round(ev.distanceKm)} km` : ""} ·{" "}
                          {ev.timeUtc ? ev.timeUtc.replace("UTC", "UTC / GMT") : "Date non fournie"}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleLiveTrace(ev)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 flex items-center gap-1 cursor-pointer"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          Traces & Faits
                        </button>
                        <button
                          type="button"
                          onClick={() => onViewOnSat(ev)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-[#FCD116]/60 text-[#FCD116] font-semibold flex items-center gap-1 cursor-pointer hover:bg-[#FCD116]/10"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          Voir sur Carte & Satellite
                        </button>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="rounded-lg border border-stone-800 bg-stone-900/80 p-3 text-[11px] space-y-1.5 text-stone-300">
                        <div className="font-bold text-white">Traces & Faits vérifiables</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono">
                          <div>Source officielle : {ev.source}</div>
                          <div>Statut : Donnée publique vérifiée</div>
                          <div>Émission source : {ev.timeUtc ? ev.timeUtc.replace("UTC", "UTC / GMT") : "N/D"}</div>
                          <div>
                            Réception serveur :{" "}
                            {lastSyncUtc ? lastSyncUtc.slice(0, 19).replace("T", " ") + " UTC / GMT" : "En cours"}
                          </div>
                          <div>Coordonnées : {formatDD(ev.lat, ev.lon)}</div>
                          <div>Périmètre : {compartment === "military" ? "Militaire" : "Civil"} (flux public)</div>
                        </div>
                        <div className="font-mono break-all text-stone-400">
                          Empreinte SHA-256 : {liveHashes[ev.id] || "Calcul en cours..."}
                        </div>
                        {ev.url && /^https:\/\//.test(ev.url) && (
                          <a
                            href={ev.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#FCD116] underline font-semibold pt-1"
                          >
                            Ouvrir la fiche officielle <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === "archive" && (
        <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Archive className="w-4 h-4 text-[#FCD116]" />
                Historique & Archives persistants ({filteredArchive.length})
              </h3>
              <p className="text-[11px] text-stone-400">{archiveStorageMode} · Déduplication & empreinte SHA-256 serveur</p>
            </div>
            <button
              type="button"
              onClick={loadArchive}
              disabled={archiveLoading}
              className="min-h-[36px] px-3 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${archiveLoading ? "animate-spin" : ""}`} />
              Rechercher
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 text-xs">
            <select
              value={archivePeriod}
              onChange={(e) => setArchivePeriod(e.target.value as any)}
              className="min-h-[38px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="1">Période : 24 h</option>
              <option value="7">Période : 7 jours</option>
              <option value="30">Période : 30 jours</option>
              <option value="custom">Dates personnalisées</option>
            </select>
            <select
              value={archiveZone}
              onChange={(e) => setArchiveZone(e.target.value as any)}
              className="min-h-[38px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="ALL">Zone : Monde</option>
              <option value="BF">Zone : Burkina Faso</option>
              <option value="WA">Zone : Afrique de l'Ouest</option>
            </select>
            <select
              value={archiveSource}
              onChange={(e) => setArchiveSource(e.target.value)}
              className="min-h-[38px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="TOUTES">Source : Toutes</option>
              <option value="USGS">USGS</option>
              <option value="GDACS">GDACS</option>
              <option value="CISA KEV">CISA KEV</option>
              <option value="Open-Meteo">Open-Meteo</option>
              <option value="Observation interne">Observation interne</option>
            </select>
            <select
              value={archiveSeverity}
              onChange={(e) => setArchiveSeverity(e.target.value)}
              className="min-h-[38px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-white"
            >
              <option value="tous">Gravité : Toutes</option>
              <option value="critique">Critique</option>
              <option value="eleve">Élevé</option>
              <option value="modere">Modéré</option>
              <option value="info">Information</option>
            </select>
            <input
              type="search"
              value={archiveQuery}
              onChange={(e) => setArchiveQuery(e.target.value)}
              placeholder="Mot-clé, pays, région..."
              className="min-h-[38px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-white placeholder-stone-400"
            />
          </div>

          {archivePeriod === "custom" && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5 text-stone-300">
                <span>Du</span>
                <input
                  type="date"
                  value={archiveFrom}
                  onChange={(e) => setArchiveFrom(e.target.value)}
                  className="min-h-[36px] rounded-lg bg-stone-900 border border-stone-700 px-2 text-white"
                />
              </label>
              <label className="flex items-center gap-1.5 text-stone-300">
                <span>au</span>
                <input
                  type="date"
                  value={archiveTo}
                  onChange={(e) => setArchiveTo(e.target.value)}
                  className="min-h-[36px] rounded-lg bg-stone-900 border border-stone-700 px-2 text-white"
                />
              </label>
              <button
                type="button"
                onClick={loadArchive}
                className="min-h-[36px] px-3 rounded-lg bg-stone-800 border border-stone-700 text-white font-semibold cursor-pointer"
              >
                Appliquer
              </button>
            </div>
          )}

          {archiveError && (
            <div className="text-xs text-red-300 bg-red-950/40 border border-red-900 rounded-lg px-3 py-2">
              {archiveError}
            </div>
          )}

          {filteredArchive.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-400">
              {archiveLoading
                ? "Lecture de l'historique serveur..."
                : "Aucun incident archivé ne correspond à ces critères."}
            </div>
          ) : (
            <div className="divide-y divide-stone-900 max-h-[460px] overflow-y-auto">
              {filteredArchive.map((item) => {
                const isExpanded = expandedTraceId === item.id;
                return (
                  <div key={item.id} className="py-3 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-white flex flex-wrap items-center gap-2">
                          <span>{item.title}</span>
                          <span className="font-mono text-[11px] text-[#FCD116]">
                            {item.source} · {SEVERITY_LABEL_FR[item.severity] || item.severity}
                          </span>
                        </div>
                        <div className="font-mono text-[11px] text-stone-400 tabular-nums">
                          {item.eventType} · {formatDD(item.lat, item.lon)} ·{" "}
                          {String(item.sourceEmittedAtUtc || "").slice(0, 19).replace("T", " ")} UTC / GMT
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedTraceId(isExpanded ? null : item.id)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 hover:bg-stone-800 flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        Traces & Faits
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="rounded-lg border border-stone-800 bg-stone-900/80 p-3 text-[11px] space-y-1.5 text-stone-300">
                        <div className="font-bold text-white">Traces & Faits vérifiables</div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 font-mono">
                          <div>Source : {item.source}</div>
                          <div>Statut : {item.verificationStatus}</div>
                          <div>
                            Émission source :{" "}
                            {String(item.sourceEmittedAtUtc || "").slice(0, 19).replace("T", " ")} UTC / GMT
                          </div>
                          <div>
                            Réception serveur :{" "}
                            {String(item.receivedAtUtc || "").slice(0, 19).replace("T", " ")} UTC / GMT
                          </div>
                          <div>Coordonnées : {formatDD(item.lat, item.lon)}</div>
                          <div>Périmètre : {item.compartment === "military" ? "Militaire" : "Civil"}</div>
                        </div>
                        <div className="font-mono break-all text-stone-400">Empreinte SHA-256 : {item.sha256}</div>
                        {item.sourceUrl && /^https:\/\//.test(item.sourceUrl) && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#FCD116] underline font-semibold pt-1"
                          >
                            Lien officiel de la source <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Schéma SQL Supabase prêt à exécuter pour alertes temps réel */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-2 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-stone-300 font-semibold">
            Diffusion temps réel Supabase (schéma SQL prêt à raccordement)
          </span>
          <button
            type="button"
            onClick={() => setShowSql((s) => !s)}
            className="text-[#FCD116] font-bold hover:underline cursor-pointer"
          >
            {showSql ? "Masquer le schéma SQL" : "Voir le schéma SQL prêt à exécuter"}
          </button>
        </div>
        {showSql && (
          <pre className="p-3 rounded-lg bg-stone-900 border border-stone-800 overflow-x-auto text-[11px] font-mono text-stone-300">
            {SUPABASE_BDI_SQL_SCHEMA}
          </pre>
        )}
      </div>

      <div className="text-[11px] text-stone-500 px-1">
        Attributions : USGS Earthquake Hazards Program · GDACS (ONU / Commission européenne) · {archiveStorageMode}
      </div>
    </div>
  );
};

// ============================================================================
// 4. BDI INTELLIGENCE — Assistant IA exploiting real data from WATCH / SAT / SHIELD / ALERT
// ============================================================================

interface BdiIntelligenceLivePanelProps {
  actor: BdiSessionActor | null;
  compartment: BdiCompartment;
  activePoint: ActiveGeoPoint | null;
  watchSnapshot: WatchLiveSnapshot | null;
  shieldSnapshot: ShieldLiveSnapshot | null;
  events: GeoEventFeature[];
  initialPrompt?: string;
  onClearInitialPrompt?: () => void;
  getHeaders: () => Promise<Record<string, string>>;
  onOpenAuth: () => void;
}

export const BdiIntelligenceLivePanel: React.FC<BdiIntelligenceLivePanelProps> = ({
  actor,
  compartment,
  activePoint,
  watchSnapshot,
  shieldSnapshot,
  events,
  initialPrompt,
  onClearInitialPrompt,
  getHeaders,
  onOpenAuth,
}) => {
  const [taskType, setTaskType] = useState<"synthese" | "traduction" | "classification" | "verification_sources">("synthese");
  const [prompt, setPrompt] = useState(
    "Produis une synthèse de situation concise basée exclusivement sur les données temps réel chargées (météo, qualité de l'air, événements USGS/GDACS proches et vulnérabilités CISA KEV)."
  );
  const [targetLanguage, setTargetLanguage] = useState("Français");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [output, setOutput] = useState<{ text: string; provider: string; createdAt: string } | null>(null);

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      setPrompt(initialPrompt);
      onClearInitialPrompt?.();
    }
  }, [initialPrompt]);

  const liveContextSummary = useMemo(() => {
    const nearestEvents = activePoint
      ? [...events]
          .map((e) => ({
            title: e.title,
            source: e.source,
            level: e.magnitudeOrLevel,
            distKm: Math.round(haversineDistanceKm(activePoint.lat, activePoint.lon, e.lat, e.lon)),
          }))
          .sort((a, b) => a.distKm - b.distKm)
          .slice(0, 6)
      : events.slice(0, 6);

    return JSON.stringify(
      {
        pointActif: activePoint ? { nom: activePoint.name, lat: activePoint.lat, lon: activePoint.lon } : null,
        meteoWatch: watchSnapshot?.weather || null,
        qualiteAirWatch: watchSnapshot?.airQuality || null,
        dnsWatch: watchSnapshot ? { domaine: watchSnapshot.domain, enregistrements: watchSnapshot.dnsRecords.length, dnssecAd: watchSnapshot.dnssecAd } : null,
        alertesProches: nearestEvents,
        shieldCisa: shieldSnapshot ? { totalKev: shieldSnapshot.cisaTotal, recentes: shieldSnapshot.recentCves.slice(0, 5) } : null,
      },
      null,
      2
    );
  }, [activePoint, watchSnapshot, shieldSnapshot, events]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/intelligence/analyze", {
        method: "POST",
        headers,
        body: JSON.stringify({
          compartment,
          taskType,
          title: `Synthèse OSINT/SIG (${activePoint?.name || "Global"})`,
          targetLanguage,
          inputText: `${prompt}\n\nDONNÉES RÉELLES CHARGÉES :\n${liveContextSummary}`,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setError(`HTTP ${res.status} — ${json?.error || "Moteur IA indisponible."}`);
        return;
      }
      setOutput({
        text: json.report.output,
        provider: json.report.providerUsed,
        createdAt: json.report.createdAt,
      });
    } catch (err: any) {
      setError(err?.message || "Erreur réseau Analyse IA.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-[#FCD116]" />
            Assistant OSINT / SIG / Cyber alimenté par vos données temps réel
          </h3>
          <span className="text-[11px] font-mono text-stone-400">
            Clés IA serveur uniquement (GEMINI / OPENAI)
          </span>
        </div>

        <div className="text-xs text-stone-400">
          Contexte réel prêt :{" "}
          <strong className="text-white">{activePoint ? activePoint.name : "Aucun lieu"}</strong> ·{" "}
          {events.length} événement(s) USGS/GDACS ·{" "}
          {shieldSnapshot ? `${shieldSnapshot.cisaTotal} CVE CISA` : "CISA non chargé"} ·{" "}
          {watchSnapshot?.weather ? `Météo ${watchSnapshot.weather.temperatureC}°C` : "Météo non chargée"}
        </div>

        {!actor?.hasAccess ? (
          <div className="rounded-lg border border-amber-800/70 bg-amber-950/30 p-4 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
            <span>
              Authentification et habilitation BDI requises pour exécuter le routeur IA serveur (bascule automatique
              Gemini / OpenAI sans exposer aucune clé côté client).
            </span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] px-4 rounded-lg bg-[#FCD116] text-stone-950 font-bold whitespace-nowrap cursor-pointer"
            >
              Se connecter
            </button>
          </div>
        ) : (
          <form onSubmit={handleAnalyze} className="space-y-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as any)}
                className="min-h-[42px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-white"
              >
                <option value="synthese">Synthèse de situation</option>
                <option value="verification_sources">Vérification d'assertions</option>
                <option value="classification">Classification risques</option>
                <option value="traduction">Traduction multilingue</option>
              </select>
              {taskType === "traduction" && (
                <select
                  value={targetLanguage}
                  onChange={(e) => setTargetLanguage(e.target.value)}
                  className="min-h-[42px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-white"
                >
                  <option value="Français">Français</option>
                  <option value="Mooré">Mooré</option>
                  <option value="Dioula">Dioula</option>
                  <option value="Fulfuldé">Fulfuldé</option>
                  <option value="Anglais">Anglais</option>
                </select>
              )}
            </div>

            <textarea
              rows={3}
              required
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full rounded-lg bg-stone-900 border border-stone-700 p-3 text-xs text-white"
            />

            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] px-4 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {loading ? "Analyse serveur en cours..." : "Lancer l'analyse IA réelle"}
            </button>
          </form>
        )}

        {error && (
          <div className="text-xs text-red-300 bg-red-950/50 border border-red-900 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        {output && (
          <div className="space-y-2 border-t border-stone-800 pt-3 text-xs">
            <div className="text-stone-400 font-mono">
              Fournisseur réel : <strong className="text-[#FCD116]">{output.provider}</strong> ·{" "}
              {new Date(output.createdAt).toLocaleString("fr-FR")}
            </div>
            <div className="whitespace-pre-wrap text-stone-100 leading-relaxed bg-stone-900/70 rounded-lg p-3 border border-stone-800">
              {output.text}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 5. BDI CONNECT — E2EE Web Crypto API (ECDH P-256 + AES-GCM 256, clé privée IndexedDB)
// ============================================================================

interface BdiConnectE2eePanelProps {
  actor: BdiSessionActor | null;
  compartment: BdiCompartment;
  getHeaders: () => Promise<Record<string, string>>;
  onOpenAuth: () => void;
}

export const BdiConnectE2eePanel: React.FC<BdiConnectE2eePanelProps> = ({
  actor,
  compartment,
  getHeaders,
  onOpenAuth,
}) => {
  const isSecure = typeof window !== "undefined" && window.isSecureContext && Boolean(window.crypto?.subtle);
  const [keyPair, setKeyPair] = useState<CryptoKeyPair | null>(null);
  const [keyInfo, setKeyInfo] = useState<BdiE2eeKeyInfo | null>(null);
  const [keyError, setKeyError] = useState("");
  const [copiedFp, setCopiedFp] = useState(false);

  const [peerJwkInput, setPeerJwkInput] = useState("");
  const [peerFingerprint, setPeerFingerprint] = useState("");
  const [messageText, setMessageText] = useState("");
  const [channel, setChannel] = useState("coordination-e2ee");
  const [envelopes, setEnvelopes] = useState<BdiE2eeEnvelope[]>([]);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, string>>({});
  const [selfTestResult, setSelfTestResult] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const initKeys = async (rotate = false) => {
    if (!isSecure) return;
    setKeyError("");
    try {
      const { keyPair: kp, info } = await getOrCreateLocalKeyPair(rotate);
      setKeyPair(kp);
      setKeyInfo(info);
      setPeerJwkInput((prev) => prev || JSON.stringify(info.publicKeyJwk));
      if (rotate) {
        setStatusMsg("Rotation ECDH P-256 effectuée : nouvelle clé privée non extractible stockée dans IndexedDB.");
      }
    } catch (err: any) {
      setKeyError(err?.message || "Impossible d'initialiser Web Crypto API.");
    }
  };

  useEffect(() => {
    void initKeys(false);
  }, []);

  useEffect(() => {
    if (!peerJwkInput.trim() || !isSecure) {
      setPeerFingerprint("");
      return;
    }
    try {
      const parsed = JSON.parse(peerJwkInput);
      void computePublicKeyFingerprint(parsed).then(setPeerFingerprint).catch(() => setPeerFingerprint(""));
    } catch {
      setPeerFingerprint("");
    }
  }, [peerJwkInput]);

  const loadEnvelopes = async () => {
    if (!actor?.hasAccess) return;
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/connect/e2ee?compartment=${compartment}`, { headers });
      const json = await res.json();
      if (res.ok && json.success) {
        setEnvelopes(json.messages || []);
      }
    } catch {
      // Ignore silent load error
    }
  };

  useEffect(() => {
    void loadEnvelopes();
  }, [actor?.hasAccess, compartment]);

  const handleSelfTest = async () => {
    if (!keyPair || !keyInfo) return;
    setSelfTestResult("");
    try {
      const probe = `Vérification E2EE réelle ${new Date().toISOString()}`;
      const enc = await encryptE2eeMessage(probe, keyPair.privateKey, keyInfo.publicKeyJwk);
      const dec = await decryptE2eeMessage(enc.ivBase64, enc.ciphertextBase64, keyPair.privateKey, keyInfo.publicKeyJwk);
      setSelfTestResult(
        dec === probe
          ? `Succès E2EE ECDH-P256 + AES-GCM-256 (${enc.ciphertextBase64.length} car. chiffrés vérifiés).`
          : "Échec vérification d'intégrité."
      );
    } catch (err: any) {
      setSelfTestResult(`Erreur Web Crypto : ${err?.message}`);
    }
  };

  const handleSendE2ee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyPair || !keyInfo || !actor?.hasAccess) return;
    setErrorMsg("");
    setStatusMsg("");
    try {
      const recipientJwk = JSON.parse(peerJwkInput) as JsonWebKey;
      const enc = await encryptE2eeMessage(messageText, keyPair.privateKey, recipientJwk);
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/connect/e2ee", {
        method: "POST",
        headers,
        body: JSON.stringify({
          compartment,
          channel,
          senderPublicKeyJwk: keyInfo.publicKeyJwk,
          recipientPublicKeyJwk: recipientJwk,
          senderFingerprint: keyInfo.fingerprintSha256,
          ivBase64: enc.ivBase64,
          ciphertextBase64: enc.ciphertextBase64,
          priority: "NORMALE",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json?.error || `HTTP ${res.status}`);
        return;
      }
      setMessageText("");
      setStatusMsg("Enveloppe chiffrée de bout en bout envoyée (aucun texte en clair transmis au serveur).");
      await loadEnvelopes();
    } catch (err: any) {
      setErrorMsg(err?.message || "Erreur chiffrement / envoi E2EE.");
    }
  };

  const handleDecryptEnvelope = async (env: BdiE2eeEnvelope) => {
    if (!keyPair) return;
    try {
      const peerKey =
        env.senderFingerprint === keyInfo?.fingerprintSha256 && env.recipientPublicKeyJwk
          ? env.recipientPublicKeyJwk
          : env.senderPublicKeyJwk;
      const plain = await decryptE2eeMessage(env.ivBase64, env.ciphertextBase64, keyPair.privateKey, peerKey);
      setDecryptedMap((prev) => ({ ...prev, [env.id]: plain }));
    } catch {
      setDecryptedMap((prev) => ({
        ...prev,
        [env.id]: "[Déchiffrement impossible : clé privée différente du destinataire]",
      }));
    }
  };

  return (
    <div className="space-y-4">
      {!isSecure && (
        <div
          role="alert"
          className="rounded-xl border border-red-700 bg-red-950/70 p-4 text-xs text-red-100 font-semibold"
        >
          Contexte non sécurisé détecté (HTTP). La messagerie chiffrée de bout en bout Web Crypto API (ECDH /
          AES-GCM-256) est strictement bloquée hors HTTPS.
        </div>
      )}

      {/* Gestion locale des clés ECDH P-256 */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-[#FCD116]" />
            Trousseau local E2EE (ECDH P-256 + AES-GCM 256 bits)
          </h3>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!isSecure || !keyPair}
              onClick={handleSelfTest}
              className="min-h-[36px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-xs font-semibold text-stone-200 cursor-pointer disabled:opacity-40"
            >
              Tester chiffrement local
            </button>
            <button
              type="button"
              disabled={!isSecure}
              onClick={() => initKeys(true)}
              className="min-h-[36px] px-3 rounded-lg border border-[#FCD116]/60 text-[#FCD116] text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Rotation de clé
            </button>
          </div>
        </div>

        {keyError && <div className="text-xs text-red-300">{keyError}</div>}

        {keyInfo && (
          <div className="space-y-2 text-xs">
            <div className="text-stone-400">
              Empreinte SHA-256 de votre clé publique (à vérifier avec votre correspondant) :
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <code className="flex-1 min-w-0 break-all px-3 py-2 rounded-lg bg-stone-900 border border-stone-800 text-[#FCD116] font-mono text-[11px]">
                {keyInfo.fingerprintSha256}
              </code>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(JSON.stringify(keyInfo.publicKeyJwk));
                  setCopiedFp(true);
                  setTimeout(() => setCopiedFp(false), 2000);
                }}
                className="min-h-[38px] px-3 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 font-semibold flex items-center gap-1 cursor-pointer shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedFp ? "JWK copié" : "Copier clé publique JWK"}
              </button>
            </div>
            <div className="text-[11px] text-stone-500">
              Clé privée stockée non extractible dans IndexedDB sur cet appareil · Jamais transmise au serveur.
            </div>
          </div>
        )}

        {selfTestResult && (
          <div className="text-xs text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {selfTestResult}
          </div>
        )}
      </div>

      {/* Envoi d'enveloppe E2EE vers le serveur (ciphertext uniquement) */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#FCD116]" />
          Envoi d'enveloppe chiffrée de bout en bout
        </h3>

        {!actor?.hasAccess ? (
          <div className="rounded-lg border border-amber-800/70 bg-amber-950/30 p-4 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
            <span>
              Connectez-vous pour transmettre et lire les enveloppes chiffrées partagées sur le canal serveur BDI.
            </span>
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] px-4 rounded-lg bg-[#FCD116] text-stone-950 font-bold cursor-pointer"
            >
              Se connecter
            </button>
          </div>
        ) : (
          <form onSubmit={handleSendE2ee} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={channel}
                onChange={(e) => setChannel(e.target.value)}
                placeholder="Canal E2EE"
                className="min-h-[42px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-white"
              />
              <div className="min-h-[42px] rounded-lg bg-stone-900 border border-stone-800 px-3 flex items-center font-mono text-[11px] text-stone-400 truncate">
                Destinataire : {peerFingerprint ? peerFingerprint.slice(0, 29) + "…" : "JWK invalide"}
              </div>
            </div>
            <textarea
              rows={2}
              value={peerJwkInput}
              onChange={(e) => setPeerJwkInput(e.target.value)}
              placeholder="Clé publique JWK du destinataire (par défaut la vôtre pour test de bout en bout)"
              className="w-full rounded-lg bg-stone-900 border border-stone-700 p-2.5 font-mono text-[11px] text-stone-200"
            />
            <textarea
              rows={3}
              required
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Message chiffré dans votre navigateur avant envoi..."
              className="w-full rounded-lg bg-stone-900 border border-stone-700 p-3 text-white"
            />
            <button
              type="submit"
              disabled={!isSecure || !keyPair}
              className="min-h-[44px] px-4 rounded-lg bg-[#FCD116] text-stone-950 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              Chiffrer (AES-GCM 256) et envoyer
            </button>
          </form>
        )}

        {statusMsg && <div className="text-xs text-emerald-300">{statusMsg}</div>}
        {errorMsg && <div className="text-xs text-red-300">{errorMsg}</div>}

        {actor?.hasAccess && envelopes.length > 0 && (
          <div className="divide-y divide-stone-900 border-t border-stone-800 pt-2">
            {envelopes.map((env) => (
              <div key={env.id} className="py-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-stone-300">
                    #{env.channel} · {env.senderEmail} · {new Date(env.createdAt).toLocaleString("fr-FR")}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDecryptEnvelope(env)}
                    className="min-h-[32px] px-2.5 rounded-lg border border-[#FCD116]/60 text-[#FCD116] font-semibold cursor-pointer"
                  >
                    Déchiffrer localement
                  </button>
                </div>
                <div className="font-mono text-[11px] text-stone-500 truncate">
                  {env.algorithm} · empreinte {env.senderFingerprint} · chiffré : {env.ciphertextBase64.slice(0, 48)}…
                </div>
                {decryptedMap[env.id] && (
                  <div className="p-2.5 rounded-lg bg-stone-900 border border-emerald-900/70 text-emerald-200 whitespace-pre-wrap">
                    {decryptedMap[env.id]}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="text-[11px] text-stone-500 px-1">
        Cryptographie native navigateur : Web Crypto API (ECDH P-256 + AES-GCM 256 bits) · Stockage serveur local chiffré (Supabase non raccordé)
      </div>
    </div>
  );
};

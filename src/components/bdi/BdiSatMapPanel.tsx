import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AttributionControl,
  GeoJSONSource,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
} from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  AlertTriangle,
  BrainCircuit,
  Copy,
  Crosshair,
  Download,
  Layers,
  MapPin,
  Navigation,
  RefreshCw,
  Satellite,
  Search,
  Thermometer,
  Wind,
} from "lucide-react";
import {
  ActiveGeoPoint,
  bdiProxyUrl,
  buildPointGeoJson,
  formatDD,
  formatDMS,
  formatFrenchDateFromIso,
  getActivePointSourceLabel,
  getUtcDaysAgoIsoDate,
  haversineDistanceKm,
  weatherCodeToLabel,
} from "../../utils/bdiGeo";
import {
  BURKINA_17_REGIONS,
  OUAGADOUGOU_REF,
  getWorldCountriesFr,
  isBurkinaOrNearRegion,
} from "../../utils/bdiGeoData";
import { LeafletFallbackMap } from "./LeafletFallbackMap";

// Configuration explicite du Web Worker MapLibre GL JS (v6+) pour Vite
try {
  if (typeof workerUrl === "string" && workerUrl.length > 0) {
    setWorkerUrl(workerUrl);
  }
} catch {
  // Le repli Leaflet prendra le relais si le Worker est bloqué
}

export interface GeoEventFeature {
  id: string;
  source: "USGS" | "GDACS";
  title: string;
  lat: number;
  lon: number;
  magnitudeOrLevel: string;
  eventType: string;
  timeUtc: string;
  url?: string;
  alertLevel?: string;
}

interface BdiSatMapPanelProps {
  activePoint: ActiveGeoPoint | null;
  onChangeActivePoint: (point: ActiveGeoPoint) => void;
  events: GeoEventFeature[];
  focusEvent: GeoEventFeature | null;
  onClearFocusEvent: () => void;
  userGpsPoint: ActiveGeoPoint | null;
  onUpdateUserGps: (point: ActiveGeoPoint | null) => void;
  onAnalyzeWithAi?: (placeContext: string) => void;
  onRefreshIncidents?: () => void;
  incidentsLoading?: boolean;
  onStatusChange?: (info: { ok: boolean; detail: string; status: number | null }) => void;
}

interface GeocodingResult {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  elevation?: number;
  timezone?: string;
  country?: string;
  country_code?: string;
  admin1?: string;
}

interface PlaceWeatherInfo {
  temperatureC: number | null;
  precipitationMm: number | null;
  windKmh: number | null;
  humidityPct: number | null;
  label: string;
  alertText: string | null;
  fetchedAtUtc: string;
}

const STYLE_URLS = {
  dark: "https://tiles.openfreemap.org/styles/dark",
  liberty: "https://tiles.openfreemap.org/styles/liberty",
};

function buildGibsTileUrl(dateOrDefault: string): string {
  return `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${dateOrDefault}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
}

function isWebGlSupported(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {
    return false;
  }
}

export const BdiSatMapPanel: React.FC<BdiSatMapPanelProps> = ({
  activePoint,
  onChangeActivePoint,
  events,
  focusEvent,
  onClearFocusEvent,
  userGpsPoint,
  onUpdateUserGps,
  onAnalyzeWithAi,
  onRefreshIncidents,
  incidentsLoading,
  onStatusChange,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const activeMarkerRef = useRef<Marker | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const [useLeafletFallback, setUseLeafletFallback] = useState<boolean>(() => !isWebGlSupported());
  const [fallbackReason, setFallbackReason] = useState<string>(() =>
    !isWebGlSupported() ? "Mode carte standard activé (WebGL non disponible sur cet appareil)." : ""
  );

  const [baseStyle, setBaseStyle] = useState<"dark" | "liberty">("dark");
  const [showBurkinaRegions, setShowBurkinaRegions] = useState<boolean>(true);
  const [showSatellite, setShowSatellite] = useState<boolean>(false);
  const [satDateParam, setSatDateParam] = useState<string>("default");
  const [satBadgeText, setSatBadgeText] = useState<string>("");
  const [satOpacity, setSatOpacity] = useState<number>(0.72);
  const [selectedRegionId, setSelectedRegionId] = useState<string>("kadiogo");

  const countries = useMemo(() => getWorldCountriesFr(), []);
  const [selectedCountryCode, setSelectedCountryCode] = useState<string>("BF");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<GeocodingResult[]>([]);
  const [searching, setSearching] = useState<boolean>(false);
  const [geoError, setGeoError] = useState<string>("");

  const [gpsWatching, setGpsWatching] = useState<boolean>(false);
  const [gpsLocatingOnce, setGpsLocatingOnce] = useState<boolean>(false);
  const [gpsHelp, setGpsHelp] = useState<string>("");
  const [copyFeedback, setCopyFeedback] = useState<string>("");
  const [mapReady, setMapReady] = useState<boolean>(false);
  const mapReadyRef = useRef<boolean>(false);

  const [radiusFilter, setRadiusFilter] = useState<"50" | "200" | "500" | "pays" | "monde">("500");
  const [placeWeather, setPlaceWeather] = useState<PlaceWeatherInfo | null>(null);
  const [placeWeatherLoading, setPlaceWeatherLoading] = useState<boolean>(false);

  const overlayStateRef = useRef({
    showSatellite,
    satDateParam,
    satOpacity,
    events,
    showBurkinaRegions,
  });
  overlayStateRef.current = { showSatellite, satDateParam, satOpacity, events, showBurkinaRegions };

  // Compteurs distincts : Burkina Faso & région proche vs Reste du Monde
  const incidentCounts = useMemo(() => {
    let burkinaNear = 0;
    let restOfWorld = 0;
    for (const ev of events) {
      if (isBurkinaOrNearRegion(ev.lat, ev.lon)) burkinaNear++;
      else restOfWorld++;
    }
    return { burkinaNear, restOfWorld };
  }, [events]);

  // Recherche géocodage Open-Meteo (langue française, monde entier, filtrable par pays)
  const geocodePlace = async (query: string, autoSelectFirst = false, countryCodeOverride?: string) => {
    const clean = query.trim();
    if (!clean) return;
    setSearching(true);
    setGeoError("");
    try {
      const cc = countryCodeOverride ?? selectedCountryCode;
      const ccParam = cc && cc !== "ALL" ? `&countryCode=${encodeURIComponent(cc)}` : "";
      const upstream = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
        clean
      )}&count=10&language=fr&format=json${ccParam}`;
      const res = await fetch(bdiProxyUrl(upstream));
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const msg = errJson?.error || `HTTP ${res.status} lors du géocodage Open-Meteo.`;
        setGeoError(msg);
        onStatusChange?.({ ok: false, detail: msg, status: res.status });
        return;
      }
      const json = (await res.json()) as { results?: GeocodingResult[] };
      const list = Array.isArray(json.results) ? json.results : [];
      setSearchResults(list);
      onStatusChange?.({
        ok: true,
        detail: `${list.length} lieu(x) résolu(s) via Open-Meteo Géocodage`,
        status: 200,
      });
      if (list.length === 0) {
        setGeoError(`Aucun lieu trouvé pour « ${clean} ». Essayez un nom plus simple ou choisissez « Tous les pays ».`);
        return;
      }
      if (autoSelectFirst) {
        const first = list[0];
        onChangeActivePoint({
          name: first.name,
          country: first.country,
          countryCode: first.country_code,
          admin1: first.admin1,
          timezone: first.timezone,
          altitudeM: typeof first.elevation === "number" ? first.elevation : null,
          lat: first.latitude,
          lon: first.longitude,
          source: "geocoding",
        });
        setSearchResults([]);
      }
    } catch (err: any) {
      const msg = err?.message || "Erreur réseau Open-Meteo Géocodage.";
      setGeoError(msg);
      onStatusChange?.({ ok: false, detail: msg, status: 0 });
    } finally {
      setSearching(false);
    }
  };

  // Centrage initial sur le Burkina Faso (Ouagadougou) via Open-Meteo Géocodage
  useEffect(() => {
    if (!activePoint) {
      void geocodePlace("Ouagadougou", true, "BF");
    }
  }, []);

  // Chargement météo temps réel du lieu actif pour la fiche de renseignements
  useEffect(() => {
    if (!activePoint) return;
    let cancelled = false;
    setPlaceWeatherLoading(true);
    const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${activePoint.lat}&longitude=${activePoint.lon}&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code&daily=precipitation_sum&timezone=auto&forecast_days=1`;
    fetch(bdiProxyUrl(wUrl))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j?.current) return;
        const temp = typeof j.current.temperature_2m === "number" ? j.current.temperature_2m : null;
        const wind = typeof j.current.wind_speed_10m === "number" ? j.current.wind_speed_10m : null;
        const rain =
          typeof j.daily?.precipitation_sum?.[0] === "number"
            ? j.daily.precipitation_sum[0]
            : typeof j.current.precipitation === "number"
            ? j.current.precipitation
            : null;
        const code = j.current.weather_code;
        let alertText: string | null = null;
        if (typeof code === "number" && code >= 95) alertText = "Vigilance orage signalée par Open-Meteo";
        else if (temp !== null && temp >= 41) alertText = "Forte chaleur dépassant 41 °C";
        else if (rain !== null && rain >= 25) alertText = "Fortes précipitations attendues (> 25 mm)";
        else if (wind !== null && wind >= 45) alertText = "Rafales de vent soutenues (> 45 km/h)";

        setPlaceWeather({
          temperatureC: temp,
          precipitationMm: rain,
          windKmh: wind,
          humidityPct: typeof j.current.relative_humidity_2m === "number" ? j.current.relative_humidity_2m : null,
          label: weatherCodeToLabel(code),
          alertText,
          fetchedAtUtc: new Date().toISOString(),
        });
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPlaceWeatherLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activePoint?.lat, activePoint?.lon]);

  // Sélection automatique de la date NASA GIBS disponible (J-1, J-2, J-3, puis par défaut)
  useEffect(() => {
    if (!showSatellite) return;
    let cancelled = false;
    const probeDates = async () => {
      for (const daysAgo of [1, 2, 3]) {
        const isoDate = getUtcDaysAgoIsoDate(daysAgo);
        try {
          const testUrl = buildGibsTileUrl(isoDate).replace("{z}/{y}/{x}", "3/3/3");
          const res = await fetch(bdiProxyUrl(testUrl));
          if (res.ok && !cancelled) {
            setSatDateParam(isoDate);
            setSatBadgeText(`Imagerie disponible au ${formatFrenchDateFromIso(isoDate)}`);
            return;
          }
        } catch {
          // Tester la date précédente
        }
      }
      if (!cancelled) {
        setSatDateParam("default");
        setSatBadgeText("Imagerie satellite : dernière passe disponible");
      }
    };
    void probeDates();
    return () => {
      cancelled = true;
    };
  }, [showSatellite]);

  // Application des couches sur MapLibre GL JS
  const applyOverlays = (map: MapLibreMap) => {
    try {
      const cur = overlayStateRef.current;

      if (map.getLayer("bdi-gibs-layer")) map.removeLayer("bdi-gibs-layer");
      if (map.getSource("bdi-gibs-source")) map.removeSource("bdi-gibs-source");

      if (cur.showSatellite) {
        map.addSource("bdi-gibs-source", {
          type: "raster",
          tiles: [buildGibsTileUrl(cur.satDateParam)],
          tileSize: 256,
          maxzoom: 9,
          attribution: "NASA GIBS (MODIS Terra)",
        });
        const firstSymbolLayer = map.getStyle().layers?.find((l) => l.type === "symbol")?.id;
        map.addLayer(
          {
            id: "bdi-gibs-layer",
            type: "raster",
            source: "bdi-gibs-source",
            paint: { "raster-opacity": cur.satOpacity },
          },
          firstSymbolLayer
        );
      }

      // Chefs-lieux des 17 régions officielles du Burkina Faso (2025)
      const regionsGeoJson = {
        type: "FeatureCollection" as const,
        features: cur.showBurkinaRegions
          ? BURKINA_17_REGIONS.map((r) => ({
              type: "Feature" as const,
              geometry: { type: "Point" as const, coordinates: [r.lng, r.lat] },
              properties: {
                id: r.id,
                name: r.name,
                formerName: r.formerName || "",
                capital: r.capital,
                isNew2025: Boolean(r.isNew2025),
                lat: r.lat,
                lng: r.lng,
              },
            }))
          : [],
      };

      const regSrc = map.getSource("bdi-bf-regions-source") as GeoJSONSource | undefined;
      if (regSrc) {
        regSrc.setData(regionsGeoJson);
      } else {
        map.addSource("bdi-bf-regions-source", { type: "geojson", data: regionsGeoJson });
        map.addLayer({
          id: "bdi-bf-regions-circle",
          type: "circle",
          source: "bdi-bf-regions-source",
          paint: {
            "circle-radius": ["case", ["get", "isNew2025"], 6.5, 5],
            "circle-color": ["case", ["get", "isNew2025"], "#009E49", "#d97706"],
            "circle-stroke-color": "#0c0a09",
            "circle-stroke-width": 1.5,
            "circle-opacity": 0.92,
          },
        });
        map.on("click", "bdi-bf-regions-circle", (e) => {
          const feat = e.features?.[0];
          if (!feat) return;
          const p = feat.properties || {};
          const geom = feat.geometry as { type: string; coordinates: [number, number] };
          const box = document.createElement("div");
          box.style.color = "#0f172a";
          box.style.fontSize = "12px";
          box.style.lineHeight = "1.4";
          const title = document.createElement("strong");
          title.textContent = `${String(p.name)} — ${String(p.capital)}`;
          box.appendChild(title);
          if (p.formerName) {
            const sub = document.createElement("div");
            sub.style.color = "#475569";
            sub.textContent = `(${String(p.formerName)})`;
            box.appendChild(sub);
          }
          const c = document.createElement("div");
          c.style.fontFamily = "monospace";
          c.style.fontSize = "11px";
          c.textContent = formatDD(Number(p.lat), Number(p.lng));
          box.appendChild(c);
          new Popup({ closeButton: true }).setLngLat(geom.coordinates).setDOMContent(box).addTo(map);
        });
      }

      // Événements / Incidents USGS & GDACS
      const geoJsonFeatures = {
        type: "FeatureCollection" as const,
        features: cur.events.map((ev) => ({
          type: "Feature" as const,
          geometry: { type: "Point" as const, coordinates: [ev.lon, ev.lat] },
          properties: {
            id: ev.id,
            source: ev.source,
            title: ev.title,
            magnitudeOrLevel: ev.magnitudeOrLevel,
            eventType: ev.eventType,
            timeUtc: ev.timeUtc,
            url: ev.url || "",
            alertLevel: ev.alertLevel || "",
            lat: ev.lat,
            lon: ev.lon,
          },
        })),
      };

      const existing = map.getSource("bdi-events-source") as GeoJSONSource | undefined;
      if (existing) {
        existing.setData(geoJsonFeatures);
      } else {
        map.addSource("bdi-events-source", { type: "geojson", data: geoJsonFeatures });
        map.addLayer({
          id: "bdi-events-circle",
          type: "circle",
          source: "bdi-events-source",
          paint: {
            "circle-radius": [
              "case",
              ["==", ["get", "alertLevel"], "red"],
              9,
              ["==", ["get", "alertLevel"], "orange"],
              7,
              6,
            ],
            "circle-color": [
              "case",
              ["==", ["get", "source"], "GDACS"],
              ["match", ["get", "alertLevel"], "red", "#ef4444", "orange", "#f59e0b", "#22c55e"],
              "#FCD116",
            ],
            "circle-stroke-color": "#0c0a09",
            "circle-stroke-width": 1.5,
            "circle-opacity": 0.92,
          },
        });

        map.on("click", "bdi-events-circle", (e) => {
          const feat = e.features?.[0];
          if (!feat) return;
          const p = feat.properties || {};
          const geom = feat.geometry as { type: string; coordinates: [number, number] };
          const container = document.createElement("div");
          container.style.color = "#0f172a";
          container.style.fontSize = "12px";
          container.style.maxWidth = "230px";
          container.style.lineHeight = "1.4";

          const titleEl = document.createElement("div");
          titleEl.style.fontWeight = "700";
          titleEl.textContent = String(p.title || "Incident");
          container.appendChild(titleEl);

          const metaEl = document.createElement("div");
          metaEl.style.marginTop = "4px";
          metaEl.style.color = "#334155";
          metaEl.textContent = `${String(p.source || "")} · ${String(p.magnitudeOrLevel || "")} · ${String(
            p.eventType || ""
          )}`;
          container.appendChild(metaEl);

          const coordEl = document.createElement("div");
          coordEl.style.marginTop = "4px";
          coordEl.style.fontFamily = "monospace";
          coordEl.style.fontSize = "11px";
          coordEl.textContent = formatDD(Number(p.lat ?? geom.coordinates[1]), Number(p.lon ?? geom.coordinates[0]));
          container.appendChild(coordEl);

          const timeEl = document.createElement("div");
          timeEl.style.marginTop = "2px";
          timeEl.style.color = "#64748b";
          timeEl.style.fontSize = "11px";
          timeEl.textContent = String(p.timeUtc || "");
          container.appendChild(timeEl);

          if (p.url && typeof p.url === "string" && /^https:\/\//.test(p.url)) {
            const link = document.createElement("a");
            link.href = p.url;
            link.target = "_blank";
            link.rel = "noopener noreferrer";
            link.textContent = "Ouvrir la fiche officielle →";
            link.style.display = "inline-block";
            link.style.marginTop = "6px";
            link.style.color = "#047857";
            link.style.fontWeight = "600";
            container.appendChild(link);
          }

          new Popup({ closeButton: true, closeOnClick: true })
            .setLngLat(geom.coordinates)
            .setDOMContent(container)
            .addTo(map);
        });

        map.on("mouseenter", "bdi-events-circle", () => {
          map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "bdi-events-circle", () => {
          map.getCanvas().style.cursor = "";
        });
      }
    } catch {
      // Ne jamais faire planter la carte si une couche optionnelle échoue
    }
  };

  // Initialisation MapLibre GL JS avec bascule automatique vers Leaflet si Worker/WebGL échoue
  useEffect(() => {
    if (useLeafletFallback) return;
    if (!mapContainerRef.current || mapRef.current) return;

    const loadGuardTimer = setTimeout(() => {
      if (!mapReadyRef.current) {
        setFallbackReason("Bascule automatique vers la carte raster standard (délai de rendu WebGL dépassé).");
        setUseLeafletFallback(true);
      }
    }, 6500);

    try {
      const map = new MapLibreMap({
        container: mapContainerRef.current,
        style: STYLE_URLS[baseStyle],
        center: [activePoint?.lon ?? OUAGADOUGOU_REF.lon, activePoint?.lat ?? OUAGADOUGOU_REF.lat],
        zoom: 6,
        attributionControl: false,
      });

      map.addControl(new NavigationControl({ showCompass: true }), "top-right");
      map.addControl(new ScaleControl({ maxWidth: 140, unit: "metric" }), "bottom-left");
      map.addControl(
        new AttributionControl({
          compact: true,
          customAttribution: "OpenFreeMap · OpenMapTiles · © OpenStreetMap · NASA GIBS · USGS · GDACS",
        }),
        "bottom-right"
      );

      map.on("load", () => {
        clearTimeout(loadGuardTimer);
        mapReadyRef.current = true;
        setMapReady(true);
        applyOverlays(map);
      });

      map.on("error", (ev: { error?: { message?: string } }) => {
        const msg = String(ev?.error?.message || "");
        if (/worker|webgl|context lost|failed to load/i.test(msg)) {
          clearTimeout(loadGuardTimer);
          setFallbackReason("Mode carte raster standard activé automatiquement (Worker vectoriel bloqué).");
          setUseLeafletFallback(true);
        }
      });

      mapRef.current = map;
    } catch {
      clearTimeout(loadGuardTimer);
      setFallbackReason("Mode carte raster standard activé automatiquement.");
      setUseLeafletFallback(true);
    }

    return () => {
      clearTimeout(loadGuardTimer);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      mapRef.current?.remove();
      mapRef.current = null;
      activeMarkerRef.current = null;
    };
  }, [useLeafletFallback]);

  // Changement de fond de carte OpenFreeMap
  const isFirstStyleRef = useRef<boolean>(true);
  useEffect(() => {
    if (useLeafletFallback) return;
    if (isFirstStyleRef.current) {
      isFirstStyleRef.current = false;
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    mapReadyRef.current = false;
    setMapReady(false);
    map.setStyle(STYLE_URLS[baseStyle]);
    map.once("style.load", () => {
      mapReadyRef.current = true;
      setMapReady(true);
      applyOverlays(map);
    });
  }, [baseStyle, useLeafletFallback]);

  // Réapplication des couches quand NASA GIBS, régions ou incidents changent
  useEffect(() => {
    if (!useLeafletFallback && mapRef.current && mapReady) {
      applyOverlays(mapRef.current);
    }
  }, [showSatellite, satDateParam, satOpacity, events, showBurkinaRegions, mapReady, useLeafletFallback]);

  // Recentrer & marqueur sur le point actif (MapLibre)
  useEffect(() => {
    if (useLeafletFallback) return;
    const map = mapRef.current;
    if (!map || !activePoint) return;

    if (!activeMarkerRef.current) {
      activeMarkerRef.current = new Marker({ color: "#FCD116" })
        .setLngLat([activePoint.lon, activePoint.lat])
        .addTo(map);
    } else {
      activeMarkerRef.current.setLngLat([activePoint.lon, activePoint.lat]);
    }

    map.flyTo({
      center: [activePoint.lon, activePoint.lat],
      zoom: activePoint.source === "gps" ? 12 : activePoint.source === "region" ? 7 : 6.5,
      essential: true,
    });
  }, [activePoint?.lat, activePoint?.lon, activePoint?.source, useLeafletFallback]);

  // Focus événement depuis « Alertes & Incidents »
  useEffect(() => {
    if (!focusEvent) return;
    onChangeActivePoint({
      name: focusEvent.title,
      lat: focusEvent.lat,
      lon: focusEvent.lon,
      source: "event",
    });
    onClearFocusEvent();
  }, [focusEvent]);

  // Vérification permission géolocalisation
  const checkGeoPermissionHint = async (): Promise<boolean> => {
    if (!window.isSecureContext) {
      setGpsHelp("La localisation nécessite une connexion HTTPS sécurisée. Sélectionnez votre localité manuellement ci-dessus.");
      return false;
    }
    if (!("geolocation" in navigator)) {
      setGpsHelp("Ce navigateur ne prend pas en charge la géolocalisation. Sélectionnez votre localité manuellement ci-dessus.");
      return false;
    }
    try {
      if (navigator.permissions?.query) {
        const status = await navigator.permissions.query({ name: "geolocation" as PermissionName });
        if (status.state === "denied") {
          setGpsHelp("Autorisez la localisation dans votre navigateur ou sélectionnez votre localité manuellement ci-dessus.");
          return false;
        }
      }
    } catch {
      // Certaines webviews ne supportent pas permissions.query
    }
    return true;
  };

  const applyGpsCoords = (pos: GeolocationPosition) => {
    const pt: ActiveGeoPoint = {
      name: "Ma position actuelle (GPS)",
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      source: "gps",
      accuracyM: pos.coords.accuracy,
      altitudeM: pos.coords.altitude,
      headingDeg: pos.coords.heading,
      speedMs: pos.coords.speed,
    };
    onUpdateUserGps(pt);
    onChangeActivePoint(pt);
    setGpsHelp("");
  };

  const handleGeoError = (err: GeolocationPositionError) => {
    setGpsWatching(false);
    setGpsLocatingOnce(false);
    setGpsHelp(
      err.code === 1
        ? "Autorisez la localisation dans votre navigateur ou sélectionnez votre localité manuellement ci-dessus."
        : err.code === 2
        ? "Position GPS indisponible sur cet appareil. Sélectionnez votre localité manuellement ci-dessus."
        : "Délai d'acquisition GPS dépassé. Vérifiez le signal ou sélectionnez votre localité manuellement ci-dessus."
    );
  };

  const handleLocateOnce = async () => {
    setGpsHelp("");
    const ok = await checkGeoPermissionHint();
    if (!ok) return;
    setGpsLocatingOnce(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLocatingOnce(false);
        applyGpsCoords(pos);
      },
      handleGeoError,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 5000 }
    );
  };

  const handleToggleLiveWatch = async () => {
    setGpsHelp("");
    if (gpsWatching && watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
      setGpsWatching(false);
      return;
    }
    const ok = await checkGeoPermissionHint();
    if (!ok) return;
    setGpsWatching(true);
    watchIdRef.current = navigator.geolocation.watchPosition(applyGpsCoords, handleGeoError, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 4000,
    });
  };

  const handleCenterOuagadougou = () => {
    setSelectedCountryCode("BF");
    setSelectedRegionId("kadiogo");
    onChangeActivePoint({
      name: "Ouagadougou",
      country: "Burkina Faso",
      countryCode: "BF",
      admin1: "Kadiogo (ex-Centre)",
      timezone: "Africa/Ouagadougou",
      lat: OUAGADOUGOU_REF.lat,
      lon: OUAGADOUGOU_REF.lon,
      source: "region",
    });
  };

  const handleSelectRegion = (regionId: string) => {
    const reg = BURKINA_17_REGIONS.find((r) => r.id === regionId);
    if (!reg) return;
    setSelectedRegionId(reg.id);
    setSelectedCountryCode("BF");
    onChangeActivePoint({
      name: `${reg.capital} (${reg.name})`,
      country: "Burkina Faso",
      countryCode: "BF",
      admin1: `${reg.name}${reg.formerName ? ` (${reg.formerName})` : ""}`,
      timezone: "Africa/Ouagadougou",
      lat: reg.lat,
      lon: reg.lng,
      source: "region",
    });
  };

  // Incidents filtrés par rayon autour du point actif
  const nearbyEvents = useMemo(() => {
    if (!activePoint) return [];
    return events
      .map((ev) => ({
        ...ev,
        distKm: haversineDistanceKm(activePoint.lat, activePoint.lon, ev.lat, ev.lon),
      }))
      .filter((ev) => {
        if (radiusFilter === "monde") return true;
        if (radiusFilter === "pays") return isBurkinaOrNearRegion(ev.lat, ev.lon);
        return ev.distKm <= Number(radiusFilter);
      })
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, 12);
  }, [events, activePoint, radiusFilter]);

  const distanceToOuagaKm = activePoint
    ? haversineDistanceKm(activePoint.lat, activePoint.lon, OUAGADOUGOU_REF.lat, OUAGADOUGOU_REF.lon)
    : null;
  const distanceToGpsKm =
    activePoint && userGpsPoint
      ? haversineDistanceKm(activePoint.lat, activePoint.lon, userGpsPoint.lat, userGpsPoint.lon)
      : null;

  const handleCopyCoords = async () => {
    if (!activePoint) return;
    const text = `${activePoint.name} | DD : ${formatDD(activePoint.lat, activePoint.lon)} | DMS : ${formatDMS(
      activePoint.lat,
      activePoint.lon
    )}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback("Coordonnées copiées");
      setTimeout(() => setCopyFeedback(""), 2200);
    } catch {
      setCopyFeedback("Copie bloquée par le navigateur");
    }
  };

  const handleExportGeoJson = () => {
    if (!activePoint) return;
    const blob = new Blob([buildPointGeoJson(activePoint)], { type: "application/geo+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bdi_lieu_${activePoint.name.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.geojson`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Sélecteur hiérarchique : Pays -> 17 Régions Burkina Faso -> Recherche mondiale */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          {/* Pays (monde entier en français, Burkina Faso en premier) */}
          <label className="md:col-span-3 space-y-1 text-xs">
            <span className="text-stone-300 font-semibold">Pays</span>
            <select
              value={selectedCountryCode}
              onChange={(e) => {
                const code = e.target.value;
                setSelectedCountryCode(code);
                const label = countries.find((c) => c.code === code)?.name;
                if (code === "BF") handleCenterOuagadougou();
                else if (code !== "ALL" && label) {
                  void geocodePlace(label, true, code);
                }
              }}
              className="w-full min-h-[42px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-xs text-white focus:outline-none focus:border-[#FCD116]"
            >
              <option value="ALL">Tous les pays (Monde)</option>
              <optgroup label="Burkina Faso & Afrique de l'Ouest / AES">
                {countries
                  .filter((c) => c.group === "prioritaire")
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="Autres pays (A–Z)">
                {countries
                  .filter((c) => c.group === "monde")
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
              </optgroup>
            </select>
          </label>

          {/* 17 régions officielles du Burkina Faso (2025) */}
          <label className="md:col-span-4 space-y-1 text-xs">
            <span className="text-stone-300 font-semibold">17 régions du Burkina Faso (2025)</span>
            <select
              value={selectedRegionId}
              onChange={(e) => handleSelectRegion(e.target.value)}
              className="w-full min-h-[42px] rounded-lg bg-stone-900 border border-stone-700 px-3 text-xs text-white focus:outline-none focus:border-[#FCD116]"
            >
              {BURKINA_17_REGIONS.map((r, idx) => (
                <option key={r.id} value={r.id}>
                  {idx + 1}. {r.name} — {r.capital} {r.formerName ? `(${r.formerName})` : ""}
                </option>
              ))}
            </select>
          </label>

          {/* Recherche ville / village / quartier / aéroport / lieu */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void geocodePlace(searchQuery, false);
            }}
            className="md:col-span-5 flex flex-col justify-end gap-1"
          >
            <span className="text-xs text-stone-300 font-semibold">
              Ville, village ou lieu existant
            </span>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Ex. Bobo-Dioulasso, Bamako, Aéroport Ouaga..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-lg bg-stone-900 border border-stone-700 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-[#FCD116]"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="min-h-[42px] px-4 rounded-lg bg-[#FCD116] hover:bg-amber-400 text-stone-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {searching ? "Recherche..." : "Chercher"}
              </button>
            </div>
          </form>
        </div>

        {/* Résultats d'autocomplétion */}
        {searchResults.length > 0 && (
          <div className="rounded-lg border border-stone-700 bg-stone-900 divide-y divide-stone-800 max-h-48 overflow-y-auto">
            {searchResults.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  onChangeActivePoint({
                    name: r.name,
                    country: r.country,
                    countryCode: r.country_code,
                    admin1: r.admin1,
                    timezone: r.timezone,
                    altitudeM: typeof r.elevation === "number" ? r.elevation : null,
                    lat: r.latitude,
                    lon: r.longitude,
                    source: "geocoding",
                  });
                  if (r.country_code) setSelectedCountryCode(r.country_code);
                  setSearchResults([]);
                  setSearchQuery("");
                }}
                className="w-full min-h-[40px] px-3 py-2 text-left text-xs text-stone-200 hover:bg-stone-800 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span>
                  <strong className="text-white">{r.name}</strong>
                  {r.admin1 ? ` · ${r.admin1}` : ""}
                  {r.country ? ` · ${r.country}` : ""}
                </span>
                <span className="font-mono tabular-nums text-stone-400 shrink-0">
                  {formatDD(r.latitude, r.longitude)}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Boutons Localisation (ponctuelle + suivi continu) & Centrer sur Ouagadougou */}
        <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
          <button
            type="button"
            onClick={handleLocateOnce}
            disabled={gpsLocatingOnce}
            className="min-h-[38px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-stone-100 hover:border-[#FCD116] font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Crosshair className="w-3.5 h-3.5 text-[#FCD116]" />
            {gpsLocatingOnce ? "Localisation..." : "Ma position actuelle"}
          </button>

          <button
            type="button"
            onClick={handleToggleLiveWatch}
            className={`min-h-[38px] px-3 rounded-lg border font-semibold flex items-center gap-2 cursor-pointer ${
              gpsWatching
                ? "bg-emerald-950 border-emerald-500 text-emerald-200"
                : "bg-stone-900 border-stone-700 text-stone-100 hover:border-emerald-500"
            }`}
          >
            {gpsWatching && <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />}
            <Navigation className="w-3.5 h-3.5" />
            {gpsWatching ? "Suivi en direct actif (Arrêter)" : "Suivi en direct"}
          </button>

          <button
            type="button"
            onClick={handleCenterOuagadougou}
            className="min-h-[38px] px-3 rounded-lg border border-stone-700 bg-stone-900 text-stone-200 hover:border-[#FCD116] font-semibold cursor-pointer"
          >
            Centrer sur Ouagadougou
          </button>

          <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] font-mono tabular-nums text-stone-300">
            <span>
              Burkina Faso & région proche : <strong className="text-[#FCD116]">{incidentCounts.burkinaNear}</strong>
            </span>
            <span>
              Reste du monde : <strong className="text-white">{incidentCounts.restOfWorld}</strong>
            </span>
            {onRefreshIncidents && (
              <button
                type="button"
                onClick={onRefreshIncidents}
                disabled={incidentsLoading}
                className="min-h-[30px] px-2.5 rounded border border-stone-700 text-stone-200 hover:border-[#FCD116] flex items-center gap-1 cursor-pointer font-sans font-semibold"
              >
                <RefreshCw className={`w-3 h-3 ${incidentsLoading ? "animate-spin" : ""}`} />
                Actualiser flux
              </button>
            )}
          </div>
        </div>

        {(geoError || gpsHelp) && (
          <div className="space-y-1.5">
            {geoError && (
              <div className="text-xs text-red-200 bg-red-950/60 border border-red-900 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
                <span>{geoError}</span>
                <button
                  type="button"
                  onClick={() => geocodePlace(searchQuery || "Ouagadougou", !searchQuery)}
                  className="underline font-bold shrink-0 cursor-pointer"
                >
                  Réessayer
                </button>
              </div>
            )}
            {gpsHelp && (
              <div className="text-xs text-amber-100 bg-amber-950/50 border border-amber-800 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <span>{gpsHelp}</span>
                <button
                  type="button"
                  onClick={handleCenterOuagadougou}
                  className="underline font-bold shrink-0 cursor-pointer"
                >
                  Centrer sur Ouagadougou
                </button>
              </div>
            )}
          </div>
        )}

        {/* Contrôles fond de carte + Imagerie satellite NASA GIBS */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1 text-xs border-t border-stone-900">
          <div className="inline-flex items-center rounded-lg border border-stone-700 bg-stone-900 p-0.5">
            <button
              type="button"
              onClick={() => setBaseStyle("dark")}
              className={`min-h-[32px] px-3 rounded-md font-semibold cursor-pointer ${
                baseStyle === "dark" ? "bg-[#FCD116] text-stone-950" : "text-stone-300"
              }`}
            >
              Sombre (Carte)
            </button>
            <button
              type="button"
              onClick={() => setBaseStyle("liberty")}
              className={`min-h-[32px] px-3 rounded-md font-semibold cursor-pointer ${
                baseStyle === "liberty" ? "bg-[#FCD116] text-stone-950" : "text-stone-300"
              }`}
            >
              Clair (Standard)
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowBurkinaRegions((s) => !s)}
            className={`min-h-[34px] px-3 rounded-lg border font-semibold cursor-pointer ${
              showBurkinaRegions
                ? "bg-emerald-950/60 border-emerald-600 text-emerald-200"
                : "bg-stone-900 border-stone-700 text-stone-300"
            }`}
          >
            17 chefs-lieux BF
          </button>

          <button
            type="button"
            onClick={() => setShowSatellite((s) => !s)}
            className={`min-h-[34px] px-3 rounded-lg border font-semibold flex items-center gap-1.5 cursor-pointer ${
              showSatellite
                ? "bg-stone-800 border-[#FCD116] text-[#FCD116]"
                : "bg-stone-900 border-stone-700 text-stone-300"
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            Satellite NASA GIBS
          </button>

          {showSatellite && (
            <>
              <label className="flex items-center gap-1.5 text-stone-300">
                <Layers className="w-3.5 h-3.5" />
                <span>Opacité</span>
                <input
                  type="range"
                  min={0.2}
                  max={1}
                  step={0.05}
                  value={satOpacity}
                  onChange={(e) => setSatOpacity(Number(e.target.value))}
                  aria-label="Opacité de la couche satellite NASA GIBS"
                />
              </label>
              {satBadgeText && (
                <span className="text-[11px] text-emerald-300 font-medium">{satBadgeText}</span>
              )}
            </>
          )}

          {fallbackReason && (
            <span className="ml-auto text-[11px] text-stone-400">{fallbackReason}</span>
          )}
        </div>
      </div>

      {/* Carte interactive (MapLibre GL JS avec repli automatique vers Leaflet raster) */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 overflow-hidden relative">
        {useLeafletFallback ? (
          <LeafletFallbackMap
            activePoint={activePoint}
            baseStyle={baseStyle}
            showSatellite={showSatellite}
            satDateParam={satDateParam}
            satOpacity={satOpacity}
            events={events}
            showBurkinaRegions={showBurkinaRegions}
            onSelectRegion={handleSelectRegion}
          />
        ) : (
          <>
            <div ref={mapContainerRef} className="w-full h-[380px] sm:h-[460px]" />
            {!mapReady && (
              <div className="absolute inset-0 bg-stone-950/80 flex items-center justify-center text-xs text-stone-200 gap-2">
                <RefreshCw className="w-4 h-4 animate-spin text-[#FCD116]" />
                Chargement de la carte interactive...
              </div>
            )}
          </>
        )}
      </div>

      {/* Fiche de renseignements complète du lieu sélectionné */}
      <div className="rounded-xl border border-stone-800 bg-stone-950 p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
              <MapPin className="w-4 h-4 text-[#FCD116] shrink-0" />
              <span>{activePoint ? activePoint.name : "Chargement d'Ouagadougou..."}</span>
              {activePoint?.country && (
                <span className="text-xs font-normal text-stone-400">· {activePoint.country}</span>
              )}
              {activePoint && (
                <span className="text-xs font-normal text-stone-400">
                  · Source : {getActivePointSourceLabel(activePoint.source)}
                </span>
              )}
            </div>
            {activePoint && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-stone-200">
                <span>DD : {formatDD(activePoint.lat, activePoint.lon)}</span>
                <span>DMS : {formatDMS(activePoint.lat, activePoint.lon)}</span>
                {activePoint.admin1 && <span className="font-sans text-stone-300">Région : {activePoint.admin1}</span>}
                {typeof activePoint.altitudeM === "number" && (
                  <span>Altitude : {Math.round(activePoint.altitudeM)} m</span>
                )}
                {activePoint.timezone && <span>Fuseau : {activePoint.timezone}</span>}
                {typeof activePoint.accuracyM === "number" && (
                  <span>Précision : ±{Math.round(activePoint.accuracyM)} m</span>
                )}
              </div>
            )}
            {activePoint && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400 tabular-nums">
                {distanceToOuagaKm !== null && (
                  <span>Distance depuis Ouagadougou : {Math.round(distanceToOuagaKm)} km</span>
                )}
                {distanceToGpsKm !== null && (
                  <span className="text-emerald-300">
                    Distance depuis votre position GPS : {Math.round(distanceToGpsKm)} km
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!activePoint}
              onClick={handleCopyCoords}
              className="min-h-[38px] px-3 rounded-lg bg-stone-900 border border-stone-700 text-xs font-semibold text-stone-100 hover:border-[#FCD116] flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Copy className="w-3.5 h-3.5" />
              {copyFeedback || "Copier les coordonnées"}
            </button>
            <button
              type="button"
              disabled={!activePoint}
              onClick={handleExportGeoJson}
              className="min-h-[38px] px-3 rounded-lg bg-[#FCD116] text-stone-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Exporter en GeoJSON
            </button>
            {onAnalyzeWithAi && activePoint && (
              <button
                type="button"
                onClick={() =>
                  onAnalyzeWithAi(
                    `Analyse de situation pour le lieu : ${activePoint.name} (${activePoint.country || ""}, ${formatDD(
                      activePoint.lat,
                      activePoint.lon
                    )}). Météo : ${placeWeather ? `${placeWeather.temperatureC}°C, ${placeWeather.label}, vent ${placeWeather.windKmh} km/h` : "non chargée"}. Incidents dans le rayon (${radiusFilter}) : ${nearbyEvents.length}.`
                  )
                }
                className="min-h-[38px] px-3 rounded-lg border border-emerald-600 bg-emerald-950/50 text-emerald-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <BrainCircuit className="w-3.5 h-3.5" />
                Analyser ce lieu (IA)
              </button>
            )}
          </div>
        </div>

        {/* Météo temps réel du lieu (Open-Meteo) */}
        <div className="border-t border-stone-800 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-semibold text-stone-200 flex items-center gap-1.5">
              <Thermometer className="w-3.5 h-3.5 text-[#FCD116]" />
              Conditions météo en direct (Open-Meteo)
            </span>
            {placeWeatherLoading && <span className="text-[11px] text-stone-400">Actualisation...</span>}
          </div>
          {placeWeather && (
            <div className="space-y-2">
              {placeWeather.alertText && (
                <div className="text-xs text-amber-100 bg-amber-950/50 border border-amber-800 rounded-lg px-3 py-2 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FCD116] shrink-0" />
                  <span>{placeWeather.alertText}</span>
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-2.5">
                  <div className="text-stone-400">Température</div>
                  <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                    {placeWeather.temperatureC !== null ? `${placeWeather.temperatureC} °C` : "N/D"}
                  </div>
                  <div className="text-[11px] text-stone-400">{placeWeather.label}</div>
                </div>
                <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-2.5">
                  <div className="text-stone-400">Précipitations du jour</div>
                  <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                    {placeWeather.precipitationMm !== null ? `${placeWeather.precipitationMm} mm` : "N/D"}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-2.5">
                  <div className="text-stone-400 flex items-center gap-1">
                    <Wind className="w-3.5 h-3.5 text-[#FCD116]" /> Vent
                  </div>
                  <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                    {placeWeather.windKmh !== null ? `${placeWeather.windKmh} km/h` : "N/D"}
                  </div>
                </div>
                <div className="rounded-lg border border-stone-800 bg-stone-900/70 p-2.5">
                  <div className="text-stone-400">Humidité relative</div>
                  <div className="text-base font-bold font-mono tabular-nums text-white mt-0.5">
                    {placeWeather.humidityPct !== null ? `${placeWeather.humidityPct} %` : "N/D"}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Incidents actifs dans le rayon configurable */}
        <div className="border-t border-stone-800 pt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-stone-200">
              Incidents et alertes dans le rayon sélectionné ({nearbyEvents.length})
            </span>
            <select
              value={radiusFilter}
              onChange={(e) => setRadiusFilter(e.target.value as any)}
              className="min-h-[34px] rounded-lg bg-stone-900 border border-stone-700 px-2.5 text-xs text-white"
            >
              <option value="50">Rayon : 50 km</option>
              <option value="200">Rayon : 200 km</option>
              <option value="500">Rayon : 500 km</option>
              <option value="pays">Zone : Burkina Faso & région proche</option>
              <option value="monde">Zone : Monde entier</option>
            </select>
          </div>
          {nearbyEvents.length === 0 ? (
            <div className="text-xs text-stone-400 py-2">
              Aucun incident USGS / GDACS détecté dans ce périmètre pour le moment.
            </div>
          ) : (
            <div className="divide-y divide-stone-900 max-h-48 overflow-y-auto text-xs">
              {nearbyEvents.map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() =>
                    onChangeActivePoint({
                      name: ev.title,
                      lat: ev.lat,
                      lon: ev.lon,
                      source: "event",
                    })
                  }
                  className="w-full py-2 text-left flex flex-wrap items-center justify-between gap-2 hover:bg-stone-900/60 px-2 rounded cursor-pointer"
                >
                  <span className="text-stone-100 font-medium">{ev.title}</span>
                  <span className="font-mono text-[11px] tabular-nums text-stone-400">
                    {ev.source} · {Math.round(ev.distKm)} km · {ev.magnitudeOrLevel}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Légende + Attributions en français */}
      <div className="text-[11px] text-stone-400 flex flex-wrap items-center justify-between gap-2 px-1">
        <span>
          Repères : Vert = nouvelles régions 2025 (chefs-lieux officiels) · Ambre = autres chefs-lieux BF · Or = point actif / séisme USGS · Rouge/Orange/Vert = alerte GDACS.
        </span>
        <span>
          Sources : OpenFreeMap / © OpenStreetMap / © CARTO · NASA GIBS · Open-Meteo Géocodage (CC BY 4.0 / GeoNames) · USGS · GDACS
        </span>
      </div>
    </div>
  );
};

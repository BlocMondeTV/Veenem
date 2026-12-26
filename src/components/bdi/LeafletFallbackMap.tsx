import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { ActiveGeoPoint } from "../../utils/bdiGeo";
import { formatDD } from "../../utils/bdiGeo";
import { BURKINA_17_REGIONS } from "../../utils/bdiGeoData";
import type { GeoEventFeature } from "./BdiSatMapPanel";

interface LeafletFallbackMapProps {
  activePoint: ActiveGeoPoint | null;
  baseStyle: "dark" | "liberty";
  showSatellite: boolean;
  satDateParam: string;
  satOpacity: number;
  events: GeoEventFeature[];
  showBurkinaRegions: boolean;
  onSelectEvent?: (ev: GeoEventFeature) => void;
  onSelectRegion?: (regionId: string) => void;
}

export const LeafletFallbackMap: React.FC<LeafletFallbackMapProps> = ({
  activePoint,
  baseStyle,
  showSatellite,
  satDateParam,
  satOpacity,
  events,
  showBurkinaRegions,
  onSelectEvent,
  onSelectRegion,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const baseLayerRef = useRef<L.TileLayer | null>(null);
  const gibsLayerRef = useRef<L.TileLayer | null>(null);
  const regionsLayerRef = useRef<L.LayerGroup | null>(null);
  const eventsLayerRef = useRef<L.LayerGroup | null>(null);
  const activeMarkerRef = useRef<L.CircleMarker | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [activePoint?.lat ?? 12.3714, activePoint?.lon ?? -1.5197],
      zoom: activePoint ? 6 : 6,
      zoomControl: true,
      attributionControl: true,
    });

    L.control.scale({ metric: true, imperial: false, maxWidth: 140 }).addTo(map);

    regionsLayerRef.current = L.layerGroup().addTo(map);
    eventsLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      baseLayerRef.current = null;
      gibsLayerRef.current = null;
      regionsLayerRef.current = null;
      eventsLayerRef.current = null;
      activeMarkerRef.current = null;
    };
  }, []);

  // Fond de carte CartoDB sombre / clair (avec OpenStreetMap France en secours)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseLayerRef.current) {
      map.removeLayer(baseLayerRef.current);
      baseLayerRef.current = null;
    }

    const tileUrl =
      baseStyle === "dark"
        ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        : "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

    const layer = L.tileLayer(tileUrl, {
      maxZoom: 19,
      subdomains: "abcd",
      attribution: "© OpenStreetMap · © CARTO",
    });

    layer.on("tileerror", () => {
      // Si CartoDB échoue sur un réseau restrictif, bascule vers OpenStreetMap France
      if (mapRef.current && baseLayerRef.current === layer) {
        map.removeLayer(layer);
        const osmFr = L.tileLayer("https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png", {
          maxZoom: 19,
          attribution: "© OpenStreetMap France",
        }).addTo(map);
        osmFr.bringToBack();
        baseLayerRef.current = osmFr;
      }
    });

    layer.addTo(map);
    layer.bringToBack();
    baseLayerRef.current = layer;
  }, [baseStyle]);

  // Couche imagerie NASA GIBS
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (gibsLayerRef.current) {
      map.removeLayer(gibsLayerRef.current);
      gibsLayerRef.current = null;
    }

    if (showSatellite) {
      const gibsUrl = `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/MODIS_Terra_CorrectedReflectance_TrueColor/default/${satDateParam}/GoogleMapsCompatible_Level9/{z}/{y}/{x}.jpg`;
      gibsLayerRef.current = L.tileLayer(gibsUrl, {
        maxZoom: 9,
        opacity: satOpacity,
        attribution: "NASA GIBS (MODIS Terra)",
      }).addTo(map);
    }
  }, [showSatellite, satDateParam, satOpacity]);

  // Marqueurs des 17 chefs-lieux du Burkina Faso
  useEffect(() => {
    const group = regionsLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showBurkinaRegions) return;

    for (const reg of BURKINA_17_REGIONS) {
      const marker = L.circleMarker([reg.lat, reg.lng], {
        radius: reg.isNew2025 ? 6 : 5,
        color: "#0c0a09",
        weight: 1.5,
        fillColor: reg.isNew2025 ? "#009E49" : "#d97706",
        fillOpacity: 0.92,
      });

      const el = document.createElement("div");
      el.style.fontSize = "12px";
      el.style.color = "#0f172a";
      el.style.lineHeight = "1.4";

      const title = document.createElement("strong");
      title.textContent = `${reg.name} — ${reg.capital}`;
      el.appendChild(title);

      if (reg.formerName) {
        const sub = document.createElement("div");
        sub.style.color = "#475569";
        sub.textContent = `(${reg.formerName})`;
        el.appendChild(sub);
      }

      const coords = document.createElement("div");
      coords.style.fontFamily = "monospace";
      coords.style.fontSize = "11px";
      coords.style.marginTop = "2px";
      coords.textContent = formatDD(reg.lat, reg.lng);
      el.appendChild(coords);

      marker.bindPopup(el);
      marker.on("click", () => onSelectRegion?.(reg.id));
      marker.addTo(group);
    }
  }, [showBurkinaRegions, onSelectRegion]);

  // Marqueurs d'incidents USGS / GDACS
  useEffect(() => {
    const group = eventsLayerRef.current;
    if (!group) return;
    group.clearLayers();

    for (const ev of events) {
      if (!Number.isFinite(ev.lat) || !Number.isFinite(ev.lon)) continue;
      const color =
        ev.source === "GDACS"
          ? ev.alertLevel === "red"
            ? "#ef4444"
            : ev.alertLevel === "orange"
            ? "#f59e0b"
            : "#22c55e"
          : "#FCD116";
      const radius = ev.alertLevel === "red" ? 8 : ev.alertLevel === "orange" ? 6.5 : 5.5;

      const marker = L.circleMarker([ev.lat, ev.lon], {
        radius,
        color: "#0c0a09",
        weight: 1.5,
        fillColor: color,
        fillOpacity: 0.92,
      });

      const box = document.createElement("div");
      box.style.fontSize = "12px";
      box.style.color = "#0f172a";
      box.style.maxWidth = "220px";
      box.style.lineHeight = "1.4";

      const t = document.createElement("div");
      t.style.fontWeight = "700";
      t.textContent = ev.title;
      box.appendChild(t);

      const m = document.createElement("div");
      m.style.color = "#334155";
      m.style.marginTop = "3px";
      m.textContent = `${ev.source} · ${ev.magnitudeOrLevel} · ${ev.eventType}`;
      box.appendChild(m);

      const c = document.createElement("div");
      c.style.fontFamily = "monospace";
      c.style.fontSize = "11px";
      c.style.marginTop = "3px";
      c.textContent = formatDD(ev.lat, ev.lon);
      box.appendChild(c);

      if (ev.url && /^https:\/\//.test(ev.url)) {
        const a = document.createElement("a");
        a.href = ev.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Ouvrir la fiche officielle →";
        a.style.display = "inline-block";
        a.style.marginTop = "6px";
        a.style.color = "#047857";
        a.style.fontWeight = "600";
        box.appendChild(a);
      }

      marker.bindPopup(box);
      marker.on("click", () => onSelectEvent?.(ev));
      marker.addTo(group);
    }
  }, [events, onSelectEvent]);

  // Point actif & recentrage
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activePoint) return;

    if (activeMarkerRef.current) {
      activeMarkerRef.current.setLatLng([activePoint.lat, activePoint.lon]);
    } else {
      activeMarkerRef.current = L.circleMarker([activePoint.lat, activePoint.lon], {
        radius: 9,
        color: "#000000",
        weight: 2,
        fillColor: "#FCD116",
        fillOpacity: 1,
      }).addTo(map);
    }

    map.flyTo([activePoint.lat, activePoint.lon], activePoint.source === "gps" ? 12 : activePoint.source === "event" ? 7 : 7, {
      duration: 0.7,
    });
  }, [activePoint?.lat, activePoint?.lon, activePoint?.source]);

  return <div ref={containerRef} className="w-full h-[380px] sm:h-[460px] z-0" />;
};

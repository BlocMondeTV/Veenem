import React, { useMemo, useState } from "react";
import { MapPin, Ruler, Building2, AlertTriangle } from "lucide-react";
import type { BdiAlertItem, BdiInfrastructure, BurkinaRegionInfo } from "../../types/bdi";

interface BurkinaFasoMapProps {
  regions: BurkinaRegionInfo[];
  infrastructures: BdiInfrastructure[];
  alerts: BdiAlertItem[];
  selectedRegionId: string;
  onSelectRegion: (regionId: string) => void;
}

const MIN_LNG = -5.65;
const MAX_LNG = 2.55;
const MIN_LAT = 9.3;
const MAX_LAT = 15.2;
const SVG_W = 800;
const SVG_H = 540;

function projectPoint(lat: number, lng: number): { x: number; y: number } {
  const x = ((lng - MIN_LNG) / (MAX_LNG - MIN_LNG)) * (SVG_W - 80) + 40;
  const y = SVG_H - (((lat - MIN_LAT) / (MAX_LAT - MIN_LAT)) * (SVG_H - 80) + 40);
  return { x, y };
}

// Contour simplifié des frontières du Burkina Faso en coordonnées WGS84
const BF_BORDER_COORDS: Array<[number, number]> = [
  [14.95, -0.35],
  [15.05, 0.2],
  [14.45, 1.0],
  [13.45, 1.65],
  [12.45, 2.38],
  [11.9, 2.2],
  [11.45, 1.45],
  [11.0, 0.9],
  [10.95, 0.15],
  [11.1, -0.8],
  [10.95, -1.65],
  [10.98, -2.75],
  [9.45, -2.78],
  [9.85, -3.55],
  [10.25, -4.3],
  [10.45, -5.05],
  [10.75, -5.5],
  [11.4, -5.35],
  [12.05, -4.75],
  [12.6, -4.4],
  [13.15, -4.15],
  [13.7, -3.5],
  [14.15, -2.65],
  [14.6, -1.75],
  [14.85, -1.0],
];

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export const BurkinaFasoMap: React.FC<BurkinaFasoMapProps> = ({
  regions,
  infrastructures,
  alerts,
  selectedRegionId,
  onSelectRegion,
}) => {
  const [measureTargetId, setMeasureTargetId] = useState<string>("guiriko");

  const borderPath = useMemo(() => {
    return (
      BF_BORDER_COORDS.map(([lat, lng], idx) => {
        const pt = projectPoint(lat, lng);
        return `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      }).join(" ") + " Z"
    );
  }, []);

  const selectedRegion = useMemo(
    () => regions.find((r) => r.id === selectedRegionId) || regions.find((r) => r.id === "kadiogo") || regions[0],
    [regions, selectedRegionId]
  );

  const measureTarget = useMemo(
    () => regions.find((r) => r.id === measureTargetId) || regions[1] || regions[0],
    [regions, measureTargetId]
  );

  const distanceKm = useMemo(() => {
    if (!selectedRegion || !measureTarget) return 0;
    return haversineKm(selectedRegion.lat, selectedRegion.lng, measureTarget.lat, measureTarget.lng);
  }, [selectedRegion, measureTarget]);

  const selectedRegionInfras = infrastructures.filter((i) => i.regionId === selectedRegion?.id);
  const selectedRegionAlerts = alerts.filter((a) => a.regionId === selectedRegion?.id);

  const p1 = selectedRegion ? projectPoint(selectedRegion.lat, selectedRegion.lng) : null;
  const p2 = measureTarget ? projectPoint(measureTarget.lat, measureTarget.lng) : null;

  return (
    <div className="rounded-xl border border-stone-800 bg-stone-950 text-stone-100 overflow-hidden">
      <div className="px-4 py-3 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#009E49]" />
            Carte SIG des 17 Régions — Burkina Faso
          </h3>
          <p className="text-xs text-stone-400">
            Réorganisation officielle 2025 (17 régions, 47 provinces, 350 départements). Les 4 nouvelles régions sont représentées par leurs chefs-lieux officiels.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 text-stone-300">
            <Ruler className="w-3.5 h-3.5 text-[#FCD116]" />
            <span>Distance vers :</span>
            <select
              value={measureTargetId}
              onChange={(e) => setMeasureTargetId(e.target.value)}
              className="rounded-lg border border-stone-700 bg-stone-900 px-2 py-1 text-xs text-white"
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} — {r.capital} {r.formerName ? `(${r.formerName})` : ""}
                </option>
              ))}
            </select>
          </label>
          <span className="font-mono tabular-nums font-bold px-2 py-1 rounded bg-stone-900 border border-stone-700 text-[#FCD116]">
            {distanceKm.toFixed(1)} km
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3">
        <div className="lg:col-span-2 bg-black p-3 flex items-center justify-center">
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-auto max-h-[390px] select-none"
            role="img"
            aria-label="Carte des 17 régions officielles du Burkina Faso"
          >
            {[-4, -2, 0, 2].map((lng) => {
              const p = projectPoint(12, lng);
              return (
                <g key={`lng-${lng}`}>
                  <line
                    x1={p.x}
                    y1={20}
                    x2={p.x}
                    y2={SVG_H - 20}
                    stroke="#292524"
                    strokeDasharray="3 4"
                  />
                  <text x={p.x + 4} y={SVG_H - 8} fill="#a8a29e" fontSize="10" fontFamily="monospace">
                    {lng}°
                  </text>
                </g>
              );
            })}
            {[10, 12, 14].map((lat) => {
              const p = projectPoint(lat, -2);
              return (
                <g key={`lat-${lat}`}>
                  <line
                    x1={20}
                    y1={p.y}
                    x2={SVG_W - 20}
                    y2={p.y}
                    stroke="#292524"
                    strokeDasharray="3 4"
                  />
                  <text x={6} y={p.y - 4} fill="#a8a29e" fontSize="10" fontFamily="monospace">
                    {lat}°N
                  </text>
                </g>
              );
            })}

            <path d={borderPath} fill="rgba(0, 158, 73, 0.14)" stroke="#009E49" strokeWidth={2} />

            {p1 && p2 && selectedRegion?.id !== measureTarget?.id && (
              <line x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#FCD116" strokeWidth={1.75} strokeDasharray="6 4" />
            )}

            {regions.map((reg) => {
              const pt = projectPoint(reg.lat, reg.lng);
              const isSelected = reg.id === selectedRegion?.id;
              const regInfraCount = infrastructures.filter((i) => i.regionId === reg.id).length;
              const regAlertCount = alerts.filter((a) => a.regionId === reg.id).length;
              return (
                <g key={reg.id} onClick={() => onSelectRegion(reg.id)} className="cursor-pointer">
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? 9 : reg.isNew2025 ? 6.5 : 5.5}
                    fill={isSelected ? "#FCD116" : reg.isNew2025 ? "#009E49" : "#e7e5e4"}
                    stroke="#0c0a09"
                    strokeWidth={2}
                  />
                  <text
                    x={pt.x + 10}
                    y={pt.y + 4}
                    fill={isSelected ? "#FCD116" : "#d6d3d1"}
                    fontSize={isSelected ? "11.5" : "10.5"}
                    fontWeight={isSelected ? "700" : "600"}
                  >
                    {reg.capital}
                    {regInfraCount > 0 || regAlertCount > 0 ? ` (${regInfraCount}/${regAlertCount})` : ""}
                  </text>
                  <title>{`${reg.name} — ${reg.capital}${reg.formerName ? ` (${reg.formerName})` : ""}`}</title>
                </g>
              );
            })}

            {infrastructures.map((inf) => {
              const pt = projectPoint(inf.lat, inf.lng);
              const fill = inf.status === "INCIDENT" ? "#dc2626" : inf.status === "DEGRADED" ? "#d97706" : "#38bdf8";
              return (
                <rect key={inf.id} x={pt.x - 4} y={pt.y - 4} width={8} height={8} fill={fill} stroke="#ffffff" strokeWidth={1.2}>
                  <title>{`${inf.name} — ${inf.status}`}</title>
                </rect>
              );
            })}

            {alerts
              .filter((a) => typeof a.lat === "number" && typeof a.lng === "number")
              .map((al) => {
                const pt = projectPoint(al.lat!, al.lng!);
                return (
                  <polygon
                    key={al.id}
                    points={`${pt.x},${pt.y - 7} ${pt.x - 6},${pt.y + 5} ${pt.x + 6},${pt.y + 5}`}
                    fill={al.priority === "CRITIQUE" ? "#ef4444" : "#f59e0b"}
                    stroke="#ffffff"
                    strokeWidth={1.2}
                  >
                    <title>{`${al.title} (${al.priority})`}</title>
                  </polygon>
                );
              })}
          </svg>
        </div>

        <div className="p-4 border-t lg:border-t-0 lg:border-l border-stone-800 space-y-3 bg-stone-950">
          {selectedRegion && (
            <>
              <div>
                <div className="text-[11px] font-semibold text-stone-400">Région sélectionnée</div>
                <div className="text-base font-bold text-white">{selectedRegion.name}</div>
                {selectedRegion.formerName && (
                  <div className="text-xs text-[#FCD116]">({selectedRegion.formerName})</div>
                )}
                <div className="text-xs text-stone-300 font-mono tabular-nums mt-0.5">
                  Chef-lieu : {selectedRegion.capital} · {selectedRegion.lat.toFixed(4)}°N, {selectedRegion.lng.toFixed(4)}°E
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-lg border border-stone-800 bg-stone-900">
                  <div className="text-[11px] text-stone-400 flex items-center gap-1">
                    <Building2 className="w-3.5 h-3.5 text-sky-400" /> Infrastructures
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-white">
                    {selectedRegionInfras.length}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg border border-stone-800 bg-stone-900">
                  <div className="text-[11px] text-stone-400 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400" /> Alertes
                  </div>
                  <div className="text-lg font-bold font-mono tabular-nums text-white">
                    {selectedRegionAlerts.length}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-stone-300">
                  Accès rapide (17 régions officielles)
                </div>
                <select
                  value={selectedRegion.id}
                  onChange={(e) => onSelectRegion(e.target.value)}
                  className="w-full min-h-[40px] rounded-lg border border-stone-700 bg-stone-900 px-3 text-xs text-white"
                >
                  {regions.map((r, idx) => (
                    <option key={r.id} value={r.id}>
                      {idx + 1}. {r.name} — {r.capital} {r.formerName ? `(${r.formerName})` : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-stone-800 space-y-1.5 text-[11px] text-stone-400">
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#FCD116]" /> Chef-lieu sélectionné
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#009E49]" /> Nouvelle région (2025)
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-2.5 h-2.5 bg-sky-400" /> Infrastructure enregistrée
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-block w-0 h-0 border-l-[5px] border-r-[5px] border-b-[9px] border-l-transparent border-r-transparent border-b-amber-500" />
                  Alerte géolocalisée
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

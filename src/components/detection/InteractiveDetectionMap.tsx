import React, { useState } from "react";
import {
  MapPin,
  Compass,
  Radar,
  CheckCircle2,
  AlertCircle,
  Maximize2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Layers,
  Info,
} from "lucide-react";
import { LocationEventPoint, DeclarationCategory } from "../../types/detection";

interface InteractiveDetectionMapProps {
  points: LocationEventPoint[];
  onSelectPoint?: (point: LocationEventPoint) => void;
  selectedPointId?: string | null;
}

// Bounding box for Burkina Faso & West Africa AES Region
// Longitude: -5.5 to 2.5 (width ~8.0 deg)
// Latitude: 9.0 to 15.5 (height ~6.5 deg)
const MAP_BOUNDS = {
  minLon: -6.0,
  maxLon: 3.0,
  minLat: 9.0,
  maxLat: 16.0,
};

function projectCoordinates(lat: number, lon: number, width: number, height: number) {
  const x = ((lon - MAP_BOUNDS.minLon) / (MAP_BOUNDS.maxLon - MAP_BOUNDS.minLon)) * width;
  // Latitude goes bottom-to-top, SVG y goes top-to-bottom
  const y = height - ((lat - MAP_BOUNDS.minLat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat)) * height;
  return { x, y };
}

export const InteractiveDetectionMap: React.FC<InteractiveDetectionMapProps> = ({
  points,
  onSelectPoint,
  selectedPointId,
}) => {
  const [filterType, setFilterType] = useState<"ALL" | "LOSS" | "DETECTION" | "RECOVERY">("ALL");
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [activePin, setActivePin] = useState<LocationEventPoint | null>(null);

  const filteredPoints = points.filter((p) => {
    if (filterType === "ALL") return true;
    return p.type === filterType;
  });

  const mapWidth = 900;
  const mapHeight = 520;

  // Major cities references in AES region
  const referenceCities = [
    { name: "Ouagadougou", lat: 12.3714, lon: -1.5197, country: "Burkina Faso", capital: true },
    { name: "Bobo-Dioulasso", lat: 11.1772, lon: -4.2979, country: "Burkina Faso", capital: false },
    { name: "Koudougou", lat: 12.2526, lon: -2.3627, country: "Burkina Faso", capital: false },
    { name: "Fada N'Gourma", lat: 12.0617, lon: 0.3583, country: "Burkina Faso", capital: false },
    { name: "Dori", lat: 14.0353, lon: -0.0345, country: "Burkina Faso", capital: false },
    { name: "Niamey", lat: 13.5116, lon: 2.1254, country: "Niger", capital: true },
    { name: "Bamako", lat: 12.6392, lon: -8.0029, country: "Mali", capital: true },
  ];

  return (
    <div className="bg-stone-900 border border-stone-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
      {/* Top Map Header & Controls */}
      <div className="p-4 bg-stone-950/80 border-b border-stone-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400">
            <Compass className="w-5 h-5 animate-spin-slow" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              Cartographie Intelligente Géolocalisée
              <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                Temps Réel
              </span>
            </h3>
            <p className="text-xs text-stone-400">
              Visualisation des déclarations de perte, des détections radar par scanner et des restitutions
            </p>
          </div>
        </div>

        {/* Filter Badges */}
        <div className="flex items-center gap-1.5 bg-stone-900/90 p-1 rounded-xl border border-stone-800">
          <button
            onClick={() => setFilterType("ALL")}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors ${
              filterType === "ALL"
                ? "bg-stone-800 text-white shadow-xs"
                : "text-stone-400 hover:text-stone-200"
            }`}
          >
            Tous ({points.length})
          </button>
          <button
            onClick={() => setFilterType("LOSS")}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 ${
              filterType === "LOSS"
                ? "bg-red-500/20 text-red-300 border border-red-500/40"
                : "text-stone-400 hover:text-red-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-red-500" />
            Pertes ({points.filter((p) => p.type === "LOSS").length})
          </button>
          <button
            onClick={() => setFilterType("DETECTION")}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 ${
              filterType === "DETECTION"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                : "text-stone-400 hover:text-amber-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            Détections ({points.filter((p) => p.type === "DETECTION").length})
          </button>
          <button
            onClick={() => setFilterType("RECOVERY")}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors flex items-center gap-1.5 ${
              filterType === "RECOVERY"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "text-stone-400 hover:text-emerald-400"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Restitutions ({points.filter((p) => p.type === "RECOVERY").length})
          </button>
        </div>

        {/* Zoom controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => setZoomLevel((z) => Math.min(z + 0.25, 2.0))}
            className="p-1.5 bg-stone-800 text-stone-300 hover:text-white rounded-lg border border-stone-700 hover:bg-stone-700 transition"
            title="Zoom avant"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            onClick={() => setZoomLevel((z) => Math.max(z - 0.25, 0.75))}
            className="p-1.5 bg-stone-800 text-stone-300 hover:text-white rounded-lg border border-stone-700 hover:bg-stone-700 transition"
            title="Zoom arrière"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            onClick={() => setZoomLevel(1)}
            className="p-1.5 bg-stone-800 text-stone-300 hover:text-white rounded-lg border border-stone-700 hover:bg-stone-700 transition"
            title="Réinitialiser vue"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Map Canvas Area */}
      <div className="relative w-full h-[480px] bg-gradient-to-b from-[#0c1219] via-[#090d13] to-[#06080c] overflow-hidden flex items-center justify-center">
        {/* Subtle coordinate grid overlay */}
        <div
          className="absolute inset-0 opacity-15 pointer-events-none"
          style={{
            backgroundImage:
              "linear-gradient(to right, #38bdf8 1px, transparent 1px), linear-gradient(to bottom, #38bdf8 1px, transparent 1px)",
            backgroundSize: "45px 45px",
          }}
        />

        {/* Interactive SVG Layer */}
        <div
          className="transition-transform duration-300 ease-out origin-center"
          style={{ transform: `scale(${zoomLevel})` }}
        >
          <svg
            width={mapWidth}
            height={mapHeight}
            viewBox={`0 0 ${mapWidth} ${mapHeight}`}
            className="overflow-visible"
          >
            <defs>
              <radialGradient id="radarGlow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.8" />
                <stop offset="60%" stopColor="#f59e0b" stopOpacity="0.2" />
                <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
              </radialGradient>
              <filter id="glowEffect" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Stylized Sahel & Burkina Faso boundaries representation */}
            <path
              d="M 180 180 Q 320 120 540 140 T 780 220 Q 820 380 620 440 T 260 420 Q 140 320 180 180 Z"
              fill="rgba(30, 41, 59, 0.4)"
              stroke="rgba(71, 85, 105, 0.4)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
            {/* Burkina Faso central highlight territory */}
            <path
              d="M 280 240 Q 390 200 520 220 Q 600 270 560 360 Q 450 400 340 370 Q 260 320 280 240 Z"
              fill="rgba(0, 158, 73, 0.08)"
              stroke="rgba(0, 158, 73, 0.3)"
              strokeWidth="1.5"
            />

            {/* Reference Cities Markers */}
            {referenceCities.map((c, i) => {
              const pos = projectCoordinates(c.lat, c.lon, mapWidth, mapHeight);
              if (pos.x < 0 || pos.x > mapWidth || pos.y < 0 || pos.y > mapHeight) return null;
              return (
                <g key={i} className="opacity-70">
                  <circle cx={pos.x} cy={pos.y} r={c.capital ? 4 : 2.5} fill="#94a3b8" />
                  <text
                    x={pos.x + 8}
                    y={pos.y + 4}
                    fill="#94a3b8"
                    fontSize="10"
                    fontFamily="sans-serif"
                    fontWeight={c.capital ? "bold" : "normal"}
                  >
                    {c.name}
                  </text>
                </g>
              );
            })}

            {/* Event Points Pins */}
            {filteredPoints.map((point) => {
              const pos = projectCoordinates(
                point.coordinates.latitude,
                point.coordinates.longitude,
                mapWidth,
                mapHeight
              );

              // Don't draw if outside viewport
              if (pos.x < 0 || pos.x > mapWidth || pos.y < 0 || pos.y > mapHeight) return null;

              const isSelected = selectedPointId === point.id || activePin?.id === point.id;

              return (
                <g
                  key={point.id}
                  className="cursor-pointer transition-transform hover:scale-125"
                  onClick={() => {
                    setActivePin(point);
                    if (onSelectPoint) onSelectPoint(point);
                  }}
                >
                  {/* Glowing Radar animation for detections */}
                  {point.type === "DETECTION" && (
                    <>
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r="18"
                        fill="url(#radarGlow)"
                        className="animate-ping"
                      />
                      <circle
                        cx={pos.x}
                        cy={pos.y}
                        r="24"
                        fill="none"
                        stroke="#f59e0b"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                        className="opacity-40 animate-spin-slow"
                      />
                    </>
                  )}

                  {/* Pin Circle Body */}
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={isSelected ? 10 : 7}
                    fill={
                      point.type === "LOSS"
                        ? "#ef4444"
                        : point.type === "DETECTION"
                        ? "#f59e0b"
                        : "#10b981"
                    }
                    stroke="#ffffff"
                    strokeWidth={isSelected ? "2.5" : "1.5"}
                    filter="url(#glowEffect)"
                  />

                  {/* Inner Dot */}
                  <circle cx={pos.x} cy={pos.y} r={isSelected ? 4 : 2.5} fill="#090d13" />

                  {/* Small point label */}
                  <text
                    x={pos.x + 10}
                    y={pos.y - 8}
                    fill="#ffffff"
                    fontSize="10"
                    fontWeight="600"
                    className="drop-shadow-md select-none pointer-events-none"
                  >
                    {point.title.slice(0, 16)}...
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Selected Pin Details Overlay Card */}
        {activePin && (
          <div className="absolute bottom-4 left-4 right-4 md:right-auto md:w-96 bg-stone-900/95 border border-stone-700/80 p-4 rounded-xl shadow-2xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-2 z-10">
            <div className="flex items-start justify-between gap-2 mb-2">
              <div className="flex items-center gap-2">
                <span
                  className={`w-3 h-3 rounded-full ${
                    activePin.type === "LOSS"
                      ? "bg-red-500"
                      : activePin.type === "DETECTION"
                      ? "bg-amber-400 animate-pulse"
                      : "bg-emerald-500"
                  }`}
                />
                <span className="text-xs font-bold uppercase tracking-wider text-stone-300">
                  {activePin.type === "LOSS"
                    ? "Lieu de Perte Déclaré"
                    : activePin.type === "DETECTION"
                    ? "Détection Scanner / Borne"
                    : "Point de Restitution Officielle"}
                </span>
              </div>
              <button
                onClick={() => setActivePin(null)}
                className="text-stone-400 hover:text-white text-xs p-1 rounded-md hover:bg-stone-800"
              >
                ✕
              </button>
            </div>

            <h4 className="text-sm font-bold text-white mb-1 line-clamp-1">{activePin.title}</h4>
            <p className="text-xs text-stone-300 mb-2">{activePin.locationName}</p>

            <div className="grid grid-cols-2 gap-2 text-[11px] bg-stone-950/70 p-2.5 rounded-lg border border-stone-800 text-stone-400 mb-3">
              <div>
                <span className="block text-stone-500">Ville & Pays</span>
                <span className="font-semibold text-stone-200">
                  {activePin.city}, {activePin.country}
                </span>
              </div>
              <div>
                <span className="block text-stone-500">Coordonnées GPS</span>
                <span className="font-mono text-emerald-400">
                  {activePin.coordinates.latitude.toFixed(4)}, {activePin.coordinates.longitude.toFixed(4)}
                </span>
              </div>
              <div>
                <span className="block text-stone-500">Date enregistrée</span>
                <span className="text-stone-300">
                  {new Date(activePin.recordedAt).toLocaleDateString("fr-FR", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </span>
              </div>
              <div>
                <span className="block text-stone-500">Réf. Déclaration</span>
                <span className="font-mono text-stone-300 font-semibold">{activePin.declarationId}</span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px]">
              <span className="text-stone-400">Statut du point:</span>
              <span
                className={`font-semibold px-2 py-0.5 rounded-full ${
                  activePin.status === "CORRESPONDANCE_A_VERIFIER"
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                    : activePin.status === "RESTITUE"
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "bg-red-500/20 text-red-300 border border-red-500/30"
                }`}
              >
                {activePin.status === "CORRESPONDANCE_A_VERIFIER"
                  ? "CORRESPONDANCE À VÉRIFIER"
                  : activePin.status}
              </span>
            </div>
          </div>
        )}

        {/* Compass visual indicator bottom right */}
        <div className="absolute bottom-4 right-4 bg-stone-950/80 p-2.5 rounded-xl border border-stone-800 pointer-events-none flex items-center gap-2 text-stone-400 text-xs">
          <div className="w-6 h-6 rounded-full border border-stone-700 flex items-center justify-center font-bold text-[10px] text-emerald-400">
            N
          </div>
          <span className="font-mono text-[10px]">Zone AES / Sahel</span>
        </div>
      </div>

      {/* Map Legend Footer */}
      <div className="p-3 bg-stone-950 border-t border-stone-800 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-400">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
            <span>Point de perte initial</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-pulse" />
            <span>Détection par scanner / signalement (à vérifier)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span>Restitution officielle et sécurisée</span>
          </div>
        </div>
        <div className="text-stone-500 flex items-center gap-1">
          <Info className="w-3.5 h-3.5" />
          <span>Coordonnées certifiées avec consentement explicite</span>
        </div>
      </div>
    </div>
  );
};

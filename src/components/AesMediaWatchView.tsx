import React, { useState, useEffect, useCallback } from "react";
import {
  Radio,
  Tv,
  Globe2,
  Search,
  RefreshCw,
  ExternalLink,
  FileText,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Clock,
  Archive,
  Play,
  Volume2,
  X,
  Building2,
  Users,
  MapPin,
  Sparkles,
  Filter,
  ChevronRight,
  Info,
  WifiOff,
  PauseCircle,
} from "lucide-react";
import type {
  AesMediaItem,
  AesMediaSourceRecord,
  AesMediaDashboardStats,
  AesMediaSyncStatus,
  AesVerificationMention,
} from "../types";

interface AesMediaWatchViewProps {
  onAskVeenem?: (prompt: string) => void;
}

type QuickSectionKey =
  | "ALL"
  | "Burkina Faso"
  | "Mali"
  | "Niger"
  | "Confédération AES"
  | "PUBLIC"
  | "PRIVE"
  | "JT"
  | "COMMUNIQUES"
  | "SPECIAL"
  | "ARCHIVES";

const QUICK_SECTIONS: Array<{ key: QuickSectionKey; label: string }> = [
  { key: "ALL", label: "Toutes" },
  { key: "Burkina Faso", label: "Burkina Faso" },
  { key: "Mali", label: "Mali" },
  { key: "Niger", label: "Niger" },
  { key: "Confédération AES", label: "Confédération AES" },
  { key: "PUBLIC", label: "Médias publics" },
  { key: "PRIVE", label: "Médias privés" },
  { key: "JT", label: "Journaux télévisés" },
  { key: "COMMUNIQUES", label: "Communiqués officiels" },
  { key: "SPECIAL", label: "Éditions spéciales" },
  { key: "ARCHIVES", label: "Archives audiovisuelles" },
];

function formatDateTimeFr(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: iso, time: "" };
  return {
    date: d.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    time: d.toLocaleTimeString("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
    }),
  };
}

function getVerificationStyle(mention: AesVerificationMention): {
  bg: string;
  text: string;
  border: string;
} {
  switch (mention) {
    case "[OFFICIEL]":
      return {
        bg: "bg-emerald-50",
        text: "text-emerald-800",
        border: "border-emerald-200",
      };
    case "[CONFIRMÉ PAR PLUSIEURS SOURCES]":
      return {
        bg: "bg-sky-50",
        text: "text-sky-800",
        border: "border-sky-200",
      };
    case "[INFORMATION CONTRADICTOIRE]":
      return {
        bg: "bg-red-50",
        text: "text-red-800",
        border: "border-red-200",
      };
    case "[EN COURS DE VÉRIFICATION]":
      return {
        bg: "bg-amber-50",
        text: "text-amber-800",
        border: "border-amber-200",
      };
    case "[INFORMATION PUBLIÉE]":
    default:
      return {
        bg: "bg-stone-100",
        text: "text-stone-700",
        border: "border-stone-200",
      };
  }
}

export const AesMediaWatchView: React.FC<AesMediaWatchViewProps> = ({ onAskVeenem }) => {
  const [items, setItems] = useState<AesMediaItem[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [sources, setSources] = useState<AesMediaSourceRecord[]>([]);
  const [stats, setStats] = useState<AesMediaDashboardStats | null>(null);
  const [syncStatus, setSyncStatus] = useState<AesMediaSyncStatus | null>(null);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filters
  const [quickSection, setQuickSection] = useState<QuickSectionKey>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [selectedSourceId, setSelectedSourceId] = useState<string>("TOUTES");
  const [selectedVerification, setSelectedVerification] = useState<string>("TOUS");
  const [selectedYear, setSelectedYear] = useState<string>("TOUTES");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [dateTo, setDateTo] = useState<string>("");
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);

  // Detail & Sources Modal
  const [selectedItem, setSelectedItem] = useState<AesMediaItem | null>(null);
  const [isTranscribingId, setIsTranscribingId] = useState<string | null>(null);
  const [showSourcesDrawer, setShowSourcesDrawer] = useState<boolean>(false);
  const [sourcesFilterCountry, setSourcesFilterCountry] = useState<string>("TOUS");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 280);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchSources = useCallback(async () => {
    try {
      const res = await fetch("/api/aes-media/sources");
      const data = await res.json();
      if (data?.success && Array.isArray(data.sources)) {
        setSources(data.sources);
        if (data.stats) setStats(data.stats);
        if (data.syncStatus) setSyncStatus(data.syncStatus);
      }
    } catch {}
  }, []);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (
        quickSection === "Burkina Faso" ||
        quickSection === "Mali" ||
        quickSection === "Niger" ||
        quickSection === "Confédération AES"
      ) {
        params.set("country", quickSection);
      } else if (quickSection === "PUBLIC") {
        params.set("sector", "public");
      } else if (quickSection === "PRIVE") {
        params.set("sector", "prive");
      } else if (quickSection === "JT") {
        params.set("category", "Journaux télévisés");
      } else if (quickSection === "COMMUNIQUES") {
        params.set("category", "Communiqués officiels");
      } else if (quickSection === "SPECIAL") {
        params.set("category", "Éditions spéciales");
      } else if (quickSection === "ARCHIVES") {
        params.set("category", "Archives audiovisuelles");
      }

      if (selectedSourceId !== "TOUTES") params.set("sourceId", selectedSourceId);
      if (selectedVerification !== "TOUS") params.set("verification", selectedVerification);
      if (selectedYear !== "TOUTES") params.set("year", selectedYear);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
      params.set("includeArchives", "true");
      const isLowBw =
        typeof navigator !== "undefined" &&
        Boolean(
          (navigator as any).connection?.saveData ||
            ["slow-2g", "2g", "3g"].includes(String((navigator as any).connection?.effectiveType || "").toLowerCase())
        );
      if (isLowBw) params.set("compact", "1");
      params.set("limit", isLowBw ? "40" : "80");

      const res = await fetch(`/api/aes-media/feed?${params.toString()}`);
      const data = await res.json();
      if (!data?.success) {
        throw new Error(data?.error || "Impossible de charger la veille médiatique AES.");
      }

      setItems(Array.isArray(data.items) ? data.items : []);
      setTotal(typeof data.total === "number" ? data.total : 0);
      if (data.stats) setStats(data.stats);
      if (data.syncStatus) setSyncStatus(data.syncStatus);
      if (Array.isArray(data.availableYears)) setAvailableYears(data.availableYears);
    } catch (err: any) {
      setErrorMsg(err?.message || "Erreur réseau lors du chargement de la veille AES.");
    } finally {
      setLoading(false);
    }
  }, [
    quickSection,
    selectedSourceId,
    selectedVerification,
    selectedYear,
    dateFrom,
    dateTo,
    debouncedSearch,
  ]);

  useEffect(() => {
    fetchSources();
  }, [fetchSources]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // Rafraîchissement automatique discret toutes les 90s si l'onglet est actif
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        fetchFeed();
        fetchSources();
      }
    }, 90000);
    return () => clearInterval(interval);
  }, [fetchFeed, fetchSources]);

  const handleTranscribeItem = async (item: AesMediaItem, force = false) => {
    setIsTranscribingId(item.id);
    try {
      const res = await fetch(`/api/aes-media/transcribe/${encodeURIComponent(item.id)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force }),
      });
      const data = await res.json();
      if (data?.success && data.item) {
        setItems((prev) => prev.map((it) => (it.id === data.item.id ? data.item : it)));
        if (selectedItem?.id === data.item.id) {
          setSelectedItem(data.item);
        }
      }
    } catch {
      // L'UI conserve les métadonnées existantes sans crasher
    } finally {
      setIsTranscribingId(null);
    }
  };

  const handleOpenDetail = (item: AesMediaItem) => {
    setSelectedItem(item);
    if (!item.transcript) {
      handleTranscribeItem(item, false);
    }
  };

  const resetFilters = () => {
    setQuickSection("ALL");
    setSearchQuery("");
    setSelectedSourceId("TOUTES");
    setSelectedVerification("TOUS");
    setSelectedYear("TOUTES");
    setDateFrom("");
    setDateTo("");
  };

  const lastSyncFormatted = syncStatus?.lastSuccessAt
    ? formatDateTimeFr(syncStatus.lastSuccessAt)
    : null;

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-5 py-5 w-full space-y-5">
      {/* =========================================================
          EN-TÊTE INSTITUTIONNEL VEILLE MÉDIATIQUE AES
         ========================================================= */}
      <section className="bg-stone-950 text-white rounded-2xl border border-stone-800 overflow-hidden shadow-md">
        <div className="h-1.5 w-full flex">
          <div className="w-1/3 bg-[#EF2B2D]" />
          <div className="w-1/3 bg-[#FCD116]" />
          <div className="w-1/3 bg-[#009E49]" />
        </div>

        <div className="p-4 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase tracking-wider text-[#FCD116]">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>VEENEM • BLOCMONDE TV 26 — SURVEILLANCE PERMANENTE 24H/24</span>
            </div>
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-white">
              VEILLE MÉDIATIQUE AES – INFORMATIONS EN DIRECT
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
              Collecte continue, vérification croisée, transcription française et archivage multi-annuel des télévisions,
              radios, agences et communiqués officiels du Burkina Faso, du Mali, du Niger et de la Confédération AES.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowSourcesDrawer(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs font-bold text-stone-100 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition"
            >
              <Radio className="w-4 h-4 text-[#FCD116]" />
              <span>
                Médias connectés ({stats ? `${stats.operationalSourcesCount}/${stats.totalSourcesMonitored}` : "..."})
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                fetchFeed();
                fetchSources();
              }}
              disabled={loading}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer whitespace-nowrap transition disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>

        {/* Compteurs Réels Sans Données Fictives */}
        {stats && (
          <div className="px-4 sm:px-6 pb-4 pt-2 border-t border-stone-800/80 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-mono uppercase text-stone-400">Sources actives</div>
              <div className="text-base sm:text-lg font-black tabular-nums text-emerald-400">
                {stats.operationalSourcesCount} / {stats.totalSourcesMonitored}
              </div>
            </div>
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-mono uppercase text-stone-400">Collectés & archivés</div>
              <div className="text-base sm:text-lg font-black tabular-nums text-white">
                {stats.totalActiveItems + stats.totalArchivedItems}
              </div>
            </div>
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-mono uppercase text-stone-400">Journaux TV (JT)</div>
              <div className="text-base sm:text-lg font-black tabular-nums text-[#FCD116]">
                {stats.jtCount}
              </div>
            </div>
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-mono uppercase text-stone-400">Communiqués officiels</div>
              <div className="text-base sm:text-lg font-black tabular-nums text-sky-400">
                {stats.communiquesCount}
              </div>
            </div>
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-mono uppercase text-stone-400">Transcrits / Analysés</div>
              <div className="text-base sm:text-lg font-black tabular-nums text-stone-100">
                {stats.transcribedCount}
              </div>
            </div>
            <div className="bg-stone-900/90 border border-stone-800 rounded-xl px-3 py-2.5">
              <div className="text-[10px] font-mono uppercase text-stone-400">Dernier relevé</div>
              <div className="text-xs font-mono font-bold tabular-nums text-stone-200 mt-0.5 truncate">
                {lastSyncFormatted ? `${lastSyncFormatted.date} ${lastSyncFormatted.time}` : "En cours..."}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* =========================================================
          RUBRIQUES & FILTRES RAPIDES
         ========================================================= */}
      <section className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-3 shadow-2xs">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {QUICK_SECTIONS.map((sec) => {
            const active = quickSection === sec.key;
            return (
              <button
                key={sec.key}
                type="button"
                onClick={() => setQuickSection(sec.key)}
                className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? "bg-[#EF2B2D] text-white shadow-xs"
                    : "bg-stone-100 hover:bg-stone-200 text-stone-700"
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </div>

        {/* Barre de recherche multi-critères */}
        <div className="flex flex-col md:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher par sujet, personnalité, institution, ville ou chaîne..."
              className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl border border-stone-300 bg-stone-50 text-sm text-stone-900 placeholder-stone-500 focus:outline-none focus:border-[#009E49] focus:bg-white"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedFilters((prev) => !prev)}
            className={`min-h-[42px] px-4 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition ${
              showAdvancedFilters
                ? "bg-stone-900 text-white border-stone-900"
                : "bg-white hover:bg-stone-50 text-stone-700 border-stone-300"
            }`}
          >
            <Filter className="w-4 h-4" />
            <span>Filtres Date, Chaîne & Vérification</span>
          </button>
        </div>

        {showAdvancedFilters && (
          <div className="pt-2 border-t border-stone-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-stone-600 mb-1">Chaîne / Média</label>
              <select
                value={selectedSourceId}
                onChange={(e) => setSelectedSourceId(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900"
              >
                <option value="TOUTES">Tous les médias AES</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.country})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-600 mb-1">Statut de vérification</label>
              <select
                value={selectedVerification}
                onChange={(e) => setSelectedVerification(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900"
              >
                <option value="TOUS">Tous les statuts</option>
                <option value="[OFFICIEL]">[OFFICIEL]</option>
                <option value="[CONFIRMÉ PAR PLUSIEURS SOURCES]">[CONFIRMÉ PAR PLUSIEURS SOURCES]</option>
                <option value="[INFORMATION PUBLIÉE]">[INFORMATION PUBLIÉE]</option>
                <option value="[EN COURS DE VÉRIFICATION]">[EN COURS DE VÉRIFICATION]</option>
                <option value="[INFORMATION CONTRADICTOIRE]">[INFORMATION CONTRADICTOIRE]</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-600 mb-1">Année (Archives)</label>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900"
              >
                <option value="TOUTES">Toutes les années</option>
                {availableYears.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-stone-600 mb-1">Du (date exacte)</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900"
              />
            </div>

            <div className="flex flex-col justify-between">
              <div>
                <label className="block text-[11px] font-bold text-stone-600 mb-1">Au (date exacte)</label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 bg-white text-xs text-stone-900"
                />
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-2 text-xs font-bold text-[#EF2B2D] hover:underline text-left cursor-pointer"
              >
                Réinitialiser tous les filtres
              </button>
            </div>
          </div>
        )}
      </section>

      {/* =========================================================
          RÉSULTATS & FLUX D'INFORMATION EN DIRECT
         ========================================================= */}
      <div className="flex items-center justify-between text-xs text-stone-600 px-1">
        <span className="font-semibold tabular-nums">
          {loading
            ? "Collecte et filtrage en cours..."
            : `${items.length} élément(s) affiché(s) sur ${total} enregistré(s)`}
        </span>
        {syncStatus?.intervalMinutes && (
          <span className="font-mono text-[11px] text-stone-500">
            Cycle automatique : toutes les {syncStatus.intervalMinutes} min
          </span>
        )}
      </div>

      {errorMsg && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="bg-white rounded-2xl border border-stone-200 p-5 space-y-3 animate-pulse">
              <div className="h-3 w-1/3 bg-stone-200 rounded" />
              <div className="h-5 w-4/5 bg-stone-200 rounded" />
              <div className="h-12 w-full bg-stone-100 rounded" />
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center space-y-3">
          <Globe2 className="w-10 h-10 text-stone-400 mx-auto" />
          <h3 className="text-base font-black text-stone-900">
            Aucun élément médiatique ne correspond aux critères sélectionnés
          </h3>
          <p className="text-xs text-stone-600 max-w-md mx-auto">
            Modifiez vos filtres ou réinitialisez la recherche pour consulter l'ensemble des flux publics et privés collectés dans l'espace AES.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold cursor-pointer"
          >
            Afficher tout le fil AES
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const { date, time } = formatDateTimeFr(item.publishedAt);
            const verStyle = getVerificationStyle(item.verificationMention);

            return (
              <article
                key={item.id}
                className="bg-white rounded-2xl border border-stone-200 hover:border-stone-400 transition p-4 sm:p-5 flex flex-col justify-between gap-3.5 shadow-2xs"
              >
                <div className="space-y-2.5">
                  {/* En-tête factuel : Pays, Média, Date & Heure exactes */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] border-b border-stone-100 pb-2">
                    <div className="flex items-center gap-1.5 font-bold text-stone-800 min-w-0">
                      {item.sourceFormat === "tv" ? (
                        <Tv className="w-3.5 h-3.5 text-[#EF2B2D] shrink-0" />
                      ) : item.sourceFormat === "radio" ? (
                        <Radio className="w-3.5 h-3.5 text-[#009E49] shrink-0" />
                      ) : (
                        <Building2 className="w-3.5 h-3.5 text-stone-600 shrink-0" />
                      )}
                      <span className="truncate">{item.sourceName}</span>
                      <span className="text-stone-400">·</span>
                      <span className="text-stone-600 uppercase font-mono text-[10px] shrink-0">
                        {item.sourceSector === "public" ? "Public" : "Privé"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-stone-500 font-mono tabular-nums shrink-0">
                      <Calendar className="w-3 h-3" />
                      <span>
                        {date}
                        {time ? ` · ${time}` : ""}
                      </span>
                    </div>
                  </div>

                  {/* Ligne de statut de vérification obligatoire & Pays/Rubrique */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`px-2 py-0.5 rounded-md border font-mono font-black ${verStyle.bg} ${verStyle.text} ${verStyle.border}`}
                    >
                      {item.verificationMention}
                    </span>
                    <span className="font-bold text-stone-700">{item.country}</span>
                    <span className="text-stone-400">·</span>
                    <span className="text-stone-600 font-medium">{item.category}</span>
                    {item.cityOrRegion && (
                      <>
                        <span className="text-stone-400">·</span>
                        <span className="text-stone-500 inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" />
                          {item.cityOrRegion}
                        </span>
                      </>
                    )}
                  </div>

                  {/* Titre et résumé */}
                  <h2 className="text-sm sm:text-base font-black text-stone-900 leading-snug break-words">
                    {item.title}
                  </h2>

                  <p className="text-xs sm:text-[13px] text-stone-600 leading-relaxed line-clamp-3 break-words">
                    {item.summary}
                  </p>

                  {/* Aperçu contradiction éventuelle */}
                  {item.contradictingVersions && item.contradictingVersions.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
                      <div className="font-black flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#EF2B2D]" />
                        <span>Versions contradictoires relevées ({item.contradictingVersions.length + 1} sources)</span>
                      </div>
                      <p className="text-[11px] text-red-800">
                        Autre version ({item.contradictingVersions[0].sourceName}) :{" "}
                        {item.contradictingVersions[0].claimSummary.slice(0, 140)}...
                      </p>
                    </div>
                  )}

                  {/* Indicateur audiovisuel / transcription */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-stone-500 pt-1">
                    {item.videoId && (
                      <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                        <Play className="w-3.5 h-3.5" />
                        Vidéo / JT disponible
                      </span>
                    )}
                    {item.audioUrl && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                        <Volume2 className="w-3.5 h-3.5" />
                        Audio Radio disponible
                      </span>
                    )}
                    {item.transcript && (
                      <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                        <FileText className="w-3.5 h-3.5" />
                        {item.transcript.isVerbatimTranscript ? "Texte / Transcription prête" : "Analyse IA prête"}
                      </span>
                    )}
                    {item.archivedAt && (
                      <span className="inline-flex items-center gap-1 text-stone-500 font-mono">
                        <Archive className="w-3.5 h-3.5" />
                        Archivé
                      </span>
                    )}
                  </div>
                </div>

                {/* Actions bas de carte */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-stone-100">
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-800 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Source originale</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    type="button"
                    onClick={() => handleOpenDetail(item)}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Transcription & Détails</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* =========================================================
          MODAL DÉTAIL & TRANSCRIPTION FRANÇAISE COMPLÈTE
         ========================================================= */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedItem(null)}
        >
          <div
            role="dialog"
            aria-label="Détail et transcription du média AES"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200"
          >
            <div className="h-1.5 w-full flex shrink-0">
              <div className="w-1/3 bg-[#EF2B2D]" />
              <div className="w-1/3 bg-[#FCD116]" />
              <div className="w-1/3 bg-[#009E49]" />
            </div>

            <div className="px-5 py-4 border-b border-stone-200 bg-stone-50 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span className="font-black text-stone-900">{selectedItem.sourceName}</span>
                  <span className="text-stone-400">·</span>
                  <span className="text-stone-700 font-bold">{selectedItem.country}</span>
                  <span className="text-stone-400">·</span>
                  <span className="text-stone-600 tabular-nums">
                    {formatDateTimeFr(selectedItem.publishedAt).date}{" "}
                    {formatDateTimeFr(selectedItem.publishedAt).time}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-black text-stone-900 leading-snug">
                  {selectedItem.title}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Fermer"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-200 hover:bg-stone-300 text-stone-800 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto overscroll-y-contain space-y-5 flex-1">
              {/* Lecteur Vidéo / Audio intégré si disponible */}
              {selectedItem.embedUrl && (
                <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-stone-200">
                  <iframe
                    src={selectedItem.embedUrl}
                    title={selectedItem.title}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              )}

              {selectedItem.audioUrl && (
                <div className="p-4 rounded-2xl bg-stone-900 text-white space-y-2">
                  <div className="text-xs font-bold flex items-center gap-2 text-[#FCD116]">
                    <Volume2 className="w-4 h-4" />
                    <span>Enregistrement audio original ({selectedItem.sourceName})</span>
                  </div>
                  <audio controls src={selectedItem.audioUrl} className="w-full" />
                </div>
              )}

              {/* Statut de vérification & Sources */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-md border font-mono font-black ${
                      getVerificationStyle(selectedItem.verificationMention).bg
                    } ${getVerificationStyle(selectedItem.verificationMention).text} ${
                      getVerificationStyle(selectedItem.verificationMention).border
                    }`}
                  >
                    {selectedItem.verificationMention}
                  </span>
                  <span className="font-semibold text-stone-700">{selectedItem.verificationReason}</span>
                </div>

                {selectedItem.corroboratingSources && selectedItem.corroboratingSources.length > 0 && (
                  <div className="pt-1 text-stone-600">
                    <strong className="text-stone-900">Sources concordantes : </strong>
                    {selectedItem.corroboratingSources.map((cs, idx) => (
                      <React.Fragment key={cs.url}>
                        {idx > 0 && ", "}
                        <a
                          href={cs.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-700 hover:underline font-semibold"
                        >
                          {cs.name}
                        </a>
                      </React.Fragment>
                    ))}
                  </div>
                )}
              </div>

              {/* Comparaison des versions si information contradictoire */}
              {selectedItem.contradictingVersions && selectedItem.contradictingVersions.length > 0 && (
                <div className="p-4 rounded-2xl bg-red-50 border border-red-200 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-black text-red-900">
                    <AlertTriangle className="w-4 h-4 text-[#EF2B2D]" />
                    <span>[INFORMATION CONTRADICTOIRE] — Comparaison des versions publiées</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-xl bg-white border border-red-200 space-y-1">
                      <div className="font-black text-stone-900">Version A : {selectedItem.sourceName}</div>
                      <p className="text-stone-700 leading-relaxed">{selectedItem.summary}</p>
                    </div>
                    {selectedItem.contradictingVersions.map((cv, i) => (
                      <div key={i} className="p-3 rounded-xl bg-white border border-red-200 space-y-1">
                        <div className="font-black text-stone-900">
                          Version {String.fromCharCode(66 + i)} : {cv.sourceName} ({cv.verificationMention})
                        </div>
                        <p className="text-stone-700 leading-relaxed">{cv.claimSummary}</p>
                        <a
                          href={cv.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-red-700 font-bold hover:underline inline-flex items-center gap-1"
                        >
                          <span>Voir cette source</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Transcription & Analyse intelligente en français */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-[#009E49]" />
                    <span>Transcription & Analyse éditoriale en français</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => handleTranscribeItem(selectedItem, true)}
                    disabled={isTranscribingId === selectedItem.id}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-bold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isTranscribingId === selectedItem.id ? "animate-spin" : ""}`}
                    />
                    <span>
                      {isTranscribingId === selectedItem.id
                        ? "Analyse en cours..."
                        : "Actualiser la transcription"}
                    </span>
                  </button>
                </div>

                {isTranscribingId === selectedItem.id && !selectedItem.transcript ? (
                  <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 text-xs text-stone-600 flex items-center gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-[#009E49]" />
                    <span>Extraction du contenu et structuration en français en cours...</span>
                  </div>
                ) : selectedItem.transcript ? (
                  <div className="space-y-3">
                    <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200 space-y-2 text-xs">
                      <div className="font-black text-emerald-950">
                        Sujet principal : {selectedItem.transcript.mainSubject}
                      </div>
                      <p className="text-stone-800 leading-relaxed">
                        <strong>Résumé fidèle : </strong>
                        {selectedItem.transcript.faithfulSummary}
                      </p>
                      <div className="text-[11px] font-mono text-emerald-800">
                        Méthode :{" "}
                        {selectedItem.transcript.method === "audio_gemini"
                          ? "Transcription audio directe"
                          : selectedItem.transcript.method === "article_fulltext"
                          ? "Texte intégral de la publication officielle"
                          : "Métadonnées & description de diffusion (flux vidéo sans sous-titres publics)"}
                      </div>
                    </div>

                    {/* Entités extraites */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {selectedItem.transcript.entities.persons.length > 0 && (
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="font-bold text-stone-800 flex items-center gap-1.5 mb-1">
                            <Users className="w-3.5 h-3.5 text-[#EF2B2D]" />
                            <span>Personnalités citées</span>
                          </div>
                          <p className="text-stone-600">{selectedItem.transcript.entities.persons.join(", ")}</p>
                        </div>
                      )}
                      {selectedItem.transcript.entities.institutions.length > 0 && (
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="font-bold text-stone-800 flex items-center gap-1.5 mb-1">
                            <Building2 className="w-3.5 h-3.5 text-[#009E49]" />
                            <span>Institutions & Médias</span>
                          </div>
                          <p className="text-stone-600">
                            {selectedItem.transcript.entities.institutions.join(", ")}
                          </p>
                        </div>
                      )}
                      {selectedItem.transcript.entities.places.length > 0 && (
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="font-bold text-stone-800 flex items-center gap-1.5 mb-1">
                            <MapPin className="w-3.5 h-3.5 text-amber-600" />
                            <span>Lieux concernés</span>
                          </div>
                          <p className="text-stone-600">{selectedItem.transcript.entities.places.join(", ")}</p>
                        </div>
                      )}
                      {selectedItem.transcript.entities.dates.length > 0 && (
                        <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
                          <div className="font-bold text-stone-800 flex items-center gap-1.5 mb-1">
                            <Clock className="w-3.5 h-3.5 text-sky-600" />
                            <span>Dates relevées</span>
                          </div>
                          <p className="text-stone-600">{selectedItem.transcript.entities.dates.join(", ")}</p>
                        </div>
                      )}
                    </div>

                    {/* Déclarations importantes (séparation stricte verbatim vs reformulation) */}
                    {selectedItem.transcript.notableDeclarations.length > 0 && (
                      <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 space-y-2">
                        <div className="text-xs font-black text-stone-900">
                          Déclarations et points clés relevés
                        </div>
                        <ul className="space-y-2 text-xs">
                          {selectedItem.transcript.notableDeclarations.map((decl, idx) => (
                            <li key={idx} className="p-2.5 rounded-xl bg-white border border-stone-200">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold text-stone-800">
                                  {decl.speaker || selectedItem.sourceName}
                                </span>
                                <span
                                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                    decl.isVerbatim
                                      ? "bg-emerald-100 text-emerald-800"
                                      : "bg-stone-100 text-stone-600"
                                  }`}
                                >
                                  {decl.isVerbatim ? "Citation exacte" : "Synthèse fidèle"}
                                </span>
                              </div>
                              <p className="text-stone-700 leading-relaxed">
                                {decl.isVerbatim ? `« ${decl.text} »` : decl.text}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Texte complet / Transcription */}
                    <div className="p-4 rounded-2xl bg-white border border-stone-300 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <strong className="text-stone-900">
                          {selectedItem.transcript.isVerbatimTranscript
                            ? "Texte / Transcription intégrale"
                            : "Contenu extrait disponible"}
                        </strong>
                        {!selectedItem.transcript.isVerbatimTranscript && (
                          <span className="text-[11px] font-mono text-amber-700">
                            Texte verbatim complet non fourni par la source vidéo
                          </span>
                        )}
                      </div>
                      <div className="text-xs sm:text-[13px] text-stone-800 leading-relaxed whitespace-pre-line max-h-64 overflow-y-auto pr-1">
                        {selectedItem.transcript.fullTranscript}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-stone-600">{selectedItem.rawBody || selectedItem.summary}</p>
                )}
              </div>
            </div>

            <div className="p-4 border-t border-stone-200 bg-stone-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <a
                href={selectedItem.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <span>Ouvrir la source originale</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#FCD116]" />
              </a>

              {onAskVeenem && (
                <button
                  type="button"
                  onClick={() => {
                    const prompt = `Analyse et recoupe cette information de la Veille Médiatique AES (${selectedItem.sourceName}, ${selectedItem.country}, ${selectedItem.publishedAt}) : "${selectedItem.title}". Résumé : ${selectedItem.summary}`;
                    setSelectedItem(null);
                    onAskVeenem(prompt);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Approfondir avec VEENEM</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL ÉTAT RÉEL DES MÉDIAS SURVEILLÉS (TRANSPARENCE TOTALE)
         ========================================================= */}
      {showSourcesDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowSourcesDrawer(false)}
        >
          <div
            role="dialog"
            aria-label="Liste des médias AES surveillés"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-4xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200"
          >
            <div className="px-5 py-4 border-b border-stone-200 bg-stone-950 text-white flex items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-base font-black">
                  Répertoire & État Réel des Médias AES Surveillés
                </h3>
                <p className="text-xs text-stone-400">
                  Statut mesuré en direct côté serveur — aucune source inaccessible n'est affichée comme opérationnelle.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSourcesDrawer(false)}
                aria-label="Fermer"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-stone-800 hover:bg-stone-700 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-5 py-3 border-b border-stone-200 bg-stone-50 flex items-center gap-2 overflow-x-auto shrink-0">
              {["TOUS", "Burkina Faso", "Mali", "Niger", "Confédération AES"].map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setSourcesFilterCountry(c)}
                  className={`min-h-[36px] px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                    sourcesFilterCountry === c
                      ? "bg-[#EF2B2D] text-white"
                      : "bg-white border border-stone-300 text-stone-700"
                  }`}
                >
                  {c === "TOUS" ? "Tous les pays" : c}
                </button>
              ))}
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto overscroll-y-contain space-y-2.5 flex-1">
              {sources
                .filter((s) => sourcesFilterCountry === "TOUS" || s.country === sourcesFilterCountry)
                .map((s) => (
                  <div
                    key={s.id}
                    className="p-3.5 rounded-xl border border-stone-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-stone-900">{s.name}</span>
                        <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                          {s.country} · {s.sector === "public" ? "Public" : "Privé"} · {s.format.toUpperCase()}
                        </span>
                      </div>
                      {s.notes && <p className="text-xs text-stone-500">{s.notes}</p>}
                      {s.status === "unavailable" && s.lastError && (
                        <p className="text-[11px] font-mono text-red-700">
                          Motif exact : {s.lastError}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono tabular-nums text-stone-600">
                        {s.itemsCollectedCount} collecté(s)
                      </span>
                      {s.status === "operational" ? (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Opérationnel
                        </span>
                      ) : s.status === "suspended" ? (
                        <span className="px-2.5 py-1 rounded-lg bg-stone-100 border border-stone-300 text-stone-600 text-[11px] font-bold inline-flex items-center gap-1">
                          <PauseCircle className="w-3.5 h-3.5" />
                          Suspendu
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] font-bold inline-flex items-center gap-1">
                          <WifiOff className="w-3.5 h-3.5" />
                          Indisponible
                        </span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

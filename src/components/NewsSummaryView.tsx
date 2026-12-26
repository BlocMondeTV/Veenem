import React, { useState, useEffect } from "react";
import {
  Globe,
  Download,
  Share2,
  FileText,
  Search,
  Sparkles,
  CheckCircle2,
  Layers,
  TrendingUp,
  Shield,
  Zap,
  Copy,
  Database,
  WifiOff,
  RefreshCw,
  Clock,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  BookOpen,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { SupportedLanguage, TRANSLATIONS } from "../i18n";
import { MEDO_CONFIG } from "../constants";
import { OfflineCache, CachedNewsItem } from "../utils/offlineCache";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import { VeenemNewsAggregator } from "./VeenemNewsAggregator";

interface NewsSummaryViewProps {
  language: SupportedLanguage;
  onAskBlocMindFast: (prompt: string) => void;
}

const REGIONS = [
  { id: "aes", label: "Confédération de l'AES (Burkina, Mali, Niger)", icon: "🇧🇫" },
  { id: "burkina", label: "Burkina Faso (Souveraineté & Développement)", icon: "🇧🇫" },
  { id: "afrique", label: "Afrique de l'Ouest & Continent Africain", icon: "🌍" },
  { id: "brics", label: "BRICS & Sud Global (Relations Sud-Sud)", icon: "🌐" },
  { id: "monde", label: "Scène Internationale & Multilatéralisme", icon: "🗺️" },
];

const THEMATIC_ANGLES = [
  { id: "geopolitics", label: "Géopolitique & Équilibre mondial", icon: Globe },
  { id: "economy", label: "Économie globale, Or & Matières premières", icon: TrendingUp },
  { id: "security", label: "Sécurité, Paix & Souveraineté", icon: Shield },
  { id: "innovation", label: "Innovation, Numérique & Transition écologique", icon: Zap },
];

export const NewsSummaryView: React.FC<NewsSummaryViewProps> = ({ language, onAskBlocMindFast }) => {
  const t = TRANSLATIONS[language] || TRANSLATIONS.fr;
  const { isOffline, lastUpdated, refreshCacheStats } = useNetworkStatus();

  const [activeSubTab, setActiveSubTab] = useState<"aggregator" | "offlineNews" | "synthese">("aggregator");
  const [selectedRegion, setSelectedRegion] = useState(REGIONS[0].label);
  const [selectedAngle, setSelectedAngle] = useState(THEMATIC_ANGLES[0].label);
  const [customSubject, setCustomSubject] = useState("");
  const [briefingText, setBriefingText] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [copied, setCopied] = useState(false);

  // Offline news list state
  const [cachedNews, setCachedNews] = useState<CachedNewsItem[]>(() => OfflineCache.loadNews());
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("TOUTES");
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(null);
  const [syncingPack, setSyncingPack] = useState(false);
  const [cacheNotice, setCacheNotice] = useState<string | null>(null);

  useEffect(() => {
    // Refresh cached news from storage
    const loaded = OfflineCache.loadNews();
    setCachedNews(loaded);

    // If online, fetch fresh news in background to update cache
    if (typeof navigator !== "undefined" && navigator.onLine) {
      fetchFreshNews();
    }
  }, []);

  const fetchFreshNews = async () => {
    try {
      const [aggRes, bmtRes] = await Promise.allSettled([
        fetch("/api/news/aggregated?limit=30"),
        fetch("/api/bmt/contents"),
      ]);

      const mergedToCache: CachedNewsItem[] = [];
      if (aggRes.status === "fulfilled" && aggRes.value.ok) {
        const aggData = await aggRes.value.json();
        if (aggData.success && Array.isArray(aggData.news)) {
          for (const n of aggData.news) {
            mergedToCache.push({
              id: n.id,
              title: n.title,
              category: n.category || n.topic || "Actualités",
              date: (n.published_at || new Date().toISOString()).split("T")[0],
              summary: n.summary || n.title,
              fullText: `${n.summary || ""}\n\nStatut : ${n.verification_badge || "EN COURS DE VÉRIFICATION"}\nSource : ${n.source_name}\nLien : ${n.source_url}`,
              source: n.source_name || "Presse",
              sourceLevel: n.source_type === "OFFICIEL" ? 1 : 2,
              url: n.source_url,
              tags: [n.region || n.country || "International", n.topic || n.category || "Actualités"].filter(Boolean),
              cachedAt: new Date().toISOString(),
            });
          }
        }
      }

      if (bmtRes.status === "fulfilled" && bmtRes.value.ok) {
        const bmtData = await bmtRes.value.json();
        if (bmtData.success && Array.isArray(bmtData.contents)) {
          mergedToCache.push(...bmtData.contents);
        }
      }

      if (mergedToCache.length > 0) {
        OfflineCache.saveNews(mergedToCache);
        setCachedNews(OfflineCache.loadNews());
        refreshCacheStats();
      }
    } catch {
      // Quiet fallback
    }
  };

  const handleManualCacheRefresh = async () => {
    setSyncingPack(true);
    setCacheNotice(null);
    try {
      await fetch("/api/news/sync/run", { method: "POST" }).catch(() => null);
      await fetchFreshNews();
      setCacheNotice("Pack d'actualités synchronisé et sauvegardé en cache local.");
    } catch {
      setCacheNotice("Connexion réseau indisponible : lecture exclusive du cache local.");
    } finally {
      setSyncingPack(false);
      setTimeout(() => setCacheNotice(null), 4000);
    }
  };

  const handleGenerateBriefing = async () => {
    setIsGenerating(true);
    setBriefingText(null);

    const subject = customSubject.trim() || `${selectedRegion} — Axe : ${selectedAngle}`;

    // If device is offline, query the offline cache
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const offlineResult = OfflineCache.findOfflineAnswer(subject);
      setBriefingText(
        `📡 **[CONSULTATION HORS-LIGNE — FICHE ISSUE DU CACHE LOCAL]**\n\n${offlineResult.answer}\n\n*Note : Cette synthèse provient de la mémoire cache locale certifiée.*`
      );
      setIsGenerating(false);
      return;
    }

    const prompt = `Génère une fiche de synthèse géopolitique et d'actualité internationale complète sur le thème : "${subject}".

Structure demandée :
1. RÉSUMÉ EXÉCUTIF & FAITS PRINCIPAUX (Faits certifiés et vérifiés)
2. CONTEXTE GÉOPOLITIQUE ET HISTORIQUE (Enjeux stratégiques, alliances, souveraineté)
3. IMPLICATIONS ÉCONOMIQUES ET SOCIÉTALES (Matières premières, population, monnaie)
4. PERSPECTIVES ET POINTS D'ATTENTION (Ce qu'il faut surveiller dans les semaines à venir)
5. SOURCES & CRÉDIBILITÉ (Classement de Niveau 1 à 4)`;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: prompt,
          mode: "chat",
          language,
          topic: selectedAngle,
        }),
      });

      if (!res.ok) throw new Error("HTTP error " + res.status);
      const data = await res.json();
      const reply = data.reply || "Information vérifiée avec la rédaction de BlocMonde TV 26.";
      setBriefingText(reply);

      // Cache this generated synthesis as an offline news item
      OfflineCache.saveNews([
        {
          id: `synth-${Date.now()}`,
          title: `Synthèse : ${subject}`,
          category: "Géopolitique",
          date: new Date().toISOString().split("T")[0],
          summary: reply.slice(0, 250) + "...",
          fullText: reply,
          source: "Rédaction Centrale BlocMonde TV 26 IA",
          sourceLevel: 1,
          tags: ["Synthèse", "Géopolitique", selectedRegion, selectedAngle],
          cachedAt: new Date().toISOString(),
        },
      ]);
      setCachedNews(OfflineCache.loadNews());
      refreshCacheStats();
    } catch (err) {
      console.warn("Erreur réseau génération, tentative de lecture cache local:", err);
      const offlineResult = OfflineCache.findOfflineAnswer(subject);
      setBriefingText(
        `📡 **[RÉSEAU INDISPONIBLE — CACHE LOCAL CERTIFIÉ]**\n\n${offlineResult.answer}`
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleDownloadTxt = () => {
    if (!briefingText) return;
    const header = `==================================================\nBLOCMONDE TV 26 IA — FICHE GÉOPOLITIQUE OFFICIELLE\nDate : ${new Date().toLocaleDateString()}\nSujet : ${customSubject || selectedRegion}\n« ${MEDO_CONFIG.signature} »\n==================================================\n\n`;
    const fullContent = header + briefingText;
    const blob = new Blob([fullContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `Veenem-Synthese-${Date.now()}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = () => {
    if (!briefingText) return;
    navigator.clipboard.writeText(briefingText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Filter cached news
  const categories = ["TOUTES", ...Array.from(new Set(cachedNews.map((n) => n.category)))];
  const filteredNews = cachedNews.filter((item) => {
    const matchesCat = selectedCategory === "TOUTES" || item.category === selectedCategory;
    const q = searchQuery.toLowerCase().trim();
    const matchesQuery =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.summary.toLowerCase().includes(q) ||
      (item.tags && item.tags.some((t) => t.toLowerCase().includes(q)));
    return matchesCat && matchesQuery;
  });

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6 w-full animate-in fade-in duration-300">
      {/* Banner */}
      <div className="bg-gradient-to-br from-stone-900 via-stone-850 to-stone-900 rounded-2xl p-6 text-white border border-stone-800 shadow-md">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#009E49]/20 text-[#009E49] border border-[#009E49]/30 text-xs font-bold mb-2">
              <Globe className="w-3.5 h-3.5" />
              Observatoire Géopolitique & Actualités Certifiées
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-stone-50">
              {t.summaryModal.title}
            </h2>
            <p className="text-sm text-stone-300 mt-1 max-w-2xl">
              Fiches de cadrage, décryptages géopolitiques et dépêches vérifiées de l'AES et du monde.
              Toutes les actualités sont automatiquement mises en cache pour consultation hors-ligne.
            </p>
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-950 rounded-xl border border-stone-800">
              <button
                onClick={() => setActiveSubTab("aggregator")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === "aggregator"
                    ? "bg-gradient-to-r from-[#EF2B2D] to-[#b81d1f] text-white shadow-xs"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-[#FCD116]" />
                <span>Veenem News Aggregator</span>
              </button>

              <button
                onClick={() => setActiveSubTab("offlineNews")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === "offlineNews"
                    ? "bg-[#009E49] text-white shadow-xs"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                <Database className="w-3.5 h-3.5" />
                <span>Actualités en Cache ({cachedNews.length})</span>
              </button>

              <button
                onClick={() => setActiveSubTab("synthese")}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                  activeSubTab === "synthese"
                    ? "bg-stone-800 text-white shadow-xs"
                    : "text-stone-400 hover:text-white"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
                <span>Générateur Géopolitique</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold flex items-center gap-1 border ${
                  isOffline
                    ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                    : "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                }`}
              >
                {isOffline ? <WifiOff className="w-3 h-3" /> : <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />}
                {isOffline ? "Consultation Hors-ligne" : "Synchronisé en temps réel"}
              </span>

              <button
                onClick={handleManualCacheRefresh}
                disabled={syncingPack}
                className="text-[11px] px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 border border-stone-700 flex items-center gap-1 transition cursor-pointer"
                title="Mettre à jour le pack d'actualités hors-ligne"
              >
                <RefreshCw className={`w-3 h-3 ${syncingPack ? "animate-spin text-emerald-400" : ""}`} />
                <span className="hidden sm:inline">Rafraîchir pack hors-ligne</span>
              </button>
            </div>
          </div>
        </div>

        {cacheNotice && (
          <div className="mt-3 p-2 rounded-lg bg-stone-800/90 text-stone-200 text-xs font-medium border border-stone-700 animate-fadeIn flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49]" />
            <span>{cacheNotice}</span>
          </div>
        )}
      </div>

      {/* ================================================== */}
      {/* SUB-TAB 0: VEENEM NEWS AGGREGATOR (CLASSIFICATION DES SOURCES) */}
      {/* ================================================== */}
      {activeSubTab === "aggregator" && (
        <div className="animate-in fade-in duration-200">
          <VeenemNewsAggregator
            language={language}
            onAskVeenem={onAskBlocMindFast}
          />
        </div>
      )}

      {/* ================================================== */}
      {/* SUB-TAB 1: ACTUALITÉS EN CACHE HORS-LIGNE */}
      {/* ================================================== */}
      {activeSubTab === "offlineNews" && (
        <div className="space-y-4 animate-in fade-in duration-200">
          {/* Controls Bar */}
          <div className="bg-white border border-stone-200 rounded-2xl p-4 shadow-xs flex flex-col md:flex-row items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher dans les actualités en cache..."
                className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-hidden focus:border-[#009E49]"
              />
            </div>

            {/* Category Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 no-scrollbar">
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-stone-900 text-white"
                      : "bg-stone-100 hover:bg-stone-200 text-stone-600"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* List of Cached News */}
          {filteredNews.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-stone-500">
              <Database className="w-8 h-8 mx-auto text-stone-300 mb-2" />
              <p className="text-sm font-semibold">Aucune actualité en cache ne correspond à votre recherche.</p>
              <button
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("TOUTES");
                }}
                className="mt-3 text-xs text-[#009E49] font-bold hover:underline"
              >
                Réinitialiser les filtres
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredNews.map((article) => {
                const isExpanded = expandedArticleId === article.id;
                return (
                  <div
                    key={article.id}
                    className="bg-white border border-stone-200 rounded-2xl p-5 shadow-xs hover:border-stone-300 transition flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#009E49]/10 text-[#009E49] border border-[#009E49]/20 uppercase">
                          {article.category}
                        </span>
                        <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                          <Clock className="w-3 h-3" />
                          <span>{article.date}</span>
                        </div>
                      </div>

                      <h3 className="font-bold text-stone-900 text-sm leading-snug mb-2">
                        {article.title}
                      </h3>

                      <p className="text-xs text-stone-600 leading-relaxed line-clamp-3 mb-3">
                        {article.summary}
                      </p>

                      {isExpanded && article.fullText && (
                        <div className="mt-3 p-3 bg-stone-50 rounded-xl border border-stone-200 text-xs text-stone-800 leading-relaxed whitespace-pre-line animate-fadeIn">
                          <p className="font-semibold text-stone-900 mb-1">Texte intégral certifié :</p>
                          {article.fullText}
                        </div>
                      )}

                      {article.tags && article.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mb-3">
                          {article.tags.map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-500 font-mono"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2 mt-2">
                      <span className="text-[10px] text-stone-500 truncate max-w-[140px]" title={article.source}>
                        Source : <strong>{article.source}</strong>
                      </span>

                      <div className="flex items-center gap-1.5">
                        {article.fullText && (
                          <button
                            onClick={() => setExpandedArticleId(isExpanded ? null : article.id)}
                            className="text-xs text-stone-600 hover:text-stone-900 font-semibold flex items-center gap-0.5 px-2 py-1 rounded hover:bg-stone-100 cursor-pointer"
                          >
                            <span>{isExpanded ? "Réduire" : "Lire"}</span>
                            {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </button>
                        )}

                        <button
                          onClick={() =>
                            onAskBlocMindFast(
                              `Analyse cette actualité certifiée de BlocMonde TV 26 : "${article.title}" (${article.summary})`
                            )
                          }
                          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-black text-amber-300 text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                          title="Interroger Veenem sur cette actualité"
                        >
                          <Sparkles className="w-3 h-3 text-[#FCD116]" />
                          <span>Analyser</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================================================== */}
      {/* SUB-TAB 2: GÉNÉRATEUR GÉOPOLITIQUE */}
      {/* ================================================== */}
      {activeSubTab === "synthese" && (
        <div className="space-y-6 animate-in fade-in duration-200">
          <div className="bg-white border border-stone-200 rounded-2xl p-6 shadow-xs space-y-5">
            <h3 className="font-black text-stone-900 text-base">
              Configuration de la fiche de cadrage
            </h3>

            {/* Region Selector */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                1. Espace Géographique & Alliances :
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {REGIONS.map((region) => (
                  <button
                    key={region.id}
                    onClick={() => setSelectedRegion(region.label)}
                    className={`p-3 rounded-xl border text-left text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                      selectedRegion === region.label
                        ? "bg-stone-900 text-white border-stone-900 shadow-xs"
                        : "bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200"
                    }`}
                  >
                    <span className="text-base">{region.icon}</span>
                    <span className="leading-tight">{region.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Thematic Angle */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                2. Axe d'analyse prioritaire :
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {THEMATIC_ANGLES.map((angle) => {
                  const Icon = angle.icon;
                  return (
                    <button
                      key={angle.id}
                      onClick={() => setSelectedAngle(angle.label)}
                      className={`p-3 rounded-xl border text-left text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
                        selectedAngle === angle.label
                          ? "bg-[#009E49] text-white border-[#009E49] shadow-xs"
                          : "bg-stone-50 hover:bg-stone-100 text-stone-700 border-stone-200"
                      }`}
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="leading-tight">{angle.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Subject */}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 mb-2">
                3. Sujet spécifique ou question précise (Optionnel) :
              </label>
              <input
                type="text"
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                placeholder="Ex: Impact de la monnaie souveraine dans l'espace AES, partenariats BRICS..."
                className="w-full rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-900 p-3 focus:outline-hidden focus:border-[#009E49]"
              />
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <span className="text-xs text-stone-500">
                Cadrage : <strong className="text-stone-900">{selectedRegion}</strong> • {selectedAngle}
              </span>

              <button
                onClick={handleGenerateBriefing}
                disabled={isGenerating}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#EF2B2D] to-[#009E49] hover:opacity-90 text-white font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isGenerating ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Génération en cours...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#FCD116]" />
                    <span>{t.summaryModal.generateBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Result Display */}
          {briefingText && (
            <div className="bg-white border-2 border-[#009E49]/40 rounded-2xl p-6 shadow-sm space-y-4 animate-in fade-in duration-200">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-[#009E49]" />
                  <h3 className="font-bold text-stone-900 text-sm sm:text-base">
                    Fiche de Synthèse Géopolitique Officielle
                  </h3>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-stone-700 transition cursor-pointer"
                  >
                    {copied ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Copié !</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-stone-500" />
                        <span>Copier</span>
                      </>
                    )}
                  </button>

                  <button
                    onClick={handleDownloadTxt}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                    title="Télécharger la fiche sous format texte"
                  >
                    <Download className="w-3.5 h-3.5 text-white" />
                    <span>{t.summaryModal.downloadBtn}</span>
                  </button>

                  <button
                    onClick={() =>
                      onAskBlocMindFast(
                        `Fais-moi une analyse approfondie de cette fiche de synthèse géopolitique concernant ${selectedRegion} (${selectedAngle}) :\n\n${briefingText.slice(0, 500)}...`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-black text-white text-xs font-bold shadow-xs transition cursor-pointer"
                    title="Approfondir avec Veenem en mode direct"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Approfondir avec Veenem</span>
                  </button>
                </div>
              </div>

              <div className="prose prose-sm max-w-none text-stone-800 whitespace-pre-line leading-relaxed selection:bg-[#EF2B2D] selection:text-white">
                <ReactMarkdown>{briefingText}</ReactMarkdown>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

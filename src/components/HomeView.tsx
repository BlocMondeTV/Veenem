import React, { useState, useEffect } from "react";
import {
  Sparkles,
  ShieldCheck,
  Radio,
  Tv,
  Phone,
  MessageSquare,
  FileText,
  Share2,
  Download,
  AlertTriangle,
  Flame,
  CheckCircle2,
  ExternalLink,
  ChevronRight,
  TrendingUp,
  Globe,
  Zap,
  Users,
  Compass,
  ArrowRight,
  BarChart3,
  Play,
  Pause,
  Square,
  Volume2,
  Copy,
  Check,
  Bell,
  Search,
  CheckCheck,
  HelpCircle,
  Clock,
  Send,
  Smartphone,
  Info,
  Archive,
  Camera,
  Languages,
} from "lucide-react";
import { MEDO_CONFIG } from "../constants";
import { BroadcastAlert, RealAlertItem, VerificationBadgeLabel } from "../types";
import { NotificationHelper } from "../utils/notifications";
import { PWAInstallButton } from "./PWAInstallButton";
import { getAppPublicUrl, copyToClipboard } from "../utils/shareUtils";
import { cachedFetchJson } from "../utils/apiCache";
import { X } from "lucide-react";

const VeenemNewsAggregator = React.lazy(() =>
  import("./VeenemNewsAggregator").then((m) => ({ default: m.VeenemNewsAggregator }))
);

interface HomeViewProps {
  onNavigate: (tab: string) => void;
  onOpenAuth: () => void;
  onOpenShare?: () => void;
}

interface UnifiedFlashInfo {
  id: string;
  title: string;
  summary: string;
  publishedAt: string;
  sourceName: string;
  verificationBadge: VerificationBadgeLabel;
  sourceUrl?: string;
  targetTab: string;
  category?: string;
}

export const HomeView: React.FC<HomeViewProps> = ({ onNavigate, onOpenAuth, onOpenShare }) => {
  const [alerts, setAlerts] = useState<BroadcastAlert[]>([]);
  const [realFlashAlerts, setRealFlashAlerts] = useState<RealAlertItem[]>([]);
  const [news, setNews] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSample, setCopiedSample] = useState(false);
  const [consultedFlash, setConsultedFlash] = useState<UnifiedFlashInfo | null>(null);

  // Audio speech state for Category 5 test in Home
  const [audioState, setAudioState] = useState<"idle" | "playing" | "paused">("idle");

  useEffect(() => {
    let isMounted = true;
    const loadHomeData = async () => {
      try {
        const [dataAlerts, dataRealAlerts, dataNews] = await Promise.all([
          cachedFetchJson<{ success: boolean; alerts: BroadcastAlert[] }>(
            "/api/broadcast/alerts",
            { ttlMs: 15000 }
          ),
          cachedFetchJson<{ success: boolean; alerts: RealAlertItem[] }>(
            "/api/alerts/real?limit=3",
            { ttlMs: 15000 }
          ),
          cachedFetchJson<{ success: boolean; contents: any[] }>(
            "/api/bmt/contents?limit=4",
            { ttlMs: 20000 }
          ),
        ]);

        if (isMounted) {
          if (dataAlerts?.success && Array.isArray(dataAlerts.alerts)) {
            setAlerts(dataAlerts.alerts);
          }
          if (dataRealAlerts?.success && Array.isArray(dataRealAlerts.alerts)) {
            setRealFlashAlerts(dataRealAlerts.alerts);
          }
          if (dataNews?.success && Array.isArray(dataNews.contents)) {
            setNews(dataNews.contents.slice(0, 4));
          }
        }
      } catch (e) {
        console.warn("Failed to load home data", e);
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    loadHomeData();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleShareApp = async () => {
    if (onOpenShare) {
      onOpenShare();
      return;
    }
    const shareUrl = getAppPublicUrl();
    const shareData = {
      title: "VEENEM — L'intelligence au service de l'information.",
      text: "VEENEM, assistant intelligent d'information, de recherche et d'analyse géopolitique de BlocMonde TV 26. Une plateforme internationale au service de l'information, du Burkina Faso, de la Confédération de l'AES et du monde.",
      url: shareUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        // Fallback to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Ignored
    }
  };

  const handleShareWhatsApp = () => {
    const shareUrl = getAppPublicUrl();
    const text = encodeURIComponent(
      `*VEENEM — L'intelligence au service de l'information.*\nVEENEM, assistant intelligent d'information, de recherche et d'analyse géopolitique de BlocMonde TV 26. Une plateforme internationale au service de l'information, du Burkina Faso, de la Confédération de l'AES et du monde.\n\n${shareUrl}`
    );
    if (typeof window !== "undefined") {
      window.open(`https://api.whatsapp.com/send?text=${text}`, "_blank", "noopener,noreferrer");
    }
  };

  const handleShareFacebook = () => {
    const shareUrl = getAppPublicUrl();
    if (typeof window !== "undefined") {
      window.open(
        `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
        "_blank"
      );
    }
  };

  // Audio speech controls
  const handleAudioPlay = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (audioState === "paused") {
      window.speechSynthesis.resume();
      setAudioState("playing");
      return;
    }
    window.speechSynthesis.cancel();
    const speechText =
      "Bienvenue sur Veenem, l'intelligence artificielle de la plateforme média BlocMonde TV 26. Votre voix d'information souveraine, d'actualité et de vérification des faits pour le Burkina Faso, la Confédération des États du Sahel et le monde contemporain.";
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = "fr-FR";
    utterance.rate = 1.0;
    utterance.onend = () => setAudioState("idle");
    utterance.onerror = () => setAudioState("idle");
    window.speechSynthesis.speak(utterance);
    setAudioState("playing");
  };

  const handleAudioPause = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
      window.speechSynthesis.pause();
      setAudioState("paused");
    }
  };

  const handleAudioResume = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
      setAudioState("playing");
    }
  };

  const handleAudioStop = () => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    setAudioState("idle");
  };

  const handleCopyOfficialSignature = async () => {
    const text =
      "VEENEM — BlocMonde TV 26 (BMT26)\nPlateforme officielle d'information et d'intelligence artificielle souveraine.\nOuagadougou, Burkina Faso • Confédération de l'AES.\nLien : " +
      getAppPublicUrl();
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedSample(true);
      setTimeout(() => setCopiedSample(false), 2200);
    }
  };

  const activeBroadcast = alerts.find((a) => a.active);
  const latestRealAlert = realFlashAlerts[0];

  const latestFlash: UnifiedFlashInfo | null = activeBroadcast
    ? {
        id: activeBroadcast.id,
        title: activeBroadcast.title,
        summary: activeBroadcast.message,
        publishedAt: activeBroadcast.createdAt,
        sourceName: activeBroadcast.author || "Rédaction BlocMonde TV 26",
        verificationBadge: "VÉRIFIÉ",
        sourceUrl:
          activeBroadcast.url && activeBroadcast.url.startsWith("http")
            ? activeBroadcast.url
            : undefined,
        targetTab:
          activeBroadcast.url && activeBroadcast.url.startsWith("/?tab=")
            ? activeBroadcast.url.replace("/?tab=", "").split("&")[0] || "derniere_minute"
            : "derniere_minute",
        category: activeBroadcast.category,
      }
    : latestRealAlert
    ? {
        id: latestRealAlert.id,
        title: latestRealAlert.title,
        summary:
          latestRealAlert.summary && latestRealAlert.summary !== "Résumé non disponible."
            ? latestRealAlert.summary
            : "Consultez la dépêche complète auprès de la source officielle.",
        publishedAt: latestRealAlert.published_at || latestRealAlert.retrieved_at,
        sourceName: latestRealAlert.source_name || "Source identifiée",
        verificationBadge:
          latestRealAlert.verification_badge ||
          (latestRealAlert.verification_status === "disputed"
            ? "INFOX OU FAUX"
            : latestRealAlert.verification_status === "verified"
            ? "VÉRIFIÉ"
            : "EN COURS DE VÉRIFICATION"),
        sourceUrl: latestRealAlert.article_url || latestRealAlert.source_url,
        targetTab: "derniere_minute",
        category: latestRealAlert.country || latestRealAlert.category,
      }
    : null;

  const formatFlashTimestamp = (iso: string) => {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return { date: "Date récente", time: "" };
    return {
      date: dt.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }),
      time: dt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    };
  };

  return (
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-3.5 sm:py-6 space-y-5 sm:space-y-8 animate-in fade-in duration-200 overflow-x-clip">
      {/* =========================================================
          ACCUEIL OFFICIEL COURT & ACTIONS IMMÉDIATES (VEENEM — BMT26)
         ========================================================= */}
      <section className="relative rounded-2xl sm:rounded-3xl bg-stone-950 text-white overflow-hidden border border-stone-800 shadow-xl p-4 sm:p-7">
        {/* Liseré Faso tricolore au sommet */}
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-wider text-[#FCD116] font-mono">
              <Globe className="w-3.5 h-3.5 text-[#EF2B2D] shrink-0" />
              <span>VEENEM</span>
              <span className="text-stone-500">·</span>
              <span className="text-stone-200">BlocMonde TV 26</span>
            </div>

            <h1 className="text-lg sm:text-2xl lg:text-3xl font-black text-white leading-snug tracking-tight">
              Bonjour ! Je suis Veenem, votre intelligence au service de l'information.
            </h1>

            <p className="text-xs sm:text-base text-stone-300 font-semibold">
              Que souhaitez-vous faire aujourd'hui ?
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            <button
              type="button"
              onClick={handleShareApp}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-black tracking-wide uppercase flex items-center justify-center gap-2 shadow-md transition active:scale-95 cursor-pointer flex-1 sm:flex-initial whitespace-nowrap"
              title="PARTAGER VEENEM — Facebook, WhatsApp, Messenger, Telegram, SMS, Copier le lien, QR Code"
            >
              <Share2 className="w-4 h-4 shrink-0" />
              <span>PARTAGER VEENEM</span>
            </button>

            <button
              onClick={() => onNavigate("dashboard")}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-stone-950 text-xs font-black flex items-center justify-center gap-2 shadow-md transition active:scale-95 cursor-pointer flex-1 sm:flex-initial whitespace-nowrap"
              title="Accéder au Tableau de bord principal"
            >
              <BarChart3 className="w-4 h-4 shrink-0" />
              <span>Tableau de bord</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 bg-stone-900 border border-stone-800 rounded-2xl p-2 shrink-0">
              <img
                src="/logo-bmt26.png"
                alt="Logo Officiel BlocMonde TV 26"
                className="w-9 h-9 object-contain rounded-lg"
                width="36"
                height="36"
                loading="lazy"
                decoding="async"
              />
              <span className="text-[10px] font-black text-[#FCD116] uppercase font-mono pr-1">
                BMT26
              </span>
            </div>
          </div>
        </div>

        {/* =========================================================
            LES 6 ACTIONS PRINCIPALES AFFICHÉES IMMÉDIATEMENT
           ========================================================= */}
        <div className="relative z-10 mt-5 pt-4 border-t border-stone-800/80">
          <div className="text-[11px] font-black uppercase tracking-wider text-[#FCD116] mb-3 font-mono flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-[#EF2B2D] shrink-0" />
              <span>Actions Principales</span>
            </span>
            <span className="text-[10px] text-stone-400 font-normal hidden sm:inline">
              Accès immédiat
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-2.5">
            {/* 1. Poser une question */}
            <button
              onClick={() => onNavigate("chat")}
              className="p-3.5 rounded-xl bg-gradient-to-br from-[#EF2B2D] to-[#c91e20] hover:opacity-95 text-white text-left transition cursor-pointer shadow-md flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <MessageSquare className="w-5 h-5 text-[#FCD116] group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-white/80 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-black text-white leading-snug">
                Poser une question
              </span>
            </button>

            {/* 2. Faire un exposé */}
            <button
              onClick={() => {
                sessionStorage.setItem("bmt26_chat_prefill", "Préparer un exposé structuré sur : ");
                onNavigate("chat");
              }}
              className="p-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/80 hover:border-amber-400/70 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <FileText className="w-5 h-5 text-amber-400 group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-stone-100 leading-snug">
                Faire un exposé
              </span>
            </button>

            {/* 3. Rédiger un document */}
            <button
              onClick={() => {
                sessionStorage.setItem("bmt26_chat_prefill", "Rédiger un document officiel sur le sujet : ");
                onNavigate("chat");
              }}
              className="p-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/80 hover:border-blue-400/70 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <FileText className="w-5 h-5 text-blue-400 group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-stone-100 leading-snug">
                Rédiger un document
              </span>
            </button>

            {/* 4. Vérifier une information */}
            <button
              onClick={() => onNavigate("factcheck")}
              className="p-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/80 hover:border-emerald-400/70 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <ShieldCheck className="w-5 h-5 text-emerald-400 group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-stone-100 leading-snug">
                Vérifier une information
              </span>
            </button>

            {/* 5. Actualités */}
            <button
              onClick={() => onNavigate("actualites")}
              className="p-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/80 hover:border-sky-400/70 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <Globe className="w-5 h-5 text-sky-400 group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-stone-100 leading-snug">
                Actualités
              </span>
            </button>

            {/* 6. Radio / TV */}
            <button
              onClick={() => onNavigate("live")}
              className="p-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700/80 hover:border-red-400/70 text-left transition cursor-pointer shadow-xs flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <Radio className="w-5 h-5 text-[#EF2B2D] group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-bold text-stone-100 leading-snug">
                Radio / TV
              </span>
            </button>

            {/* 7. TRADUCTION MULTILINGUE */}
            <button
              onClick={() => onNavigate("translation")}
              className="col-span-2 sm:col-span-1 p-3.5 rounded-xl bg-gradient-to-br from-[#009E49] to-[#007a38] hover:opacity-95 border border-emerald-400/50 text-left transition cursor-pointer shadow-md flex flex-col justify-between gap-2.5 group min-h-[88px] active:scale-98"
            >
              <div className="flex items-center justify-between">
                <Languages className="w-5 h-5 text-[#FCD116] group-hover:scale-110 transition-transform" />
                <ArrowRight className="w-3.5 h-3.5 text-white/85 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <span className="text-xs sm:text-[13px] font-black text-white leading-snug">
                TRADUCTION MULTILINGUE
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Flash Info Réel avec Date, Heure, Source, Vérification & Bouton Consulter fonctionnel */}
      {latestFlash && (() => {
        const { date, time } = formatFlashTimestamp(latestFlash.publishedAt);
        const verifColor =
          latestFlash.verificationBadge === "VÉRIFIÉ"
            ? "text-emerald-400"
            : latestFlash.verificationBadge === "INFOX OU FAUX"
            ? "text-red-400"
            : "text-amber-300";

        return (
          <section className="bg-gradient-to-r from-red-950/50 via-stone-900 to-stone-950 rounded-2xl p-4 border border-[#EF2B2D]/40 shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono">
                  <span className="font-black uppercase tracking-wider text-[#FCD116] flex items-center gap-1.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-[#EF2B2D]" />
                    <span>FLASH INFO</span>
                  </span>
                  <span className="text-stone-600">·</span>
                  <span className={`font-black ${verifColor}`}>
                    [{latestFlash.verificationBadge}]
                  </span>
                  <span className="text-stone-600">·</span>
                  <span className="text-stone-300">
                    {date}
                    {time ? ` à ${time}` : ""}
                  </span>
                  <span className="text-stone-600">·</span>
                  <span className="text-stone-300 font-semibold truncate max-w-[200px]">
                    {latestFlash.sourceName}
                  </span>
                </div>

                <h4 className="text-sm font-black text-white leading-snug break-words">
                  {latestFlash.title}
                </h4>
                <p className="text-xs text-stone-300 line-clamp-2 break-words leading-relaxed">
                  {latestFlash.summary}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-stretch sm:self-center">
                <button
                  onClick={() => setConsultedFlash(latestFlash)}
                  className="flex-1 sm:flex-initial min-h-[42px] px-4 py-2 bg-[#EF2B2D] hover:bg-[#d82224] text-white rounded-xl text-xs font-bold whitespace-nowrap transition flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <span>Consulter</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Modal de consultation du Flash Info */}
      {consultedFlash && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setConsultedFlash(null)}
        >
          <div
            role="dialog"
            aria-label="Détail du Flash Info"
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-xl max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 animate-in fade-in slide-in-from-bottom-4 duration-200"
          >
            <div className="h-1.5 w-full flex shrink-0">
              <div className="h-full w-1/2 bg-[#EF2B2D]" />
              <div className="h-full w-1/2 bg-[#009E49]" />
            </div>

            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-3 bg-stone-50">
              <div className="min-w-0">
                <span className="text-[11px] font-black font-mono uppercase text-[#EF2B2D] tracking-wider">
                  Flash d'Information · [{consultedFlash.verificationBadge}]
                </span>
                <p className="text-xs text-stone-500 font-mono mt-0.5">
                  {formatFlashTimestamp(consultedFlash.publishedAt).date}
                  {formatFlashTimestamp(consultedFlash.publishedAt).time
                    ? ` à ${formatFlashTimestamp(consultedFlash.publishedAt).time}`
                    : ""}{" "}
                  · {consultedFlash.sourceName}
                </p>
              </div>
              <button
                onClick={() => setConsultedFlash(null)}
                aria-label="Fermer"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-stone-200/70 hover:bg-stone-200 text-stone-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto overscroll-y-contain space-y-4">
              <h3 className="text-base sm:text-lg font-black text-stone-900 leading-snug">
                {consultedFlash.title}
              </h3>
              <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                {consultedFlash.summary}
              </p>
              <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-600 space-y-1">
                <div>
                  <strong className="text-stone-900">Source :</strong> {consultedFlash.sourceName}
                </div>
                <div>
                  <strong className="text-stone-900">Statut :</strong> [
                  {consultedFlash.verificationBadge}]
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-stone-200 bg-stone-50 flex flex-wrap items-center gap-2 justify-end">
              {consultedFlash.sourceUrl && (
                <a
                  href={consultedFlash.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <span>Source originale</span>
                  <ExternalLink className="w-3.5 h-3.5 text-[#FCD116]" />
                </a>
              )}
              <button
                onClick={() => {
                  const tab = consultedFlash.targetTab || "derniere_minute";
                  setConsultedFlash(null);
                  onNavigate(tab);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Fil complet</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          CATÉGORIE 1 — VEENEM
         ========================================================= */}
      <section id="cat-veenem" className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-200 pb-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#EF2B2D] uppercase tracking-wider font-mono">
              <Sparkles className="w-4 h-4 text-[#EF2B2D]" />
              <span>CATÉGORIE 1 — VEENEM</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              Dialogue, Recherche & Vérification Souveraine
            </h2>
            <p className="text-xs text-stone-500">
              Posez vos questions, engagez un échange continu et obtenez des réponses recoupées et certifiées.
            </p>
          </div>
          <button
            onClick={() => onNavigate("chat")}
            className="text-xs font-bold text-[#EF2B2D] hover:underline hidden sm:flex items-center gap-1 cursor-pointer"
          >
            <span>Consulter VEENEM</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* 1.1 Poser une question */}
          <div
            onClick={() => onNavigate("chat")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2.5 border border-red-100 group-hover:scale-105 transition-transform">
                <Send className="w-5 h-5 text-[#EF2B2D]" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Poser une question
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Saisissez librement votre interrogation sur l'actualité, la sécurité, l'AES ou la gouvernance.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#EF2B2D]">
              <span>Écrire à VEENEM</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 1.2 Conversation avec Veenem */}
          <div
            onClick={() => onNavigate("chat")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2.5 border border-red-100 group-hover:scale-105 transition-transform">
                <Sparkles className="w-5 h-5 text-[#EF2B2D]" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Conversation avec Veenem
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Dialogue interactif en continu avec mémoire de session et adaptation au contexte de vos questions.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#EF2B2D]">
              <span>Poursuivre le fil</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 1.3 Recherche d’information */}
          <div
            onClick={() => onNavigate("chat")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2.5 border border-red-100 group-hover:scale-105 transition-transform">
                <Search className="w-5 h-5 text-[#EF2B2D]" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Recherche d’information
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Exploration approfondie des données historiques, géopolitiques et économiques sahéliennes et mondiales.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#EF2B2D]">
              <span>Rechercher</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 1.4 Réponse vérifiée */}
          <div
            onClick={() => onNavigate("chat")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#009E49] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-[#009E49] flex items-center justify-center mb-2.5 border border-emerald-100 group-hover:scale-105 transition-transform">
                <CheckCheck className="w-5 h-5 text-[#009E49]" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-[#009E49] transition-colors">
                Réponse vérifiée
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Toutes les réponses de Veenem s'appuient sur des sources officielles, la charte déontologique et les faits établis.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#009E49]">
              <span>Vérifier un fait</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 1.5 Informations récentes / actualités */}
          <div
            onClick={() => onNavigate("actualites")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-amber-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-2.5 border border-amber-100 group-hover:scale-105 transition-transform">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-amber-600 transition-colors">
                Informations récentes / actualités
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Accès direct aux dernières dépêches consolidées et mises à jour de la rédaction en temps réel.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-amber-600">
              <span>Voir les actualités</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 1.6 Vérification d’information */}
          <div
            onClick={() => onNavigate("factcheck")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2.5 border border-red-100 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-5 h-5 text-[#EF2B2D]" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Vérification d’information
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Passez toute déclaration ou rumeur au crible des algorithmes d'analyse factuelle de BlocMonde TV 26.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#EF2B2D]">
              <span>Contrôler la source</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          CATÉGORIE 2 — ACTUALITÉS & INFORMATION
         ========================================================= */}
      <section id="cat-actualites" className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-200 pb-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#009E49] uppercase tracking-wider font-mono">
              <Globe className="w-4 h-4 text-[#009E49]" />
              <span>CATÉGORIE 2 — ACTUALITÉS & INFORMATION</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              Dépêches Certifiées, Géopolitique & Sciences
            </h2>
            <p className="text-xs text-stone-500">
              Couverture de l'actualité officielle du Burkina Faso, de l'espace AES, du continent africain et du monde.
            </p>
          </div>
          <button
            onClick={() => onNavigate("actualites")}
            className="text-xs font-bold text-[#009E49] hover:underline hidden sm:flex items-center gap-1 cursor-pointer"
          >
            <span>Toutes les dépêches</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {/* 2.1 Actualités */}
          <div
            onClick={() => onNavigate("actualites")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#009E49] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#009E49] flex items-center justify-center mb-2 border border-emerald-100">
                <FileText className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#009E49] transition-colors">
                Actualités
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Le fil continu des articles rédigés et validés par les journalistes de BlocMonde TV 26.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#009E49] flex items-center justify-between">
              <span>Lire le fil</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 2.2 Informations officielles */}
          <div
            onClick={() => onNavigate("actualites")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#009E49] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#009E49] flex items-center justify-center mb-2 border border-emerald-100">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#009E49] transition-colors">
                Informations officielles
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Communiqués des gouvernements de l'AES, décrets et déclarations des institutions régaliennes.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#009E49] flex items-center justify-between">
              <span>Consulter</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 2.3 Annonces importantes */}
          <div
            onClick={() => onNavigate("derniere_minute")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2 border border-red-100">
                <Flame className="w-4 h-4 animate-pulse" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Annonces importantes
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Alertes prioritaires et décisions majeures affectant les citoyens en temps réel.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#EF2B2D] flex items-center justify-between">
              <span>Dernière minute</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 2.4 Géopolitique & Veille AES */}
          <div className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-stone-900 hover:shadow-md transition flex flex-col justify-between group">
            <div>
              <div className="w-9 h-9 rounded-xl bg-stone-100 text-stone-800 flex items-center justify-center mb-2 border border-stone-200">
                <Globe className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 transition-colors">
                Veille Médiatique AES
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                JT, communiqués officiels, radios et TV publiques & privées du Burkina Faso, Mali et Niger 24h/24.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 flex items-center justify-between gap-2 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => onNavigate("aes_media")}
                className="text-[#EF2B2D] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>En direct</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate("publications")}
                className="text-stone-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Observatoire</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* 2.5 Afrique */}
          <div
            onClick={() => onNavigate("actualites")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-emerald-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-2 border border-emerald-100 font-bold text-xs">
                🌍
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-emerald-700 transition-colors">
                Afrique
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Dynamiques politiques, économiques et culturelles de la sous-région et de tout le continent.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-emerald-700 flex items-center justify-between">
              <span>Focus Afrique</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 2.6 Monde */}
          <div
            onClick={() => onNavigate("actualites")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-blue-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2 border border-blue-100 font-bold text-xs">
                🌐
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-blue-600 transition-colors">
                Monde
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Relations internationales, émergence des BRICS et décryptage des mutations mondiales.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-blue-600 flex items-center justify-between">
              <span>International</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 2.7 Sciences et technologies */}
          <div
            onClick={() => onNavigate("chat")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-purple-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-2 border border-purple-100">
                <Zap className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-purple-600 transition-colors">
                Sciences et technologies
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Innovations agronomiques, énergie solaire, souveraineté numérique et intelligence artificielle.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-purple-600 flex items-center justify-between">
              <span>Explorer</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          CATÉGORIE 3 — VÉRIFICATION
         ========================================================= */}
      <section id="cat-verification" className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-200 pb-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-[#EF2B2D] uppercase tracking-wider font-mono">
              <ShieldCheck className="w-4 h-4 text-[#EF2B2D]" />
              <span>CATÉGORIE 3 — VÉRIFICATION</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              Traque des Rumeurs, Fact-Checking & Statuts Déontologiques
            </h2>
            <p className="text-xs text-stone-500">
              Vérifiez la véracité de n'importe quel texte ou message viral avant de le partager.
            </p>
          </div>
          <button
            onClick={() => onNavigate("factcheck")}
            className="text-xs font-bold text-[#EF2B2D] hover:underline hidden sm:flex items-center gap-1 cursor-pointer"
          >
            <span>Espace Fact-Check</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* 3.1 Vérifier une information */}
          <div
            onClick={() => onNavigate("factcheck")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2.5 border border-red-100 group-hover:scale-105 transition-transform">
                <ShieldCheck className="w-5 h-5 text-[#EF2B2D]" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Vérifier une information
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Soumettez une déclaration, un chiffre ou un extrait de presse pour analyse rigoureuse.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-[#EF2B2D]">
              <span>Lancer la vérification</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 3.2 Vérifier une rumeur */}
          <div
            onClick={() => onNavigate("factcheck")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-amber-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-2.5 border border-amber-100 group-hover:scale-105 transition-transform">
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              </div>
              <h3 className="font-black text-sm text-stone-900 group-hover:text-amber-600 transition-colors">
                Vérifier une rumeur
              </h3>
              <p className="text-xs text-stone-500 mt-1 leading-relaxed">
                Collez un message viral circulant sur WhatsApp ou les réseaux sociaux pour obtenir le verdict.
              </p>
            </div>
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between text-xs font-bold text-amber-600">
              <span>Auditer la rumeur</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </div>
          </div>

          {/* 3.3 Statuts de vérification réels */}
          <div className="bg-white rounded-2xl p-4 border border-stone-200 flex flex-col justify-between">
            <div>
              <span className="text-[11px] font-mono font-bold text-stone-400 uppercase tracking-wider block mb-1">
                Barème Déontologique
              </span>
              <h3 className="font-black text-sm text-stone-900 mb-2">
                Les 3 Statuts Officiels Veenem
              </h3>
              <div className="space-y-2 text-xs">
                {/* Statut VÉRIFIÉ */}
                <div className="flex items-center justify-between p-2 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="flex items-center gap-1.5 font-black text-emerald-800">
                    <CheckCircle2 className="w-4 h-4 text-[#009E49]" />
                    <span>Statut : VÉRIFIÉ</span>
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    Recoupé & Vrai
                  </span>
                </div>

                {/* Statut INFOX OU FAUX */}
                <div className="flex items-center justify-between p-2 rounded-xl bg-red-50 border border-red-200">
                  <span className="flex items-center gap-1.5 font-black text-red-800">
                    <AlertTriangle className="w-4 h-4 text-[#EF2B2D]" />
                    <span>Statut : INFOX OU FAUX</span>
                  </span>
                  <span className="text-[10px] font-bold text-red-700 bg-red-100 px-2 py-0.5 rounded-full">
                    Démenti & Faux
                  </span>
                </div>

                {/* Statut EN COURS */}
                <div className="flex items-center justify-between p-2 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="flex items-center gap-1.5 font-black text-amber-800">
                    <Clock className="w-4 h-4 text-amber-600" />
                    <span>Statut : EN COURS</span>
                  </span>
                  <span className="text-[10px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                    Investigation
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          CATÉGORIE 4 — DIRECT
         ========================================================= */}
      <section id="cat-direct" className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-200 pb-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-600 uppercase tracking-wider font-mono">
              <Radio className="w-4 h-4 text-amber-600 animate-pulse" />
              <span>CATÉGORIE 4 — DIRECT</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              Radio, Télévision & Diffusion en Continu
            </h2>
            <p className="text-xs text-stone-500">
              Flux audiovisuels en temps réel, duplex d'antenne et contenus multimédias disponibles.
            </p>
          </div>
          <button
            onClick={() => onNavigate("live")}
            className="text-xs font-bold text-amber-600 hover:underline hidden sm:flex items-center gap-1 cursor-pointer"
          >
            <span>Accéder au direct</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
          {/* 4.1 Radio */}
          <div
            onClick={() => onNavigate("live")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-amber-500 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-2 border border-amber-100">
                <Radio className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-amber-600 transition-colors">
                Radio
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Flux audio en direct de BlocMonde TV 26, revues de presse vocales et chroniques sahéliennes.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-amber-600 flex items-center justify-between">
              <span>Écouter le flux</span>
              <Play className="w-3.5 h-3.5 fill-current" />
            </div>
          </div>

          {/* 4.2 Télévision */}
          <div
            onClick={() => onNavigate("live")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2 border border-red-100">
                <Tv className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Télévision
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Antenne vidéo principale de la chaîne BlocMonde TV 26 depuis Ouagadougou.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#EF2B2D] flex items-center justify-between">
              <span>Regarder la TV</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 4.3 Direct */}
          <div
            onClick={() => onNavigate("live")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-amber-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-2 border border-amber-100">
                <Flame className="w-4 h-4 animate-pulse" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-amber-600 transition-colors">
                Direct
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Événements d'État en temps réel, allocutions et conférences de presse en continu.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-amber-600 flex items-center justify-between">
              <span>Suivre le direct</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 4.4 Diffusion en direct */}
          <div
            onClick={() => onNavigate("live")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-emerald-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2 border border-emerald-100">
                <Globe className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-emerald-600 transition-colors">
                Diffusion en direct
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Multi-plateformes streaming sécurisé et duplex régie sans coupure.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-emerald-600 flex items-center justify-between">
              <span>Réseau streaming</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 4.5 Contenus disponibles */}
          <div
            onClick={() => onNavigate("videos")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-purple-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center mb-2 border border-purple-100">
                <Play className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-purple-600 transition-colors">
                Contenus disponibles
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Archives vidéo, éditions JT complètes et reportages exclusifs en replay intégral.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-purple-600 flex items-center justify-between">
              <span>Voir les vidéos</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          CATÉGORIE 5 — OUTILS VEENEM
         ========================================================= */}
      <section id="cat-outils-veenem" className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-200 pb-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-purple-600 uppercase tracking-wider font-mono">
              <Volume2 className="w-4 h-4 text-purple-600" />
              <span>CATÉGORIE 5 — OUTILS VEENEM</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              Lecture Vocale, Copie, Partage Réseaux & Export PDF
            </h2>
            <p className="text-xs text-stone-500">
              Outils opérationnels pour exploiter, écouter, exporter et diffuser les réponses et informations.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {/* 5.1 Outil Audio : Lecture, Pause, Reprendre, Arrêter */}
          <div className="bg-white rounded-2xl p-4 border-2 border-purple-200 shadow-sm flex flex-col justify-between sm:col-span-2">
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center font-bold border border-purple-100">
                    <Volume2 className="w-5 h-5 text-purple-600" />
                  </div>
                  <div>
                    <h3 className="font-black text-sm text-stone-900">
                      Lecteur Vocal Intégré Veenem
                    </h3>
                    <span className="text-[11px] text-stone-500">
                      Synthèse vocale haute clarté sur n'importe quelle réponse
                    </span>
                  </div>
                </div>
                {/* État audio */}
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded-full font-bold ${
                    audioState === "playing"
                      ? "bg-emerald-100 text-emerald-800 animate-pulse"
                      : audioState === "paused"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-stone-100 text-stone-600"
                  }`}
                >
                  {audioState === "playing"
                    ? "En lecture..."
                    : audioState === "paused"
                    ? "En pause"
                    : "Prêt"}
                </span>
              </div>

              <p className="text-xs text-stone-600 leading-relaxed mb-3">
                Pilotez la lecture audio avec les commandes ci-dessous :
              </p>

              {/* Boutons audio demandés : Lecture, Pause, Reprendre, Arrêter */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {/* Lecture audio */}
                <button
                  onClick={handleAudioPlay}
                  className="px-3 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer min-h-[40px]"
                  title="Lecture audio de la réponse"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Lecture</span>
                </button>

                {/* Pause audio */}
                <button
                  onClick={handleAudioPause}
                  disabled={audioState !== "playing"}
                  className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer min-h-[40px]"
                  title="Pause audio"
                >
                  <Pause className="w-3.5 h-3.5 fill-current" />
                  <span>Pause</span>
                </button>

                {/* Reprendre */}
                <button
                  onClick={handleAudioResume}
                  disabled={audioState !== "paused"}
                  className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer min-h-[40px]"
                  title="Reprendre la lecture"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Reprendre</span>
                </button>

                {/* Arrêter */}
                <button
                  onClick={handleAudioStop}
                  disabled={audioState === "idle"}
                  className="px-3 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-40 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer min-h-[40px]"
                  title="Arrêter la lecture"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Arrêter</span>
                </button>
              </div>
            </div>
          </div>

          {/* 5.2 Copier avec signature officielle */}
          <div
            onClick={handleCopyOfficialSignature}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-stone-800 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-stone-100 text-stone-800 flex items-center justify-center mb-2 border border-stone-200">
                {copiedSample ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-stone-800 transition-colors">
                Copier
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Copiez le texte avec signature légale et date d'authentification certifiée BlocMonde TV 26.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-stone-800 flex items-center justify-between">
              <span>{copiedSample ? "Texte copié !" : "Copier le texte"}</span>
              <Copy className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 5.3 Partager universel */}
          <div
            onClick={handleShareApp}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-emerald-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-[#009E49] flex items-center justify-center mb-2 border border-emerald-100">
                <Share2 className="w-4 h-4 text-[#009E49]" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#009E49] transition-colors">
                Partager
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Partagez l'application ou l'analyse via les outils système natifs de votre appareil.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#009E49] flex items-center justify-between">
              <span>Partager</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 5.4 WhatsApp */}
          <div
            onClick={handleShareWhatsApp}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-emerald-500 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2 border border-emerald-100 font-bold text-xs">
                WA
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-emerald-600 transition-colors">
                WhatsApp
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Envoyez directement à vos contacts et groupes WhatsApp avec message prêt et lien vérifié.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-emerald-600 flex items-center justify-between">
              <span>Envoyer sur WhatsApp</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 5.5 Facebook */}
          <div
            onClick={handleShareFacebook}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-blue-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2 border border-blue-100 font-bold text-xs">
                FB
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-blue-600 transition-colors">
                Facebook
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Partagez sur votre journal ou dans votre communauté Facebook en un clic.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-blue-600 flex items-center justify-between">
              <span>Partager sur Facebook</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 🎨 Studio Photo Professionnel & Retouche d'Art */}
          <div
            onClick={() => onNavigate("studio")}
            className="bg-gradient-to-br from-stone-900 to-stone-950 text-white rounded-2xl p-4 border border-[#E0AC00]/40 hover:border-[#E0AC00] hover:shadow-xl transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
          >
            <div className="absolute top-0 right-0 w-24 h-24 bg-[#E0AC00]/10 rounded-full blur-xl pointer-events-none" />
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="w-9 h-9 rounded-xl bg-[#E0AC00]/20 text-[#E0AC00] flex items-center justify-center border border-[#E0AC00]/30">
                  <Camera className="w-4 h-4 text-[#E0AC00]" />
                </div>
                <span className="text-[9px] font-black tracking-wider uppercase px-2 py-0.5 rounded-full bg-[#E0AC00] text-black">
                  NOUVEAU IA
                </span>
              </div>
              <h3 className="font-black text-xs sm:text-sm text-white group-hover:text-[#E0AC00] transition-colors">
                Studio Photo & Retouche Pro
              </h3>
              <p className="text-[11px] text-stone-300 mt-1 leading-relaxed">
                Transformez vos portraits en clichés de photographe professionnel (Hasselblad, éclairage 3 points, styles souverains AES).
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-800 text-[11px] font-bold text-[#E0AC00] flex items-center justify-between">
              <span>Ouvrir le Studio Photo</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 5.6 Export PDF */}
          <div
            onClick={() => onNavigate("chat")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2 border border-red-100">
                <FileText className="w-4 h-4 text-[#EF2B2D]" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Export PDF
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Générez des rapports imprimables aux couleurs et en-têtes officiels de BlocMonde TV 26.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#EF2B2D] flex items-center justify-between">
              <span>Dans VEENEM</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 5.7 Télécharger l'application */}
          <div
            onClick={() => onNavigate("download")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-stone-900 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-stone-100 text-stone-900 flex items-center justify-center mb-2 border border-stone-200">
                <Download className="w-4 h-4 text-stone-900" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-stone-900 transition-colors">
                Télécharger l'application
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Installation certifiée PWA Android, iPhone/iPad et ordinateur avec icône d'accueil.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-stone-900 flex items-center justify-between">
              <span>Page de téléchargement</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          CATÉGORIE 6 — CITOYENNETÉ & SERVICES
         ========================================================= */}
      <section id="cat-citoyennete" className="space-y-3">
        <div className="flex items-center justify-between border-b border-stone-200 pb-2">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-blue-600 uppercase tracking-wider font-mono">
              <Users className="w-4 h-4 text-blue-600" />
              <span>CATÉGORIE 6 — SERVICES & CITOYENNETÉ</span>
            </div>
            <h2 className="text-base sm:text-lg font-black text-stone-900 mt-0.5">
              Messagerie, Signalement de Terrain, Standard & Alertes
            </h2>
            <p className="text-xs text-stone-500">
              Liaison directe entre les citoyens, la rédaction de BlocMonde TV 26 et les services d'urgence.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* 6.1 Messagerie citoyenne */}
          <div
            onClick={() => onNavigate("messaging")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-blue-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2 border border-blue-100">
                <MessageSquare className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-blue-600 transition-colors">
                Messagerie citoyenne
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Échangez en direct avec le desk d'information et transmettez des témoignages vérifiés.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-blue-600 flex items-center justify-between">
              <span>Ouvrir la messagerie</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 6.2 Signalement de terrain */}
          <div
            onClick={() => onNavigate("tv")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-[#EF2B2D] hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center mb-2 border border-red-100">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-[#EF2B2D] transition-colors">
                Signalement de terrain
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Signalez un événement local, une alerte sécuritaire ou une anomalie avec géolocalisation.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-[#EF2B2D] flex items-center justify-between">
              <span>Signaler un fait</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 6.3 Appels & standard régie */}
          <div
            onClick={() => onNavigate("calls")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-emerald-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2 border border-emerald-100">
                <Phone className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-emerald-600 transition-colors">
                Appels & Standard Ouaga
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Hotlines directes de la rédaction à Ouagadougou et assistance vocale instantanée.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-emerald-600 flex items-center justify-between">
              <span>Joindre la régie</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>

          {/* 6.4 Alertes push d'urgence & Cache local */}
          <div
            onClick={() => onNavigate("alerts")}
            className="bg-white rounded-2xl p-4 border border-stone-200 hover:border-amber-600 hover:shadow-md transition cursor-pointer flex flex-col justify-between group"
          >
            <div>
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-2 border border-amber-200">
                <Bell className="w-4 h-4" />
              </div>
              <h3 className="font-black text-xs sm:text-sm text-stone-900 group-hover:text-amber-700 transition-colors">
                Alertes & Mode Hors-ligne
              </h3>
              <p className="text-[11px] text-stone-500 mt-1 leading-relaxed">
                Réception des notifications push d'urgence et consultation du cache local sans connexion.
              </p>
            </div>
            <div className="mt-2.5 pt-2 border-t border-stone-100 text-[11px] font-bold text-amber-700 flex items-center justify-between">
              <span>Gérer les alertes</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </div>
          </div>
        </div>
      </section>

      {/* =========================================================
          SECTION DYNAMIQUE : VEENEM NEWS AGGREGATOR
         ========================================================= */}
      <section className="space-y-4">
        <React.Suspense
          fallback={
            <div className="p-6 rounded-2xl bg-white border border-stone-200 text-center text-stone-500 text-xs">
              <div className="w-5 h-5 border-2 border-stone-300 border-t-[#009E49] rounded-full animate-spin mx-auto mb-2" />
              Chargement du fil d'actualités certifié...
            </div>
          }
        >
          <VeenemNewsAggregator
            language="fr"
            onAskVeenem={(prompt) => {
              if (prompt) {
                sessionStorage.setItem("bmt26_chat_prefill", prompt);
              }
              onNavigate("chat");
            }}
          />
        </React.Suspense>
      </section>

      {/* =========================================================
          INSTALLATION PWA & ENGAGEMENT SOUVERAIN
         ========================================================= */}
      <section className="bg-gradient-to-r from-stone-900 to-stone-950 text-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 border border-stone-800 shadow-xl space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
          <div className="space-y-3">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#FCD116] bg-white/10 px-2.5 py-0.5 rounded-full inline-block">
              Installation & Mobilité
            </span>
            <h3 className="text-lg sm:text-2xl font-black text-white">
              Installez <strong className="font-black text-white">Veenem</strong> sur votre smartphone
            </h3>
            <p className="text-xs text-stone-300 leading-relaxed">
              Profitez d'un accès instantané sur Android (Chrome), iPhone/iPad (Safari) ou ordinateur. Véritable Progressive Web App certifiée avec icône officielle <strong>BlocMonde TV 26</strong> sur votre écran d'accueil.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <PWAInstallButton compact={false} className="py-2.5 px-4 text-xs min-h-[44px]" />
              <button
                type="button"
                onClick={handleShareApp}
                className="py-2.5 px-4 bg-[#009E49] hover:bg-[#00853e] text-white rounded-xl text-xs font-black uppercase tracking-wide transition flex items-center gap-1.5 border border-emerald-500/40 cursor-pointer min-h-[44px]"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>PARTAGER VEENEM</span>
              </button>
            </div>
          </div>

          <div className="bg-stone-950 p-4 rounded-2xl border border-stone-800 space-y-2 text-xs text-stone-300">
            <div className="flex items-center gap-2 font-bold text-white text-xs pb-1 border-b border-stone-800">
              <ShieldCheck className="w-4 h-4 text-[#009E49]" />
              <span>Engagement Déontologique & Souveraineté</span>
            </div>
            <ul className="space-y-1.5 text-[11px] text-stone-400">
              <li className="flex items-center gap-2">
                <span className="text-[#009E49]">✓</span>
                <span>Zéro donnée fictive : réponses IA connectées à la supervision réelle.</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-[#009E49]">✓</span>
                <span>Mode Invité direct sans inscription obligatoire ni blocage.</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-[#009E49]">✓</span>
                <span>Codes USSD certifiés Orange Burkina Faso intégrés.</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-[#009E49]">✓</span>
                <span>Vérification systématique des faits et traque des infox.</span>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};

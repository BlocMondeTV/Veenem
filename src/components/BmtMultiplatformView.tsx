import React, { useState, useEffect } from "react";
import {
  Smartphone,
  Layers,
  Code,
  Share2,
  Tv,
  CheckCircle2,
  ExternalLink,
  ShieldAlert,
  Send,
  Sparkles,
  FileText,
  Copy,
  Terminal,
  Download,
  Search,
  Globe,
  Database,
  Radio,
  Clock,
  ArrowRight,
  Bell,
  Check,
} from "lucide-react";
import { BmtContent, SocialPlatform } from "../types";
import { MEDO_CONFIG } from "../constants";
import { NotificationHelper } from "../utils/notifications";

interface BmtMultiplatformViewProps {
  onQuickQuery: (query: string, mode?: any) => void;
}

export const BmtMultiplatformView: React.FC<BmtMultiplatformViewProps> = ({ onQuickQuery }) => {
  const [subTab, setSubTab] = useState<"bmt_portal" | "widget_embed" | "android_play" | "bmt_contents" | "api_docs">("bmt_portal");
  const [bmtArticles, setBmtArticles] = useState<BmtContent[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingArticles, setLoadingArticles] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Widget interactive state
  const [widgetQuestion, setWidgetQuestion] = useState("");
  const [widgetResponse, setWidgetResponse] = useState<string | null>(null);
  const [widgetLoading, setWidgetLoading] = useState(false);

  // Simulated BMT Portal state
  const [portalDrawerOpen, setPortalDrawerOpen] = useState(false);

  useEffect(() => {
    fetchBmtContents();
  }, []);

  const fetchBmtContents = async (search?: string) => {
    setLoadingArticles(true);
    try {
      const url = search
        ? `/api/bmt/contents?q=${encodeURIComponent(search)}`
        : "/api/bmt/contents";
      const res = await fetch(url);
      const data = await res.json();
      if (data.success) {
        setBmtArticles(data.contents);
      }
    } catch (e) {
      console.error("Error loading BMT contents:", e);
    } finally {
      setLoadingArticles(false);
    }
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCode(id);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleWidgetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!widgetQuestion.trim() || widgetLoading) return;

    setWidgetLoading(true);
    setWidgetResponse(null);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: widgetQuestion.trim(),
          mode: "chat",
        }),
      });
      const data = await res.json();
      setWidgetResponse(data.reply || "Réponse non disponible.");
    } catch (err: any) {
      setWidgetResponse("Erreur de connexion au backend Veenem.");
    } finally {
      setWidgetLoading(false);
    }
  };

  const widgetEmbedCode = `<!-- MEDO — BlocMonde TV 26 Widget Intégrable v3.0 -->
<div id="medo-bmt26-widget"></div>
<script src="${window.location.origin}/medo-widget.js" async></script>
<script>
  window.addEventListener('DOMContentLoaded', () => {
    MedoWidget.init({
      container: '#medo-bmt26-widget',
      apiEndpoint: '${window.location.origin}/api/medo/chat',
      appUrl: '${window.location.origin}'
    });
  });
</script>`;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-850 to-stone-900 text-white p-5 sm:p-6 rounded-2xl border border-stone-700 shadow-md">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#EF2B2D] text-white">
                Multiplateforme v2.0
              </span>
              <span className="text-xs text-[#FCD116] font-semibold">
                Architecture Unique & Centralisée
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight flex items-center gap-2">
              <span>Écosystème Veenem — BlocMonde TV 26</span>
            </h2>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
              Déploiement synchronisé sur le Web, Android natif, PWA installable, Widget intégrable et portail officiel BMT26. Même base de données, même déontologie, même intelligence artificielle.
            </p>
          </div>

          {/* Sub Navigation */}
          <div className="flex flex-wrap gap-1.5 p-1 bg-stone-950/80 rounded-xl border border-stone-800 self-start md:self-auto">
            <button
              onClick={() => setSubTab("bmt_portal")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === "bmt_portal"
                  ? "bg-[#EF2B2D] text-white shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Tv className="w-3.5 h-3.5" />
              <span>Portail BMT26</span>
            </button>

            <button
              onClick={() => setSubTab("widget_embed")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === "widget_embed"
                  ? "bg-[#009E49] text-white shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Widget Veenem</span>
            </button>

            <button
              onClick={() => setSubTab("android_play")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === "android_play"
                  ? "bg-[#FCD116] text-stone-950 shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android & Google Play</span>
            </button>

            <button
              onClick={() => setSubTab("bmt_contents")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === "bmt_contents"
                  ? "bg-stone-700 text-white shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>Contenus BMT26 ({bmtArticles.length})</span>
            </button>

            <button
              onClick={() => setSubTab("api_docs")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                subTab === "api_docs"
                  ? "bg-stone-700 text-white shadow-xs"
                  : "text-stone-400 hover:text-white"
              }`}
            >
              <Code className="w-3.5 h-3.5" />
              <span>API Endpoints</span>
            </button>
          </div>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 1. PORTAIL BMT26 & ACCÈS DIRECT « VEENEM »                  */}
      {/* ============================================================ */}
      {subTab === "bmt_portal" && (
        <div className="space-y-6">
          <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-stone-900 flex items-center gap-2">
                  <Tv className="w-4 h-4 text-[#EF2B2D]" />
                  Portail Officiel d'Accès VEENEM — BlocMonde TV 26
                </h3>
                <p className="text-xs text-stone-600">
                  Accédez directement aux fonctions souveraines de VEENEM : actualités certifiées, vérification des faits, analyses géopolitiques et rédaction journalistique.
                </p>
              </div>

              <button
                onClick={() => onQuickQuery("Bonjour VEENEM, présentez-moi les actualités certifiées du jour.")}
                className="px-4 py-2 bg-gradient-to-r from-[#EF2B2D] to-[#009E49] text-white font-bold text-xs rounded-xl shadow-xs hover:opacity-90 transition flex items-center gap-2 cursor-pointer self-start sm:self-auto"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
                <span>Consulter VEENEM</span>
              </button>
            </div>

            {/* Official BMT26 Header Banner */}
            <div className="border border-stone-200 rounded-xl overflow-hidden bg-stone-900 text-white">
              <div className="bg-stone-950 px-4 py-2.5 border-b border-stone-800 flex items-center justify-between text-xs">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2 font-black text-sm tracking-wide">
                    <span className="text-[#EF2B2D]">BLOC</span>
                    <span className="text-white">MONDE</span>
                    <span className="text-[#009E49]">TV 26</span>
                  </div>
                  <span className="text-stone-500 hidden sm:inline">|</span>
                  <span className="text-[11px] text-stone-400 hidden sm:inline">
                    Le média panafricain patriotique
                  </span>
                </div>

                {/* The Official VEENEM Access Point */}
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onQuickQuery("Consulter les actualités vérifiées du jour")}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#EF2B2D] to-[#c71e20] hover:from-[#d62022] hover:to-[#a9181a] text-white font-bold text-xs shadow-md border border-[#FCD116]/40 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>VEENEM</span>
                    <span className="text-[10px] bg-black/30 px-1 py-0.2 rounded font-mono">
                      OFFICIEL
                    </span>
                  </button>

                  <div className="text-stone-400 text-xs hidden md:flex items-center gap-3">
                    <span>Direct</span>
                    <span>Actualités</span>
                    <span>AES</span>
                    <span>Replay</span>
                  </div>
                </div>
              </div>

              {/* Portal Content Preview */}
              <div className="p-4 grid grid-cols-1 md:grid-cols-3 gap-3 bg-stone-900">
                <div className="md:col-span-2 bg-stone-950 p-4 rounded-xl border border-stone-800 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#EF2B2D]">
                    À la Une • Confédération AES
                  </span>
                  <h4 className="text-sm font-bold text-white">
                    Consolidation de la souveraineté économique et militaire du Sahel
                  </h4>
                  <p className="text-xs text-stone-400 leading-relaxed">
                    Les Chefs d'État de l'Alliance des États du Sahel réaffirment leur détermination à bâtir un espace de prospérité partagée et d'autonomie stratégique.
                  </p>
                  <div className="pt-2 flex items-center gap-2">
                    <button
                      onClick={() => onQuickQuery("Que dit BlocMonde TV 26 sur la confédération de l'AES ?")}
                      className="text-xs font-semibold text-[#FCD116] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      Demander l'analyse à VEENEM
                    </button>
                  </div>
                </div>

                <div className="bg-stone-950 p-4 rounded-xl border border-stone-800 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#009E49]">
                    Fact-Check BMT26
                  </span>
                  <h4 className="text-xs font-bold text-white">
                    Traque des fausses rumeurs sur les réseaux sociaux
                  </h4>
                  <p className="text-[11px] text-stone-400">
                    Notre cellule de vérification en continu veille à la transparence des faits.
                  </p>
                  <button
                    onClick={() => onQuickQuery("Vérifier une rumeur concernant le Burkina Faso", "factcheck")}
                    className="w-full py-1.5 mt-1 bg-stone-800 hover:bg-stone-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-3 h-3 text-[#EF2B2D]" />
                    Vérifier une info
                  </button>
                </div>
              </div>
            </div>

            {/* Portal Action Panel */}
            <div className="border border-stone-200 bg-stone-50 p-4 rounded-xl space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-stone-200">
                <div className="flex items-center gap-2">
                  <img
                    src="/logo-bmt26.png"
                    alt="Logo BlocMonde TV 26"
                    className="w-6 h-6 rounded-md object-contain"
                  />
                  <span className="font-extrabold text-xs text-stone-900">
                    Accès Rapide Opérationnel VEENEM — BlocMonde TV 26
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <button
                  onClick={() => onQuickQuery("Poser une question générale sur le Burkina Faso")}
                  className="p-2.5 bg-white rounded-lg border border-stone-200 hover:border-[#009E49] text-stone-800 font-semibold text-left transition cursor-pointer"
                >
                  💬 Poser une question
                </button>
                <button
                  onClick={() => onQuickQuery("Vérifier une information urgente", "factcheck")}
                  className="p-2.5 bg-white rounded-lg border border-stone-200 hover:border-[#EF2B2D] text-stone-800 font-semibold text-left transition cursor-pointer"
                >
                  🔍 Vérifier une info
                </button>
                <button
                  onClick={() => onQuickQuery("Que dit BlocMonde TV 26 sur la souveraineté alimentaire ?")}
                  className="p-2.5 bg-white rounded-lg border border-stone-200 hover:border-[#FCD116] text-stone-800 font-semibold text-left transition cursor-pointer"
                >
                  🇧🇫 Que dit BMT26 ?
                </button>
                <button
                  onClick={() => onQuickQuery("Rédiger un article sur la rentrée de l'AES", "journaliste")}
                  className="p-2.5 bg-white rounded-lg border border-stone-200 hover:border-[#009E49] text-stone-800 font-semibold text-left transition cursor-pointer"
                >
                  ✍️ Rédiger un article
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 2. WIDGET Veenem RÉUTILISABLE                         */}
      {/* ============================================================ */}
      {subTab === "widget_embed" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Interactive Widget Simulator */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#009E49]" />
                  Aperçu du Widget Autonome
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800">
                  Connecté au backend réel
                </span>
              </div>

              {/* The Actual Simulated Widget Box */}
              <div className="border border-stone-300 rounded-2xl p-4 bg-stone-900 text-white shadow-lg space-y-3">
                <div className="flex items-center justify-between border-b border-stone-800 pb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-5 h-5 rounded bg-[#EF2B2D] flex items-center justify-center text-[10px] font-black">
                      🇧🇫
                    </div>
                    <span className="font-extrabold text-xs text-white">
                      Veenem — BlocMonde TV 26
                    </span>
                  </div>
                  <span className="text-[10px] text-[#FCD116] font-semibold">Base44 / Web</span>
                </div>

                <form onSubmit={handleWidgetSubmit} className="space-y-2">
                  <div className="relative">
                    <input
                      type="text"
                      value={widgetQuestion}
                      onChange={(e) => setWidgetQuestion(e.target.value)}
                      placeholder="Posez votre question à Veenem..."
                      className="w-full bg-stone-950 border border-stone-700 rounded-xl px-3 py-2 text-xs text-white placeholder-stone-500 focus:outline-hidden focus:border-[#009E49]"
                    />
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setWidgetQuestion("Que dit BlocMonde TV 26 sur l'autosuffisance ?")}
                        className="text-[10px] px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 transition"
                      >
                        Que dit BMT26 ?
                      </button>
                      <button
                        type="button"
                        onClick={() => setWidgetQuestion("Vérifier : l'AES a-t-elle annoncé une monnaie commune ?")}
                        className="text-[10px] px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 transition"
                      >
                        Vérifier info
                      </button>
                    </div>

                    <button
                      type="submit"
                      disabled={widgetLoading || !widgetQuestion.trim()}
                      className="px-3 py-1.5 bg-[#009E49] hover:bg-[#00873e] text-white font-bold text-xs rounded-lg disabled:opacity-50 flex items-center gap-1 transition"
                    >
                      <Send className="w-3 h-3" />
                      <span>{widgetLoading ? "Recherche..." : "Envoyer"}</span>
                    </button>
                  </div>
                </form>

                {widgetResponse && (
                  <div className="mt-3 p-3 bg-stone-950 rounded-xl border border-stone-800 text-xs text-stone-200 max-h-48 overflow-y-auto space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[10px] text-[#009E49] font-bold">
                      <CheckCircle2 className="w-3 h-3" />
                      Réponse Certifiée Veenem
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed text-[11px] text-stone-300">
                      {widgetResponse}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Embed Code & Integration Instructions */}
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                  <Code className="w-4 h-4 text-stone-700" />
                  Code d'Intégration du Widget (Site BMT26 & Partenaires)
                </h3>
                <button
                  onClick={() => handleCopy(widgetEmbedCode, "widget-code")}
                  className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{copiedCode === "widget-code" ? "Copié !" : "Copier le code"}</span>
                </button>
              </div>

              <p className="text-xs text-stone-600 leading-relaxed">
                Insérez cet extrait HTML/JavaScript dans n'importe quel gabarit de page ou CMS de BlocMonde TV 26 pour faire apparaître le widget compact réactif.
              </p>

              <pre className="p-3.5 bg-stone-950 text-stone-200 rounded-xl text-xs font-mono overflow-x-auto border border-stone-800 leading-relaxed">
                {widgetEmbedCode}
              </pre>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                  <span className="font-bold text-stone-900 block mb-1">
                    ✓ Sécurité Côté Serveur
                  </span>
                  Toutes les requêtes passent par l'API backend Veenem. Aucune clé secrète n'est exposée aux navigateurs clients.
                </div>
                <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                  <span className="font-bold text-stone-900 block mb-1">
                    ✓ Données BMT26 Directes
                  </span>
                  Le widget consulte en priorité la base de données certifiée de BlocMonde TV 26 avant toute réponse.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 3. APPLICATION ANDROID & GOOGLE PLAY STORE                   */}
      {/* ============================================================ */}
      {subTab === "android_play" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#EF2B2D]">
                Package Android Officiel
              </span>
              <div className="font-mono text-xs font-black text-stone-900">
                com.blocmondetv26.veenem
              </div>
              <p className="text-[11px] text-stone-500">
                Identifiant unique et stable pour Google Play Store & TWA.
              </p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#009E49]">
                Nom Public de l'Application
              </span>
              <div className="text-xs font-black text-stone-900">
                VEENEM — BlocMonde TV 26
              </div>
              <p className="text-[11px] text-stone-500">
                Nom court lanceur : <strong>VEENEM</strong>
              </p>
            </div>

            <div className="bg-white p-4 rounded-xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] font-bold uppercase text-[#FCD116] text-amber-700">
                Architecture Android
              </span>
              <div className="text-xs font-black text-stone-900">
                Android TWA / WebAPK
              </div>
              <p className="text-[11px] text-stone-500">
                Partage le même backend BMT26 et la même IA sans duplication.
              </p>
            </div>
          </div>

          {/* Web Push & Notifications Card */}
          <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#EF2B2D]" />
                <h4 className="font-extrabold text-stone-900 text-xs sm:text-sm">
                  Notifications Push Android & Web
                </h4>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800">
                Web Push API / In-App
              </span>
            </div>
            <p className="text-xs text-stone-600">
              Permet aux utilisateurs de recevoir des alertes pour les vérifications de rumeurs terminées, les nouvelles déclarations officielles du Sahel et les dépêches urgentes.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                onClick={async () => {
                  const perm = await NotificationHelper.requestPermission();
                  if (perm) {
                    NotificationHelper.sendNotification(
                      "VEENEM — BlocMonde TV 26",
                      "Les notifications sont activées avec succès sur cet appareil !"
                    );
                  }
                }}
                className="px-3 py-1.5 bg-[#009E49] hover:bg-[#00873e] text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Activer / Tester les notifications</span>
              </button>
              <span className="text-[11px] text-stone-500">
                Permission actuelle : {NotificationHelper.getPermission()}
              </span>
            </div>
          </div>

          {/* Google Play Store Listing Specification */}
          <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-stone-200 pb-3">
              <div>
                <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-[#EF2B2D]" />
                  Fiche Complète pour Déploiement Google Play Store
                </h3>
                <p className="text-xs text-stone-500">
                  Prête pour la console Google Play (Play Console) conformément aux directives 2026.
                </p>
              </div>

              <button
                onClick={() =>
                  handleCopy(
                    `Nom : VEENEM — BlocMonde TV 26\nPackage : com.blocmondetv26.veenem\nDescription courte : Plateforme officielle d'information et d'intelligence artificielle souveraine.\nCatégorie : Actualités et magazines / Outils`,
                    "play-info"
                  )
                }
                className="text-xs font-bold px-3 py-1.5 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg flex items-center gap-1.5 transition"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedCode === "play-info" ? "Copié !" : "Copier la fiche"}</span>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                <span className="font-bold text-stone-900 block mb-1">
                  Description Courte (Max 80 caractères) :
                </span>
                <p className="font-mono text-stone-800 bg-white p-2 rounded border border-stone-200">
                  Plateforme officielle d'information et d'intelligence artificielle souveraine.
                </p>
              </div>

              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200">
                <span className="font-bold text-stone-900 block mb-1">
                  Description Complète (Play Store) :
                </span>
                <p className="text-stone-700 whitespace-pre-wrap leading-relaxed bg-white p-3 rounded border border-stone-200">
                  {`VEENEM est la plateforme officielle d'information et d'intelligence artificielle souveraine développée par BlocMonde TV 26, média panafricain patriotique basé à Ouagadougou (Burkina Faso).

Conçu par Ouedraogo Alassane, VEENEM est développé pour éclairer les citoyens et appuyer la rédaction journalistique en respectant une stricte charte déontologique :

• TRAQUEUR D'INFOX & FACT-CHECKING : Vérification rigoureuse des rumeurs et des fausses nouvelles circulant sur les réseaux sociaux.
• INFORMATION CERTIFIÉE SAHEL & AES : Suivi méthodique des annonces officielles du Burkina Faso, du Mali, du Niger et de la Confédération de l'Alliance des États du Sahel.
• SÉPARATION DES SOURCES : Hiérarchisation stricte en 4 niveaux (Sources officielles, Médias reconnus, Sources spécialisées, Réseaux sociaux).
• OUTILS ÉDITORIAUX : Génération d'articles documentés, scripts de journaux télévisés et résumés factuels.
• RESPECT DE LA VIE PRIVÉE : Aucune revente de données. Sécurisation maximale.

« VEENEM, l’intelligence au service de l'information. »
— VEENEM, BlocMonde TV 26 (Patriotisme à vie 🇧🇫)`}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                  <span className="font-bold text-emerald-900 block mb-1">
                    ✓ Déclaration Google Play IA & Sécurité des Données
                  </span>
                  <ul className="list-disc pl-4 space-y-1 text-emerald-800">
                    <li>Contenu généré par IA sous supervision déontologique.</li>
                    <li>Signalement et modération intégrée des contenus.</li>
                    <li>Données chiffrées en transit (HTTPS / SSL).</li>
                    <li>Droit à la suppression des conversations sur simple clic.</li>
                  </ul>
                </div>

                <div className="p-3 bg-blue-50 rounded-xl border border-blue-200">
                  <span className="font-bold text-blue-900 block mb-1">
                    ✓ Fichier Digital Asset Links (`.well-known/assetlinks.json`)
                  </span>
                  <p className="text-blue-800 leading-relaxed">
                    Permet d'ouvrir les liens BMT26 directement dans l'application native Android sans bandeau de navigateur URL.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 4. BASE DES CONTENUS RÉELS DE BLOCMONDE TV 26                */}
      {/* ============================================================ */}
      {subTab === "bmt_contents" && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#009E49]" />
                  Base des Contenus & Articles Certifiés BlocMonde TV 26
                </h3>
                <p className="text-xs text-stone-500">
                  Veenem interroge cette base officielle avant de répondre aux questions des utilisateurs.
                </p>
              </div>

              {/* Search Bar */}
              <div className="relative min-w-[240px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    fetchBmtContents(e.target.value);
                  }}
                  placeholder="Rechercher dans les archives BMT26..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-lg focus:outline-hidden focus:border-[#009E49]"
                />
              </div>
            </div>

            {loadingArticles ? (
              <div className="py-8 text-center text-xs text-stone-500">
                Chargement des archives BMT26...
              </div>
            ) : bmtArticles.length === 0 ? (
              <div className="py-8 text-center text-xs text-stone-500">
                Aucun contenu ne correspond à votre recherche.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                {bmtArticles.map((article) => (
                  <div
                    key={article.id}
                    className="p-4 rounded-xl border border-stone-200 bg-stone-50/60 hover:bg-white hover:border-stone-300 transition space-y-2 flex flex-col justify-between"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold px-2 py-0.5 rounded bg-stone-200 text-stone-800">
                          {article.category}
                        </span>
                        <span className="text-stone-500 flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {article.date}
                        </span>
                      </div>

                      <h4 className="font-bold text-stone-900 text-xs leading-snug">
                        {article.title}
                      </h4>

                      <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">
                        {article.summary}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-stone-200/80 flex items-center justify-between text-[11px]">
                      <span className="text-stone-500 truncate max-w-[180px]">
                        Source : {article.source}
                      </span>
                      <button
                        onClick={() =>
                          onQuickQuery(`Que dit BlocMonde TV 26 sur : "${article.title}" ?`)
                        }
                        className="text-[#009E49] font-bold hover:underline flex items-center gap-1"
                      >
                        Interroger Veenem
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 5. API ENDPOINTS DOCUMENTATION                              */}
      {/* ============================================================ */}
      {subTab === "api_docs" && (
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-xs space-y-4">
          <div>
            <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
              <Terminal className="w-4 h-4 text-stone-800" />
              Endpoints API Veenem Officiels (v2.0)
            </h3>
            <p className="text-xs text-stone-500">
              Architecture d'API sécurisée pour connecter les applications tierces, Base44 et les bots de rédaction.
            </p>
          </div>

          <div className="space-y-2.5 text-xs font-mono">
            {[
              {
                method: "POST",
                path: "/api/chat (ou /medo/chat)",
                desc: "Point d'entrée universel pour le chat, analyse et rédaction",
              },
              {
                method: "POST",
                path: "/medo/fact-check",
                desc: "Analyse spécifique d'une affirmation en 9 critères de fact-checking",
              },
              {
                method: "POST",
                path: "/medo/summarize",
                desc: "Synthèse et décomposition faits/opinions/allégations",
              },
              {
                method: "POST",
                path: "/medo/article",
                desc: "Production d'un article de presse structuré selon la charte BMT26",
              },
              {
                method: "GET",
                path: "/medo/bmt-content",
                desc: "Interrogation des articles et communiqués officiels certifiés BMT26",
              },
              {
                method: "GET",
                path: "/medo/sources",
                desc: "Hiérarchie des 4 niveaux de sources et charte déontologique",
              },
              {
                method: "GET",
                path: "/medo/history?userId=...",
                desc: "Historique persistant des conversations par identifiant utilisateur",
              },
              {
                method: "GET",
                path: "/api/social/integrations",
                desc: "Statut des canaux officiels (Facebook, TikTok, YouTube, WhatsApp)",
              },
              {
                method: "GET & POST",
                path: "/api/editorial/workflow",
                desc: "Gestion du workflow : BROUILLON → VÉRIFICATION → VALIDATION → PUBLICATION",
              },
            ].map((ep, i) => (
              <div
                key={i}
                className="p-2.5 rounded-lg border border-stone-200 bg-stone-50 flex flex-col sm:flex-row sm:items-center justify-between gap-1"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      ep.method.includes("POST")
                        ? "bg-[#009E49] text-white"
                        : "bg-blue-600 text-white"
                    }`}
                  >
                    {ep.method}
                  </span>
                  <span className="text-stone-900 font-bold">{ep.path}</span>
                </div>
                <span className="text-stone-500 font-sans text-[11px]">{ep.desc}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

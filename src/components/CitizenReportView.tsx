import React, { useState, useEffect } from "react";
import {
  ShieldAlert,
  Search,
  Upload,
  Link,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Download,
  Share2,
  FileText,
  ExternalLink,
  ChevronRight,
  RefreshCw,
  Send,
  HelpCircle,
  Database,
  Cloud,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { CitizenReport } from "../types";
import { exportToPdf } from "../utils/pdfExport";
import { ShareModal } from "./ShareModal";
import { copyToClipboard } from "../utils/shareUtils";
import { MEDO_CONFIG } from "../constants";
import { subscribeToCitizenReports, addCitizenReportToFirestore } from "../firebase";
import { useAuth } from "../firebase/AuthContext";

const CATEGORIES: CitizenReport["category"][] = [
  "Politique",
  "Sécurité",
  "International",
  "Économie",
  "Société",
  "Santé",
  "Technologie",
  "Autre",
];

interface CitizenReportViewProps {
  language?: string;
  onDirectFactCheck?: (query: string) => void;
  onVerifyInFactCheck?: (query: string) => void;
}

export const CitizenReportView: React.FC<CitizenReportViewProps> = ({
  language,
  onDirectFactCheck,
  onVerifyInFactCheck,
}) => {
  const { user, profile } = useAuth();
  const [reports, setReports] = useState<CitizenReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);

  // Form inputs
  const [urlInput, setUrlInput] = useState("");
  const [claimInput, setClaimInput] = useState("");
  const [categoryInput, setCategoryInput] = useState<CitizenReport["category"]>("Sécurité");
  const [submitting, setSubmitting] = useState(false);
  const [currentReport, setCurrentReport] = useState<CitizenReport | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Share & PDF modal states
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareData, setShareData] = useState<{ title: string; content: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    fetchReports();

    // Live subscription to Firestore cloud collection
    const unsubscribe = subscribeToCitizenReports(
      (cloudReports) => {
        if (cloudReports && cloudReports.length > 0) {
          setReports((prev) => {
            // Merge avoiding duplicates by id
            const existingIds = new Set(cloudReports.map((r) => r.id));
            const localOnly = prev.filter((p) => !existingIds.has(p.id));
            const formattedCloud = cloudReports.map((cr) => ({
              id: cr.id,
              claim: cr.claim,
              url: cr.url,
              category: cr.category as any,
              status: cr.status as any,
              analysis: cr.analysis,
              confirmedElements: cr.confirmedElements,
              unconfirmedElements: cr.unconfirmedElements,
              sources: cr.sources,
              createdAt: cr.createdAt,
              verifiedAt: cr.verifiedAt,
            }));
            return [...formattedCloud, ...localOnly];
          });
        }
      },
      (err) => {
        console.warn("Synchronisation cloud signalements en mode dégradé:", err);
      }
    );

    return () => unsubscribe();
  }, []);

  const fetchReports = async () => {
    setLoadingReports(true);
    try {
      const res = await fetch("/api/citizen-reports");
      const data = await res.json();
      if (data.success && Array.isArray(data.reports)) {
        setReports((prev) => {
          const map = new Map<string, CitizenReport>();
          data.reports.forEach((r: CitizenReport) => map.set(r.id, r));
          prev.forEach((r) => map.set(r.id, r));
          return Array.from(map.values());
        });
      }
    } catch (err) {
      console.error("Erreur récupération signalements:", err);
    } finally {
      setLoadingReports(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimInput.trim() || submitting) return;

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/citizen-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: urlInput.trim() || undefined,
          claim: claimInput.trim(),
          category: categoryInput,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Erreur lors du traitement du signalement.");
      }

      setCurrentReport(data.report);
      setReports((prev) => [data.report, ...prev]);

      // Save to Firebase Firestore
      addCitizenReportToFirestore(
        {
          claim: data.report.claim,
          url: data.report.url,
          category: data.report.category,
          status: data.report.status,
          analysis: data.report.analysis,
          confirmedElements: data.report.confirmedElements,
          unconfirmedElements: data.report.unconfirmedElements,
          sources: data.report.sources,
          authorName: user?.displayName || "Citoyen Souverain",
        },
        user?.uid
      ).catch((err) => console.warn("Firestore sync warning:", err));

      setClaimInput("");
      setUrlInput("");
    } catch (err: any) {
      setErrorMessage(err.message || "Impossible de soumettre pour vérification.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportPdf = (report: CitizenReport) => {
    exportToPdf({
      title: "FICHE DE FACT-CHECKING — SIGNALEMENT CITOYEN",
      topic: `Catégorie : ${report.category}`,
      question: report.claim,
      response: report.analysis || "Analyse en cours par l'équipe de vérification BMT26.",
      status: report.status,
      sources: report.sources,
      date: new Date(report.createdAt).toLocaleString("fr-FR"),
    });
  };

  const handleOpenShare = (report: CitizenReport) => {
    setShareData({
      title: `🚨 VÉRIFICATION CITOYENNE : ${report.claim}`,
      content: `[Statut : ${report.status}]\n${report.analysis || ""}`,
    });
    setShareModalOpen(true);
  };

  const handleCopyReport = async (report: CitizenReport) => {
    const textToCopy = `🚨 INFORMATION SIGNALÉE\n\nInformation examinée :\n${report.claim}\n\nSource :\n${report.url || "Non précisée"}\n\nStatut :\n${report.status}\n\nAnalyse :\n${report.analysis || "En cours d'investigation"}\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26`;
    const ok = await copyToClipboard(textToCopy);
    if (ok) {
      setCopiedId(report.id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  };

  const getStatusBadge = (status: CitizenReport["status"]) => {
    switch (status) {
      case "VÉRIFIÉ":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#009E49]" />
            <span>🟢 VÉRIFIÉ</span>
          </span>
        );
      case "INFOX / FAUX":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-red-100 text-red-800 border border-red-300">
            <AlertTriangle className="w-3.5 h-3.5 text-[#EF2B2D]" />
            <span>🔴 INFOX / FAUX</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
            <Clock className="w-3.5 h-3.5 text-amber-600" />
            <span>🟠 EN COURS D'ANALYSE</span>
          </span>
        );
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 w-full space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-br from-stone-900 via-stone-850 to-stone-900 rounded-2xl p-6 text-white border border-stone-800 shadow-md">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#EF2B2D]/20 text-[#EF2B2D] border border-[#EF2B2D]/30 text-xs font-bold mb-2">
              <ShieldAlert className="w-3.5 h-3.5" />
              Module Citoyen • Traqueur d'Infox BMT26
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-stone-50">
              Signaler une Infox / Rumeur
            </h2>
            <p className="text-sm text-stone-300 mt-1 max-w-2xl">
              Un message viral circule ? Collez le lien ou décrivez la rumeur. Veenem confronte immédiatement l'affirmation aux sources officielles et aux 9 critères journalistiques.
            </p>
          </div>

          <div className="flex flex-wrap sm:flex-nowrap gap-2">
            <div className="flex-shrink-0 bg-stone-800/80 rounded-xl p-3 border border-stone-700 text-center">
              <span className="text-[10px] text-stone-400 block uppercase tracking-wider">Engagement Déontologique</span>
              <span className="text-xs font-bold text-[#FCD116] block mt-0.5">
                "Ne jamais inventer"
              </span>
              <span className="text-[10px] text-stone-400 mt-1 block">
                Preuves insuffisantes = EN COURS
              </span>
            </div>

            <div className="flex-shrink-0 bg-emerald-950/40 rounded-xl p-3 border border-emerald-700/60 text-center flex flex-col justify-center">
              <span className="text-[10px] text-emerald-400 font-semibold flex items-center justify-center gap-1 uppercase tracking-wider">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                Base Firestore
              </span>
              <span className="text-xs font-bold text-white block mt-0.5">
                {reports.length} Signalements
              </span>
              <span className="text-[9px] text-emerald-300/80 mt-0.5 font-mono">
                Cloud Synchronisé
              </span>
            </div>
          </div>
        </div>

        {/* Submission Form */}
        <form onSubmit={handleSubmit} className="mt-6 bg-stone-950/70 rounded-xl p-4 sm:p-5 border border-stone-700/80 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Category Select */}
            <div>
              <label className="block text-xs font-semibold text-stone-300 mb-1">
                Catégorie : <span className="text-[#EF2B2D]">*</span>
              </label>
              <select
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value as any)}
                className="w-full rounded-xl bg-stone-900 border border-stone-700 text-xs text-white p-2.5 focus:outline-hidden focus:border-[#009E49]"
                disabled={submitting}
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Source Link input */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-stone-300 mb-1">
                Lien source (Facebook, X, WhatsApp, site web) :
              </label>
              <div className="relative">
                <Link className="w-3.5 h-3.5 absolute left-3 top-3 text-stone-500" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://facebook.com/... ou https://x.com/..."
                  className="w-full rounded-xl bg-stone-900 border border-stone-700 text-xs text-white placeholder-stone-500 pl-9 pr-3 py-2.5 focus:outline-hidden focus:border-[#009E49]"
                  disabled={submitting}
                />
              </div>
            </div>
          </div>

          {/* Claim / Rumor Description */}
          <div>
            <label className="block text-xs font-semibold text-stone-300 mb-1">
              Affirmation, message ou rumeur à examiner : <span className="text-[#EF2B2D]">*</span>
            </label>
            <textarea
              rows={3}
              value={claimInput}
              onChange={(e) => setClaimInput(e.target.value)}
              placeholder="Décrivez ou collez le texte de la rumeur... (ex: Un post prétend qu'un convoi commercial aurait été bloqué à la frontière du Mali...)"
              className="w-full rounded-xl bg-stone-900 border border-stone-700 text-xs text-white placeholder-stone-500 p-3 focus:outline-hidden focus:border-[#009E49] leading-relaxed"
              disabled={submitting}
              required
            />
          </div>

          {errorMessage && (
            <div className="p-2.5 rounded-lg bg-red-900/40 border border-red-500/50 text-xs text-red-200">
              {errorMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-stone-400">
              🛡️ Tout signalement fait l'objet d'un rapport de vérification préliminaire immédiat.
            </span>

            <button
              type="submit"
              disabled={!claimInput.trim() || submitting}
              className="px-5 py-2.5 rounded-xl bg-[#009E49] hover:bg-[#00873e] text-white font-bold text-xs shadow-xs transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Vérification selon les 9 critères...</span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  <span>🔎 Vérifier cette information</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Active Newly Generated Fact-Check Card */}
      {currentReport && (
        <div className="bg-white border-2 border-[#009E49] rounded-2xl p-6 shadow-md space-y-4 animate-in fade-in duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-stone-100">
            <div className="flex items-center gap-2">
              <span className="p-1.5 rounded-lg bg-red-100 text-[#EF2B2D]">
                <ShieldAlert className="w-5 h-5" />
              </span>
              <div>
                <h3 className="font-bold text-stone-900 text-base tracking-tight">
                  🚨 INFORMATION SIGNALÉE — FICHE DE FACT-CHECKING
                </h3>
                <span className="text-xs text-stone-400">
                  Vérifié le {new Date(currentReport.createdAt).toLocaleDateString("fr-FR")} à {new Date(currentReport.createdAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {getStatusBadge(currentReport.status)}

              <button
                onClick={() => handleCopyReport(currentReport)}
                className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                title="Copier la fiche de vérification"
              >
                {copiedId === currentReport.id ? "✓ Copié" : "Copier"}
              </button>

              <button
                onClick={() => handleOpenShare(currentReport)}
                className="p-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                title="Partager cette vérification"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Partager</span>
              </button>

              <button
                onClick={() => handleExportPdf(currentReport)}
                className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                title="Télécharger le rapport PDF officiel"
              >
                <Download className="w-3.5 h-3.5 text-[#FCD116]" />
                <span className="hidden sm:inline">PDF</span>
              </button>
            </div>
          </div>

          {/* Details Table Structure as demanded by step 7 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="bg-stone-50 p-3 rounded-xl border border-stone-200">
              <span className="font-bold text-stone-900 block mb-1">
                Information examinée :
              </span>
              <p className="text-stone-700 leading-relaxed font-sans">{currentReport.claim}</p>
            </div>

            <div className="bg-stone-50 p-3 rounded-xl border border-stone-200">
              <span className="font-bold text-stone-900 block mb-1">Source signalée :</span>
              {currentReport.url ? (
                <a
                  href={currentReport.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-blue-600 hover:underline flex items-center gap-1 break-all"
                >
                  <ExternalLink className="w-3 h-3 flex-shrink-0" />
                  <span>{currentReport.url}</span>
                </a>
              ) : (
                <span className="text-stone-500 italic">Non fournie (signalement citoyen direct)</span>
              )}
            </div>
          </div>

          {/* Analysis Body */}
          <div className="p-4 rounded-xl bg-stone-50/70 border border-stone-200 space-y-2">
            <span className="font-bold text-xs uppercase tracking-wider text-stone-800 block">
              Analyse factuelle & Déontologique :
            </span>
            <div className="prose prose-sm max-w-none text-xs text-stone-800 whitespace-pre-line leading-relaxed">
              <ReactMarkdown>{currentReport.analysis || "Analyse en cours d'approfondissement."}</ReactMarkdown>
            </div>
          </div>

          {/* Confirmed / Unconfirmed elements */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {currentReport.confirmedElements && currentReport.confirmedElements.length > 0 && (
              <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 space-y-1">
                <span className="font-bold text-emerald-900 block">
                  ✓ Éléments confirmés :
                </span>
                <ul className="list-disc pl-4 space-y-1 text-emerald-800">
                  {currentReport.confirmedElements.map((el, idx) => (
                    <li key={idx}>{el}</li>
                  ))}
                </ul>
              </div>
            )}

            {currentReport.unconfirmedElements && currentReport.unconfirmedElements.length > 0 && (
              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-1">
                <span className="font-bold text-amber-900 block">
                  ⚠ Éléments non confirmés / incertitudes :
                </span>
                <ul className="list-disc pl-4 space-y-1 text-amber-800">
                  {currentReport.unconfirmedElements.map((el, idx) => (
                    <li key={idx}>{el}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Sources Consulted */}
          {currentReport.sources && currentReport.sources.length > 0 && (
            <div className="pt-2 border-t border-stone-200 text-xs text-stone-600">
              <span className="font-bold text-stone-800 mr-2">Sources consultées :</span>
              {currentReport.sources.join(" • ")}
            </div>
          )}

          {/* Mandatory Signature */}
          <div className="pt-3 border-t border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between text-xs text-stone-500 gap-1">
            <span className="font-bold text-[#009E49]">
              Veenem — Analyse • Information • Vérification
            </span>
            <span className="text-[11px] text-stone-400">
              Document certifié BlocMonde TV 26
            </span>
          </div>
        </div>
      )}

      {/* History of Recently Checked Rumors */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-stone-600" />
            <h3 className="font-bold text-sm text-stone-900">
              Historique des rumeurs récemment vérifiées par la rédaction
            </h3>
          </div>
          <button
            onClick={fetchReports}
            className="text-xs text-stone-500 hover:text-stone-800 flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${loadingReports ? "animate-spin" : ""}`} />
            <span>Actualiser</span>
          </button>
        </div>

        {reports.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-stone-200 text-xs text-stone-500">
            Aucun signalement citoyen enregistré pour le moment.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {reports.map((rep) => (
              <div
                key={rep.id}
                className="bg-white border border-stone-200 rounded-2xl p-4 shadow-2xs hover:border-stone-400 transition flex flex-col justify-between space-y-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200">
                      {rep.category}
                    </span>
                    {getStatusBadge(rep.status)}
                  </div>

                  <h4 className="font-bold text-stone-900 text-xs sm:text-sm leading-snug">
                    {rep.claim}
                  </h4>

                  {rep.analysis && (
                    <p className="text-xs text-stone-600 mt-2 line-clamp-3 leading-relaxed">
                      {rep.analysis}
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-400">
                  <span>
                    {new Date(rep.createdAt).toLocaleDateString("fr-FR")}
                  </span>

                  <div className="flex items-center gap-2">
                    {(onVerifyInFactCheck || onDirectFactCheck) && (
                      <button
                        onClick={() => (onVerifyInFactCheck || onDirectFactCheck)?.(rep.claim)}
                        className="text-[#009E49] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                        title="Vérifier dans le module de Fact-Check"
                      >
                        <Search className="w-3 h-3" />
                        <span>Analyser</span>
                      </button>
                    )}

                    <button
                      onClick={() => handleOpenShare(rep)}
                      className="text-stone-600 hover:text-stone-900 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Share2 className="w-3 h-3" />
                      <span>Partager</span>
                    </button>

                    <button
                      onClick={() => handleExportPdf(rep)}
                      className="text-[#EF2B2D] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>PDF</span>
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Share Modal Dialog */}
      <ShareModal
        isOpen={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title={shareData?.title}
        content={shareData?.content}
      />
    </div>
  );
};

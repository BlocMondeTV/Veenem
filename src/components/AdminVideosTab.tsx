import React, { useState, useEffect, useCallback } from "react";
import {
  Film,
  Plus,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Edit3,
  Trash2,
  ExternalLink,
  Eye,
  EyeOff,
  Play,
} from "lucide-react";
import type {
  VideoProgramItem,
  VideoPlaybackErrorLog,
  VideoVerificationReport,
} from "../types";

interface AdminVideosTabProps {
  getAuthHeaders: () => Record<string, string>;
}

export const AdminVideosTab: React.FC<AdminVideosTabProps> = ({ getAuthHeaders }) => {
  const [videos, setVideos] = useState<VideoProgramItem[]>([]);
  const [errors, setErrors] = useState<VideoPlaybackErrorLog[]>([]);
  const [stats, setStats] = useState<{
    total: number;
    publishedCount: number;
    adminCount: number;
    aesCount: number;
    verifiedOkCount: number;
    failingCount: number;
    playbackErrorReportsCount: number;
  } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Add / Verify form
  const [showForm, setShowForm] = useState<boolean>(false);
  const [editingVideo, setEditingVideo] = useState<VideoProgramItem | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Émission & Reportage");
  const [officialSource, setOfficialSource] = useState("BlocMonde TV 26");
  const [duration, setDuration] = useState("");
  const [streamUrl, setStreamUrl] = useState("");
  const [fallbackUrl, setFallbackUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [published, setPublished] = useState(true);

  const [verifyingUrl, setVerifyingUrl] = useState(false);
  const [probeReport, setProbeReport] = useState<VideoVerificationReport | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/videos", {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data?.success) {
        setVideos(Array.isArray(data.videos) ? data.videos : []);
        setErrors(Array.isArray(data.errors) ? data.errors : []);
        setStats(data.stats || null);
      } else {
        setFeedback({ ok: false, message: data?.error || "Impossible de charger le catalogue vidéo." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Erreur réseau." });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  const resetForm = () => {
    setEditingVideo(null);
    setTitle("");
    setDescription("");
    setCategory("Émission & Reportage");
    setOfficialSource("BlocMonde TV 26");
    setDuration("");
    setStreamUrl("");
    setFallbackUrl("");
    setThumbnailUrl("");
    setPublished(true);
    setProbeReport(null);
  };

  const openEditForm = (v: VideoProgramItem) => {
    setEditingVideo(v);
    setTitle(v.title);
    setDescription(v.description);
    setCategory(v.category);
    setOfficialSource(v.officialSource);
    setDuration(v.duration || "");
    setStreamUrl(v.streamUrl);
    setFallbackUrl(v.fallbackUrl || "");
    setThumbnailUrl(v.thumbnailUrl || "");
    setPublished(v.published);
    setProbeReport(v.verification || null);
    setShowForm(true);
  };

  const handleVerifyBeforePublish = async () => {
    if (!streamUrl.trim()) {
      setFeedback({ ok: false, message: "Saisissez une URL vidéo avant de la vérifier." });
      return;
    }
    setVerifyingUrl(true);
    setProbeReport(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/videos/verify-url", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ url: streamUrl.trim() }),
      });
      const data = await res.json();
      if (data?.success && data.probe) {
        const probe = data.probe;
        setProbeReport(probe.report);
        if (!title.trim() && probe.detectedTitle) setTitle(probe.detectedTitle);
        if (!thumbnailUrl.trim() && probe.detectedThumbnailUrl) {
          setThumbnailUrl(probe.detectedThumbnailUrl);
        }
        if (probe.detectedAuthor && officialSource === "BlocMonde TV 26") {
          setOfficialSource(probe.detectedAuthor);
        }
        setFeedback({
          ok: Boolean(probe.report.reachable),
          message: probe.report.reachable
            ? `Vérification réussie (${probe.report.formatDetected.toUpperCase()}, ${
                probe.report.contentType || "OK"
              }${probe.report.mobileCompatible ? ", compatible mobile" : ""}).`
            : probe.report.error || "Échec de vérification de l'URL vidéo.",
        });
      } else {
        setFeedback({ ok: false, message: data?.error || "Impossible de vérifier ce lien." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Erreur réseau." });
    } finally {
      setVerifyingUrl(false);
    }
  };

  const handleSubmitVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !streamUrl.trim()) return;
    setSaving(true);
    setFeedback(null);

    try {
      const endpoint = editingVideo
        ? `/api/admin/videos/${encodeURIComponent(editingVideo.id)}`
        : "/api/admin/videos";
      const method = editingVideo ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          title,
          description,
          category,
          officialSource,
          duration,
          streamUrl,
          fallbackUrl,
          thumbnailUrl,
          published,
        }),
      });
      const data = await res.json();
      if (!data?.success) {
        setFeedback({ ok: false, message: data?.error || "Impossible d'enregistrer cette vidéo." });
      } else {
        setFeedback({
          ok: true,
          message: editingVideo
            ? `Vidéo "${title}" mise à jour et vérifiée.`
            : `Vidéo "${title}" vérifiée et ajoutée au catalogue.`,
        });
        resetForm();
        setShowForm(false);
        await loadCatalog();
      }
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Erreur réseau." });
    } finally {
      setSaving(false);
    }
  };

  const handleReverifyRow = async (v: VideoProgramItem) => {
    setBusyId(v.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/videos/${encodeURIComponent(v.id)}/verify`, {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data?.success && data.verification) {
        setFeedback({
          ok: Boolean(data.verification.reachable),
          message: data.verification.reachable
            ? `"${v.title}" vérifiée avec succès (${data.verification.formatDetected}, ${
                data.verification.latencyMs ?? "-"
              }ms).`
            : `Échec sur "${v.title}" : ${data.verification.error || "indisponible"}`,
        });
        await loadCatalog();
      }
    } catch {}
    setBusyId(null);
  };

  const handleTogglePublished = async (v: VideoProgramItem) => {
    setBusyId(v.id);
    try {
      const res = await fetch(`/api/admin/videos/${encodeURIComponent(v.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ published: !v.published }),
      });
      const data = await res.json();
      if (data?.success) await loadCatalog();
    } catch {}
    setBusyId(null);
  };

  const handleDeleteVideo = async (v: VideoProgramItem) => {
    setBusyId(v.id);
    try {
      const res = await fetch(`/api/admin/videos/${encodeURIComponent(v.id)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({ ok: true, message: `Vidéo "${v.title}" supprimée du catalogue public.` });
        await loadCatalog();
      }
    } catch {}
    setBusyId(null);
  };

  const handleClearErrors = async () => {
    try {
      await fetch("/api/admin/videos/errors", {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      await loadCatalog();
    } catch {}
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* En-tête */}
      <div className="bg-stone-950 text-white rounded-3xl p-5 sm:p-6 border border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#FCD116]">
            RÉGIE VIDÉO & REPORTAGES — BLOCMONDE TV 26
          </div>
          <h3 className="text-lg sm:text-xl font-black">
            Gestion, Vérification Technique & Erreurs de Lecture Vidéo
          </h3>
          <p className="text-xs text-stone-400">
            Ajoutez des flux MP4 / HLS (.m3u8) ou vidéos YouTube autorisées, testez MIME/CORS/Range avant publication et suivez les incidents de lecture.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadCatalog}
            disabled={loading}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            <span>Actualiser</span>
          </button>

          <button
            type="button"
            onClick={() => {
              resetForm();
              setShowForm((p) => !p);
            }}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter une vidéo</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-red-50 border-red-200 text-red-900"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#EF2B2D] shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Compteurs réels */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Total catalogue</div>
            <div className="text-xl font-black tabular-nums text-stone-900">{stats.total}</div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-emerald-200">
            <div className="text-[10px] font-mono uppercase text-emerald-700">Publiées</div>
            <div className="text-xl font-black tabular-nums text-emerald-700">
              {stats.publishedCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Vérifiées OK</div>
            <div className="text-xl font-black tabular-nums text-sky-700">
              {stats.verifiedOkCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Chaînes AES TV</div>
            <div className="text-xl font-black tabular-nums text-stone-800">{stats.aesCount}</div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Ajouts Régie</div>
            <div className="text-xl font-black tabular-nums text-stone-800">{stats.adminCount}</div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-red-200">
            <div className="text-[10px] font-mono uppercase text-red-700">Erreurs lecture</div>
            <div className="text-xl font-black tabular-nums text-[#EF2B2D]">
              {stats.playbackErrorReportsCount}
            </div>
          </div>
        </div>
      )}

      {/* Formulaire Ajout / Modification avec vérification avant publication */}
      {showForm && (
        <form
          onSubmit={handleSubmitVideo}
          className="bg-white rounded-3xl p-5 border border-stone-200 space-y-4 shadow-xs"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-black text-stone-900">
              {editingVideo
                ? `Modifier : ${editingVideo.title}`
                : "Ajouter et vérifier une vidéo avant publication"}
            </h4>
            <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={published}
                onChange={(e) => setPublished(e.target.checked)}
                className="accent-[#009E49] w-4 h-4"
              />
              <span>Publier immédiatement</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="sm:col-span-2">
              <label className="block font-bold text-stone-700 mb-1">
                URL vidéo (MP4, WebM, HLS .m3u8 ou YouTube) *
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  required
                  value={streamUrl}
                  onChange={(e) => setStreamUrl(e.target.value)}
                  placeholder="https://.../emission.mp4 ou .m3u8 ou youtube.com/watch?v=..."
                  className="flex-1 min-h-[40px] px-3 rounded-xl border border-stone-300"
                />
                <button
                  type="button"
                  onClick={handleVerifyBeforePublish}
                  disabled={verifyingUrl}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{verifyingUrl ? "Test..." : "Vérifier le lien"}</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block font-bold text-stone-700 mb-1">Catégorie</label>
              <input
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Journal télévisé, Reportage..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>

            <div>
              <label className="block font-bold text-stone-700 mb-1">Titre de l'émission *</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex: Grand Reportage..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>

            <div>
              <label className="block font-bold text-stone-700 mb-1">Source / Chaîne officielle</label>
              <input
                type="text"
                value={officialSource}
                onChange={(e) => setOfficialSource(e.target.value)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>

            <div>
              <label className="block font-bold text-stone-700 mb-1">Durée (optionnel)</label>
              <input
                type="text"
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="Ex: 24:15"
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>

            <div>
              <label className="block font-bold text-stone-700 mb-1">URL de secours (optionnel)</label>
              <input
                type="url"
                value={fallbackUrl}
                onChange={(e) => setFallbackUrl(e.target.value)}
                placeholder="https://.../backup.mp4"
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-bold text-stone-700 mb-1">Miniature URL (optionnel)</label>
              <input
                type="url"
                value={thumbnailUrl}
                onChange={(e) => setThumbnailUrl(e.target.value)}
                placeholder="https://.../poster.jpg"
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>

            <div className="sm:col-span-3">
              <label className="block font-bold text-stone-700 mb-1">Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-3 rounded-xl border border-stone-300"
              />
            </div>
          </div>

          {probeReport && (
            <div
              className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
                probeReport.reachable
                  ? "bg-emerald-50 border-emerald-200 text-emerald-950"
                  : "bg-red-50 border-red-200 text-red-950"
              }`}
            >
              <div className="font-black">
                Rapport technique de vérification : {probeReport.reachable ? "VALIDE" : "BLOQUÉ / INVALIDE"}
              </div>
              <div className="font-mono text-[11px] flex flex-wrap gap-x-4 gap-y-1">
                <span>Format : {probeReport.formatDetected.toUpperCase()}</span>
                {probeReport.httpStatus && <span>HTTP : {probeReport.httpStatus}</span>}
                {probeReport.contentType && <span>MIME : {probeReport.contentType}</span>}
                <span>
                  CORS :{" "}
                  {probeReport.corsAllowed === "not_applicable"
                    ? "N/A"
                    : probeReport.corsAllowed
                    ? "Autorisé"
                    : "Absent"}
                </span>
                <span>Compatible mobile : {probeReport.mobileCompatible ? "Oui" : "Limité/Non"}</span>
              </div>
              {probeReport.error && <div className="text-red-800 font-bold">{probeReport.error}</div>}
              {probeReport.warnings?.map((w, i) => (
                <div key={i} className="text-amber-800 font-semibold">
                  Attention : {w}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="min-h-[38px] px-4 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[38px] px-5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {saving
                ? "Vérification & enregistrement..."
                : editingVideo
                ? "Enregistrer les modifications"
                : "Vérifier et publier"}
            </button>
          </div>
        </form>
      )}

      {/* Liste des vidéos */}
      <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
            <Film className="w-4 h-4 text-[#EF2B2D]" />
            <span>Émissions & Reportages Enregistrés ({videos.length})</span>
          </h4>
        </div>

        <div className="divide-y divide-stone-100 max-h-[520px] overflow-y-auto">
          {videos.map((v) => (
            <div
              key={v.id}
              className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-stone-50"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-20 h-12 rounded-lg bg-stone-900 overflow-hidden shrink-0 flex items-center justify-center">
                  {v.thumbnailUrl ? (
                    <img
                      src={v.thumbnailUrl}
                      alt={v.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Play className="w-4 h-4 text-stone-400" />
                  )}
                </div>

                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-black text-stone-900 truncate max-w-md">
                      {v.title}
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-bold uppercase">
                      {v.format}
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold ${
                        v.published
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-amber-50 text-amber-800"
                      }`}
                    >
                      {v.published ? "Publiée" : "Masquée"}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-500">
                    {v.officialSource} · {v.viewsCount} vue(s)
                  </div>
                  <div className="text-[11px] font-mono text-stone-400 truncate max-w-lg">
                    {v.streamUrl}
                  </div>
                  {v.verification?.error && (
                    <div className="text-[11px] font-mono text-red-700">
                      Erreur vérification : {v.verification.error}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => handleReverifyRow(v)}
                  title="Tester l'accessibilité du flux"
                  className="min-h-[34px] px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Tester</span>
                </button>

                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => openEditForm(v)}
                  title="Modifier le lien ou les informations"
                  className="min-h-[34px] px-2.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Modifier</span>
                </button>

                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => handleTogglePublished(v)}
                  title={v.published ? "Masquer" : "Publier"}
                  className="min-h-[34px] px-2.5 rounded-lg border border-stone-300 hover:bg-stone-100 text-stone-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  {v.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>

                <a
                  href={v.streamUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-w-[34px] min-h-[34px] rounded-lg border border-stone-300 flex items-center justify-center text-stone-600 hover:bg-stone-100"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => handleDeleteVideo(v)}
                  title="Supprimer cette vidéo"
                  className="min-w-[34px] min-h-[34px] rounded-lg border border-red-200 text-red-700 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Journal des erreurs de lecture signalées */}
      <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-black text-stone-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-[#EF2B2D]" />
            <span>Journal des Erreurs de Lecture ({errors.length})</span>
          </h4>
          {errors.length > 0 && (
            <button
              type="button"
              onClick={handleClearErrors}
              className="text-xs font-bold text-[#EF2B2D] hover:underline cursor-pointer"
            >
              Vider le journal
            </button>
          )}
        </div>

        {errors.length === 0 ? (
          <p className="text-xs text-stone-500">
            Aucune erreur de lecture vidéo signalée par les utilisateurs.
          </p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto text-xs">
            {errors.map((err) => (
              <div
                key={err.id}
                className="p-3 rounded-xl bg-red-50/70 border border-red-200 space-y-1"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 font-bold text-stone-900">
                  <span>{err.videoTitle}</span>
                  <span className="font-mono text-[11px] text-stone-600">
                    {err.deviceType || "Appareil"} ·{" "}
                    {new Date(err.timestamp).toLocaleString("fr-FR")}
                  </span>
                </div>
                <div className="text-red-800 font-semibold">{err.errorMessage}</div>
                <div className="font-mono text-[10px] text-stone-500 truncate">{err.streamUrl}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

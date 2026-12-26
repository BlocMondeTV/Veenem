import React, { useState, useEffect, useCallback } from "react";
import {
  Radio,
  Headphones,
  RefreshCw,
  Edit3,
  Trash2,
  Archive,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Play,
  Square,
  Users,
  Clock,
  HardDrive,
  Save,
  X,
} from "lucide-react";
import type { RadioRecordingItem, RadioAdminStats, RadioStudioTelemetry } from "../types";

interface AdminRadioTabProps {
  getAuthHeaders: () => Record<string, string>;
}

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m ${String(rem).padStart(2, "0")}s`;
  if (m > 0) return `${m}m ${String(rem).padStart(2, "0")}s`;
  return `${rem}s`;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 Ko";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const AdminRadioTab: React.FC<AdminRadioTabProps> = ({ getAuthHeaders }) => {
  const [stats, setStats] = useState<RadioAdminStats | null>(null);
  const [telemetry, setTelemetry] = useState<RadioStudioTelemetry | null>(null);
  const [recordings, setRecordings] = useState<RadioRecordingItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Édition de métadonnées
  const [editingItem, setEditingItem] = useState<RadioRecordingItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editHost, setEditHost] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editDownloadAllowed, setEditDownloadAllowed] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  // Pré-écoute inline
  const [playingId, setPlayingId] = useState<string | null>(null);
  const previewAudioRef = React.useRef<HTMLAudioElement | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getAuthHeaders();
      const params = new URLSearchParams();
      if (statusFilter !== "ALL") params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());

      const [statsRes, recRes] = await Promise.all([
        fetch("/api/admin/radio/stats", { headers }),
        fetch(`/api/admin/radio/recordings?${params.toString()}`, { headers }),
      ]);

      const statsData = await statsRes.json();
      const recData = await recRes.json();

      if (statsData?.success) {
        setStats(statsData.stats);
        setTelemetry(statsData.telemetry || null);
      }
      if (recData?.success) {
        setRecordings(Array.isArray(recData.recordings) ? recData.recordings : []);
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || "Erreur chargement données radio." });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = "";
      }
    };
  }, []);

  const handleTogglePreview = (rec: RadioRecordingItem) => {
    if (!previewAudioRef.current) {
      previewAudioRef.current = new Audio();
      previewAudioRef.current.addEventListener("ended", () => setPlayingId(null));
    }
    if (playingId === rec.id) {
      previewAudioRef.current.pause();
      setPlayingId(null);
      return;
    }
    previewAudioRef.current.src = rec.audioUrl || `/api/podcasts/${encodeURIComponent(rec.id)}/audio`;
    previewAudioRef.current.play().catch(() => {});
    setPlayingId(rec.id);
  };

  const handleStatusChange = async (id: string, nextStatus: "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED") => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/radio/recordings/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = await res.json();
      if (!data?.success) {
        setFeedback({ ok: false, msg: data?.error || "Échec de mise à jour." });
      } else {
        setFeedback({ ok: true, msg: `Statut mis à jour (${nextStatus}).` });
        await loadData();
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || "Erreur réseau." });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/radio/recordings/${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({ ok: true, msg: "Enregistrement et fichier audio supprimés." });
        setConfirmDeleteId(null);
        if (playingId === id && previewAudioRef.current) {
          previewAudioRef.current.pause();
          setPlayingId(null);
        }
        await loadData();
      } else {
        setFeedback({ ok: false, msg: data?.error || "Impossible de supprimer." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || "Erreur réseau." });
    } finally {
      setBusyId(null);
    }
  };

  const openEdit = (rec: RadioRecordingItem) => {
    setEditingItem(rec);
    setEditTitle(rec.title);
    setEditHost(rec.hostName);
    setEditDesc(rec.description || "");
    setEditDownloadAllowed(Boolean(rec.downloadAllowed));
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/radio/recordings/${encodeURIComponent(editingItem.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({
          title: editTitle.trim(),
          hostName: editHost.trim(),
          description: editDesc.trim(),
          downloadAllowed: editDownloadAllowed,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({ ok: true, msg: "Informations de l'émission enregistrées." });
        setEditingItem(null);
        await loadData();
      } else {
        setFeedback({ ok: false, msg: data?.error || "Échec de sauvegarde." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, msg: err?.message || "Erreur réseau." });
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-black text-stone-900 flex items-center gap-2">
            <Radio className="w-5 h-5 text-[#EF2B2D]" />
            <span>Radio BMT26 — Diffusion Directe & Archives Podcasts</span>
          </h3>
          <p className="text-xs text-stone-500">
            Statistiques calculées uniquement à partir des connexions et fichiers audio réellement enregistrés sur le serveur.
          </p>
        </div>

        <button
          onClick={loadData}
          className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold flex items-center gap-2 cursor-pointer self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
            feedback.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Statistiques strictement réelles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Auditeurs simultanés</span>
            <Users className="w-4 h-4 text-[#009E49]" />
          </div>
          <div className="text-2xl font-black text-stone-900 font-mono">
            {stats?.concurrentListeners ?? 0}
          </div>
          <div className="text-[10px] text-stone-500 mt-1">
            Antenne : {telemetry?.streamAvailable ? "🔴 EN DIRECT" : "Hors antenne"}
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Écoutes totales</span>
            <Headphones className="w-4 h-4 text-[#EF2B2D]" />
          </div>
          <div className="text-2xl font-black text-stone-900 font-mono">
            {stats?.totalPlays ?? 0}
          </div>
          <div className="text-[10px] text-stone-500 mt-1">Direct + Podcasts</div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Durée totale d'écoute</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-stone-900 font-mono">
            {formatClock(stats?.totalListenSeconds ?? 0)}
          </div>
          <div className="text-[10px] text-stone-500 mt-1">Mesurée par événements réels</div>
        </div>

        <div className="p-4 rounded-2xl bg-white border border-stone-200 shadow-xs">
          <div className="flex items-center justify-between text-xs text-stone-500 mb-1">
            <span>Émissions vérifiées</span>
            <HardDrive className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-stone-900 font-mono">
            {stats?.broadcastsRecordedCount ?? 0} / {stats?.broadcastsAiredCount ?? 0}
          </div>
          <div className="text-[10px] text-stone-500 mt-1">
            Publiées : {stats?.publishedShowsCount ?? 0} • Archivées : {stats?.archivedShowsCount ?? 0} ({formatBytes(stats?.totalRecordingStorageBytes ?? 0)})
          </div>
        </div>
      </div>

      {/* Filtres des enregistrements */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filtrer par titre ou animateur..."
          className="flex-1 px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-hidden focus:border-[#009E49]"
        />
        <div className="flex items-center gap-1.5 flex-wrap">
          {["ALL", "PUBLISHED", "UNPUBLISHED", "ARCHIVED", "RECORDING", "FAILED"].map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition ${
                statusFilter === st
                  ? "bg-stone-900 text-white"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              {st === "ALL"
                ? "Toutes"
                : st === "PUBLISHED"
                ? "Publiées"
                : st === "UNPUBLISHED"
                ? "Dépubliées"
                : st === "ARCHIVED"
                ? "Archivées"
                : st === "RECORDING"
                ? "En cours"
                : "Échecs"}
            </button>
          ))}
        </div>
      </div>

      {/* Modal Édition Métadonnées */}
      {editingItem && (
        <form
          onSubmit={handleSaveEdit}
          className="bg-white rounded-2xl border-2 border-[#009E49] p-5 shadow-lg space-y-3"
        >
          <div className="flex items-center justify-between border-b border-stone-100 pb-2">
            <h4 className="font-black text-sm text-stone-900">Modifier l'émission enregistrée</h4>
            <button
              type="button"
              onClick={() => setEditingItem(null)}
              className="text-stone-400 hover:text-stone-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-bold text-stone-700 mb-1">Titre de l'émission</label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">Nom de l'animateur</label>
              <input
                type="text"
                required
                value={editHost}
                onChange={(e) => setEditHost(e.target.value)}
                className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl"
              />
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-bold text-stone-700 mb-1">Description / Résumé</label>
            <textarea
              rows={2}
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl"
            />
          </div>

          <label className="flex items-center gap-2 text-xs font-semibold text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={editDownloadAllowed}
              onChange={(e) => setEditDownloadAllowed(e.target.checked)}
            />
            <span>Autoriser le téléchargement MP3 par les auditeurs</span>
          </label>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingItem(null)}
              className="px-4 py-2 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-4 py-2 rounded-xl bg-[#009E49] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{savingEdit ? "Enregistrement..." : "Enregistrer"}</span>
            </button>
          </div>
        </form>
      )}

      {/* Liste des enregistrements */}
      <div className="space-y-3">
        {recordings.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-8 text-center text-xs text-stone-500">
            Aucun enregistrement radio trouvé pour ce filtre.
          </div>
        ) : (
          recordings.map((rec) => (
            <div
              key={rec.id}
              className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-xs"
            >
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                      rec.status === "PUBLISHED"
                        ? "bg-emerald-100 text-emerald-800"
                        : rec.status === "ARCHIVED"
                        ? "bg-amber-100 text-amber-800"
                        : rec.status === "FAILED"
                        ? "bg-red-100 text-red-800"
                        : rec.status === "RECORDING"
                        ? "bg-red-600 text-white animate-pulse"
                        : "bg-stone-200 text-stone-800"
                    }`}
                  >
                    {rec.status}
                  </span>
                  {rec.verifiedIntegrity && rec.fileExistsOnDisk ? (
                    <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> Fichier MP3 vérifié ({formatBytes(rec.fileSizeBytes)})
                    </span>
                  ) : (
                    <span className="text-[10px] text-red-600 font-bold">
                      {rec.integrityError || "Fichier audio non finalisé"}
                    </span>
                  )}
                </div>

                <h4 className="text-sm font-black text-stone-900 truncate">{rec.title}</h4>
                <div className="text-xs text-stone-500 flex items-center gap-2 flex-wrap">
                  <span>Animateur : <strong>{rec.hostName}</strong></span>
                  <span>• {new Date(rec.startedAt).toLocaleString("fr-FR")}</span>
                  <span>• Durée : {formatClock(rec.durationSeconds)}</span>
                  <span>• {rec.playsCount} écoute(s)</span>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {rec.verifiedIntegrity && rec.fileExistsOnDisk && (
                  <button
                    onClick={() => handleTogglePreview(rec)}
                    className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {playingId === rec.id ? <Square className="w-3.5 h-3.5 text-red-600" /> : <Play className="w-3.5 h-3.5 text-[#009E49]" />}
                    <span>{playingId === rec.id ? "Stop" : "Écouter"}</span>
                  </button>
                )}

                <button
                  onClick={() => openEdit(rec)}
                  className="px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Modifier</span>
                </button>

                {rec.status !== "PUBLISHED" && rec.verifiedIntegrity && (
                  <button
                    disabled={busyId === rec.id}
                    onClick={() => handleStatusChange(rec.id, "PUBLISHED")}
                    className="px-3 py-1.5 rounded-lg bg-[#009E49] hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Publier</span>
                  </button>
                )}

                {rec.status === "PUBLISHED" && (
                  <button
                    disabled={busyId === rec.id}
                    onClick={() => handleStatusChange(rec.id, "UNPUBLISHED")}
                    className="px-3 py-1.5 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Dépublier</span>
                  </button>
                )}

                {rec.status !== "ARCHIVED" && rec.status !== "RECORDING" && (
                  <button
                    disabled={busyId === rec.id}
                    onClick={() => handleStatusChange(rec.id, "ARCHIVED")}
                    className="px-3 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Archiver</span>
                  </button>
                )}

                {confirmDeleteId === rec.id ? (
                  <div className="flex items-center gap-1">
                    <button
                      disabled={busyId === rec.id}
                      onClick={() => handleDelete(rec.id)}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirmer
                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(null)}
                      className="px-2 py-1.5 rounded-lg bg-stone-100 text-stone-600 text-xs font-bold cursor-pointer"
                    >
                      Annuler
                    </button>
                  </div>
                ) : (
                  <button
                    disabled={busyId === rec.id}
                    onClick={() => setConfirmDeleteId(rec.id)}
                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

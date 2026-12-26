import React, { useState, useEffect, useCallback } from "react";
import {
  Radio,
  Tv,
  RefreshCw,
  Plus,
  CheckCircle2,
  WifiOff,
  PauseCircle,
  Play,
  Compass,
  AlertTriangle,
  ExternalLink,
  Trash2,
} from "lucide-react";
import type {
  AesMediaSourceRecord,
  AesMediaDashboardStats,
  AesMediaSyncStatus,
  AesMediaCountry,
  AesMediaSector,
  AesMediaFormat,
} from "../types";

interface AdminAesMediaTabProps {
  getAuthHeaders: () => Record<string, string>;
}

export const AdminAesMediaTab: React.FC<AdminAesMediaTabProps> = ({ getAuthHeaders }) => {
  const [sources, setSources] = useState<AesMediaSourceRecord[]>([]);
  const [stats, setStats] = useState<AesMediaDashboardStats | null>(null);
  const [syncStatus, setSyncStatus] = useState<AesMediaSyncStatus | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [discovering, setDiscovering] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [countryFilter, setCountryFilter] = useState<string>("TOUS");
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Add source form
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [newName, setNewName] = useState("");
  const [newCountry, setNewCountry] = useState<AesMediaCountry>("Burkina Faso");
  const [newSector, setNewSector] = useState<AesMediaSector>("public");
  const [newFormat, setNewFormat] = useState<AesMediaFormat>("tv");
  const [newWebsite, setNewWebsite] = useState("");
  const [newFeedUrl, setNewFeedUrl] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [addingSource, setAddingSource] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/aes-media/status", {
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data?.success) {
        setSources(Array.isArray(data.sources) ? data.sources : []);
        setStats(data.stats || null);
        setSyncStatus(data.syncStatus || null);
      } else {
        setFeedback({ ok: false, message: data?.error || "Erreur lors du chargement du statut AES." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Erreur réseau." });
    } finally {
      setLoading(false);
    }
  }, [getAuthHeaders]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleTriggerSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/aes-media/sync", {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      setFeedback({
        ok: Boolean(data?.success),
        message: data?.message || "Cycle de synchronisation terminé.",
      });
      await loadStatus();
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Échec de synchronisation." });
    } finally {
      setSyncing(false);
    }
  };

  const handleDiscoverSources = async () => {
    setDiscovering(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/aes-media/discover", {
        method: "POST",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      setFeedback({
        ok: Boolean(data?.success),
        message: data?.message || "Découverte exécutée.",
      });
      await loadStatus();
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Échec découverte." });
    } finally {
      setDiscovering(false);
    }
  };

  const handleToggleSuspend = async (source: AesMediaSourceRecord) => {
    setTogglingId(source.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/aes-media/sources/${encodeURIComponent(source.id)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({ active: !source.active }),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({
          ok: true,
          message: !source.active
            ? `Source "${source.name}" réactivée et testée (${data.source?.status}).`
            : `Source "${source.name}" suspendue.`,
        });
        await loadStatus();
      } else {
        setFeedback({ ok: false, message: data?.error || "Impossible de modifier cette source." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Erreur réseau." });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteSource = async (source: AesMediaSourceRecord) => {
    setTogglingId(source.id);
    try {
      const res = await fetch(`/api/admin/aes-media/sources/${encodeURIComponent(source.id)}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({ ok: true, message: `Source "${source.name}" supprimée.` });
        await loadStatus();
      }
    } catch {}
    setTogglingId(null);
  };

  const handleAddSource = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newFeedUrl.trim()) return;
    setAddingSource(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/aes-media/sources", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          name: newName,
          country: newCountry,
          sector: newSector,
          format: newFormat,
          websiteUrl: newWebsite || newFeedUrl,
          feedUrl: newFeedUrl,
          notes: newNotes,
        }),
      });
      const data = await res.json();
      if (data?.success) {
        setFeedback({ ok: Boolean(data.probeOk), message: data.message });
        setNewName("");
        setNewWebsite("");
        setNewFeedUrl("");
        setNewNotes("");
        setShowAddForm(false);
        await loadStatus();
      } else {
        setFeedback({ ok: false, message: data?.error || "Échec lors de l'ajout." });
      }
    } catch (err: any) {
      setFeedback({ ok: false, message: err?.message || "Erreur réseau." });
    } finally {
      setAddingSource(false);
    }
  };

  const filteredSources = sources.filter(
    (s) => countryFilter === "TOUS" || s.country === countryFilter
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* En-tête de contrôle */}
      <div className="bg-stone-950 text-white rounded-3xl p-5 sm:p-6 border border-stone-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#FCD116]">
            VEENEM • SUPERVISION AUTONOME 24H/24
          </div>
          <h3 className="text-lg sm:text-xl font-black">
            Veille Médiatique Intégrale AES (Burkina Faso, Mali, Niger)
          </h3>
          <p className="text-xs text-stone-400">
            Statistiques réelles vérifiées côté serveur : médias opérationnels, sources inaccessibles avec motif exact,
            JT et communiqués collectés, et contrôle d'ajout/suspension.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleTriggerSync}
            disabled={syncing}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Collecte en cours..." : "Synchroniser maintenant"}</span>
          </button>

          <button
            type="button"
            onClick={handleDiscoverSources}
            disabled={discovering}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <Compass className={`w-4 h-4 text-[#FCD116] ${discovering ? "animate-spin" : ""}`} />
            <span>Découvrir nouveaux médias</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAddForm((p) => !p)}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d82224] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Ajouter un média</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.ok
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-amber-50 border-amber-200 text-amber-900"
          }`}
        >
          {feedback.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Statistiques réelles uniquement */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Surveillés</div>
            <div className="text-xl font-black tabular-nums text-stone-900">
              {stats.totalSourcesMonitored}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-emerald-200">
            <div className="text-[10px] font-mono uppercase text-emerald-700">Opérationnels</div>
            <div className="text-xl font-black tabular-nums text-emerald-700">
              {stats.operationalSourcesCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-red-200">
            <div className="text-[10px] font-mono uppercase text-red-700">Indisponibles</div>
            <div className="text-xl font-black tabular-nums text-[#EF2B2D]">
              {stats.unavailableSourcesCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Suspendus</div>
            <div className="text-xl font-black tabular-nums text-stone-700">
              {stats.suspendedSourcesCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Communiqués</div>
            <div className="text-xl font-black tabular-nums text-sky-700">
              {stats.communiquesCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Journaux TV (JT)</div>
            <div className="text-xl font-black tabular-nums text-amber-600">
              {stats.jtCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">En vérification</div>
            <div className="text-xl font-black tabular-nums text-amber-700">
              {stats.pendingVerificationCount}
            </div>
          </div>
          <div className="bg-white rounded-2xl p-3.5 border border-stone-200">
            <div className="text-[10px] font-mono uppercase text-stone-500">Total collecté</div>
            <div className="text-xl font-black tabular-nums text-stone-900">
              {stats.totalActiveItems + stats.totalArchivedItems}
            </div>
          </div>
        </div>
      )}

      {/* Formulaire d'ajout de média */}
      {showAddForm && (
        <form
          onSubmit={handleAddSource}
          className="bg-white rounded-3xl p-5 border border-stone-200 space-y-4 shadow-xs"
        >
          <h4 className="text-sm font-black text-stone-900">
            Ajouter et tester en direct un média AES
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-stone-700 mb-1">Nom du média *</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Radio Nationale du Mali"
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">Pays / Espace *</label>
              <select
                value={newCountry}
                onChange={(e) => setNewCountry(e.target.value as AesMediaCountry)}
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300 bg-white"
              >
                <option value="Burkina Faso">Burkina Faso</option>
                <option value="Mali">Mali</option>
                <option value="Niger">Niger</option>
                <option value="Confédération AES">Confédération AES</option>
              </select>
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">Statut & Format *</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newSector}
                  onChange={(e) => setNewSector(e.target.value as AesMediaSector)}
                  className="min-h-[40px] px-2.5 rounded-xl border border-stone-300 bg-white"
                >
                  <option value="public">Public</option>
                  <option value="prive">Privé</option>
                </select>
                <select
                  value={newFormat}
                  onChange={(e) => setNewFormat(e.target.value as AesMediaFormat)}
                  className="min-h-[40px] px-2.5 rounded-xl border border-stone-300 bg-white"
                >
                  <option value="tv">TV</option>
                  <option value="radio">Radio</option>
                  <option value="agence">Agence</option>
                  <option value="institution">Institution</option>
                  <option value="presse">Presse</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">URL du flux RSS / YouTube / WP REST *</label>
              <input
                type="url"
                required
                value={newFeedUrl}
                onChange={(e) => setNewFeedUrl(e.target.value)}
                placeholder="https://.../feed/ ou youtube.com/feeds/videos.xml?channel_id=..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">Site web officiel</label>
              <input
                type="url"
                value={newWebsite}
                onChange={(e) => setNewWebsite(e.target.value)}
                placeholder="https://..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>
            <div>
              <label className="block font-bold text-stone-700 mb-1">Description / Notes</label>
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Journaux télévisés, communiqués..."
                className="w-full min-h-[40px] px-3 rounded-xl border border-stone-300"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="min-h-[38px] px-4 rounded-xl border border-stone-300 text-xs font-bold text-stone-700 cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={addingSource}
              className="min-h-[38px] px-5 rounded-xl bg-stone-900 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              {addingSource ? "Test de connexion en cours..." : "Tester et ajouter"}
            </button>
          </div>
        </form>
      )}

      {/* Liste des médias surveillés avec contrôle Suspendre / Réactiver */}
      <div className="bg-white rounded-3xl border border-stone-200 overflow-hidden shadow-2xs">
        <div className="px-5 py-4 border-b border-stone-200 flex flex-wrap items-center justify-between gap-3">
          <h4 className="text-sm font-black text-stone-900">
            Sources Médiatiques Surveillées ({filteredSources.length})
          </h4>
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {["TOUS", "Burkina Faso", "Mali", "Niger", "Confédération AES"].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCountryFilter(c)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer ${
                  countryFilter === c
                    ? "bg-stone-900 text-white"
                    : "bg-stone-100 text-stone-700 hover:bg-stone-200"
                }`}
              >
                {c === "TOUS" ? "Tous" : c}
              </button>
            ))}
          </div>
        </div>

        {loading && sources.length === 0 ? (
          <div className="p-6 text-xs text-stone-500">Chargement des sources médiatiques AES...</div>
        ) : (
          <div className="divide-y divide-stone-100">
            {filteredSources.map((s) => (
              <div
                key={s.id}
                className="px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-stone-50/70"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {s.format === "tv" ? (
                      <Tv className="w-4 h-4 text-[#EF2B2D] shrink-0" />
                    ) : (
                      <Radio className="w-4 h-4 text-[#009E49] shrink-0" />
                    )}
                    <span className="text-xs sm:text-sm font-black text-stone-900">{s.name}</span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 font-bold">
                      {s.country} · {s.sector === "public" ? "Public" : "Privé"} · {s.format}
                    </span>
                    {s.addedBy === "auto_discovery" && (
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 font-bold">
                        Auto-découvert
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-stone-500 truncate">
                    Flux : {s.feedUrl}
                  </div>
                  {s.status === "unavailable" && s.lastError && (
                    <div className="text-[11px] font-mono text-red-700">
                      Erreur réelle : {s.lastError}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <span className="text-xs font-mono tabular-nums text-stone-600">
                    {s.itemsCollectedCount} collecté(s)
                    {typeof s.latencyMs === "number" ? ` · ${s.latencyMs}ms` : ""}
                  </span>

                  {s.status === "operational" ? (
                    <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Opérationnel
                    </span>
                  ) : s.status === "suspended" ? (
                    <span className="px-2 py-1 rounded-lg bg-stone-100 border border-stone-300 text-stone-600 text-[11px] font-bold inline-flex items-center gap-1">
                      <PauseCircle className="w-3.5 h-3.5" />
                      Suspendu
                    </span>
                  ) : (
                    <span className="px-2 py-1 rounded-lg bg-red-50 border border-red-200 text-red-800 text-[11px] font-bold inline-flex items-center gap-1">
                      <WifiOff className="w-3.5 h-3.5" />
                      Indisponible
                    </span>
                  )}

                  <a
                    href={s.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Ouvrir le site officiel"
                    className="min-w-[34px] min-h-[34px] rounded-lg border border-stone-300 flex items-center justify-center text-stone-600 hover:bg-stone-100"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>

                  <button
                    type="button"
                    disabled={togglingId === s.id}
                    onClick={() => handleToggleSuspend(s)}
                    className={`min-h-[34px] px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 ${
                      s.active
                        ? "bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200"
                        : "bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
                    }`}
                  >
                    {s.active ? (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" />
                        <span>Suspendre</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>Réactiver</span>
                      </>
                    )}
                  </button>

                  {s.addedBy === "admin" && (
                    <button
                      type="button"
                      disabled={togglingId === s.id}
                      onClick={() => handleDeleteSource(s)}
                      title="Supprimer cette source"
                      className="min-w-[34px] min-h-[34px] rounded-lg border border-red-200 text-red-700 hover:bg-red-50 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Historique des cycles de collecte */}
      {syncStatus && syncStatus.syncHistory && syncStatus.syncHistory.length > 0 && (
        <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3">
          <h4 className="text-sm font-black text-stone-900">
            Journal des Cycles Automatiques & Erreurs de Collecte
          </h4>
          <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {syncStatus.syncHistory.slice(0, 8).map((log, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-stone-50 border border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="font-mono font-bold text-stone-900 tabular-nums">
                    {new Date(log.timestamp).toLocaleString("fr-FR")} · [{log.trigger}] · {log.durationMs}ms
                  </div>
                  <div className="text-stone-600 tabular-nums">
                    Sources : {log.sourcesOperational}/{log.sourcesChecked} actives ·{" "}
                    {log.itemsAdded} ajouté(s) · {log.transcriptionsGenerated} transcription(s) ·{" "}
                    {log.alertsEmitted} alerte(s)
                  </div>
                </div>
                {log.errors.length > 0 && (
                  <span className="text-[11px] font-mono text-red-700 font-semibold shrink-0">
                    {log.errors.length} erreur(s) réseau/HTTP
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

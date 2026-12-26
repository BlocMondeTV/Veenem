import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Headphones,
  Play,
  Pause,
  Volume2,
  VolumeX,
  Search,
  Calendar,
  User,
  Download,
  Share2,
  Clock,
  RefreshCw,
  ArrowUpDown,
  History,
  Radio,
  Check,
  RotateCcw,
} from "lucide-react";
import { useAuth } from "../firebase/AuthContext";
import type { RadioRecordingItem, RadioListenHistoryItem } from "../types";

interface PodcastsReplaysViewProps {
  onOpenLive?: () => void;
}

function formatDurationClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(Number(totalSec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${m}:${String(rem).padStart(2, "0")}`;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 Ko";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

export const PodcastsReplaysView: React.FC<PodcastsReplaysViewProps> = ({ onOpenLive }) => {
  const { user } = useAuth();
  const effectiveUserId = user?.uid || "anonymous_user";

  const [episodes, setEpisodes] = useState<RadioRecordingItem[]>([]);
  const [hosts, setHosts] = useState<string[]>([]);
  const [historyItems, setHistoryItems] = useState<RadioListenHistoryItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<"catalog" | "history">("catalog");

  // Filtres
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedHost, setSelectedHost] = useState<string>("ALL");
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");

  // Lecteur Audio HTML5 avec reprise automatique
  const [activeEpisode, setActiveEpisode] = useState<RadioRecordingItem | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [duration, setDuration] = useState<number>(0);
  const [volume, setVolume] = useState<number>(0.9);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingResumeTimeRef = useRef<number>(0);
  const lastProgressSentRef = useRef<number>(0);
  const lastTrackedTimeRef = useRef<number>(0);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const fetchEpisodes = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      if (selectedHost && selectedHost !== "ALL") params.set("host", selectedHost);
      if (selectedDate) params.set("date", selectedDate);
      params.set("sort", sortOrder);
      params.set("userId", effectiveUserId);

      const res = await fetch(`/api/podcasts?${params.toString()}`);
      const data = await res.json();
      if (data?.success) {
        setEpisodes(Array.isArray(data.episodes) ? data.episodes : []);
        setHosts(Array.isArray(data.hosts) ? data.hosts : []);
      }
    } catch {
      // Silencieux en cas de perte réseau brève
    } finally {
      setLoading(false);
    }
  }, [searchQuery, selectedHost, selectedDate, sortOrder, effectiveUserId]);

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(`/api/podcasts/history?userId=${encodeURIComponent(effectiveUserId)}`);
      const data = await res.json();
      if (data?.success) {
        setHistoryItems(Array.isArray(data.history) ? data.history : []);
      }
    } catch {}
  }, [effectiveUserId]);

  useEffect(() => {
    fetchEpisodes();
  }, [fetchEpisodes]);

  useEffect(() => {
    fetchHistory();
  }, [fetchHistory]);

  // Sauvegarde réelle de progression & reprise d'écoute
  const sendListenProgress = useCallback(
    async (
      episodeId: string,
      type: "podcast_play" | "podcast_progress",
      posSec: number,
      durSec: number,
      secondsDelta: number
    ) => {
      try {
        await fetch(`/api/podcasts/${encodeURIComponent(episodeId)}/listen`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: effectiveUserId,
            type,
            positionSeconds: Math.floor(posSec),
            durationSeconds: Math.floor(durSec),
            secondsDelta: Math.max(0, Math.round(secondsDelta)),
          }),
        });
      } catch {}
    },
    [effectiveUserId]
  );

  // Ouvrir / Lire un épisode (depuis catalogue ou depuis l'URL ?episode=...)
  const playEpisode = useCallback(
    async (ep: RadioRecordingItem, restartFromBeginning = false) => {
      const audio = audioRef.current;
      if (!audio) return;

      if (activeEpisode?.id === ep.id && !restartFromBeginning) {
        if (isPlaying) {
          audio.pause();
          setIsPlaying(false);
        } else {
          try {
            await audio.play();
            setIsPlaying(true);
          } catch {}
        }
        return;
      }

      const audioSrc = ep.audioUrl || `/api/podcasts/${encodeURIComponent(ep.id)}/audio`;
      const resumePos = !restartFromBeginning && ep.resume && !ep.resume.completed ? ep.resume.positionSeconds : 0;
      pendingResumeTimeRef.current = resumePos;
      lastTrackedTimeRef.current = resumePos;
      lastProgressSentRef.current = Date.now();

      setActiveEpisode(ep);
      setCurrentTime(resumePos);
      setDuration(ep.durationSeconds || 0);

      audio.src = audioSrc;
      audio.volume = isMuted ? 0 : volume;
      audio.playbackRate = playbackRate;
      audio.load();

      try {
        await audio.play();
        setIsPlaying(true);
        void sendListenProgress(ep.id, "podcast_play", resumePos, ep.durationSeconds || 0, 0);
        if (resumePos > 5) {
          showToast(`Reprise automatique à ${formatDurationClock(resumePos)}`);
        }
      } catch {
        setIsPlaying(false);
      }
    },
    [activeEpisode, isPlaying, isMuted, volume, playbackRate, sendListenProgress]
  );

  // Ouverture automatique si lien partagé ?episode=<id>
  useEffect(() => {
    if (typeof window === "undefined" || episodes.length === 0 || activeEpisode) return;
    const epId = new URLSearchParams(window.location.search).get("episode");
    if (epId) {
      const target = episodes.find((e) => e.id === epId);
      if (target) {
        setActiveEpisode(target);
        if (audioRef.current) {
          audioRef.current.src = target.audioUrl || `/api/podcasts/${encodeURIComponent(target.id)}/audio`;
        }
      }
    }
  }, [episodes, activeEpisode]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handleLoadedMetadata = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
      if (pendingResumeTimeRef.current > 0 && pendingResumeTimeRef.current < (audio.duration || Infinity)) {
        try {
          audio.currentTime = pendingResumeTimeRef.current;
        } catch {}
        pendingResumeTimeRef.current = 0;
      }
    };

    const handleTimeUpdate = () => {
      const cur = audio.currentTime || 0;
      setCurrentTime(cur);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : activeEpisode?.durationSeconds || 0;
      if (dur > 0) setDuration(dur);

      if (activeEpisode && Date.now() - lastProgressSentRef.current >= 5000) {
        const delta = Math.max(0, Math.min(15, cur - lastTrackedTimeRef.current));
        lastProgressSentRef.current = Date.now();
        lastTrackedTimeRef.current = cur;
        void sendListenProgress(activeEpisode.id, "podcast_progress", cur, dur, delta);
      }
    };

    const handlePause = () => {
      setIsPlaying(false);
      if (activeEpisode) {
        const cur = audio.currentTime || 0;
        const dur = Number.isFinite(audio.duration) ? audio.duration : activeEpisode.durationSeconds || 0;
        const delta = Math.max(0, Math.min(15, cur - lastTrackedTimeRef.current));
        lastTrackedTimeRef.current = cur;
        void sendListenProgress(activeEpisode.id, "podcast_progress", cur, dur, delta);
        void fetchHistory();
      }
    };

    const handleEnded = () => {
      setIsPlaying(false);
      if (activeEpisode) {
        const dur = Number.isFinite(audio.duration) ? audio.duration : activeEpisode.durationSeconds || 0;
        void sendListenProgress(activeEpisode.id, "podcast_progress", dur, dur, 2);
        void fetchHistory();
        void fetchEpisodes();
      }
    };

    const handleAudioError = () => {
      setIsPlaying(false);
      try {
        const payload = JSON.stringify({
          kind: "podcast_audio",
          reason: `Erreur média audio (${audio.error?.code || "réseau"})`,
        });
        if (navigator.sendBeacon) {
          navigator.sendBeacon("/api/telemetry/download-error", new Blob([payload], { type: "application/json" }));
        }
      } catch {}
    };

    audio.addEventListener("loadedmetadata", handleLoadedMetadata);
    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("error", handleAudioError);

    return () => {
      audio.removeEventListener("loadedmetadata", handleLoadedMetadata);
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("error", handleAudioError);
    };
  }, [activeEpisode, sendListenProgress, fetchHistory, fetchEpisodes]);

  const handleSeek = (val: number) => {
    if (!audioRef.current) return;
    audioRef.current.currentTime = val;
    setCurrentTime(val);
    lastTrackedTimeRef.current = val;
  };

  const handleVolumeChange = (val: number) => {
    setVolume(val);
    setIsMuted(val === 0);
    if (audioRef.current) {
      audioRef.current.volume = val;
      audioRef.current.muted = val === 0;
    }
  };

  const handleCyclePlaybackRate = () => {
    const rates = [1, 1.25, 1.5, 2];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  const handleShareEpisode = async (ep: RadioRecordingItem) => {
    const shareUrl = `${window.location.origin}/?tab=podcasts&episode=${encodeURIComponent(ep.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${ep.title} — Radio BMT26`,
          text: `Écoutez l'émission « ${ep.title} » animée par ${ep.hostName} sur BlocMonde TV 26.`,
          url: shareUrl,
        });
        return;
      }
    } catch {}
    try {
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        showToast("Lien du podcast copié dans le presse-papier !");
      }
    } catch {}
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 w-full space-y-6 animate-in fade-in duration-200">
      {/* Élément Audio HTML5 Universel (Android, iOS, Desktop) */}
      <audio ref={audioRef} preload="metadata" playsInline className="hidden" />

      {toastMsg && (
        <div className="fixed bottom-5 right-5 z-50 bg-slate-900 text-white border border-emerald-500/60 px-4 py-2.5 rounded-xl shadow-2xl text-xs font-bold flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* En-tête Institutionnel BMT26 */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 border border-slate-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pt-1">
          <div>
            <div className="flex items-center gap-2 text-xs font-black tracking-widest uppercase text-[#FCD116] mb-1">
              <Headphones className="w-4 h-4" />
              <span>ARCHIVES AUDIO OFFICIELLES</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              LES ÉMISSIONS DE BMT26 – PODCASTS ET REPLAYS
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Réécoutez en intégralité toutes les émissions diffusées en direct sur Radio BlocMonde TV 26, avec reprise automatique de lecture.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {onOpenLive && (
              <button
                onClick={onOpenLive}
                className="px-4 py-2 rounded-xl bg-[#EF2B2D] hover:bg-red-600 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-md"
              >
                <Radio className="w-4 h-4" />
                <span>Studio Direct</span>
              </button>
            )}
            <button
              onClick={() => {
                fetchEpisodes();
                fetchHistory();
              }}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Actualiser</span>
            </button>
          </div>
        </div>
      </div>

      {/* Lecteur Principal Persistant si un épisode est sélectionné */}
      {activeEpisode && (
        <div className="bg-slate-900 text-white rounded-2xl p-5 border border-emerald-500/40 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                LECTURE EN COURS
              </span>
              <h2 className="text-base sm:text-lg font-black text-white truncate">
                {activeEpisode.title}
              </h2>
              <p className="text-xs text-slate-400">
                Animé par <strong className="text-slate-200">{activeEpisode.hostName}</strong> •{" "}
                {new Date(activeEpisode.startedAt).toLocaleDateString("fr-FR", {
                  day: "2-digit",
                  month: "long",
                  year: "numeric",
                })}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCyclePlaybackRate}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-mono font-bold text-[#FCD116] cursor-pointer"
                title="Vitesse de lecture"
              >
                {playbackRate}x
              </button>

              <button
                onClick={() => playEpisode(activeEpisode, true)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                title="Reprendre depuis le début"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <button
                onClick={() => playEpisode(activeEpisode)}
                className="px-5 py-2.5 rounded-xl bg-[#009E49] hover:bg-emerald-600 text-white font-black text-xs flex items-center gap-2 cursor-pointer shadow-lg"
              >
                {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                <span>{isPlaying ? "Pause" : "Lire"}</span>
              </button>
            </div>
          </div>

          {/* Barre de progression & Volume */}
          <div className="space-y-2">
            <div className="flex items-center gap-3 text-xs font-mono text-slate-300">
              <span className="w-12 text-right">{formatDurationClock(currentTime)}</span>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration || activeEpisode.durationSeconds || 1)}
                step={1}
                value={Math.min(currentTime, duration || activeEpisode.durationSeconds || 1)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                className="flex-1 accent-[#009E49] cursor-pointer"
              />
              <span className="w-12">{formatDurationClock(duration || activeEpisode.durationSeconds)}</span>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleVolumeChange(isMuted ? 0.9 : 0)}
                  className="text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Couper ou activer le son"
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleVolumeChange(Number(e.target.value))}
                  className="w-24 accent-[#009E49] cursor-pointer"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleShareEpisode(activeEpisode)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Partager</span>
                </button>
                {activeEpisode.downloadAllowed && (
                  <a
                    href={activeEpisode.downloadUrl || `/api/podcasts/${encodeURIComponent(activeEpisode.id)}/audio?download=1&userId=${encodeURIComponent(effectiveUserId)}`}
                    download
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-emerald-400 flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger MP3</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Navigation Catalogue / Historique & Barre de Recherche/Filtres */}
      <div className="bg-white rounded-2xl border border-stone-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode("catalog")}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === "catalog"
                  ? "bg-slate-950 text-white shadow-xs"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              <Headphones className="w-3.5 h-3.5" />
              <span>Toutes les émissions ({episodes.length})</span>
            </button>
            <button
              onClick={() => {
                setViewMode("history");
                fetchHistory();
              }}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                viewMode === "history"
                  ? "bg-slate-950 text-white shadow-xs"
                  : "bg-stone-100 text-stone-700 hover:bg-stone-200"
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Mon historique ({historyItems.length})</span>
            </button>
          </div>

          <button
            onClick={() => setSortOrder((prev) => (prev === "newest" ? "oldest" : "newest"))}
            className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortOrder === "newest" ? "Plus récentes d'abord" : "Plus anciennes d'abord"}</span>
          </button>
        </div>

        {viewMode === "catalog" && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher par titre ou sujet..."
                className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-hidden focus:border-[#009E49]"
              />
            </div>

            <div className="relative">
              <User className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <select
                value={selectedHost}
                onChange={(e) => setSelectedHost(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-hidden focus:border-[#009E49]"
              >
                <option value="ALL">Tous les animateurs</option>
                {hosts.map((h) => (
                  <option key={h} value={h}>
                    {h}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative flex items-center gap-2">
              <div className="relative flex-1">
                <Calendar className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-900 focus:outline-hidden focus:border-[#009E49]"
                />
              </div>
              {selectedDate && (
                <button
                  onClick={() => setSelectedDate("")}
                  className="px-2.5 py-2 rounded-xl bg-stone-100 text-stone-600 hover:text-stone-900 text-xs font-bold cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Liste des Émissions / Historique */}
      {viewMode === "catalog" ? (
        loading ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center text-stone-500 text-xs">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#009E49]" />
            Chargement des émissions enregistrées...
          </div>
        ) : episodes.length === 0 ? (
          <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-2">
            <Headphones className="w-8 h-8 text-stone-400 mx-auto" />
            <h3 className="text-sm font-bold text-stone-800">Aucune émission publiée pour le moment</h3>
            <p className="text-xs text-stone-500 max-w-md mx-auto">
              Chaque émission diffusée en direct depuis le Studio Radio BMT26 est automatiquement enregistrée, vérifiée et archivée ici dès la fin de l'antenne.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {episodes.map((ep) => {
              const isCurrent = activeEpisode?.id === ep.id;
              const resumePos = ep.resume && !ep.resume.completed ? ep.resume.positionSeconds : 0;
              const progressPct =
                ep.durationSeconds > 0 && resumePos > 0
                  ? Math.min(100, Math.round((resumePos / ep.durationSeconds) * 100))
                  : 0;

              return (
                <div
                  key={ep.id}
                  className={`bg-white rounded-2xl border p-4 sm:p-5 transition shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    isCurrent ? "border-[#009E49] ring-1 ring-[#009E49]/30" : "border-stone-200 hover:border-stone-300"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#009E49] text-[10px] font-black uppercase">
                        REPLAY BMT26
                      </span>
                      <span className="text-[11px] text-stone-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        {new Date(ep.startedAt).toLocaleDateString("fr-FR", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span className="text-[11px] text-stone-500 flex items-center gap-1 font-mono">
                        <Clock className="w-3 h-3" />
                        {formatDurationClock(ep.durationSeconds)}
                      </span>
                      <span className="text-[10px] text-stone-400 font-mono">
                        {formatFileSize(ep.fileSizeBytes)}
                      </span>
                    </div>

                    <h3 className="text-sm sm:text-base font-black text-stone-900">
                      {ep.title}
                    </h3>

                    {ep.description && (
                      <p className="text-xs text-stone-600 line-clamp-2">{ep.description}</p>
                    )}

                    <div className="flex items-center gap-3 text-xs text-stone-500 flex-wrap">
                      <span className="flex items-center gap-1 font-semibold text-stone-700">
                        <User className="w-3.5 h-3.5 text-[#EF2B2D]" />
                        {ep.hostName}
                      </span>
                      <span>• {ep.playsCount || 0} écoute{(ep.playsCount || 0) > 1 ? "s" : ""}</span>
                      {resumePos > 5 && (
                        <span className="text-[#009E49] font-bold">
                          • Reprendre à {formatDurationClock(resumePos)} ({progressPct}%)
                        </span>
                      )}
                    </div>

                    {progressPct > 0 && (
                      <div className="w-full max-w-xs h-1 bg-stone-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#009E49]" style={{ width: `${progressPct}%` }} />
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <button
                      onClick={() => playEpisode(ep)}
                      className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                        isCurrent && isPlaying
                          ? "bg-[#EF2B2D] text-white"
                          : "bg-[#009E49] hover:bg-emerald-700 text-white"
                      }`}
                    >
                      {isCurrent && isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 fill-current" />}
                      <span>
                        {isCurrent && isPlaying
                          ? "Pause"
                          : resumePos > 5
                          ? "Reprendre"
                          : "Écouter"}
                      </span>
                    </button>

                    <button
                      onClick={() => handleShareEpisode(ep)}
                      className="p-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 cursor-pointer"
                      title="Partager l'émission"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>

                    {ep.downloadAllowed && (
                      <a
                        href={ep.downloadUrl || `/api/podcasts/${encodeURIComponent(ep.id)}/audio?download=1&userId=${encodeURIComponent(effectiveUserId)}`}
                        download
                        className="p-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700"
                        title="Télécharger l'audio MP3"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : historyItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-2">
          <History className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-sm font-bold text-stone-800">Historique d'écoute vide</h3>
          <p className="text-xs text-stone-500">
            Les émissions que vous écoutez ou mettez en pause apparaîtront ici avec votre point de reprise exact.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {historyItems.map((h) => (
            <div
              key={h.recording.id}
              className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <h4 className="text-sm font-black text-stone-900">{h.recording.title}</h4>
                <p className="text-xs text-stone-500">
                  {h.recording.hostName} • Dernière écoute le{" "}
                  {new Date(h.lastListenedAt).toLocaleDateString("fr-FR", {
                    day: "2-digit",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {h.resume && !h.resume.completed
                    ? ` • Arrêté à ${formatDurationClock(h.resume.positionSeconds)} / ${formatDurationClock(h.recording.durationSeconds)}`
                    : " • Écouté en entier"}
                </p>
              </div>
              <button
                onClick={() => playEpisode(h.recording)}
                className="px-4 py-2 rounded-xl bg-[#009E49] hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>{h.resume && !h.resume.completed ? "Reprendre la lecture" : "Réécouter"}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

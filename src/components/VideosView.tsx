import React, { useState, useEffect, useRef, useCallback } from "react";
import Hls from "hls.js";
import {
  Play,
  Pause,
  Film,
  Volume2,
  VolumeX,
  Maximize2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  RotateCw,
  Search,
  ExternalLink,
  Clock,
  ShieldCheck,
} from "lucide-react";
import type { VideoProgramItem } from "../types";

const PROGRESS_STORAGE_PREFIX = "veenem_video_progress_";

function formatTime(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return "00:00";
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) {
    return `${h}:${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
  }
  return `${m < 10 ? "0" : ""}${m}:${s < 10 ? "0" : ""}${s}`;
}

function formatDateFr(iso?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function loadSavedProgress(videoId: string): number {
  try {
    const raw = localStorage.getItem(`${PROGRESS_STORAGE_PREFIX}${videoId}`);
    if (!raw) return 0;
    const parsed = parseFloat(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveProgress(videoId: string, seconds: number): void {
  try {
    if (!Number.isFinite(seconds) || seconds < 3) return;
    localStorage.setItem(`${PROGRESS_STORAGE_PREFIX}${videoId}`, String(Math.floor(seconds)));
  } catch {}
}

function clearSavedProgress(videoId: string): void {
  try {
    localStorage.removeItem(`${PROGRESS_STORAGE_PREFIX}${videoId}`);
  } catch {}
}

function isSafeHttpUrl(url?: string): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

export const VideosView: React.FC = () => {
  const [videos, setVideos] = useState<VideoProgramItem[]>([]);
  const [categories, setCategories] = useState<string[]>(["TOUTES"]);
  const [selectedCategory, setSelectedCategory] = useState<string>("TOUTES");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [selectedVideo, setSelectedVideo] = useState<VideoProgramItem | null>(null);

  // HTML5 / HLS Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [resumedFromSec, setResumedFromSec] = useState<number>(0);

  // Authorized External Embed activation (never autoplays sound on page load)
  const [embedActive, setEmbedActive] = useState(false);
  const [embedLoading, setEmbedLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const playerSectionRef = useRef<HTMLDivElement | null>(null);
  const lastSavedTickRef = useRef<number>(0);
  const viewedIdsRef = useRef<Set<string>>(new Set());
  const reportedErrorsRef = useRef<Set<string>>(new Set());

  const isDirectHtml5Video = useCallback((v: VideoProgramItem | null): boolean => {
    if (!v) return false;
    return v.format === "mp4" || v.format === "hls" || v.format === "webm" || !v.embedUrl;
  }, []);

  const reportPlaybackError = useCallback((video: VideoProgramItem, message: string) => {
    const dedupKey = `${video.id}:${message}`;
    if (reportedErrorsRef.current.has(dedupKey)) return;
    reportedErrorsRef.current.add(dedupKey);
    fetch(`/api/videos/${encodeURIComponent(video.id)}/error`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoTitle: video.title,
        streamUrl: video.streamUrl,
        errorMessage: message,
      }),
    }).catch(() => {});
  }, []);

  const recordRealView = useCallback((video: VideoProgramItem) => {
    if (viewedIdsRef.current.has(video.id)) return;
    viewedIdsRef.current.add(video.id);
    fetch(`/api/videos/${encodeURIComponent(video.id)}/view`, {
      method: "POST",
    })
      .then((r) => r.json())
      .then((d) => {
        if (d?.success && typeof d.viewsCount === "number") {
          setVideos((prev) =>
            prev.map((item) =>
              item.id === video.id ? { ...item, viewsCount: d.viewsCount } : item
            )
          );
          setSelectedVideo((prev) =>
            prev && prev.id === video.id ? { ...prev, viewsCount: d.viewsCount } : prev
          );
        }
      })
      .catch(() => {});
  }, []);

  const loadCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    setCatalogError(null);
    try {
      const params = new URLSearchParams();
      if (selectedCategory !== "TOUTES") params.set("category", selectedCategory);
      if (searchQuery.trim()) params.set("search", searchQuery.trim());
      params.set("limit", "80");

      const res = await fetch(`/api/videos?${params.toString()}`);
      const data = await res.json();
      if (!data?.success) {
        throw new Error(data?.error || "Impossible de charger les vidéos.");
      }

      const list: VideoProgramItem[] = Array.isArray(data.videos) ? data.videos : [];
      setVideos(list);
      if (Array.isArray(data.categories)) {
        setCategories(data.categories);
      }
      setSelectedVideo((prev) => {
        if (prev && list.some((x) => x.id === prev.id)) {
          return list.find((x) => x.id === prev.id) || list[0] || null;
        }
        return list[0] || null;
      });
    } catch (err: any) {
      setCatalogError(err?.message || "Erreur réseau lors du chargement des émissions.");
    } finally {
      setLoadingCatalog(false);
    }
  }, [selectedCategory, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadCatalog();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadCatalog]);

  // Initialize / attach HTML5 or HLS video source whenever selectedVideo changes
  useEffect(() => {
    if (!selectedVideo) return;

    // Reset UI state safely without autoplaying sound
    setIsPlaying(false);
    setIsBuffering(false);
    setHasError(false);
    setErrorMessage(null);
    setCurrentTime(0);
    setDuration(0);
    setEmbedActive(false);
    setEmbedLoading(false);

    const saved = loadSavedProgress(selectedVideo.id);
    setResumedFromSec(saved);

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const video = videoRef.current;
    if (!video || !isDirectHtml5Video(selectedVideo)) return;

    const currentUrl = selectedVideo.streamUrl;
    const isHls =
      selectedVideo.format === "hls" || currentUrl.toLowerCase().includes(".m3u8");

    if (isHls) {
      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
        });

        hls.loadSource(currentUrl);
        hls.attachMedia(video);

        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          setIsBuffering(false);
          setHasError(false);
        });

        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
              if (selectedVideo.fallbackUrl && video.src !== selectedVideo.fallbackUrl) {
                hls.destroy();
                hlsRef.current = null;
                video.src = selectedVideo.fallbackUrl;
                video.load();
                return;
              }
              const msg =
                "Flux HLS inaccessible ou bloqué par les règles CORS du serveur distant.";
              setHasError(true);
              setErrorMessage(msg);
              setIsBuffering(false);
              reportPlaybackError(selectedVideo, msg);
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
            } else {
              hls.destroy();
              hlsRef.current = null;
              const msg = "Format de flux HLS incompatible avec ce navigateur.";
              setHasError(true);
              setErrorMessage(msg);
              setIsBuffering(false);
              reportPlaybackError(selectedVideo, msg);
            }
          }
        });

        hlsRef.current = hls;
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        // Native HLS on iOS / Safari
        video.src = currentUrl;
        video.load();
      } else if (selectedVideo.fallbackUrl) {
        video.src = selectedVideo.fallbackUrl;
        video.load();
      } else {
        const msg = "Votre navigateur ne supporte pas la lecture HLS (.m3u8).";
        setHasError(true);
        setErrorMessage(msg);
        reportPlaybackError(selectedVideo, msg);
      }
    } else {
      // Direct MP4 / WebM
      video.src = currentUrl;
      video.load();
    }

    return () => {
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
  }, [selectedVideo, isDirectHtml5Video, reportPlaybackError]);

  // Sync volume, mute, playbackRate
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.volume = isMuted ? 0 : volume;
      videoRef.current.muted = isMuted;
      videoRef.current.playbackRate = playbackRate;
    }
  }, [volume, isMuted, playbackRate]);

  // Explicit user-initiated Play / Pause
  const handleTogglePlay = async () => {
    if (!selectedVideo) return;

    // External Embed (YouTube RTB / 3TV / Savane / Joliba / RTN / AES TV)
    if (!isDirectHtml5Video(selectedVideo)) {
      if (!embedActive) {
        setEmbedLoading(true);
        setEmbedActive(true);
        recordRealView(selectedVideo);
      }
      return;
    }

    const video = videoRef.current;
    if (!video) return;

    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
      saveProgress(selectedVideo.id, video.currentTime);
    } else {
      setIsBuffering(true);
      setHasError(false);
      setErrorMessage(null);
      try {
        const playPromise = video.play();
        if (playPromise !== undefined) {
          await playPromise;
        }
        setIsPlaying(true);
        setIsBuffering(false);
        recordRealView(selectedVideo);
      } catch (err: any) {
        setIsPlaying(false);
        setIsBuffering(false);
        if (err?.name === "NotAllowedError") {
          // Safari/Chrome mobile safety: start muted if sound gesture was blocked, never crash
          setIsMuted(true);
          video.muted = true;
          try {
            await video.play();
            setIsPlaying(true);
            recordRealView(selectedVideo);
          } catch {
            const msg = "Autorisez la lecture multimédia sur votre appareil pour démarrer cette vidéo.";
            setHasError(true);
            setErrorMessage(msg);
            reportPlaybackError(selectedVideo, msg);
          }
        } else {
          const msg = "Impossible de démarrer la lecture de cette vidéo (fichier indisponible ou format non supporté).";
          setHasError(true);
          setErrorMessage(msg);
          reportPlaybackError(selectedVideo, msg);
        }
      }
    }
  };

  const handleSeekBy = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video || !duration) return;
    const next = Math.max(0, Math.min(duration, video.currentTime + deltaSeconds));
    video.currentTime = next;
    setCurrentTime(next);
    if (selectedVideo) saveProgress(selectedVideo.id, next);
  };

  const handleRestartFromBeginning = () => {
    if (!selectedVideo) return;
    clearSavedProgress(selectedVideo.id);
    setResumedFromSec(0);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      setCurrentTime(0);
    }
  };

  const handleRetry = () => {
    if (!selectedVideo) return;
    setHasError(false);
    setErrorMessage(null);
    const video = videoRef.current;
    if (video && isDirectHtml5Video(selectedVideo)) {
      if (selectedVideo.fallbackUrl && video.src !== selectedVideo.fallbackUrl) {
        video.src = selectedVideo.fallbackUrl;
      } else {
        video.src = selectedVideo.streamUrl;
      }
      video.load();
      handleTogglePlay();
    } else if (selectedVideo.embedUrl) {
      setEmbedLoading(true);
      setEmbedActive(true);
    }
  };

  const toggleFullscreen = () => {
    const video = videoRef.current as any;
    const container = containerRef.current as any;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
      return;
    }
    if (container?.requestFullscreen) {
      container.requestFullscreen().catch(() => {
        if (video?.webkitEnterFullscreen) {
          video.webkitEnterFullscreen();
        }
      });
    } else if (video?.webkitEnterFullscreen) {
      // iOS Safari native fullscreen support
      video.webkitEnterFullscreen();
    }
  };

  const handleSelectVideoCard = (vid: VideoProgramItem) => {
    if (selectedVideo && videoRef.current && isDirectHtml5Video(selectedVideo)) {
      saveProgress(selectedVideo.id, videoRef.current.currentTime);
    }
    setSelectedVideo(vid);
    playerSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  const embedIframeSrc =
    selectedVideo?.embedUrl && embedActive && isSafeHttpUrl(selectedVideo.embedUrl)
      ? `${selectedVideo.embedUrl}${
          selectedVideo.embedUrl.includes("?") ? "&" : "?"
        }autoplay=1&rel=0&playsinline=1&modestbranding=1${isMuted ? "&mute=1" : ""}`
      : null;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 flex">
          <div className="h-full w-1/3 bg-[#EF2B2D]" />
          <div className="h-full w-1/3 bg-[#FCD116]" />
          <div className="h-full w-1/3 bg-[#009E49]" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-[#FCD116] bg-white/10 px-2.5 py-0.5 rounded-full inline-block font-mono">
              Antenne Vidéo Universelle • MP4 / HLS / Chaînes Autorisées
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              Vidéos — BlocMonde TV 26
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
              Journaux télévisés, reportages de terrain et émissions des chaînes publiques et privées autorisées. Lecteur HTML5 universel compatible Android, iOS et ordinateur avec reprise automatique de lecture.
            </p>
          </div>

          <button
            type="button"
            onClick={loadCatalog}
            disabled={loadingCatalog}
            className="self-start md:self-center min-h-[42px] px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-bold text-white inline-flex items-center gap-2 cursor-pointer shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 text-[#FCD116] ${loadingCatalog ? "animate-spin" : ""}`} />
            <span>Actualiser le catalogue</span>
          </button>
        </div>
      </div>

      {/* Main Video Player Screen */}
      {selectedVideo ? (
        <div
          ref={playerSectionRef}
          className="bg-stone-950 text-white rounded-3xl overflow-hidden border border-stone-800 shadow-2xl relative"
        >
          <div
            ref={containerRef}
            className="aspect-video w-full relative bg-black flex items-center justify-center overflow-hidden"
          >
            {/* CAS 1 : Lecteur HTML5 / HLS natif pour MP4, WebM, .m3u8 */}
            {isDirectHtml5Video(selectedVideo) ? (
              <>
                <video
                  ref={videoRef}
                  playsInline
                  // @ts-ignore
                  webkit-playsinline="true"
                  x5-playsinline="true"
                  preload="metadata"
                  poster={selectedVideo.thumbnailUrl}
                  onLoadStart={() => setIsBuffering(true)}
                  onWaiting={() => setIsBuffering(true)}
                  onStalled={() => setIsBuffering(true)}
                  onCanPlay={() => setIsBuffering(false)}
                  onPlaying={() => {
                    setIsBuffering(false);
                    setIsPlaying(true);
                    setHasError(false);
                    recordRealView(selectedVideo);
                  }}
                  onPause={() => {
                    setIsPlaying(false);
                    if (videoRef.current && selectedVideo) {
                      saveProgress(selectedVideo.id, videoRef.current.currentTime);
                    }
                  }}
                  onEnded={() => {
                    setIsPlaying(false);
                    if (selectedVideo) clearSavedProgress(selectedVideo.id);
                    setResumedFromSec(0);
                  }}
                  onTimeUpdate={() => {
                    if (videoRef.current && selectedVideo) {
                      const t = videoRef.current.currentTime;
                      setCurrentTime(t);
                      const now = Date.now();
                      if (now - lastSavedTickRef.current > 2000) {
                        lastSavedTickRef.current = now;
                        saveProgress(selectedVideo.id, t);
                      }
                    }
                  }}
                  onLoadedMetadata={() => {
                    const vid = videoRef.current;
                    if (!vid || !selectedVideo) return;
                    const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
                    setDuration(dur);
                    setIsBuffering(false);
                    const saved = loadSavedProgress(selectedVideo.id);
                    if (saved > 3 && (dur === 0 || saved < dur - 5)) {
                      vid.currentTime = saved;
                      setCurrentTime(saved);
                      setResumedFromSec(saved);
                    }
                  }}
                  onError={() => {
                    const vid = videoRef.current;
                    setIsBuffering(false);
                    setIsPlaying(false);

                    // Tentative automatique sur fallbackUrl si disponible
                    if (
                      selectedVideo.fallbackUrl &&
                      vid &&
                      vid.src !== selectedVideo.fallbackUrl
                    ) {
                      vid.src = selectedVideo.fallbackUrl;
                      vid.load();
                      return;
                    }

                    const mediaErr = vid?.error;
                    let detailedError = "Erreur de lecture du fichier vidéo.";
                    if (mediaErr) {
                      switch (mediaErr.code) {
                        case 1:
                          detailedError = "Chargement vidéo interrompu par le navigateur.";
                          break;
                        case 2:
                          detailedError =
                            "Erreur réseau : serveur vidéo inaccessible ou bloqué (CORS / connexion).";
                          break;
                        case 3:
                          detailedError =
                            "Erreur de décodage vidéo sur cet appareil (flux endommagé).";
                          break;
                        case 4:
                          detailedError =
                            "Format vidéo ou type MIME incompatible avec votre navigateur mobile/bureau.";
                          break;
                      }
                    }
                    setHasError(true);
                    setErrorMessage(detailedError);
                    reportPlaybackError(selectedVideo, detailedError);
                  }}
                  className="w-full h-full object-contain cursor-pointer bg-black"
                  onClick={handleTogglePlay}
                />

                {/* Miniature poster de secours si vidéo en pause et 0s */}
                {!isPlaying && !isBuffering && !hasError && selectedVideo.thumbnailUrl && currentTime === 0 && (
                  <img
                    src={selectedVideo.thumbnailUrl}
                    alt={selectedVideo.title}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-85"
                  />
                )}

                {/* Indicateur de chargement / Buffering */}
                {isBuffering && !hasError && (
                  <div className="absolute inset-0 bg-black/65 backdrop-blur-2xs flex flex-col items-center justify-center gap-3 z-20 pointer-events-none">
                    <RefreshCw className="w-10 h-10 text-[#FCD116] animate-spin" />
                    <span className="text-xs font-mono font-bold text-white tracking-wider bg-black/80 px-3.5 py-1.5 rounded-full border border-stone-700">
                      Chargement du flux vidéo...
                    </span>
                  </div>
                )}

                {/* Overlay d'erreur explicite */}
                {hasError && (
                  <div className="absolute inset-0 bg-stone-950/95 flex flex-col items-center justify-center p-5 text-center space-y-3 z-30">
                    <AlertTriangle className="w-11 h-11 text-[#EF2B2D]" />
                    <h3 className="text-sm sm:text-base font-bold text-white max-w-lg">
                      {errorMessage || "Cette vidéo n'a pas pu être lue."}
                    </h3>
                    <p className="text-xs text-stone-400 max-w-md">
                      L'incident a été signalé automatiquement à l'administration technique VEENEM.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handleRetry}
                        className="min-h-[42px] px-4 py-2 bg-[#EF2B2D] hover:bg-[#d82224] text-white rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Réessayer</span>
                      </button>
                      {isSafeHttpUrl(selectedVideo.sourcePageUrl) && (
                        <a
                          href={selectedVideo.sourcePageUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[42px] px-4 py-2 bg-stone-800 hover:bg-stone-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <span>Ouvrir la source</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {/* Gros bouton central Lecture (sans lancer de son automatiquement) */}
                {!isPlaying && !isBuffering && !hasError && (
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={`Lire ${selectedVideo.title}`}
                    className="absolute inset-0 w-full h-full flex flex-col items-center justify-center bg-black/45 hover:bg-black/35 transition cursor-pointer z-10"
                  >
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-r from-[#EF2B2D] to-[#009E49] text-white flex items-center justify-center shadow-2xl hover:scale-105 active:scale-95 transition-transform mb-3">
                      <Play className="w-8 h-8 sm:w-10 sm:h-10 ml-1 text-white fill-white" />
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 px-3">
                      <span className="text-xs font-mono font-bold text-[#FCD116] uppercase tracking-wider bg-black/75 px-3 py-1 rounded-full border border-white/10">
                        {resumedFromSec > 3
                          ? `Reprendre à ${formatTime(resumedFromSec)}`
                          : `Lire · ${selectedVideo.category}`}
                      </span>
                    </div>
                  </button>
                )}

                {/* Barre de contrôles HTML5 complète (Android / iOS / Ordinateur) */}
                <div className="absolute bottom-0 left-0 right-0 p-2.5 sm:p-4 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex flex-col gap-2 z-20">
                  {/* Progression */}
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      aria-label="Progression de la vidéo"
                      min="0"
                      max={duration > 0 ? duration : 100}
                      step="0.5"
                      value={duration > 0 ? currentTime : 0}
                      disabled={duration <= 0}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setCurrentTime(val);
                        if (videoRef.current) {
                          videoRef.current.currentTime = val;
                        }
                        if (selectedVideo) saveProgress(selectedVideo.id, val);
                      }}
                      className="w-full h-2 accent-[#EF2B2D] cursor-pointer bg-stone-700 rounded-lg"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1 sm:gap-2.5">
                      <button
                        type="button"
                        onClick={handleTogglePlay}
                        aria-label={isPlaying ? "Mettre en pause" : "Lire"}
                        className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg hover:bg-white/10 hover:text-[#FCD116] transition cursor-pointer"
                      >
                        {isPlaying ? (
                          <Pause className="w-5 h-5" />
                        ) : (
                          <Play className="w-5 h-5 fill-white" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSeekBy(-10)}
                        title="Reculer de 10 secondes"
                        aria-label="Reculer de 10 secondes"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 text-stone-200 cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSeekBy(10)}
                        title="Avancer de 10 secondes"
                        aria-label="Avancer de 10 secondes"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 text-stone-200 cursor-pointer"
                      >
                        <RotateCw className="w-4 h-4" />
                      </button>

                      {/* Volume & Muet */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setIsMuted(!isMuted)}
                          aria-label={isMuted ? "Rétablir le son" : "Couper le son"}
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-white/10 transition cursor-pointer"
                        >
                          {isMuted || volume === 0 ? (
                            <VolumeX className="w-4 h-4 text-red-400" />
                          ) : (
                            <Volume2 className="w-4 h-4 text-emerald-400" />
                          )}
                        </button>
                        <input
                          type="range"
                          aria-label="Volume"
                          min="0"
                          max="1"
                          step="0.05"
                          value={isMuted ? 0 : volume}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            setVolume(v);
                            setIsMuted(v === 0);
                          }}
                          className="w-16 accent-[#EF2B2D] cursor-pointer hidden sm:block"
                        />
                      </div>

                      <span className="font-mono text-[11px] text-stone-200 tabular-nums">
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2">
                      {resumedFromSec > 3 && (
                        <button
                          type="button"
                          onClick={handleRestartFromBeginning}
                          className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[10px] font-mono font-bold text-[#FCD116] cursor-pointer hidden sm:inline-block"
                        >
                          Début
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          setPlaybackRate((r) => (r === 1 ? 1.25 : r === 1.25 ? 1.5 : 1))
                        }
                        className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] font-mono font-bold text-stone-200 cursor-pointer"
                        title="Vitesse de lecture"
                      >
                        {playbackRate}x
                      </button>

                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        aria-label="Plein écran"
                        className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg hover:bg-white/10 hover:text-[#FCD116] transition cursor-pointer"
                        title="Plein écran"
                      >
                        <Maximize2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* CAS 2 : Vidéo officielle intégrée depuis plateforme autorisée (RTB, 3TV, Savane TV, Joliba, RTN, AES TV...) */
              <>
                {embedIframeSrc ? (
                  <div className="w-full h-full relative">
                    {embedLoading && (
                      <div className="absolute inset-0 bg-black/75 flex flex-col items-center justify-center gap-2 z-10 pointer-events-none">
                        <RefreshCw className="w-9 h-9 text-[#FCD116] animate-spin" />
                        <span className="text-xs font-mono font-bold text-white">
                          Chargement du lecteur vidéo...
                        </span>
                      </div>
                    )}
                    <iframe
                      src={embedIframeSrc}
                      title={selectedVideo.title}
                      onLoad={() => setEmbedLoading(false)}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                      allowFullScreen
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={`Lire ${selectedVideo.title}`}
                    className="w-full h-full relative flex flex-col items-center justify-center cursor-pointer group"
                  >
                    {selectedVideo.thumbnailUrl ? (
                      <img
                        src={selectedVideo.thumbnailUrl}
                        alt={selectedVideo.title}
                        className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-90 transition-opacity"
                      />
                    ) : (
                      <div className="absolute inset-0 bg-gradient-to-br from-stone-900 via-stone-950 to-black" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/30" />

                    <div className="relative z-10 flex flex-col items-center gap-3 px-4 text-center">
                      <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-r from-[#EF2B2D] to-[#009E49] text-white flex items-center justify-center shadow-2xl group-hover:scale-105 active:scale-95 transition-transform">
                        <Play className="w-8 h-8 sm:w-10 sm:h-10 ml-1 text-white fill-white" />
                      </div>
                      <span className="text-xs font-mono font-bold text-[#FCD116] uppercase tracking-wider bg-black/80 px-3.5 py-1 rounded-full border border-white/15">
                        Lancer la vidéo · {selectedVideo.category}
                      </span>
                    </div>
                  </button>
                )}
              </>
            )}
          </div>

          {/* Metadata Footer */}
          <div className="p-5 sm:p-6 bg-stone-900/90 border-t border-stone-800 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[#FCD116] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{selectedVideo.officialSource}</span>
                  {selectedVideo.verification?.reachable && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      Flux vérifié ({selectedVideo.format.toUpperCase()})
                    </span>
                  )}
                </div>
                <h2 className="text-base sm:text-lg font-black text-white mt-1 leading-snug">
                  {selectedVideo.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-stone-300 font-mono shrink-0">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-stone-400" />
                  {formatDateFr(selectedVideo.publishedAt)}
                </span>
                <span>•</span>
                <span className="tabular-nums">{selectedVideo.viewsCount} vues</span>
                {isSafeHttpUrl(selectedVideo.sourcePageUrl) && (
                  <a
                    href={selectedVideo.sourcePageUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-white inline-flex items-center gap-1 text-[11px]"
                  >
                    <span>Source</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
              {selectedVideo.description}
            </p>
          </div>
        </div>
      ) : loadingCatalog ? (
        <div className="bg-stone-950 text-white rounded-3xl p-12 border border-stone-800 flex flex-col items-center justify-center gap-3">
          <RefreshCw className="w-8 h-8 text-[#FCD116] animate-spin" />
          <p className="text-sm font-semibold text-stone-300">
            Chargement des véritables émissions & reportages...
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-3xl p-8 border border-stone-200 text-center space-y-2">
          <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
          <h3 className="text-base font-black text-stone-900">
            {catalogError || "Aucune vidéo publiée ne correspond à ce filtre."}
          </h3>
          <p className="text-xs text-stone-600">
            Modifiez vos critères de recherche ou actualisez le catalogue vidéo.
          </p>
        </div>
      )}

      {/* Search & Category Filters */}
      <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:p-4 space-y-3 shadow-2xs">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher une émission, un JT, un reportage ou une chaîne (RTB, 3TV, RTN, Joliba...)..."
            className="w-full min-h-[42px] pl-10 pr-4 py-2 rounded-xl border border-stone-300 bg-stone-50 text-sm text-stone-900 placeholder-stone-500 focus:outline-none focus:border-[#009E49] focus:bg-white"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition ${
                selectedCategory === cat
                  ? "bg-[#EF2B2D] text-white shadow-xs"
                  : "bg-stone-100 hover:bg-stone-200 text-stone-700"
              }`}
            >
              {cat === "TOUTES" ? "Toutes les rubriques" : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Video Playlist Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-stone-900 flex items-center gap-2">
            <Film className="w-4 h-4 text-[#EF2B2D]" />
            <span>Toutes les Émissions & Reportages</span>
          </h3>
          <span className="text-xs font-mono text-stone-500 tabular-nums">
            {videos.length} vidéo(s) disponible(s)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {videos.map((vid) => {
            const isSelected = selectedVideo?.id === vid.id;
            const savedSec = loadSavedProgress(vid.id);

            return (
              <button
                type="button"
                key={vid.id}
                onClick={() => handleSelectVideoCard(vid)}
                className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? "bg-stone-900 text-white border-[#EF2B2D] shadow-md ring-2 ring-[#EF2B2D]/30"
                    : "bg-white text-stone-900 border-stone-200 hover:border-stone-400 shadow-2xs"
                }`}
              >
                <div className="space-y-2 w-full">
                  <div className="h-36 rounded-xl bg-stone-900 flex items-center justify-center relative overflow-hidden">
                    {vid.thumbnailUrl ? (
                      <img
                        src={vid.thumbnailUrl}
                        alt={vid.title}
                        loading="lazy"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-stone-800 via-stone-900 to-black flex items-center justify-center">
                        <Film className="w-8 h-8 text-stone-600" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/25 flex items-center justify-center">
                      <div className="w-11 h-11 rounded-full bg-black/75 border border-white/25 flex items-center justify-center">
                        <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                      </div>
                    </div>

                    {vid.duration && (
                      <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono font-bold text-white">
                        {vid.duration}
                      </span>
                    )}
                    {savedSec > 3 && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#EF2B2D] text-[10px] font-mono font-bold text-white">
                        Reprise {formatTime(savedSec)}
                      </span>
                    )}
                  </div>

                  <span className="text-[10px] font-mono font-bold uppercase block text-[#EF2B2D]">
                    {vid.category}
                  </span>
                  <h4 className="font-bold text-xs line-clamp-2 leading-snug">
                    {vid.title}
                  </h4>
                  <p
                    className={`text-[11px] truncate ${
                      isSelected ? "text-stone-300" : "text-stone-500"
                    }`}
                  >
                    {vid.officialSource}
                  </p>
                </div>

                <div
                  className={`mt-3 pt-2 border-t flex items-center justify-between text-[10px] w-full ${
                    isSelected ? "border-stone-700 text-stone-300" : "border-stone-200/70 text-stone-500"
                  }`}
                >
                  <span>{formatDateFr(vid.publishedAt)}</span>
                  <span className="tabular-nums">{vid.viewsCount} vues</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

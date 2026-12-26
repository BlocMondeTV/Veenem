import crypto from "node:crypto";
import {
  getDatabase,
  type VideoFormatType,
  type VideoVerificationReport,
  type VideoPlaybackErrorLog,
  type VideoProgramItem,
  type AesMediaItem,
} from "./db.ts";

const FETCH_TIMEOUT_MS = 9000;
const MAX_ERROR_LOGS = 200;

/**
 * Validation stricte d'URL contre les adresses locales/privées (anti-SSRF)
 */
export function validateSafeVideoUrl(rawUrl: string): {
  valid: boolean;
  url?: URL;
  error?: string;
} {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { valid: false, error: "URL vidéo manquante." };
  }
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Format d'URL invalide." };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { valid: false, error: "Seuls les protocoles HTTP et HTTPS sont autorisés." };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "[::1]" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^fc00:/i.test(host) ||
    /^fd[0-9a-f]{2}:/i.test(host)
  ) {
    return { valid: false, error: "Hôte réseau privé ou local non autorisé." };
  }

  return { valid: true, url: parsed };
}

export function extractYouTubeVideoId(urlStr: string): string | null {
  if (!urlStr) return null;
  const patterns = [
    /(?:youtube\.com|youtube-nocookie\.com)\/embed\/([a-zA-Z0-9_-]{8,15})/i,
    /youtube\.com\/watch\?[^#]*v=([a-zA-Z0-9_-]{8,15})/i,
    /youtube\.com\/shorts\/([a-zA-Z0-9_-]{8,15})/i,
    /youtube\.com\/live\/([a-zA-Z0-9_-]{8,15})/i,
    /youtu\.be\/([a-zA-Z0-9_-]{8,15})/i,
  ];
  for (const re of patterns) {
    const m = urlStr.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

export function detectFormatFromUrlOrMime(urlStr: string, contentType?: string): VideoFormatType {
  if (extractYouTubeVideoId(urlStr)) return "youtube";
  const lowerUrl = urlStr.toLowerCase();
  const lowerMime = (contentType || "").toLowerCase();

  if (
    lowerUrl.includes(".m3u8") ||
    lowerMime.includes("mpegurl") ||
    lowerMime.includes("x-mpegurl")
  ) {
    return "hls";
  }
  if (lowerUrl.includes(".mp4") || lowerMime.includes("video/mp4")) {
    return "mp4";
  }
  if (lowerUrl.includes(".webm") || lowerMime.includes("video/webm")) {
    return "webm";
  }
  if (lowerMime.startsWith("video/")) {
    return "mp4";
  }
  if (
    lowerUrl.includes("dailymotion.com/embed") ||
    lowerUrl.includes("player.vimeo.com") ||
    lowerUrl.includes("facebook.com/plugins/video")
  ) {
    return "external_embed";
  }
  return "unknown";
}

export interface FullVideoProbeResult {
  report: VideoVerificationReport;
  normalizedStreamUrl: string;
  embedUrl?: string;
  videoId?: string;
  detectedThumbnailUrl?: string;
  detectedTitle?: string;
  detectedAuthor?: string;
}

/**
 * Vérification réelle côté serveur d'une URL vidéo :
 * - Existence réelle et code HTTP
 * - Type MIME et format (MP4, WebM, HLS .m3u8, YouTube oEmbed)
 * - CORS (critique pour hls.js sur mobile Android & desktop)
 * - Support des requêtes Range (critique pour la lecture/avance rapide mobile)
 */
export async function verifyVideoUrlReal(rawUrl: string): Promise<FullVideoProbeResult> {
  const checkedAt = new Date().toISOString();
  const urlCheck = validateSafeVideoUrl(rawUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    return {
      normalizedStreamUrl: rawUrl,
      report: {
        checkedAt,
        reachable: false,
        formatDetected: "unknown",
        corsAllowed: false,
        mobileCompatible: false,
        error: urlCheck.error || "URL invalide.",
      },
    };
  }

  const targetUrl = urlCheck.url.toString();
  const ytId = extractYouTubeVideoId(targetUrl);

  // 1. Vérification réelle YouTube via oEmbed + miniature
  if (ytId) {
    const startMs = Date.now();
    const watchUrl = `https://www.youtube.com/watch?v=${ytId}`;
    const embedUrl = `https://www.youtube-nocookie.com/embed/${ytId}`;
    const thumbUrl = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl)}&format=json`;

    try {
      const [oeRes, thumbRes] = await Promise.all([
        fetch(oembedUrl, {
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: { "User-Agent": "VEENEM-VideoVerifier/2.6" },
        }),
        fetch(thumbUrl, {
          method: "HEAD",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }),
      ]);
      const latencyMs = Date.now() - startMs;

      if (!oeRes.ok) {
        const errMsg =
          oeRes.status === 401 || oeRes.status === 403
            ? `Intégration bloquée par le diffuseur (HTTP ${oeRes.status}).`
            : oeRes.status === 404
            ? "Vidéo introuvable ou supprimée (HTTP 404)."
            : `Réponse oEmbed HTTP ${oeRes.status}.`;
        return {
          normalizedStreamUrl: watchUrl,
          embedUrl,
          videoId: ytId,
          detectedThumbnailUrl: thumbRes.ok ? thumbUrl : undefined,
          report: {
            checkedAt,
            reachable: false,
            httpStatus: oeRes.status,
            formatDetected: "youtube",
            corsAllowed: "not_applicable",
            embeddable: false,
            mobileCompatible: false,
            latencyMs,
            error: errMsg,
          },
        };
      }

      const oeData: any = await oeRes.json();
      const warnings: string[] = [];
      if (!thumbRes.ok) {
        warnings.push("Miniature haute qualité indisponible (fallback automatique activé).");
      }

      return {
        normalizedStreamUrl: watchUrl,
        embedUrl,
        videoId: ytId,
        detectedThumbnailUrl: thumbRes.ok ? thumbUrl : oeData?.thumbnail_url,
        detectedTitle: typeof oeData?.title === "string" ? oeData.title : undefined,
        detectedAuthor: typeof oeData?.author_name === "string" ? oeData.author_name : undefined,
        report: {
          checkedAt,
          reachable: true,
          httpStatus: oeRes.status,
          contentType: "text/html (YouTube Embed)",
          formatDetected: "youtube",
          corsAllowed: "not_applicable",
          embeddable: Boolean(oeData?.html),
          mobileCompatible: true,
          latencyMs,
          warnings: warnings.length > 0 ? warnings : undefined,
        },
      };
    } catch (err: any) {
      return {
        normalizedStreamUrl: watchUrl,
        embedUrl,
        videoId: ytId,
        report: {
          checkedAt,
          reachable: false,
          formatDetected: "youtube",
          corsAllowed: "not_applicable",
          embeddable: false,
          mobileCompatible: false,
          latencyMs: Date.now() - startMs,
          error: err?.message || "Impossible de contacter la plateforme vidéo.",
        },
      };
    }
  }

  // 2. Vérification réelle des flux directs MP4 / WebM / HLS (.m3u8)
  const startMs = Date.now();
  try {
    let res = await fetch(targetUrl, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { "User-Agent": "VEENEM-VideoVerifier/2.6" },
    });

    // Certains serveurs refusent HEAD (405/403/501) : on teste alors un GET borné
    if (res.status === 405 || res.status === 403 || res.status === 501) {
      res = await fetch(targetUrl, {
        method: "GET",
        redirect: "follow",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: {
          "User-Agent": "VEENEM-VideoVerifier/2.6",
          Range: "bytes=0-2047",
        },
      });
    }

    const latencyMs = Date.now() - startMs;
    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim();
    const acao = res.headers.get("access-control-allow-origin");
    const acceptRanges = (res.headers.get("accept-ranges") || "").toLowerCase();
    const formatDetected = detectFormatFromUrlOrMime(res.url || targetUrl, contentType);
    const corsAllowed = Boolean(acao && (acao === "*" || acao.startsWith("http")));
    const rangeSupported = acceptRanges.includes("bytes") || res.status === 206;

    if (!res.ok) {
      return {
        normalizedStreamUrl: targetUrl,
        report: {
          checkedAt,
          reachable: false,
          httpStatus: res.status,
          contentType,
          formatDetected,
          corsAllowed,
          rangeSupported,
          mobileCompatible: false,
          latencyMs,
          error: `Serveur vidéo inaccessible (HTTP ${res.status}).`,
        },
      };
    }

    const warnings: string[] = [];
    let isValidMedia = true;
    let errorMsg: string | undefined;

    if (formatDetected === "hls") {
      // Vérifier le manifeste M3U8 et les droits CORS requis par hls.js sur Chrome/Android/Desktop
      try {
        const m3u8Res = await fetch(targetUrl, {
          method: "GET",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
          headers: { "User-Agent": "VEENEM-VideoVerifier/2.6" },
        });
        const bodyText = (await m3u8Res.text()).slice(0, 2048);
        if (!bodyText.includes("#EXTM3U")) {
          isValidMedia = false;
          errorMsg = "Le fichier .m3u8 ne contient pas d'en-tête HLS valide (#EXTM3U).";
        }
      } catch (e: any) {
        isValidMedia = false;
        errorMsg = `Lecture du manifeste HLS impossible : ${e?.message || "erreur réseau"}`;
      }

      if (!corsAllowed) {
        warnings.push(
          "En-tête CORS (Access-Control-Allow-Origin) absent : la lecture HLS via hls.js peut être bloquée sur Android/Desktop (Safari iOS uniquement)."
        );
      }
    } else if (formatDetected === "mp4" || formatDetected === "webm") {
      if (contentType && contentType.includes("text/html")) {
        isValidMedia = false;
        errorMsg = "L'URL renvoie une page HTML au lieu d'un fichier vidéo MP4/WebM.";
      } else if (!rangeSupported) {
        warnings.push("En-tête Accept-Ranges absent : le défilement temporel (seek) sur mobile peut être limité.");
      }
    } else if (formatDetected === "unknown") {
      isValidMedia = false;
      errorMsg = `Format ou type MIME non reconnu pour le lecteur universel (${contentType || "inconnu"}). Utilisez MP4, WebM, HLS (.m3u8) ou un lien YouTube autorisé.`;
    }

    const mobileCompatible =
      isValidMedia &&
      (formatDetected === "mp4" ||
        formatDetected === "webm" ||
        (formatDetected === "hls" && corsAllowed));

    return {
      normalizedStreamUrl: targetUrl,
      report: {
        checkedAt,
        reachable: isValidMedia,
        httpStatus: res.status,
        contentType: contentType || undefined,
        formatDetected,
        corsAllowed: formatDetected === "hls" ? corsAllowed : "not_applicable",
        rangeSupported,
        embeddable: isValidMedia,
        mobileCompatible,
        latencyMs,
        error: errorMsg,
        warnings: warnings.length > 0 ? warnings : undefined,
      },
    };
  } catch (err: any) {
    const code = err?.cause?.code || err?.name;
    const errMsg =
      code === "AbortError"
        ? "Délai de connexion dépassé vers le serveur de stockage."
        : code === "ENOTFOUND"
        ? "Serveur de stockage introuvable (DNS ENOTFOUND)."
        : err?.message || "Erreur réseau lors de la vérification vidéo.";
    return {
      normalizedStreamUrl: targetUrl,
      report: {
        checkedAt,
        reachable: false,
        formatDetected: detectFormatFromUrlOrMime(targetUrl),
        corsAllowed: false,
        mobileCompatible: false,
        latencyMs: Date.now() - startMs,
        error: errMsg,
      },
    };
  }
}

function mapAesMediaItemToVideo(
  item: AesMediaItem,
  viewCounts: Record<string, number>
): VideoProgramItem | null {
  const ytId = item.videoId || extractYouTubeVideoId(item.embedUrl || item.sourceUrl || "");
  const streamUrl = item.sourceUrl || item.embedUrl || "";
  if (!ytId && !item.embedUrl) return null;

  const thumbnailUrl =
    item.mediaUrl && item.mediaUrl.startsWith("http")
      ? item.mediaUrl
      : ytId
      ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
      : undefined;

  return {
    id: item.id,
    title: item.title,
    description: item.summary || item.title,
    category: item.category || "Reportage",
    officialSource: `${item.sourceName}${item.country ? ` • ${item.country}` : ""}`,
    country: item.country,
    publishedAt: item.publishedAt,
    duration: item.isJournalTelevise ? "JT / Édition" : undefined,
    streamUrl: ytId ? `https://www.youtube.com/watch?v=${ytId}` : streamUrl,
    embedUrl: ytId ? `https://www.youtube-nocookie.com/embed/${ytId}` : item.embedUrl,
    videoId: ytId || undefined,
    thumbnailUrl,
    sourcePageUrl: item.sourceUrl,
    format: ytId ? "youtube" : detectFormatFromUrlOrMime(item.embedUrl || streamUrl),
    origin: "aes_media",
    published: true,
    verification: {
      checkedAt: item.collectedAt,
      reachable: true,
      formatDetected: ytId ? "youtube" : "external_embed",
      corsAllowed: "not_applicable",
      embeddable: true,
      mobileCompatible: true,
    },
    viewsCount: viewCounts[item.id] ?? 0,
    createdAt: item.collectedAt,
    updatedAt: item.collectedAt,
  };
}

/**
 * Catalogue public des Émissions & Reportages réels (Admin + Chaînes TV autorisées AES/BMT26)
 */
export async function getPublicVideoCatalog(filters?: {
  category?: string;
  search?: string;
  limit?: number;
}): Promise<{
  videos: VideoProgramItem[];
  categories: string[];
  total: number;
}> {
  const db = await getDatabase();
  const hiddenSet = new Set<string>(db.data.hiddenVideoIds || []);
  const viewCounts = db.data.videoViewCounts || {};
  const adminVideos = (db.data.videoPrograms || []).map((v: VideoProgramItem) => ({
    ...v,
    viewsCount: Math.max(v.viewsCount || 0, viewCounts[v.id] || 0),
  }));

  const adminById = new Map<string, VideoProgramItem>(
    adminVideos.map((v: VideoProgramItem) => [v.id, v])
  );

  // Fusionner d'abord les vidéos publiées gérées par l'admin
  const merged: VideoProgramItem[] = adminVideos.filter(
    (v: VideoProgramItem) => v.published && !hiddenSet.has(v.id)
  );

  const seenKeys = new Set<string>(
    merged.map((v) => v.videoId || v.streamUrl.toLowerCase())
  );

  // Ajouter les véritables émissions vidéo collectées depuis les chaînes TV AES autorisées
  const aesPool = [
    ...(db.data.aesMediaItems || []),
    ...(db.data.aesMediaArchives || []),
  ];

  for (const aesItem of aesPool) {
    if (hiddenSet.has(aesItem.id) || adminById.has(aesItem.id)) continue;
    const mapped = mapAesMediaItemToVideo(aesItem, viewCounts);
    if (!mapped) continue;
    const dedupKey = mapped.videoId || mapped.streamUrl.toLowerCase();
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    merged.push(mapped);
  }

  // Tri : vidéos admin priorisées si récentes, puis par date de publication réelle décroissante
  merged.sort((a, b) => {
    const tA = new Date(a.publishedAt).getTime() || 0;
    const tB = new Date(b.publishedAt).getTime() || 0;
    return tB - tA;
  });

  const categoriesSet = new Set<string>();
  for (const v of merged) {
    if (v.category) categoriesSet.add(v.category);
  }

  let filtered = merged;
  if (filters?.category && filters.category !== "TOUTES") {
    const cat = filters.category.toLowerCase();
    filtered = filtered.filter((v) => v.category.toLowerCase() === cat);
  }
  if (filters?.search?.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter((v) =>
      `${v.title} ${v.description} ${v.officialSource} ${v.category} ${v.country || ""}`
        .toLowerCase()
        .includes(q)
    );
  }

  const total = filtered.length;
  const limit = filters?.limit && filters.limit > 0 ? Math.min(filters.limit, 120) : 60;

  return {
    videos: filtered.slice(0, limit),
    categories: ["TOUTES", ...Array.from(categoriesSet)],
    total,
  };
}

export async function getAdminVideoCatalog(): Promise<{
  videos: VideoProgramItem[];
  errors: VideoPlaybackErrorLog[];
  stats: {
    total: number;
    publishedCount: number;
    adminCount: number;
    aesCount: number;
    verifiedOkCount: number;
    failingCount: number;
    playbackErrorReportsCount: number;
  };
}> {
  const db = await getDatabase();
  const hiddenSet = new Set<string>(db.data.hiddenVideoIds || []);
  const viewCounts = db.data.videoViewCounts || {};
  const adminVideos = (db.data.videoPrograms || []).map((v: VideoProgramItem) => ({
    ...v,
    viewsCount: Math.max(v.viewsCount || 0, viewCounts[v.id] || 0),
  }));
  const adminById = new Map<string, VideoProgramItem>(
    adminVideos.map((v: VideoProgramItem) => [v.id, v])
  );

  const combined: VideoProgramItem[] = [...adminVideos];
  const seenKeys = new Set<string>(
    combined.map((v) => v.videoId || v.streamUrl.toLowerCase())
  );

  const aesPool = [
    ...(db.data.aesMediaItems || []),
    ...(db.data.aesMediaArchives || []),
  ];

  for (const aesItem of aesPool) {
    if (hiddenSet.has(aesItem.id) || adminById.has(aesItem.id)) continue;
    const mapped = mapAesMediaItemToVideo(aesItem, viewCounts);
    if (!mapped) continue;
    const dedupKey = mapped.videoId || mapped.streamUrl.toLowerCase();
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    combined.push(mapped);
  }

  combined.sort((a, b) => {
    const tA = new Date(a.publishedAt).getTime() || 0;
    const tB = new Date(b.publishedAt).getTime() || 0;
    return tB - tA;
  });

  const errors = db.data.videoPlaybackErrors || [];

  return {
    videos: combined.slice(0, 150),
    errors,
    stats: {
      total: combined.length,
      publishedCount: combined.filter((v) => v.published).length,
      adminCount: adminVideos.length,
      aesCount: combined.filter((v) => v.origin === "aes_media").length,
      verifiedOkCount: combined.filter((v) => v.verification?.reachable).length,
      failingCount: combined.filter((v) => v.verification && !v.verification.reachable).length,
      playbackErrorReportsCount: errors.length,
    },
  };
}

export async function createAdminVideoProgram(payload: {
  title: string;
  description?: string;
  category?: string;
  officialSource?: string;
  country?: string;
  duration?: string;
  streamUrl: string;
  fallbackUrl?: string;
  thumbnailUrl?: string;
  published?: boolean;
}): Promise<{ success: boolean; video?: VideoProgramItem; error?: string }> {
  const probe = await verifyVideoUrlReal(payload.streamUrl);
  if (!probe.report.reachable) {
    return {
      success: false,
      error: probe.report.error || "La vidéo est inaccessible ou invalide lors de la vérification serveur.",
    };
  }

  if (payload.thumbnailUrl) {
    const thumbCheck = validateSafeVideoUrl(payload.thumbnailUrl);
    if (!thumbCheck.valid) {
      return { success: false, error: `Miniature invalide : ${thumbCheck.error}` };
    }
  }
  if (payload.fallbackUrl) {
    const fbCheck = validateSafeVideoUrl(payload.fallbackUrl);
    if (!fbCheck.valid) {
      return { success: false, error: `URL de secours invalide : ${fbCheck.error}` };
    }
  }

  const now = new Date().toISOString();
  const id = `vid_${crypto.randomBytes(6).toString("hex")}`;
  const video: VideoProgramItem = {
    id,
    title: payload.title.trim(),
    description: (payload.description || payload.title).trim(),
    category: (payload.category || "Émission & Reportage").trim(),
    officialSource: (payload.officialSource || "Rédaction BlocMonde TV 26").trim(),
    country: payload.country?.trim() || "Burkina Faso",
    publishedAt: now,
    duration: payload.duration?.trim() || undefined,
    streamUrl: probe.normalizedStreamUrl,
    fallbackUrl: payload.fallbackUrl?.trim() || undefined,
    embedUrl: probe.embedUrl,
    videoId: probe.videoId,
    thumbnailUrl: payload.thumbnailUrl?.trim() || probe.detectedThumbnailUrl,
    sourcePageUrl: probe.normalizedStreamUrl,
    format: probe.report.formatDetected,
    origin: "admin",
    published: payload.published !== false,
    verification: probe.report,
    viewsCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const db = await getDatabase();
  if (!db.data.videoPrograms) db.data.videoPrograms = [];
  db.data.videoPrograms.unshift(video);
  await db.write();

  return { success: true, video };
}

export async function updateAdminVideoProgram(
  id: string,
  patch: {
    title?: string;
    description?: string;
    category?: string;
    officialSource?: string;
    duration?: string;
    streamUrl?: string;
    fallbackUrl?: string;
    thumbnailUrl?: string;
    published?: boolean;
  }
): Promise<{ success: boolean; video?: VideoProgramItem; error?: string }> {
  const db = await getDatabase();
  if (!db.data.videoPrograms) db.data.videoPrograms = [];

  let existingIndex = db.data.videoPrograms.findIndex((v: VideoProgramItem) => v.id === id);
  let target: VideoProgramItem | undefined =
    existingIndex >= 0 ? db.data.videoPrograms[existingIndex] : undefined;

  // Si c'est une émission issue d'AES Media, on crée un override persistant dans videoPrograms
  if (!target) {
    const aesMatch = [...(db.data.aesMediaItems || []), ...(db.data.aesMediaArchives || [])].find(
      (a: AesMediaItem) => a.id === id
    );
    if (!aesMatch) {
      return { success: false, error: "Émission vidéo introuvable." };
    }
    const mapped = mapAesMediaItemToVideo(aesMatch, db.data.videoViewCounts || {});
    if (!mapped) {
      return { success: false, error: "Élément non compatible vidéo." };
    }
    target = mapped;
  }

  let nextStreamUrl = target.streamUrl;
  let nextEmbedUrl = target.embedUrl;
  let nextVideoId = target.videoId;
  let nextFormat = target.format;
  let nextVerification = target.verification;
  let nextThumb = patch.thumbnailUrl !== undefined ? patch.thumbnailUrl.trim() : target.thumbnailUrl;

  if (patch.streamUrl && patch.streamUrl.trim() !== target.streamUrl) {
    const probe = await verifyVideoUrlReal(patch.streamUrl);
    if (!probe.report.reachable) {
      return {
        success: false,
        error: probe.report.error || "Le nouveau lien vidéo est inaccessible lors de la vérification serveur.",
      };
    }
    nextStreamUrl = probe.normalizedStreamUrl;
    nextEmbedUrl = probe.embedUrl;
    nextVideoId = probe.videoId;
    nextFormat = probe.report.formatDetected;
    nextVerification = probe.report;
    if (!patch.thumbnailUrl && probe.detectedThumbnailUrl) {
      nextThumb = probe.detectedThumbnailUrl;
    }
  }

  const updated: VideoProgramItem = {
    ...target,
    title: patch.title !== undefined ? patch.title.trim() : target.title,
    description: patch.description !== undefined ? patch.description.trim() : target.description,
    category: patch.category !== undefined ? patch.category.trim() : target.category,
    officialSource:
      patch.officialSource !== undefined ? patch.officialSource.trim() : target.officialSource,
    duration: patch.duration !== undefined ? patch.duration.trim() : target.duration,
    streamUrl: nextStreamUrl,
    fallbackUrl: patch.fallbackUrl !== undefined ? patch.fallbackUrl.trim() || undefined : target.fallbackUrl,
    embedUrl: nextEmbedUrl,
    videoId: nextVideoId,
    thumbnailUrl: nextThumb || undefined,
    format: nextFormat,
    published: patch.published !== undefined ? patch.published : target.published,
    verification: nextVerification,
    updatedAt: new Date().toISOString(),
  };

  if (existingIndex >= 0) {
    db.data.videoPrograms[existingIndex] = updated;
  } else {
    db.data.videoPrograms.unshift(updated);
  }

  await db.write();
  return { success: true, video: updated };
}

export async function reverifyVideoProgram(id: string): Promise<{
  success: boolean;
  video?: VideoProgramItem;
  verification?: VideoVerificationReport;
  error?: string;
}> {
  const catalog = await getAdminVideoCatalog();
  const target = catalog.videos.find((v) => v.id === id);
  if (!target) {
    return { success: false, error: "Vidéo introuvable." };
  }

  const probe = await verifyVideoUrlReal(target.streamUrl);
  const db = await getDatabase();
  if (!db.data.videoPrograms) db.data.videoPrograms = [];

  const idx = db.data.videoPrograms.findIndex((v: VideoProgramItem) => v.id === id);
  const updated: VideoProgramItem = {
    ...target,
    embedUrl: probe.embedUrl || target.embedUrl,
    videoId: probe.videoId || target.videoId,
    thumbnailUrl: target.thumbnailUrl || probe.detectedThumbnailUrl,
    format: probe.report.formatDetected,
    verification: probe.report,
    updatedAt: new Date().toISOString(),
  };

  if (idx >= 0) {
    db.data.videoPrograms[idx] = updated;
  } else {
    db.data.videoPrograms.unshift(updated);
  }
  await db.write();

  return { success: true, video: updated, verification: probe.report };
}

export async function deleteAdminVideoProgram(id: string): Promise<{ success: boolean }> {
  const db = await getDatabase();
  if (!db.data.videoPrograms) db.data.videoPrograms = [];
  if (!db.data.hiddenVideoIds) db.data.hiddenVideoIds = [];

  const beforeLen = db.data.videoPrograms.length;
  db.data.videoPrograms = db.data.videoPrograms.filter((v: VideoProgramItem) => v.id !== id);
  const removedAdmin = db.data.videoPrograms.length < beforeLen;

  if (!db.data.hiddenVideoIds.includes(id)) {
    db.data.hiddenVideoIds.push(id);
  }

  await db.write();
  return { success: removedAdmin || true };
}

export async function recordVideoPlaybackView(videoId: string): Promise<number> {
  if (!videoId || typeof videoId !== "string") return 0;
  const db = await getDatabase();
  if (!db.data.videoViewCounts) db.data.videoViewCounts = {};
  const next = (db.data.videoViewCounts[videoId] || 0) + 1;
  db.data.videoViewCounts[videoId] = next;

  const adminItem = (db.data.videoPrograms || []).find((v: VideoProgramItem) => v.id === videoId);
  if (adminItem) {
    adminItem.viewsCount = next;
  }
  await db.write();
  return next;
}

function inferDeviceLabel(ua?: string): string {
  const s = (ua || "").toLowerCase();
  if (/android/.test(s)) return "Android";
  if (/iphone|ipad|ipod/.test(s)) return "iOS";
  if (/mobile/.test(s)) return "Mobile";
  return "Ordinateur";
}

export async function recordVideoPlaybackError(payload: {
  videoId: string;
  videoTitle: string;
  streamUrl: string;
  errorMessage: string;
  userAgent?: string;
}): Promise<VideoPlaybackErrorLog> {
  const db = await getDatabase();
  if (!db.data.videoPlaybackErrors) db.data.videoPlaybackErrors = [];

  const entry: VideoPlaybackErrorLog = {
    id: `verr_${crypto.randomBytes(5).toString("hex")}`,
    videoId: String(payload.videoId || "unknown").slice(0, 80),
    videoTitle: String(payload.videoTitle || "Vidéo sans titre").slice(0, 200),
    streamUrl: String(payload.streamUrl || "").slice(0, 500),
    errorMessage: String(payload.errorMessage || "Erreur de lecture inconnue").slice(0, 350),
    userAgent: payload.userAgent ? String(payload.userAgent).slice(0, 200) : undefined,
    deviceType: inferDeviceLabel(payload.userAgent),
    timestamp: new Date().toISOString(),
  };

  db.data.videoPlaybackErrors.unshift(entry);
  db.data.videoPlaybackErrors = db.data.videoPlaybackErrors.slice(0, MAX_ERROR_LOGS);
  await db.write();
  return entry;
}

export async function clearVideoPlaybackErrors(): Promise<void> {
  const db = await getDatabase();
  db.data.videoPlaybackErrors = [];
  await db.write();
}

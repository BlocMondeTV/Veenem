import type { Express, Request, Response, NextFunction } from "express";
import fs from "fs";
import path from "path";
import {
  getCurrentLiveSession,
  startLiveSession,
  stopLiveSession,
  updateLiveSessionBroadcast,
  updateLiveSessionListenerCount,
  getLiveInterventions,
  createLiveIntervention,
  updateLiveInterventionStatus,
  deleteLiveIntervention,
  createGuestSession,
  getGuestSessionByToken,
  updateGuestSessionStatus,
  getGuestSessionsForLive,
  type LiveInterventionRecord,
  verifyAdminSession,
  getStoredUserByEmail,
  getRadioRecordings,
  getRadioRecordingById,
  updateRadioRecording,
  deleteRadioRecording,
  recordRadioListenEvent,
  getUserRadioResumeMap,
  getUserRadioHistory,
  getRealRadioAdminStats,
  getRadioStudioConfig,
  updateRadioStudioConfig,
} from "./db.ts";
import {
  liveAudioBroadcaster,
  RADIO_RECORDINGS_DIR,
} from "./liveAudioBroadcaster.ts";
import { verifyFirebaseIdToken } from "./firebaseAuthVerify.ts";
import { OFFICIAL_CONTACT_EMAIL } from "./publicUrl.ts";

/**
 * Sécurité & Vérification stricte des permissions Animateur / Régie
 * Vérifie exclusivement un jeton de session administrateur valide ou un Firebase ID Token vérifié côté serveur.
 */
export async function verifyStaffRequest(req: Request): Promise<boolean> {
  const authHeader = req.headers.authorization || req.headers["x-admin-token"];
  const token = typeof authHeader === "string" ? authHeader.replace(/^Bearer\s+/i, "").trim() : "";
  if (!token) return false;

  // 1. Session administrateur serveur (adm_*)
  const adminSession = await verifyAdminSession(token);
  if (adminSession) {
    return true;
  }

  // 2. Firebase ID Token vérifié auprès d'Identity Toolkit
  const fbUser = await verifyFirebaseIdToken(token);
  if (fbUser && fbUser.emailVerified) {
    const cleanEmail = fbUser.email.toLowerCase();
    if (cleanEmail === OFFICIAL_CONTACT_EMAIL) {
      return true;
    }
    const stored = await getStoredUserByEmail(cleanEmail);
    if (
      stored &&
      stored.status === "active" &&
      ["principal_admin", "admin", "moderator", "journalist", "supervisor"].includes(String(stored.role).toLowerCase())
    ) {
      return true;
    }
  }

  return false;
}

type AuthMiddleware = (req: Request, res: Response, next: NextFunction) => any;

export function registerLiveRadioRoutes(
  app: Express,
  authenticateAdminMiddleware?: AuthMiddleware
): void {
  const adminGuard: AuthMiddleware = authenticateAdminMiddleware
    ? authenticateAdminMiddleware
    : async (req, res, next) => {
        if (await verifyStaffRequest(req)) return next();
        return res.status(401).json({ success: false, error: "Authentification administrateur requise." });
      };

  // ==========================================
  // 1. FLUX AUDIO RÉEL HLS & MP3 DES AUDITEURS
  // ==========================================

  // Playlist HLS en direct (Android / Chrome / iOS Safari natif)
  app.get("/api/radio/hls/live.m3u8", (req: Request, res: Response) => {
    const telemetry = liveAudioBroadcaster.getTelemetry();
    const hlsDir = liveAudioBroadcaster.getHlsDirectoryForCurrentSession();

    if (!telemetry.streamAvailable || !hlsDir) {
      return res.status(503).json({
        success: false,
        error: "Flux HLS direct non disponible actuellement.",
      });
    }

    const playlistPath = path.resolve(hlsDir, "live.m3u8");
    if (!playlistPath.startsWith(path.resolve(hlsDir) + path.sep) || !fs.existsSync(playlistPath)) {
      return res.status(503).json({
        success: false,
        error: "Playlist HLS en cours de préparation.",
      });
    }

    const listenerId = typeof req.query.lid === "string" ? req.query.lid.trim() : "";
    if (listenerId) {
      liveAudioBroadcaster.touchListener(listenerId);
    }

    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Access-Control-Allow-Origin", "*");

    let playlist = fs.readFileSync(playlistPath, "utf8");
    if (listenerId) {
      // Conserver le paramètre lid sur les segments pour comptage précis
      playlist = playlist.replace(/^(seg_[^\r\n]+\.ts)$/gm, `$1?lid=${encodeURIComponent(listenerId)}`);
    }
    return res.status(200).send(playlist);
  });

  // Segments HLS .ts sécurisés (path confinement strict)
  app.get("/api/radio/hls/:segment", (req: Request, res: Response) => {
    const segment = String(req.params.segment || "");
    if (!/^[a-zA-Z0-9._-]+\.ts$/.test(segment)) {
      return res.status(400).json({ success: false, error: "Segment HLS invalide." });
    }

    const hlsDir = liveAudioBroadcaster.getHlsDirectoryForCurrentSession();
    if (!hlsDir) {
      return res.status(404).json({ success: false, error: "Aucune diffusion HLS active." });
    }

    const resolvedDir = path.resolve(hlsDir);
    const segPath = path.resolve(resolvedDir, segment);
    if (!segPath.startsWith(resolvedDir + path.sep) || !fs.existsSync(segPath)) {
      return res.status(404).json({ success: false, error: "Segment HLS introuvable." });
    }

    const listenerId = typeof req.query.lid === "string" ? req.query.lid.trim() : "";
    if (listenerId) {
      liveAudioBroadcaster.touchListener(listenerId);
    }

    const stat = fs.statSync(segPath);
    res.setHeader("Content-Type", "video/mp2t");
    res.setHeader("Content-Length", String(stat.size));
    res.setHeader("Cache-Control", "public, max-age=10");
    res.setHeader("Access-Control-Allow-Origin", "*");
    fs.createReadStream(segPath).pipe(res);
  });

  // Flux HTTP MP3 progressif continu (repli compatible universel HTML5)
  app.get("/api/radio/stream", async (req: Request, res: Response) => {
    const telemetry = liveAudioBroadcaster.getTelemetry();
    if (!liveAudioBroadcaster.isLive() || (!telemetry.progressiveMp3Ready && !telemetry.streamAvailable)) {
      return res.status(503).json({
        success: false,
        error: "Le flux audio BMT26 est en attente de capture micro du studio.",
      });
    }

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Transfer-Encoding", "chunked");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Access-Control-Allow-Origin", "*");

    const listenerId =
      (typeof req.query.lid === "string" && req.query.lid.trim()) ||
      `http-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

    liveAudioBroadcaster.addListener(res, listenerId);
    const count = liveAudioBroadcaster.getListenerCount();
    try {
      await updateLiveSessionListenerCount(count);
    } catch {}

    req.on("close", async () => {
      liveAudioBroadcaster.removeListener(res);
      liveAudioBroadcaster.leaveListener(listenerId);
      try {
        await updateLiveSessionListenerCount(liveAudioBroadcaster.getListenerCount());
      } catch {}
    });

    if (!telemetry.progressiveMp3Ready) {
      // Flux ouvert prêt à recevoir les premières frames MP3 dès que FFmpeg les émet
      res.flushHeaders?.();
    }
  });

  // ==========================================
  // 1.b COMPTAGE RÉEL DES AUDITEURS ACTIFS
  // ==========================================
  app.post("/api/radio/listener/heartbeat", async (req: Request, res: Response) => {
    try {
      const { listenerId, sessionId, userId, isFirstJoin } = req.body || {};
      if (!listenerId || typeof listenerId !== "string") {
        return res.status(400).json({ success: false, error: "listenerId requis." });
      }
      const count = liveAudioBroadcaster.touchListener(listenerId.trim());
      if (isFirstJoin) {
        await recordRadioListenEvent({
          userId: userId || "anonymous_user",
          sessionId: sessionId || liveAudioBroadcaster.getSessionId() || undefined,
          type: "live_join",
          secondsDelta: 0,
        });
      }
      return res.json({
        success: true,
        listenerCount: count,
        telemetry: liveAudioBroadcaster.getTelemetry(),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/radio/listener/leave", async (req: Request, res: Response) => {
    try {
      let body: any = req.body;
      if (typeof body === "string") {
        try {
          body = JSON.parse(body);
        } catch {
          body = {};
        }
      }
      const listenerId = typeof body?.listenerId === "string" ? body.listenerId.trim() : "";
      const count = liveAudioBroadcaster.leaveListener(listenerId);
      return res.json({ success: true, listenerCount: count });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 2. TRANSMISSION DU FLUX MICRO (FALLBACK HTTP CHUNK + ÉTAT ANIMATEUR)
  // ==========================================
  app.post("/api/live/stream/chunk", async (req: Request, res: Response) => {
    let isAuthorized = await verifyStaffRequest(req);
    const { chunkBase64, sessionId, guestToken } = req.body;

    if (!isAuthorized && guestToken) {
      const guestSession = await getGuestSessionByToken(guestToken);
      if (guestSession && guestSession.status === "ON_AIR") {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return res.status(403).json({
        success: false,
        error: "Accès refusé : Seuls les animateurs autorisés et les invités mis à l'antenne peuvent émettre.",
      });
    }

    if (!chunkBase64) {
      return res.status(400).json({ success: false, error: "Chunk audio manquant." });
    }

    try {
      const buffer = Buffer.from(chunkBase64, "base64");
      if (typeof req.body?.micActive === "boolean") {
        liveAudioBroadcaster.setHostMicState(req.body.micActive);
      }
      await liveAudioBroadcaster.ingestAudioChunk(buffer, sessionId);
      const telemetry = liveAudioBroadcaster.getTelemetry();
      return res.json({
        success: true,
        bytesBroadcasted: buffer.length,
        listeners: telemetry.listenerCount,
        telemetry,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || "Erreur de transmission audio." });
    }
  });

  app.post("/api/live/host/state", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants." });
    }
    const { micActive } = req.body || {};
    liveAudioBroadcaster.setHostMicState(Boolean(micActive));
    return res.json({ success: true, telemetry: liveAudioBroadcaster.getTelemetry() });
  });

  // ==========================================
  // 3. STATUT ET GESTION DE LA SESSION LIVE
  // ==========================================
  app.get("/api/live/studio/config", async (_req: Request, res: Response) => {
    try {
      const studioConfig = await getRadioStudioConfig();
      return res.json({ success: true, studioConfig });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/live/studio/config", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({
        success: false,
        error: "Droits insuffisants pour modifier la configuration de l'antenne.",
      });
    }
    try {
      const { antennaPhone, antennaWhatsapp } = req.body || {};
      const studioConfig = await updateRadioStudioConfig({
        antennaPhone: typeof antennaPhone === "string" ? antennaPhone : undefined,
        antennaWhatsapp: typeof antennaWhatsapp === "string" ? antennaWhatsapp : undefined,
      });
      return res.json({ success: true, studioConfig });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.get("/api/live/session", async (_req: Request, res: Response) => {
    try {
      const [session, studioConfig] = await Promise.all([
        getCurrentLiveSession(),
        getRadioStudioConfig(),
      ]);
      const telemetry = liveAudioBroadcaster.getTelemetry();
      const activeDuplex = liveAudioBroadcaster.getActiveDuplex(session.id);

      // Si le serveur a redémarré et que DB disait LIVE mais broadcaster n'a pas de session active, corriger l'état honnêtement
      const effectiveIsLive = session.status === "LIVE" && liveAudioBroadcaster.isLive();

      return res.json({
        success: true,
        session: {
          ...session,
          status: effectiveIsLive ? "LIVE" : session.status === "LIVE" ? "OFFLINE" : session.status,
          listener_count: telemetry.listenerCount,
        },
        isLive: effectiveIsLive,
        streamAvailable: telemetry.streamAvailable,
        telemetry,
        listenerCount: telemetry.listenerCount,
        activeDuplex,
        studioConfig,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // Démarrer l'émission en direct (Animateur)
  app.post("/api/live/session/start", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({
        success: false,
        error: "Droits insuffisants pour démarrer l'émission en direct.",
      });
    }

    try {
      const { title, hostName, hostUserId, autoPublish } = req.body || {};
      const cleanTitle =
        typeof title === "string" && title.trim()
          ? title.trim()
          : "STUDIO ANTENNE EN DIRECT — BMT26";
      const cleanHostName =
        typeof hostName === "string" && hostName.trim() ? hostName.trim() : "Animateur BMT26";
      const cleanHostId =
        typeof hostUserId === "string" && hostUserId.trim()
          ? hostUserId.trim()
          : (req.headers["x-user-id"] as string) || "staff";

      const session = await startLiveSession({
        title: cleanTitle,
        hostUserId: cleanHostId,
        hostName: cleanHostName,
      });

      await liveAudioBroadcaster.startBroadcast({
        sessionId: session.id,
        title: session.title,
        hostUserId: cleanHostId,
        hostName: cleanHostName,
        startedAt: session.started_at || Date.now(),
        autoPublish: autoPublish !== undefined ? Boolean(autoPublish) : true,
      });

      return res.json({
        success: true,
        session,
        telemetry: liveAudioBroadcaster.getTelemetry(),
        message: "Studio ouvert. En attente du flux audio microphone pour mise à l'antenne.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // Couper l'antenne / Arrêter l'émission et finaliser l'enregistrement serveur
  app.post("/api/live/session/stop", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({
        success: false,
        error: "Droits insuffisants pour couper l'antenne.",
      });
    }

    try {
      const { sessionId, autoPublish } = req.body || {};
      const session = await stopLiveSession(sessionId);
      const recordingResult = await liveAudioBroadcaster.stopBroadcast({
        autoPublish: autoPublish !== undefined ? Boolean(autoPublish) : undefined,
      });

      return res.json({
        success: true,
        session,
        recording: recordingResult.recording,
        recordingVerified: recordingResult.verified,
        recordingError: recordingResult.error,
        telemetry: liveAudioBroadcaster.getTelemetry(),
        message: recordingResult.verified
          ? "Antenne coupée. Émission enregistrée, vérifiée et archivée avec succès."
          : "Antenne coupée. Studio en pause.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 4. PODCASTS ET REPLAYS BMT26 (ESPACE AUDITEUR)
  // ==========================================
  app.get("/api/podcasts", async (req: Request, res: Response) => {
    try {
      const search = typeof req.query.search === "string" ? req.query.search : undefined;
      const host = typeof req.query.host === "string" ? req.query.host : undefined;
      const date = typeof req.query.date === "string" ? req.query.date : undefined;
      const sort = req.query.sort === "oldest" ? "oldest" : "newest";
      const userId = typeof req.query.userId === "string" ? req.query.userId : "";

      const [episodes, allPublished, resumeMap] = await Promise.all([
        getRadioRecordings({ includeAll: false, search, host, date, sort }),
        getRadioRecordings({ includeAll: false }),
        userId ? getUserRadioResumeMap(userId) : Promise.resolve({}),
      ]);

      const hosts = Array.from(new Set(allPublished.map((r) => r.hostName).filter(Boolean))).sort();

      return res.json({
        success: true,
        count: episodes.length,
        episodes: episodes.map((ep) => ({
          ...ep,
          audioUrl: `/api/podcasts/${encodeURIComponent(ep.id)}/audio`,
          downloadUrl: ep.downloadAllowed
            ? `/api/podcasts/${encodeURIComponent(ep.id)}/audio?download=1`
            : null,
          resume: (resumeMap as any)[ep.id] || null,
        })),
        hosts,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.get("/api/podcasts/history", async (req: Request, res: Response) => {
    try {
      const userId = typeof req.query.userId === "string" ? req.query.userId.trim() : "";
      if (!userId) {
        return res.json({ success: true, history: [] });
      }
      const history = await getUserRadioHistory(userId);
      return res.json({
        success: true,
        history: history.map((h) => ({
          ...h,
          recording: {
            ...h.recording,
            audioUrl: `/api/podcasts/${encodeURIComponent(h.recording.id)}/audio`,
            downloadUrl: h.recording.downloadAllowed
              ? `/api/podcasts/${encodeURIComponent(h.recording.id)}/audio?download=1`
              : null,
          },
        })),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // Lecture HTTP Range (206 Partial Content) & téléchargement contrôlé par droits
  app.get("/api/podcasts/:id/audio", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const rec = await getRadioRecordingById(id);
      if (!rec) {
        return res.status(404).json({ success: false, error: "Enregistrement introuvable." });
      }

      const isAdmin = await verifyStaffRequest(req);
      const isDownload = req.query.download === "1";

      if (rec.status !== "PUBLISHED" && !isAdmin) {
        return res.status(403).json({ success: false, error: "Cette émission n'est pas publiée." });
      }

      if (isDownload && !rec.downloadAllowed && !isAdmin) {
        return res.status(403).json({
          success: false,
          error: "Le téléchargement est désactivé pour cette émission.",
        });
      }

      // Confinement strict du chemin disque
      const resolvedFile = path.resolve(RADIO_RECORDINGS_DIR, path.basename(rec.fileName || rec.filePath));
      if (
        !resolvedFile.startsWith(RADIO_RECORDINGS_DIR + path.sep) ||
        !fs.existsSync(resolvedFile)
      ) {
        return res.status(404).json({ success: false, error: "Fichier audio introuvable sur le serveur." });
      }

      const stat = fs.statSync(resolvedFile);
      if (!stat.isFile() || stat.size <= 0) {
        return res.status(404).json({ success: false, error: "Fichier audio vide." });
      }

      const total = stat.size;
      const mime = rec.mimeType || "audio/mpeg";
      res.setHeader("Accept-Ranges", "bytes");
      res.setHeader("Content-Type", mime);
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=3600");

      if (isDownload) {
        const safeDownloadName = `${rec.title.replace(/[^a-zA-Z0-9_-]+/g, "_").slice(0, 60) || rec.id}.mp3`;
        res.setHeader("Content-Disposition", `attachment; filename="${safeDownloadName}"`);
        void recordRadioListenEvent({
          userId: (req.query.userId as string) || "anonymous_user",
          recordingId: rec.id,
          type: "download",
          secondsDelta: 0,
        }).catch(() => {});
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
        if (!match) {
          return res.status(416).setHeader("Content-Range", `bytes */${total}`).end();
        }
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
          return res.status(416).setHeader("Content-Range", `bytes */${total}`).end();
        }
        const chunkSize = end - start + 1;
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
        res.setHeader("Content-Length", String(chunkSize));
        fs.createReadStream(resolvedFile, { start, end }).pipe(res);
      } else {
        res.status(200);
        res.setHeader("Content-Length", String(total));
        fs.createReadStream(resolvedFile).pipe(res);
      }
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/podcasts/:id/listen", async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const { userId, type, secondsDelta, positionSeconds, durationSeconds } = req.body || {};
      const rec = await getRadioRecordingById(id);
      if (!rec) {
        return res.status(404).json({ success: false, error: "Émission introuvable." });
      }
      const eventType =
        type === "podcast_play" || type === "podcast_progress" || type === "download"
          ? type
          : "podcast_progress";
      await recordRadioListenEvent({
        userId: userId || "anonymous_user",
        recordingId: id,
        type: eventType,
        secondsDelta: Number(secondsDelta) || 0,
        positionSeconds: positionSeconds !== undefined ? Number(positionSeconds) : undefined,
        durationSeconds: durationSeconds !== undefined ? Number(durationSeconds) : rec.durationSeconds,
      });
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 5. ADMINISTRATION RADIO & PODCASTS (PROTÉGÉ ADMIN)
  // ==========================================
  app.get("/api/admin/radio/stats", adminGuard, async (_req: Request, res: Response) => {
    try {
      const telemetry = liveAudioBroadcaster.getTelemetry();
      const stats = await getRealRadioAdminStats(telemetry.listenerCount, telemetry.streamAvailable);
      return res.json({ success: true, stats, telemetry });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.get("/api/admin/radio/recordings", adminGuard, async (req: Request, res: Response) => {
    try {
      const status = typeof req.query.status === "string" ? req.query.status : "ALL";
      const search = typeof req.query.search === "string" ? req.query.search : undefined;
      const recordings = await getRadioRecordings({
        includeAll: true,
        status,
        search,
        sort: "newest",
      });
      return res.json({
        success: true,
        count: recordings.length,
        recordings: recordings.map((r) => ({
          ...r,
          fileExistsOnDisk: fs.existsSync(
            path.resolve(RADIO_RECORDINGS_DIR, path.basename(r.fileName || r.filePath))
          ),
          audioUrl: `/api/podcasts/${encodeURIComponent(r.id)}/audio`,
        })),
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.patch("/api/admin/radio/recordings/:id", adminGuard, async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const existing = await getRadioRecordingById(id);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Enregistrement introuvable." });
      }

      const { title, description, hostName, status, downloadAllowed } = req.body || {};
      const patch: any = {};

      if (typeof title === "string" && title.trim()) patch.title = title.trim();
      if (typeof description === "string") patch.description = description.trim();
      if (typeof hostName === "string" && hostName.trim()) patch.hostName = hostName.trim();
      if (typeof downloadAllowed === "boolean") patch.downloadAllowed = downloadAllowed;

      if (status && ["PUBLISHED", "UNPUBLISHED", "ARCHIVED"].includes(status)) {
        if (status === "PUBLISHED" && (!existing.verifiedIntegrity || existing.fileSizeBytes <= 0)) {
          return res.status(400).json({
            success: false,
            error: "Impossible de publier : aucun fichier audio valide vérifié sur disque.",
          });
        }
        patch.status = status;
      }

      const updated = await updateRadioRecording(id, patch);
      return res.json({ success: true, recording: updated });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.delete("/api/admin/radio/recordings/:id", adminGuard, async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const existing = await getRadioRecordingById(id);
      if (!existing) {
        return res.status(404).json({ success: false, error: "Enregistrement introuvable." });
      }

      const resolvedFile = path.resolve(
        RADIO_RECORDINGS_DIR,
        path.basename(existing.fileName || existing.filePath)
      );
      if (resolvedFile.startsWith(RADIO_RECORDINGS_DIR + path.sep) && fs.existsSync(resolvedFile)) {
        try {
          fs.unlinkSync(resolvedFile);
        } catch {}
      }

      await deleteRadioRecording(id);
      return res.json({ success: true, message: "Enregistrement et fichier audio supprimés définitivement." });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 6. INTERVENTIONS ET NOTES VOCALES RÉELLES
  // ==========================================
  app.get("/api/live/interventions", async (_req: Request, res: Response) => {
    try {
      const interventions = await getLiveInterventions();
      const session = await getCurrentLiveSession();
      return res.json({
        success: true,
        interventions,
        session,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/live/interventions", async (req: Request, res: Response) => {
    try {
      const { user_name, city, type, duration, audio_data, audio_mime_type, topic, user_id } = req.body;

      if (!user_name || typeof user_name !== "string" || !user_name.trim()) {
        return res.status(400).json({ success: false, error: "Nom de l'auditeur obligatoire." });
      }

      if (type === "vocal" && !audio_data) {
        return res.status(400).json({ success: false, error: "Fichier audio manquant pour une note vocale." });
      }

      const intervention = await createLiveIntervention({
        user_id: user_id || (req.headers["x-user-id"] as string) || "anonymous_auditor",
        user_name: user_name.trim(),
        city: city?.trim() || "Burkina Faso",
        type: type || (audio_data ? "vocal" : "live_call"),
        audio_data,
        audio_mime_type: audio_mime_type || "audio/webm",
        duration: duration || "0:30",
        topic: topic?.trim(),
      });

      return res.status(201).json({
        success: true,
        intervention,
        message: "Message transmis avec succès à la Régie BMT26.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/live/interventions/:id/broadcast", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants pour diffuser à l'antenne." });
    }

    const { id } = req.params;
    const { onAir } = req.body;

    try {
      const nextStatus = onAir ? "BROADCASTING" : "BROADCASTED";
      const updated = await updateLiveInterventionStatus(id, nextStatus, {
        reviewed_by: (req.headers["x-user-id"] as string) || "animateur_bmt26",
      });

      if (!updated) {
        return res.status(404).json({ success: false, error: "Intervention introuvable." });
      }

      await updateLiveSessionBroadcast(
        onAir ? updated.id : null,
        onAir ? { id: updated.id, name: updated.user_name, audioData: updated.audio_data } : null
      );

      if (onAir && updated.audio_data) {
        try {
          const raw = updated.audio_data.includes(",")
            ? updated.audio_data.split(",")[1]
            : updated.audio_data;
          const audioBuf = Buffer.from(raw, "base64");
          liveAudioBroadcaster.broadcastAudioChunk(audioBuf);
        } catch {}
      }

      const session = await getCurrentLiveSession();
      return res.json({
        success: true,
        intervention: updated,
        session,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/live/interventions/:id/reject", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants pour refuser une intervention." });
    }

    const { id } = req.params;
    const { reason } = req.body;

    try {
      const updated = await updateLiveInterventionStatus(id, "REJECTED", {
        reviewed_by: (req.headers["x-user-id"] as string) || "animateur_bmt26",
        rejection_reason: reason || "Non retenu pour diffusion",
      });

      if (!updated) {
        return res.status(404).json({ success: false, error: "Intervention introuvable." });
      }

      const session = await getCurrentLiveSession();
      if (session.active_broadcast_caller_id === id) {
        await updateLiveSessionBroadcast(null, null);
      }

      return res.json({
        success: true,
        intervention: updated,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.delete("/api/live/interventions/:id", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants." });
    }

    const { id } = req.params;
    try {
      const success = await deleteLiveIntervention(id);
      return res.json({ success });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 7. INVITATIONS DUPLEX SÉCURISÉES (GUEST SESSIONS)
  // ==========================================
  app.post("/api/live/invitations", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({
        success: false,
        error: "Droits insuffisants : Seul l'administrateur ou la régie peut créer un lien de duplex.",
      });
    }

    try {
      const session = await getCurrentLiveSession();
      const { guest_name, role, validityHours } = req.body;

      const guestSession = await createGuestSession({
        live_session_id: session.id,
        created_by: (req.headers["x-user-id"] as string) || "animateur_bmt26",
        guest_name,
        role: role || "guest_expert",
        validityHours: validityHours || 2,
      });

      const host = req.get("host") || "localhost:3000";
      const protocol = req.protocol || "https";
      const guestJoinUrl = `${protocol}://${host}/live/guest-join?token=${guestSession.token}`;

      return res.json({
        success: true,
        invitation: guestSession,
        guestSession,
        joinUrl: guestJoinUrl,
        expiresAt: guestSession.expires_at,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.get("/api/live/invitations/:token", async (req: Request, res: Response) => {
    const { token } = req.params;
    try {
      const guestSession = await getGuestSessionByToken(token);
      if (!guestSession) {
        return res.status(404).json({
          success: false,
          error: "Lien d'invitation introuvable ou inexistant.",
          isValid: false,
        });
      }

      const isExpired = Date.now() > guestSession.expires_at || guestSession.status === "EXPIRED";
      if (isExpired) {
        return res.status(410).json({
          success: false,
          error: "Ce lien d'invitation a expiré pour des raisons de sécurité de l'antenne.",
          isValid: false,
          guestSession,
        });
      }

      const liveSession = await getCurrentLiveSession();
      return res.json({
        success: true,
        invitation: guestSession,
        guestSession,
        liveSession,
        isValid: true,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/live/invitations/:token/join", async (req: Request, res: Response) => {
    const { token } = req.params;
    const { guest_name, user_id } = req.body;

    try {
      const guestSession = await getGuestSessionByToken(token);
      if (!guestSession) {
        return res.status(404).json({ success: false, error: "Invitation introuvable." });
      }

      if (Date.now() > guestSession.expires_at || guestSession.status === "EXPIRED") {
        return res.status(410).json({ success: false, error: "Invitation expirée." });
      }

      const updated = await updateGuestSessionStatus(token, "CONNECTED", {
        guest_name: guest_name || guestSession.guest_name || "Invité Duplex",
        guest_user_id: user_id || (req.headers["x-user-id"] as string),
        webrtc_connected: true,
        is_on_air: false,
      });

      liveAudioBroadcaster.setDuplexActive(guestSession.live_session_id, {
        token: guestSession.token,
        name: updated?.guest_name || "Invité Duplex",
        isOnAir: false,
      });

      liveAudioBroadcaster.pushWebRtcSignal(guestSession.live_session_id, "guest", {
        type: "guest-joined",
        guestName: updated?.guest_name,
        guestToken: token,
      });

      const liveSession = await getCurrentLiveSession();
      return res.json({
        success: true,
        guestSession: updated,
        liveSession,
        message: "Connexion au duplex établie avec la régie BMT26.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.post("/api/live/invitations/:token/leave", async (req: Request, res: Response) => {
    const { token } = req.params;

    try {
      const guestSession = await getGuestSessionByToken(token);
      if (guestSession) {
        await updateGuestSessionStatus(token, "DISCONNECTED", {
          webrtc_connected: false,
          is_on_air: false,
        });

        liveAudioBroadcaster.removeDuplex(guestSession.live_session_id);

        liveAudioBroadcaster.pushWebRtcSignal(guestSession.live_session_id, "guest", {
          type: "guest-left",
          guestToken: token,
        });
      }

      return res.json({ success: true, message: "Duplex terminé." });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 8. CONTRÔLE RÉGIE DU DUPLEX (METTRE / RETIRER DE L'ANTENNE)
  // ==========================================
  app.post("/api/live/duplex/:sessionId/on-air", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({
        success: false,
        error: "Droits insuffisants : Seule la régie peut mettre ou retirer un invité de l'antenne.",
      });
    }

    const { sessionId } = req.params;
    const { guestToken, onAir } = req.body;

    try {
      if (guestToken) {
        await updateGuestSessionStatus(guestToken, onAir ? "ON_AIR" : "CONNECTED", {
          is_on_air: Boolean(onAir),
        });
      }

      liveAudioBroadcaster.setDuplexOnAir(sessionId, Boolean(onAir));

      liveAudioBroadcaster.pushWebRtcSignal(sessionId, "animator", {
        type: "on-air-change",
        onAir: Boolean(onAir),
        guestToken,
      });

      return res.json({
        success: true,
        isOnAir: Boolean(onAir),
        message: onAir
          ? "🔴 L'invité est désormais EN DIRECT À L'ANTENNE ! Son audio est diffusé à tous les auditeurs."
          : "L'invité a été retiré de l'antenne et est de retour en duplex privé régie.",
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 9. WEBRTC RÉEL — SIGNALISATION & ICE SERVERS (STUN / TURN)
  // ==========================================
  app.get("/api/live/webrtc/ice-servers", async (req: Request, res: Response) => {
    const role = typeof req.query.role === "string" ? req.query.role : "listener";
    const iceServers = liveAudioBroadcaster.getIceServers(role);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    return res.json({
      success: true,
      hasTurn: liveAudioBroadcaster.hasTurnConfigured(),
      iceServers,
    });
  });

  app.post("/api/live/webrtc/signal", async (req: Request, res: Response) => {
    const { sessionId, role, signalData, guestToken } = req.body;
    if (!sessionId || !role || !signalData) {
      return res.status(400).json({ success: false, error: "Paramètres de signalisation incomplets." });
    }

    if (role === "guest" && guestToken) {
      const sess = await getGuestSessionByToken(guestToken);
      if (!sess || sess.status === "EXPIRED") {
        return res.status(403).json({ success: false, error: "Session invité invalide ou expirée." });
      }
    }

    try {
      const signalItem = liveAudioBroadcaster.pushWebRtcSignal(
        sessionId,
        role as "animator" | "guest",
        signalData
      );
      return res.json({ success: true, signalId: signalItem.id });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.get("/api/live/webrtc/signal/:sessionId/:role", async (req: Request, res: Response) => {
    const { sessionId, role } = req.params;
    const since = Number(req.query.since || 0);

    try {
      const signals = liveAudioBroadcaster.pullWebRtcSignals(
        sessionId,
        role as "animator" | "guest",
        since
      );
      return res.json({ success: true, signals });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  app.get("/api/live/webrtc/events", (req: Request, res: Response) => {
    const sessionId = req.query.sessionId as string;
    const role = (req.query.role as string) || "guest";

    if (!sessionId) {
      return res.status(400).send("sessionId requis");
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    liveAudioBroadcaster.addSseClient(sessionId, role as "animator" | "guest", res);

    res.write(`data: ${JSON.stringify({ type: "connected", role, timestamp: Date.now() })}\n\n`);

    const heartbeat = setInterval(() => {
      if (!res.writableEnded) {
        res.write(": keepalive\n\n");
      }
    }, 15000);

    req.on("close", () => {
      clearInterval(heartbeat);
    });
  });

  app.get("/api/live/duplex/:sessionId/guests", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants." });
    }

    const { sessionId } = req.params;
    try {
      const guests = await getGuestSessionsForLive(sessionId);
      const activeDuplex = liveAudioBroadcaster.getActiveDuplex(sessionId);
      return res.json({
        success: true,
        guests,
        activeDuplex,
      });
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message });
    }
  });

  // ==========================================
  // 10. COMPATIBILITÉ ANCIENNES ROUTES
  // ==========================================
  app.get("/api/live/status", async (_req: Request, res: Response) => {
    const session = await getCurrentLiveSession();
    const telemetry = liveAudioBroadcaster.getTelemetry();
    const effectiveLive = session.status === "LIVE" && liveAudioBroadcaster.isLive();
    return res.json({
      success: true,
      status: {
        isLiveActive: effectiveLive,
        streamAvailable: telemetry.streamAvailable,
        title: session.title,
        hostName: telemetry.hostName || session.host_name,
        activeOnAirCallerId: session.active_broadcast_caller_id,
        activeOnAirAudio: session.active_broadcast_audio,
        viewersCount: telemetry.listenerCount,
        startedAt: session.started_at,
        sessionId: session.id,
        telemetry,
      },
    });
  });

  app.post("/api/live/status", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants." });
    }

    const { isLiveActive, title } = req.body;
    const session = isLiveActive ? await startLiveSession({ title }) : await stopLiveSession();
    if (isLiveActive) {
      await liveAudioBroadcaster.startBroadcast({
        sessionId: session.id,
        title: session.title,
        hostUserId: session.host_user_id || "staff",
        hostName: session.host_name || "Animateur BMT26",
        startedAt: session.started_at || Date.now(),
      });
    } else {
      await liveAudioBroadcaster.stopBroadcast();
    }
    return res.json({
      success: true,
      status: {
        isLiveActive: session.status === "LIVE",
        title: session.title,
        activeOnAirCallerId: session.active_broadcast_caller_id,
        activeOnAirAudio: session.active_broadcast_audio,
        viewersCount: liveAudioBroadcaster.getListenerCount(),
        startedAt: session.started_at,
        sessionId: session.id,
      },
    });
  });

  app.get("/api/live/callers", async (_req: Request, res: Response) => {
    const interventions = await getLiveInterventions();
    const session = await getCurrentLiveSession();
    const telemetry = liveAudioBroadcaster.getTelemetry();

    const callers = interventions.map((i: LiveInterventionRecord) => ({
      id: i.id,
      name: i.user_name + (i.city ? ` (${i.city})` : ""),
      city: i.city,
      type: i.type === "vocal" ? "Vocal Audio" : i.type === "duplex_request" ? "Direct WebRTC" : "Ligne Libre Antenne",
      status:
        i.status === "BROADCASTING"
          ? "EN DIRECT À L'ANTENNE"
          : i.status === "BROADCASTED"
          ? "Diffusé"
          : i.status === "REJECTED"
          ? "Refusé"
          : "En attente",
      duration: i.duration,
      audioData: i.audio_data,
      audioMimeType: i.audio_mime_type,
      createdAt: i.created_at,
      isLiveOnAir: i.status === "BROADCASTING",
    }));

    return res.json({
      success: true,
      callers,
      status: {
        isLiveActive: session.status === "LIVE" && liveAudioBroadcaster.isLive(),
        streamAvailable: telemetry.streamAvailable,
        title: session.title,
        activeOnAirCallerId: session.active_broadcast_caller_id,
        activeOnAirAudio: session.active_broadcast_audio,
        viewersCount: telemetry.listenerCount,
        startedAt: session.started_at,
        sessionId: session.id,
      },
    });
  });

  app.post("/api/live/callers", async (req: Request, res: Response) => {
    const { name, city, duration, audioData, audioMimeType } = req.body;
    const intervention = await createLiveIntervention({
      user_name: name || "Auditeur BMT26",
      city,
      type: audioData ? "vocal" : "live_call",
      duration,
      audio_data: audioData,
      audio_mime_type: audioMimeType,
    });

    const caller = {
      id: intervention.id,
      name: intervention.user_name + (intervention.city ? ` (${intervention.city})` : ""),
      city: intervention.city,
      type: intervention.type === "vocal" ? "Vocal Audio" : "Ligne Libre Antenne",
      status: "En attente",
      duration: intervention.duration,
      audioData: intervention.audio_data,
      audioMimeType: intervention.audio_mime_type,
      createdAt: intervention.created_at,
      isLiveOnAir: false,
    };

    return res.json({ success: true, caller });
  });

  app.post("/api/live/callers/:id/broadcast", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants." });
    }

    const { id } = req.params;
    const { onAir } = req.body;
    const updated = await updateLiveInterventionStatus(id, onAir ? "BROADCASTING" : "BROADCASTED");
    if (!updated) {
      return res.status(404).json({ success: false, error: "Introuvable." });
    }

    await updateLiveSessionBroadcast(
      onAir ? updated.id : null,
      onAir ? { id: updated.id, name: updated.user_name, audioData: updated.audio_data } : null
    );

    const session = await getCurrentLiveSession();
    return res.json({
      success: true,
      status: {
        isLiveActive: session.status === "LIVE",
        title: session.title,
        activeOnAirCallerId: session.active_broadcast_caller_id,
        activeOnAirAudio: session.active_broadcast_audio,
        viewersCount: liveAudioBroadcaster.getListenerCount(),
        startedAt: session.started_at,
        sessionId: session.id,
      },
    });
  });

  app.delete("/api/live/callers/:id", async (req: Request, res: Response) => {
    if (!(await verifyStaffRequest(req))) {
      return res.status(403).json({ success: false, error: "Droits insuffisants." });
    }
    const { id } = req.params;
    await deleteLiveIntervention(id);
    return res.json({ success: true });
  });
}

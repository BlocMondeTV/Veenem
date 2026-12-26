import type { Response } from "express";
import type { IncomingMessage, Server as HttpServer } from "http";
import { spawn, execFile, type ChildProcessWithoutNullStreams } from "child_process";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { promisify } from "util";
import { WebSocketServer, WebSocket } from "ws";
import {
  createRadioRecording,
  updateRadioRecording,
  getRadioRecordingBySessionId,
  createUserNotification,
  getPushSubscriptions,
  deletePushSubscriptionByEndpoint,
  verifyAdminSession,
  getStoredUserByEmail,
  updateLiveSessionListenerCount,
} from "./db.ts";
import { verifyFirebaseIdToken } from "./firebaseAuthVerify.ts";
import { OFFICIAL_CONTACT_EMAIL } from "./publicUrl.ts";
import webpush from "web-push";

const execFileAsync = promisify(execFile);

export const RADIO_RECORDINGS_DIR = path.resolve(process.cwd(), "data", "radio-recordings");
export const RADIO_HLS_ROOT_DIR = path.resolve("/tmp", "bmt26-hls");

// Assurer la création des dossiers de stockage réels au démarrage
try {
  fs.mkdirSync(RADIO_RECORDINGS_DIR, { recursive: true });
  fs.mkdirSync(RADIO_HLS_ROOT_DIR, { recursive: true });
} catch (err) {
  console.warn("[BMT26 Radio] Erreur création dossiers stockage:", err);
}

export interface WebRtcSignalItem {
  id: string;
  senderRole: "animator" | "guest";
  receiverRole: "animator" | "guest";
  type: string;
  data: any;
  timestamp: number;
}

export interface IceServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

export interface RadioStudioTelemetry {
  sessionId: string | null;
  sessionTitle: string;
  hostName: string;
  startedAt: number | null;
  micActive: boolean;
  hostConnected: boolean;
  streamTransmitting: boolean;
  hlsPlaylistReady: boolean;
  hlsSegmentCount: number;
  progressiveMp3Ready: boolean;
  streamAvailable: boolean;
  recordingActive: boolean;
  recordingId: string | null;
  recordingStatus: string | null;
  bytesReceived: number;
  lastChunkTimestamp: number;
  listenerCount: number;
  hlsUrl: string;
  progressiveUrl: string;
}

export interface ActiveBroadcastMetadata {
  sessionId: string;
  title: string;
  hostUserId: string;
  hostName: string;
  startedAt: number;
  autoPublish?: boolean;
}

function sanitizeSafeId(raw: string): string {
  const cleaned = String(raw || "").replace(/[^a-zA-Z0-9._-]/g, "");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    return `session-${Date.now()}`;
  }
  return cleaned;
}

function detectInputFormatFromMagic(chunk: Buffer): string | null {
  if (!chunk || chunk.length < 4) return null;
  // EBML / WebM / Matroska
  if (chunk[0] === 0x1a && chunk[1] === 0x45 && chunk[2] === 0xdf && chunk[3] === 0xa3) {
    return "webm";
  }
  // OggS
  if (chunk.subarray(0, 4).toString("ascii") === "OggS") {
    return "ogg";
  }
  // ID3 or MPEG sync frame (MP3)
  if (
    chunk.subarray(0, 3).toString("ascii") === "ID3" ||
    (chunk[0] === 0xff && (chunk[1] & 0xe0) === 0xe0)
  ) {
    return "mp3";
  }
  // RIFF / WAV
  if (chunk.subarray(0, 4).toString("ascii") === "RIFF") {
    return "wav";
  }
  // MP4 / M4A (ftyp at offset 4)
  if (chunk.length >= 8 && chunk.subarray(4, 8).toString("ascii") === "ftyp") {
    return "mp4";
  }
  return null;
}

async function probeAudioFile(filePath: string): Promise<{
  valid: boolean;
  durationSeconds: number;
  codec?: string;
  fileSizeBytes: number;
  error?: string;
}> {
  try {
    if (!fs.existsSync(filePath)) {
      return { valid: false, durationSeconds: 0, fileSizeBytes: 0, error: "Fichier introuvable sur disque." };
    }
    const stat = fs.statSync(filePath);
    if (stat.size <= 0) {
      return { valid: false, durationSeconds: 0, fileSizeBytes: 0, error: "Fichier audio vide (0 octet)." };
    }

    const { stdout } = await execFileAsync(
      "ffprobe",
      [
        "-v",
        "quiet",
        "-print_format",
        "json",
        "-show_format",
        "-show_streams",
        filePath,
      ],
      { timeout: 10000 }
    );

    const parsed = JSON.parse(stdout || "{}");
    const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
    const audioStream = streams.find((s: any) => s.codec_type === "audio");
    const durationRaw = Number(parsed?.format?.duration || audioStream?.duration || 0);
    const durationSeconds = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.max(1, Math.round(durationRaw)) : 0;

    if (!audioStream || durationSeconds <= 0) {
      return {
        valid: false,
        durationSeconds: 0,
        fileSizeBytes: stat.size,
        error: "Flux audio non valide ou durée nulle détectée par ffprobe.",
      };
    }

    return {
      valid: true,
      durationSeconds,
      codec: String(audioStream.codec_name || "mp3"),
      fileSizeBytes: stat.size,
    };
  } catch (err: any) {
    const size = fs.existsSync(filePath) ? fs.statSync(filePath).size : 0;
    return {
      valid: false,
      durationSeconds: 0,
      fileSizeBytes: size,
      error: err?.message || "Erreur d'analyse ffprobe.",
    };
  }
}

/**
 * Service de Diffusion Audio Réel (WebSocket + FFmpeg HLS/MP3 + Enregistrement Serveur + Signalisation WebRTC)
 * BlocMonde TV 26 — Ouagadougou • Bamako • Niamey
 */
class LiveAudioBroadcaster {
  // Progressive HTTP MP3 listeners (/api/radio/stream)
  private httpStreamListeners: Set<Response> = new Set();

  // Active listener sessions (HLS + HTTP + WS heartbeats, keyed by listenerId -> lastSeenMs)
  private activeListenerHeartbeats: Map<string, number> = new Map();

  // WebSocket status subscribers (/ws/radio-status)
  private statusWsClients: Set<WebSocket> = new Set();
  private ingestWsServer: WebSocketServer | null = null;
  private statusWsServer: WebSocketServer | null = null;

  // Broadcast Session State
  private isBroadcastingLive: boolean = false;
  private currentSessionId: string | null = null;
  private currentMetadata: ActiveBroadcastMetadata | null = null;
  private hostMicActive: boolean = false;
  private hostWsConnected: boolean = false;
  private lastHostSeenTimestamp: number = 0;
  private lastChunkTimestamp: number = 0;
  private bytesReceived: number = 0;
  private progressiveBytesEmitted: number = 0;
  private autoPublishOnStop: boolean = true;

  // Recent MP3 frame buffer so late-joining progressive listeners start cleanly
  private mp3RingBuffer: Buffer[] = [];
  private mp3RingTotalBytes: number = 0;
  private readonly MAX_RING_BYTES = 48 * 1024;

  // FFmpeg pipeline & recording state
  private ffmpegProcess: ChildProcessWithoutNullStreams | null = null;
  private ffmpegExitPromise: Promise<void> | null = null;
  private hlsDir: string | null = null;
  private recordingId: string | null = null;
  private recordingPartPaths: string[] = [];
  private partCounter: number = 0;
  private currentInputFormat: string | null = null;
  private notifiedSessions: Set<string> = new Set();
  private finalizeQueue: Promise<any> = Promise.resolve();
  private ingestQueue: Promise<void> = Promise.resolve();

  // WebRTC Duplex Signaling Store
  private webrtcSignals: Map<string, { animatorSignals: WebRtcSignalItem[]; guestSignals: WebRtcSignalItem[] }> = new Map();
  private sseClients: Map<string, Set<{ role: "animator" | "guest"; res: Response }>> = new Map();
  private activeDuplex: Map<string, { token: string; name: string; isOnAir: boolean; connectedAt: number }> = new Map();

  private statusBroadcastTimer: NodeJS.Timeout | null = null;

  constructor() {
    // Periodic pruning of expired listeners & status broadcast
    setInterval(() => {
      const pruned = this.pruneStaleListeners();
      if (pruned || this.isBroadcastingLive) {
        this.broadcastTelemetrySnapshot();
      }
    }, 3000);
  }

  // ==========================================
  // ATTACHEMENT WEBSOCKET SUR LE SERVEUR HTTP
  // ==========================================
  public attachToHttpServer(httpServer: HttpServer): void {
    if (this.ingestWsServer || this.statusWsServer) return;

    this.ingestWsServer = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
    this.statusWsServer = new WebSocketServer({ noServer: true });

    this.ingestWsServer.on("connection", (ws: WebSocket, req: IncomingMessage, context: { sessionId: string; isGuest: boolean }) => {
      console.log(`[BMT26 Radio WS Ingest] Connexion établie pour session=${context.sessionId} (guest=${context.isGuest})`);
      if (!context.isGuest) {
        this.hostWsConnected = true;
        this.lastHostSeenTimestamp = Date.now();
        this.broadcastTelemetrySnapshot();
      }

      ws.on("message", async (raw: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => {
        try {
          if (!isBinary) {
            const text = raw.toString();
            try {
              const ctrl = JSON.parse(text);
              if (ctrl.type === "mic_state") {
                this.hostMicActive = Boolean(ctrl.micActive);
                this.lastHostSeenTimestamp = Date.now();
                this.broadcastTelemetrySnapshot();
              } else if (ctrl.type === "ping") {
                this.lastHostSeenTimestamp = Date.now();
                ws.send(JSON.stringify({ type: "pong", telemetry: this.getTelemetry() }));
              }
            } catch {}
            return;
          }

          const buf = Buffer.isBuffer(raw)
            ? raw
            : Array.isArray(raw)
            ? Buffer.concat(raw)
            : Buffer.from(raw);

          if (buf.length > 0) {
            this.lastHostSeenTimestamp = Date.now();
            await this.ingestAudioChunk(buf, context.sessionId);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: "ack",
                  bytes: buf.length,
                  telemetry: this.getTelemetry(),
                })
              );
            }
          }
        } catch (err) {
          console.warn("[BMT26 Radio WS Ingest] Erreur traitement message:", err);
        }
      });

      ws.on("close", () => {
        if (!context.isGuest) {
          this.hostWsConnected = false;
          this.broadcastTelemetrySnapshot();
        }
      });

      ws.on("error", () => {
        if (!context.isGuest) {
          this.hostWsConnected = false;
        }
      });
    });

    this.statusWsServer.on("connection", (ws: WebSocket) => {
      this.statusWsClients.add(ws);
      try {
        ws.send(JSON.stringify({ type: "telemetry", telemetry: this.getTelemetry() }));
      } catch {}
      ws.on("close", () => {
        this.statusWsClients.delete(ws);
      });
      ws.on("error", () => {
        this.statusWsClients.delete(ws);
      });
    });

    httpServer.on("upgrade", async (req, socket, head) => {
      try {
        const urlObj = new URL(req.url || "/", "http://127.0.0.1");
        if (urlObj.pathname === "/ws/radio-status") {
          this.statusWsServer?.handleUpgrade(req, socket, head, (ws) => {
            this.statusWsServer?.emit("connection", ws, req);
          });
          return;
        }

        if (urlObj.pathname === "/ws/radio-ingest") {
          const token =
            urlObj.searchParams.get("token") ||
            (typeof req.headers.authorization === "string"
              ? req.headers.authorization.replace(/^Bearer\s+/i, "").trim()
              : "");
          const sessionId = urlObj.searchParams.get("sessionId") || this.currentSessionId || "";

          const authorized = await this.verifyWsStaffToken(token);
          if (!authorized) {
            socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
            socket.destroy();
            return;
          }

          this.ingestWsServer?.handleUpgrade(req, socket, head, (ws) => {
            this.ingestWsServer?.emit("connection", ws, req, {
              sessionId: sessionId || this.currentSessionId || "",
              isGuest: false,
            });
          });
          return;
        }
        // Laisser les autres upgrades (si existants) ne pas être cassés si autre middleware en utilise
      } catch {
        socket.destroy();
      }
    });
  }

  private async verifyWsStaffToken(token: string): Promise<boolean> {
    if (!token) return false;
    const adminSession = await verifyAdminSession(token);
    if (adminSession) return true;

    const fbUser = await verifyFirebaseIdToken(token);
    if (fbUser && fbUser.emailVerified) {
      const cleanEmail = fbUser.email.toLowerCase();
      if (cleanEmail === OFFICIAL_CONTACT_EMAIL) return true;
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

  // ==========================================
  // GESTION RÉELLE DES AUDITEURS CONNECTÉS
  // ==========================================
  public addListener(res: Response, listenerId?: string): void {
    this.httpStreamListeners.add(res);
    // Envoyer le buffer MP3 récent pour démarrage instantané
    if (this.mp3RingBuffer.length > 0 && !res.writableEnded) {
      try {
        for (const frame of this.mp3RingBuffer) {
          res.write(frame);
        }
      } catch {}
    }

    const lid = listenerId || `http-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    this.activeListenerHeartbeats.set(lid, Date.now());
    this.syncListenerCountToDb();
    this.broadcastTelemetrySnapshot();

    res.on("close", () => {
      this.httpStreamListeners.delete(res);
      this.activeListenerHeartbeats.delete(lid);
      this.syncListenerCountToDb();
      this.broadcastTelemetrySnapshot();
    });
  }

  public removeListener(res: Response): void {
    this.httpStreamListeners.delete(res);
    this.syncListenerCountToDb();
  }

  public touchListener(listenerId: string): number {
    if (listenerId) {
      this.activeListenerHeartbeats.set(listenerId, Date.now());
    }
    this.pruneStaleListeners();
    const count = this.getListenerCount();
    this.syncListenerCountToDb();
    this.broadcastTelemetrySnapshot();
    return count;
  }

  public leaveListener(listenerId: string): number {
    if (listenerId) {
      this.activeListenerHeartbeats.delete(listenerId);
    }
    this.pruneStaleListeners();
    const count = this.getListenerCount();
    this.syncListenerCountToDb();
    this.broadcastTelemetrySnapshot();
    return count;
  }

  private pruneStaleListeners(): boolean {
    const cutoff = Date.now() - 20000; // 20s TTL
    let changed = false;
    for (const [id, ts] of this.activeListenerHeartbeats.entries()) {
      if (ts < cutoff) {
        this.activeListenerHeartbeats.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  public getListenerCount(): number {
    this.pruneStaleListeners();
    return Math.max(this.activeListenerHeartbeats.size, this.httpStreamListeners.size);
  }

  private syncListenerCountToDb(): void {
    const count = this.getListenerCount();
    void updateLiveSessionListenerCount(count).catch(() => {});
  }

  // ==========================================
  // DÉMARRAGE / ARRÊT SESSION LIVE & PIPELINE FFMPEG
  // ==========================================
  public async startBroadcast(metadata: ActiveBroadcastMetadata): Promise<void> {
    // Attendre la finalisation éventuelle d'une session précédente
    await this.finalizeQueue.catch(() => {});

    if (this.ffmpegProcess) {
      await this.closeFfmpegGracefully();
    }

    const safeSessionId = sanitizeSafeId(metadata.sessionId);
    this.isBroadcastingLive = true;
    this.currentSessionId = metadata.sessionId;
    this.currentMetadata = metadata;
    this.hostMicActive = false;
    this.lastHostSeenTimestamp = Date.now();
    this.lastChunkTimestamp = 0;
    this.bytesReceived = 0;
    this.progressiveBytesEmitted = 0;
    this.mp3RingBuffer = [];
    this.mp3RingTotalBytes = 0;
    this.recordingPartPaths = [];
    this.partCounter = 0;
    this.currentInputFormat = null;
    this.autoPublishOnStop = metadata.autoPublish !== undefined ? Boolean(metadata.autoPublish) : true;

    // Préparer dossier HLS isolé pour la session
    const hlsDir = path.resolve(RADIO_HLS_ROOT_DIR, safeSessionId);
    if (!hlsDir.startsWith(RADIO_HLS_ROOT_DIR + path.sep)) {
      throw new Error("Chemin HLS invalide.");
    }
    fs.rmSync(hlsDir, { recursive: true, force: true });
    fs.mkdirSync(hlsDir, { recursive: true });
    this.hlsDir = hlsDir;

    // Créer l'enregistrement en base de données (RECORDING)
    const fileName = `${safeSessionId}.mp3`;
    const filePath = path.resolve(RADIO_RECORDINGS_DIR, fileName);
    const rec = await createRadioRecording({
      sessionId: metadata.sessionId,
      title: metadata.title,
      hostUserId: metadata.hostUserId,
      hostName: metadata.hostName,
      startedAt: new Date(metadata.startedAt).toISOString(),
      fileName,
      filePath,
      mimeType: "audio/mpeg",
      downloadAllowed: true,
    });
    this.recordingId = rec.id;

    this.broadcastTelemetrySnapshot();
  }

  public setHostMicState(micActive: boolean): void {
    this.hostMicActive = Boolean(micActive);
    this.lastHostSeenTimestamp = Date.now();
    this.broadcastTelemetrySnapshot();
  }

  private spawnFfmpegPipeline(inputFormat: string | null): void {
    if (!this.currentSessionId || !this.hlsDir) return;

    const safeSessionId = sanitizeSafeId(this.currentSessionId);
    const partIndex = this.partCounter++;
    const partPath = path.resolve(RADIO_RECORDINGS_DIR, `${safeSessionId}_part_${partIndex}.mp3`);
    this.recordingPartPaths.push(partPath);

    const hlsPlaylistPath = path.join(this.hlsDir, "live.m3u8");
    const hlsSegmentPattern = path.join(this.hlsDir, `seg_p${partIndex}_%05d.ts`);

    const args: string[] = [
      "-hide_banner",
      "-loglevel",
      "warning",
      "-fflags",
      "+nobuffer+genpts+discardcorrupt",
      "-analyzeduration",
      "400000",
      "-probesize",
      "65536",
    ];

    if (inputFormat) {
      args.push("-f", inputFormat);
    }

    args.push(
      "-i",
      "pipe:0",
      // Output 1 : HLS AAC (compatible Android, iOS Safari natif, Desktop hls.js)
      "-map",
      "0:a:0",
      "-vn",
      "-c:a",
      "aac",
      "-b:a",
      "96k",
      "-ac",
      "2",
      "-ar",
      "44100",
      "-f",
      "hls",
      "-hls_time",
      "2",
      "-hls_init_time",
      "1",
      "-hls_list_size",
      "6",
      "-hls_flags",
      "delete_segments+append_list+independent_segments",
      "-hls_segment_filename",
      hlsSegmentPattern,
      hlsPlaylistPath,
      // Output 2 : Flux MP3 progressif sur stdout (/api/radio/stream)
      "-map",
      "0:a:0",
      "-vn",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "96k",
      "-ac",
      "2",
      "-ar",
      "44100",
      "-flush_packets",
      "1",
      "-f",
      "mp3",
      "pipe:1",
      // Output 3 : Enregistrement serveur permanent sur disque
      "-map",
      "0:a:0",
      "-vn",
      "-c:a",
      "libmp3lame",
      "-b:a",
      "128k",
      "-ac",
      "2",
      "-ar",
      "44100",
      "-y",
      partPath
    );

    console.log(`[BMT26 Radio FFmpeg] Démarrage pipeline (format=${inputFormat || "auto"}, part=${partIndex})`);
    const proc = spawn("ffmpeg", args, { stdio: ["pipe", "pipe", "pipe"] });
    this.ffmpegProcess = proc;
    this.currentInputFormat = inputFormat;

    this.ffmpegExitPromise = new Promise<void>((resolve) => {
      proc.on("close", (code) => {
        if (this.ffmpegProcess === proc) {
          this.ffmpegProcess = null;
        }
        console.log(`[BMT26 Radio FFmpeg] Processus terminé (code=${code}, part=${partIndex})`);
        resolve();
      });
    });

    proc.stdout.on("data", (mp3Chunk: Buffer) => {
      if (!mp3Chunk || mp3Chunk.length === 0) return;
      this.progressiveBytesEmitted += mp3Chunk.length;

      // Maintenir buffer circulaire MP3
      this.mp3RingBuffer.push(mp3Chunk);
      this.mp3RingTotalBytes += mp3Chunk.length;
      while (this.mp3RingTotalBytes > this.MAX_RING_BYTES && this.mp3RingBuffer.length > 1) {
        const dropped = this.mp3RingBuffer.shift();
        if (dropped) this.mp3RingTotalBytes -= dropped.length;
      }

      // Diffuser aux auditeurs connectés en HTTP progressif
      for (const client of this.httpStreamListeners) {
        try {
          if (!client.writableEnded) {
            client.write(mp3Chunk);
          } else {
            this.httpStreamListeners.delete(client);
          }
        } catch {
          this.httpStreamListeners.delete(client);
        }
      }

      // Vérifier si l'antenne vient de devenir réellement disponible pour notifier
      this.checkAndEmitLiveReadyNotification();
    });

    proc.stderr.on("data", (errBuf: Buffer) => {
      const msg = errBuf.toString().trim();
      if (msg && !msg.includes("size=") && !msg.includes("time=")) {
        console.warn(`[BMT26 Radio FFmpeg stderr] ${msg}`);
      }
    });

    proc.stdin.on("error", () => {
      // Géré proprement si FFmpeg ferme avant écriture
    });
  }

  private async closeFfmpegGracefully(): Promise<void> {
    const proc = this.ffmpegProcess;
    const exitPromise = this.ffmpegExitPromise;
    if (!proc) return;

    this.ffmpegProcess = null;
    try {
      if (!proc.stdin.destroyed) {
        proc.stdin.end();
      }
    } catch {}

    if (exitPromise) {
      await Promise.race([
        exitPromise,
        new Promise<void>((resolve) => {
          setTimeout(() => {
            try {
              proc.kill("SIGTERM");
            } catch {}
            setTimeout(() => {
              try {
                proc.kill("SIGKILL");
              } catch {}
              resolve();
            }, 1000);
          }, 4500);
        }),
      ]);
    }
  }

  /**
   * Ingère un chunk audio réel (WebSocket binaire ou HTTP POST /api/live/stream/chunk)
   * Sérialisé pour préserver l'ordre strict des en-têtes WebM/OGG et éviter toute race FFmpeg.
   */
  public ingestAudioChunk(chunk: Buffer, sessionId?: string): Promise<void> {
    if (!chunk || chunk.length === 0) return Promise.resolve();

    const task = this.ingestQueue.then(
      () => this.processAudioChunkInternal(chunk, sessionId),
      () => this.processAudioChunkInternal(chunk, sessionId)
    );
    this.ingestQueue = task.then(
      () => undefined,
      () => undefined
    );
    return task;
  }

  private async processAudioChunkInternal(chunk: Buffer, sessionId?: string): Promise<void> {
    if (!chunk || chunk.length === 0) return;

    if (!this.isBroadcastingLive) {
      return;
    }

    if (sessionId && this.currentSessionId && sessionId !== this.currentSessionId) {
      // Ignorer chunks d'une ancienne session terminée
      return;
    }

    const detectedFormat = detectInputFormatFromMagic(chunk);

    // Si un nouveau conteneur démarre (reconnexion micro / nouveau MediaRecorder avec nouvel en-tête EBML),
    // redémarrer proprement FFmpeg en conservant la partie enregistrée précédente !
    if (
      this.ffmpegProcess &&
      detectedFormat &&
      this.bytesReceived > 0 &&
      (detectedFormat === "webm" || detectedFormat === "ogg" || detectedFormat === "mp4")
    ) {
      console.log(`[BMT26 Radio] Nouvel en-tête média (${detectedFormat}) détecté — réouverture propre du pipeline FFmpeg.`);
      await this.closeFfmpegGracefully();
    }

    if (!this.ffmpegProcess) {
      this.spawnFfmpegPipeline(detectedFormat || "webm");
    }

    this.lastChunkTimestamp = Date.now();
    this.lastHostSeenTimestamp = this.lastChunkTimestamp;
    this.bytesReceived += chunk.length;

    if (this.ffmpegProcess && !this.ffmpegProcess.stdin.destroyed) {
      try {
        this.ffmpegProcess.stdin.write(chunk);
      } catch (err) {
        console.warn("[BMT26 Radio] Erreur écriture stdin FFmpeg:", err);
      }
    }

    this.checkAndEmitLiveReadyNotification();
    this.broadcastTelemetrySnapshot();
  }

  /**
   * Compatibilité directe (par ex. note vocale poussée en cours de direct)
   */
  public broadcastAudioChunk(chunk: Buffer): void {
    void this.ingestAudioChunk(chunk, this.currentSessionId || undefined);
  }

  public async stopBroadcast(options?: { autoPublish?: boolean }): Promise<{
    recording: any | null;
    verified: boolean;
    error?: string;
  }> {
    const finishedSessionId = this.currentSessionId;
    const finishedRecId = this.recordingId;
    const parts = [...this.recordingPartPaths];
    const hlsDirToClean = this.hlsDir;
    const shouldPublish =
      options?.autoPublish !== undefined ? Boolean(options.autoPublish) : this.autoPublishOnStop;

    this.isBroadcastingLive = false;
    this.hostMicActive = false;
    this.hostWsConnected = false;
    this.currentSessionId = null;
    this.activeDuplex.clear();
    this.broadcastTelemetrySnapshot();

    const doFinalize = async () => {
      await this.ingestQueue.catch(() => {});
      await this.closeFfmpegGracefully();

      // Nettoyer le répertoire HLS temporaire après un court délai
      if (hlsDirToClean) {
        setTimeout(() => {
          try {
            fs.rmSync(hlsDirToClean, { recursive: true, force: true });
          } catch {}
        }, 3000);
      }

      if (!finishedSessionId || !finishedRecId) {
        return { recording: null, verified: false, error: "Aucune session d'enregistrement active." };
      }

      const existingParts = parts.filter((p) => fs.existsSync(p) && fs.statSync(p).size > 0);
      const safeSessionId = sanitizeSafeId(finishedSessionId);
      const finalFileName = `${safeSessionId}.mp3`;
      const finalFilePath = path.resolve(RADIO_RECORDINGS_DIR, finalFileName);

      if (existingParts.length === 0) {
        // Aucun octet audio valide enregistré : NE JAMAIS marquer comme enregistré !
        for (const p of parts) {
          try {
            if (fs.existsSync(p)) fs.unlinkSync(p);
          } catch {}
        }
        const failedRec = await updateRadioRecording(finishedRecId, {
          endedAt: new Date().toISOString(),
          durationSeconds: 0,
          fileSizeBytes: 0,
          status: "FAILED",
          verifiedIntegrity: false,
          integrityError: "Aucun flux audio exploitable n'a été reçu par le serveur durant cette session.",
        });
        return {
          recording: failedRec,
          verified: false,
          error: "Aucun flux audio reçu — aucun fichier podcast créé.",
        };
      }

      await updateRadioRecording(finishedRecId, {
        status: "PROCESSING",
        endedAt: new Date().toISOString(),
      });

      try {
        if (existingParts.length === 1) {
          fs.renameSync(existingParts[0], finalFilePath);
        } else {
          // Concaténation multi-segments FFmpeg sans perte
          const listFile = path.resolve(RADIO_RECORDINGS_DIR, `${safeSessionId}_concat.txt`);
          const listContent = existingParts
            .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
            .join("\n");
          fs.writeFileSync(listFile, listContent, "utf8");
          try {
            await execFileAsync(
              "ffmpeg",
              [
                "-hide_banner",
                "-loglevel",
                "warning",
                "-f",
                "concat",
                "-safe",
                "0",
                "-i",
                listFile,
                "-c:a",
                "libmp3lame",
                "-b:a",
                "128k",
                "-y",
                finalFilePath,
              ],
              { timeout: 30000 }
            );
          } finally {
            try {
              if (fs.existsSync(listFile)) fs.unlinkSync(listFile);
            } catch {}
            for (const p of existingParts) {
              try {
                if (fs.existsSync(p)) fs.unlinkSync(p);
              } catch {}
            }
          }
        }
      } catch (mergeErr: any) {
        const failedRec = await updateRadioRecording(finishedRecId, {
          status: "FAILED",
          verifiedIntegrity: false,
          integrityError: mergeErr?.message || "Erreur lors de l'assemblage audio.",
        });
        return { recording: failedRec, verified: false, error: mergeErr?.message };
      }

      // Vérification réelle par ffprobe
      const probe = await probeAudioFile(finalFilePath);
      if (!probe.valid) {
        const failedRec = await updateRadioRecording(finishedRecId, {
          fileSizeBytes: probe.fileSizeBytes,
          durationSeconds: 0,
          status: "FAILED",
          verifiedIntegrity: false,
          integrityError: probe.error || "Échec vérification ffprobe.",
        });
        return { recording: failedRec, verified: false, error: probe.error };
      }

      const finalized = await updateRadioRecording(finishedRecId, {
        fileName: finalFileName,
        filePath: finalFilePath,
        fileSizeBytes: probe.fileSizeBytes,
        durationSeconds: probe.durationSeconds,
        codec: probe.codec,
        verifiedIntegrity: true,
        integrityError: undefined,
        status: shouldPublish ? "PUBLISHED" : "UNPUBLISHED",
        endedAt: new Date().toISOString(),
      });

      return { recording: finalized, verified: true };
    };

    const resultPromise = this.finalizeQueue.then(doFinalize, doFinalize);
    this.finalizeQueue = resultPromise.then(() => undefined, () => undefined);
    return await resultPromise;
  }

  public isLive(): boolean {
    return this.isBroadcastingLive;
  }

  public getSessionId(): string | null {
    return this.currentSessionId;
  }

  public getHlsDirectoryForCurrentSession(): string | null {
    return this.hlsDir;
  }

  private getHlsStatus(): { ready: boolean; segmentCount: number } {
    if (!this.hlsDir || !fs.existsSync(this.hlsDir)) {
      return { ready: false, segmentCount: 0 };
    }
    const playlistPath = path.join(this.hlsDir, "live.m3u8");
    if (!fs.existsSync(playlistPath)) {
      return { ready: false, segmentCount: 0 };
    }
    try {
      const files = fs.readdirSync(this.hlsDir).filter((f) => f.endsWith(".ts"));
      if (files.length === 0) return { ready: false, segmentCount: 0 };
      const content = fs.readFileSync(playlistPath, "utf8");
      return {
        ready: content.includes(".ts") && files.length > 0,
        segmentCount: files.length,
      };
    } catch {
      return { ready: false, segmentCount: 0 };
    }
  }

  public getTelemetry(): RadioStudioTelemetry {
    const now = Date.now();
    const hls = this.getHlsStatus();
    const streamTransmitting =
      this.isBroadcastingLive &&
      this.bytesReceived > 0 &&
      this.lastChunkTimestamp > 0 &&
      now - this.lastChunkTimestamp <= 7000 &&
      this.ffmpegProcess !== null;

    const hostConnected =
      this.isBroadcastingLive &&
      (this.hostWsConnected ||
        streamTransmitting ||
        (this.lastHostSeenTimestamp > 0 && now - this.lastHostSeenTimestamp <= 12000));

    const progressiveMp3Ready = this.isBroadcastingLive && this.progressiveBytesEmitted > 0;
    const streamAvailable =
      this.isBroadcastingLive && streamTransmitting && (hls.ready || progressiveMp3Ready);

    return {
      sessionId: this.currentSessionId,
      sessionTitle: this.currentMetadata?.title || "STUDIO RADIO EN PAUSE",
      hostName: this.currentMetadata?.hostName || "Animateur BMT26",
      startedAt: this.currentMetadata?.startedAt || null,
      micActive: this.isBroadcastingLive && this.hostMicActive,
      hostConnected,
      streamTransmitting,
      hlsPlaylistReady: hls.ready,
      hlsSegmentCount: hls.segmentCount,
      progressiveMp3Ready,
      streamAvailable,
      recordingActive: this.isBroadcastingLive && this.ffmpegProcess !== null && this.bytesReceived > 0,
      recordingId: this.recordingId,
      recordingStatus: this.isBroadcastingLive ? (this.bytesReceived > 0 ? "RECORDING" : "WAITING_AUDIO") : null,
      bytesReceived: this.bytesReceived,
      lastChunkTimestamp: this.lastChunkTimestamp,
      listenerCount: this.getListenerCount(),
      hlsUrl: "/api/radio/hls/live.m3u8",
      progressiveUrl: "/api/radio/stream",
    };
  }

  private broadcastTelemetrySnapshot(): void {
    if (this.statusWsClients.size === 0) return;
    const payload = JSON.stringify({ type: "telemetry", telemetry: this.getTelemetry() });
    for (const client of this.statusWsClients) {
      if (client.readyState === WebSocket.OPEN) {
        try {
          client.send(payload);
        } catch {
          this.statusWsClients.delete(client);
        }
      } else if (client.readyState === WebSocket.CLOSED) {
        this.statusWsClients.delete(client);
      }
    }
  }

  /**
   * Notification automatique aux auditeurs UNIQUEMENT lorsque le flux audio est réellement disponible.
   */
  private checkAndEmitLiveReadyNotification(): void {
    if (!this.currentSessionId || !this.currentMetadata) return;
    if (this.notifiedSessions.has(this.currentSessionId)) return;

    const telemetry = this.getTelemetry();
    if (!telemetry.streamAvailable) return;

    this.notifiedSessions.add(this.currentSessionId);
    const meta = this.currentMetadata;
    void this.emitLiveBroadcastNotifications(meta).catch((err) => {
      console.warn("[BMT26 Radio] Erreur envoi notification direct:", err);
    });
  }

  private async emitLiveBroadcastNotifications(meta: ActiveBroadcastMetadata): Promise<void> {
    await createUserNotification({
      userId: "global",
      type: "alert",
      title: `🔴 BMT26 EN DIRECT : ${meta.title}`,
      message: `${meta.hostName} est actuellement à l'antenne sur Radio BlocMonde TV 26. Rejoignez le direct maintenant !`,
      priority: "urgente",
      targetView: "live",
      targetId: meta.sessionId,
      sourceName: "Studio Radio BMT26",
      verificationBadge: "DIRECT CERTIFIÉ",
    });

    // Envoi Web Push réel aux abonnés si configuré
    try {
      const subs = await getPushSubscriptions();
      if (subs.length === 0) return;
      const pushPayload = JSON.stringify({
        title: `🔴 BMT26 EN DIRECT : ${meta.title}`,
        body: `${meta.hostName} vient de prendre l'antenne. Écoutez en direct sur VEENEM.`,
        url: "/?tab=live",
        tag: `bmt26-live-${meta.sessionId}`,
      });
      for (const s of subs) {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, pushPayload);
        } catch (err: any) {
          if (err?.statusCode === 410 || err?.statusCode === 404) {
            await deletePushSubscriptionByEndpoint(s.endpoint);
          }
        }
      }
    } catch {}
  }

  // ==========================================
  // WEBRTC SIGNALING (ANIMATEUR <-> INVITÉ DUPLEX)
  // ==========================================

  public pushWebRtcSignal(sessionId: string, senderRole: "animator" | "guest", signalData: any): WebRtcSignalItem {
    if (!this.webrtcSignals.has(sessionId)) {
      this.webrtcSignals.set(sessionId, { animatorSignals: [], guestSignals: [] });
    }
    const sessionSignals = this.webrtcSignals.get(sessionId)!;

    const receiverRole: "animator" | "guest" = senderRole === "animator" ? "guest" : "animator";
    const signalItem: WebRtcSignalItem = {
      id: `sig-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      senderRole,
      receiverRole,
      type: signalData?.type || "signal",
      data: signalData,
      timestamp: Date.now(),
    };

    if (senderRole === "animator") {
      sessionSignals.guestSignals.push(signalItem);
      if (sessionSignals.guestSignals.length > 50) {
        sessionSignals.guestSignals.shift();
      }
    } else {
      sessionSignals.animatorSignals.push(signalItem);
      if (sessionSignals.animatorSignals.length > 50) {
        sessionSignals.animatorSignals.shift();
      }
    }

    const clients = this.sseClients.get(sessionId);
    if (clients) {
      for (const client of clients) {
        if (client.role === receiverRole && !client.res.writableEnded) {
          try {
            client.res.write(`data: ${JSON.stringify(signalItem)}\n\n`);
          } catch {
            clients.delete(client);
          }
        }
      }
    }

    return signalItem;
  }

  public pullWebRtcSignals(sessionId: string, receiverRole: "animator" | "guest", sinceTimestamp: number = 0): WebRtcSignalItem[] {
    const sessionSignals = this.webrtcSignals.get(sessionId);
    if (!sessionSignals) return [];

    if (receiverRole === "animator") {
      if (sinceTimestamp > 0) {
        return sessionSignals.animatorSignals.filter((s) => s.timestamp > sinceTimestamp);
      }
      const signals = [...sessionSignals.animatorSignals];
      sessionSignals.animatorSignals = [];
      return signals;
    } else {
      if (sinceTimestamp > 0) {
        return sessionSignals.guestSignals.filter((s) => s.timestamp > sinceTimestamp);
      }
      const signals = [...sessionSignals.guestSignals];
      sessionSignals.guestSignals = [];
      return signals;
    }
  }

  public addSseClient(sessionId: string, role: "animator" | "guest", res: Response): void {
    if (!this.sseClients.has(sessionId)) {
      this.sseClients.set(sessionId, new Set());
    }
    const clientEntry = { role, res };
    this.sseClients.get(sessionId)!.add(clientEntry);

    res.on("close", () => {
      const clients = this.sseClients.get(sessionId);
      if (clients) {
        clients.delete(clientEntry);
        if (clients.size === 0) {
          this.sseClients.delete(sessionId);
        }
      }
    });
  }

  public clearWebRtcSignals(sessionId: string): void {
    this.webrtcSignals.delete(sessionId);
    this.activeDuplex.delete(sessionId);
  }

  public setDuplexActive(sessionId: string, data: { token: string; name: string; isOnAir: boolean }): void {
    this.activeDuplex.set(sessionId, {
      ...data,
      connectedAt: Date.now(),
    });
  }

  public setDuplexOnAir(sessionId: string, isOnAir: boolean): void {
    const existing = this.activeDuplex.get(sessionId);
    if (existing) {
      existing.isOnAir = isOnAir;
    }
  }

  public removeDuplex(sessionId: string): void {
    this.activeDuplex.delete(sessionId);
  }

  public getActiveDuplex(sessionId: string) {
    return this.activeDuplex.get(sessionId) || null;
  }

  public hasTurnConfigured(): boolean {
    const turnUrls = String(process.env.TURN_SERVER_URL || "")
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);
    if (turnUrls.length === 0) return false;
    const hasStatic = Boolean(process.env.TURN_USERNAME && process.env.TURN_CREDENTIAL);
    const hasSecret = Boolean(process.env.TURN_SHARED_SECRET);
    return hasStatic || hasSecret;
  }

  public getIceServers(role: string = "listener"): IceServerConfig[] {
    const servers: IceServerConfig[] = [
      { urls: "stun:stun.cloudflare.com:3478" },
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun2.l.google.com:19302" },
      { urls: "stun:stun3.l.google.com:19302" },
      { urls: "stun:stun4.l.google.com:19302" },
    ];

    const turnUrls = String(process.env.TURN_SERVER_URL || "")
      .split(",")
      .map((u) => u.trim())
      .filter(Boolean);

    const turnSharedSecret = process.env.TURN_SHARED_SECRET;
    const turnUsername = process.env.TURN_USERNAME;
    const turnCredential = process.env.TURN_CREDENTIAL;

    if (turnUrls.length > 0 && turnSharedSecret) {
      // Identifiants TURN éphémères HMAC-SHA1 (valables 12 heures, standard coturn REST)
      const expiresAt = Math.floor(Date.now() / 1000) + 12 * 3600;
      const cleanRole = String(role || "listener").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 24) || "listener";
      const ephemeralUser = `${expiresAt}:${cleanRole}`;
      const ephemeralPass = crypto.createHmac("sha1", turnSharedSecret).update(ephemeralUser).digest("base64");
      servers.push({
        urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
        username: ephemeralUser,
        credential: ephemeralPass,
      });
    } else if (turnUrls.length > 0 && turnUsername && turnCredential) {
      servers.push({
        urls: turnUrls.length === 1 ? turnUrls[0] : turnUrls,
        username: turnUsername,
        credential: turnCredential,
      });
    }

    return servers;
  }
}

export const liveAudioBroadcaster = new LiveAudioBroadcaster();

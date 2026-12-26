import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db, handleFirestoreError, isFirestorePermissionError, OperationType } from "./index";

export const DEFAULT_STUDIO_ID = "bmt26_main";
export const MAX_DIRECT_WEBRTC_PEERS = 15;

export interface RadioStudioState {
  studioId: string;
  sessionId?: string | null;
  status: "OFFLINE" | "LIVE";
  isLive: boolean;
  studioConnected: boolean;
  antennaActive: boolean;
  micActive: boolean;
  title: string;
  hostName: string;
  hostUid: string;
  antennaPhone?: string | null;
  antennaWhatsapp?: string | null;
  listenerCount?: number;
  startedAt?: string | null;
  updatedAt: string;
}

export interface RadioListenerPeerDoc {
  id: string;
  sessionId: string;
  userId: string;
  status: "waiting" | "offered" | "answered" | "connected" | "closed";
  offerSdp?: string | null;
  offerType?: string | null;
  answerSdp?: string | null;
  answerType?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RadioDuplexRequestDoc {
  id: string;
  sessionId: string;
  userId: string;
  requesterName: string;
  city?: string | null;
  topic?: string | null;
  status: "WAITING" | "CONNECTING" | "CONNECTED" | "ON_AIR" | "ENDED" | "REJECTED";
  micMuted?: boolean;
  hostMuted?: boolean;
  offerSdp?: string | null;
  offerType?: string | null;
  answerSdp?: string | null;
  answerType?: string | null;
  createdAt: string;
  updatedAt: string;
}

interface RadioIceCandidateDoc {
  id: string;
  sender: "host" | "listener" | "guest";
  candidate: string;
  sdpMid?: string | null;
  sdpMLineIndex?: number | null;
  createdAt: string;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

export async function fetchRadioIceServers(
  role: "host" | "listener" | "guest" = "listener"
): Promise<RTCIceServer[]> {
  try {
    const res = await fetch(`/api/live/webrtc/ice-servers?role=${encodeURIComponent(role)}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
        return data.iceServers;
      }
    }
  } catch {
    // Fallback to public STUN
  }
  return DEFAULT_ICE_SERVERS;
}

function makeFirestoreSafeId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function getCurrentCallerUid(): string {
  return auth.currentUser?.uid || "anonymous";
}

export function isFirebaseAuthReady(): boolean {
  return Boolean(auth.currentUser);
}

/**
 * Subscribe to real-time radio studio document in Firestore.
 */
export function subscribeRadioStudio(
  studioId: string,
  onData: (state: RadioStudioState | null) => void,
  onPermissionOrReadError?: (err: unknown) => void
): Unsubscribe {
  const path = `radioStudios/${studioId}`;
  const ref = doc(db, "radioStudios", studioId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as RadioStudioState);
    },
    (err) => {
      if (onPermissionOrReadError) {
        onPermissionOrReadError(err);
      }
      if (isFirestorePermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.GET, path);
        } catch (wrapped) {
          console.warn("[RadioFirestore] subscribeRadioStudio warning:", wrapped);
        }
      }
    }
  );
}

/**
 * Create or update the Firestore radio studio document strictly matching firestore.rules schema.
 */
export async function upsertRadioStudioState(
  studioId: string,
  partial: Partial<Omit<RadioStudioState, "studioId">>
): Promise<boolean> {
  if (!auth.currentUser) {
    return false;
  }
  const path = `radioStudios/${studioId}`;
  const ref = doc(db, "radioStudios", studioId);
  const nowIso = new Date().toISOString();

  let existing: Partial<RadioStudioState> = {};
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      existing = snap.data() as RadioStudioState;
    }
  } catch {
    // Ignore read miss before first creation
  }

  const cleanTitle =
    String(partial.title ?? existing.title ?? "STUDIO ANTENNE EN DIRECT — BMT26")
      .trim()
      .slice(0, 240) || "STUDIO ANTENNE EN DIRECT — BMT26";
  const cleanHostName =
    String(partial.hostName ?? existing.hostName ?? "Animateur BMT26")
      .trim()
      .slice(0, 120) || "Animateur BMT26";
  const cleanHostUid =
    String(partial.hostUid ?? existing.hostUid ?? auth.currentUser.uid)
      .trim()
      .slice(0, 128) || auth.currentUser.uid;

  const statusValue: "OFFLINE" | "LIVE" =
    (partial.status ?? existing.status) === "LIVE" ? "LIVE" : "OFFLINE";

  const payload: RadioStudioState = {
    studioId,
    status: statusValue,
    isLive: Boolean(partial.isLive ?? existing.isLive ?? statusValue === "LIVE"),
    studioConnected: Boolean(partial.studioConnected ?? existing.studioConnected ?? false),
    antennaActive: Boolean(partial.antennaActive ?? existing.antennaActive ?? false),
    micActive: Boolean(partial.micActive ?? existing.micActive ?? false),
    title: cleanTitle,
    hostName: cleanHostName,
    hostUid: cleanHostUid,
    updatedAt: nowIso,
  };

  const sessionIdVal = partial.sessionId !== undefined ? partial.sessionId : existing.sessionId;
  if (typeof sessionIdVal === "string" && sessionIdVal.trim()) {
    payload.sessionId = sessionIdVal.trim().slice(0, 128);
  } else {
    payload.sessionId = null;
  }

  const phoneVal = partial.antennaPhone !== undefined ? partial.antennaPhone : existing.antennaPhone;
  if (typeof phoneVal === "string" && phoneVal.trim()) {
    payload.antennaPhone = phoneVal.trim().slice(0, 40);
  } else {
    payload.antennaPhone = null;
  }

  const waVal = partial.antennaWhatsapp !== undefined ? partial.antennaWhatsapp : existing.antennaWhatsapp;
  if (typeof waVal === "string" && waVal.trim()) {
    payload.antennaWhatsapp = waVal.trim().slice(0, 40);
  } else {
    payload.antennaWhatsapp = null;
  }

  const startedAtVal = partial.startedAt !== undefined ? partial.startedAt : existing.startedAt;
  if (typeof startedAtVal === "string" && startedAtVal.trim()) {
    payload.startedAt = startedAtVal.trim().slice(0, 64);
  } else {
    payload.startedAt = null;
  }

  const countVal = partial.listenerCount !== undefined ? partial.listenerCount : existing.listenerCount;
  if (typeof countVal === "number" && Number.isFinite(countVal) && countVal >= 0) {
    payload.listenerCount = Math.floor(countVal);
  }

  try {
    await setDoc(ref, payload);
    return true;
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      try {
        handleFirestoreError(err, OperationType.WRITE, path);
      } catch (wrapped) {
        console.warn("[RadioFirestore] Studio write denied (non-Firebase staff session?):", wrapped);
      }
      return false;
    }
    throw err;
  }
}

interface HostPeerEntry {
  pc: RTCPeerConnection;
  senders: RTCRtpSender[];
  iceUnsub?: Unsubscribe;
  addedCandidates: Set<string>;
  queuedRemoteIce: RTCIceCandidateInit[];
  remoteDescriptionSet: boolean;
  answered: boolean;
  createdAtMs: number;
  lastConnectedMs: number;
  iceRestartAttempted: boolean;
  disconnectTimer?: ReturnType<typeof setTimeout>;
}

/**
 * Host WebRTC Broadcast Manager:
 * Listens for listenerPeers in Firestore and establishes 1-to-many RTCPeerConnections
 * up to MAX_DIRECT_WEBRTC_PEERS, auto-routing overflow or restrictive NAT peers to the
 * FFmpeg HLS / MP3 media server relay, and pruning stale/phantom peers.
 */
export class FirestoreHostBroadcastManager {
  private studioId: string;
  private sessionId: string;
  private stream: MediaStream;
  private iceServers: RTCIceServer[] = DEFAULT_ICE_SERVERS;
  private peers = new Map<string, HostPeerEntry>();
  private peersUnsub: Unsubscribe | null = null;
  private gcInterval: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private onPeerCountChange?: (connectedCount: number) => void;

  constructor(
    studioId: string,
    sessionId: string,
    stream: MediaStream,
    onPeerCountChange?: (connectedCount: number) => void
  ) {
    this.studioId = studioId;
    this.sessionId = sessionId;
    this.stream = stream;
    this.onPeerCountChange = onPeerCountChange;
  }

  public async start(): Promise<void> {
    if (this.closed || !auth.currentUser) return;
    this.iceServers = await fetchRadioIceServers("host");
    if (this.closed) return;

    const colRef = collection(db, "radioStudios", this.studioId, "listenerPeers");
    const q = query(colRef, where("sessionId", "==", this.sessionId), limit(50));

    this.peersUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (this.closed) return;
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data() as RadioListenerPeerDoc;
          void this.handlePeerSnapshot(data);
        });
      },
      (err) => {
        if (isFirestorePermissionError(err)) {
          try {
            handleFirestoreError(err, OperationType.LIST, `radioStudios/${this.studioId}/listenerPeers`);
          } catch (wrapped) {
            console.warn("[RadioWebRTC Host] listenerPeers snapshot error:", wrapped);
          }
        }
      }
    );

    // Periodic garbage collection of stale/phantom peers (> 25s without connecting)
    this.gcInterval = setInterval(() => {
      if (this.closed) return;
      const now = Date.now();
      for (const [peerId, entry] of this.peers.entries()) {
        const isConn =
          entry.pc.connectionState === "connected" || entry.pc.iceConnectionState === "connected";
        if (!isConn && now - entry.createdAtMs > 25000) {
          this.markPeerClosedAndCleanup(peerId);
        }
      }
    }, 8000);
  }

  public replaceStream(newStream: MediaStream): void {
    this.stream = newStream;
    const newTrack = newStream.getAudioTracks()[0];
    if (!newTrack) return;
    this.peers.forEach((entry) => {
      entry.senders.forEach((sender) => {
        if (sender.track?.kind === "audio" || !sender.track) {
          sender.replaceTrack(newTrack).catch(() => {});
        }
      });
    });
  }

  public getConnectedWebRtcPeerCount(): number {
    let count = 0;
    this.peers.forEach((entry) => {
      if (entry.pc.connectionState === "connected" || entry.pc.iceConnectionState === "connected") {
        count += 1;
      }
    });
    return count;
  }

  private emitCount(): void {
    if (this.onPeerCountChange) {
      this.onPeerCountChange(this.getConnectedWebRtcPeerCount());
    }
  }

  private async handlePeerSnapshot(peer: RadioListenerPeerDoc): Promise<void> {
    if (this.closed) return;
    const peerId = peer.id;

    if (peer.status === "closed" || peer.sessionId !== this.sessionId) {
      this.cleanupPeer(peerId);
      return;
    }

    // Peer waiting for host offer
    if (peer.status === "waiting" && !this.peers.has(peerId)) {
      if (this.peers.size >= MAX_DIRECT_WEBRTC_PEERS) {
        // Capacity cap reached: cleanly close this WebRTC slot so listener immediately switches to server HLS/MP3 relay
        updateDoc(doc(db, "radioStudios", this.studioId, "listenerPeers", peerId), {
          status: "closed",
          updatedAt: new Date().toISOString(),
        }).catch(() => {});
        return;
      }
      await this.createOfferForPeer(peerId);
      return;
    }

    // Peer sent SDP answer
    const entry = this.peers.get(peerId);
    if (
      entry &&
      !entry.answered &&
      peer.answerSdp &&
      (peer.status === "answered" || peer.status === "connected")
    ) {
      entry.answered = true;
      try {
        await entry.pc.setRemoteDescription(
          new RTCSessionDescription({
            type: (peer.answerType as RTCSdpType) || "answer",
            sdp: peer.answerSdp,
          })
        );
        entry.remoteDescriptionSet = true;
        for (const cand of entry.queuedRemoteIce) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
        }
        entry.queuedRemoteIce = [];
      } catch (err) {
        console.warn(`[RadioWebRTC Host] Failed setting answer for ${peerId}:`, err);
        this.markPeerClosedAndCleanup(peerId);
      }
    }
  }

  private async createOfferForPeer(peerId: string): Promise<void> {
    if (this.closed || this.peers.has(peerId)) return;

    const pc = new RTCPeerConnection({
      iceServers: this.iceServers,
      iceCandidatePoolSize: 2,
    });
    const senders: RTCRtpSender[] = [];
    const audioTracks = this.stream.getAudioTracks();
    for (const track of audioTracks) {
      senders.push(pc.addTrack(track, this.stream));
    }

    const entry: HostPeerEntry = {
      pc,
      senders,
      iceUnsub: undefined,
      addedCandidates: new Set<string>(),
      queuedRemoteIce: [],
      remoteDescriptionSet: false,
      answered: false,
      createdAtMs: Date.now(),
      lastConnectedMs: 0,
      iceRestartAttempted: false,
    };
    this.peers.set(peerId, entry);

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.closed) return;
      const candId = makeFirestoreSafeId("hostice");
      const candPayload: RadioIceCandidateDoc = {
        id: candId,
        sender: "host",
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid ?? null,
        sdpMLineIndex:
          typeof event.candidate.sdpMLineIndex === "number"
            ? Math.min(32, Math.max(0, Math.floor(event.candidate.sdpMLineIndex)))
            : null,
        createdAt: new Date().toISOString(),
      };
      setDoc(
        doc(db, "radioStudios", this.studioId, "listenerPeers", peerId, "iceCandidates", candId),
        candPayload
      ).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (entry.disconnectTimer && pc.connectionState === "connected") {
        clearTimeout(entry.disconnectTimer);
        entry.disconnectTimer = undefined;
      }
      this.emitCount();
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.markPeerClosedAndCleanup(peerId);
      } else if (pc.connectionState === "disconnected") {
        if (!entry.iceRestartAttempted && typeof pc.restartIce === "function") {
          entry.iceRestartAttempted = true;
          try {
            pc.restartIce();
          } catch {}
        }
        if (!entry.disconnectTimer) {
          entry.disconnectTimer = setTimeout(() => {
            if (
              pc.connectionState !== "connected" &&
              pc.iceConnectionState !== "connected"
            ) {
              this.markPeerClosedAndCleanup(peerId);
            }
          }, 8000);
        }
      } else if (pc.connectionState === "connected") {
        entry.lastConnectedMs = Date.now();
        updateDoc(doc(db, "radioStudios", this.studioId, "listenerPeers", peerId), {
          status: "connected",
          updatedAt: new Date().toISOString(),
        }).catch(() => {});
      }
    };

    // Listen for listener's ICE candidates
    const iceCol = collection(db, "radioStudios", this.studioId, "listenerPeers", peerId, "iceCandidates");
    const iceQ = query(iceCol, where("sender", "==", "listener"), limit(40));
    entry.iceUnsub = onSnapshot(iceQ, (snap) => {
      snap.docs.forEach((d) => {
        if (entry.addedCandidates.has(d.id)) return;
        entry.addedCandidates.add(d.id);
        const c = d.data() as RadioIceCandidateDoc;
        const init: RTCIceCandidateInit = {
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? undefined,
          sdpMLineIndex: typeof c.sdpMLineIndex === "number" ? c.sdpMLineIndex : undefined,
        };
        if (entry.remoteDescriptionSet) {
          pc.addIceCandidate(new RTCIceCandidate(init)).catch(() => {});
        } else {
          entry.queuedRemoteIce.push(init);
        }
      });
    });

    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: false });
      await pc.setLocalDescription(offer);
      await updateDoc(doc(db, "radioStudios", this.studioId, "listenerPeers", peerId), {
        status: "offered",
        offerSdp: offer.sdp || "",
        offerType: offer.type || "offer",
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn(`[RadioWebRTC Host] createOffer failed for ${peerId}:`, err);
      this.markPeerClosedAndCleanup(peerId);
    }
  }

  private markPeerClosedAndCleanup(peerId: string): void {
    updateDoc(doc(db, "radioStudios", this.studioId, "listenerPeers", peerId), {
      status: "closed",
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
    this.cleanupPeer(peerId);
  }

  private cleanupPeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    if (entry.disconnectTimer) {
      clearTimeout(entry.disconnectTimer);
      entry.disconnectTimer = undefined;
    }
    try {
      entry.iceUnsub?.();
    } catch {}
    try {
      entry.pc.close();
    } catch {}
    this.peers.delete(peerId);
    this.emitCount();
  }

  public stop(): void {
    this.closed = true;
    if (this.gcInterval) {
      clearInterval(this.gcInterval);
      this.gcInterval = null;
    }
    if (this.peersUnsub) {
      try {
        this.peersUnsub();
      } catch {}
      this.peersUnsub = null;
    }
    Array.from(this.peers.keys()).forEach((peerId) => {
      this.markPeerClosedAndCleanup(peerId);
    });
  }
}

/**
 * Listener WebRTC Client:
 * Registers a listenerPeer doc in Firestore and negotiates direct WebRTC audio from the live studio.
 */
export class FirestoreListenerWebRtcClient {
  private studioId: string;
  private sessionId: string;
  private peerId: string;
  private pc: RTCPeerConnection | null = null;
  private peerUnsub: Unsubscribe | null = null;
  private iceUnsub: Unsubscribe | null = null;
  private addedCandidates = new Set<string>();
  private queuedRemoteIce: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private offerHandled = false;
  private closed = false;
  private disconnectGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private onRemoteStream: (stream: MediaStream) => void;
  private onStateChange?: (state: "connecting" | "connected" | "reconnecting" | "failed") => void;

  constructor(
    studioId: string,
    sessionId: string,
    onRemoteStream: (stream: MediaStream) => void,
    onStateChange?: (state: "connecting" | "connected" | "reconnecting" | "failed") => void
  ) {
    this.studioId = studioId;
    this.sessionId = sessionId;
    this.peerId = makeFirestoreSafeId("listener");
    this.onRemoteStream = onRemoteStream;
    this.onStateChange = onStateChange;
  }

  public async connect(): Promise<void> {
    if (this.closed) return;
    this.onStateChange?.("connecting");
    const iceServers = await fetchRadioIceServers("listener");
    if (this.closed) return;

    const nowIso = new Date().toISOString();
    const peerDocRef = doc(db, "radioStudios", this.studioId, "listenerPeers", this.peerId);
    const peerPayload: RadioListenerPeerDoc = {
      id: this.peerId,
      sessionId: this.sessionId,
      userId: getCurrentCallerUid(),
      status: "waiting",
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      await setDoc(peerDocRef, peerPayload);
    } catch (err) {
      if (isFirestorePermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.CREATE, `radioStudios/${this.studioId}/listenerPeers/${this.peerId}`);
        } catch {}
      }
      this.onStateChange?.("failed");
      return;
    }

    const pc = new RTCPeerConnection({
      iceServers,
      iceCandidatePoolSize: 2,
    });
    this.pc = pc;

    pc.ontrack = (event) => {
      if (this.closed) return;
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      this.onRemoteStream(stream);
      this.onStateChange?.("connected");
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.closed) return;
      const candId = makeFirestoreSafeId("listice");
      const candPayload: RadioIceCandidateDoc = {
        id: candId,
        sender: "listener",
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid ?? null,
        sdpMLineIndex:
          typeof event.candidate.sdpMLineIndex === "number"
            ? Math.min(32, Math.max(0, Math.floor(event.candidate.sdpMLineIndex)))
            : null,
        createdAt: new Date().toISOString(),
      };
      setDoc(
        doc(db, "radioStudios", this.studioId, "listenerPeers", this.peerId, "iceCandidates", candId),
        candPayload
      ).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.connectionState === "connected") {
        if (this.disconnectGraceTimer) {
          clearTimeout(this.disconnectGraceTimer);
          this.disconnectGraceTimer = null;
        }
        this.onStateChange?.("connected");
      } else if (pc.connectionState === "disconnected") {
        this.onStateChange?.("reconnecting");
        if (!this.disconnectGraceTimer) {
          this.disconnectGraceTimer = setTimeout(() => {
            if (!this.closed && pc.connectionState !== "connected") {
              this.onStateChange?.("failed");
            }
          }, 5000);
        }
      } else if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        if (this.disconnectGraceTimer) {
          clearTimeout(this.disconnectGraceTimer);
          this.disconnectGraceTimer = null;
        }
        this.onStateChange?.("failed");
      }
    };

    const iceCol = collection(db, "radioStudios", this.studioId, "listenerPeers", this.peerId, "iceCandidates");
    const iceQ = query(iceCol, where("sender", "==", "host"), limit(40));
    this.iceUnsub = onSnapshot(iceQ, (snap) => {
      snap.docs.forEach((d) => {
        if (this.addedCandidates.has(d.id)) return;
        this.addedCandidates.add(d.id);
        const c = d.data() as RadioIceCandidateDoc;
        const init: RTCIceCandidateInit = {
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? undefined,
          sdpMLineIndex: typeof c.sdpMLineIndex === "number" ? c.sdpMLineIndex : undefined,
        };
        if (this.remoteDescriptionSet) {
          pc.addIceCandidate(new RTCIceCandidate(init)).catch(() => {});
        } else {
          this.queuedRemoteIce.push(init);
        }
      });
    });

    this.peerUnsub = onSnapshot(peerDocRef, async (snap) => {
      if (!snap.exists() || this.closed) return;
      const data = snap.data() as RadioListenerPeerDoc;
      if (data.status === "closed") {
        this.onStateChange?.("failed");
        return;
      }
      if (!this.offerHandled && data.offerSdp && data.status === "offered") {
        this.offerHandled = true;
        try {
          await pc.setRemoteDescription(
            new RTCSessionDescription({
              type: (data.offerType as RTCSdpType) || "offer",
              sdp: data.offerSdp,
            })
          );
          this.remoteDescriptionSet = true;
          for (const cand of this.queuedRemoteIce) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          this.queuedRemoteIce = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await updateDoc(peerDocRef, {
            answerSdp: answer.sdp || "",
            answerType: answer.type || "answer",
            status: "answered",
            updatedAt: new Date().toISOString(),
          });
        } catch (err) {
          console.warn("[RadioWebRTC Listener] Failed answering offer:", err);
          this.onStateChange?.("failed");
        }
      }
    });
  }

  public disconnect(): void {
    this.closed = true;
    if (this.disconnectGraceTimer) {
      clearTimeout(this.disconnectGraceTimer);
      this.disconnectGraceTimer = null;
    }
    try {
      this.peerUnsub?.();
    } catch {}
    try {
      this.iceUnsub?.();
    } catch {}
    try {
      this.pc?.close();
    } catch {}
    this.peerUnsub = null;
    this.iceUnsub = null;
    this.pc = null;

    updateDoc(doc(db, "radioStudios", this.studioId, "listenerPeers", this.peerId), {
      status: "closed",
      updatedAt: new Date().toISOString(),
    }).catch(() => {
      deleteDoc(doc(db, "radioStudios", this.studioId, "listenerPeers", this.peerId)).catch(() => {});
    });
  }
}

// ============================================================
// DUPLEX & INVITÉS (LIAISON WEBRTC DIRECTE AUDITEUR <-> STUDIO)
// ============================================================

export function subscribeDuplexQueue(
  studioId: string,
  onQueueUpdate: (requests: RadioDuplexRequestDoc[]) => void
): Unsubscribe {
  const colRef = collection(db, "radioStudios", studioId, "duplexQueue");
  const q = query(colRef, limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as RadioDuplexRequestDoc)
        .filter((r) => r.status !== "ENDED" && r.status !== "REJECTED")
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      onQueueUpdate(items);
    },
    (err) => {
      if (isFirestorePermissionError(err)) {
        try {
          handleFirestoreError(err, OperationType.LIST, `radioStudios/${studioId}/duplexQueue`);
        } catch (wrapped) {
          console.warn("[RadioDuplex Host] subscribeDuplexQueue warning:", wrapped);
        }
      }
    }
  );
}

export async function createDuplexCallRequest(params: {
  studioId: string;
  sessionId: string;
  requesterName: string;
  city?: string;
  topic?: string;
}): Promise<RadioDuplexRequestDoc> {
  const requestId = makeFirestoreSafeId("duplex");
  const nowIso = new Date().toISOString();
  const payload: RadioDuplexRequestDoc = {
    id: requestId,
    sessionId: params.sessionId || DEFAULT_STUDIO_ID,
    userId: getCurrentCallerUid(),
    requesterName: (params.requesterName || "Auditeur BMT26").trim().slice(0, 120),
    city: params.city ? params.city.trim().slice(0, 100) : null,
    topic: params.topic ? params.topic.trim().slice(0, 500) : null,
    status: "WAITING",
    micMuted: false,
    hostMuted: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  const path = `radioStudios/${params.studioId}/duplexQueue/${requestId}`;
  try {
    await setDoc(doc(db, "radioStudios", params.studioId, "duplexQueue", requestId), payload);
    return payload;
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
    throw err;
  }
}

export async function updateDuplexStatus(
  studioId: string,
  requestId: string,
  status: RadioDuplexRequestDoc["status"]
): Promise<void> {
  const path = `radioStudios/${studioId}/duplexQueue/${requestId}`;
  try {
    await updateDoc(doc(db, "radioStudios", studioId, "duplexQueue", requestId), {
      status,
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

export async function setDuplexHostMuted(
  studioId: string,
  requestId: string,
  hostMuted: boolean
): Promise<void> {
  const path = `radioStudios/${studioId}/duplexQueue/${requestId}`;
  try {
    await updateDoc(doc(db, "radioStudios", studioId, "duplexQueue", requestId), {
      hostMuted: Boolean(hostMuted),
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    if (isFirestorePermissionError(err)) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
    throw err;
  }
}

/**
 * Caller-side WebRTC duplex session:
 * Waits for host to accept/take on air (status -> CONNECTING -> CONNECTED / ON_AIR),
 * sends local mic offer via Firestore, enforces localMuted + hostMuted, and plays host return audio.
 */
export class FirestoreDuplexGuestClient {
  private studioId: string;
  private requestId: string;
  private localStream: MediaStream;
  private pc: RTCPeerConnection | null = null;
  private reqUnsub: Unsubscribe | null = null;
  private iceUnsub: Unsubscribe | null = null;
  private addedCandidates = new Set<string>();
  private queuedRemoteIce: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private offerSent = false;
  private answerApplied = false;
  private localMuted = false;
  private hostMuted = false;
  private closed = false;
  private onStatusChange: (req: RadioDuplexRequestDoc | null) => void;
  private onHostAudioStream: (stream: MediaStream) => void;

  constructor(
    studioId: string,
    requestId: string,
    localStream: MediaStream,
    onStatusChange: (req: RadioDuplexRequestDoc | null) => void,
    onHostAudioStream: (stream: MediaStream) => void
  ) {
    this.studioId = studioId;
    this.requestId = requestId;
    this.localStream = localStream;
    this.onStatusChange = onStatusChange;
    this.onHostAudioStream = onHostAudioStream;
  }

  private applyEffectiveMicState(): void {
    const effectiveMuted = this.localMuted || this.hostMuted;
    this.localStream.getAudioTracks().forEach((t) => {
      t.enabled = !effectiveMuted;
    });
  }

  public start(): void {
    const reqRef = doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId);
    this.reqUnsub = onSnapshot(reqRef, async (snap) => {
      if (this.closed) return;
      if (!snap.exists()) {
        this.onStatusChange(null);
        return;
      }
      const data = snap.data() as RadioDuplexRequestDoc;
      this.hostMuted = Boolean(data.hostMuted);
      this.applyEffectiveMicState();
      this.onStatusChange(data);

      if (data.status === "ENDED" || data.status === "REJECTED") {
        this.cleanupPeerOnly();
        try {
          this.localStream.getTracks().forEach((t) => t.stop());
        } catch {}
        return;
      }

      if (data.status === "CONNECTING" && !this.offerSent) {
        this.offerSent = true;
        await this.initiateWebRtcOffer(reqRef);
      }

      if (
        this.pc &&
        !this.answerApplied &&
        data.answerSdp &&
        (data.status === "ON_AIR" || data.status === "CONNECTED" || data.status === "CONNECTING")
      ) {
        this.answerApplied = true;
        try {
          await this.pc.setRemoteDescription(
            new RTCSessionDescription({
              type: (data.answerType as RTCSdpType) || "answer",
              sdp: data.answerSdp,
            })
          );
          this.remoteDescriptionSet = true;
          for (const cand of this.queuedRemoteIce) {
            await this.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          this.queuedRemoteIce = [];
        } catch (err) {
          console.warn("[RadioDuplex Guest] setRemoteDescription failed:", err);
        }
      }
    });
  }

  private async initiateWebRtcOffer(reqRef: ReturnType<typeof doc>): Promise<void> {
    const iceServers = await fetchRadioIceServers("guest");
    if (this.closed) return;

    const pc = new RTCPeerConnection({
      iceServers,
      iceCandidatePoolSize: 2,
    });
    this.pc = pc;

    for (const track of this.localStream.getAudioTracks()) {
      pc.addTrack(track, this.localStream);
    }

    pc.ontrack = (event) => {
      if (this.closed) return;
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      this.onHostAudioStream(stream);
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.closed) return;
      const candId = makeFirestoreSafeId("guestice");
      const payload: RadioIceCandidateDoc = {
        id: candId,
        sender: "guest",
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid ?? null,
        sdpMLineIndex:
          typeof event.candidate.sdpMLineIndex === "number"
            ? Math.min(32, Math.max(0, Math.floor(event.candidate.sdpMLineIndex)))
            : null,
        createdAt: new Date().toISOString(),
      };
      setDoc(
        doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId, "iceCandidates", candId),
        payload
      ).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.connectionState === "disconnected" && typeof pc.restartIce === "function") {
        try {
          pc.restartIce();
        } catch {}
      }
    };

    const iceCol = collection(db, "radioStudios", this.studioId, "duplexQueue", this.requestId, "iceCandidates");
    const iceQ = query(iceCol, where("sender", "==", "host"), limit(40));
    this.iceUnsub = onSnapshot(iceQ, (snap) => {
      snap.docs.forEach((d) => {
        if (this.addedCandidates.has(d.id)) return;
        this.addedCandidates.add(d.id);
        const c = d.data() as RadioIceCandidateDoc;
        const init: RTCIceCandidateInit = {
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? undefined,
          sdpMLineIndex: typeof c.sdpMLineIndex === "number" ? c.sdpMLineIndex : undefined,
        };
        if (this.remoteDescriptionSet) {
          pc.addIceCandidate(new RTCIceCandidate(init)).catch(() => {});
        } else {
          this.queuedRemoteIce.push(init);
        }
      });
    });

    try {
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      await updateDoc(reqRef, {
        offerSdp: offer.sdp || "",
        offerType: offer.type || "offer",
        status: "CONNECTING",
        updatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn("[RadioDuplex Guest] createOffer failed:", err);
    }
  }

  public async setMicMuted(muted: boolean): Promise<void> {
    this.localMuted = Boolean(muted);
    this.applyEffectiveMicState();
    updateDoc(doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId), {
      micMuted: this.localMuted,
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  }

  private cleanupPeerOnly(): void {
    try {
      this.iceUnsub?.();
    } catch {}
    try {
      this.pc?.close();
    } catch {}
    this.iceUnsub = null;
    this.pc = null;
  }

  public async hangup(): Promise<void> {
    this.closed = true;
    try {
      this.reqUnsub?.();
    } catch {}
    this.reqUnsub = null;
    this.cleanupPeerOnly();
    try {
      this.localStream.getTracks().forEach((t) => t.stop());
    } catch {}
    await updateDoc(doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId), {
      status: "ENDED",
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  }
}

/**
 * Host-side WebRTC duplex call handler supporting:
 * - Accept into private studio standby ("CONNECTED") or direct "ON_AIR"
 * - Put on air / Remove from air without hanging up ("ON_AIR" <-> "CONNECTED")
 * - Remote host mute ("hostMuted")
 * - Clean hangup ("ENDED")
 */
export class FirestoreDuplexHostCall {
  private studioId: string;
  private requestId: string;
  private returnStream: MediaStream | null;
  private targetStatusAfterAnswer: "CONNECTED" | "ON_AIR";
  private pc: RTCPeerConnection | null = null;
  private reqUnsub: Unsubscribe | null = null;
  private iceUnsub: Unsubscribe | null = null;
  private addedCandidates = new Set<string>();
  private queuedRemoteIce: RTCIceCandidateInit[] = [];
  private remoteDescriptionSet = false;
  private offerAnswered = false;
  private closed = false;
  private onGuestStream: (stream: MediaStream) => void;
  private onEnded: () => void;
  private onStatusUpdate?: (req: RadioDuplexRequestDoc) => void;

  constructor(
    studioId: string,
    requestId: string,
    returnStream: MediaStream | null,
    onGuestStream: (stream: MediaStream) => void,
    onEnded: () => void,
    options?: {
      initialStatus?: "CONNECTED" | "ON_AIR";
      onStatusUpdate?: (req: RadioDuplexRequestDoc) => void;
    }
  ) {
    this.studioId = studioId;
    this.requestId = requestId;
    this.returnStream = returnStream;
    this.onGuestStream = onGuestStream;
    this.onEnded = onEnded;
    this.targetStatusAfterAnswer = options?.initialStatus || "ON_AIR";
    this.onStatusUpdate = options?.onStatusUpdate;
  }

  public async startCall(): Promise<void> {
    const reqRef = doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId);
    await updateDoc(reqRef, {
      status: "CONNECTING",
      updatedAt: new Date().toISOString(),
    });

    const iceServers = await fetchRadioIceServers("host");
    if (this.closed) return;

    const pc = new RTCPeerConnection({
      iceServers,
      iceCandidatePoolSize: 2,
    });
    this.pc = pc;

    if (this.returnStream) {
      for (const track of this.returnStream.getAudioTracks()) {
        pc.addTrack(track, this.returnStream);
      }
    }

    pc.ontrack = (event) => {
      if (this.closed) return;
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      this.onGuestStream(stream);
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || this.closed) return;
      const candId = makeFirestoreSafeId("hostice");
      const payload: RadioIceCandidateDoc = {
        id: candId,
        sender: "host",
        candidate: event.candidate.candidate,
        sdpMid: event.candidate.sdpMid ?? null,
        sdpMLineIndex:
          typeof event.candidate.sdpMLineIndex === "number"
            ? Math.min(32, Math.max(0, Math.floor(event.candidate.sdpMLineIndex)))
            : null,
        createdAt: new Date().toISOString(),
      };
      setDoc(
        doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId, "iceCandidates", candId),
        payload
      ).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (this.closed) return;
      if (pc.connectionState === "failed" || pc.connectionState === "closed") {
        this.close();
        this.onEnded();
      }
    };

    const iceCol = collection(db, "radioStudios", this.studioId, "duplexQueue", this.requestId, "iceCandidates");
    const iceQ = query(iceCol, where("sender", "==", "guest"), limit(40));
    this.iceUnsub = onSnapshot(iceQ, (snap) => {
      snap.docs.forEach((d) => {
        if (this.addedCandidates.has(d.id)) return;
        this.addedCandidates.add(d.id);
        const c = d.data() as RadioIceCandidateDoc;
        const init: RTCIceCandidateInit = {
          candidate: c.candidate,
          sdpMid: c.sdpMid ?? undefined,
          sdpMLineIndex: typeof c.sdpMLineIndex === "number" ? c.sdpMLineIndex : undefined,
        };
        if (this.remoteDescriptionSet) {
          pc.addIceCandidate(new RTCIceCandidate(init)).catch(() => {});
        } else {
          this.queuedRemoteIce.push(init);
        }
      });
    });

    this.reqUnsub = onSnapshot(reqRef, async (snap) => {
      if (this.closed || !snap.exists()) return;
      const data = snap.data() as RadioDuplexRequestDoc;
      this.onStatusUpdate?.(data);

      if (data.status === "ENDED" || data.status === "REJECTED") {
        this.close();
        this.onEnded();
        return;
      }
      if (!this.offerAnswered && data.offerSdp) {
        this.offerAnswered = true;
        try {
          await pc.setRemoteDescription(
            new RTCSessionDescription({
              type: (data.offerType as RTCSdpType) || "offer",
              sdp: data.offerSdp,
            })
          );
          this.remoteDescriptionSet = true;
          for (const cand of this.queuedRemoteIce) {
            await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
          }
          this.queuedRemoteIce = [];

          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await updateDoc(reqRef, {
            answerSdp: answer.sdp || "",
            answerType: answer.type || "answer",
            status: this.targetStatusAfterAnswer,
            updatedAt: new Date().toISOString(),
          });
        } catch (err) {
          console.warn("[RadioDuplex Host] Failed answering duplex offer:", err);
        }
      }
    });
  }

  public async takeOnAir(): Promise<void> {
    this.targetStatusAfterAnswer = "ON_AIR";
    return this.startCall();
  }

  public async setOnAir(onAir: boolean): Promise<void> {
    this.targetStatusAfterAnswer = onAir ? "ON_AIR" : "CONNECTED";
    if (!this.offerAnswered) return;
    await updateDoc(doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId), {
      status: this.targetStatusAfterAnswer,
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  }

  public async setHostMuted(muted: boolean): Promise<void> {
    await setDuplexHostMuted(this.studioId, this.requestId, muted);
  }

  public async hangup(): Promise<void> {
    this.close();
    await updateDoc(doc(db, "radioStudios", this.studioId, "duplexQueue", this.requestId), {
      status: "ENDED",
      updatedAt: new Date().toISOString(),
    }).catch(() => {});
  }

  public close(): void {
    this.closed = true;
    try {
      this.reqUnsub?.();
    } catch {}
    try {
      this.iceUnsub?.();
    } catch {}
    try {
      this.pc?.close();
    } catch {}
    this.reqUnsub = null;
    this.iceUnsub = null;
    this.pc = null;
  }
}

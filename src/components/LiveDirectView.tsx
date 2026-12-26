import React, { useState, useEffect, useRef, useCallback } from "react";
import { getBackendWsUrl } from "../utils/backendOrigin";
import {
  Mic,
  MicOff,
  Radio,
  PhoneIncoming,
  Users,
  Volume2,
  VolumeX,
  Play,
  Pause,
  MessageSquare,
  ShieldCheck,
  UserPlus,
  Check,
  Headphones,
  Signal,
  AlertTriangle,
  Send,
  Square,
  ChevronRight,
  Clock,
  PhoneCall,
  Video,
  VideoOff,
  XCircle,
  Copy,
  RefreshCw,
  Sliders,
  Sparkles,
  Zap,
  CheckCircle2,
  Disc,
  Wifi,
  Calendar,
} from "lucide-react";
import Hls from "hls.js";
import { useAuth } from "../firebase/AuthContext";
import { auth } from "../firebase";
import {
  DEFAULT_STUDIO_ID,
  FirestoreDuplexGuestClient,
  FirestoreDuplexHostCall,
  FirestoreHostBroadcastManager,
  FirestoreListenerWebRtcClient,
  createDuplexCallRequest,
  subscribeDuplexQueue,
  subscribeRadioStudio,
  updateDuplexStatus,
  upsertRadioStudioState,
  type RadioDuplexRequestDoc,
  type RadioStudioState,
} from "../firebase/radioStudioService";
import { getAppPublicUrl } from "../utils/shareUtils";
import {
  getStaffAuthHeaders,
  getInMemoryAdminToken,
  getInMemoryFirebaseIdToken,
  isAdminSessionUnlocked,
  subscribeAdminSession,
} from "../utils/adminSession";
import type { RadioStudioTelemetry, RadioRecordingItem } from "../types";

const SubscriptionModal = React.lazy(() => import("./SubscriptionModal").then(m => ({ default: m.SubscriptionModal })));

interface LiveDirectViewProps {
  onOpenPodcasts?: () => void;
}

export type LiveInterventionStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "BROADCASTING"
  | "BROADCASTED"
  | "FAILED";

export interface CallerItem {
  id: string;
  user_id?: string;
  name: string;
  city?: string;
  type: string;
  status: string;
  rawStatus?: LiveInterventionStatus;
  duration: string;
  audioData?: string;
  audioMimeType?: string;
  createdAt: number;
  isLiveOnAir?: boolean;
  topic?: string;
  rejectionReason?: string;
}

interface StreamChannel {
  id: string;
  name: string;
  frequency: string;
  description: string;
  url: string;
  isLiveDirectUrl?: boolean;
}

const STREAM_CHANNELS: StreamChannel[] = [
  {
    id: "main_live_bmt26",
    name: "Direct Antenne Studio — BlocMonde TV 26",
    frequency: "Flux Numérique Haute Disponibilité & Sat",
    description: "Diffusion continue du plateau direct, du micro de l'animateur et des interventions à l'antenne.",
    url: "/api/radio/stream",
    isLiveDirectUrl: true,
  },
  {
    id: "aes_confed",
    name: "Canal Fédéral AES — Ouaga • Bamako • Niamey",
    frequency: "Liaison Fédérale Inter-États",
    description: "Points de situation sécuritaires, diplomatiques et souveraineté de l'espace sahélien.",
    url: "https://stream.radioparadise.com/aac-128",
  },
  {
    id: "repeater_fip",
    name: "Canal Répéteur Régional de Secours",
    frequency: "Relais Satellitaire Secouru",
    description: "Flux audio continu secouru haute fidélité pour connexions mobiles.",
    url: "https://icecast.radiofrance.fr/fip-midfi.mp3",
  },
];

const STUN_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
};

// Petit WAV silencieux pour débloquer l'élément <audio> dans le geste tactile mobile (Android/iOS)
const SILENT_WAV_DATA_URI =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

interface MicErrorDetail {
  title: string;
  message: string;
  steps: string[];
  canOpenNewTab: boolean;
}

export const LiveDirectView: React.FC<LiveDirectViewProps> = ({ onOpenPodcasts }) => {
  const { user, role } = useAuth();

  // 1. RÔLE CHECK : Vérification stricte des droits Animateur / Staff (Firebase OU Session Admin)
  const [adminUnlocked, setAdminUnlocked] = useState<boolean>(() => isAdminSessionUnlocked());
  useEffect(() => {
    return subscribeAdminSession(() => {
      setAdminUnlocked(isAdminSessionUnlocked());
    });
  }, []);

  const isFirebaseStaff =
    role === "admin" ||
    role === "supervisor" ||
    role === "journalist" ||
    user?.email === "alasslcrking@gmail.com";
  const userIsStaff = isFirebaseStaff || adminUnlocked;

  // Mode de prévisualisation (pour tests et démonstration de régie)
  const [roleViewMode, setRoleViewMode] = useState<"auto" | "animator" | "auditeur">("auto");
  const isAnimator = roleViewMode === "auto" ? userIsStaff : roleViewMode === "animator";

  // En-têtes d'authentification vérifiés côté serveur (Bearer Firebase ID Token ou Session Admin)
  const getAuthHeaders = useCallback(() => {
    return getStaffAuthHeaders({
      userId: user?.uid || "anonymous_user",
    });
  }, [user]);

  // États du Studio & Télémétrie Réelle Serveur + Firestore (zéro faux positif)
  const [firestoreStudio, setFirestoreStudio] = useState<RadioStudioState | null>(null);
  const [liveSessionStatus, setLiveSessionStatus] = useState<"OFFLINE" | "STARTING" | "LIVE" | "ENDED" | "ERROR">("OFFLINE");
  const [sessionTitle, setSessionTitle] = useState<string>("STUDIO RADIO EN PAUSE");
  const [showTitleInput, setShowTitleInput] = useState<string>("Journal & Libre Antenne — BMT26");
  const [autoPublishPodcast, setAutoPublishPodcast] = useState<boolean>(true);
  const [hostDisplayName, setHostDisplayName] = useState<string>("Animateur BMT26");
  const [liveStartedAt, setLiveStartedAt] = useState<number | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<RadioStudioTelemetry | null>(null);
  const [lastRecordedShow, setLastRecordedShow] = useState<RadioRecordingItem | null>(null);
  const [isMicOn, setIsMicOn] = useState<boolean>(false);
  const [isTestingMic, setIsTestingMic] = useState<boolean>(false);
  const [micPermissionState, setMicPermissionState] = useState<"unknown" | "granted" | "denied" | "prompt">("unknown");
  const [micErrorDetail, setMicErrorDetail] = useState<MicErrorDetail | null>(null);
  const [auditorMicError, setAuditorMicError] = useState<{
    title: string;
    message: string;
    canOpenNewTab: boolean;
  } | null>(null);
  const [animatorMicLevel, setAnimatorMicLevel] = useState<number>(0);
  const [feedbackToast, setFeedbackToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);
  const [liveListenersCount, setLiveListenersCount] = useState<number>(0);
  const [isAudioTransmitting, setIsAudioTransmitting] = useState<boolean>(false);

  // Numéro d'antenne (Téléphone & WhatsApp Studio)
  const [antennaPhoneInput, setAntennaPhoneInput] = useState<string>("");
  const [antennaWhatsappInput, setAntennaWhatsappInput] = useState<string>("");
  const [savedAntennaPhone, setSavedAntennaPhone] = useState<string>("");
  const [savedAntennaWhatsapp, setSavedAntennaWhatsapp] = useState<string>("");
  const [isSavingAntennaPhone, setIsSavingAntennaPhone] = useState<boolean>(false);
  const hasEditedAntennaPhoneRef = useRef<boolean>(false);

  // File d'attente réelle des auditeurs (synchronisée avec le backend & Firestore)
  const [callersQueue, setCallersQueue] = useState<CallerItem[]>([]);
  const [activeOnAirAudio, setActiveOnAirAudio] = useState<{ id: string; name: string; audioData?: string } | null>(null);
  const [isLoadingQueue, setIsLoadingQueue] = useState<boolean>(false);
  const [firestoreDuplexQueue, setFirestoreDuplexQueue] = useState<RadioDuplexRequestDoc[]>([]);
  const [activeFirestoreDuplexId, setActiveFirestoreDuplexId] = useState<string | null>(null);
  const [activeFirestoreDuplexStatus, setActiveFirestoreDuplexStatus] = useState<RadioDuplexRequestDoc["status"] | null>(null);
  const [isFirestoreDuplexHostMuted, setIsFirestoreDuplexHostMuted] = useState<boolean>(false);

  // État Appel Duplex côté Auditeur ("Demander la parole à l'antenne")
  const [listenerDuplexRequest, setListenerDuplexRequest] = useState<RadioDuplexRequestDoc | null>(null);
  const [listenerDuplexMicLevel, setListenerDuplexMicLevel] = useState<number>(0);
  const [isListenerDuplexMicMuted, setIsListenerDuplexMicMuted] = useState<boolean>(false);
  const [isStartingSpeakRequest, setIsStartingSpeakRequest] = useState<boolean>(false);
  const [speakPreviewMicReady, setSpeakPreviewMicReady] = useState<boolean>(false);

  // États Lecteur Radio (Auditeur & Monitor)
  const [isRadioPlaying, setIsRadioPlaying] = useState<boolean>(false);
  const [isRadioBuffering, setIsRadioBuffering] = useState<boolean>(false);
  const [needsAudioUnlock, setNeedsAudioUnlock] = useState<boolean>(false);
  const [radioConnectionState, setRadioConnectionState] = useState<"CONNECTED" | "CONNECTING" | "DISCONNECTED" | "RECONNECTING">("DISCONNECTED");
  const [radioTransportMode, setRadioTransportMode] = useState<"webrtc" | "hls" | "progressive" | null>(null);
  const [selectedChannel, setSelectedChannel] = useState<StreamChannel>(STREAM_CHANNELS[0]);
  const [volume, setVolume] = useState<number>(0.85);
  const [isMuted, setIsMuted] = useState<boolean>(false);

  // Limite d'écoute radio de 1h30 (5400s) par cycle de 21 heures
  const [radioUsage, setRadioUsage] = useState<{
    remainingRadioSeconds: number;
    radioSeconds: number;
    isUnlimited: boolean;
    cycleResetAt: number;
    cycleRemainingMs: number;
  }>({
    remainingRadioSeconds: 5400,
    radioSeconds: 0,
    isUnlimited: false,
    cycleResetAt: Date.now() + 21 * 3600 * 1000,
    cycleRemainingMs: 21 * 3600 * 1000,
  });
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const warningToastShownRef = useRef(false);

  // Récupération de l'état d'usage radio au chargement
  const fetchRadioUsage = useCallback(async () => {
    try {
      const uid = user?.uid || "anonymous_user";
      const res = await fetch(`/api/usage/status?userId=${encodeURIComponent(uid)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.usage) {
          setRadioUsage({
            remainingRadioSeconds: data.usage.remainingRadioSeconds,
            radioSeconds: data.usage.radioSeconds,
            isUnlimited: data.usage.isUnlimited,
            cycleResetAt: data.usage.cycleResetAt,
            cycleRemainingMs: data.usage.cycleRemainingMs,
          });
        }
      }
    } catch (e) {
      console.warn("Radio usage notice:", e);
    }
  }, [user]);

  useEffect(() => {
    fetchRadioUsage();
  }, [fetchRadioUsage]);

  // Heartbeat régulier pendant la lecture active (toutes les 10 secondes)
  useEffect(() => {
    if (!isRadioPlaying) return;

    const interval = setInterval(async () => {
      try {
        const uid = user?.uid || "anonymous_user";
        const res = await fetch("/api/usage/radio/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId: uid, seconds: 10 }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.success) {
            setRadioUsage((prev) => ({
              ...prev,
              remainingRadioSeconds: data.remainingRadioSeconds,
              radioSeconds: data.radioSeconds,
              isUnlimited: data.isUnlimited,
              cycleRemainingMs: data.cycleRemainingMs,
            }));

            // Avertissement sous 5 minutes (300 secondes)
            if (!data.isUnlimited && data.remainingRadioSeconds <= 300 && !warningToastShownRef.current) {
              warningToastShownRef.current = true;
              showToast("⚠️ Il vous reste moins de 5 minutes d'écoute radio gratuite pour ce cycle de 21h.", "info");
            }

            // Coupure propre à l'épuisement des 90 minutes
            if (!data.isUnlimited && data.remainingRadioSeconds <= 0) {
              if (radioAudioRef.current) {
                radioAudioRef.current.pause();
              }
              setIsRadioPlaying(false);
              setRadioConnectionState("DISCONNECTED");
              showToast("Limite d'écoute radio de 1h30 atteinte pour ce cycle.", "error");
              setSubscriptionModalOpen(true);
            }
          }
        }
      } catch (e) {
        console.warn("Heartbeat notice:", e);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [isRadioPlaying, user]);

  // États Enregistrement Vocal Auditeur
  const [isVocalModalOpen, setIsVocalModalOpen] = useState<boolean>(false);
  const [isSpeakRequestModalOpen, setIsSpeakRequestModalOpen] = useState<boolean>(false);
  const [auditorName, setAuditorName] = useState<string>("");
  const [auditorCity, setAuditorCity] = useState<string>("");
  const [auditorTopic, setAuditorTopic] = useState<string>("");
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingDuration, setRecordingDuration] = useState<number>(0);
  const [recordedAudioBlob, setRecordedAudioBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [isPlayingRecordedPreview, setIsPlayingRecordedPreview] = useState<boolean>(false);
  const [isSubmittingVocal, setIsSubmittingVocal] = useState<boolean>(false);

  // Modal de Refus d'Intervention
  const [rejectModalCaller, setRejectModalCaller] = useState<CallerItem | null>(null);
  const [rejectionReason, setRejectionReason] = useState<string>("Hors-sujet ou temps d'antenne");

  // Modal d'invitation Duplex WebRTC
  const [invitationModalOpen, setInvitationModalOpen] = useState<boolean>(false);
  const [guestInviteName, setGuestInviteName] = useState<string>("");
  const [generatedInvitationUrl, setGeneratedInvitationUrl] = useState<string | null>(null);
  const [isGeneratingInvitation, setIsGeneratingInvitation] = useState<boolean>(false);

  // Duplex WebRTC Invité & Animateur
  const [isDuplexConnected, setIsDuplexConnected] = useState<boolean>(false);
  const [duplexGuestName, setDuplexGuestName] = useState<string | null>(null);
  const [duplexGuestToken, setDuplexGuestToken] = useState<string | null>(null);
  const [duplexWebRtcState, setDuplexWebRtcState] = useState<
    "IDLE" | "CONNECTING" | "CONNECTED" | "ON_AIR" | "DISCONNECTED" | "ERROR"
  >("IDLE");
  const [isDuplexOnAir, setIsDuplexOnAir] = useState<boolean>(false);
  const [isGuestMicMuted, setIsGuestMicMuted] = useState<boolean>(false);
  const [guestMicLevel, setGuestMicLevel] = useState<number>(0);
  const [isDuplexVideoActive, setIsDuplexVideoActive] = useState<boolean>(false);

  // Pré-écoute Animateur (Private Pre-listening)
  const [privateListeningCallerId, setPrivateListeningCallerId] = useState<string | null>(null);

  // Références Audio & Média
  const radioAudioRef = useRef<HTMLAudioElement | null>(null);
  const privateAudioRef = useRef<HTMLAudioElement | null>(null);
  const onAirVocalAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Table de mixage Web Audio (Mélange Animateur + Invité WebRTC à l'antenne)
  const audioMixerContextRef = useRef<AudioContext | null>(null);
  const audioMixerDestinationRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const animatorAudioSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const guestAudioSourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const guestGainNodeRef = useRef<GainNode | null>(null);
  const guestAnalyserRef = useRef<AnalyserNode | null>(null);
  const remoteGuestStreamRef = useRef<MediaStream | null>(null);
  const guestAnimFrameRef = useRef<number | null>(null);
  const signalingSseRef = useRef<EventSource | null>(null);
  const signalingPollIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Micro Animateur, Mixeur Audio WebRTC & WebSocket Binaire
  const animatorMicStreamRef = useRef<MediaStream | null>(null);
  const animatorMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const animatorAnalyserRef = useRef<AnalyserNode | null>(null);
  const animatorMicGainRef = useRef<GainNode | null>(null);
  const animatorVuAnimFrameRef = useRef<number | null>(null);
  const keepaliveOscRef = useRef<OscillatorNode | null>(null);
  const broadcastMixStreamRef = useRef<MediaStream | null>(null);
  const ingestWsRef = useRef<WebSocket | null>(null);
  const ingestSendChainRef = useRef<Promise<void>>(Promise.resolve());
  const wsBytesAckedRef = useRef<number>(0);
  const statusWsRef = useRef<WebSocket | null>(null);
  const hlsInstanceRef = useRef<Hls | null>(null);
  const hostWebRtcManagerRef = useRef<FirestoreHostBroadcastManager | null>(null);
  const listenerWebRtcClientRef = useRef<FirestoreListenerWebRtcClient | null>(null);
  const webRtcPeersCountRef = useRef<number>(0);
  const duplexHostCallRef = useRef<FirestoreDuplexHostCall | null>(null);
  const duplexGuestClientRef = useRef<FirestoreDuplexGuestClient | null>(null);
  const listenerDuplexStreamRef = useRef<MediaStream | null>(null);
  const listenerDuplexAnalyserRef = useRef<AnalyserNode | null>(null);
  const listenerDuplexAudioCtxRef = useRef<AudioContext | null>(null);
  const listenerDuplexVuFrameRef = useRef<number | null>(null);
  const listenerDuplexHostAudioRef = useRef<HTMLAudioElement | null>(null);
  const prevFirestoreLiveRef = useRef<boolean>(false);

  const listenerIdRef = useRef<string>(`lst-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`);
  const isFirstJoinRef = useRef<boolean>(true);
  const liveSessionStatusRef = useRef<string>(liveSessionStatus);
  const telemetryRef = useRef<RadioStudioTelemetry | null>(telemetry);
  const selectedChannelRef = useRef<StreamChannel>(selectedChannel);
  useEffect(() => {
    liveSessionStatusRef.current = liveSessionStatus;
  }, [liveSessionStatus]);
  useEffect(() => {
    telemetryRef.current = telemetry;
  }, [telemetry]);
  useEffect(() => {
    selectedChannelRef.current = selectedChannel;
  }, [selectedChannel]);

  // Enregistrement Auditeur
  const auditorMediaRecorderRef = useRef<MediaRecorder | null>(null);
  const auditorAudioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);

  // WebRTC PeerConnection (invitations externes)
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const localDuplexStreamRef = useRef<MediaStream | null>(null);
  const remoteDuplexAudioRef = useRef<HTMLAudioElement | null>(null);
  const remoteDuplexVideoRef = useRef<HTMLVideoElement | null>(null);

  const toastTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttemptsRef = useRef<number>(0);

  const showToast = (message: string, type: "success" | "error" | "info" = "success") => {
    setFeedbackToast({ message, type });
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setFeedbackToast(null);
    }, 4500);
  };

  // Vérification initiale de l'autorisation microphone navigateur
  useEffect(() => {
    let statusObj: PermissionStatus | null = null;
    const handlePermChange = () => {
      if (statusObj) {
        setMicPermissionState(statusObj.state as "granted" | "denied" | "prompt");
      }
    };
    if (typeof navigator !== "undefined" && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: "microphone" as PermissionName })
        .then((res) => {
          statusObj = res;
          setMicPermissionState(res.state as "granted" | "denied" | "prompt");
          res.addEventListener("change", handlePermChange);
        })
        .catch(() => {});
    }
    return () => {
      statusObj?.removeEventListener("change", handlePermChange);
    };
  }, []);

  // Vérification stricte de l'état réel de la piste MediaStream du microphone animateur
  const computeRealMicActive = useCallback((): boolean => {
    const stream = animatorMicStreamRef.current;
    if (!stream || !stream.active) return false;
    return stream.getAudioTracks().some((t) => t.readyState === "live" && t.enabled);
  }, []);

  const syncRealMicState = useCallback(
    (explicitSessionId?: string | null) => {
      const realActive = computeRealMicActive();
      setIsMicOn(realActive);
      if (animatorMicGainRef.current && audioMixerContextRef.current) {
        animatorMicGainRef.current.gain.setValueAtTime(
          realActive ? 1 : 0,
          audioMixerContextRef.current.currentTime
        );
      }
      if (!realActive) {
        setAnimatorMicLevel(0);
      }
      if (isFirebaseStaff && (liveSessionStatusRef.current === "LIVE" || explicitSessionId)) {
        void upsertRadioStudioState(DEFAULT_STUDIO_ID, {
          micActive: realActive,
          ...(explicitSessionId ? { sessionId: explicitSessionId } : {}),
        }).catch(() => {});
      }
      return realActive;
    },
    [computeRealMicActive, isFirebaseStaff]
  );

  // =========================================================================
  // 1. SYNCHRONISATION DU STATUT LIVE & FILE D'ATTENTE AVEC BACKEND + FIRESTORE
  // =========================================================================
  const fetchLiveStatusAndQueue = useCallback(async () => {
    try {
      const res = await fetch("/api/live/session");
      if (res.ok) {
        const data = await res.json();
        if (data.telemetry) {
          setTelemetry(data.telemetry);
          setLiveListenersCount(Math.max(data.telemetry.listenerCount ?? 0, webRtcPeersCountRef.current));
          if (data.telemetry.hostName) setHostDisplayName(data.telemetry.hostName);
          if (data.telemetry.startedAt) setLiveStartedAt(data.telemetry.startedAt);
          if (data.telemetry.streamTransmitting !== undefined) {
            setIsAudioTransmitting(Boolean(data.telemetry.streamTransmitting));
          }
        }
        if (data.studioConfig) {
          const srvPhone = data.studioConfig.antennaPhone || "";
          const srvWa = data.studioConfig.antennaWhatsapp || "";
          setSavedAntennaPhone(srvPhone);
          setSavedAntennaWhatsapp(srvWa);
          if (!hasEditedAntennaPhoneRef.current) {
            setAntennaPhoneInput((prev) => (prev === "" && srvPhone ? srvPhone : prev));
            setAntennaWhatsappInput((prev) => (prev === "" && srvWa ? srvWa : prev));
          }
        }
        if (data.session) {
          const srvStatus = data.isLive ? "LIVE" : (data.session.status || "OFFLINE");
          if (liveSessionStatusRef.current !== "STARTING") {
            setLiveSessionStatus(srvStatus);
          }
          setSessionTitle(data.session.title || "STUDIO RADIO BMT26");
          setActiveSessionId(data.session.id || null);
          if (!data.telemetry) {
            setLiveListenersCount(Math.max(data.listenerCount ?? data.session.listener_count ?? 0, webRtcPeersCountRef.current));
          }
          setActiveOnAirAudio(data.session.active_broadcast_audio || null);
        }
      }

      // Récupérer la file d'interventions réelles
      const queueRes = await fetch("/api/live/interventions");
      if (queueRes.ok) {
        const queueData = await queueRes.json();
        if (queueData.interventions && Array.isArray(queueData.interventions)) {
          const mapped: CallerItem[] = queueData.interventions.map((item: any) => ({
            id: item.id,
            user_id: item.user_id,
            name: item.user_name + (item.city ? ` (${item.city})` : ""),
            city: item.city,
            type: item.type === "vocal" ? "Vocal Audio" : (item.type === "duplex_request" ? "Direct WebRTC" : "Ligne Libre Antenne"),
            status: item.status === "BROADCASTING" ? "EN DIRECT À L'ANTENNE" : (item.status === "BROADCASTED" ? "Diffusé" : (item.status === "REJECTED" ? "Refusé" : "En attente")),
            rawStatus: item.status,
            duration: item.duration || "0:30",
            audioData: item.audio_data,
            audioMimeType: item.audio_mime_type,
            createdAt: item.created_at,
            isLiveOnAir: item.status === "BROADCASTING",
            topic: item.topic,
            rejectionReason: item.rejection_reason,
          }));
          setCallersQueue(mapped);
        }
      }
    } catch {
      // Perte de connexion réseau
      if (navigator.onLine === false) {
        setRadioConnectionState("RECONNECTING");
      }
    }
  }, []);

  // Abonnement temps réel Firestore au Studio Radio BMT26 (Statut, Antenne, Numéro d'antenne)
  useEffect(() => {
    const unsub = subscribeRadioStudio(DEFAULT_STUDIO_ID, (studio) => {
      setFirestoreStudio(studio);
      if (!studio) return;

      if (studio.antennaPhone !== undefined) {
        const phone = studio.antennaPhone || "";
        setSavedAntennaPhone(phone);
        if (!hasEditedAntennaPhoneRef.current && phone) {
          setAntennaPhoneInput((prev) => prev || phone);
        }
      }
      if (studio.antennaWhatsapp !== undefined) {
        const wa = studio.antennaWhatsapp || "";
        setSavedAntennaWhatsapp(wa);
        if (!hasEditedAntennaPhoneRef.current && wa) {
          setAntennaWhatsappInput((prev) => prev || wa);
        }
      }

      if (studio.isLive) {
        if (!prevFirestoreLiveRef.current && !isAnimator) {
          showToast(`🔴 BMT26 EN DIRECT : ${studio.title} avec ${studio.hostName}. Cliquez sur « Écouter le Direct » !`, "info");
        }
        prevFirestoreLiveRef.current = true;
        if (studio.sessionId) setActiveSessionId(studio.sessionId);
        if (studio.title) setSessionTitle(studio.title);
        if (studio.hostName) setHostDisplayName(studio.hostName);
        if (studio.startedAt) {
          const ts = Date.parse(studio.startedAt);
          if (!Number.isNaN(ts)) setLiveStartedAt(ts);
        }
        if (typeof studio.listenerCount === "number") {
          setLiveListenersCount((prev) => Math.max(prev, studio.listenerCount || 0));
        }
      } else {
        if (prevFirestoreLiveRef.current && selectedChannel.isLiveDirectUrl && isRadioPlaying) {
          destroyHlsPlayer();
          disconnectListenerWebRtc();
          if (radioAudioRef.current) {
            radioAudioRef.current.pause();
            radioAudioRef.current.srcObject = null;
            radioAudioRef.current.src = "";
          }
          setIsRadioPlaying(false);
          setRadioTransportMode(null);
          setRadioConnectionState("DISCONNECTED");
          showToast("L'émission en direct est terminée. Studio hors antenne.", "info");
        }
        prevFirestoreLiveRef.current = false;
      }
    });
    return () => unsub();
  }, [isAnimator, isRadioPlaying, selectedChannel.isLiveDirectUrl]);

  // Heartbeat Studio Live Firestore (évite tout statut fantôme après fermeture onglet) & réconciliation auto si serveur OFFLINE
  useEffect(() => {
    if (!isFirebaseStaff) return;
    if (liveSessionStatus === "LIVE") {
      const hb = setInterval(() => {
        void upsertRadioStudioState(DEFAULT_STUDIO_ID, {
          micActive: computeRealMicActive(),
          listenerCount: liveListenersCount,
        }).catch(() => {});
      }, 15000);
      return () => clearInterval(hb);
    } else if (
      liveSessionStatus === "OFFLINE" &&
      firestoreStudio?.isLive &&
      telemetry &&
      !telemetry.hostConnected &&
      !telemetry.streamTransmitting &&
      isAnimator
    ) {
      // Réconcilier un éventuel statut LIVE resté bloqué après crash navigateur
      const updatedMs = Date.parse(firestoreStudio.updatedAt || "");
      if (!Number.isNaN(updatedMs) && Date.now() - updatedMs > 30000) {
        void upsertRadioStudioState(DEFAULT_STUDIO_ID, {
          status: "OFFLINE",
          isLive: false,
          studioConnected: false,
          antennaActive: false,
          micActive: false,
          sessionId: null,
          listenerCount: 0,
          title: "STUDIO RADIO EN PAUSE",
        }).catch(() => {});
      }
    }
  }, [
    isFirebaseStaff,
    liveSessionStatus,
    liveListenersCount,
    computeRealMicActive,
    firestoreStudio?.isLive,
    firestoreStudio?.updatedAt,
    telemetry,
    isAnimator,
  ]);

  // Abonnement temps réel Firestore à la file Duplex & Invités (côté Animateur)
  useEffect(() => {
    if (!isAnimator || !isFirebaseStaff) {
      setFirestoreDuplexQueue([]);
      return;
    }
    const unsub = subscribeDuplexQueue(DEFAULT_STUDIO_ID, (items) => {
      setFirestoreDuplexQueue(items);
    });
    return () => unsub();
  }, [isAnimator, isFirebaseStaff]);

  // Gestionnaire de signaux WebRTC pour l'animateur / régie
  const handleAnimatorIncomingSignal = useCallback(async (signalData: any, sessionId: string) => {
    if (!signalData) return;

    if (signalData.type === "guest-joined") {
      setDuplexGuestName(signalData.guestName || "Invité Duplex");
      setDuplexGuestToken(signalData.guestToken || null);
      setDuplexWebRtcState("CONNECTING");
      showToast(`🔔 L'invité ${signalData.guestName || "Invité"} a rejoint la régie duplex !`, "info");
    }

    if (signalData.type === "offer" && signalData.sdp) {
      setDuplexGuestName(signalData.guestName || "Invité Duplex");
      setDuplexWebRtcState("CONNECTING");

      try {
        let rtcConfig: RTCConfiguration = STUN_SERVERS;
        try {
          const iceRes = await fetch("/api/live/webrtc/ice-servers?role=animator");
          if (iceRes.ok) {
            const iceData = await iceRes.json();
            if (Array.isArray(iceData?.iceServers) && iceData.iceServers.length > 0) {
              rtcConfig = { iceServers: iceData.iceServers };
            }
          }
        } catch {}
        const pc = new RTCPeerConnection(rtcConfig);
        peerConnectionRef.current = pc;

        // Ajouter le flux micro de l'animateur si disponible pour le duplex audio bilatéral
        if (animatorMicStreamRef.current) {
          animatorMicStreamRef.current.getAudioTracks().forEach((track) => {
            pc.addTrack(track, animatorMicStreamRef.current!);
          });
        }

        pc.ontrack = (event) => {
          if (event.streams && event.streams[0]) {
            const guestStream = event.streams[0];
            remoteGuestStreamRef.current = guestStream;

            // Écoute privée au casque en régie
            if (!remoteDuplexAudioRef.current) {
              remoteDuplexAudioRef.current = new Audio();
              remoteDuplexAudioRef.current.autoplay = true;
            }
            remoteDuplexAudioRef.current.srcObject = guestStream;
            remoteDuplexAudioRef.current.play().catch(() => {});

            // VU-mètre de l'invité
            try {
              const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
              const ctx = audioMixerContextRef.current || new AudioCtx();
              audioMixerContextRef.current = ctx;
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              guestAnalyserRef.current = analyser;
              const source = ctx.createMediaStreamSource(guestStream);
              guestAudioSourceNodeRef.current = source;
              source.connect(analyser);

              const dataArr = new Uint8Array(analyser.frequencyBinCount);
              const updateGuestMeter = () => {
                if (!guestAnalyserRef.current) return;
                guestAnalyserRef.current.getByteFrequencyData(dataArr);
                let sum = 0;
                for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
                const avg = sum / dataArr.length;
                setGuestMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
                guestAnimFrameRef.current = requestAnimationFrame(updateGuestMeter);
              };
              updateGuestMeter();
            } catch {}
          }
        };

        pc.onicecandidate = async (e) => {
          if (e.candidate) {
            await fetch("/api/live/webrtc/signal", {
              method: "POST",
              headers: getAuthHeaders(),
              body: JSON.stringify({
                sessionId,
                role: "animator",
                signalData: { type: "candidate", candidate: e.candidate },
              }),
            });
          }
        };

        let animatorIceRestarts = 0;
        pc.onconnectionstatechange = () => {
          const state = pc.connectionState;
          if (state === "connected") {
            animatorIceRestarts = 0;
            setIsDuplexConnected(true);
            setDuplexWebRtcState(isDuplexOnAir ? "ON_AIR" : "CONNECTED");
            showToast(`🟢 Invité ${signalData.guestName || ""} connecté en duplex privé régie !`, "success");
          } else if (state === "disconnected") {
            setIsDuplexConnected(false);
            if (animatorIceRestarts < 2 && typeof pc.restartIce === "function") {
              animatorIceRestarts += 1;
              setDuplexWebRtcState("CONNECTING");
              showToast(`🔄 Micro-coupure réseau : tentative de reconnexion (${animatorIceRestarts}/2)...`, "info");
              setTimeout(() => {
                if (pc.connectionState === "disconnected" || pc.connectionState === "failed") {
                  try {
                    pc.restartIce();
                  } catch {}
                }
              }, 2000);
            } else {
              setDuplexWebRtcState("DISCONNECTED");
              showToast("🔴 Invité déconnecté du duplex.", "info");
            }
          } else if (state === "closed") {
            setIsDuplexConnected(false);
            setDuplexWebRtcState("DISCONNECTED");
            showToast("🔴 Invité déconnecté du duplex.", "info");
          } else if (state === "failed") {
            if (animatorIceRestarts < 2 && typeof pc.restartIce === "function") {
              animatorIceRestarts += 1;
              setDuplexWebRtcState("CONNECTING");
              try {
                pc.restartIce();
              } catch {}
            } else {
              setDuplexWebRtcState("ERROR");
              showToast("⚠️ Erreur de connexion WebRTC avec l'invité.", "error");
            }
          }
        };

        await pc.setRemoteDescription(new RTCSessionDescription(signalData.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        await fetch("/api/live/webrtc/signal", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            sessionId,
            role: "animator",
            signalData: {
              type: "answer",
              sdp: pc.localDescription,
            },
          }),
        });
      } catch (err: any) {
        setDuplexWebRtcState("ERROR");
        showToast("Échec négociation WebRTC : " + err.message, "error");
      }
    }

    if (signalData.type === "candidate" && signalData.candidate) {
      if (peerConnectionRef.current) {
        try {
          await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(signalData.candidate));
        } catch {}
      }
    }

    if (signalData.type === "guest-left") {
      setIsDuplexConnected(false);
      setIsDuplexOnAir(false);
      setDuplexWebRtcState("DISCONNECTED");
      showToast("L'invité a quitté le duplex.", "info");
    }

    if (signalData.type === "guest-mic-change") {
      setIsGuestMicMuted(Boolean(signalData.isMuted));
    }
  }, [getAuthHeaders, isDuplexOnAir]);

  // Écoute continue de la signalisation pour l'animateur
  const setupAnimatorSignalingListener = useCallback((sessionId: string) => {
    if (signalingSseRef.current) signalingSseRef.current.close();
    if (signalingPollIntervalRef.current) clearInterval(signalingPollIntervalRef.current);

    try {
      const sse = new EventSource(`/api/live/webrtc/events?sessionId=${encodeURIComponent(sessionId)}&role=animator`);
      signalingSseRef.current = sse;
      sse.onmessage = async (event) => {
        try {
          const item = JSON.parse(event.data);
          handleAnimatorIncomingSignal(item.data || item, sessionId);
        } catch {}
      };
    } catch {}

    let lastTime = 0;
    signalingPollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/live/webrtc/signal/${encodeURIComponent(sessionId)}/animator?since=${lastTime}`);
        if (res.ok) {
          const data = await res.json();
          if (data.signals && Array.isArray(data.signals)) {
            for (const s of data.signals) {
              lastTime = Math.max(lastTime, s.timestamp || 0);
              await handleAnimatorIncomingSignal(s.data || s, sessionId);
            }
          }
        }
      } catch {}
    }, 1200);
  }, [handleAnimatorIncomingSignal]);

  useEffect(() => {
    fetchLiveStatusAndQueue();
    const interval = setInterval(fetchLiveStatusAndQueue, 3000);

    // WebSocket temps réel pour la télémétrie studio et le compteur d'auditeurs exact
    const connectStatusWs = () => {
      try {
        const ws = new WebSocket(getBackendWsUrl("/ws/radio-status"));
        statusWsRef.current = ws;
        ws.onmessage = (ev) => {
          try {
            const payload = JSON.parse(ev.data);
            if (payload?.telemetry) {
              setTelemetry(payload.telemetry);
              setLiveListenersCount(payload.telemetry.listenerCount ?? 0);
              setIsAudioTransmitting(Boolean(payload.telemetry.streamTransmitting));
              if (payload.telemetry.sessionTitle) setSessionTitle(payload.telemetry.sessionTitle);
              if (payload.telemetry.hostName) setHostDisplayName(payload.telemetry.hostName);
              if (payload.telemetry.startedAt) setLiveStartedAt(payload.telemetry.startedAt);
            }
          } catch {}
        };
      } catch {}
    };
    connectStatusWs();

    return () => {
      clearInterval(interval);
      if (statusWsRef.current) {
        try {
          statusWsRef.current.close();
        } catch {}
        statusWsRef.current = null;
      }
    };
  }, [fetchLiveStatusAndQueue]);

  // Démarrage de l'écoute WebRTC duplex dès que la session active est identifiée
  useEffect(() => {
    if (activeSessionId && isAnimator) {
      setupAnimatorSignalingListener(activeSessionId);
    }
  }, [activeSessionId, isAnimator, setupAnimatorSignalingListener]);

  // Surveillance de la connectivité réseau avec reprise automatique du direct & de l'écoute
  const onlineRecoveryRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const handleOnline = () => {
      setRadioConnectionState("CONNECTED");
      showToast("Connexion réseau rétablie.", "info");
      fetchLiveStatusAndQueue();
      onlineRecoveryRef.current?.();
    };

    const handleOffline = () => {
      setRadioConnectionState("RECONNECTING");
      showToast("Perte de connexion réseau. Reconnexion automatique...", "error");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [fetchLiveStatusAndQueue]);

  // Heartbeat auditeur réel (comptage exact + nettoyage immédiat à la fermeture)
  useEffect(() => {
    if (!isRadioPlaying || !selectedChannel.isLiveDirectUrl) return;

    const sendHeartbeat = async (isFirst = false) => {
      try {
        const res = await fetch("/api/radio/listener/heartbeat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            listenerId: listenerIdRef.current,
            sessionId: activeSessionId,
            userId: user?.uid || "anonymous_user",
            isFirstJoin: isFirst,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.listenerCount === "number") {
            setLiveListenersCount(data.listenerCount);
          }
        }
      } catch {}
    };

    void sendHeartbeat(isFirstJoinRef.current);
    isFirstJoinRef.current = false;

    const hbTimer = setInterval(() => void sendHeartbeat(false), 8000);
    const onPageHide = () => {
      try {
        navigator.sendBeacon?.(
          "/api/radio/listener/leave",
          new Blob([JSON.stringify({ listenerId: listenerIdRef.current })], {
            type: "application/json",
          })
        );
      } catch {}
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("beforeunload", onPageHide);

    return () => {
      clearInterval(hbTimer);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("beforeunload", onPageHide);
      fetch("/api/radio/listener/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listenerId: listenerIdRef.current }),
      }).catch(() => {});
    };
  }, [isRadioPlaying, selectedChannel.isLiveDirectUrl, activeSessionId, user]);

  // Nettoyage complet lors du démontage du composant
  useEffect(() => {
    return () => {
      if (hlsInstanceRef.current) {
        try {
          hlsInstanceRef.current.destroy();
        } catch {}
        hlsInstanceRef.current = null;
      }
      if (listenerWebRtcClientRef.current) {
        listenerWebRtcClientRef.current.disconnect();
        listenerWebRtcClientRef.current = null;
      }
      if (hostWebRtcManagerRef.current) {
        hostWebRtcManagerRef.current.stop();
        hostWebRtcManagerRef.current = null;
      }
      if (duplexHostCallRef.current) {
        duplexHostCallRef.current.close();
        duplexHostCallRef.current = null;
      }
      if (duplexGuestClientRef.current) {
        void duplexGuestClientRef.current.hangup();
        duplexGuestClientRef.current = null;
      }
      if (listenerDuplexStreamRef.current) {
        listenerDuplexStreamRef.current.getTracks().forEach((t) => t.stop());
        listenerDuplexStreamRef.current = null;
      }
      if (listenerDuplexVuFrameRef.current) {
        cancelAnimationFrame(listenerDuplexVuFrameRef.current);
      }
      if (listenerDuplexAudioCtxRef.current) {
        listenerDuplexAudioCtxRef.current.close().catch(() => {});
      }
      if (listenerDuplexHostAudioRef.current) {
        listenerDuplexHostAudioRef.current.pause();
        listenerDuplexHostAudioRef.current.srcObject = null;
      }
      if (animatorVuAnimFrameRef.current) {
        cancelAnimationFrame(animatorVuAnimFrameRef.current);
      }
      if (radioAudioRef.current) {
        radioAudioRef.current.pause();
        radioAudioRef.current.srcObject = null;
        radioAudioRef.current.src = "";
      }
      if (privateAudioRef.current) {
        privateAudioRef.current.pause();
        privateAudioRef.current.src = "";
      }
      if (onAirVocalAudioRef.current) {
        onAirVocalAudioRef.current.pause();
        onAirVocalAudioRef.current.src = "";
      }
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.src = "";
      }
      if (remoteDuplexAudioRef.current) {
        remoteDuplexAudioRef.current.pause();
        remoteDuplexAudioRef.current.srcObject = null;
      }
      if (ingestWsRef.current) {
        try {
          ingestWsRef.current.close();
        } catch {}
        ingestWsRef.current = null;
      }
      if (animatorMicStreamRef.current) {
        animatorMicStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (animatorMediaRecorderRef.current && animatorMediaRecorderRef.current.state !== "inactive") {
        animatorMediaRecorderRef.current.stop();
      }
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close();
      }
      if (signalingSseRef.current) {
        signalingSseRef.current.close();
      }
      if (signalingPollIntervalRef.current) {
        clearInterval(signalingPollIntervalRef.current);
      }
      if (guestAnimFrameRef.current) {
        cancelAnimationFrame(guestAnimFrameRef.current);
      }
      if (audioMixerContextRef.current) {
        audioMixerContextRef.current.close().catch(() => {});
      }
      if (keepaliveOscRef.current) {
        try {
          keepaliveOscRef.current.stop();
        } catch {}
        keepaliveOscRef.current = null;
      }
      animatorAnalyserRef.current = null;
      broadcastMixStreamRef.current = null;
      guestAudioSourceNodeRef.current = null;
      guestGainNodeRef.current = null;
      remoteGuestStreamRef.current = null;
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Lecture automatique de l'audio à l'antenne si un vocal est diffusé par l'animateur
  useEffect(() => {
    if (activeOnAirAudio?.audioData) {
      try {
        if (!onAirVocalAudioRef.current) {
          onAirVocalAudioRef.current = new Audio();
        }
        onAirVocalAudioRef.current.src = activeOnAirAudio.audioData;
        onAirVocalAudioRef.current.volume = isMuted ? 0 : volume;
        if (isRadioPlaying) {
          onAirVocalAudioRef.current.play().catch(() => {});
        }
      } catch {}
    } else {
      if (onAirVocalAudioRef.current) {
        onAirVocalAudioRef.current.pause();
      }
    }
  }, [activeOnAirAudio, isRadioPlaying, isMuted, volume]);

  // =========================================================================
  // 2. CONTRÔLE DU LECTEUR AUDIO RADIO (HLS + REPLI MP3 + ZÉRO FAKE STREAM)
  // =========================================================================
  const destroyHlsPlayer = () => {
    if (hlsInstanceRef.current) {
      try {
        hlsInstanceRef.current.destroy();
      } catch {}
      hlsInstanceRef.current = null;
    }
  };

  const disconnectListenerWebRtc = () => {
    if (listenerWebRtcClientRef.current) {
      listenerWebRtcClientRef.current.disconnect();
      listenerWebRtcClientRef.current = null;
    }
  };

  useEffect(() => {
    const audio = radioAudioRef.current;
    if (!audio) return;

    const onPlaying = () => {
      if (audio.src === SILENT_WAV_DATA_URI) return;
      setIsRadioPlaying(true);
      setIsRadioBuffering(false);
      setNeedsAudioUnlock(false);
      setRadioConnectionState("CONNECTED");
      reconnectAttemptsRef.current = 0;
    };
    const onWaiting = () => {
      if (audio.src === SILENT_WAV_DATA_URI) return;
      setIsRadioBuffering(true);
    };
    const onError = () => {
      if (audio.srcObject || audio.src === SILENT_WAV_DATA_URI || !audio.getAttribute("src")) return;
      setIsRadioBuffering(false);
      const currentChannel = selectedChannelRef.current;
      if (
        reconnectAttemptsRef.current < 4 &&
        (liveSessionStatusRef.current === "LIVE" || !currentChannel.isLiveDirectUrl)
      ) {
        const attempt = reconnectAttemptsRef.current + 1;
        reconnectAttemptsRef.current = attempt;
        setRadioConnectionState("RECONNECTING");
        const delay = Math.min(8000, 1000 * Math.pow(2, attempt - 1));
        setTimeout(() => {
          if (
            radioAudioRef.current &&
            !radioAudioRef.current.srcObject &&
            radioAudioRef.current.getAttribute("src")
          ) {
            const lid = encodeURIComponent(listenerIdRef.current);
            radioAudioRef.current.src = currentChannel.isLiveDirectUrl
              ? `/api/radio/stream?lid=${lid}&t=${Date.now()}`
              : currentChannel.url;
            radioAudioRef.current.play().catch((playErr: any) => {
              if (playErr?.name === "NotAllowedError") {
                setNeedsAudioUnlock(true);
              }
            });
          }
        }, delay);
      } else {
        setIsRadioPlaying(false);
        setRadioConnectionState("DISCONNECTED");
        showToast("Flux audio indisponible ou antenne arrêtée.", "error");
      }
    };

    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("error", onError);
    return () => {
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("error", onError);
    };
  }, []);

  const attachHttpOrHlsFallback = useCallback(async (audio: HTMLAudioElement, channel: StreamChannel) => {
    audio.srcObject = null;
    if (channel.isLiveDirectUrl) {
      const lid = encodeURIComponent(listenerIdRef.current);
      const hlsUrl = `/api/radio/hls/live.m3u8?lid=${lid}`;
      const progressiveUrl = `/api/radio/stream?lid=${lid}&t=${Date.now()}`;

      let hlsReady = Boolean(telemetryRef.current?.hlsPlaylistReady);
      if (!hlsReady) {
        try {
          const checkRes = await fetch("/api/live/session", { cache: "no-store" });
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            hlsReady = Boolean(checkData?.telemetry?.hlsPlaylistReady);
          }
        } catch {}
      }

      if (hlsReady && Hls.isSupported()) {
        setRadioTransportMode("hls");
        const hls = new Hls({
          lowLatencyMode: true,
          liveSyncDurationCount: 2,
          liveMaxLatencyDurationCount: 6,
          maxBufferLength: 12,
          enableWorker: true,
        });
        let hlsNetworkErrors = 0;
        hlsInstanceRef.current = hls;
        hls.loadSource(hlsUrl);
        hls.attachMedia(audio);
        hls.on(Hls.Events.MANIFEST_PARSED, () => {
          audio.play().catch((playErr: any) => {
            if (playErr?.name === "NotAllowedError") {
              setNeedsAudioUnlock(true);
            }
          });
        });
        hls.on(Hls.Events.ERROR, (_evt, data) => {
          if (data.fatal) {
            if (data.type === Hls.ErrorTypes.NETWORK_ERROR && hlsNetworkErrors < 2) {
              hlsNetworkErrors += 1;
              hls.startLoad();
            } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
              hls.recoverMediaError();
            } else {
              destroyHlsPlayer();
              setRadioTransportMode("progressive");
              audio.src = progressiveUrl;
              audio.play().catch((playErr: any) => {
                if (playErr?.name === "NotAllowedError") {
                  setNeedsAudioUnlock(true);
                }
              });
            }
          }
        });
        return;
      } else if (hlsReady && audio.canPlayType("application/vnd.apple.mpegurl")) {
        setRadioTransportMode("hls");
        audio.src = hlsUrl;
        try {
          await audio.play();
        } catch (playErr: any) {
          if (playErr?.name === "NotAllowedError") {
            setNeedsAudioUnlock(true);
          }
          throw playErr;
        }
        return;
      } else {
        setRadioTransportMode("progressive");
        audio.src = progressiveUrl;
        try {
          await audio.play();
        } catch (playErr: any) {
          if (playErr?.name === "NotAllowedError") {
            setNeedsAudioUnlock(true);
          }
          throw playErr;
        }
        return;
      }
    }

    setRadioTransportMode("progressive");
    audio.src = channel.url;
    try {
      await audio.play();
    } catch (playErr: any) {
      if (playErr?.name === "NotAllowedError") {
        setNeedsAudioUnlock(true);
      }
      throw playErr;
    }
  }, []);

  const attachAudioStreamSource = useCallback(
    async (channel: StreamChannel) => {
      const audio = radioAudioRef.current;
      if (!audio) {
        throw new Error("Lecteur audio non initialisé.");
      }

      destroyHlsPlayer();
      disconnectListenerWebRtc();
      audio.volume = isMuted ? 0 : volume;
      audio.muted = isMuted;
      setNeedsAudioUnlock(false);

      // Canal direct BMT26 : priorité à la liaison directe WebRTC via Firestore, avec bascule automatique HLS/MP3 si besoin
      const targetSessionId = firestoreStudio?.sessionId || activeSessionId;
      const shouldTryWebRtc =
        channel.isLiveDirectUrl &&
        Boolean(firestoreStudio?.isLive) &&
        Boolean(targetSessionId);

      if (shouldTryWebRtc && targetSessionId) {
        const connectedViaWebRtc = await new Promise<boolean>((resolve) => {
          let settled = false;
          const timeoutId = setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve(false);
            }
          }, 3500);

          const client = new FirestoreListenerWebRtcClient(
            DEFAULT_STUDIO_ID,
            targetSessionId,
            async (remoteStream) => {
              if (settled) return;
              clearTimeout(timeoutId);
              settled = true;
              try {
                audio.removeAttribute("src");
                audio.srcObject = remoteStream;
                audio.muted = isMuted;
                audio.volume = isMuted ? 0 : volume;
                setRadioTransportMode("webrtc");
                await audio.play();
                resolve(true);
              } catch (playErr: any) {
                if (playErr?.name === "NotAllowedError") {
                  setNeedsAudioUnlock(true);
                }
                resolve(false);
              }
            },
            (state) => {
              if (state === "reconnecting") {
                setRadioConnectionState("RECONNECTING");
              } else if (state === "connected") {
                setRadioConnectionState("CONNECTED");
              } else if (state === "failed") {
                if (!settled) {
                  clearTimeout(timeoutId);
                  settled = true;
                  resolve(false);
                } else if (liveSessionStatusRef.current === "LIVE") {
                  // Bascule automatique transparente vers HLS/MP3 si la liaison WebRTC tombe en plein direct
                  disconnectListenerWebRtc();
                  setRadioConnectionState("RECONNECTING");
                  void attachHttpOrHlsFallback(audio, channel).catch(() => {});
                }
              }
            }
          );
          listenerWebRtcClientRef.current = client;
          void client.connect();
        });

        if (connectedViaWebRtc) {
          return;
        }
        disconnectListenerWebRtc();
      }

      await attachHttpOrHlsFallback(audio, channel);
    },
    [isMuted, volume, firestoreStudio?.isLive, firestoreStudio?.sessionId, activeSessionId, attachHttpOrHlsFallback]
  );

  const handleManualAudioUnlock = () => {
    const audio = radioAudioRef.current;
    if (!audio) return;
    audio.muted = isMuted;
    audio.volume = isMuted ? 0 : volume;
    audio
      .play()
      .then(() => {
        setNeedsAudioUnlock(false);
        setIsRadioPlaying(true);
        setIsRadioBuffering(false);
        setRadioConnectionState("CONNECTED");
        showToast("🔊 Son du direct activé !");
      })
      .catch(() => {
        void attachAudioStreamSource(selectedChannel).catch(() => {});
      });
  };

  const handleToggleRadioPlay = async () => {
    if (isRadioPlaying) {
      destroyHlsPlayer();
      disconnectListenerWebRtc();
      if (radioAudioRef.current) {
        radioAudioRef.current.pause();
        radioAudioRef.current.srcObject = null;
        radioAudioRef.current.removeAttribute("src");
      }
      setNeedsAudioUnlock(false);
      setRadioTransportMode(null);
      setIsRadioPlaying(false);
      setRadioConnectionState("DISCONNECTED");
      void fetch("/api/radio/listener/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ listenerId: listenerIdRef.current }),
      }).catch(() => {});
      return;
    }

    const studioIsOpen = Boolean(firestoreStudio?.isLive || telemetry?.streamAvailable || liveSessionStatus === "LIVE");
    if (selectedChannel.isLiveDirectUrl && !studioIsOpen) {
      showToast(
        "Le Studio BMT26 est actuellement hors antenne. Consultez les Podcasts & Replays ou sélectionnez un autre canal.",
        "info"
      );
      return;
    }

    // Vérification du quota radio de 1h30
    if (!radioUsage.isUnlimited && radioUsage.remainingRadioSeconds <= 0) {
      showToast("Votre limite d'écoute radio de 1h30 est atteinte pour ce cycle de 21h.", "error");
      setSubscriptionModalOpen(true);
      return;
    }

    // Débloquer immédiatement l'élément <audio> dans le geste tactile mobile (Android Chrome / iOS Safari)
    if (radioAudioRef.current) {
      try {
        radioAudioRef.current.srcObject = null;
        radioAudioRef.current.muted = true;
        radioAudioRef.current.src = SILENT_WAV_DATA_URI;
        void radioAudioRef.current.play().catch(() => {});
      } catch {}
    }

    try {
      setIsRadioBuffering(true);
      setNeedsAudioUnlock(false);
      setRadioConnectionState("CONNECTING");
      isFirstJoinRef.current = true;
      await attachAudioStreamSource(selectedChannel);
      setIsRadioPlaying(true);
      setIsRadioBuffering(false);
      setRadioConnectionState("CONNECTED");
      showToast(`Connexion établie : ${selectedChannel.name}`);
    } catch (err: any) {
      setIsRadioBuffering(false);
      if (err?.name === "NotAllowedError") {
        setNeedsAudioUnlock(true);
        setIsRadioPlaying(false);
        setRadioConnectionState("DISCONNECTED");
        showToast("Appuyez sur « Activer le son du direct » pour débloquer la lecture audio sur votre téléphone.", "info");
      } else {
        setIsRadioPlaying(false);
        setRadioConnectionState("DISCONNECTED");
        showToast("Flux en cours d'initialisation ou réseau instable. Réessayez dans 2s.", "info");
      }
    }
  };

  const handleSwitchChannel = async (channel: StreamChannel) => {
    setSelectedChannel(channel);
    destroyHlsPlayer();
    disconnectListenerWebRtc();
    if (radioAudioRef.current) {
      radioAudioRef.current.pause();
      radioAudioRef.current.srcObject = null;
      if (isRadioPlaying) {
        if (channel.isLiveDirectUrl && !firestoreStudio?.isLive && !telemetry?.streamAvailable && liveSessionStatus !== "LIVE") {
          setIsRadioPlaying(false);
          setRadioConnectionState("DISCONNECTED");
          setRadioTransportMode(null);
          showToast("Le direct studio BMT26 est hors antenne.", "info");
          return;
        }
        try {
          setIsRadioBuffering(true);
          await attachAudioStreamSource(channel);
          setIsRadioBuffering(false);
          showToast(`Basculement sur : ${channel.name}`);
        } catch {
          setIsRadioPlaying(false);
          setIsRadioBuffering(false);
        }
      }
    }
  };

  const handleRadioVolumeChange = (nextVol: number) => {
    setVolume(nextVol);
    const muted = nextVol === 0;
    setIsMuted(muted);
    if (radioAudioRef.current) {
      radioAudioRef.current.volume = nextVol;
      radioAudioRef.current.muted = muted;
    }
    if (onAirVocalAudioRef.current) {
      onAirVocalAudioRef.current.volume = nextVol;
    }
  };

  const handleToggleRadioMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    if (radioAudioRef.current) {
      radioAudioRef.current.muted = nextMuted;
      radioAudioRef.current.volume = nextMuted ? 0 : volume;
    }
    if (onAirVocalAudioRef.current) {
      onAirVocalAudioRef.current.volume = nextMuted ? 0 : volume;
    }
  };

  // =========================================================================
  // 3. CAPTURE MICROPHONE ANIMATEUR, VU-MÈTRE & DIFFUSION WEBRTC + WEBSOCKET
  // =========================================================================
  const openIngestWebSocket = useCallback(
    async (sessionId: string): Promise<boolean> => {
      if (ingestWsRef.current) {
        try {
          ingestWsRef.current.close();
        } catch {}
        ingestWsRef.current = null;
      }
      let token = getInMemoryFirebaseIdToken() || getInMemoryAdminToken() || "";
      if (auth.currentUser) {
        try {
          token = await auth.currentUser.getIdToken();
        } catch {}
      }
      const wsUrl = getBackendWsUrl(
        `/ws/radio-ingest?sessionId=${encodeURIComponent(sessionId)}&token=${encodeURIComponent(token)}`
      );

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const finish = (ok: boolean) => {
          if (!settled) {
            settled = true;
            resolve(ok);
          }
        };
        const timer = setTimeout(() => finish(false), 2500);

        try {
          const ws = new WebSocket(wsUrl);
          ws.binaryType = "arraybuffer";
          ingestWsRef.current = ws;

          ws.onopen = () => {
            clearTimeout(timer);
            try {
              ws.send(JSON.stringify({ type: "mic_state", micActive: computeRealMicActive() }));
            } catch {}
            finish(true);
          };

          ws.onmessage = (ev) => {
            try {
              const msg = JSON.parse(String(ev.data || "{}"));
              if (msg?.type === "ack" && typeof msg.bytes === "number") {
                wsBytesAckedRef.current += msg.bytes;
                setIsAudioTransmitting(true);
              }
              if (msg?.telemetry) {
                setTelemetry(msg.telemetry);
                if (msg.telemetry.bytesReceived > 0) {
                  wsBytesAckedRef.current = Math.max(wsBytesAckedRef.current, msg.telemetry.bytesReceived);
                }
              }
            } catch {}
          };

          ws.onerror = () => {
            clearTimeout(timer);
            finish(false);
          };

          ws.onclose = () => {
            clearTimeout(timer);
            if (ingestWsRef.current === ws) {
              ingestWsRef.current = null;
            }
            finish(false);
            if (liveSessionStatusRef.current === "LIVE") {
              setTimeout(() => {
                if (liveSessionStatusRef.current === "LIVE" && !ingestWsRef.current) {
                  void openIngestWebSocket(sessionId);
                }
              }, 2000);
            }
          };
        } catch {
          clearTimeout(timer);
          ingestWsRef.current = null;
          finish(false);
        }
      });
    },
    [computeRealMicActive]
  );

  useEffect(() => {
    onlineRecoveryRef.current = () => {
      if (liveSessionStatusRef.current === "LIVE" && activeSessionId && !ingestWsRef.current) {
        void openIngestWebSocket(activeSessionId);
      }
      if (
        isRadioPlaying &&
        selectedChannel &&
        (radioAudioRef.current?.paused || radioAudioRef.current?.error || radioConnectionState === "RECONNECTING")
      ) {
        void attachAudioStreamSource(selectedChannel).catch(() => {});
      }
    };
  }, [
    activeSessionId,
    isRadioPlaying,
    selectedChannel,
    radioConnectionState,
    openIngestWebSocket,
    attachAudioStreamSource,
  ]);

  const startAnimatorVuMeter = useCallback((ctx: AudioContext, micSource: MediaStreamAudioSourceNode) => {
    if (animatorVuAnimFrameRef.current) {
      cancelAnimationFrame(animatorVuAnimFrameRef.current);
      animatorVuAnimFrameRef.current = null;
    }
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    animatorAnalyserRef.current = analyser;
    micSource.connect(analyser);

    const dataArr = new Uint8Array(analyser.frequencyBinCount);
    const updateMeter = () => {
      if (!animatorAnalyserRef.current) return;
      const stream = animatorMicStreamRef.current;
      const micEnabled = Boolean(
        stream && stream.active && stream.getAudioTracks().some((t) => t.readyState === "live" && t.enabled)
      );
      if (!micEnabled) {
        setAnimatorMicLevel(0);
      } else {
        animatorAnalyserRef.current.getByteFrequencyData(dataArr);
        let sum = 0;
        for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
        const avg = sum / dataArr.length;
        setAnimatorMicLevel(Math.min(100, Math.round((avg / 96) * 100)));
      }
      animatorVuAnimFrameRef.current = requestAnimationFrame(updateMeter);
    };
    updateMeter();
  }, []);

  const unlockMixerAudioContextSync = useCallback(() => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      let ctx = audioMixerContextRef.current;
      if (!ctx || ctx.state === "closed") {
        ctx = new AudioCtx();
        audioMixerContextRef.current = ctx;
      }
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
    } catch {}
  }, []);

  const acquireAnimatorMicStream = useCallback(async (): Promise<MediaStream> => {
    const estDansUneIframe = typeof window !== "undefined" && window.self !== window.top;
    if (typeof window !== "undefined" && !window.isSecureContext) {
      throw new Error(
        "Connexion HTTPS requise pour accéder au microphone sur ordinateur et mobile Android/iOS."
      );
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Ce navigateur ne prend pas en charge l'accès au microphone.");
    }

    let stream = animatorMicStreamRef.current;
    if (!stream || !stream.active || !stream.getAudioTracks().some((t) => t.readyState === "live")) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === "OverconstrainedError" ||
          constraintErr?.name === "ConstraintNotSatisfiedError" ||
          constraintErr?.name === "NotFoundError"
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }
      animatorMicStreamRef.current = stream;
    }

    const audioTracks = stream.getAudioTracks();
    if (!audioTracks.length) {
      throw new Error("Aucune piste audio n'a été obtenue.");
    }

    setMicPermissionState("granted");
    setMicErrorDetail(null);

    audioTracks.forEach((track) => {
      track.enabled = true;
      track.onended = () => {
        animatorMicStreamRef.current = null;
        if (animatorVuAnimFrameRef.current) {
          cancelAnimationFrame(animatorVuAnimFrameRef.current);
          animatorVuAnimFrameRef.current = null;
        }
        animatorAnalyserRef.current = null;
        if (animatorMicGainRef.current && audioMixerContextRef.current) {
          try {
            animatorMicGainRef.current.gain.setValueAtTime(0, audioMixerContextRef.current.currentTime);
          } catch {}
        }
        setIsMicOn(false);
        setIsTestingMic(false);
        setAnimatorMicLevel(0);
        if (isFirebaseStaff && liveSessionStatusRef.current === "LIVE") {
          void upsertRadioStudioState(DEFAULT_STUDIO_ID, { micActive: false }).catch(() => {});
        }
        if (liveSessionStatusRef.current === "LIVE" && estDansUneIframe) {
          showToast("Microphone arrêté.", "info");
        }
      };
    });

    return stream;
  }, [isFirebaseStaff]);

  const attachMicStreamToMixer = useCallback(
    async (stream: MediaStream) => {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      let ctx = audioMixerContextRef.current;
      if (!ctx || ctx.state === "closed") {
        ctx = new AudioCtx();
        audioMixerContextRef.current = ctx;
      }
      if (ctx.state === "suspended") {
        await ctx.resume();
      }

      const dest = audioMixerDestinationRef.current || ctx.createMediaStreamDestination();
      audioMixerDestinationRef.current = dest;

      if (!keepaliveOscRef.current) {
        const osc = ctx.createOscillator();
        const silentGain = ctx.createGain();
        osc.frequency.value = 1;
        silentGain.gain.value = 0.00001;
        osc.connect(silentGain);
        silentGain.connect(dest);
        osc.start();
        keepaliveOscRef.current = osc;
      }

      try {
        animatorAudioSourceNodeRef.current?.disconnect();
      } catch {}
      const micSource = ctx.createMediaStreamSource(stream);
      animatorAudioSourceNodeRef.current = micSource;

      const micGain = animatorMicGainRef.current || ctx.createGain();
      micGain.gain.setValueAtTime(1, ctx.currentTime);
      animatorMicGainRef.current = micGain;
      micSource.connect(micGain);
      try {
        micGain.disconnect(dest);
      } catch {}
      micGain.connect(dest);

      startAnimatorVuMeter(ctx, micSource);

      if (remoteGuestStreamRef.current && isDuplexOnAir && guestGainNodeRef.current) {
        try {
          guestGainNodeRef.current.connect(dest);
        } catch {}
      }

      broadcastMixStreamRef.current = dest.stream;
      return dest.stream;
    },
    [isDuplexOnAir, startAnimatorVuMeter]
  );

  const handleMicAccessError = useCallback((err: any) => {
    const estDansUneIframe = typeof window !== "undefined" && window.self !== window.top;
    animatorMicStreamRef.current = null;
    setIsMicOn(false);
    setIsTestingMic(false);
    setAnimatorMicLevel(0);

    if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
      setMicPermissionState("denied");
      const detail: MicErrorDetail = estDansUneIframe
        ? {
            title: "Accès microphone refusé ou bloqué par la prévisualisation",
            message:
              "Le navigateur a bloqué l'accès au microphone ou la fenêtre intégrée (iframe) n'a pas encore l'autorisation.",
            steps: [
              "1. Cliquez sur « Ouvrir dans un nouvel onglet » ci-dessous pour quitter l'iframe de prévisualisation.",
              "2. Dans le nouvel onglet, cliquez sur l'icône cadenas 🔒 à gauche de l'adresse et activez « Microphone : Autoriser ».",
              "3. Sur Android Chrome, autorisez aussi Chrome à utiliser le microphone dans Paramètres Android > Applications > Chrome > Autorisations.",
            ],
            canOpenNewTab: true,
          }
        : {
            title: "Autorisation microphone refusée par le navigateur",
            message:
              "Vous ou votre navigateur avez refusé l'accès au microphone. Aucune émission ne peut démarrer sans autorisation audio.",
            steps: [
              "1. Touchez l'icône cadenas 🔒 (ou réglages) dans la barre d'adresse en haut de votre navigateur.",
              "2. Activez « Microphone : Autoriser » pour ce site.",
              "3. Sur Android, vérifiez que Chrome a l'autorisation Microphone dans les Paramètres du téléphone, puis cliquez sur « Réessayer le micro ».",
            ],
            canOpenNewTab: false,
          };
      setMicErrorDetail(detail);
      showToast("⚠️ " + detail.title + " — suivez les instructions dans le panneau Micro.", "error");
    } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
      setMicErrorDetail({
        title: "Aucun microphone détecté",
        message: "Aucun périphérique d'entrée audio n'a été trouvé sur cet appareil.",
        steps: [
          "1. Branchez un micro USB, un casque filaire ou vérifiez le micro intégré de votre téléphone.",
          "2. Rechargez la page puis cliquez sur « Autoriser et tester le microphone ».",
        ],
        canOpenNewTab: estDansUneIframe,
      });
      showToast("🎙️ Aucun microphone n'a été détecté sur cet appareil.", "error");
    } else if (err?.name === "NotReadableError" || err?.name === "TrackStartError") {
      setMicErrorDetail({
        title: "Microphone occupé par une autre application",
        message: "Le système ou une autre application (appel WhatsApp, enregistreur, autre onglet) verrouille le micro.",
        steps: [
          "1. Fermez tout appel audio/vidéo ou enregistreur en arrière-plan.",
          "2. Cliquez ensuite sur « Réessayer le micro ».",
        ],
        canOpenNewTab: false,
      });
      showToast("⚠️ Le microphone est actuellement utilisé par une autre application ou occupé par le système.", "error");
    } else {
      setMicErrorDetail({
        title: "Impossible d'activer le microphone",
        message: err?.message || "Erreur technique lors de la capture audio.",
        steps: [
          "1. Vérifiez que l'adresse commence bien par https://.",
          "2. Autorisez l'accès au microphone dans le navigateur et réessayez.",
        ],
        canOpenNewTab: estDansUneIframe,
      });
      showToast("❌ Impossible d'activer le microphone : " + (err?.message || "Erreur inconnue."), "error");
    }
  }, []);

  const startMicTransmission = async (sessionId: string): Promise<boolean> => {
    try {
      wsBytesAckedRef.current = 0;
      ingestSendChainRef.current = Promise.resolve();

      const stream = await acquireAnimatorMicStream();
      let broadcastStream: MediaStream = stream;
      try {
        broadcastStream = await attachMicStreamToMixer(stream);
      } catch {
        broadcastStream = stream;
        broadcastMixStreamRef.current = stream;
      }

      if (isFirebaseStaff) {
        if (hostWebRtcManagerRef.current) {
          hostWebRtcManagerRef.current.replaceStream(broadcastStream);
        } else {
          const manager = new FirestoreHostBroadcastManager(
            DEFAULT_STUDIO_ID,
            sessionId,
            broadcastStream,
            (webrtcCount) => {
              webRtcPeersCountRef.current = webrtcCount;
              setLiveListenersCount((prev) => Math.max(prev, webrtcCount));
              void upsertRadioStudioState(DEFAULT_STUDIO_ID, {
                listenerCount: webrtcCount,
              }).catch(() => {});
            }
          );
          hostWebRtcManagerRef.current = manager;
          void manager.start();
        }
      }

      // Attendre l'ouverture WebSocket avant MediaRecorder.start(500) pour garantir l'ordre exact de l'en-tête EBML
      await openIngestWebSocket(sessionId);

      let mimeType = "audio/webm; codecs=opus";
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : MediaRecorder.isTypeSupported("audio/ogg; codecs=opus")
          ? "audio/ogg; codecs=opus"
          : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      }

      if (animatorMediaRecorderRef.current && animatorMediaRecorderRef.current.state !== "inactive") {
        try {
          animatorMediaRecorderRef.current.stop();
        } catch {}
      }

      const mediaRecorder = mimeType
        ? new MediaRecorder(broadcastStream, { mimeType, audioBitsPerSecond: 96000 })
        : new MediaRecorder(broadcastStream);
      animatorMediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event: BlobEvent) => {
        if (!event.data || event.data.size === 0) return;
        const blob = event.data;
        ingestSendChainRef.current = ingestSendChainRef.current.then(async () => {
          try {
            const ws = ingestWsRef.current;
            if (ws && ws.readyState === WebSocket.OPEN) {
              const arrayBuf = await blob.arrayBuffer();
              ws.send(arrayBuf);
              setIsAudioTransmitting(true);
              return;
            }

            const base64Data = await new Promise<string>((resB64) => {
              const reader = new FileReader();
              reader.onloadend = () => resB64((reader.result as string)?.split(",")[1] || "");
              reader.onerror = () => resB64("");
              reader.readAsDataURL(blob);
            });
            if (base64Data) {
              const resp = await fetch("/api/live/stream/chunk", {
                method: "POST",
                headers: getAuthHeaders(),
                body: JSON.stringify({
                  chunkBase64: base64Data,
                  sessionId,
                }),
              });
              if (resp.ok) {
                wsBytesAckedRef.current += blob.size;
                setIsAudioTransmitting(true);
              }
            }
          } catch {}
        });
      };

      mediaRecorder.start(500);
      const micReal = syncRealMicState(sessionId);
      await fetch("/api/live/host/state", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ micActive: micReal }),
      }).catch(() => {});
      return micReal;
    } catch (err: any) {
      console.error("Erreur microphone animateur BMT26 :", err);
      handleMicAccessError(err);
      setIsAudioTransmitting(false);
      return false;
    }
  };

  const stopAnimatorHardwareMicOnly = () => {
    if (animatorVuAnimFrameRef.current) {
      cancelAnimationFrame(animatorVuAnimFrameRef.current);
      animatorVuAnimFrameRef.current = null;
    }
    animatorAnalyserRef.current = null;
    try {
      animatorAudioSourceNodeRef.current?.disconnect();
    } catch {}
    animatorAudioSourceNodeRef.current = null;
    if (animatorMicGainRef.current && audioMixerContextRef.current) {
      try {
        animatorMicGainRef.current.gain.setValueAtTime(0, audioMixerContextRef.current.currentTime);
      } catch {}
    }
    if (animatorMicStreamRef.current) {
      animatorMicStreamRef.current.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
      animatorMicStreamRef.current = null;
    }
    setIsMicOn(false);
    setIsTestingMic(false);
    setAnimatorMicLevel(0);
  };

  const handleTestAnimatorMic = async () => {
    unlockMixerAudioContextSync();
    setMicErrorDetail(null);
    try {
      const stream = await acquireAnimatorMicStream();
      await attachMicStreamToMixer(stream);
      const realActive = computeRealMicActive();
      setIsMicOn(realActive);
      setIsTestingMic(realActive);
      if (realActive) {
        showToast("✓ Microphone autorisé et actif ! Parlez pour vérifier le vu-mètre avant de lancer le direct.");
      }
    } catch (err: any) {
      handleMicAccessError(err);
    }
  };

  const handleStopMicTest = () => {
    stopAnimatorHardwareMicOnly();
    setIsTestingMic(false);
    showToast("Test microphone arrêté.", "info");
  };

  const stopMicTransmission = async () => {
    stopAnimatorHardwareMicOnly();
    animatorMicGainRef.current = null;

    if (animatorMediaRecorderRef.current && animatorMediaRecorderRef.current.state !== "inactive") {
      try {
        animatorMediaRecorderRef.current.stop();
      } catch {}
      animatorMediaRecorderRef.current = null;
    }

    // Laisser le dernier chunk audio être expédié avant de fermer WebSocket
    await Promise.race([
      ingestSendChainRef.current.catch(() => {}),
      new Promise((r) => setTimeout(r, 400)),
    ]);

    if (keepaliveOscRef.current) {
      try {
        keepaliveOscRef.current.stop();
      } catch {}
      keepaliveOscRef.current = null;
    }
    if (hostWebRtcManagerRef.current) {
      hostWebRtcManagerRef.current.stop();
      hostWebRtcManagerRef.current = null;
    }
    webRtcPeersCountRef.current = 0;
    broadcastMixStreamRef.current = null;
    guestAudioSourceNodeRef.current = null;
    guestGainNodeRef.current = null;
    remoteGuestStreamRef.current = null;

    if (ingestWsRef.current) {
      try {
        ingestWsRef.current.close();
      } catch {}
      ingestWsRef.current = null;
    }
    setIsAudioTransmitting(false);
  };

  // Couper réellement le microphone (arrêt matériel MediaStreamTrack) ou le réactiver en plein direct
  const handleToggleMicMute = async () => {
    if (liveSessionStatus !== "LIVE") {
      showToast("L'antenne n'est pas ouverte. Utilisez « Autoriser et tester le microphone » ou démarrez l'émission.", "info");
      return;
    }

    const currentlyLive = computeRealMicActive();
    if (currentlyLive) {
      // Arrêt réel du microphone matériel tout en conservant le flux studio / duplex / enregistrement actif
      stopAnimatorHardwareMicOnly();
      if (isFirebaseStaff) {
        void upsertRadioStudioState(DEFAULT_STUDIO_ID, { micActive: false }).catch(() => {});
      }
      if (ingestWsRef.current && ingestWsRef.current.readyState === WebSocket.OPEN) {
        try {
          ingestWsRef.current.send(JSON.stringify({ type: "mic_state", micActive: false }));
        } catch {}
      }
      void fetch("/api/live/host/state", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ micActive: false }),
      }).catch(() => {});
      showToast("Microphone arrêté et libéré (Micro fermé / coupé)", "info");
    } else {
      // Ré-acquisition matérielle propre du microphone et reconnexion au mixeur studio
      unlockMixerAudioContextSync();
      try {
        const stream = await acquireAnimatorMicStream();
        await attachMicStreamToMixer(stream);
        const verifiedState = syncRealMicState(activeSessionId);
        if (ingestWsRef.current && ingestWsRef.current.readyState === WebSocket.OPEN) {
          try {
            ingestWsRef.current.send(JSON.stringify({ type: "mic_state", micActive: verifiedState }));
          } catch {}
        }
        void fetch("/api/live/host/state", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ micActive: verifiedState }),
        }).catch(() => {});
        showToast("Microphone activé et ouvert à l'antenne", "success");
      } catch (err: any) {
        handleMicAccessError(err);
      }
    }
  };

  // Démarrer ou Arrêter l'émission en direct (Animateur)
  const handleToggleLiveActive = async () => {
    if (liveSessionStatus === "LIVE") {
      try {
        if (duplexHostCallRef.current) {
          await duplexHostCallRef.current.hangup();
          duplexHostCallRef.current = null;
          setActiveFirestoreDuplexId(null);
          setActiveFirestoreDuplexStatus(null);
          setIsFirestoreDuplexHostMuted(false);
        }
        if (peerConnectionRef.current) {
          peerConnectionRef.current.close();
          peerConnectionRef.current = null;
        }
        if (isRadioPlaying && selectedChannel.isLiveDirectUrl) {
          destroyHlsPlayer();
          disconnectListenerWebRtc();
          radioAudioRef.current?.pause();
          setIsRadioPlaying(false);
          setRadioConnectionState("DISCONNECTED");
        }

        await stopMicTransmission();

        if (isFirebaseStaff) {
          await upsertRadioStudioState(DEFAULT_STUDIO_ID, {
            status: "OFFLINE",
            isLive: false,
            studioConnected: false,
            antennaActive: false,
            micActive: false,
            sessionId: null,
            listenerCount: 0,
            title: "STUDIO RADIO EN PAUSE",
          }).catch(() => {});
        }

        const res = await fetch("/api/live/session/stop", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            sessionId: activeSessionId,
            autoPublish: autoPublishPodcast,
          }),
        });

        setLiveSessionStatus("OFFLINE");
        setSessionTitle("STUDIO RADIO EN PAUSE");

        if (res.ok) {
          const data = await res.json();
          if (data.recordingVerified && data.recording) {
            setLastRecordedShow(data.recording);
            showToast(
              `✓ Direct arrêté. Émission enregistrée et vérifiée (${data.recording.durationSeconds}s) !`
            );
          } else {
            setLastRecordedShow(null);
            showToast(
              data.recordingError
                ? `Direct arrêté (${data.recordingError})`
                : "Direct arrêté. Le studio est maintenant hors antenne.",
              "info"
            );
          }
          await fetchLiveStatusAndQueue();
        } else {
          showToast("Erreur lors de la fermeture de la session sur le serveur.", "error");
        }
      } catch {
        await stopMicTransmission();
        setLiveSessionStatus("OFFLINE");
        showToast("Direct arrêté localement.", "info");
      }
    } else {
      if (!userIsStaff) {
        showToast("Action refusée : Seuls les animateurs et administrateurs autorisés peuvent lancer l'antenne.", "error");
        return;
      }

      // Débloquer AudioContext de façon synchrone dans le clic utilisateur (crucial sur Android/iOS)
      unlockMixerAudioContextSync();
      setMicErrorDetail(null);
      setIsTestingMic(false);
      setLastRecordedShow(null);
      setLiveSessionStatus("STARTING");
      showToast("Autorisation microphone et vérification du signal audio...", "info");

      try {
        // 1. Vérifier et acquérir le microphone AVANT de créer une session serveur ou Firestore
        try {
          const preStream = await acquireAnimatorMicStream();
          await attachMicStreamToMixer(preStream);
        } catch (micErr: any) {
          handleMicAccessError(micErr);
          setLiveSessionStatus("OFFLINE");
          return;
        }

        const chosenTitle = showTitleInput.trim() || "STUDIO ANTENNE EN DIRECT — BMT26";
        const hostName = user?.displayName || user?.email?.split("@")[0] || "Animateur BMT26";

        const res = await fetch("/api/live/session/start", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            title: chosenTitle,
            hostName,
            hostUserId: user?.uid || "admin",
            autoPublish: autoPublishPodcast,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setLiveSessionStatus("ERROR");
          showToast(errData.error || "Échec du démarrage de l'émission sur le serveur.", "error");
          return;
        }

        const data = await res.json();
        const sessionId = data.session?.id || `session-${Date.now()}`;
        setActiveSessionId(sessionId);

        const micStarted = await startMicTransmission(sessionId);
        if (!micStarted) {
          await stopMicTransmission();
          await fetch("/api/live/session/stop", {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({ sessionId }),
          });
          setLiveSessionStatus("ERROR");
          return;
        }

        // Vérifier le flux audio réel avant d'activer officiellement l'antenne EN DIRECT
        let audioFlowVerified = false;
        const verifyDeadline = Date.now() + 4500;
        while (Date.now() < verifyDeadline) {
          const mixActive = Boolean(
            broadcastMixStreamRef.current?.active &&
              broadcastMixStreamRef.current.getAudioTracks().some((t) => t.readyState === "live")
          );
          if (wsBytesAckedRef.current > 0 && mixActive) {
            audioFlowVerified = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 250));
        }

        if (!audioFlowVerified) {
          // Vérification finale via /api/live/session
          try {
            const checkRes = await fetch("/api/live/session");
            if (checkRes.ok) {
              const checkData = await checkRes.json();
              if (checkData?.telemetry?.bytesReceived > 0 && computeRealMicActive()) {
                audioFlowVerified = true;
              }
            }
          } catch {}
        }

        if (!audioFlowVerified) {
          await stopMicTransmission();
          await fetch("/api/live/session/stop", {
            method: "POST",
            headers: getAuthHeaders(),
            body: JSON.stringify({ sessionId }),
          });
          setLiveSessionStatus("ERROR");
          showToast(
            "⚠️ Flux audio non confirmé par le serveur. Vérifiez votre connexion et l'autorisation microphone.",
            "error"
          );
          return;
        }

        const startedMs = data.session?.started_at || Date.now();
        if (isFirebaseStaff) {
          await upsertRadioStudioState(DEFAULT_STUDIO_ID, {
            sessionId,
            status: "LIVE",
            isLive: true,
            studioConnected: true,
            antennaActive: true,
            micActive: computeRealMicActive(),
            title: chosenTitle,
            hostName,
            hostUid: user?.uid || "admin",
            antennaPhone: antennaPhoneInput.trim() || savedAntennaPhone || null,
            antennaWhatsapp: antennaWhatsappInput.trim() || savedAntennaWhatsapp || null,
            startedAt: new Date(startedMs).toISOString(),
            listenerCount: liveListenersCount,
          }).catch(() => {});
        }

        setLiveSessionStatus("LIVE");
        setSessionTitle(chosenTitle);
        setHostDisplayName(hostName);
        setLiveStartedAt(startedMs);
        showToast("🔴 Flux vérifié ! Studio connecté et antenne active EN DIRECT.");
      } catch (err: any) {
        await stopMicTransmission();
        setLiveSessionStatus("ERROR");
        showToast("Erreur technique lors du lancement de l'antenne : " + err.message, "error");
      }
    }
  };

  // =========================================================================
  // 4. ENREGISTREMENT VOCAL RÉEL DE L'AUDITEUR & TRANSMISSION À LA RÉGIE
  // =========================================================================
  const startRecordingVocal = async () => {
    const estDansUneIframe = typeof window !== "undefined" && window.self !== window.top;
    setAuditorMicError(null);
    try {
      if (typeof window !== "undefined" && !window.isSecureContext) {
        throw new Error("Connexion HTTPS requise pour enregistrer depuis votre microphone.");
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Votre navigateur ne prend pas en charge l'enregistrement microphone.");
      }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      auditorAudioChunksRef.current = [];

      let mimeType = "audio/webm";
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported("audio/ogg")
          ? "audio/ogg"
          : MediaRecorder.isTypeSupported("audio/mp4")
          ? "audio/mp4"
          : "";
      }

      const mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      auditorMediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          auditorAudioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(auditorAudioChunksRef.current, { type: mimeType || "audio/webm" });
        setRecordedAudioBlob(audioBlob);
        const url = URL.createObjectURL(audioBlob);
        setRecordedAudioUrl(url);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingDuration(0);

      recordingTimerRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setAuditorMicError({
          title: "Accès microphone refusé",
          message: estDansUneIframe
            ? "La prévisualisation intégrée bloque le microphone. Ouvrez VEENEM dans un nouvel onglet, ou autorisez le micro via l'icône 🔒 de votre navigateur."
            : "Autorisez le microphone via l'icône 🔒 dans la barre d'adresse (et dans les réglages Chrome sur Android), puis réessayez.",
          canOpenNewTab: estDansUneIframe,
        });
        showToast("⚠️ Microphone refusé. Suivez les instructions affichées ci-dessous.", "error");
      } else if (err?.name === "NotFoundError") {
        setAuditorMicError({
          title: "Aucun microphone détecté",
          message: "Branchez un casque/micro ou vérifiez le microphone intégré de votre téléphone.",
          canOpenNewTab: false,
        });
        showToast("🎙️ Aucun microphone détecté sur cet appareil.", "error");
      } else if (err?.name === "NotReadableError") {
        setAuditorMicError({
          title: "Microphone occupé",
          message: "Fermez l'application qui utilise actuellement votre microphone puis réessayez.",
          canOpenNewTab: false,
        });
        showToast("⚠️ Le microphone est actuellement occupé par une autre application.", "error");
      } else {
        setAuditorMicError({
          title: "Impossible d'enregistrer",
          message: err?.message || "Accès microphone indisponible.",
          canOpenNewTab: estDansUneIframe,
        });
        showToast("❌ Impossible d'enregistrer le vocal : " + (err?.message || "Accès refusé"), "error");
      }
    }
  };

  const stopRecordingVocal = () => {
    if (auditorMediaRecorderRef.current && isRecording) {
      auditorMediaRecorderRef.current.stop();
      setIsRecording(false);
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    }
  };

  const handleToggleRecordedPreview = () => {
    if (!recordedAudioUrl) return;
    if (isPlayingRecordedPreview) {
      if (previewAudioRef.current) previewAudioRef.current.pause();
      setIsPlayingRecordedPreview(false);
    } else {
      if (!previewAudioRef.current) {
        previewAudioRef.current = new Audio(recordedAudioUrl);
        previewAudioRef.current.addEventListener("ended", () => setIsPlayingRecordedPreview(false));
      } else {
        previewAudioRef.current.src = recordedAudioUrl;
      }
      previewAudioRef.current.play().catch(() => {});
      setIsPlayingRecordedPreview(true);
    }
  };

  const handleSendVocalToRegie = async () => {
    if (!recordedAudioBlob) {
      showToast("Veuillez d'abord enregistrer votre message vocal.", "error");
      return;
    }

    if (!auditorName.trim()) {
      showToast("Veuillez indiquer votre nom ou pseudonyme.", "error");
      return;
    }

    setIsSubmittingVocal(true);
    try {
      const reader = new FileReader();
      reader.readAsDataURL(recordedAudioBlob);
      reader.onloadend = async () => {
        const base64Audio = reader.result as string;
        const minutes = Math.floor(recordingDuration / 60);
        const seconds = recordingDuration % 60;
        const formattedDuration = `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;

        const payload = {
          user_id: user?.uid || "anonymous_auditor",
          user_name: auditorName.trim(),
          city: auditorCity.trim() || "Burkina Faso",
          type: "vocal",
          duration: formattedDuration,
          audio_data: base64Audio,
          audio_mime_type: recordedAudioBlob.type || "audio/webm",
          topic: auditorTopic.trim() || undefined,
        };

        const res = await fetch("/api/live/interventions", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify(payload),
        });

        if (res.ok) {
          const data = await res.json();
          setIsSubmittingVocal(false);
          setIsVocalModalOpen(false);
          setRecordedAudioBlob(null);
          setRecordedAudioUrl(null);
          setRecordingDuration(0);
          setAuditorTopic("");

          // Notification de confirmation réelle émise uniquement après le 201 OK du serveur
          showToast("✓ MESSAGE TRANSMIS À LA RÉGIE ! L'animateur pourra écouter et diffuser votre vocal à l'antenne.");
          fetchLiveStatusAndQueue();
        } else {
          setIsSubmittingVocal(false);
          showToast("Échec de l'envoi. Veuillez réessayer.", "error");
        }
      };
    } catch {
      setIsSubmittingVocal(false);
      showToast("Échec de l'envoi. Veuillez vérifier votre connexion et réessayer.", "error");
    }
  };

  // Préparation & Test Micro pour "Demander la parole à l'antenne" (WebRTC Duplex Auditeur)
  const prepareListenerDuplexMic = async (): Promise<MediaStream | null> => {
    const estDansUneIframe = typeof window !== "undefined" && window.self !== window.top;
    setAuditorMicError(null);
    try {
      if (listenerDuplexStreamRef.current && listenerDuplexStreamRef.current.active) {
        setSpeakPreviewMicReady(true);
        return listenerDuplexStreamRef.current;
      }
      if (typeof window !== "undefined" && !window.isSecureContext) {
        throw new Error("Connexion HTTPS requise pour passer à l'antenne en direct.");
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setAuditorMicError({
          title: "Navigateur incompatible",
          message: "Votre navigateur ne supporte pas le microphone WebRTC.",
          canOpenNewTab: false,
        });
        showToast("Votre navigateur ne supporte pas le microphone WebRTC.", "error");
        return null;
      }
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === "OverconstrainedError" ||
          constraintErr?.name === "ConstraintNotSatisfiedError" ||
          constraintErr?.name === "NotFoundError"
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } else {
          throw constraintErr;
        }
      }
      listenerDuplexStreamRef.current = stream;
      setSpeakPreviewMicReady(true);

      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx = listenerDuplexAudioCtxRef.current || new AudioCtx();
        listenerDuplexAudioCtxRef.current = ctx;
        if (ctx.state === "suspended") await ctx.resume();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        listenerDuplexAnalyserRef.current = analyser;
        const src = ctx.createMediaStreamSource(stream);
        src.connect(analyser);

        const buf = new Uint8Array(analyser.frequencyBinCount);
        if (listenerDuplexVuFrameRef.current) cancelAnimationFrame(listenerDuplexVuFrameRef.current);
        const tick = () => {
          if (!listenerDuplexAnalyserRef.current) return;
          listenerDuplexAnalyserRef.current.getByteFrequencyData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i];
          setListenerDuplexMicLevel(Math.min(100, Math.round((sum / buf.length / 96) * 100)));
          listenerDuplexVuFrameRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {}

      return stream;
    } catch (err: any) {
      setSpeakPreviewMicReady(false);
      const isDenied = err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError";
      setAuditorMicError({
        title: isDenied ? "Autorisation microphone refusée" : "Microphone indisponible",
        message: isDenied
          ? estDansUneIframe
            ? "La prévisualisation intégrée bloque le micro. Ouvrez VEENEM dans un nouvel onglet ou autorisez le micro via 🔒."
            : "Autorisez le microphone via l'icône 🔒 dans la barre d'adresse (et dans les réglages Chrome sur Android), puis cliquez sur « Réessayer »."
          : err?.message || "Impossible d'accéder au microphone.",
        canOpenNewTab: estDansUneIframe && isDenied,
      });
      showToast(
        isDenied
          ? "Autorisation microphone requise pour demander la parole en direct."
          : "Impossible d'accéder au microphone : " + (err?.message || "Erreur"),
        "error"
      );
      return null;
    }
  };

  // Demande d'intervention en direct (WebRTC Duplex Firestore + Libre antenne)
  const handleSendSpeakRequest = async () => {
    if (!auditorName.trim()) {
      showToast("Veuillez indiquer votre nom.", "error");
      return;
    }

    setIsStartingSpeakRequest(true);
    try {
      const micStream = await prepareListenerDuplexMic();
      if (!micStream) {
        setIsStartingSpeakRequest(false);
        return;
      }

      const targetSessionId = firestoreStudio?.sessionId || activeSessionId || DEFAULT_STUDIO_ID;
      const reqDoc = await createDuplexCallRequest({
        studioId: DEFAULT_STUDIO_ID,
        sessionId: targetSessionId,
        requesterName: auditorName.trim(),
        city: auditorCity.trim() || "Ouagadougou",
        topic: auditorTopic.trim() || "Intervention en direct à l'antenne",
      });

      setListenerDuplexRequest(reqDoc);
      setIsListenerDuplexMicMuted(false);

      if (duplexGuestClientRef.current) {
        await duplexGuestClientRef.current.hangup();
      }
      const client = new FirestoreDuplexGuestClient(
        DEFAULT_STUDIO_ID,
        reqDoc.id,
        micStream,
        (updated) => {
          setListenerDuplexRequest(updated);
          if (!updated || updated.status === "ENDED" || updated.status === "REJECTED") {
            if (updated?.status === "REJECTED") {
              showToast("Votre demande d'antenne a été refusée par la régie.", "info");
            } else if (updated?.status === "ENDED") {
              showToast("Liaison d'antenne terminée. Merci pour votre intervention !", "info");
            }
            if (listenerDuplexVuFrameRef.current) cancelAnimationFrame(listenerDuplexVuFrameRef.current);
            listenerDuplexAnalyserRef.current = null;
            setListenerDuplexMicLevel(0);
            setSpeakPreviewMicReady(false);
            if (listenerDuplexHostAudioRef.current) {
              listenerDuplexHostAudioRef.current.pause();
              listenerDuplexHostAudioRef.current.srcObject = null;
            }
            setTimeout(() => setListenerDuplexRequest(null), 2500);
          } else if (updated.status === "ON_AIR") {
            showToast("🔴 VOUS ÊTES EN DIRECT À L'ANTENNE SUR BMT26 !");
          }
        },
        (hostReturnStream) => {
          if (!listenerDuplexHostAudioRef.current) {
            listenerDuplexHostAudioRef.current = new Audio();
            listenerDuplexHostAudioRef.current.autoplay = true;
          }
          listenerDuplexHostAudioRef.current.srcObject = hostReturnStream;
          listenerDuplexHostAudioRef.current.play().catch(() => {});
        }
      );
      duplexGuestClientRef.current = client;
      client.start();

      setIsSpeakRequestModalOpen(false);
      showToast("✓ Demande envoyée ! Vous êtes dans la file WebRTC de l'animateur.");
    } catch (err: any) {
      showToast("Échec de l'envoi de la demande : " + (err?.message || "Erreur réseau"), "error");
    } finally {
      setIsStartingSpeakRequest(false);
    }
  };

  const handleHangupListenerDuplex = async () => {
    if (duplexGuestClientRef.current) {
      await duplexGuestClientRef.current.hangup();
      duplexGuestClientRef.current = null;
    }
    if (listenerDuplexStreamRef.current) {
      listenerDuplexStreamRef.current.getTracks().forEach((t) => t.stop());
      listenerDuplexStreamRef.current = null;
    }
    if (listenerDuplexVuFrameRef.current) {
      cancelAnimationFrame(listenerDuplexVuFrameRef.current);
      listenerDuplexVuFrameRef.current = null;
    }
    listenerDuplexAnalyserRef.current = null;
    setListenerDuplexMicLevel(0);
    setSpeakPreviewMicReady(false);
    setListenerDuplexRequest(null);
    showToast("Vous avez raccroché de la file d'antenne.", "info");
  };

  const handleToggleListenerDuplexMute = async () => {
    const nextMuted = !isListenerDuplexMicMuted;
    setIsListenerDuplexMicMuted(nextMuted);
    if (duplexGuestClientRef.current) {
      await duplexGuestClientRef.current.setMicMuted(nextMuted);
    }
  };

  // =========================================================================
  // 5. ACTIONS ANIMATEUR : PRÉ-ÉCOUTE, DIFFUSION, REFUS
  // =========================================================================
  const handlePrivateListen = (caller: CallerItem) => {
    if (privateListeningCallerId === caller.id) {
      if (privateAudioRef.current) {
        privateAudioRef.current.pause();
      }
      setPrivateListeningCallerId(null);
      return;
    }

    if (caller.audioData) {
      if (!privateAudioRef.current) {
        privateAudioRef.current = new Audio(caller.audioData);
      } else {
        privateAudioRef.current.src = caller.audioData;
      }
      privateAudioRef.current.addEventListener("ended", () => setPrivateListeningCallerId(null));
      privateAudioRef.current.play().catch(() => {});
      setPrivateListeningCallerId(caller.id);
      showToast(`Pré-écoute privée en cours (casque) : ${caller.name}`, "info");
    } else {
      showToast(`Intervenant ${caller.name} sans fichier audio (appel en direct).`, "info");
    }
  };

  const handleBroadcastOnAir = async (caller: CallerItem, shouldBroadcast: boolean) => {
    try {
      const res = await fetch(`/api/live/interventions/${caller.id}/broadcast`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ onAir: shouldBroadcast }),
      });

      if (!res.ok) {
        showToast("Action refusée ou média inaccessible.", "error");
        return;
      }

      const data = await res.json();
      if (data.session) {
        setActiveOnAirAudio(data.session.active_broadcast_audio || null);
      }

      setCallersQueue((prev) =>
        prev.map((c) =>
          c.id === caller.id
            ? { ...c, isLiveOnAir: shouldBroadcast, status: shouldBroadcast ? "EN DIRECT À L'ANTENNE" : "Diffusé" }
            : { ...c, isLiveOnAir: shouldBroadcast ? false : c.isLiveOnAir }
        )
      );

      if (shouldBroadcast) {
        showToast(`📢 L'intervention de ${caller.name} est maintenant EN DIRECT À L'ANTENNE !`);
      } else {
        showToast(`Diffusion à l'antenne de ${caller.name} terminée.`);
      }
    } catch {
      showToast("Erreur lors de la modification de la diffusion.", "error");
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectModalCaller) return;
    try {
      const res = await fetch(`/api/live/interventions/${rejectModalCaller.id}/reject`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ reason: rejectionReason }),
      });

      if (res.ok) {
        showToast(`Intervention de ${rejectModalCaller.name} refusée (${rejectionReason}).`, "info");
        setCallersQueue((prev) => prev.filter((c) => c.id !== rejectModalCaller.id));
      } else {
        showToast("Erreur lors du rejet sur le serveur.", "error");
      }
    } catch {
      showToast("Erreur de connexion.", "error");
    } finally {
      setRejectModalCaller(null);
    }
  };

  // =========================================================================
  // 6. INVITATION DUPLEX UNIQUE SÉCURISÉE (INVITÉ STUDIO)
  // =========================================================================
  const handleGenerateDuplexInvitation = async () => {
    setIsGeneratingInvitation(true);
    try {
      const res = await fetch("/api/live/invitations", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          guest_name: guestInviteName.trim() || undefined,
          role: "guest_expert",
          validityHours: 3,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setGeneratedInvitationUrl(data.joinUrl);
        await navigator.clipboard.writeText(data.joinUrl);
        showToast("✓ Lien d'invitation duplex unique généré et copié dans le presse-papier !");
      } else {
        showToast("Erreur lors de la création de l'invitation sur le serveur.", "error");
      }
    } catch {
      showToast("Erreur réseau lors de la génération de l'invitation.", "error");
    } finally {
      setIsGeneratingInvitation(false);
    }
  };

  // Mettre à l'antenne ou retirer de l'antenne l'invité connecté en duplex
  const handlePutGuestOnAir = async (shouldBeOnAir: boolean) => {
    if (!activeSessionId) {
      showToast("L'antenne n'est pas ouverte. Démarrez d'abord le direct.", "info");
      return;
    }

    try {
      const res = await fetch(`/api/live/duplex/${activeSessionId}/on-air`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          guestToken: duplexGuestToken,
          onAir: shouldBeOnAir,
        }),
      });

      if (!res.ok) {
        showToast("Erreur lors de la modification du statut d'antenne.", "error");
        return;
      }

      setIsDuplexOnAir(shouldBeOnAir);
      setDuplexWebRtcState(shouldBeOnAir ? "ON_AIR" : "CONNECTED");

      // Intégration ou Retrait de l'invité du mixer de diffusion radio
      if (audioMixerDestinationRef.current && guestAudioSourceNodeRef.current) {
        try {
          if (shouldBeOnAir) {
            guestAudioSourceNodeRef.current.connect(audioMixerDestinationRef.current);
          } else {
            guestAudioSourceNodeRef.current.disconnect(audioMixerDestinationRef.current);
          }
        } catch {}
      }

      showToast(
        shouldBeOnAir
          ? "🔴 INVITÉ À L'ANTENNE ! Sa voix est diffusée à tous les auditeurs."
          : "L'invité a été retiré de l'antenne et est de retour en duplex privé."
      );
    } catch {
      showToast("Erreur réseau lors du passage à l'antenne.", "error");
    }
  };

  // Génération et copie rapide d'un lien duplex sans passer par la modal
  const handleQuickCopyDuplexLink = async () => {
    setIsGeneratingInvitation(true);
    try {
      const res = await fetch("/api/live/invitations", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          guest_name: guestInviteName.trim() || undefined,
          role: "guest_expert",
          validityHours: 3,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setGeneratedInvitationUrl(data.joinUrl);
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(data.joinUrl);
        }
        showToast("✓ Lien du duplex copié dans le presse-papier ! (Valide 3h)");
      } else {
        const err = await res.json().catch(() => ({}));
        showToast(err.error || "Erreur lors de la génération du lien duplex.", "error");
      }
    } catch {
      showToast("Erreur de connexion.", "error");
    } finally {
      setIsGeneratingInvitation(false);
    }
  };

  // Déconnexion de l'invité par la régie (lien invité externe)
  const handleDisconnectDuplexGuest = async () => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (duplexGuestToken) {
      try {
        await fetch(`/api/live/invitations/${encodeURIComponent(duplexGuestToken)}/leave`, {
          method: "POST",
          headers: getAuthHeaders(),
        });
      } catch {}
    }
    setIsDuplexConnected(false);
    setIsDuplexOnAir(false);
    setDuplexWebRtcState("DISCONNECTED");
    showToast("Liaison duplex fermée.", "info");
  };

  // =========================================================================
  // 7. NUMÉRO D'ANTENNE & FILE DUPLEX WEBRTC FIRESTORE (ANIMATEUR)
  // =========================================================================
  const handleSaveAntennaPhone = async () => {
    if (!userIsStaff) {
      showToast("Seuls les animateurs/administrateurs peuvent modifier le numéro d'antenne.", "error");
      return;
    }
    setIsSavingAntennaPhone(true);
    try {
      const cleanPhone = antennaPhoneInput.trim();
      const cleanWa = antennaWhatsappInput.trim() || cleanPhone;

      const res = await fetch("/api/live/studio/config", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          antennaPhone: cleanPhone,
          antennaWhatsapp: cleanWa,
        }),
      });

      if (isFirebaseStaff) {
        await upsertRadioStudioState(DEFAULT_STUDIO_ID, {
          antennaPhone: cleanPhone || null,
          antennaWhatsapp: cleanWa || null,
        }).catch(() => {});
      }

      if (res.ok || isFirebaseStaff) {
        hasEditedAntennaPhoneRef.current = false;
        setSavedAntennaPhone(cleanPhone);
        setSavedAntennaWhatsapp(cleanWa);
        showToast("✓ Numéro d'antenne enregistré et affiché en direct aux auditeurs !");
      } else {
        showToast("Erreur lors de l'enregistrement du numéro d'antenne.", "error");
      }
    } catch {
      showToast("Erreur réseau lors de la sauvegarde du numéro d'antenne.", "error");
    } finally {
      setIsSavingAntennaPhone(false);
    }
  };

  const handleTakeFirestoreDuplex = async (
    req: RadioDuplexRequestDoc,
    initialStatus: "CONNECTED" | "ON_AIR" = "ON_AIR"
  ) => {
    if (!isFirebaseStaff) {
      showToast("Authentification staff requise pour prendre un auditeur en WebRTC.", "error");
      return;
    }
    try {
      if (duplexHostCallRef.current) {
        await duplexHostCallRef.current.hangup();
        duplexHostCallRef.current = null;
      }

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      let ctx = audioMixerContextRef.current;
      if (!ctx || ctx.state === "closed") {
        ctx = new AudioCtx();
        audioMixerContextRef.current = ctx;
      }
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      if (!audioMixerDestinationRef.current) {
        audioMixerDestinationRef.current = ctx.createMediaStreamDestination();
      }

      setActiveFirestoreDuplexId(req.id);
      setActiveFirestoreDuplexStatus("CONNECTING");
      setIsFirestoreDuplexHostMuted(Boolean(req.hostMuted));
      setDuplexGuestName(req.requesterName + (req.city ? ` (${req.city})` : ""));
      setDuplexWebRtcState("CONNECTING");

      const returnStream = broadcastMixStreamRef.current || animatorMicStreamRef.current;
      const hostCall = new FirestoreDuplexHostCall(
        DEFAULT_STUDIO_ID,
        req.id,
        returnStream,
        (guestStream) => {
          remoteGuestStreamRef.current = guestStream;
          if (!remoteDuplexAudioRef.current) {
            remoteDuplexAudioRef.current = new Audio();
            remoteDuplexAudioRef.current.autoplay = true;
          }
          remoteDuplexAudioRef.current.srcObject = guestStream;
          remoteDuplexAudioRef.current.muted = Boolean(req.hostMuted);
          remoteDuplexAudioRef.current.play().catch(() => {});

          try {
            if (guestAudioSourceNodeRef.current) {
              try {
                guestAudioSourceNodeRef.current.disconnect();
              } catch {}
            }
            if (guestGainNodeRef.current) {
              try {
                guestGainNodeRef.current.disconnect();
              } catch {}
            }
            const guestSource = ctx.createMediaStreamSource(guestStream);
            guestAudioSourceNodeRef.current = guestSource;

            const guestGain = ctx.createGain();
            guestGain.gain.setValueAtTime(req.hostMuted ? 0 : 1, ctx.currentTime);
            guestGainNodeRef.current = guestGain;
            guestSource.connect(guestGain);

            if (initialStatus === "ON_AIR" && audioMixerDestinationRef.current) {
              guestGain.connect(audioMixerDestinationRef.current);
            }

            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            guestAnalyserRef.current = analyser;
            guestGain.connect(analyser);

            const dataArr = new Uint8Array(analyser.frequencyBinCount);
            const updateGuestMeter = () => {
              if (!guestAnalyserRef.current) return;
              guestAnalyserRef.current.getByteFrequencyData(dataArr);
              let sum = 0;
              for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
              setGuestMicLevel(Math.min(100, Math.round((sum / dataArr.length / 96) * 100)));
              guestAnimFrameRef.current = requestAnimationFrame(updateGuestMeter);
            };
            updateGuestMeter();
          } catch {}

          setIsDuplexConnected(true);
          setIsDuplexOnAir(initialStatus === "ON_AIR");
          setActiveFirestoreDuplexStatus(initialStatus);
          setDuplexWebRtcState(initialStatus === "ON_AIR" ? "ON_AIR" : "CONNECTED");
          showToast(
            initialStatus === "ON_AIR"
              ? `🔴 ${req.requesterName} est maintenant EN DIRECT À L'ANTENNE !`
              : `🟢 ${req.requesterName} accepté en duplex privé régie !`
          );
        },
        () => {
          if (guestGainNodeRef.current && audioMixerDestinationRef.current) {
            try {
              guestGainNodeRef.current.disconnect(audioMixerDestinationRef.current);
            } catch {}
          }
          setActiveFirestoreDuplexId(null);
          setActiveFirestoreDuplexStatus(null);
          setIsFirestoreDuplexHostMuted(false);
          setIsDuplexConnected(false);
          setIsDuplexOnAir(false);
          setDuplexWebRtcState("IDLE");
          setGuestMicLevel(0);
        },
        {
          initialStatus,
          onStatusUpdate: (updatedReq) => {
            setActiveFirestoreDuplexStatus(updatedReq.status);
            const effectiveMuted = Boolean(updatedReq.hostMuted || updatedReq.micMuted);
            setIsGuestMicMuted(effectiveMuted);
            setIsFirestoreDuplexHostMuted(Boolean(updatedReq.hostMuted));
            if (guestGainNodeRef.current && audioMixerContextRef.current) {
              guestGainNodeRef.current.gain.setValueAtTime(
                effectiveMuted ? 0 : 1,
                audioMixerContextRef.current.currentTime
              );
            }
          },
        }
      );

      duplexHostCallRef.current = hostCall;
      await hostCall.startCall();
    } catch (err: any) {
      setActiveFirestoreDuplexId(null);
      setActiveFirestoreDuplexStatus(null);
      setDuplexWebRtcState("ERROR");
      showToast("Erreur prise d'antenne WebRTC : " + (err?.message || "Erreur"), "error");
    }
  };

  const handleToggleFirestoreDuplexOnAir = async (putOnAir: boolean) => {
    if (!duplexHostCallRef.current || !activeFirestoreDuplexId) return;
    try {
      await duplexHostCallRef.current.setOnAir(putOnAir);
      if (guestGainNodeRef.current && audioMixerDestinationRef.current) {
        try {
          if (putOnAir) {
            guestGainNodeRef.current.connect(audioMixerDestinationRef.current);
          } else {
            guestGainNodeRef.current.disconnect(audioMixerDestinationRef.current);
          }
        } catch {}
      }
      setIsDuplexOnAir(putOnAir);
      setActiveFirestoreDuplexStatus(putOnAir ? "ON_AIR" : "CONNECTED");
      setDuplexWebRtcState(putOnAir ? "ON_AIR" : "CONNECTED");
      showToast(
        putOnAir
          ? "🔴 L'intervenant est maintenant diffusé EN DIRECT À L'ANTENNE !"
          : "🟡 L'intervenant a été retiré de l'antenne (maintenu en régie privée).",
        "info"
      );
    } catch {
      showToast("Erreur lors du changement de statut d'antenne.", "error");
    }
  };

  const handleToggleFirestoreDuplexHostMute = async () => {
    if (!duplexHostCallRef.current || !activeFirestoreDuplexId) return;
    const nextMuted = !isFirestoreDuplexHostMuted;
    setIsFirestoreDuplexHostMuted(nextMuted);
    setIsGuestMicMuted(nextMuted);
    if (guestGainNodeRef.current && audioMixerContextRef.current) {
      guestGainNodeRef.current.gain.setValueAtTime(
        nextMuted ? 0 : 1,
        audioMixerContextRef.current.currentTime
      );
    }
    if (remoteDuplexAudioRef.current) {
      remoteDuplexAudioRef.current.muted = nextMuted;
    }
    try {
      await duplexHostCallRef.current.setHostMuted(nextMuted);
      showToast(
        nextMuted
          ? "Micro de l'intervenant coupé par la régie."
          : "Micro de l'intervenant réactivé.",
        "info"
      );
    } catch {
      showToast("Impossible de mettre à jour le micro de l'intervenant.", "error");
    }
  };

  const handleHangupFirestoreDuplex = async (requestId: string) => {
    try {
      if (guestGainNodeRef.current && audioMixerDestinationRef.current) {
        try {
          guestGainNodeRef.current.disconnect(audioMixerDestinationRef.current);
        } catch {}
      }
      if (guestAudioSourceNodeRef.current) {
        try {
          guestAudioSourceNodeRef.current.disconnect();
        } catch {}
        guestAudioSourceNodeRef.current = null;
      }
      guestGainNodeRef.current = null;
      if (guestAnimFrameRef.current) {
        cancelAnimationFrame(guestAnimFrameRef.current);
        guestAnimFrameRef.current = null;
      }
      guestAnalyserRef.current = null;
      setGuestMicLevel(0);
      if (remoteDuplexAudioRef.current) {
        remoteDuplexAudioRef.current.pause();
        remoteDuplexAudioRef.current.srcObject = null;
      }
      if (duplexHostCallRef.current) {
        await duplexHostCallRef.current.hangup();
        duplexHostCallRef.current = null;
      } else {
        await updateDuplexStatus(DEFAULT_STUDIO_ID, requestId, "ENDED");
      }
      setActiveFirestoreDuplexId(null);
      setActiveFirestoreDuplexStatus(null);
      setIsFirestoreDuplexHostMuted(false);
      setIsDuplexConnected(false);
      setIsDuplexOnAir(false);
      setDuplexWebRtcState("IDLE");
      showToast("Appel duplex raccroché.", "info");
    } catch {
      showToast("Erreur lors du raccrochage.", "error");
    }
  };

  const firestoreUpdatedMs = firestoreStudio?.updatedAt ? Date.parse(firestoreStudio.updatedAt) : NaN;
  const isFirestoreFresh =
    !Number.isNaN(firestoreUpdatedMs) && Date.now() - firestoreUpdatedMs <= 45000;
  const effectiveFirestoreLive = Boolean(
    firestoreStudio?.isLive &&
      (isFirestoreFresh || liveSessionStatus === "LIVE" || telemetry?.streamAvailable || telemetry?.hostConnected)
  );

  const isStudioLive = Boolean(
    effectiveFirestoreLive || liveSessionStatus === "LIVE" || telemetry?.streamAvailable
  );
  const isStudioConnected = Boolean(
    (effectiveFirestoreLive && firestoreStudio?.studioConnected) ||
      telemetry?.hostConnected ||
      (liveSessionStatus === "LIVE" && isMicOn)
  );
  const isAntennaActive = Boolean(
    (effectiveFirestoreLive && firestoreStudio?.antennaActive) ||
      telemetry?.streamAvailable ||
      (liveSessionStatus === "LIVE" && (telemetry?.streamTransmitting || isAudioTransmitting))
  );
  const effectiveShowTitle =
    effectiveFirestoreLive && firestoreStudio?.title ? firestoreStudio.title : sessionTitle;
  const effectiveHostName =
    effectiveFirestoreLive && firestoreStudio?.hostName ? firestoreStudio.hostName : hostDisplayName;
  const effectiveStartedAt =
    firestoreStudio?.isLive && firestoreStudio.startedAt
      ? Date.parse(firestoreStudio.startedAt) || liveStartedAt
      : liveStartedAt;
  const effectiveAntennaPhone = (firestoreStudio?.antennaPhone || savedAntennaPhone || "").trim();
  const effectiveAntennaWhatsapp = (
    firestoreStudio?.antennaWhatsapp ||
    savedAntennaWhatsapp ||
    effectiveAntennaPhone ||
    ""
  ).trim();
  const sanitizedWaDigits = effectiveAntennaWhatsapp.replace(/[^\d]/g, "");

  return (
    <div className="space-y-6 p-4 max-w-4xl mx-auto text-white bg-slate-950 rounded-xl shadow-2xl border border-slate-800 animate-in fade-in duration-200">
      <audio
        ref={radioAudioRef}
        playsInline
        preload="none"
        crossOrigin="anonymous"
        className="hidden"
      />

      {/* Toast Notification Banner */}
      {feedbackToast && (
        <div
          className={`px-4 py-2.5 rounded-lg border shadow-lg text-xs font-bold flex items-center justify-between animate-in fade-in slide-in-from-top-2 ${
            feedbackToast.type === "error"
              ? "bg-red-950/90 text-red-200 border-red-500"
              : feedbackToast.type === "info"
              ? "bg-sky-950/90 text-sky-200 border-sky-500"
              : "bg-emerald-950/90 text-emerald-200 border-emerald-500"
          }`}
        >
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedbackToast.message}</span>
          </div>
          <button
            onClick={() => setFeedbackToast(null)}
            className="ml-2 text-sm font-black cursor-pointer hover:opacity-80"
          >
            ✕
          </button>
        </div>
      )}

      {/* RÔLE SWITCHER / SÉLECTEUR DE VUE (PERMET DE TESTER LES 2 EXPÉRIENCES RÉELLES) */}
      <div className="flex items-center justify-between p-3 rounded-lg bg-slate-900 border border-slate-800 flex-wrap gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-slate-400 font-semibold">Mode d'accès :</span>
          <span className={`px-2 py-0.5 rounded-md font-mono font-bold ${isAnimator ? "bg-[#EF2B2D]/20 text-[#EF2B2D]" : "bg-[#009E49]/20 text-[#009E49]"}`}>
            {isAnimator ? "ANIMATEUR / RÉGIE BMT26" : "AUDITEUR (ÉCOUTE PUBLIQUE)"}
          </span>
          {userIsStaff && (
            <span className="text-[10px] text-amber-400 border border-amber-400/40 rounded px-1.5 py-0.2">
              Droits Staff Reconnus
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setRoleViewMode("auditeur")}
            className={`px-3 py-1 rounded-md font-bold transition cursor-pointer ${
              !isAnimator ? "bg-[#009E49] text-white shadow-xs" : "bg-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            📻 Vue Auditeur
          </button>

          <button
            onClick={() => {
              if (!userIsStaff) {
                showToast("Accès restreint : Seuls les membres staff peuvent accéder à la régie.", "info");
              }
              setRoleViewMode("animator");
            }}
            className={`px-3 py-1 rounded-md font-bold transition cursor-pointer ${
              isAnimator ? "bg-[#EF2B2D] text-white shadow-xs" : "bg-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            🎙️ Console Animateur
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* VUE 1 : AUDITEUR — LECTEUR RADIO + ACTIONS "NOTE VOCALE" / "DEMANDER PAROLE" */}
      {/* ========================================================================= */}
      {!isAnimator && (
        <div className="space-y-6">
          {/* En-tête Statut Antenne Auditeur */}
          <div className="p-6 rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800 text-center relative overflow-hidden">
            {/* Drapeau Tricolore */}
            <div className="absolute top-0 left-0 right-0 h-1.5 flex">
              <div className="h-full w-1/2 bg-[#EF2B2D]" />
              <div className="h-full w-1/2 bg-[#009E49]" />
            </div>

            <div className="flex items-center justify-center gap-2 mb-3 flex-wrap">
              <span
                className={`w-3 h-3 rounded-full ${
                  isAntennaActive && isStudioLive
                    ? "bg-red-500 animate-ping"
                    : liveSessionStatus === "STARTING"
                    ? "bg-amber-500 animate-pulse"
                    : "bg-slate-600"
                }`}
              />
              <span className="text-xs uppercase tracking-widest font-black text-[#FCD116]">
                {isStudioLive && isAntennaActive
                  ? "BMT26 EN DIRECT"
                  : liveSessionStatus === "STARTING"
                  ? "CONNEXION AUDIO STUDIO EN COURS..."
                  : "STUDIO BMT26 HORS ANTENNE"}
              </span>
              {isStudioLive && (
                <div className="flex items-center gap-1.5 ml-1">
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${isStudioConnected ? "bg-emerald-950/70 text-emerald-300 border-emerald-500/40" : "bg-slate-900 text-slate-400 border-slate-700"}`}>
                    {isStudioConnected ? "Studio connecté" : "Studio en attente"}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${isAntennaActive ? "bg-red-950/70 text-red-300 border-red-500/40" : "bg-slate-900 text-slate-400 border-slate-700"}`}>
                    {isAntennaActive ? "Antenne active" : "Antenne inactive"}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-600/20 text-red-300 border border-red-500/40">
                    En direct
                  </span>
                </div>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white mb-2">
              Radio BlocMonde TV 26
            </h1>

            {isStudioLive ? (
              <div className="max-w-xl mx-auto bg-slate-900/90 border border-red-500/40 rounded-xl p-3 mb-3 space-y-1">
                <div className="text-sm font-black text-white">{effectiveShowTitle}</div>
                <div className="text-xs text-slate-300 flex items-center justify-center gap-3 flex-wrap">
                  <span>Animateur : <strong className="text-[#FCD116]">{effectiveHostName}</strong></span>
                  {effectiveStartedAt && (
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(effectiveStartedAt).toLocaleString("fr-FR", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  )}
                  <span>• {liveListenersCount} auditeur{liveListenersCount > 1 ? "s" : ""} connecté{liveListenersCount > 1 ? "s" : ""}</span>
                </div>
              </div>
            ) : (
              <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto">
                Canal Fédéral Ouagadougou • Bamako • Niamey. Aucun direct studio en cours actuellement — consultez les Podcasts & Replays ci-dessous.
              </p>
            )}

            {/* Bandeau Numéro d'Antenne en direct (Téléphone & WhatsApp Studio) */}
            {effectiveAntennaPhone && (
              <div className="max-w-xl mx-auto mt-3 mb-2 p-3 rounded-xl bg-slate-900/95 border border-amber-500/40 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-left">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
                    <PhoneCall className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider font-bold text-amber-400">
                      Numéro d'antenne Studio BMT26
                    </div>
                    <div className="text-sm font-mono font-black text-white select-all">
                      {effectiveAntennaPhone}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <a
                    href={`tel:${effectiveAntennaPhone.replace(/\s+/g, "")}`}
                    className="px-3.5 py-2 rounded-lg bg-[#009E49] hover:bg-emerald-600 text-white font-black text-xs flex items-center gap-1.5 transition shadow-sm"
                  >
                    <PhoneCall className="w-3.5 h-3.5" />
                    <span>APPELER L'ANTENNE</span>
                  </a>
                  {sanitizedWaDigits && (
                    <a
                      href={`https://wa.me/${sanitizedWaDigits}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-2 rounded-lg bg-emerald-950/80 hover:bg-emerald-900 text-emerald-300 border border-emerald-500/40 font-black text-xs flex items-center gap-1.5 transition"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>CONTACTER LE STUDIO SUR WHATSAPP</span>
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Bandeau d'intervention diffusée en direct à l'antenne */}
            {activeOnAirAudio && (
              <div className="mt-4 p-3 rounded-xl bg-red-950/60 border border-red-500/50 flex items-center justify-center gap-3 animate-pulse">
                <Radio className="w-5 h-5 text-red-400" />
                <span className="text-xs font-bold text-red-200">
                  En diffusion à l'antenne : <strong>{activeOnAirAudio.name}</strong>
                </span>
              </div>
            )}

            {/* Jauge et Quota Écoute Radio (1h30 / 90min par cycle de 21h) */}
            <div className="mt-4 p-3 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 w-full max-w-md mx-auto space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 font-bold">
                  <Radio className="w-3.5 h-3.5 text-[#009E49]" />
                  <span>Quota d'écoute radio</span>
                </span>
                {radioUsage.isUnlimited ? (
                  <span className="text-[10px] bg-amber-500/10 text-amber-400 font-bold px-2 py-0.5 rounded-full border border-amber-500/20">
                    ILLIMITÉ ACTIF
                  </span>
                ) : (
                  <span className={`font-mono font-bold ${radioUsage.remainingRadioSeconds <= 300 ? "text-red-400" : "text-emerald-400"}`}>
                    {Math.floor(radioUsage.remainingRadioSeconds / 60)} min restantes / 90 min
                  </span>
                )}
              </div>

              {!radioUsage.isUnlimited && (
                <>
                  <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        radioUsage.remainingRadioSeconds <= 300
                          ? "bg-red-500"
                          : radioUsage.remainingRadioSeconds <= 1200
                          ? "bg-amber-400"
                          : "bg-[#009E49]"
                      }`}
                      style={{
                        width: `${Math.max(0, Math.min(100, (radioUsage.remainingRadioSeconds / 5400) * 100))}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500 pt-0.5">
                    <span>Cycle de 21 heures</span>
                    <button
                      type="button"
                      onClick={() => setSubscriptionModalOpen(true)}
                      className="text-[#009E49] hover:underline flex items-center gap-1 font-bold cursor-pointer"
                    >
                      <Zap className="w-3 h-3" />
                      <span>Passer en écoute illimitée</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Grand Bouton Écouter le Direct + Volume */}
            <div className="mt-4 flex flex-col items-center justify-center gap-3">
              <div className="flex items-center justify-center gap-3 flex-wrap">
                <button
                  onClick={handleToggleRadioPlay}
                  disabled={isRadioBuffering}
                  className={`px-8 py-4 rounded-2xl font-black text-sm sm:text-base flex items-center gap-3 transition-all shadow-xl cursor-pointer transform active:scale-95 disabled:opacity-70 ${
                    isRadioPlaying
                      ? "bg-red-600 hover:bg-red-700 text-white shadow-red-900/40"
                      : "bg-gradient-to-r from-[#009E49] to-emerald-600 hover:opacity-95 text-white shadow-emerald-900/40"
                  }`}
                >
                  {isRadioBuffering ? (
                    <RefreshCw className="w-6 h-6 animate-spin" />
                  ) : isRadioPlaying ? (
                    <Pause className="w-6 h-6" />
                  ) : (
                    <Play className="w-6 h-6 fill-current" />
                  )}
                  <span>
                    {isRadioBuffering
                      ? "CONNEXION AU FLUX..."
                      : isRadioPlaying
                      ? "METTRE EN PAUSE"
                      : "ÉCOUTER LE DIRECT"}
                  </span>
                </button>

                {onOpenPodcasts && (
                  <button
                    onClick={onOpenPodcasts}
                    className="px-5 py-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs sm:text-sm flex items-center gap-2 transition cursor-pointer border border-slate-700"
                  >
                    <Headphones className="w-4 h-4 text-[#FCD116]" />
                    <span>Podcasts & Replays</span>
                  </button>
                )}
              </div>

              {needsAudioUnlock && (
                <button
                  type="button"
                  onClick={handleManualAudioUnlock}
                  className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center gap-2 shadow-lg animate-pulse cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span>CLIQUEZ ICI POUR ACTIVER LE SON EN DIRECT</span>
                </button>
              )}

              {/* Contrôle du Volume réel */}
              <div className="flex items-center gap-2 bg-slate-900/90 px-4 py-2 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={handleToggleRadioMute}
                  className="text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Couper ou activer le son"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4 text-red-400" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-400" />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={isMuted ? 0 : volume}
                  onChange={(e) => handleRadioVolumeChange(Number(e.target.value))}
                  className="w-28 accent-[#009E49] cursor-pointer"
                  aria-label="Volume radio"
                />
                <span className="text-[11px] font-mono text-slate-400 w-9 text-right">
                  {Math.round((isMuted ? 0 : volume) * 100)}%
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs text-slate-400 font-mono flex-wrap justify-center">
                <span className="flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      radioConnectionState === "CONNECTED"
                        ? "bg-emerald-400 animate-pulse"
                        : radioConnectionState === "CONNECTING" || radioConnectionState === "RECONNECTING"
                        ? "bg-amber-400 animate-spin"
                        : "bg-slate-600"
                    }`}
                  />
                  <span>
                    {radioConnectionState === "CONNECTED"
                      ? radioTransportMode === "webrtc"
                        ? "Connecté (WebRTC Direct)"
                        : telemetry?.hlsPlaylistReady || radioTransportMode === "hls"
                        ? "Connecté (HLS Direct)"
                        : "Connecté au flux"
                      : radioConnectionState === "RECONNECTING"
                      ? "Reconnexion..."
                      : radioConnectionState === "CONNECTING"
                      ? "Connexion..."
                      : "Hors ligne"}
                  </span>
                </span>
                <span>• {liveListenersCount} auditeur{liveListenersCount > 1 ? "s" : ""}</span>
                <span>• {selectedChannel.frequency}</span>
              </div>
            </div>

            {/* Sélecteur de Canaux Radio */}
            <div className="mt-6 flex items-center justify-center gap-2 flex-wrap">
              {STREAM_CHANNELS.map((ch) => (
                <button
                  key={ch.id}
                  onClick={() => handleSwitchChannel(ch)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer border ${
                    selectedChannel.id === ch.id
                      ? "bg-slate-800 text-[#FCD116] border-[#FCD116]/40 font-bold"
                      : "bg-slate-900/60 text-slate-400 border-slate-800 hover:text-slate-200"
                  }`}
                >
                  {ch.name.split("—")[0].trim()}
                </button>
              ))}
            </div>
          </div>

          {/* Actions d'Interaction Auditeur */}
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-sm text-slate-200 flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-emerald-400" />
                  Prendre part à l'Émission en Direct
                </h3>
                <p className="text-xs text-slate-400">
                  Partagez votre avis ou posez votre question en direct à l'antenne.
                </p>
              </div>
            </div>

            {/* Carte d'état Appel Duplex en direct côté Auditeur */}
            {listenerDuplexRequest && (
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  listenerDuplexRequest.status === "ON_AIR"
                    ? "bg-red-950/50 border-red-500 shadow-lg shadow-red-950/40"
                    : "bg-slate-950 border-emerald-500/40"
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2.5 h-2.5 rounded-full ${
                        listenerDuplexRequest.status === "ON_AIR"
                          ? "bg-red-500 animate-ping"
                          : "bg-amber-400 animate-pulse"
                      }`}
                    />
                    <span className="text-xs font-black uppercase tracking-wide text-white">
                      {listenerDuplexRequest.status === "ON_AIR"
                        ? "🔴 VOUS ÊTES EN DIRECT À L'ANTENNE !"
                        : listenerDuplexRequest.status === "CONNECTED"
                        ? "🟢 CONNECTÉ AU STUDIO (EN ATTENTE DE MISE À L'ANTENNE)"
                        : listenerDuplexRequest.status === "CONNECTING"
                        ? "🟡 CONNEXION AU STUDIO EN COURS..."
                        : "⏳ EN FILE D'ATTENTE DU STUDIO"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleToggleListenerDuplexMute}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer border ${
                        isListenerDuplexMicMuted || listenerDuplexRequest.hostMuted
                          ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          : "bg-slate-800 text-emerald-300 border-slate-700"
                      }`}
                    >
                      {isListenerDuplexMicMuted || listenerDuplexRequest.hostMuted ? (
                        <MicOff className="w-3.5 h-3.5" />
                      ) : (
                        <Mic className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {listenerDuplexRequest.hostMuted
                          ? "Coupé par la régie"
                          : isListenerDuplexMicMuted
                          ? "Muet"
                          : "Micro actif"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={handleHangupListenerDuplex}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Raccrocher
                    </button>
                  </div>
                </div>

                {/* VU-mètre micro auditeur */}
                <div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                    <span>Signal de votre microphone (WebRTC)</span>
                    <span className="font-mono text-emerald-400">
                      {isListenerDuplexMicMuted || listenerDuplexRequest.hostMuted
                        ? "Muet"
                        : `${listenerDuplexMicLevel}%`}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all duration-75 ${
                        isListenerDuplexMicMuted || listenerDuplexRequest.hostMuted
                          ? "bg-slate-600"
                          : listenerDuplexMicLevel > 70
                          ? "bg-red-500"
                          : "bg-emerald-400"
                      }`}
                      style={{
                        width: `${
                          isListenerDuplexMicMuted || listenerDuplexRequest.hostMuted
                            ? 0
                            : Math.max(3, listenerDuplexMicLevel)
                        }%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Bouton 1 : Envoyer une note vocale */}
              <button
                onClick={() => {
                  setAuditorMicError(null);
                  setIsVocalModalOpen(true);
                }}
                className="p-5 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-amber-500/50 flex flex-col justify-between group transition-all cursor-pointer text-left"
              >
                <div>
                  <div className="w-10 h-10 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                    <Mic className="w-5 h-5 text-amber-400" />
                  </div>
                  <h4 className="font-bold text-sm text-white group-hover:text-amber-400 transition-colors">
                    Envoyer une note vocale à l'antenne
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Enregistrez votre message audio depuis votre téléphone. L'animateur l'écoutera et pourra le diffuser en direct.
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs font-bold text-amber-400">
                  <span>Enregistrer mon vocal</span>
                  <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
                </div>
              </button>

              {/* Bouton 2 : Demander la parole à l'antenne (WebRTC Direct) */}
              <button
                onClick={() => {
                  setAuditorMicError(null);
                  setIsSpeakRequestModalOpen(true);
                  void prepareListenerDuplexMic();
                }}
                className="p-5 rounded-xl bg-slate-950 hover:bg-slate-850 border border-slate-800 hover:border-emerald-500/50 flex flex-col justify-between group transition-all cursor-pointer text-left"
              >
                <div>
                  <div className="w-10 h-10 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                    <PhoneIncoming className="w-5 h-5 text-emerald-400" />
                  </div>
                  <h4 className="font-bold text-sm text-white group-hover:text-emerald-400 transition-colors">
                    Demander la parole à l'antenne
                  </h4>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Inscrivez-vous dans la file d'attente WebRTC pour intervenir en direct au micro avec l'animateur.
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs font-bold text-emerald-400">
                  <span>Demander la parole à l'antenne</span>
                  <ChevronRight className="w-4 h-4 transform group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* VUE 2 : ADMIN / ANIMATEUR — CONSOLE COMPLÈTE D'ANIMATION ET DE RÉGIE */}
      {/* ========================================================================= */}
      {isAnimator && (
        <div className="space-y-6">
          {/* 1. EN-TÊTE DU STUDIO DE DIFFUSION & TÉLÉMÉTRIE RÉELLE */}
          <div className="p-4 bg-slate-900/90 rounded-xl border border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className={`p-3 rounded-full transition-all ${
                    telemetry?.streamAvailable
                      ? "bg-red-600/20 text-red-500 animate-pulse"
                      : liveSessionStatus === "LIVE"
                      ? "bg-amber-500/20 text-amber-400"
                      : "bg-slate-800 text-slate-400"
                  }`}
                >
                  <Radio className="w-8 h-8" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-3 w-3 rounded-full ${
                        telemetry?.streamAvailable
                          ? "bg-red-500 animate-ping"
                          : liveSessionStatus === "LIVE" || liveSessionStatus === "STARTING"
                          ? "bg-amber-400 animate-pulse"
                          : "bg-slate-500"
                      }`}
                    />
                    <h2 className="text-xl font-bold tracking-wide">
                      {telemetry?.streamAvailable
                        ? "ANTENNE EN DIRECT — BMT26"
                        : liveSessionStatus === "LIVE"
                        ? "STUDIO OUVERT (EN ATTENTE DU FLUX AUDIO)"
                        : "STUDIO RADIO EN PAUSE"}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-400">
                    Canal Fédéral Ouagadougou • Bamako • Niamey • {liveListenersCount} auditeur{liveListenersCount > 1 ? "s" : ""} connecté{liveListenersCount > 1 ? "s" : ""}
                  </p>
                </div>
              </div>

              {/* Bouton de Lancement d'Émission */}
              <button
                onClick={handleToggleLiveActive}
                disabled={liveSessionStatus === "STARTING"}
                className={`px-6 py-3 rounded-lg font-bold flex items-center gap-2 transition-all shadow-lg cursor-pointer disabled:opacity-60 ${
                  liveSessionStatus === "LIVE"
                    ? "bg-red-600 hover:bg-red-700 text-white shadow-red-900/40"
                    : "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-900/40"
                }`}
              >
                {liveSessionStatus === "STARTING" ? (
                  <RefreshCw className="w-5 h-5 animate-spin" />
                ) : liveSessionStatus === "LIVE" ? (
                  <Pause className="w-5 h-5" />
                ) : (
                  <Play className="w-5 h-5" />
                )}
                <span>
                  {liveSessionStatus === "STARTING"
                    ? "OUVERTURE DU STUDIO..."
                    : liveSessionStatus === "LIVE"
                    ? "ARRÊTER LE DIRECT"
                    : "DÉMARRER L'ÉMISSION EN DIRECT"}
                </span>
              </button>
            </div>

            {/* Configuration de l'émission (avant lancement) */}
            {liveSessionStatus !== "LIVE" && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 font-semibold mb-1">Titre de l'émission à diffuser & archiver :</label>
                  <input
                    type="text"
                    value={showTitleInput}
                    onChange={(e) => setShowTitleInput(e.target.value)}
                    placeholder="Ex : Grand Journal de l'AES — Édition Spéciale"
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-hidden focus:border-[#009E49]"
                  />
                </div>
                <label className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 cursor-pointer self-end">
                  <input
                    type="checkbox"
                    checked={autoPublishPodcast}
                    onChange={(e) => setAutoPublishPodcast(e.target.checked)}
                  />
                  <span className="text-slate-300 font-medium">Publier auto en Podcast/Replay</span>
                </label>
              </div>
            )}

            {/* Indicateurs d'état techniques strictement réels */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
              <div className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${isMicOn ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-300" : "bg-slate-950 border-slate-800 text-slate-500"}`}>
                {isMicOn ? <Mic className="w-3.5 h-3.5 shrink-0" /> : <MicOff className="w-3.5 h-3.5 shrink-0" />}
                <span>{isMicOn ? "Micro activé (ouvert)" : "Micro fermé (coupé)"}</span>
              </div>
              <div className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${isStudioConnected ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-300" : "bg-slate-950 border-slate-800 text-slate-500"}`}>
                <Wifi className="w-3.5 h-3.5 shrink-0" />
                <span>{isStudioConnected ? "Studio connecté" : "Studio déconnecté"}</span>
              </div>
              <div className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${telemetry?.streamTransmitting || isAudioTransmitting ? "bg-emerald-950/50 border-emerald-500/40 text-emerald-300" : "bg-slate-950 border-slate-800 text-slate-500"}`}>
                <Signal className="w-3.5 h-3.5 shrink-0" />
                <span>{telemetry?.streamTransmitting || isAudioTransmitting ? "Flux transmis" : "Aucun flux"}</span>
              </div>
              <div className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${isAntennaActive ? "bg-red-950/60 border-red-500/50 text-red-300 font-bold" : "bg-slate-950 border-slate-800 text-slate-500"}`}>
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span>{isAntennaActive ? "Antenne active" : "Antenne inactive"}</span>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg border bg-slate-950 border-slate-800 text-slate-200 flex items-center gap-1.5 font-mono">
                <Users className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>{liveListenersCount} auditeur{liveListenersCount > 1 ? "s" : ""}</span>
              </div>
              <div className={`px-2.5 py-1.5 rounded-lg border flex items-center gap-1.5 ${telemetry?.recordingActive ? "bg-amber-950/50 border-amber-500/40 text-amber-300" : "bg-slate-950 border-slate-800 text-slate-500"}`}>
                <Disc className={`w-3.5 h-3.5 shrink-0 ${telemetry?.recordingActive ? "animate-spin" : ""}`} />
                <span>{telemetry?.recordingActive ? "Enregistrement actif" : "Enreg. inactif"}</span>
              </div>
            </div>

            {/* Numéro d'antenne modifiable (Téléphone & WhatsApp Studio) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-slate-800/80 text-xs items-end">
              <div className="sm:col-span-5">
                <label className="block text-slate-400 font-semibold mb-1">
                  Numéro d'antenne (Téléphone Studio) :
                </label>
                <input
                  type="tel"
                  value={antennaPhoneInput}
                  onChange={(e) => {
                    hasEditedAntennaPhoneRef.current = true;
                    setAntennaPhoneInput(e.target.value);
                  }}
                  placeholder="Ex : +226 70 00 00 00"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-hidden focus:border-amber-400 font-mono"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-slate-400 font-semibold mb-1">
                  WhatsApp Studio (optionnel) :
                </label>
                <input
                  type="tel"
                  value={antennaWhatsappInput}
                  onChange={(e) => {
                    hasEditedAntennaPhoneRef.current = true;
                    setAntennaWhatsappInput(e.target.value);
                  }}
                  placeholder="Identique au téléphone si vide"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white focus:outline-hidden focus:border-emerald-400 font-mono"
                />
              </div>
              <div className="sm:col-span-3">
                <button
                  type="button"
                  disabled={isSavingAntennaPhone}
                  onClick={handleSaveAntennaPhone}
                  className="w-full py-2 px-3 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                >
                  <PhoneCall className="w-3.5 h-3.5" />
                  <span>{isSavingAntennaPhone ? "Enregistrement..." : "Publier le numéro"}</span>
                </button>
              </div>
            </div>

            {/* Confirmation de l'émission enregistrée & vérifiée après arrêt */}
            {lastRecordedShow && liveSessionStatus !== "LIVE" && (
              <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Émission terminée et enregistrée sur disque : <strong>{lastRecordedShow.title}</strong> ({lastRecordedShow.durationSeconds}s, {Math.max(1, Math.round(lastRecordedShow.fileSizeBytes / 1024))} Ko).
                  </span>
                </div>
                {onOpenPodcasts && (
                  <button
                    onClick={onOpenPodcasts}
                    className="px-3 py-1.5 rounded-lg bg-[#009E49] text-white font-bold text-xs cursor-pointer shrink-0"
                  >
                    Voir dans Podcasts & Replays
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 2. CONSOLE D'ANIMATION DE L'ANIMATEUR / PRÉSENTATEUR */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Contrôle Micro Présentateur (Synchronisé 100% au vrai MediaStream + VU-mètre) */}
            <div className="p-5 bg-slate-900 rounded-xl border border-slate-800 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-center mb-3 gap-2 flex-wrap">
                  <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                    <Mic className="w-5 h-5 text-amber-400" /> Micro Animateur / Présentateur
                  </h3>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-mono ${
                      isMicOn
                        ? "bg-emerald-500/20 text-emerald-400 font-bold animate-pulse"
                        : "bg-slate-800 text-slate-500"
                    }`}
                  >
                    {isMicOn
                      ? isTestingMic && liveSessionStatus !== "LIVE"
                        ? "MICRO OUVERT (TEST)"
                        : "MICRO OUVERT — ACTIVÉ"
                      : "MICRO FERMÉ — COUPÉ"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] mb-3 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800">
                  <span className="text-slate-400">Autorisation microphone :</span>
                  <span
                    className={`font-bold ${
                      micPermissionState === "granted"
                        ? "text-emerald-400"
                        : micPermissionState === "denied"
                        ? "text-red-400"
                        : "text-amber-400"
                    }`}
                  >
                    {micPermissionState === "granted"
                      ? "Accordée ✓"
                      : micPermissionState === "denied"
                      ? "Refusée ✕"
                      : "En attente / Prompt"}
                  </span>
                </div>

                {/* Panneau persistant d'erreur d'autorisation microphone */}
                {micErrorDetail && (
                  <div className="mb-3 p-3 rounded-xl bg-red-950/70 border border-red-500/60 text-xs space-y-2">
                    <div className="flex items-start gap-2 text-red-200 font-bold">
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <span>{micErrorDetail.title}</span>
                    </div>
                    <p className="text-[11px] text-red-100/90 leading-relaxed">
                      {micErrorDetail.message}
                    </p>
                    <ul className="space-y-1 text-[11px] text-red-200/90">
                      {micErrorDetail.steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      <button
                        type="button"
                        onClick={handleTestAnimatorMic}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Réessayer le micro
                      </button>
                      {micErrorDetail.canOpenNewTab && (
                        <a
                          href={getAppPublicUrl()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px]"
                        >
                          Ouvrir dans un nouvel onglet (débloquer)
                        </a>
                      )}
                    </div>
                  </div>
                )}

                <p className="text-sm text-slate-400 mb-3">
                  Activez votre micro pour parler en direct à l'antenne. Couper le micro libère réellement le matériel sans interrompre le direct.
                </p>

                {/* VU-Mètre Audio Réel du Micro Animateur + Détection sonore */}
                <div className="mb-4 p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`font-mono flex items-center gap-1.5 ${isMicOn ? "text-emerald-400" : "text-slate-500"}`}>
                      <span className={`w-2 h-2 rounded-full ${isMicOn ? "bg-emerald-400 animate-ping" : "bg-slate-600"}`} />
                      {!isMicOn
                        ? "Micro coupé — arrêt matériel"
                        : animatorMicLevel >= 8
                        ? "Parole détectée en direct"
                        : "Signal actif (silence)"}
                    </span>
                    <span className={`font-mono font-bold ${isMicOn ? "text-emerald-400" : "text-slate-500"}`}>
                      {isMicOn ? `${animatorMicLevel}%` : "0%"}
                    </span>
                  </div>
                  <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden flex items-center p-0.5">
                    <div
                      className={`h-full rounded-full transition-all duration-75 ${
                        !isMicOn
                          ? "bg-slate-600"
                          : animatorMicLevel > 75
                          ? "bg-red-500"
                          : animatorMicLevel > 40
                          ? "bg-amber-400"
                          : "bg-emerald-400"
                      }`}
                      style={{ width: `${isMicOn ? Math.max(4, animatorMicLevel) : 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {liveSessionStatus === "LIVE" ? (
                <button
                  onClick={handleToggleMicMute}
                  className={`w-full py-3.5 rounded-lg font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    isMicOn
                      ? "bg-amber-500 hover:bg-amber-600 text-slate-950 font-black shadow-lg shadow-amber-500/20"
                      : "bg-emerald-600 hover:bg-emerald-700 text-white"
                  }`}
                >
                  {isMicOn ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  <span>{isMicOn ? "COUPER LE MICRO (ARRÊT RÉEL)" : "OUVRIR LE MICRO"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={isTestingMic ? handleStopMicTest : handleTestAnimatorMic}
                  className={`w-full py-3.5 rounded-lg font-bold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                    isTestingMic
                      ? "bg-amber-500 hover:bg-amber-600 text-slate-950 font-black"
                      : "bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/40"
                  }`}
                >
                  {isTestingMic ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  <span>
                    {isTestingMic
                      ? "ARRÊTER LE TEST MICRO"
                      : "AUTORISER ET TESTER LE MICROPHONE"}
                  </span>
                </button>
              )}
            </div>

            {/* Duplex & Invités (Liaison WebRTC) */}
            <div className="p-5 bg-slate-900 rounded-xl border border-slate-800 flex flex-col justify-between space-y-4">
              <div>
                <div className="flex justify-between items-center mb-3">
                  <h3 className="font-semibold text-slate-200 flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-sky-400" /> Duplex & Invités (Liaison WebRTC)
                  </h3>
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-mono font-bold ${
                      duplexWebRtcState === "ON_AIR"
                        ? "bg-red-500/20 text-red-400 border border-red-500/40 animate-pulse"
                        : duplexWebRtcState === "CONNECTED"
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/40"
                        : duplexWebRtcState === "CONNECTING"
                        ? "bg-amber-500/20 text-amber-400 border border-amber-500/40"
                        : duplexWebRtcState === "ERROR"
                        ? "bg-red-500/20 text-red-400"
                        : "bg-sky-500/20 text-sky-400"
                    }`}
                  >
                    {duplexWebRtcState === "ON_AIR"
                      ? "🟢 INVITÉ À L'ANTENNE"
                      : duplexWebRtcState === "CONNECTED"
                      ? "🟢 CONNECTÉ EN RÉGIE"
                      : duplexWebRtcState === "CONNECTING"
                      ? "🟡 CONNEXION"
                      : duplexWebRtcState === "ERROR"
                      ? "⚠️ ERREUR DE CONNEXION"
                      : duplexWebRtcState === "DISCONNECTED"
                      ? "🔴 INVITÉ DÉCONNECTÉ"
                      : `${firestoreDuplexQueue.length} en file`}
                  </span>
                </div>

                {/* File d'attente Duplex Auditeurs Firestore (Accepter / Prendre à l'antenne / Couper micro / Retirer / Raccrocher) */}
                {firestoreDuplexQueue.length > 0 && (
                  <div className="space-y-2 mb-3 max-h-56 overflow-y-auto pr-1">
                    {firestoreDuplexQueue.map((req) => {
                      const isActiveThis = activeFirestoreDuplexId === req.id;
                      const isOnAirThis = req.status === "ON_AIR";
                      const isConnectedStandby = req.status === "CONNECTED";
                      return (
                        <div
                          key={req.id}
                          className={`p-3 rounded-xl border text-xs flex flex-col gap-2 ${
                            isOnAirThis
                              ? "bg-red-950/40 border-red-500/60"
                              : isConnectedStandby
                              ? "bg-emerald-950/30 border-emerald-500/40"
                              : "bg-slate-950 border-slate-800"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="font-bold text-white">{req.requesterName}</span>
                              {req.city && <span className="text-slate-400 ml-1">({req.city})</span>}
                              {req.topic && (
                                <p className="text-[11px] text-slate-400 italic mt-0.5 line-clamp-1">
                                  « {req.topic} »
                                </p>
                              )}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold shrink-0 ${
                                req.status === "ON_AIR"
                                  ? "bg-red-500/20 text-red-300"
                                  : req.status === "CONNECTED"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : req.status === "CONNECTING"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-sky-500/20 text-sky-300"
                              }`}
                            >
                              {req.status === "ON_AIR"
                                ? "À L'ANTENNE"
                                : req.status === "CONNECTED"
                                ? "EN RÉGIE"
                                : req.status === "CONNECTING"
                                ? "CONNEXION..."
                                : "EN ATTENTE"}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {req.status === "WAITING" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleTakeFirestoreDuplex(req, "ON_AIR")}
                                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#009E49] hover:bg-emerald-600 text-white font-bold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer"
                                >
                                  <PhoneCall className="w-3.5 h-3.5" />
                                  <span>Prendre à l'antenne</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleTakeFirestoreDuplex(req, "CONNECTED")}
                                  className="py-1.5 px-2.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-bold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer"
                                  title="Accepter en pré-écoute régie privée avant mise à l'antenne"
                                >
                                  <Headphones className="w-3.5 h-3.5" />
                                  <span>Accepter</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateDuplexStatus(DEFAULT_STUDIO_ID, req.id, "REJECTED")}
                                  className="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  Refuser
                                </button>
                              </>
                            )}
                            {(req.status === "CONNECTING" || isActiveThis || isConnectedStandby || isOnAirThis) && (
                              <>
                                {isActiveThis && isConnectedStandby && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFirestoreDuplexOnAir(true)}
                                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#009E49] hover:bg-emerald-600 text-white font-bold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer"
                                  >
                                    <Radio className="w-3.5 h-3.5" />
                                    <span>Mettre à l'antenne</span>
                                  </button>
                                )}
                                {isActiveThis && isOnAirThis && (
                                  <button
                                    type="button"
                                    onClick={() => handleToggleFirestoreDuplexOnAir(false)}
                                    className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer"
                                  >
                                    <Pause className="w-3.5 h-3.5" />
                                    <span>Retirer de l'antenne</span>
                                  </button>
                                )}
                                {isActiveThis && (
                                  <button
                                    type="button"
                                    onClick={handleToggleFirestoreDuplexHostMute}
                                    className={`py-1.5 px-2.5 rounded-lg font-bold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer ${
                                      isFirestoreDuplexHostMuted
                                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                        : "bg-slate-800 hover:bg-slate-700 text-slate-200"
                                    }`}
                                  >
                                    {isFirestoreDuplexHostMuted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                                    <span>{isFirestoreDuplexHostMuted ? "Réactiver micro" : "Couper micro"}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleHangupFirestoreDuplex(req.id)}
                                  className="py-1.5 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Raccrocher</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Si un invité est connecté ou en cours de connexion */}
                {duplexWebRtcState !== "IDLE" && duplexWebRtcState !== "DISCONNECTED" ? (
                  <div className="space-y-3 bg-slate-950 p-4 rounded-xl border border-slate-800 mb-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Intervenant :</span>
                      <strong className="text-white font-mono">{duplexGuestName || "Invité Duplex"}</strong>
                    </div>

                    {/* VU-Mètre Invité */}
                    <div>
                      <div className="flex items-center justify-between text-[11px] mb-1">
                        <span className="text-slate-400 flex items-center gap-1">
                          <Mic className="w-3 h-3 text-sky-400" /> Signal Micro Invité (WebRTC)
                        </span>
                        <span className={`font-mono font-bold ${isGuestMicMuted ? "text-amber-400" : "text-emerald-400"}`}>
                          {isGuestMicMuted ? "Micro Coupé" : `${guestMicLevel}%`}
                        </span>
                      </div>
                      <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden flex items-center p-0.5">
                        <div
                          className={`h-full rounded-full transition-all duration-75 ${
                            isGuestMicMuted ? "bg-slate-600" : guestMicLevel > 70 ? "bg-red-500" : "bg-sky-400"
                          }`}
                          style={{ width: `${isGuestMicMuted ? 0 : Math.max(3, guestMicLevel)}%` }}
                        />
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 bg-slate-900/80 p-2 rounded border border-slate-800 flex items-center gap-2">
                      <Headphones className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      <span>
                        {activeFirestoreDuplexStatus === "CONNECTED"
                          ? "Pré-écoute régie privée active (non diffusé aux auditeurs)."
                          : "Pré-écoute régie active — intervenant mixé à l'antenne."}
                      </span>
                    </div>

                    {/* Contrôles Antenne Régie */}
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      {activeFirestoreDuplexId ? (
                        <>
                          {activeFirestoreDuplexStatus === "ON_AIR" ? (
                            <button
                              onClick={() => handleToggleFirestoreDuplexOnAir(false)}
                              className="flex-1 py-2.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <Pause className="w-4 h-4" /> RETIRER DE L'ANTENNE
                            </button>
                          ) : (
                            <button
                              onClick={() => handleToggleFirestoreDuplexOnAir(true)}
                              className="flex-1 py-2.5 px-3 rounded-lg bg-[#009E49] hover:bg-emerald-600 text-white font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                            >
                              <Radio className="w-4 h-4" /> METTRE À L'ANTENNE
                            </button>
                          )}
                          <button
                            onClick={handleToggleFirestoreDuplexHostMute}
                            className={`py-2.5 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer ${
                              isFirestoreDuplexHostMuted
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                            }`}
                          >
                            {isFirestoreDuplexHostMuted ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                            <span>{isFirestoreDuplexHostMuted ? "Réactiver micro" : "Couper micro"}</span>
                          </button>
                          <button
                            onClick={() => handleHangupFirestoreDuplex(activeFirestoreDuplexId)}
                            className="py-2.5 px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white font-black text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" /> Raccrocher
                          </button>
                        </>
                      ) : (
                        <>
                          {!isDuplexOnAir ? (
                            <button
                              onClick={() => handlePutGuestOnAir(true)}
                              className="flex-1 py-2.5 px-3 rounded-lg bg-red-600 hover:bg-red-500 text-white font-black text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-red-950/50 cursor-pointer"
                            >
                              <Radio className="w-4 h-4" /> METTRE À L'ANTENNE
                            </button>
                          ) : (
                            <button
                              onClick={() => handlePutGuestOnAir(false)}
                              className="flex-1 py-2.5 px-3 rounded-lg bg-amber-600 hover:bg-amber-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 transition shadow-lg shadow-amber-950/50 cursor-pointer"
                            >
                              <Pause className="w-4 h-4" /> RETIRER DE L'ANTENNE
                            </button>
                          )}

                          <button
                            onClick={handleDisconnectDuplexGuest}
                            className="py-2.5 px-3 rounded-lg bg-slate-800 hover:bg-red-950/50 text-slate-300 hover:text-red-300 border border-slate-700 text-xs font-semibold transition cursor-pointer"
                            title="Fermer la liaison duplex"
                          >
                            Raccrocher
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ) : firestoreDuplexQueue.length === 0 ? (
                  <p className="text-sm text-slate-400 mb-4">
                    Les auditeurs cliquant sur « Demander la parole à l'antenne » apparaissent ici en temps réel, ou générez un lien d'invitation duplex externe.
                  </p>
                ) : null}

                {generatedInvitationUrl && (
                  <div className="mb-2 p-2 bg-slate-950 rounded-lg border border-sky-500/30 text-[11px] font-mono text-sky-300 truncate">
                    {generatedInvitationUrl}
                  </div>
                )}
              </div>

              {/* Bouton obligatoire : COPIER LE LIEN DU DUPLEX */}
              <div className="space-y-2">
                <button
                  disabled={isGeneratingInvitation}
                  onClick={handleQuickCopyDuplexLink}
                  className="w-full py-3 bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-500 hover:to-sky-600 text-white font-bold rounded-lg border border-sky-400/40 flex items-center justify-center gap-2 transition-all cursor-pointer shadow-md"
                >
                  <Copy className="w-4 h-4" />
                  <span>{isGeneratingInvitation ? "GÉNÉRATION..." : "COPIER LE LIEN DU DUPLEX"}</span>
                </button>

                <button
                  onClick={() => setInvitationModalOpen(true)}
                  className="w-full py-2 bg-slate-800/80 hover:bg-slate-800 text-slate-300 hover:text-white font-medium rounded-lg border border-slate-700 text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" /> Personnaliser l'invité (nom, rôle...)
                </button>
              </div>
            </div>
          </div>

          {/* 3. REGIE DE GESTION DES APPELS AUDITEURS & NOTES VOCALES */}
          <div className="p-5 bg-slate-900 rounded-xl border border-slate-800 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <PhoneIncoming className="w-5 h-5 text-emerald-400" />
                <h3 className="font-bold text-slate-200">
                  File d'Interventions et Notes Vocales en Attente
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={fetchLiveStatusAndQueue}
                  className="p-1 rounded bg-slate-800 text-slate-400 hover:text-white"
                  title="Actualiser la file"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs bg-emerald-500/20 text-emerald-400 px-3 py-1 rounded-full font-mono">
                  {callersQueue.length} Intervention{callersQueue.length > 1 ? "s" : ""}
                </span>
              </div>
            </div>

            {/* Liste réelle des interventions */}
            <div className="space-y-3">
              {callersQueue.length === 0 ? (
                <div className="p-6 text-center text-slate-500 bg-slate-950/60 rounded-lg border border-slate-800/60 text-xs">
                  Aucun appel ni message vocal en attente. Dès qu'un auditeur enregistre un vocal ou demande la parole, il apparaîtra ici instantanément.
                </div>
              ) : (
                callersQueue.map((caller) => (
                  <div
                    key={caller.id}
                    className={`p-4 rounded-xl border flex flex-col md:flex-row justify-between items-start md:items-center gap-3 transition-all ${
                      caller.isLiveOnAir
                        ? "bg-red-950/40 border-red-500 shadow-md shadow-red-950/40"
                        : caller.type === "Vocal Audio"
                        ? "bg-slate-950 border-amber-500/30"
                        : "bg-slate-950 border-slate-800"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        {caller.isLiveOnAir && <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />}
                        <span className="font-bold text-slate-200 text-sm">{caller.name}</span>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
                          {caller.type}
                        </span>
                        {caller.type === "Vocal Audio" && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold font-mono">
                            🎤 NOTE VOCALE
                          </span>
                        )}
                        {caller.topic && (
                          <span className="text-[11px] text-slate-400 italic">
                            « {caller.topic} »
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-400 mt-1">
                        <span>
                          Statut :{" "}
                          <strong className={caller.isLiveOnAir ? "text-red-400 font-bold" : "text-amber-400"}>
                            {caller.status}
                          </strong>
                        </span>
                        <span>• Durée : {caller.duration}</span>
                      </div>
                    </div>

                    {/* Actions Animateur */}
                    <div className="flex items-center gap-2 w-full md:w-auto justify-end flex-wrap">
                      {/* Bouton de pré-écoute privée pour les messages vocaux */}
                      {caller.type === "Vocal Audio" && caller.audioData && (
                        <button
                          onClick={() => handlePrivateListen(caller)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 transition cursor-pointer border ${
                            privateListeningCallerId === caller.id
                              ? "bg-amber-500 text-slate-950 border-amber-400 font-black animate-pulse"
                              : "bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700"
                          }`}
                          title="Écouter discrètement dans votre casque avant diffusion"
                        >
                          {privateListeningCallerId === caller.id ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          <span>{privateListeningCallerId === caller.id ? "Stop Écoute" : "Écouter en privé"}</span>
                        </button>
                      )}

                      {/* Bouton de diffusion à l'antenne */}
                      <button
                        onClick={() => handleBroadcastOnAir(caller, !caller.isLiveOnAir)}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-xs ${
                          caller.isLiveOnAir
                            ? "bg-red-600 hover:bg-red-700 text-white font-black"
                            : "bg-emerald-600 hover:bg-emerald-700 text-white"
                        }`}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        <span>{caller.isLiveOnAir ? "Arrêter la diffusion" : "Diffuser à l'antenne"}</span>
                      </button>

                      {/* Bouton de refus avec motif */}
                      <button
                        onClick={() => setRejectModalCaller(caller)}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-red-400 text-xs rounded-lg transition cursor-pointer"
                        title="Refuser avec motif"
                      >
                        Refuser
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 4. ASSISTANT RÉGIE VEENEM LIVE */}
          <div className="p-4 bg-emerald-950/30 border border-emerald-800/40 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0" />
              <p className="text-xs text-emerald-200">
                <strong>Assistant Veenem Live Active :</strong> L'IA synthétise automatiquement les questions posées dans le tchat par les auditeurs et modère les interventions audios avant le passage à l'antenne.
              </p>
            </div>
          </div>

          {/* RETOUR AUDIO D'ANTENNE POUR L'ANIMATEUR (MONITOR) */}
          <div className="p-4 bg-slate-900/60 rounded-xl border border-slate-800 flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <Headphones className="w-4 h-4 text-[#FCD116]" />
              <span className="text-xs text-slate-300 font-bold">Retour Audio d'Antenne (Monitor Studio)</span>
              <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">• {selectedChannel.frequency}</span>
            </div>

            <button
              onClick={handleToggleRadioPlay}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                isRadioPlaying
                  ? "bg-amber-500 text-slate-950 font-black"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              }`}
            >
              {isRadioPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 text-emerald-400" />}
              <span>{isRadioPlaying ? "Couper le retour" : "Écouter le retour studio"}</span>
            </button>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1 : ENREGISTRER UNE NOTE VOCALE AUDITEUR */}
      {/* ========================================================================= */}
      {isVocalModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 space-y-4 shadow-2xl animate-in zoom-in-95 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <Mic className="w-5 h-5 text-amber-400" />
                Enregistrer une note vocale pour l'antenne
              </h3>
              <button
                onClick={() => {
                  if (isRecording) stopRecordingVocal();
                  setIsVocalModalOpen(false);
                }}
                className="text-slate-400 hover:text-white cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Votre Nom / Prénom <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  placeholder="Ex : Moussa K."
                  value={auditorName}
                  onChange={(e) => setAuditorName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Votre Ville / Pays</label>
                <input
                  type="text"
                  placeholder="Ex : Ouagadougou, Bobo-Dioulasso, Niamey, Bamako..."
                  value={auditorCity}
                  onChange={(e) => setAuditorCity(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-amber-400"
                />
              </div>

              {/* Console d'enregistrement */}
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-center space-y-3">
                <div className="text-2xl font-mono font-black text-amber-400">
                  {Math.floor(recordingDuration / 60)}:
                  {recordingDuration % 60 < 10 ? "0" : ""}
                  {recordingDuration % 60}
                </div>

                {isRecording && (
                  <div className="flex items-center justify-center gap-2 text-xs text-red-400 animate-pulse font-bold">
                    <span className="w-2 h-2 rounded-full bg-red-500" />
                    ENREGISTREMENT EN COURS... Parlez clairement.
                  </div>
                )}

                <div className="flex items-center justify-center gap-3">
                  {!isRecording ? (
                    <button
                      onClick={startRecordingVocal}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center gap-2 transition cursor-pointer shadow-lg shadow-amber-500/20"
                    >
                      <Mic className="w-4 h-4" />
                      <span>{recordedAudioBlob ? "Réenregistrer" : "Commencer l'enregistrement"}</span>
                    </button>
                  ) : (
                    <button
                      onClick={stopRecordingVocal}
                      className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer shadow-lg shadow-red-600/30"
                    >
                      <Square className="w-4 h-4 fill-current" />
                      <span>Arrêter l'enregistrement</span>
                    </button>
                  )}

                  {recordedAudioUrl && !isRecording && (
                    <button
                      onClick={handleToggleRecordedPreview}
                      className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs flex items-center gap-2 transition cursor-pointer"
                    >
                      {isPlayingRecordedPreview ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{isPlayingRecordedPreview ? "Pause" : "Réécouter"}</span>
                    </button>
                  )}
                </div>

                {auditorMicError && (
                  <div className="mt-3 p-3 rounded-xl bg-red-950/70 border border-red-500/60 text-left text-xs space-y-2">
                    <div className="font-bold text-red-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                      <span>{auditorMicError.title}</span>
                    </div>
                    <p className="text-[11px] text-red-100/90 leading-relaxed">{auditorMicError.message}</p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={startRecordingVocal}
                        className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Réessayer
                      </button>
                      {auditorMicError.canOpenNewTab && (
                        <a
                          href={getAppPublicUrl()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px]"
                        >
                          Ouvrir dans un nouvel onglet
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setIsVocalModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Annuler
              </button>
              <button
                disabled={!recordedAudioBlob || isRecording || isSubmittingVocal}
                onClick={handleSendVocalToRegie}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-[#009E49] hover:bg-emerald-600 text-white flex items-center gap-1.5 transition disabled:opacity-50 cursor-pointer shadow-md"
              >
                {isSubmittingVocal ? <Clock className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{isSubmittingVocal ? "Envoi..." : "Envoyer à la Régie BMT26"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 2 : DEMANDER LA PAROLE (DIRECT / LIBRE ANTENNE) */}
      {/* ========================================================================= */}
      {isSpeakRequestModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 space-y-4 shadow-2xl animate-in zoom-in-95 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <PhoneCall className="w-5 h-5 text-emerald-400" />
                Demande de prise de parole à l'antenne
              </h3>
              <button
                onClick={() => setIsSpeakRequestModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-300 mb-1">Votre Nom / Pseudo <span className="text-red-400">*</span></label>
                <input
                  type="text"
                  placeholder="Ex : Mariam S."
                  value={auditorName}
                  onChange={(e) => setAuditorName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Ville / Région</label>
                <input
                  type="text"
                  placeholder="Ex : Bobo-Dioulasso, Bamako, Ouaga, Zinder..."
                  value={auditorCity}
                  onChange={(e) => setAuditorCity(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-300 mb-1">Sujet / Question de votre intervention</label>
                <textarea
                  rows={3}
                  placeholder="Ex : Témoignage sur les récoltes, question sur les accords de l'AES, etc."
                  value={auditorTopic}
                  onChange={(e) => setAuditorTopic(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-emerald-400"
                />
              </div>

              {/* Statut & VU-mètre micro temps réel pour l'appelant */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-slate-300">
                    <Mic className={`w-3.5 h-3.5 ${speakPreviewMicReady ? "text-emerald-400" : "text-amber-400"}`} />
                    <span>{speakPreviewMicReady ? "Microphone prêt pour le direct" : "Autorisation micro requise"}</span>
                  </span>
                  <span className="font-mono font-bold text-emerald-400">
                    {speakPreviewMicReady ? `${listenerDuplexMicLevel}%` : "--"}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-75 ${listenerDuplexMicLevel > 70 ? "bg-red-500" : "bg-emerald-400"}`}
                    style={{ width: `${speakPreviewMicReady ? Math.max(3, listenerDuplexMicLevel) : 0}%` }}
                  />
                </div>
                {auditorMicError && (
                  <div className="mt-2 p-2.5 rounded-lg bg-red-950/70 border border-red-500/60 text-xs space-y-1.5">
                    <div className="font-bold text-red-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
                      <span>{auditorMicError.title}</span>
                    </div>
                    <p className="text-[11px] text-red-100/90 leading-relaxed">{auditorMicError.message}</p>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => void prepareListenerDuplexMic()}
                        className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-700 text-white font-bold text-[11px] cursor-pointer"
                      >
                        Réessayer le micro
                      </button>
                      {auditorMicError.canOpenNewTab && (
                        <a
                          href={getAppPublicUrl()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-600 text-slate-950 font-black text-[11px]"
                        >
                          Ouvrir dans un nouvel onglet
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-emerald-950/30 border border-emerald-500/20 text-emerald-300 text-[11px] leading-relaxed">
                Votre demande apparaîtra immédiatement dans le module « Duplex & Invités (Liaison WebRTC) » de l'animateur. Gardez cette page ouverte.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setIsSpeakRequestModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Annuler
              </button>
              <button
                disabled={isStartingSpeakRequest}
                onClick={handleSendSpeakRequest}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-[#009E49] hover:bg-emerald-600 text-white flex items-center gap-1.5 transition cursor-pointer shadow-md disabled:opacity-60"
              >
                {isStartingSpeakRequest ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                <span>{isStartingSpeakRequest ? "Connexion..." : "Demander la parole à l'antenne"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3 : MOTIF DE REFUS D'UNE INTERVENTION (ANIMATEUR) */}
      {/* ========================================================================= */}
      {rejectModalCaller && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 space-y-4 shadow-2xl animate-in zoom-in-95 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <XCircle className="w-5 h-5 text-red-400" />
                Refuser l'intervention : {rejectModalCaller.name}
              </h3>
              <button
                onClick={() => setRejectModalCaller(null)}
                className="text-slate-400 hover:text-white cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <label className="block text-slate-300 font-medium">Motif du refus enregistré en régie :</label>
              <select
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden"
              >
                <option value="Hors-sujet ou temps d'antenne écoulé">Hors-sujet ou temps d'antenne écoulé</option>
                <option value="Qualité audio insuffisante pour l'antenne">Qualité audio insuffisante pour l'antenne</option>
                <option value="Propos non conformes à la charte BMT26">Propos non conformes à la charte BMT26</option>
                <option value="Doublon / Sujet déjà traité aujourd'hui">Doublon / Sujet déjà traité aujourd'hui</option>
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setRejectModalCaller(null)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Annuler
              </button>
              <button
                onClick={handleConfirmReject}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition cursor-pointer shadow-md"
              >
                Confirmer le refus
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4 : CRÉATION D'INVITATION DUPLEX UNIQUE */}
      {/* ========================================================================= */}
      {invitationModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto overscroll-y-contain touch-pan-y p-6 space-y-4 shadow-2xl animate-in zoom-in-95 my-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-sky-400" />
                Invitation Sécurisée Duplex WebRTC
              </h3>
              <button
                onClick={() => setInvitationModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer font-bold"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Nom ou Titre de l'Invité (Optionnel)</label>
                <input
                  type="text"
                  placeholder="Ex : Dr. Diallo, Analyste Géopolitique"
                  value={guestInviteName}
                  onChange={(e) => setGuestInviteName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white focus:outline-hidden focus:border-sky-400"
                />
              </div>

              <p className="text-slate-400 leading-relaxed text-[11px]">
                Le lien généré sera doté d'un jeton unique valable 3 heures pour un duplex audio/vidéo direct avec l'animateur.
              </p>

              {generatedInvitationUrl && (
                <div className="p-3 bg-slate-950 rounded-xl border border-sky-500/40 space-y-2">
                  <span className="text-[10px] text-sky-400 font-bold block uppercase tracking-wider">Lien Duplex Actif :</span>
                  <div className="p-2 bg-slate-900 rounded text-[11px] font-mono text-white break-all select-all">
                    {generatedInvitationUrl}
                  </div>
                  <button
                    onClick={async () => {
                      await navigator.clipboard.writeText(generatedInvitationUrl);
                      showToast("Lien copié dans le presse-papier !");
                    }}
                    className="w-full py-2 bg-sky-600 hover:bg-sky-700 text-white font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copier à nouveau
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setInvitationModalOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                Fermer
              </button>
              <button
                disabled={isGeneratingInvitation}
                onClick={handleGenerateDuplexInvitation}
                className="px-5 py-2 rounded-lg text-xs font-bold bg-sky-600 hover:bg-sky-700 text-white flex items-center gap-1.5 transition cursor-pointer shadow-md"
              >
                {isGeneratingInvitation ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                <span>Générer le lien sécurisé</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subscription Modal for Radio Unlimited */}
      <React.Suspense fallback={null}>
        <SubscriptionModal
          isOpen={subscriptionModalOpen}
          onClose={() => setSubscriptionModalOpen(false)}
          onSubscriptionActivated={fetchRadioUsage}
        />
      </React.Suspense>
    </div>
  );
};

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  MicOff,
  Radio,
  Volume2,
  VolumeX,
  PhoneOff,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Headphones,
  Signal,
  ArrowLeft,
  Sparkles,
  RefreshCw,
  Activity,
  Users,
} from "lucide-react";

interface GuestJoinViewProps {
  onNavigateHome: () => void;
}

type WebRtcDuplexState =
  | "INITIALIZING"
  | "PERMISSION_REQUEST"
  | "TESTING_MIC"
  | "CONNECTING"
  | "CONNECTED"
  | "ON_AIR"
  | "DISCONNECTED"
  | "ERROR";

export const GuestJoinView: React.FC<GuestJoinViewProps> = ({ onNavigateHome }) => {
  // Extraction du token d'invitation depuis l'URL
  const [token, setToken] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("token") || params.get("invitation") || "";
    }
    return "";
  });

  // États de l'invitation & session live
  const [isValidating, setIsValidating] = useState<boolean>(true);
  const [invitationData, setInvitationData] = useState<any>(null);
  const [liveSessionData, setLiveSessionData] = useState<any>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Profil invité
  const [guestName, setGuestName] = useState<string>("");
  const [guestCity, setGuestCity] = useState<string>("Ouagadougou");

  // WebRTC Duplex States
  const [duplexState, setDuplexState] = useState<WebRtcDuplexState>("INITIALIZING");
  const [statusMessage, setStatusMessage] = useState<string>("Initialisation de la liaison duplex...");
  const [isOnAir, setIsOnAir] = useState<boolean>(false);
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false);
  const [micLevel, setMicLevel] = useState<number>(0);
  const [remoteAudioLevel, setRemoteAudioLevel] = useState<number>(0);
  const [iceServers, setIceServers] = useState<RTCConfiguration>({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
      { urls: "stun:stun.cloudflare.com:3478" },
    ],
  });

  // Références matérielles & WebRTC
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const sseSourceRef = useRef<EventSource | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const remoteAnalyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const signalingPollIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const guestChunkRecorderRef = useRef<MediaRecorder | null>(null);
  const isOnAirRef = useRef<boolean>(false);

  // 1. Validation du token d'invitation avec le serveur sécurisé
  const validateInvitation = useCallback(async () => {
    if (!token) {
      setValidationError("Aucun jeton d'invitation duplex fourni dans l'adresse.");
      setIsValidating(false);
      setDuplexState("ERROR");
      return;
    }

    setIsValidating(true);
    setValidationError(null);

    try {
      // Récupérer les serveurs ICE configurés
      try {
        const iceRes = await fetch("/api/live/webrtc/ice-servers");
        if (iceRes.ok) {
          const iceData = await iceRes.json();
          if (iceData.iceServers && Array.isArray(iceData.iceServers)) {
            setIceServers({ iceServers: iceData.iceServers });
          }
        }
      } catch {}

      const res = await fetch(`/api/live/invitations/${encodeURIComponent(token)}`);
      const data = await res.json();

      if (!res.ok || !data.isValid) {
        setValidationError(
          data.error || "Ce lien d'invitation duplex est invalide ou a expiré pour des raisons de sécurité de l'antenne."
        );
        setDuplexState("ERROR");
        setIsValidating(false);
        return;
      }

      setInvitationData(data.invitation || data.guestSession);
      setLiveSessionData(data.liveSession);
      if (data.invitation?.guest_name) {
        setGuestName(data.invitation.guest_name);
      }
      setDuplexState("TESTING_MIC");
      setStatusMessage("Invitation validée. Veuillez tester et autoriser votre microphone.");
    } catch (err: any) {
      setValidationError("Erreur de connexion au serveur de la Régie BMT26.");
      setDuplexState("ERROR");
    } finally {
      setIsValidating(false);
    }
  }, [token]);

  useEffect(() => {
    validateInvitation();
  }, [validateInvitation]);

  // Visualiseur audio en temps réel pour le test micro et l'antenne
  const startAudioMeter = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioContextRef.current = ctx;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyserRef.current = analyser;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateMeter = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i];
        }
        const avg = sum / dataArray.length;
        setMicLevel(Math.min(100, Math.round((avg / 128) * 100)));
        animFrameRef.current = requestAnimationFrame(updateMeter);
      };
      updateMeter();
    } catch (e) {
      // AudioContext fallback
    }
  };

  // Demande d'autorisation et capture du microphone réel
  const requestMicrophoneAccess = async () => {
    const estDansUneIframe = typeof window !== "undefined" && window.self !== window.top;
    if (estDansUneIframe) {
      console.warn(
        "Veenem/BMT26 est actuellement exécuté dans une iframe. " +
        "L'accès au microphone invité peut être restreint par les permissions du navigateur."
      );
    }

    try {
      if (typeof window !== "undefined" && !window.isSecureContext) {
        throw new Error("Connexion HTTPS requise par le navigateur pour autoriser le microphone.");
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Ce navigateur ne prend pas en charge l'accès au microphone.");
      }

      setStatusMessage("Demande d'autorisation du microphone...");
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch (constraintErr: any) {
        if (
          constraintErr?.name === "OverconstrainedError" ||
          constraintErr?.name === "ConstraintNotSatisfiedError" ||
          constraintErr?.name === "NotFoundError"
        ) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        } else {
          throw constraintErr;
        }
      }

      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) {
        throw new Error("Aucune piste audio n'a été obtenue.");
      }

      audioTracks.forEach((track) => {
        track.enabled = true;
        track.onended = () => {
          console.warn("La piste microphone invité a été arrêtée.");
          setIsMicMuted(true);
        };
      });

      localStreamRef.current = stream;
      startAudioMeter(stream);
      setStatusMessage("Microphone opérationnel. Vous pouvez maintenant rejoindre le duplex.");
      return stream;
    } catch (err: any) {
      console.error("Erreur microphone invité BMT26 :", err);
      setDuplexState("ERROR");

      if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
        setValidationError(
          estDansUneIframe
            ? "⚠️ ACCÈS MICROPHONE REFUSÉ : La prévisualisation dans une iframe peut limiter l'accès au micro. Ouvrez le lien d'invitation dans un nouvel onglet Chrome, puis autorisez le microphone."
            : "⚠️ MICROPHONE REFUSÉ : Autorisez l'accès au microphone dans les paramètres de votre navigateur pour cette page, puis réessayez."
        );
      } else if (err?.name === "NotFoundError" || err?.name === "DevicesNotFoundError") {
        setValidationError("🎙️ Aucun microphone n'a été détecté sur cet appareil.");
      } else if (err?.name === "NotReadableError" || err?.name === "TrackStartError") {
        setValidationError("⚠️ Le microphone est actuellement utilisé par une autre application.");
      } else {
        setValidationError("❌ Impossible d'activer le microphone : " + (err?.message || "Accès refusé."));
      }
      return null;
    }
  };

  // 2. Établissement de la connexion WebRTC avec la Régie
  const joinDuplex = async () => {
    if (!token) return;

    let stream = localStreamRef.current;
    if (!stream) {
      stream = await requestMicrophoneAccess();
      if (!stream) return;
    }

    setDuplexState("CONNECTING");
    setStatusMessage("🟡 CONNEXION EN COURS AVEC LA RÉGIE BMT26...");

    try {
      // Informer le serveur de l'arrivée de l'invité
      const joinRes = await fetch(`/api/live/invitations/${encodeURIComponent(token)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guest_name: guestName || "Invité Duplex",
        }),
      });

      if (!joinRes.ok) {
        throw new Error("Impossible d'enregistrer la présence invité sur le serveur.");
      }

      const joinData = await joinRes.json();
      const sessionId = joinData.liveSession?.id || liveSessionData?.id || "main_live_bmt26";

      // Initialisation de la PeerConnection WebRTC
      const pc = new RTCPeerConnection(iceServers);
      peerConnectionRef.current = pc;

      // Ajout des pistes audio du microphone invité
      stream.getAudioTracks().forEach((track) => {
        pc.addTrack(track, stream!);
      });

      // Réception de l'audio retour de la régie / animateur
      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          if (!remoteAudioRef.current) {
            remoteAudioRef.current = new Audio();
            remoteAudioRef.current.autoplay = true;
          }
          remoteAudioRef.current.srcObject = event.streams[0];
          remoteAudioRef.current.play().catch(() => {});
        }
      };

      // Gestion des candidats ICE
      pc.onicecandidate = async (event) => {
        if (event.candidate) {
          try {
            await fetch("/api/live/webrtc/signal", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sessionId,
                role: "guest",
                guestToken: token,
                signalData: {
                  type: "candidate",
                  candidate: event.candidate,
                },
              }),
            });
          } catch {}
        }
      };

      // Surveillance réelle des états WebRTC
      pc.onconnectionstatechange = () => {
        const state = pc.connectionState;
        if (state === "connected") {
          setDuplexState(isOnAir ? "ON_AIR" : "CONNECTED");
          setStatusMessage(
            isOnAir
              ? "🟢 INVITÉ À L'ANTENNE — Votre parole est diffusée en direct aux auditeurs !"
              : "🟢 INVITÉ CONNECTÉ — Liaison privée active avec l'animateur en régie."
          );
        } else if (state === "connecting") {
          setDuplexState("CONNECTING");
          setStatusMessage("🟡 NÉGOCIATION DE LIAISON SATELLITE / WEBRTC...");
        } else if (state === "disconnected") {
          setDuplexState("CONNECTING");
          setStatusMessage("🟡 RECONNEXION RÉSEAU DU DUPLEX...");
          try {
            pc.restartIce?.();
          } catch {}
        } else if (state === "closed") {
          setDuplexState("DISCONNECTED");
          setStatusMessage("🔴 INVITÉ DÉCONNECTÉ DE LA RÉGIE.");
        } else if (state === "failed") {
          setDuplexState("ERROR");
          setStatusMessage("⚠️ ERREUR DE CONNEXION WEBRTC.");
        }
      };

      // Création de l'Offer SDP initiale de l'invité vers la régie
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: false,
      });
      await pc.setLocalDescription(offer);

      // Envoi de l'Offer à la régie
      await fetch("/api/live/webrtc/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          role: "guest",
          guestToken: token,
          signalData: {
            type: "offer",
            sdp: pc.localDescription,
            guestName: guestName || "Invité Duplex",
          },
        }),
      });

      // Connexion de la signalisation en temps réel (SSE + polling de secours)
      setupSignalingListener(sessionId, pc);
    } catch (err: any) {
      setDuplexState("ERROR");
      setStatusMessage("⚠️ ERREUR DE CONNEXION : " + (err?.message || "Échec"));
    }
  };

  // Écoute de la signalisation (Answer SDP, ICE, On-Air changes de la Régie)
  const setupSignalingListener = (sessionId: string, pc: RTCPeerConnection) => {
    // 1. Connexion SSE prioritaire
    try {
      const sse = new EventSource(`/api/live/webrtc/events?sessionId=${encodeURIComponent(sessionId)}&role=guest`);
      sseSourceRef.current = sse;

      sse.onmessage = async (event) => {
        try {
          const signal = JSON.parse(event.data);
          handleIncomingSignal(signal, pc, sessionId);
        } catch {}
      };
    } catch {}

    // 2. Polling de secours régulier
    let lastSignalTime = 0;
    signalingPollIntervalRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/live/webrtc/signal/${encodeURIComponent(sessionId)}/guest?since=${lastSignalTime}`);
        if (res.ok) {
          const data = await res.json();
          if (data.signals && Array.isArray(data.signals)) {
            for (const item of data.signals) {
              lastSignalTime = Math.max(lastSignalTime, item.timestamp || 0);
              await handleIncomingSignal(item.data || item, pc, sessionId);
            }
          }
        }
      } catch {}
    }, 1200);
  };

  // Traitement d'un signal WebRTC entrant
  const handleIncomingSignal = async (signalData: any, pc: RTCPeerConnection, sessionId: string) => {
    if (!signalData) return;

    // Réception de l'Answer SDP émise par la Régie
    if (signalData.type === "answer" && signalData.sdp) {
      try {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(signalData.sdp));
        }
      } catch {}
    }

    // Réception d'un candidat ICE
    if (signalData.type === "candidate" && signalData.candidate) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(signalData.candidate));
      } catch {}
    }

    // Notification de mise à l'antenne / retrait d'antenne par la Régie
    if (signalData.type === "on-air-change" || signalData.type === "on-air") {
      const airStatus = Boolean(signalData.onAir);
      isOnAirRef.current = airStatus;
      setIsOnAir(airStatus);
      setDuplexState(airStatus ? "ON_AIR" : "CONNECTED");
      setStatusMessage(
        airStatus
          ? "🔴 VOUS ÊTES EN DIRECT À L'ANTENNE ! Votre parole est diffusée aux auditeurs."
          : "🟢 RETOUR EN DUPLEX PRIVÉ RÉGIE. Vous n'êtes plus diffusé à l'antenne."
      );

      // Si mis à l'antenne, démarrer également l'envoi de chunks audio directs de secours
      if (airStatus) {
        startGuestChunkStreaming(sessionId);
      } else {
        stopGuestChunkStreaming();
      }
    }
  };

  // Envoi de chunks audio directs lorsque mis à l'antenne (Double canal de sécurisation de diffusion)
  const startGuestChunkStreaming = (sessionId: string) => {
    if (!localStreamRef.current) return;
    try {
      let mimeType = "audio/webm; codecs=opus";
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "";
      }

      const recorder = mimeType
        ? new MediaRecorder(localStreamRef.current, { mimeType })
        : new MediaRecorder(localStreamRef.current);
      guestChunkRecorderRef.current = recorder;

      recorder.ondataavailable = async (e) => {
        if (e.data && e.data.size > 0 && isOnAirRef.current) {
          try {
            const reader = new FileReader();
            reader.onloadend = async () => {
              const b64 = (reader.result as string).split(",")[1];
              if (b64) {
                await fetch("/api/live/stream/chunk", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    chunkBase64: b64,
                    sessionId,
                    guestToken: token,
                  }),
                });
              }
            };
            reader.readAsDataURL(e.data);
          } catch {}
        }
      };
      recorder.start(1000);
    } catch {}
  };

  const stopGuestChunkStreaming = () => {
    if (guestChunkRecorderRef.current && guestChunkRecorderRef.current.state !== "inactive") {
      guestChunkRecorderRef.current.stop();
      guestChunkRecorderRef.current = null;
    }
  };

  // Couper / Réactiver le microphone sans fermer la liaison duplex
  const handleToggleMic = () => {
    if (!localStreamRef.current) return;
    const tracks = localStreamRef.current.getAudioTracks();
    const nextState = !isMicMuted;
    tracks.forEach((track) => {
      track.enabled = !nextState; // false = muted
    });
    setIsMicMuted(nextState);

    // Notifier la Régie du statut du micro
    if (peerConnectionRef.current && liveSessionData?.id) {
      fetch("/api/live/webrtc/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: liveSessionData.id,
          role: "guest",
          guestToken: token,
          signalData: {
            type: "guest-mic-change",
            isMuted: nextState,
          },
        }),
      }).catch(() => {});
    }
  };

  // Quitter proprement le duplex
  const handleLeaveDuplex = async () => {
    stopGuestChunkStreaming();

    if (signalingPollIntervalRef.current) {
      clearInterval(signalingPollIntervalRef.current);
    }
    if (sseSourceRef.current) {
      sseSourceRef.current.close();
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
    }

    try {
      await fetch(`/api/live/invitations/${encodeURIComponent(token)}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
    } catch {}

    setDuplexState("DISCONNECTED");
    setStatusMessage("🔴 Vous avez quitté le duplex studio.");
  };

  // Nettoyage au démontage
  useEffect(() => {
    return () => {
      stopGuestChunkStreaming();
      if (signalingPollIntervalRef.current) clearInterval(signalingPollIntervalRef.current);
      if (sseSourceRef.current) sseSourceRef.current.close();
      if (peerConnectionRef.current) peerConnectionRef.current.close();
      if (localStreamRef.current) localStreamRef.current.getTracks().forEach((t) => t.stop());
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (audioContextRef.current) audioContextRef.current.close().catch(() => {});
    };
  }, []);

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 w-full">
      {/* En-tête officiel Duplex BMT26 */}
      <div className="bg-gradient-to-r from-stone-900 via-stone-850 to-neutral-900 rounded-3xl p-6 md:p-8 border border-stone-800 shadow-2xl mb-6 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#EF2B2D] to-red-800 flex items-center justify-center text-white shadow-lg shadow-red-950/50">
              <Radio className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full text-xs font-black tracking-widest bg-red-600/30 text-red-400 border border-red-500/30">
                  LIAISON DUPLEX SÉCURISÉE
                </span>
                <span className="text-xs text-stone-400">BLOCMONDE TV 26</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black mt-1 text-white tracking-tight">
                Plateau Radio Live & Duplex Antenne
              </h1>
              <p className="text-sm text-stone-300 mt-0.5">
                {liveSessionData?.title || "Émission en direct — Studio BMT26"}
              </p>
            </div>
          </div>

          <button
            onClick={onNavigateHome}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 hover:text-white transition text-sm font-semibold border border-stone-700"
          >
            <ArrowLeft className="w-4 h-4" />
            Retour à l'accueil
          </button>
        </div>
      </div>

      {/* CAS 1 : En cours de validation */}
      {isValidating && (
        <div className="bg-white rounded-3xl p-10 text-center border border-stone-200 shadow-sm flex flex-col items-center justify-center min-h-[300px]">
          <RefreshCw className="w-10 h-10 text-[#EF2B2D] animate-spin mb-4" />
          <h2 className="text-xl font-bold text-stone-900">Vérification de votre invitation duplex...</h2>
          <p className="text-sm text-stone-600 mt-2 max-w-md">
            Liaison avec la régie centrale de BlocMonde TV 26 en cours.
          </p>
        </div>
      )}

      {/* CAS 2 : Erreur de validation de l'invitation */}
      {!isValidating && validationError && duplexState === "ERROR" && (
        <div className="bg-white rounded-3xl p-8 md:p-10 border border-red-200 shadow-sm text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
            <ShieldAlert className="w-9 h-9" />
          </div>
          <h2 className="text-2xl font-black text-stone-950 mb-2">Accès au Duplex Refusé ou Expiré</h2>
          <p className="text-stone-600 max-w-lg mx-auto mb-6 text-sm">
            {validationError}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {typeof window !== "undefined" && window.self !== window.top && (
              <a
                href={window.location.href}
                target="_blank"
                rel="noopener noreferrer"
                className="px-6 py-2.5 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-white font-bold text-sm transition"
              >
                Ouvrir dans un nouvel onglet (débloquer le micro)
              </a>
            )}
            <button
              onClick={validateInvitation}
              className="px-6 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-sm transition flex items-center gap-2"
            >
              <RefreshCw className="w-4 h-4" />
              Réessayer
            </button>
            <button
              onClick={onNavigateHome}
              className="px-6 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-sm transition"
            >
              Écouter l'antenne radio
            </button>
          </div>
        </div>
      )}

      {/* CAS 3 : Écran d'accueil & test du micro avant connexion */}
      {!isValidating && (duplexState === "TESTING_MIC" || duplexState === "INITIALIZING") && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-stone-200 shadow-sm">
          <div className="flex items-center gap-3 mb-6 pb-6 border-b border-stone-100">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-stone-900">Invitation confirmée par la Régie</h2>
              <p className="text-xs text-stone-500">
                Liaison prête pour : {invitationData?.guest_name || "Intervenant extérieur"}
              </p>
            </div>
          </div>

          <div className="space-y-6">
            <div>
              <label className="block text-xs font-bold text-stone-700 uppercase tracking-wider mb-1.5">
                Votre nom ou fonction pour l'antenne
              </label>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Ex : Dr. Ouedraogo — Analyste Géopolitique"
                className="w-full px-4 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#EF2B2D] text-sm"
              />
            </div>

            {/* Visualiseur de test microphone */}
            <div className="bg-stone-50 rounded-2xl p-5 border border-stone-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-bold text-stone-800 flex items-center gap-2">
                  <Mic className="w-4 h-4 text-[#EF2B2D]" />
                  Test du Microphone Réel
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                  localStreamRef.current ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"
                }`}>
                  {localStreamRef.current ? "Microphone actif" : "En attente d'autorisation"}
                </span>
              </div>

              {/* VU-Mètre / Audio visualizer */}
              <div className="w-full bg-stone-200 h-4 rounded-full overflow-hidden flex items-center p-0.5 mb-2">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    micLevel > 70
                      ? "bg-red-500"
                      : micLevel > 30
                      ? "bg-emerald-500"
                      : "bg-emerald-400"
                  }`}
                  style={{ width: `${Math.max(5, micLevel)}%` }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>Niveau sonore capté : {micLevel}%</span>
                <span>Parlez pour vérifier la jauge</span>
              </div>

              {!localStreamRef.current && (
                <button
                  onClick={requestMicrophoneAccess}
                  className="mt-4 w-full py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-sm transition flex items-center justify-center gap-2"
                >
                  <Mic className="w-4 h-4" />
                  Autoriser et tester le microphone
                </button>
              )}
            </div>

            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                Consignes du duplex en direct :
              </p>
              <p>• Portez des écouteurs pour éviter l'écho acoustique avec la régie.</p>
              <p>• Lorsque vous rejoignez, vous serez en duplex privé avec l'animateur.</p>
              <p>• La régie décide du moment précis où vous passez à l'antenne.</p>
            </div>

            <button
              onClick={joinDuplex}
              className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#EF2B2D] to-red-700 hover:from-red-600 hover:to-red-800 text-white font-black text-base shadow-xl shadow-red-950/20 transition flex items-center justify-center gap-3"
            >
              <Signal className="w-5 h-5 animate-pulse" />
              REJOINDRE LE DUPLEX EN DIRECT
            </button>
          </div>
        </div>
      )}

      {/* CAS 4 : Connecté en Duplex (Privé Régie ou À l'antenne) */}
      {(duplexState === "CONNECTING" || duplexState === "CONNECTED" || duplexState === "ON_AIR") && (
        <div className="bg-white rounded-3xl p-6 md:p-8 border border-stone-200 shadow-sm space-y-6">
          {/* BANDEAU DE STATUT D'ANTENNE MAJEUR */}
          <div
            className={`p-6 rounded-2xl border text-center transition-all ${
              isOnAir
                ? "bg-red-500/10 border-red-500 text-red-950 animate-pulse"
                : "bg-emerald-500/10 border-emerald-500 text-emerald-950"
            }`}
          >
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider mb-2 bg-white shadow-sm">
              <span className={`w-2.5 h-2.5 rounded-full ${isOnAir ? "bg-red-600 animate-ping" : "bg-emerald-600"}`} />
              {isOnAir ? "🔴 VOUS ÊTES EN DIRECT À L'ANTENNE" : "🟢 EN DUPLEX PRIVÉ AVEC LA RÉGIE"}
            </div>
            <h2 className="text-2xl font-black">
              {isOnAir
                ? "PAROLE DIFFUSÉE AUX AUDITEURS"
                : "Écoute et parole réservées à la régie studio"}
            </h2>
            <p className="text-xs text-stone-600 mt-1">
              {statusMessage}
            </p>
          </div>

          {/* Grille des flux audio */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Mon micro (Invité) */}
            <div className="bg-stone-50 rounded-2xl p-5 border border-stone-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-bold text-stone-900 flex items-center gap-2">
                  <Mic className="w-4 h-4 text-[#EF2B2D]" />
                  Mon microphone ({guestName || "Invité"})
                </span>
                <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                  isMicMuted ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
                }`}>
                  {isMicMuted ? "Microphone coupé" : "En émission"}
                </span>
              </div>

              {/* Jauge audio */}
              <div className="w-full bg-stone-200 h-3 rounded-full overflow-hidden flex items-center p-0.5 mb-3">
                <div
                  className={`h-full rounded-full transition-all duration-75 ${
                    isMicMuted ? "bg-stone-400" : micLevel > 70 ? "bg-red-500" : "bg-emerald-500"
                  }`}
                  style={{ width: `${isMicMuted ? 0 : Math.max(5, micLevel)}%` }}
                />
              </div>

              <button
                onClick={handleToggleMic}
                className={`w-full py-2.5 rounded-xl font-bold text-xs transition flex items-center justify-center gap-2 ${
                  isMicMuted
                    ? "bg-red-600 hover:bg-red-700 text-white"
                    : "bg-stone-800 hover:bg-stone-700 text-white"
                }`}
              >
                {isMicMuted ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                {isMicMuted ? "RÉACTIVER MON MICRO" : "COUPER MON MICRO"}
              </button>
            </div>

            {/* Retour Studio / Régie Animateur */}
            <div className="bg-stone-50 rounded-2xl p-5 border border-stone-200">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-bold text-stone-900 flex items-center gap-2">
                  <Headphones className="w-4 h-4 text-emerald-600" />
                  Retour Studio & Animateur
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                  Liaison WebRTC active
                </span>
              </div>

              <div className="h-10 rounded-xl bg-white border border-stone-200 flex items-center justify-center px-4 text-xs text-stone-600 gap-2 mb-3">
                <Activity className="w-4 h-4 text-emerald-500 animate-pulse" />
                <span>Audio studio reçu en temps réel</span>
              </div>

              <p className="text-[11px] text-stone-500 text-center">
                L'animateur vous entend et vous guide dans vos écouteurs.
              </p>
            </div>
          </div>

          {/* Bouton de déconnexion */}
          <div className="pt-4 border-t border-stone-100 flex items-center justify-between">
            <span className="text-xs text-stone-500">
              Jeton de session : <span className="font-mono text-stone-700">{token.substring(0, 12)}...</span>
            </span>

            <button
              onClick={handleLeaveDuplex}
              className="px-5 py-2.5 rounded-xl bg-stone-100 hover:bg-red-50 text-stone-700 hover:text-red-700 border border-stone-200 hover:border-red-200 font-bold text-xs transition flex items-center gap-2"
            >
              <PhoneOff className="w-4 h-4" />
              Quitter le duplex
            </button>
          </div>
        </div>
      )}

      {/* CAS 5 : Déconnecté */}
      {duplexState === "DISCONNECTED" && (
        <div className="bg-white rounded-3xl p-8 text-center border border-stone-200 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-stone-100 text-stone-600 flex items-center justify-center mx-auto mb-3">
            <PhoneOff className="w-7 h-7" />
          </div>
          <h2 className="text-xl font-bold text-stone-900 mb-1">Duplex terminé</h2>
          <p className="text-sm text-stone-500 mb-6">
            Votre liaison avec le studio BlocMonde TV 26 a pris fin. Merci pour votre intervention.
          </p>
          <button
            onClick={onNavigateHome}
            className="px-6 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold text-sm transition"
          >
            Retour à l'antenne radio
          </button>
        </div>
      )}
    </div>
  );
};

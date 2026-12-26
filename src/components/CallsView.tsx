import React, { useState, useEffect, useRef } from "react";
import {
  Phone,
  PhoneCall,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Radio,
  Clock,
  MapPin,
  CheckCircle2,
  AlertCircle,
  MessageCircle,
  ExternalLink,
  Sparkles,
  Play,
  Pause,
  Square,
  RotateCcw,
} from "lucide-react";
import { SupportedLanguage } from "../i18n";
import { SpeechDictationController, mapSpeechRecognitionLang } from "../utils/speechDictation";

interface CallsViewProps {
  language: SupportedLanguage;
}

export const CallsView: React.FC<CallsViewProps> = ({ language }) => {
  const [isVoiceListening, setIsVoiceListening] = useState(false);
  const [voiceQuery, setVoiceQuery] = useState("");
  const [voiceResponse, setVoiceResponse] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isProcessingVoice, setIsProcessingVoice] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const dictationRef = useRef<SpeechDictationController | null>(null);

  const speakText = (text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const cleanText = text.replace(/[*#_`]/g, "").slice(0, 450);
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = "fr-FR";
    utterance.onstart = () => {
      setIsSpeaking(true);
      setIsPaused(false);
    };
    utterance.onend = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };
    utterance.onerror = () => {
      setIsSpeaking(false);
      setIsPaused(false);
    };
    window.speechSynthesis.speak(utterance);
  };

  const handlePauseVoice = () => {
    if ("speechSynthesis" in window && isSpeaking) {
      window.speechSynthesis.pause();
      setIsPaused(true);
    }
  };

  const handleResumeVoice = () => {
    if ("speechSynthesis" in window && isPaused) {
      window.speechSynthesis.resume();
      setIsPaused(false);
    }
  };

  const handleStopVoice = () => {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      setIsPaused(false);
    }
  };

  const handleReplayVoice = () => {
    if (voiceResponse) {
      speakText(voiceResponse);
    }
  };

  useEffect(() => {
    setSpeechSupported(SpeechDictationController.isSupported());
    const controller = new SpeechDictationController(
      {
        onTextChange: (fullText) => {
          setVoiceQuery(fullText);
        },
        onListeningChange: (listening) => {
          setIsVoiceListening(listening);
        },
        onError: (msg) => {
          if (msg) setVoiceError(msg);
        },
        onSessionComplete: (committedText) => {
          const clean = committedText.trim();
          if (clean) {
            handleAskVoiceAI(clean);
          }
        },
      },
      {
        lang: mapSpeechRecognitionLang(language),
        continuous: false,
        autoRestart: false,
      }
    );
    dictationRef.current = controller;
    return () => {
      controller.destroy();
      dictationRef.current = null;
    };
  }, []);

  useEffect(() => {
    dictationRef.current?.setLang(mapSpeechRecognitionLang(language));
  }, [language]);

  const toggleVoiceListening = () => {
    const controller = dictationRef.current;
    if (!controller) return;
    if (isVoiceListening || controller.getIsListening()) {
      controller.stop();
    } else {
      setVoiceError(null);
      setVoiceResponse(null);
      setVoiceQuery("");
      controller.setLang(mapSpeechRecognitionLang(language));
      controller.start("");
    }
  };

  const handleAskVoiceAI = async (text: string) => {
    if (!text.trim()) return;
    setIsProcessingVoice(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userMessage: text,
          mode: "chat",
          language,
        }),
      });
      const data = await res.json();
      if (data.reply) {
        setVoiceResponse(data.reply);
        speakText(data.reply);
      }
    } catch {
      setVoiceResponse("Connexion réseau indisponible pour l'assistant vocal.");
    } finally {
      setIsProcessingVoice(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-6 space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-[#FCD116] bg-white/10 px-2.5 py-0.5 rounded-full inline-block">
            Pôle Téléphonique & Vocal
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            Appels & Standard — BlocMonde TV 26
          </h1>
          <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
            Joignez directement la régie d'antenne, la rédaction centrale à Ouagadougou, ou interagissez vocalement avec l'intelligence artificielle <strong>Veenem</strong>.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* 1. Direct Phone & WhatsApp Hotline */}
        <div className="bg-white rounded-2xl p-6 border-2 border-stone-200 shadow-xs space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center font-bold">
                <Phone className="w-5 h-5 text-[#EF2B2D]" />
              </div>
              <div>
                <h3 className="font-black text-sm text-stone-900">
                  Lignes Directes Rédaction & Régie
                </h3>
                <p className="text-xs text-stone-500">
                  Disponibles 24h/24 pour alertes et signalements d'urgence
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              {/* Architecture Téléphonie SIP/VoIP Veenem */}
              <div className="p-4 bg-stone-50 rounded-2xl border border-stone-200 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse" />
                    <span className="text-xs font-black text-stone-900">Passerelle Téléphonique & Trunk SIP</span>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold border border-amber-300">
                    En attente opérateur
                  </span>
                </div>

                <div className="p-3 bg-white rounded-xl border border-stone-200 font-mono text-[11px] text-stone-700 space-y-1">
                  <div className="font-bold text-stone-900 text-xs">Architecture Téléphonique Prévue :</div>
                  <div className="text-stone-600 bg-stone-100 p-2 rounded-lg text-[10px] flex items-center justify-between">
                    <span>NUMÉRO RÉEL</span>
                    <span>→</span>
                    <span className="font-bold text-[#EF2B2D]">SIP / VOIP</span>
                    <span>→</span>
                    <span className="font-bold text-[#009E49]">VEENEM</span>
                    <span>→</span>
                    <span>RÉPONSE VOCALE</span>
                  </div>
                </div>

                <p className="text-[11px] text-stone-500 leading-relaxed">
                  Règle déontologique : Aucun faux numéro de téléphone n'est simulé. Dès l'attribution définitive du numéro de standard national par l'opérateur et sa liaison au serveur SIP/VoIP, la composition directe sera activée ici.
                </p>
              </div>
            </div>

            <div className="p-3 bg-stone-100 rounded-xl text-xs text-stone-600 space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-stone-800">
                <MapPin className="w-3.5 h-3.5 text-[#EF2B2D]" />
                <span>Siège Central : Ouagadougou, Burkina Faso</span>
              </div>
              <div className="text-[11px] text-stone-500">
                Directeur de publication : Ouedraogo Alassane • « Patriotisme à vie 🇧🇫 »
              </div>
            </div>
          </div>
        </div>

        {/* 2. Interactive Voice Assistant (Veenem Audio) */}
        <div className="bg-white rounded-2xl p-6 border-2 border-stone-200 shadow-xs space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center font-bold">
                <Sparkles className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="font-black text-sm text-stone-900">
                  Assistance Vocale Veenem (Direct Micro)
                </h3>
                <p className="text-xs text-stone-500">
                  Posez votre question à voix haute et écoutez la réponse certifiée
                </p>
              </div>
            </div>

            {speechSupported ? (
              <div className="text-center py-6 space-y-4 bg-stone-50 rounded-2xl border border-stone-200 p-4">
                <button
                  onClick={toggleVoiceListening}
                  className={`w-20 h-20 rounded-full mx-auto flex items-center justify-center transition-all shadow-xl cursor-pointer ${
                    isVoiceListening
                      ? "bg-[#EF2B2D] text-white ring-8 ring-red-200 animate-pulse scale-105"
                      : "bg-stone-900 hover:bg-[#EF2B2D] text-[#FCD116]"
                  }`}
                  title={isVoiceListening ? "Arrêter l'écoute" : "Démarrer l'écoute vocale"}
                >
                  {isVoiceListening ? (
                    <Mic className="w-8 h-8 text-white animate-bounce" />
                  ) : (
                    <Mic className="w-8 h-8" />
                  )}
                </button>

                <div>
                  <span className="text-xs font-bold text-stone-800 block">
                    {isVoiceListening
                      ? "Écoute en cours... Parlez maintenant"
                      : isProcessingVoice
                      ? "Analyse Veenem en cours..."
                      : "Cliquez sur le micro pour parler à Veenem"}
                  </span>
                  <span className="text-[11px] text-stone-400">
                    Reconnaissance vocale native navigateur en temps réel
                  </span>
                </div>

                {voiceError && (
                  <div className="p-2.5 bg-red-50 rounded-xl border border-red-200 text-xs text-red-800 text-left">
                    {voiceError}
                  </div>
                )}

                {voiceQuery && (
                  <div className="p-2.5 bg-white rounded-xl border border-stone-200 text-xs text-left">
                    <span className="text-[10px] font-bold text-stone-400 uppercase block font-mono">
                      Vous avez dit :
                    </span>
                    <p className="text-stone-800 font-medium">« {voiceQuery} »</p>
                  </div>
                )}

                {voiceResponse && (
                  <div className="p-3 bg-white rounded-xl border-2 border-emerald-500 text-xs text-left space-y-2.5 animate-in fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black text-[#009E49] uppercase font-mono flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Réponse Veenem :
                      </span>

                      {/* Wave indicator */}
                      {isSpeaking && (
                        <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[10px] font-mono text-emerald-700">
                          <span className="w-1 h-3 bg-[#EF2B2D] animate-pulse" />
                          <span className="w-1 h-4 bg-[#FCD116] animate-pulse" />
                          <span className="w-1 h-2 bg-[#009E49] animate-pulse" />
                          <span className="ml-1 font-bold">Lecture vocale</span>
                        </div>
                      )}
                    </div>

                    <p className="text-stone-700 leading-relaxed max-h-40 overflow-y-auto">
                      {voiceResponse}
                    </p>

                    {/* Audio Controls: Pause, Resume, Stop, Replay */}
                    <div className="flex items-center gap-2 pt-2 border-t border-stone-100 flex-wrap">
                      {isSpeaking && !isPaused && (
                        <button
                          onClick={handlePauseVoice}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                        >
                          <Pause className="w-3 h-3 text-amber-600" />
                          <span>Pause</span>
                        </button>
                      )}

                      {isPaused && (
                        <button
                          onClick={handleResumeVoice}
                          className="px-2.5 py-1 rounded-lg bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                        >
                          <Play className="w-3 h-3 text-emerald-600" />
                          <span>Reprendre</span>
                        </button>
                      )}

                      {isSpeaking && (
                        <button
                          onClick={handleStopVoice}
                          className="px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                        >
                          <Square className="w-3 h-3 text-red-600" />
                          <span>Arrêter</span>
                        </button>
                      )}

                      {!isSpeaking && (
                        <button
                          onClick={handleReplayVoice}
                          className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 font-bold text-[11px] flex items-center gap-1 transition cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3 text-[#009E49]" />
                          <span>Réécouter</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 space-y-2">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>Reconnaissance vocale non supportée par ce navigateur</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  Votre navigateur ne supporte pas encore l'API Web Speech. Vous pouvez utiliser le clavier dans l'onglet <strong>VEENEM</strong> pour poser toutes vos questions.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  Copy,
  Languages,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  Send,
  Square,
  Trash2,
  Volume2,
  AlertTriangle,
  History,
  Sparkles,
} from "lucide-react";
import { SpeechDictationController } from "../utils/speechDictation";

export interface TranslationLanguageOption {
  code: string;
  label: string;
  nativeLabel: string;
  speechRecognitionLang: string;
  speechSynthesisLang: string;
  regionTag: string;
  isNationalOrRegional?: boolean;
}

const DEFAULT_TRANSLATION_LANGUAGES: TranslationLanguageOption[] = [
  {
    code: "fr",
    label: "Français",
    nativeLabel: "Français",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Burkina Faso · International",
  },
  {
    code: "mo",
    label: "Mooré",
    nativeLabel: "Mooré",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "dyu",
    label: "Dioula",
    nativeLabel: "Julakan / Dioula",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "ff",
    label: "Fulfuldé",
    nativeLabel: "Fulfulde / Peul",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Langue nationale · Burkina Faso",
    isNationalOrRegional: true,
  },
  {
    code: "bci",
    label: "Baoulé",
    nativeLabel: "Wawle / Baoulé",
    speechRecognitionLang: "fr-FR",
    speechSynthesisLang: "fr-FR",
    regionTag: "Afrique de l'Ouest",
    isNationalOrRegional: true,
  },
  {
    code: "en",
    label: "Anglais",
    nativeLabel: "English",
    speechRecognitionLang: "en-US",
    speechSynthesisLang: "en-US",
    regionTag: "International",
  },
  {
    code: "ar",
    label: "Arabe",
    nativeLabel: "العربية",
    speechRecognitionLang: "ar-SA",
    speechSynthesisLang: "ar-SA",
    regionTag: "International",
  },
  {
    code: "zh",
    label: "Chinois",
    nativeLabel: "中文 (Mandarin)",
    speechRecognitionLang: "zh-CN",
    speechSynthesisLang: "zh-CN",
    regionTag: "International",
  },
  {
    code: "es",
    label: "Espagnol",
    nativeLabel: "Español",
    speechRecognitionLang: "es-ES",
    speechSynthesisLang: "es-ES",
    regionTag: "International",
  },
];

interface TranslationHistoryItem {
  id: string;
  sourceLang: string;
  targetLang: string;
  sourceText: string;
  translatedText: string;
  phoneticPronunciation?: string;
  linguisticNote?: string;
  createdAt: string;
}

interface BilingualTurn {
  id: string;
  speaker: "A" | "B";
  fromLang: string;
  toLang: string;
  originalText: string;
  translatedText: string;
  phoneticPronunciation?: string;
  timestamp: string;
}

const PREFS_STORAGE_KEY = "bmt26_translation_prefs_v1";
const HISTORY_STORAGE_KEY = "bmt26_translation_history_v1";

function loadSavedPrefs(): {
  sourceLang: string;
  targetLang: string;
  speakerALang: string;
  speakerBLang: string;
  autoSpeakConversation: boolean;
} {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        sourceLang: typeof parsed.sourceLang === "string" ? parsed.sourceLang : "fr",
        targetLang: typeof parsed.targetLang === "string" ? parsed.targetLang : "mo",
        speakerALang: typeof parsed.speakerALang === "string" ? parsed.speakerALang : "fr",
        speakerBLang: typeof parsed.speakerBLang === "string" ? parsed.speakerBLang : "en",
        autoSpeakConversation:
          typeof parsed.autoSpeakConversation === "boolean" ? parsed.autoSpeakConversation : true,
      };
    }
  } catch {}
  return {
    sourceLang: "fr",
    targetLang: "mo",
    speakerALang: "fr",
    speakerBLang: "en",
    autoSpeakConversation: true,
  };
}

function loadSavedHistory(): TranslationHistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.slice(0, 15);
    }
  } catch {}
  return [];
}

export const MultilingualTranslationView: React.FC = () => {
  const initialPrefs = useMemo(() => loadSavedPrefs(), []);
  const [languages, setLanguages] = useState<TranslationLanguageOption[]>(
    DEFAULT_TRANSLATION_LANGUAGES
  );
  const [activeMode, setActiveMode] = useState<"standard" | "conversation">("standard");

  // Mode Texte & Voix
  const [sourceLang, setSourceLang] = useState<string>(initialPrefs.sourceLang);
  const [targetLang, setTargetLang] = useState<string>(initialPrefs.targetLang);
  const [sourceText, setSourceText] = useState<string>("");
  const [translatedText, setTranslatedText] = useState<string>("");
  const [detectedLangLabel, setDetectedLangLabel] = useState<string>("");
  const [phoneticPronunciation, setPhoneticPronunciation] = useState<string>("");
  const [linguisticNote, setLinguisticNote] = useState<string>("");
  const [isTranslating, setIsTranslating] = useState<boolean>(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [history, setHistory] = useState<TranslationHistoryItem[]>(() => loadSavedHistory());

  // Dictée vocale Android-safe (Mode Standard)
  const [isListeningStandard, setIsListeningStandard] = useState<boolean>(false);
  const [interimStandard, setInterimStandard] = useState<string>("");
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const standardDictationRef = useRef<SpeechDictationController | null>(null);

  // Mode Conversation Bilingue (2 personnes)
  const [speakerALang, setSpeakerALang] = useState<string>(initialPrefs.speakerALang);
  const [speakerBLang, setSpeakerBLang] = useState<string>(initialPrefs.speakerBLang);
  const [speakerAText, setSpeakerAText] = useState<string>("");
  const [speakerBText, setSpeakerBText] = useState<string>("");
  const [activeSpeakerMic, setActiveSpeakerMic] = useState<"A" | "B" | null>(null);
  const [speakerInterim, setSpeakerInterim] = useState<string>("");
  const [translatingSpeaker, setTranslatingSpeaker] = useState<"A" | "B" | null>(null);
  const [autoSpeakConversation, setAutoSpeakConversation] = useState<boolean>(
    initialPrefs.autoSpeakConversation
  );
  const [conversationTurns, setConversationTurns] = useState<BilingualTurn[]>([]);
  const speakerADictationRef = useRef<SpeechDictationController | null>(null);
  const speakerBDictationRef = useRef<SpeechDictationController | null>(null);
  const speakerATextRef = useRef<string>("");
  const speakerBTextRef = useRef<string>("");

  // Synthèse vocale (TTS)
  const [speakingKey, setSpeakingKey] = useState<string | null>(null);
  const [availableVoices, setAvailableVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [ttsNotice, setTtsNotice] = useState<string | null>(null);

  useEffect(() => {
    speakerATextRef.current = speakerAText;
  }, [speakerAText]);

  useEffect(() => {
    speakerBTextRef.current = speakerBText;
  }, [speakerBText]);

  const getSpeechRecLang = useCallback(
    (code: string) => {
      const meta = languages.find((l) => l.code === code);
      return meta?.speechRecognitionLang || "fr-FR";
    },
    [languages]
  );

  useEffect(() => {
    if (sourceLang !== "auto") {
      standardDictationRef.current?.setLang(getSpeechRecLang(sourceLang));
    }
  }, [sourceLang, getSpeechRecLang]);

  useEffect(() => {
    speakerADictationRef.current?.setLang(getSpeechRecLang(speakerALang));
  }, [speakerALang, getSpeechRecLang]);

  useEffect(() => {
    speakerBDictationRef.current?.setLang(getSpeechRecLang(speakerBLang));
  }, [speakerBLang, getSpeechRecLang]);

  // Charger les langues depuis le backend (sans casser si hors-ligne)
  useEffect(() => {
    let mounted = true;
    fetch("/api/translate/languages")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (mounted && data?.success && Array.isArray(data.languages) && data.languages.length > 0) {
          setLanguages(data.languages);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Sauvegarder préférences et historique localement
  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_STORAGE_KEY,
        JSON.stringify({
          sourceLang,
          targetLang,
          speakerALang,
          speakerBLang,
          autoSpeakConversation,
        })
      );
    } catch {}
  }, [sourceLang, targetLang, speakerALang, speakerBLang, autoSpeakConversation]);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 15)));
    } catch {}
  }, [history]);

  // Charger les voix TTS du navigateur (Chrome / Android / Desktop)
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const syncVoices = () => {
      try {
        const list = window.speechSynthesis.getVoices();
        if (Array.isArray(list) && list.length > 0) {
          setAvailableVoices(list);
        }
      } catch {}
    };
    syncVoices();
    window.speechSynthesis.onvoiceschanged = syncVoices;
    return () => {
      try {
        window.speechSynthesis.onvoiceschanged = null;
      } catch {}
    };
  }, []);

  // Nettoyage complet à la sortie de la vue
  useEffect(() => {
    return () => {
      standardDictationRef.current?.stop();
      speakerADictationRef.current?.stop();
      speakerBDictationRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const getLangMeta = useCallback(
    (code: string) => languages.find((l) => l.code === code),
    [languages]
  );

  const stopSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingKey(null);
  }, []);

  const speakTranslatedText = useCallback(
    (key: string, text: string, langCode: string, phoneticFallback?: string) => {
      if (!text.trim()) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        setTtsNotice("La synthèse vocale n'est pas prise en charge sur ce navigateur.");
        return;
      }

      if (speakingKey === key) {
        stopSpeech();
        return;
      }

      const wasActive = window.speechSynthesis.speaking || window.speechSynthesis.pending;
      window.speechSynthesis.cancel();
      setTtsNotice(null);

      const meta = getLangMeta(langCode);
      const isNational = Boolean(meta?.isNationalOrRegional);
      const targetBcp47 = meta?.speechSynthesisLang || "fr-FR";
      const baseLangPrefix = targetBcp47.split("-")[0].toLowerCase();

      const textToRead =
        isNational && phoneticFallback && phoneticFallback.trim()
          ? phoneticFallback.trim()
          : text.trim();

      if (isNational) {
        setTtsNotice(
          `Lecture vocale de ${meta?.label || langCode} via guide phonétique français (voix native système indisponible).`
        );
      }

      const utterance = new SpeechSynthesisUtterance(textToRead);
      utterance.lang = targetBcp47;
      utterance.rate = isNational ? 0.92 : 0.98;

      const matchingVoice =
        availableVoices.find((v) => v.lang.toLowerCase() === targetBcp47.toLowerCase()) ||
        availableVoices.find((v) => v.lang.toLowerCase().startsWith(baseLangPrefix));

      if (matchingVoice) {
        utterance.voice = matchingVoice;
      } else if (!isNational && baseLangPrefix !== "fr") {
        setTtsNotice(
          `Aucune voix système ${meta?.label || targetBcp47} détectée sur cet appareil ; lecture par défaut du navigateur.`
        );
      }

      utterance.onend = () => setSpeakingKey(null);
      utterance.onerror = () => setSpeakingKey(null);

      setSpeakingKey(key);
      if (wasActive) {
        // Android Chrome ignore parfois speak() appelé dans la même frame que cancel()
        setTimeout(() => {
          try {
            window.speechSynthesis.speak(utterance);
          } catch {
            setSpeakingKey(null);
          }
        }, 45);
      } else {
        window.speechSynthesis.speak(utterance);
      }
    },
    [availableVoices, getLangMeta, speakingKey, stopSpeech]
  );

  const runTranslationRequest = useCallback(
    async (payload: {
      text: string;
      sourceLang: string;
      targetLang: string;
      conversationMode?: boolean;
    }) => {
      const response = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        throw new Error(
          data?.error ||
            "Impossible de traduire pour le moment. Votre texte a été conservé."
        );
      }
      return data as {
        success: boolean;
        translatedText: string;
        detectedSourceLanguage: string;
        phoneticPronunciation?: string;
        linguisticNote?: string;
      };
    },
    []
  );

  const handleTranslateStandard = useCallback(async () => {
    const clean = sourceText.trim();
    if (!clean || isTranslating) return;

    if (isListeningStandard) {
      standardDictationRef.current?.stop();
      setIsListeningStandard(false);
    }

    setTranslateError(null);
    setTtsNotice(null);
    setIsTranslating(true);

    try {
      const data = await runTranslationRequest({
        text: clean,
        sourceLang,
        targetLang,
        conversationMode: false,
      });

      setTranslatedText(data.translatedText);
      setDetectedLangLabel(data.detectedSourceLanguage || "");
      setPhoneticPronunciation(data.phoneticPronunciation || "");
      setLinguisticNote(data.linguisticNote || "");

      const newEntry: TranslationHistoryItem = {
        id: `tr-${Date.now()}`,
        sourceLang: sourceLang === "auto" ? data.detectedSourceLanguage || "auto" : sourceLang,
        targetLang,
        sourceText: clean,
        translatedText: data.translatedText,
        phoneticPronunciation: data.phoneticPronunciation,
        linguisticNote: data.linguisticNote,
        createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setHistory((prev) => [newEntry, ...prev].slice(0, 15));
    } catch (err: any) {
      setTranslateError(err?.message || "Erreur de traduction. Veuillez réessayer.");
    } finally {
      setIsTranslating(false);
    }
  }, [isListeningStandard, isTranslating, runTranslationRequest, sourceLang, sourceText, targetLang]);

  const handleSwapLanguages = () => {
    if (sourceLang === "auto") {
      const nextTarget = targetLang === "fr" ? "en" : "fr";
      setSourceLang(targetLang);
      setTargetLang(nextTarget);
    } else {
      const prevSource = sourceLang;
      setSourceLang(targetLang);
      setTargetLang(prevSource);
    }
    if (translatedText.trim()) {
      const prevTargetText = translatedText;
      setSourceText(prevTargetText);
      standardDictationRef.current?.syncManualInput(prevTargetText);
      setTranslatedText(sourceText);
      setPhoneticPronunciation("");
      setLinguisticNote("");
    }
  };

  const toggleStandardDictation = () => {
    setVoiceError(null);
    if (!SpeechDictationController.isSupported()) {
      setVoiceError("La dictée vocale n'est pas prise en charge par ce navigateur (utilisez Chrome).");
      return;
    }

    if (isListeningStandard) {
      standardDictationRef.current?.stop();
      setIsListeningStandard(false);
      setInterimStandard("");
      return;
    }

    const meta = getLangMeta(sourceLang === "auto" ? "fr" : sourceLang);
    const recognitionLang = meta?.speechRecognitionLang || "fr-FR";

    if (!standardDictationRef.current) {
      standardDictationRef.current = new SpeechDictationController(
        {
          onTextChange: (fullText, { interimText }) => {
            setSourceText(fullText);
            setInterimStandard(interimText);
          },
          onListeningChange: (listening) => setIsListeningStandard(listening),
          onError: (msg) => setVoiceError(msg),
        },
        {
          lang: recognitionLang,
          continuous: true,
          autoRestart: true,
        }
      );
    } else {
      standardDictationRef.current.setLang(recognitionLang);
    }

    standardDictationRef.current.start(sourceText);
  };

  // Mode Conversation Bilingue : traduction d'un tour
  const handleSendSpeakerTurn = useCallback(
    async (speaker: "A" | "B", overrideText?: string) => {
      let committedFromActiveMic = "";
      if (activeSpeakerMic === speaker) {
        const activeRef = speaker === "A" ? speakerADictationRef : speakerBDictationRef;
        committedFromActiveMic = activeRef.current?.stop() || "";
        setActiveSpeakerMic(null);
        setSpeakerInterim("");
      }

      const rawText = (
        overrideText !== undefined
          ? overrideText
          : committedFromActiveMic || (speaker === "A" ? speakerATextRef.current : speakerBTextRef.current)
      ).trim();
      if (!rawText) return;

      const fromLang = speaker === "A" ? speakerALang : speakerBLang;
      const toLang = speaker === "A" ? speakerBLang : speakerALang;

      setTranslatingSpeaker(speaker);
      setTranslateError(null);

      try {
        const res = await runTranslationRequest({
          text: rawText,
          sourceLang: fromLang,
          targetLang: toLang,
          conversationMode: true,
        });

        const turn: BilingualTurn = {
          id: `turn-${Date.now()}-${speaker}`,
          speaker,
          fromLang,
          toLang,
          originalText: rawText,
          translatedText: res.translatedText,
          phoneticPronunciation: res.phoneticPronunciation,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };

        setConversationTurns((prev) => [turn, ...prev]);

        if (speaker === "A") {
          setSpeakerAText("");
          speakerADictationRef.current?.reset();
        } else {
          setSpeakerBText("");
          speakerBDictationRef.current?.reset();
        }

        if (autoSpeakConversation) {
          speakTranslatedText(turn.id, turn.translatedText, toLang, turn.phoneticPronunciation);
        }
      } catch (err: any) {
        setTranslateError(err?.message || "Erreur lors de la traduction du dialogue.");
      } finally {
        setTranslatingSpeaker(null);
      }
    },
    [
      activeSpeakerMic,
      autoSpeakConversation,
      runTranslationRequest,
      speakTranslatedText,
      speakerALang,
      speakerBLang,
    ]
  );

  const toggleSpeakerMic = (speaker: "A" | "B") => {
    setVoiceError(null);
    if (!SpeechDictationController.isSupported()) {
      setVoiceError("La dictée vocale n'est pas prise en charge sur ce navigateur.");
      return;
    }

    // Stopper l'autre micro avant de basculer
    if (activeSpeakerMic && activeSpeakerMic !== speaker) {
      if (activeSpeakerMic === "A") speakerADictationRef.current?.stop();
      if (activeSpeakerMic === "B") speakerBDictationRef.current?.stop();
      setActiveSpeakerMic(null);
      setSpeakerInterim("");
    }

    const ref = speaker === "A" ? speakerADictationRef : speakerBDictationRef;
    const langCode = speaker === "A" ? speakerALang : speakerBLang;
    const meta = getLangMeta(langCode);
    const recLang = meta?.speechRecognitionLang || "fr-FR";

    if (activeSpeakerMic === speaker) {
      const committed = ref.current?.stop() || "";
      setActiveSpeakerMic(null);
      setSpeakerInterim("");
      const textToTranslate = (
        committed || (speaker === "A" ? speakerATextRef.current : speakerBTextRef.current)
      ).trim();
      if (textToTranslate) {
        void handleSendSpeakerTurn(speaker, textToTranslate);
      }
      return;
    }

    if (!ref.current) {
      ref.current = new SpeechDictationController(
        {
          onTextChange: (fullText, { interimText }) => {
            if (speaker === "A") {
              setSpeakerAText(fullText);
            } else {
              setSpeakerBText(fullText);
            }
            setSpeakerInterim(interimText);
          },
          onListeningChange: (listening) => {
            setActiveSpeakerMic((curr) => {
              if (listening) return speaker;
              return curr === speaker ? null : curr;
            });
          },
          onError: (msg) => setVoiceError(msg),
        },
        {
          lang: recLang,
          continuous: true,
          autoRestart: true,
        }
      );
    } else {
      ref.current.setLang(recLang);
    }

    const initialDraft = speaker === "A" ? speakerATextRef.current : speakerBTextRef.current;
    ref.current.start(initialDraft);
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {}
  };

  const targetMeta = getLangMeta(targetLang);

  return (
    <div className="max-w-5xl mx-auto w-full px-3 sm:px-6 py-4 sm:py-6 space-y-5 animate-in fade-in duration-200">
      {/* En-tête officiel de l'outil */}
      <section className="bg-stone-950 text-white rounded-2xl p-4 sm:p-6 border border-stone-800 shadow-lg relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-[#FCD116] text-xs font-bold uppercase tracking-wider">
              <Languages className="w-4 h-4 shrink-0" />
              <span>TRADUCTION MULTILINGUE · VEENEM BMT26</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Traduction Texte, Voix & Conversation Bilingue
            </h1>
            <p className="text-xs sm:text-sm text-stone-300 max-w-2xl leading-relaxed">
              Mooré, Dioula, Fulfuldé, Baoulé, Français, Anglais, Arabe, Chinois et Espagnol — optimisé pour la dictée vocale Android et le dialogue direct entre deux personnes.
            </p>
          </div>

          {/* Sélecteur de mode segmenté */}
          <div className="inline-flex p-1 rounded-xl bg-stone-900 border border-stone-800 shrink-0 self-start sm:self-center">
            <button
              type="button"
              onClick={() => {
                if (activeSpeakerMic === "A") speakerADictationRef.current?.stop();
                if (activeSpeakerMic === "B") speakerBDictationRef.current?.stop();
                setActiveSpeakerMic(null);
                setActiveMode("standard");
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeMode === "standard"
                  ? "bg-white text-stone-950 shadow-xs"
                  : "text-stone-300 hover:text-white"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#EF2B2D]" />
              <span>Texte & Voix</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isListeningStandard) {
                  standardDictationRef.current?.stop();
                  setIsListeningStandard(false);
                }
                setActiveMode("conversation");
              }}
              className={`min-h-[40px] px-3.5 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeMode === "conversation"
                  ? "bg-[#009E49] text-white shadow-xs"
                  : "text-stone-300 hover:text-white"
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Conversation (2 pers.)</span>
            </button>
          </div>
        </div>
      </section>

      {/* Alertes micro / erreur éventuelle */}
      {(voiceError || translateError) && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-xs sm:text-sm text-red-800 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 text-[#EF2B2D] shrink-0 mt-0.5" />
          <div className="flex-1 space-y-0.5">
            {voiceError && <p className="font-semibold">{voiceError}</p>}
            {translateError && <p className="font-semibold">{translateError}</p>}
          </div>
          <button
            type="button"
            onClick={() => {
              setVoiceError(null);
              setTranslateError(null);
            }}
            className="text-xs font-bold text-red-700 hover:underline px-2 py-1 cursor-pointer shrink-0"
          >
            Fermer
          </button>
        </div>
      )}

      {/* =========================================================
          MODE 1 : TRADUCTION TEXTE & VOIX
         ========================================================= */}
      {activeMode === "standard" && (
        <section className="bg-white rounded-2xl border border-stone-200 shadow-xs p-4 sm:p-6 space-y-4">
          {/* Barre de sélection des langues + bouton inversion */}
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-2.5 items-end">
            <div>
              <label
                htmlFor="translate-source-lang"
                className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1"
              >
                Langue source
              </label>
              <select
                id="translate-source-lang"
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-sm font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#009E49]/40"
              >
                <option value="auto">Détection automatique</option>
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} — {lang.nativeLabel}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleSwapLanguages}
              title="Inverser les langues"
              aria-label="Inverser la langue source et la langue cible"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-stone-700 flex items-center justify-center gap-1.5 text-xs font-bold transition cursor-pointer self-center sm:self-end"
            >
              <ArrowLeftRight className="w-4 h-4 text-[#009E49]" />
              <span className="sm:hidden">Inverser</span>
            </button>

            <div>
              <label
                htmlFor="translate-target-lang"
                className="block text-[11px] font-bold uppercase tracking-wider text-stone-500 mb-1"
              >
                Langue cible
              </label>
              <select
                id="translate-target-lang"
                value={targetLang}
                onChange={(e) => setTargetLang(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 text-sm font-semibold text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#009E49]/40"
              >
                {languages.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label} — {lang.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Panneaux Source / Résultat */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Panneau Source */}
            <div className="flex flex-col rounded-2xl border border-stone-200 bg-stone-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-stone-700">
                  Texte ou dictée vocale
                </span>
                <div className="flex items-center gap-1.5">
                  {sourceText.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourceText("");
                        setInterimStandard("");
                        standardDictationRef.current?.reset();
                      }}
                      className="min-h-[36px] px-2.5 rounded-lg text-xs font-semibold text-stone-500 hover:text-stone-900 hover:bg-stone-200/60 transition cursor-pointer flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Effacer</span>
                    </button>
                  )}
                </div>
              </div>

              <textarea
                rows={5}
                value={sourceText}
                onChange={(e) => {
                  const next = e.target.value;
                  setSourceText(next);
                  standardDictationRef.current?.syncManualInput(next);
                }}
                placeholder="Écrivez ou utilisez le micro pour dicter votre message..."
                className="w-full resize-y min-h-[128px] rounded-xl border border-stone-200 bg-white p-3 text-sm sm:text-base text-stone-900 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#009E49]/35"
              />

              {isListeningStandard && (
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-900 flex items-center justify-between gap-2">
                  <span className="font-semibold truncate">
                    Écoute active{interimStandard ? ` : « ${interimStandard} »` : "..."}
                  </span>
                  <button
                    type="button"
                    onClick={toggleStandardDictation}
                    className="text-xs font-bold text-red-700 hover:underline shrink-0 cursor-pointer"
                  >
                    Arrêter
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={toggleStandardDictation}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 ${
                    isListeningStandard
                      ? "bg-[#EF2B2D] text-white shadow-sm"
                      : "bg-white border border-stone-300 text-stone-800 hover:bg-stone-100"
                  }`}
                >
                  {isListeningStandard ? (
                    <>
                      <MicOff className="w-4 h-4" />
                      <span>Arrêter le micro</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 text-[#009E49]" />
                      <span>Dicter à la voix</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!sourceText.trim() || isTranslating}
                  onClick={handleTranslateStandard}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 disabled:opacity-45 text-white text-xs sm:text-sm font-black flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isTranslating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Traduction...</span>
                    </>
                  ) : (
                    <>
                      <Languages className="w-4 h-4 text-[#FCD116]" />
                      <span>Traduire</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Panneau Résultat */}
            <div className="flex flex-col rounded-2xl border border-stone-200 bg-white p-3.5 space-y-3 justify-between">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-stone-700">
                    Traduction ({targetMeta?.label || targetLang})
                  </span>
                  {detectedLangLabel && sourceLang === "auto" && (
                    <span className="text-[11px] font-semibold text-stone-500">
                      Source détectée : {detectedLangLabel}
                    </span>
                  )}
                </div>

                <div className="min-h-[128px] rounded-xl bg-stone-50 border border-stone-200/80 p-3.5 text-sm sm:text-base text-stone-900 leading-relaxed whitespace-pre-wrap break-words">
                  {isTranslating ? (
                    <span className="text-stone-400 italic">Traduction en cours...</span>
                  ) : translatedText ? (
                    translatedText
                  ) : (
                    <span className="text-stone-400">
                      La traduction apparaîtra ici. Vous pourrez ensuite l'écouter à haute voix ou la copier.
                    </span>
                  )}
                </div>

                {phoneticPronunciation && (
                  <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 px-3 py-2 text-xs text-stone-800">
                    <span className="font-bold text-amber-900">Prononciation / lecture : </span>
                    <span>{phoneticPronunciation}</span>
                  </div>
                )}

                {linguisticNote && (
                  <p className="text-xs text-stone-500 leading-relaxed">{linguisticNote}</p>
                )}

                {ttsNotice && (
                  <p className="text-[11px] text-stone-500 leading-snug">{ttsNotice}</p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={!translatedText.trim()}
                  onClick={() =>
                    speakTranslatedText(
                      "main-result",
                      translatedText,
                      targetLang,
                      phoneticPronunciation
                    )
                  }
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-40 ${
                    speakingKey === "main-result"
                      ? "bg-[#EF2B2D] text-white"
                      : "bg-[#009E49] hover:bg-[#00883e] text-white"
                  }`}
                >
                  {speakingKey === "main-result" ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Stopper la voix</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4" />
                      <span>Écouter la traduction</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!translatedText.trim()}
                  onClick={() => handleCopy("main-result", translatedText)}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 disabled:opacity-40 text-stone-800 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copiedId === "main-result" ? (
                    <>
                      <Check className="w-4 h-4 text-[#009E49]" />
                      <span>Copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4 text-stone-500" />
                      <span>Copier</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =========================================================
          MODE 2 : CONVERSATION BILINGUE ENTRE DEUX PERSONNES
         ========================================================= */}
      {activeMode === "conversation" && (
        <section className="space-y-4">
          {/* Barre de contrôle audio */}
          <div className="bg-white rounded-2xl border border-stone-200 p-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-stone-700">
              <strong className="text-stone-950">Dialogue en direct :</strong> chaque personne parle dans sa langue ; VEENEM traduit et lit instantanément pour l'interlocuteur.
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const prevA = speakerALang;
                  setSpeakerALang(speakerBLang);
                  setSpeakerBLang(prevA);
                }}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-200 bg-stone-50 hover:bg-stone-100 text-xs font-bold text-stone-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#009E49]" />
                <span>Inverser A ↔ B</span>
              </button>
              <label className="inline-flex items-center gap-2 text-xs font-bold text-stone-800 cursor-pointer min-h-[40px]">
                <input
                  type="checkbox"
                  checked={autoSpeakConversation}
                  onChange={(e) => setAutoSpeakConversation(e.target.checked)}
                  className="w-4 h-4 accent-[#009E49] rounded cursor-pointer"
                />
                <span>Lecture vocale automatique</span>
              </label>
            </div>
          </div>

          {/* Cartes Interlocuteur A & Interlocuteur B */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Interlocuteur A */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-stone-900">
                  Personne A
                </span>
                <select
                  aria-label="Langue Personne A"
                  value={speakerALang}
                  onChange={(e) => setSpeakerALang(e.target.value)}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-xs sm:text-sm font-semibold text-stone-900"
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.nativeLabel})
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={3}
                value={speakerAText}
                onChange={(e) => {
                  setSpeakerAText(e.target.value);
                  speakerADictationRef.current?.syncManualInput(e.target.value);
                }}
                placeholder="Dictez ou saisissez la phrase de la Personne A..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#009E49]/40"
              />

              {activeSpeakerMic === "A" && (
                <p className="text-xs font-semibold text-emerald-700 truncate">
                  Micro A actif{speakerInterim ? ` : « ${speakerInterim} »` : "..."}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleSpeakerMic("A")}
                  className={`flex-1 min-h-[48px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                    activeSpeakerMic === "A"
                      ? "bg-[#EF2B2D] text-white"
                      : "bg-stone-950 hover:bg-stone-800 text-white"
                  }`}
                >
                  {activeSpeakerMic === "A" ? (
                    <>
                      <MicOff className="w-4 h-4" />
                      <span>Arrêter & Traduire</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4 text-[#FCD116]" />
                      <span>Parler (Personne A)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!speakerAText.trim() || translatingSpeaker === "A"}
                  onClick={() => handleSendSpeakerTurn("A")}
                  title="Traduire le texte saisi"
                  aria-label="Traduire le message de la Personne A"
                  className="min-h-[48px] min-w-[48px] px-3.5 rounded-xl bg-[#009E49] hover:bg-[#00853d] disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  {translatingSpeaker === "A" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Interlocuteur B */}
            <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-stone-900">
                  Personne B
                </span>
                <select
                  aria-label="Langue Personne B"
                  value={speakerBLang}
                  onChange={(e) => setSpeakerBLang(e.target.value)}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-stone-200 bg-stone-50 text-xs sm:text-sm font-semibold text-stone-900"
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label} ({l.nativeLabel})
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={3}
                value={speakerBText}
                onChange={(e) => {
                  setSpeakerBText(e.target.value);
                  speakerBDictationRef.current?.syncManualInput(e.target.value);
                }}
                placeholder="Dictez ou saisissez la réponse de la Personne B..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm text-stone-900 focus:outline-none focus:ring-2 focus:ring-[#009E49]/40"
              />

              {activeSpeakerMic === "B" && (
                <p className="text-xs font-semibold text-emerald-700 truncate">
                  Micro B actif{speakerInterim ? ` : « ${speakerInterim} »` : "..."}
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleSpeakerMic("B")}
                  className={`flex-1 min-h-[48px] px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer ${
                    activeSpeakerMic === "B"
                      ? "bg-[#EF2B2D] text-white"
                      : "bg-[#009E49] hover:bg-[#00863e] text-white"
                  }`}
                >
                  {activeSpeakerMic === "B" ? (
                    <>
                      <MicOff className="w-4 h-4" />
                      <span>Arrêter & Traduire</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>Parler (Personne B)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={!speakerBText.trim() || translatingSpeaker === "B"}
                  onClick={() => handleSendSpeakerTurn("B")}
                  title="Traduire le texte saisi"
                  aria-label="Traduire le message de la Personne B"
                  className="min-h-[48px] min-w-[48px] px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-40 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  {translatingSpeaker === "B" ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Fil de conversation traduite */}
          <div className="bg-white rounded-2xl border border-stone-200 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-black text-stone-900">
                Fil de dialogue ({conversationTurns.length})
              </h2>
              {conversationTurns.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopSpeech();
                    setConversationTurns([]);
                  }}
                  className="min-h-[36px] px-2.5 rounded-lg text-xs font-bold text-stone-500 hover:text-red-700 hover:bg-red-50 transition cursor-pointer flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Vider le dialogue</span>
                </button>
              )}
            </div>

            {conversationTurns.length === 0 ? (
              <p className="text-xs sm:text-sm text-stone-500 py-4 text-center">
                Appuyez sur <strong>Parler (Personne A)</strong> ou <strong>Parler (Personne B)</strong> pour démarrer une conversation bilingue en direct.
              </p>
            ) : (
              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {conversationTurns.map((turn) => {
                  const fromLabel = getLangMeta(turn.fromLang)?.label || turn.fromLang;
                  const toLabel = getLangMeta(turn.toLang)?.label || turn.toLang;
                  return (
                    <div
                      key={turn.id}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        turn.speaker === "A"
                          ? "bg-stone-50 border-stone-200"
                          : "bg-emerald-50/40 border-emerald-200/80"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-stone-500">
                        <span>
                          Personne {turn.speaker} · {fromLabel} → {toLabel}
                        </span>
                        <span>{turn.timestamp}</span>
                      </div>
                      <p className="text-xs text-stone-600">{turn.originalText}</p>
                      <p className="text-sm sm:text-base font-bold text-stone-950">
                        {turn.translatedText}
                      </p>
                      {turn.phoneticPronunciation && (
                        <p className="text-xs text-amber-800">
                          Prononciation : {turn.phoneticPronunciation}
                        </p>
                      )}
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() =>
                            speakTranslatedText(
                              turn.id,
                              turn.translatedText,
                              turn.toLang,
                              turn.phoneticPronunciation
                            )
                          }
                          className="min-h-[38px] px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-xs font-bold text-stone-800 flex items-center gap-1.5 cursor-pointer"
                        >
                          {speakingKey === turn.id ? (
                            <>
                              <Square className="w-3.5 h-3.5 text-[#EF2B2D] fill-current" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5 text-[#009E49]" />
                              <span>Écouter</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(turn.id, turn.translatedText)}
                          className="min-h-[38px] px-3 rounded-lg bg-white border border-stone-200 hover:bg-stone-100 text-xs font-bold text-stone-700 flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedId === turn.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#009E49]" />
                              <span>Copié</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-stone-500" />
                              <span>Copier</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Historique récent des traductions (Mode Standard) */}
      {activeMode === "standard" && history.length > 0 && (
        <section className="bg-white rounded-2xl border border-stone-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-stone-700">
              <History className="w-4 h-4 text-[#009E49]" />
              <span>Traductions récentes</span>
            </div>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="text-xs font-bold text-stone-500 hover:text-red-700 cursor-pointer"
            >
              Effacer l'historique
            </button>
          </div>
          <div className="divide-y divide-stone-100">
            {history.slice(0, 6).map((item) => {
              const sLabel = getLangMeta(item.sourceLang)?.label || item.sourceLang;
              const tLabel = getLangMeta(item.targetLang)?.label || item.targetLang;
              return (
                <div
                  key={item.id}
                  className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-[11px] font-bold text-stone-500">
                      {sLabel} → {tLabel} · {item.createdAt}
                    </div>
                    <p className="text-xs text-stone-600 truncate">{item.sourceText}</p>
                    <p className="text-sm font-semibold text-stone-900 truncate">
                      {item.translatedText}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        speakTranslatedText(
                          item.id,
                          item.translatedText,
                          item.targetLang,
                          item.phoneticPronunciation
                        )
                      }
                      aria-label="Écouter cette traduction"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-stone-200 hover:bg-stone-50 flex items-center justify-center text-stone-700 cursor-pointer"
                    >
                      <Volume2 className="w-4 h-4 text-[#009E49]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopy(item.id, item.translatedText)}
                      aria-label="Copier cette traduction"
                      className="min-h-[38px] min-w-[38px] rounded-lg border border-stone-200 hover:bg-stone-50 flex items-center justify-center text-stone-700 cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-4 h-4 text-[#009E49]" />
                      ) : (
                        <Copy className="w-4 h-4 text-stone-500" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};

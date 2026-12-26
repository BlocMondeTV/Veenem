/**
 * VEENEM — Moteur de dictée vocale déterministe compatible Android Chrome, 4G/5G & Desktop.
 *
 * Résout définitivement les répétitions et duplications sur Android Chrome :
 * 1. Reconstruit intégralement la transcription à partir de `event.results` à chaque `onresult`.
 * 2. Sépare strictement les résultats définitifs (`isFinal = true`) des résultats intermédiaires.
 * 3. Déduplique les émissions cumulatives/redondantes d'Android Chrome (segments identiques,
 *    préfixes répétés, sous-chaînes ré-émises, chevauchements de 1 à N mots aux frontières).
 * 4. Isole `baseText` (texte saisi/validé) des résultats de la session vocale active afin de ne
 *    jamais concaténer à nouveau les résultats définitifs déjà enregistrés.
 * 5. Protège les redémarrages automatiques sans perte d'intérim ni répétition et préserve les
 *    corrections manuelles avant envoi.
 */

export interface SpeechResultAlternativeLike {
  transcript?: string;
  confidence?: number;
}

export interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length?: number;
  0?: SpeechResultAlternativeLike;
  transcript?: string;
}

export interface ReconstructedTranscript {
  finalText: string;
  interimText: string;
}

export function normalizeSpeechSpaces(value: string): string {
  return String(value || "").replace(/\s+/g, " ").trim();
}

function normalizeWordForComparison(word: string): string {
  return String(word || "")
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/^[,.;:!?«»"'()[\]—–-]+|[,.;:!?«»"'()[\]—–-]+$/g, "");
}

function extractNormalizedWords(value: string): { origWords: string[]; normWords: string[] } {
  const clean = normalizeSpeechSpaces(value);
  if (!clean) return { origWords: [], normWords: [] };
  const rawWords = clean.split(" ");
  const origWords: string[] = [];
  const normWords: string[] = [];
  for (const w of rawWords) {
    const n = normalizeWordForComparison(w);
    origWords.push(w);
    normWords.push(n);
  }
  return { origWords, normWords };
}

function wordsSliceMatches(
  haystack: string[],
  startIdx: number,
  needle: string[]
): boolean {
  if (startIdx < 0 || startIdx + needle.length > haystack.length) return false;
  for (let i = 0; i < needle.length; i++) {
    if (!haystack[startIdx + i] || haystack[startIdx + i] !== needle[i]) {
      return false;
    }
  }
  return true;
}

function containsContiguousSubsequence(
  haystack: string[],
  needle: string[],
  maxLookbackWords = 24
): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  const fromIdx = Math.max(0, haystack.length - maxLookbackWords);
  const limit = haystack.length - needle.length;
  for (let i = fromIdx; i <= limit; i++) {
    if (wordsSliceMatches(haystack, i, needle)) {
      return true;
    }
  }
  return false;
}

function findSuffixPrefixOverlap(accNormWords: string[], segNormWords: string[]): number {
  const maxOverlap = Math.min(accNormWords.length, segNormWords.length);
  for (let k = maxOverlap; k >= 1; k--) {
    let matches = true;
    for (let j = 0; j < k; j++) {
      const wA = accNormWords[accNormWords.length - k + j];
      const wB = segNormWords[j];
      if (!wA || !wB || wA !== wB) {
        matches = false;
        break;
      }
    }
    if (!matches) continue;

    if (k >= 2) {
      return k;
    }

    // Chevauchement sur 1 mot exact à la frontière :
    // - Si seg contient un seul mot identique au dernier mot de acc
    // - Ou si seg contient une suite et le mot partagé a >= 2 caractères (ex. "aller au" + "au marché")
    const sharedWord = segNormWords[0];
    if (segNormWords.length === 1 || (sharedWord && sharedWord.length >= 2)) {
      return 1;
    }
  }
  return 0;
}

/**
 * Fusionne deux segments vocaux successifs en éliminant :
 * - Les doublons exacts (insensible casse, accents et ponctuation de bordure)
 * - Les ré-émissions cumulatives d'Android Chrome ("bonjour" puis "bonjour tout le monde")
 * - Les sous-chaînes ré-émises ("bonjour comment allez vous" puis "comment allez")
 * - Les chevauchements aux frontières de 1 à N mots entre la fin de `accumulated` et le début de `incoming`
 */
export function mergeSpeechSegment(accumulated: string, incoming: string): string {
  const acc = normalizeSpeechSpaces(accumulated);
  const seg = normalizeSpeechSpaces(incoming);
  if (!seg) return acc;
  if (!acc) return seg;

  const { normWords: accNorm } = extractNormalizedWords(acc);
  const { origWords: segOrig, normWords: segNorm } = extractNormalizedWords(seg);

  const accNonEmpty = accNorm.filter(Boolean);
  const segNonEmpty = segNorm.filter(Boolean);
  if (segNonEmpty.length === 0) return acc;
  if (accNonEmpty.length === 0) return seg;

  // 1. Égalité exacte normalisée
  if (
    accNorm.length === segNorm.length &&
    wordsSliceMatches(accNorm, 0, segNorm)
  ) {
    return acc;
  }

  // 2. Cas fréquent sur Android Chrome : `seg` commence par tout `acc` (émission cumulative)
  if (segNorm.length >= accNorm.length && wordsSliceMatches(segNorm, 0, accNorm)) {
    return seg;
  }

  // 3. `seg` englobe `acc` (ex. correction de début de phrase par le moteur vocal)
  if (
    accNorm.length >= 2 &&
    segNorm.length > accNorm.length &&
    containsContiguousSubsequence(segNorm, accNorm, segNorm.length)
  ) {
    return seg;
  }

  // 4. Fragment déjà présent à la fin de `acc` (y compris répétition d'un seul mot en fin)
  if (
    accNorm.length >= segNorm.length &&
    wordsSliceMatches(accNorm, accNorm.length - segNorm.length, segNorm)
  ) {
    return acc;
  }

  // 5. Fragment multi-mots déjà présent récemment à l'intérieur de `acc`
  if (segNorm.length >= 2 && containsContiguousSubsequence(accNorm, segNorm, 20)) {
    return acc;
  }

  // 6. Chevauchement suffixe(acc) == préfixe(seg)
  const overlapCount = findSuffixPrefixOverlap(accNorm, segNorm);
  if (overlapCount > 0) {
    const remainder = segOrig.slice(overlapCount).join(" ").trim();
    return remainder ? `${acc} ${remainder}` : acc;
  }

  return `${acc} ${seg}`;
}

/**
 * Retire du texte intermédiaire tout préfixe ou fragment déjà présent dans `finalText`
 * (fréquent sur Android Chrome lors de la transition interim -> final).
 */
export function stripInterimOverlap(finalText: string, interimText: string): string {
  const fin = normalizeSpeechSpaces(finalText);
  const int = normalizeSpeechSpaces(interimText);
  if (!int) return "";
  if (!fin) return int;

  const { normWords: finNorm } = extractNormalizedWords(fin);
  const { origWords: intOrig, normWords: intNorm } = extractNormalizedWords(int);
  if (intNorm.length === 0) return "";

  if (
    finNorm.length >= intNorm.length &&
    wordsSliceMatches(finNorm, finNorm.length - intNorm.length, intNorm)
  ) {
    return "";
  }

  if (intNorm.length >= 2 && containsContiguousSubsequence(finNorm, intNorm, 20)) {
    return "";
  }

  if (intNorm.length >= finNorm.length && wordsSliceMatches(intNorm, 0, finNorm)) {
    return intOrig.slice(finNorm.length).join(" ").trim();
  }

  const overlapCount = findSuffixPrefixOverlap(finNorm, intNorm);
  if (overlapCount > 0) {
    return intOrig.slice(overlapCount).join(" ").trim();
  }

  return int;
}

/**
 * Reconstruit proprement les résultats définitifs et intermédiaires depuis `event.results` (index 0..n-1).
 * Sépare strictement `isFinal === true` et `isFinal !== true` sans jamais additionner deux fois le même segment.
 */
export function reconstructTranscriptFromEventResults(
  results: ArrayLike<SpeechRecognitionResultLike> | null | undefined
): ReconstructedTranscript {
  if (!results || typeof results.length !== "number") {
    return { finalText: "", interimText: "" };
  }

  let finalText = "";
  let interimText = "";
  const recentFinalNorms: string[] = [];

  for (let i = 0; i < results.length; i++) {
    const res = results[i];
    if (!res) continue;

    const rawTranscript =
      (res[0] && typeof res[0].transcript === "string" ? res[0].transcript : undefined) ??
      (typeof res.transcript === "string" ? res.transcript : "");

    const cleaned = normalizeSpeechSpaces(rawTranscript);
    if (!cleaned) continue;

    const { normWords } = extractNormalizedWords(cleaned);
    const normSig = normWords.filter(Boolean).join(" ");
    if (!normSig) continue;

    if (res.isFinal === true) {
      if (recentFinalNorms.includes(normSig)) {
        continue;
      }
      finalText = mergeSpeechSegment(finalText, cleaned);
      recentFinalNorms.push(normSig);
      if (recentFinalNorms.length > 5) {
        recentFinalNorms.shift();
      }
    } else {
      interimText = mergeSpeechSegment(interimText, cleaned);
    }
  }

  const cleanInterim = stripInterimOverlap(finalText, interimText);
  return {
    finalText,
    interimText: cleanInterim,
  };
}

/**
 * Assemble proprement une base textuelle et un segment dicté sans espaces superflus ni doublons de bordure
 * (protège également contre les ré-émissions après redémarrage automatique Android).
 */
export function joinDictatedText(base: string, addition: string): string {
  const cleanAdd = normalizeSpeechSpaces(addition);
  if (!cleanAdd) return base;
  if (!base || !base.trim()) return cleanAdd;

  const trimmedRight = base.replace(/[ \t]+$/, "");
  const lastNewlineIdx = trimmedRight.lastIndexOf("\n");
  const prefixBeforeLine = lastNewlineIdx >= 0 ? trimmedRight.slice(0, lastNewlineIdx + 1) : "";
  const activeLine = lastNewlineIdx >= 0 ? trimmedRight.slice(lastNewlineIdx + 1) : trimmedRight;

  if (!activeLine.trim()) {
    return `${prefixBeforeLine}${cleanAdd}`;
  }

  const { normWords: baseNorm } = extractNormalizedWords(activeLine);
  const { origWords: addOrig, normWords: addNorm } = extractNormalizedWords(cleanAdd);

  if (addNorm.length === 0) return base;

  // Déjà exactement présent à la fin de la ligne active
  if (
    baseNorm.length >= addNorm.length &&
    wordsSliceMatches(baseNorm, baseNorm.length - addNorm.length, addNorm)
  ) {
    return base;
  }

  // Sous-chaîne multi-mots déjà présente récemment dans la ligne active
  if (addNorm.length >= 2 && containsContiguousSubsequence(baseNorm, addNorm, 20)) {
    return base;
  }

  // L'addition est une version étendue du préfixe de la ligne active
  if (
    baseNorm.length >= 1 &&
    addNorm.length > baseNorm.length &&
    wordsSliceMatches(addNorm, 0, baseNorm)
  ) {
    return `${prefixBeforeLine}${cleanAdd}`;
  }

  // Chevauchement aux frontières (ex. redémarrage auto après pause sur Android)
  const overlapCount = findSuffixPrefixOverlap(baseNorm, addNorm);
  if (overlapCount > 0) {
    const remainder = addOrig.slice(overlapCount).join(" ").trim();
    if (!remainder) return base;
    const startsWithPunct = /^[,.;:!?)]/.test(remainder);
    return `${trimmedRight}${startsWithPunct ? "" : " "}${remainder}`;
  }

  const endsWithNewline = /\n$/.test(trimmedRight);
  const startsWithPunct = /^[,.;:!?)]/.test(cleanAdd);
  const separator = endsWithNewline || startsWithPunct ? "" : " ";
  return `${trimmedRight}${separator}${cleanAdd}`;
}

export function mapSpeechRecognitionLang(langCode: string): string {
  const normalized = (langCode || "fr").toLowerCase().trim();
  const map: Record<string, string> = {
    fr: "fr-FR",
    "fr-fr": "fr-FR",
    en: "en-US",
    "en-us": "en-US",
    "en-gb": "en-GB",
    es: "es-ES",
    "es-es": "es-ES",
    ar: "ar-SA",
    "ar-sa": "ar-SA",
    zh: "zh-CN",
    "zh-cn": "zh-CN",
    // Langues nationales africaines : repli reconnaissance vocale vers fr-FR si le moteur navigateur ne les supporte pas
    mo: "fr-FR",
    mos: "fr-FR",
    dyu: "fr-FR",
    dioula: "fr-FR",
    ff: "fr-FR",
    fulfulde: "fr-FR",
    gux: "fr-FR",
    gulmancema: "fr-FR",
    bib: "fr-FR",
    bissa: "fr-FR",
    dga: "fr-FR",
    dagara: "fr-FR",
    lob: "fr-FR",
    lobiri: "fr-FR",
    lee: "fr-FR",
    lyele: "fr-FR",
    "lyélé": "fr-FR",
    bci: "fr-FR",
    baoule: "fr-FR",
  };
  return map[normalized] || (normalized.includes("-") ? langCode : "fr-FR");
}

export function getSpeechErrorMessage(errorCode: string): { message: string; fatal: boolean } {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return {
        message:
          "Accès au microphone refusé. Autorisez le microphone dans les paramètres du navigateur (icône cadenas à côté de l'adresse) puis réessayez.",
        fatal: true,
      };
    case "audio-capture":
      return {
        message:
          "Aucun microphone détecté ou micro occupé par une autre application. Vérifiez votre micro et réessayez.",
        fatal: true,
      };
    case "network":
      return {
        message:
          "Connexion réseau instable pour la dictée vocale (4G/5G). Réessayez ou poursuivez au clavier.",
        fatal: true,
      };
    case "language-not-supported":
      return {
        message:
          "Cette langue vocale n'est pas prise en charge nativement par le navigateur sur cet appareil.",
        fatal: true,
      };
    case "no-speech":
    case "aborted":
      return { message: "", fatal: false };
    default:
      return {
        message: "La dictée vocale s'est interrompue momentanément. Vous pouvez reprendre ou corriger au clavier.",
        fatal: true,
      };
  }
}

export interface SpeechDictationCallbacks {
  onTextChange: (
    fullText: string,
    parts: { baseText: string; finalText: string; interimText: string }
  ) => void;
  onListeningChange: (listening: boolean) => void;
  onError?: (message: string, code: string) => void;
  onSessionComplete?: (committedText: string) => void;
}

export interface SpeechDictationOptions {
  lang?: string;
  continuous?: boolean;
  autoRestart?: boolean;
  recognitionFactory?: () => any;
}

export class SpeechDictationController {
  private lang: string;
  private continuous: boolean;
  private autoRestart: boolean;
  private callbacks: SpeechDictationCallbacks;
  private recognitionFactory?: () => any;

  private recognition: any = null;
  private baseText = "";
  private activeFinal = "";
  private activeInterim = "";
  private isListening = false;
  private wantsListening = false;
  private sessionSeq = 0;
  private committedSessions = new Set<number>();
  private sessionCompleteEmitted = false;
  private consecutiveEmptyRestarts = 0;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(callbacks: SpeechDictationCallbacks, options: SpeechDictationOptions = {}) {
    this.callbacks = callbacks;
    this.lang = mapSpeechRecognitionLang(options.lang || "fr-FR");
    this.continuous = options.continuous !== false;
    this.autoRestart = options.autoRestart !== false;
    this.recognitionFactory = options.recognitionFactory;
  }

  public static isSupported(): boolean {
    if (typeof window === "undefined") return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public setLang(lang: string): void {
    this.lang = mapSpeechRecognitionLang(lang);
  }

  public getIsListening(): boolean {
    return this.isListening;
  }

  public getCommittedText(): string {
    return this.baseText;
  }

  public start(currentInputText?: string): boolean {
    if (typeof currentInputText === "string") {
      this.baseText = currentInputText;
    }
    this.activeFinal = "";
    this.activeInterim = "";
    this.consecutiveEmptyRestarts = 0;
    this.sessionCompleteEmitted = false;
    this.clearRestartTimer();

    if (!this.recognitionFactory && !SpeechDictationController.isSupported()) {
      this.callbacks.onError?.(
        "La reconnaissance vocale n'est pas prise en charge sur ce navigateur. Utilisez Google Chrome ou Edge.",
        "unsupported"
      );
      return false;
    }

    this.wantsListening = true;
    return this.spawnSession();
  }

  public stop(): string {
    this.wantsListening = false;
    this.clearRestartTimer();

    const activeSessionId = this.sessionSeq;
    this.sessionSeq += 1;
    this.commitSessionOnce(activeSessionId, true);
    this.teardownRecognition(false);

    this.setListeningState(false);
    this.callbacks.onTextChange(this.baseText, {
      baseText: this.baseText,
      finalText: "",
      interimText: "",
    });
    this.emitSessionCompleteOnce();
    return this.baseText;
  }

  /**
   * Synchronise une correction manuelle au clavier sans jamais l'écraser par un résidu vocal.
   */
  public syncManualInput(editedText: string): void {
    this.baseText = editedText;
    this.activeFinal = "";
    this.activeInterim = "";

    if (this.wantsListening || this.isListening || this.recognition) {
      this.wantsListening = false;
      this.clearRestartTimer();
      this.sessionSeq += 1;
      this.teardownRecognition(true);
      this.setListeningState(false);
    }
  }

  /**
   * Réinitialise complètement les tampons après l'envoi ou l'effacement du message.
   */
  public reset(): void {
    this.wantsListening = false;
    this.clearRestartTimer();
    this.sessionSeq += 1;
    this.baseText = "";
    this.activeFinal = "";
    this.activeInterim = "";
    this.committedSessions.clear();
    this.sessionCompleteEmitted = false;
    this.teardownRecognition(true);
    this.setListeningState(false);
  }

  public destroy(): void {
    this.reset();
  }

  private clearRestartTimer(): void {
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  private teardownRecognition(preferAbort: boolean): void {
    const rec = this.recognition;
    if (!rec) return;
    this.recognition = null;
    try {
      rec.onstart = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
    } catch {}
    try {
      if (preferAbort && typeof rec.abort === "function") {
        rec.abort();
      } else if (typeof rec.stop === "function") {
        rec.stop();
      }
    } catch {
      try {
        if (typeof rec.abort === "function") rec.abort();
        else if (typeof rec.stop === "function") rec.stop();
      } catch {}
    }
  }

  private emitSessionCompleteOnce(): void {
    if (this.sessionCompleteEmitted) return;
    this.sessionCompleteEmitted = true;
    this.callbacks.onSessionComplete?.(this.baseText);
  }

  private setListeningState(next: boolean): void {
    if (this.isListening !== next) {
      this.isListening = next;
      this.callbacks.onListeningChange(next);
    }
  }

  private commitSessionOnce(sessionId: number, includePendingInterim: boolean): void {
    if (this.committedSessions.has(sessionId)) return;
    this.committedSessions.add(sessionId);

    if (this.activeFinal) {
      this.baseText = joinDictatedText(this.baseText, this.activeFinal);
    }
    if (includePendingInterim && this.activeInterim) {
      this.baseText = joinDictatedText(this.baseText, this.activeInterim);
    }

    this.activeFinal = "";
    this.activeInterim = "";
  }

  private spawnSession(): boolean {
    this.teardownRecognition(true);
    const sessionId = ++this.sessionSeq;
    let rec: any;

    try {
      if (this.recognitionFactory) {
        rec = this.recognitionFactory();
      } else {
        const SpeechRecognition =
          (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
        rec = new SpeechRecognition();
      }
    } catch {
      this.wantsListening = false;
      this.setListeningState(false);
      this.callbacks.onError?.(
        "Impossible d'initialiser le microphone. Vérifiez les permissions du navigateur.",
        "init-failed"
      );
      return false;
    }

    rec.lang = this.lang;
    rec.continuous = this.continuous;
    rec.interimResults = true;
    try {
      rec.maxAlternatives = 1;
    } catch {}

    this.recognition = rec;

    rec.onstart = () => {
      if (sessionId !== this.sessionSeq) return;
      this.setListeningState(true);
    };

    rec.onresult = (event: any) => {
      if (sessionId !== this.sessionSeq || !this.wantsListening) return;

      const { finalText, interimText } = reconstructTranscriptFromEventResults(event?.results);
      this.activeFinal = finalText;
      this.activeInterim = interimText;

      if (finalText || interimText) {
        this.consecutiveEmptyRestarts = 0;
      }

      const withFinal = joinDictatedText(this.baseText, finalText);
      const display = joinDictatedText(withFinal, interimText);

      this.callbacks.onTextChange(display, {
        baseText: this.baseText,
        finalText,
        interimText,
      });
    };

    rec.onerror = (event: any) => {
      if (sessionId !== this.sessionSeq) return;
      const code = String(event?.error || "unknown");
      const info = getSpeechErrorMessage(code);

      if (info.fatal) {
        this.wantsListening = false;
        this.clearRestartTimer();
        this.commitSessionOnce(sessionId, false);
        this.teardownRecognition(true);
        this.setListeningState(false);
        this.callbacks.onTextChange(this.baseText, {
          baseText: this.baseText,
          finalText: "",
          interimText: "",
        });
        if (info.message) {
          this.callbacks.onError?.(info.message, code);
        }
      }
    };

    rec.onend = () => {
      if (sessionId !== this.sessionSeq) return;
      this.recognition = null;

      const hadContentInSession = Boolean(this.activeFinal || this.activeInterim);
      const willAutoRestart =
        this.wantsListening &&
        this.continuous &&
        this.autoRestart &&
        (hadContentInSession || this.consecutiveEmptyRestarts < 2);

      // Toujours préserver le dernier segment dicté (y compris interim non finalisé avant pause Android)
      // grâce au dédoublonnage strict aux frontières lors d'un redémarrage automatique.
      this.commitSessionOnce(sessionId, true);

      this.callbacks.onTextChange(this.baseText, {
        baseText: this.baseText,
        finalText: "",
        interimText: "",
      });

      if (willAutoRestart) {
        if (!hadContentInSession) {
          this.consecutiveEmptyRestarts += 1;
        }
        this.clearRestartTimer();
        this.restartTimer = setTimeout(() => {
          if (this.wantsListening && sessionId === this.sessionSeq) {
            this.spawnSession();
          }
        }, 160);
      } else {
        this.wantsListening = false;
        this.setListeningState(false);
        this.emitSessionCompleteOnce();
      }
    };

    try {
      rec.start();
      return true;
    } catch {
      this.wantsListening = false;
      this.recognition = null;
      this.setListeningState(false);
      this.callbacks.onError?.(
        "Le microphone n'a pas pu démarrer. Réessayez dans un instant.",
        "start-failed"
      );
      return false;
    }
  }
}

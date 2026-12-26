import React, { useState, useRef, useEffect, useCallback } from "react";
import { useAuth } from "../firebase/AuthContext";
import { UserUsageState } from "../types";
import { cachedFetchJson, invalidateApiCache } from "../utils/apiCache";
import { getQuotaExhaustedOfficialMessage } from "../utils/quotaMessage";
import { mergeContinuationText } from "../utils/contentSanitizer";

type Source = { title: string; uri: string };
type Msg = {
  id: string;
  role: "user" | "model";
  text: string;
  time: string;
  sources?: Source[];
  error?: boolean;
  isQuota?: boolean;
  retryPrompt?: string;
  partialText?: string;
};

const FREE_LIMIT = 20;
const MAX_HISTORY = 6;

const SUGGESTIONS = [
  "Qui préside l'AES actuellement ?",
  "Que s'est-il passé hier dans l'AES ?",
  "Bilan des 7 derniers jours au Burkina Faso",
  "Date exacte du traité créant la Confédération de l'AES ?",
  "Actualité internationale : situation au Moyen-Orient aujourd'hui",
];

function getVerificationBadge(text: string): { label: string; color: string; bg: string; border: string } | null {
  if (text.includes("[CONFIRMÉ]")) {
    return { label: "CONFIRMÉ", color: "#0b8a45", bg: "#eafaf1", border: "#28a745" };
  }
  if (text.includes("[ANNONCÉ OFFICIELLEMENT]")) {
    return { label: "ANNONCÉ OFFICIELLEMENT", color: "#0a58ca", bg: "#e7f1ff", border: "#0d6efd" };
  }
  if (text.includes("[EN ATTENTE DE CONFIRMATION]")) {
    return { label: "EN ATTENTE DE CONFIRMATION", color: "#b57a05", bg: "#fff9e6", border: "#f5c518" };
  }
  if (text.includes("[INFORMATION NON VÉRIFIÉE]")) {
    return { label: "INFORMATION NON VÉRIFIÉE", color: "#b54d05", bg: "#fff3eb", border: "#fd7e14" };
  }
  if (text.includes("[FAUX OU DÉMENTI]")) {
    return { label: "FAUX OU DÉMENTI", color: "#d6282b", bg: "#fdf1f1", border: "#d6282b" };
  }
  return null;
}

const nowTime = () =>
  new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

const uid = () => Math.random().toString(36).slice(2);

interface PureChatMessageRowProps {
  message: Msg;
  index: number;
  onRetry: (prompt: string) => void;
  onContinue: (msg: Msg) => void;
  onListen: (text: string) => void;
  onRegenerate: (index: number) => void;
  onCopy: (text: string) => void;
  onShareWhatsApp: (text: string) => void;
}

const PureChatMessageRow = React.memo<PureChatMessageRowProps>(
  ({ message: m, index: i, onRetry, onContinue, onListen, onRegenerate, onCopy, onShareWhatsApp }) => {
    if (m.role === "user") {
      return (
        <div className="vn-row vn-row-user">
          <div className="vn-bubble vn-user">
            <div className="vn-meta">Vous · {m.time}</div>
            {m.text}
          </div>
        </div>
      );
    }

    const badge = getVerificationBadge(m.text);
    return (
      <div className="vn-row">
        <div className={"vn-bubble vn-bot" + (m.error ? " vn-err" : "")}>
          <div className="vn-meta">Veenem · {m.time}</div>
          {badge && (
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "2px 8px",
                borderRadius: "6px",
                background: badge.bg,
                border: `1px solid ${badge.border}`,
                color: badge.color,
                fontSize: "11px",
                fontWeight: 700,
                marginBottom: "8px",
              }}
            >
              {badge.label}
            </div>
          )}
          <div className="vn-text">{m.text}</div>

          {m.sources && m.sources.length > 0 && (
            <div className="vn-sources">
              <span>Sources :</span>
              {m.sources.map((s) => (
                <a key={s.uri} href={s.uri} target="_blank" rel="noreferrer">
                  {s.title}
                </a>
              ))}
            </div>
          )}

          {(m.retryPrompt || m.partialText) && (
            <div className="vn-actions">
              <button onClick={() => (m.partialText ? onContinue(m) : onRetry(m.retryPrompt!))}>
                {m.partialText ? "Poursuivre" : "Réessayer"}
              </button>
            </div>
          )}

          {!m.error && !m.isQuota && m.text && (
            <div className="vn-actions">
              <button onClick={() => onListen(m.text)}>Écouter</button>
              <button onClick={() => onRegenerate(i)}>Régénérer</button>
              <button onClick={() => onCopy(m.text)}>Copier</button>
              <button onClick={() => onShareWhatsApp(m.text)}>WhatsApp</button>
            </div>
          )}
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.message === next.message &&
    prev.index === next.index
);

interface VeenemPureChatProps {
  onToggleFullMode?: () => void;
}

export const VeenemPureChat: React.FC<VeenemPureChatProps> = ({ onToggleFullMode }) => {
  const { user, profile } = useAuth();
  const [messages, setMessages] = useState<Msg[]>([]);
  const messagesRef = useRef<Msg[]>(messages);
  messagesRef.current = messages;
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [usageState, setUsageState] = useState<UserUsageState | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const feedRef = useRef<HTMLElement>(null);
  const isNearBottomRef = useRef(true);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<"user" | "timeout" | null>(null);
  const cache = useRef<Map<string, { text: string; sources: Source[]; t: number }>>(new Map());

  const refreshUsage = useCallback(async (force = false) => {
    try {
      const effectiveUid = user?.uid || "anonymous_user";
      const emailQ = user?.email ? `&userEmail=${encodeURIComponent(user.email)}` : "";
      const data = await cachedFetchJson<{ success: boolean; usage: UserUsageState }>(
        `/api/usage/status?userId=${encodeURIComponent(effectiveUid)}${emailQ}`,
        { ttlMs: 15000, forceRefresh: force }
      );
      if (data?.success && data.usage) {
        setUsageState(data.usage);
      }
    } catch {}
  }, [user?.uid, user?.email]);

  useEffect(() => {
    refreshUsage(true);
    const onUsageUpdated = (e: Event) => {
      const detail = (e as CustomEvent<UserUsageState>).detail;
      if (detail) {
        setUsageState(detail);
      }
    };
    window.addEventListener("veenem-usage-updated", onUsageUpdated);
    return () => window.removeEventListener("veenem-usage-updated", onUsageUpdated);
  }, [refreshUsage]);

  const needsSearch = (q: string) =>
    !/^(bonjour|salut|bonsoir|merci|ok|d'accord|hello)\b/i.test(q.trim()) || q.length > 40;

  const handleFeedScroll = (e: React.UIEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distance < 90;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottomBtn(!nearBottom);
  };

  const scrollFeedToBottom = (smooth = true) => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    isNearBottomRef.current = true;
    setShowScrollBottomBtn(false);
  };

  useEffect(() => {
    if (!isNearBottomRef.current || !feedRef.current) return;
    const rafId = requestAnimationFrame(() => {
      if (isNearBottomRef.current && feedRef.current) {
        feedRef.current.scrollTop = feedRef.current.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [messages, loading]);

  async function ask(
    question: string,
    history: Msg[],
    onText: (t: string) => void,
    onStatus?: (s: string) => void
  ) {
    const useCache = !needsSearch(question) && history.length === 0 && question.trim().length >= 6;
    const key = question.toLowerCase().trim();
    const hit = useCache ? cache.current.get(key) : undefined;
    if (hit && Date.now() - hit.t < 10 * 60 * 1000) {
      onText(hit.text);
      return { text: hit.text, sources: hit.sources };
    }

    const formattedHistory = history
      .filter((m) => !m.error && !m.isQuota)
      .slice(-MAX_HISTORY)
      .map((m) => ({
        role: m.role === "model" ? "assistant" : "user",
        content: (m.partialText || m.text || "")
          .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
          .trim()
          .slice(0, 1400),
      }))
      .filter((m) => m.content.length > 0);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    abortReasonRef.current = null;

    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    const resetInactivityTimer = () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        abortReasonRef.current = "timeout";
        controller.abort();
      }, 30000);
    };
    resetInactivityTimer();

    const maxStreamTimer = setTimeout(() => {
      abortReasonRef.current = "timeout";
      controller.abort();
    }, 120000);

    let full = "";
    let streamInterrupted = false;
    const seen = new Set<string>();
    const sources: Source[] = [];

    try {
      const response = await fetch("/api/veenem/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: question,
          userMessage: question,
          userId: user?.uid || "anonymous_user",
          userEmail: user?.email || undefined,
          history: formattedHistory,
          mode: "chat",
          needsSearch: needsSearch(question),
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 429) {
          let errJson: any = null;
          try {
            errJson = await response.json();
          } catch {}
          if (errJson?.usage) {
            setUsageState(errJson.usage);
            invalidateApiCache("/api/usage/status");
            window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: errJson.usage }));
          }
          if (errJson?.userQuotaExhausted || errJson?.type === "quota_exceeded" || errJson?.error === "QUOTA_EXCEEDED" || errJson?.error === "QUOTA_EXHAUSTED") {
            throw new Error("QUOTA_EXCEEDED");
          }
        }
        throw new Error(`Erreur réseau (${response.status})`);
      }

      if (!response.body) {
        throw new Error("Flux indisponible");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamEnded = false;
      let rafId: number | null = null;
      let throttleTimer: ReturnType<typeof setTimeout> | null = null;
      let lastFrameAt = 0;

      const scheduleTextFrame = () => {
        if (rafId !== null || throttleTimer !== null) return;
        const elapsed = performance.now() - lastFrameAt;
        const delay = Math.max(0, 36 - elapsed);
        if (delay <= 4) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            lastFrameAt = performance.now();
            onText(full);
          });
        } else {
          throttleTimer = setTimeout(() => {
            throttleTimer = null;
            rafId = requestAnimationFrame(() => {
              rafId = null;
              lastFrameAt = performance.now();
              onText(full);
            });
          }, delay);
        }
      };

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) return;

        const dataStr = trimmed.slice(5).trim();
        if (!dataStr) return;
        if (dataStr === "[DONE]" || dataStr === "[TERMINÉ]") {
          streamEnded = true;
          return;
        }

        let parsed: any = null;
        try {
          parsed = JSON.parse(dataStr);
        } catch {
          return;
        }

        if (parsed.type === "quota_exceeded" || parsed.error === "QUOTA_EXCEEDED") {
          throw new Error("QUOTA_EXCEEDED");
        }
        if (parsed.type === "interrupted") {
          streamInterrupted = true;
          return;
        }
        if (parsed.type === "provider_error") {
          throw new Error(parsed.error || "PROVIDER_BUSY");
        }
        if (parsed.error) {
          throw new Error(parsed.error);
        }

        if (parsed.type === "status" && parsed.message) {
          onStatus?.(parsed.message);
        } else if (parsed.type === "usage" && parsed.usage) {
          setUsageState(parsed.usage);
          invalidateApiCache("/api/usage/status");
          window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: parsed.usage }));
        } else if (parsed.type === "replace" && (parsed.text || parsed.texte)) {
          full = parsed.text || parsed.texte;
          scheduleTextFrame();
        } else if (parsed.type === "token" || parsed.text || parsed.texte) {
          const token = parsed.text || parsed.texte || "";
          if (token) {
            full += token;
            scheduleTextFrame();
          }
        } else if (parsed.type === "sources" && Array.isArray(parsed.sources)) {
          for (const s of parsed.sources) {
            const uri = s.url || s.uri;
            if (uri && !seen.has(uri)) {
              seen.add(uri);
              sources.push({
                uri,
                title: s.name || s.title || uri,
              });
            }
          }
        }
      };

      try {
        while (!streamEnded) {
          const { done, value } = await reader.read();
          if (done) break;

          resetInactivityTimer();
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            processLine(line);
            if (streamEnded) break;
          }
        }

        buffer += decoder.decode();
        if (!streamEnded && buffer.trim()) {
          for (const line of buffer.split("\n")) {
            processLine(line);
            if (streamEnded) break;
          }
        }
      } finally {
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (throttleTimer !== null) clearTimeout(throttleTimer);
      }

      const text = full.trim();
      if (!text) {
        throw new Error("EMPTY_RESPONSE");
      }
      const result = {
        text: streamInterrupted ? `${text}\n\n⚠️ *La réponse a été interrompue en cours de route.*` : text,
        partialText: streamInterrupted ? text : undefined,
        interrupted: streamInterrupted,
        sources: sources.slice(0, 4),
      };
      if (useCache && !streamInterrupted) {
        cache.current.set(key, { ...result, t: Date.now() });
      }
      return result;
    } catch (err: any) {
      if (full.trim() && (err?.name === "AbortError" || abortReasonRef.current)) {
        const cleanPartial = full.trim();
        return {
          text:
            abortReasonRef.current === "user"
              ? `${cleanPartial}\n\n*(Génération arrêtée par l'utilisateur)*`
              : `${cleanPartial}\n\n⚠️ *La réponse a été interrompue en cours de route.*`,
          partialText: abortReasonRef.current !== "user" ? cleanPartial : undefined,
          sources: sources.slice(0, 4),
          interrupted: abortReasonRef.current !== "user",
        };
      }
      throw err;
    } finally {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      clearTimeout(maxStreamTimer);
    }
  }

  async function send(text?: string) {
    const question = (text ?? input).trim();
    if (!question || loading) return;

    if (usageState && !usageState.isUnlimited && usageState.remainingQuestions <= 0) {
      setMessages((m) => [
        ...m,
        {
          id: uid(),
          role: "model",
          text: getQuotaExhaustedOfficialMessage(user, profile),
          time: nowTime(),
          isQuota: true,
        },
      ]);
      return;
    }

    const history = messages;
    const botId = uid();
    let started = false;

    isNearBottomRef.current = true;
    setShowScrollBottomBtn(false);
    setMessages((m) => [...m, { id: uid(), role: "user", text: question, time: nowTime() }]);
    setInput("");
    setLoading(true);

    try {
      const res: any = await ask(question, history, (t) => {
        if (!started) {
          started = true;
          setLoading(false);
          setMessages((m) => [...m, { id: botId, role: "model", text: t, time: nowTime() }]);
        } else {
          setMessages((m) => m.map((x) => (x.id === botId ? { ...x, text: t } : x)));
        }
      });

      if (!started) {
        setMessages((m) => [
          ...m,
          {
            id: botId,
            role: "model",
            text: res.text,
            partialText: res.partialText,
            sources: res.sources,
            time: nowTime(),
            retryPrompt: res.interrupted
              ? "La réponse précédente a été interrompue. Poursuis exactement là où tu t'es arrêté, sans répéter le début."
              : undefined,
          },
        ]);
      } else {
        setMessages((m) =>
          m.map((x) =>
            x.id === botId
              ? {
                  ...x,
                  text: res.text,
                  partialText: res.partialText,
                  sources: res.sources,
                  retryPrompt: res.interrupted
                    ? "La réponse précédente a été interrompue. Poursuis exactement là où tu t'es arrêté, sans répéter le début."
                    : undefined,
                }
              : x
          )
        );
      }
    } catch (e: any) {
      if (e?.name === "AbortError" && abortReasonRef.current === "user") {
        return;
      }
      const isQuota = e?.message === "QUOTA_EXCEEDED";
      // Conserver le brouillon de l'utilisateur en cas de saturation ou d'indisponibilité
      if (!isQuota && question) {
        setInput((prev) => (prev.trim() ? prev : question));
      }
      const errDetail = e?.message && e.message !== "EMPTY_RESPONSE" && e.message !== "AbortError"
        ? e.message
        : "Les moteurs d'intelligence connaissent une saturation momentanée. Aucune question n'a été décomptée et votre message est conservé — vous pouvez réessayer.";
      setMessages((m) => [
        ...m,
        {
          id: uid(),
          role: "model",
          text: isQuota ? getQuotaExhaustedOfficialMessage(user, profile) : errDetail,
          time: nowTime(),
          error: !isQuota,
          isQuota,
          retryPrompt: !isQuota ? question : undefined,
        },
      ]);
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
      abortReasonRef.current = null;
    }
  }

  function handleStop() {
    if (abortControllerRef.current) {
      abortReasonRef.current = "user";
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setLoading(false);
  }

  const handleRegenerate = useCallback((index: number) => {
    setMessages((prev) => {
      const question = prev[index - 1]?.text;
      if (question) {
        setTimeout(() => send(question), 0);
        return prev.slice(0, index - 1);
      }
      return prev;
    });
  }, []);

  const handleCopy = useCallback((text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
  }, []);

  const handleListen = useCallback((text: string) => {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "fr-FR";
    window.speechSynthesis.speak(u);
  }, []);

  const handleShareWhatsApp = useCallback((text: string) => {
    window.open("https://wa.me/?text=" + encodeURIComponent(text), "_blank");
  }, []);

  const handleRetryPrompt = useCallback((prompt: string) => {
    send(prompt);
  }, []);

  const continueMessage = async (msg: Msg) => {
    if (loading) return;
    const cleanPartial = (
      msg.partialText ||
      msg.text.replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
    ).trim();

    if (!cleanPartial) {
      if (msg.retryPrompt) send(msg.retryPrompt);
      return;
    }

    const currentMessages = messagesRef.current;
    const msgIdx = currentMessages.findIndex((m) => m.id === msg.id);
    if (msgIdx < 0) return;

    const priorHistory = currentMessages
      .slice(0, msgIdx)
      .filter((m) => !m.error && !m.isQuota)
      .slice(-4)
      .map((m) => ({
        role: m.role === "model" ? "assistant" : "user",
        content: (m.partialText || m.text || "")
          .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
          .trim()
          .slice(0, 1200),
      }))
      .filter((m) => m.content.length > 0);

    const historyWithPartial = [
      ...priorHistory,
      { role: "assistant", content: cleanPartial.slice(-3500) },
    ];

    setLoading(true);
    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, text: cleanPartial, retryPrompt: undefined } : m))
    );

    const controller = new AbortController();
    abortControllerRef.current = controller;
    abortReasonRef.current = null;

    let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
    const resetInactivityTimer = () => {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      inactivityTimer = setTimeout(() => {
        abortReasonRef.current = "timeout";
        controller.abort();
      }, 30000);
    };
    resetInactivityTimer();

    const maxStreamTimer = setTimeout(() => {
      abortReasonRef.current = "timeout";
      controller.abort();
    }, 120000);

    let continuation = "";
    let streamInterrupted = false;

    try {
      const response = await fetch("/api/veenem/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "La réponse précédente a été interrompue. Poursuis exactement là où tu t'es arrêté, sans répéter le début déjà rédigé.",
          userMessage: "Continue exactement là où la réponse s'est arrêtée.",
          isResume: true,
          userId: user?.uid || "anonymous_user",
          userEmail: user?.email || undefined,
          history: historyWithPartial,
          mode: "chat",
          needsSearch: false,
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        throw new Error(`Erreur réseau (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamEnded = false;

      const processLine = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith("data:")) return;
        const dataStr = trimmed.slice(5).trim();
        if (!dataStr) return;
        if (dataStr === "[DONE]" || dataStr === "[TERMINÉ]") {
          streamEnded = true;
          return;
        }
        let parsed: any = null;
        try {
          parsed = JSON.parse(dataStr);
        } catch {
          return;
        }
        if (parsed.type === "quota_exceeded" || parsed.error === "QUOTA_EXCEEDED") {
          throw new Error("QUOTA_EXCEEDED");
        }
        if (parsed.type === "interrupted") {
          streamInterrupted = true;
          return;
        }
        if (parsed.type === "provider_error" || parsed.error) {
          throw new Error(parsed.error || "PROVIDER_BUSY");
        }
        if (parsed.type === "usage" && parsed.usage) {
          setUsageState(parsed.usage);
          invalidateApiCache("/api/usage/status");
          window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: parsed.usage }));
        } else if (parsed.type === "replace" && (parsed.text || parsed.texte)) {
          continuation = parsed.text || parsed.texte;
        } else if (parsed.type === "token" || parsed.text || parsed.texte) {
          const token = parsed.text || parsed.texte || "";
          if (token) continuation += token;
        }
        if (continuation) {
          const liveMerged = mergeContinuationText(cleanPartial, continuation);
          setMessages((prev) => prev.map((x) => (x.id === msg.id ? { ...x, text: liveMerged } : x)));
        }
      };

      while (!streamEnded) {
        const { done, value } = await reader.read();
        if (done) break;
        resetInactivityTimer();
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          processLine(line);
          if (streamEnded) break;
        }
      }

      buffer += decoder.decode();
      if (!streamEnded && buffer.trim()) {
        for (const line of buffer.split("\n")) {
          processLine(line);
          if (streamEnded) break;
        }
      }

      const finalMerged = mergeContinuationText(cleanPartial, continuation.trim());
      setMessages((prev) =>
        prev.map((x) =>
          x.id === msg.id
            ? {
                ...x,
                text: streamInterrupted ? `${finalMerged}\n\n⚠️ *La réponse a été interrompue en cours de route.*` : finalMerged,
                partialText: streamInterrupted ? finalMerged : undefined,
                retryPrompt: streamInterrupted ? "Poursuis exactement là où tu t'es arrêté." : undefined,
              }
            : x
        )
      );
    } catch {
      const fallbackMerged = mergeContinuationText(cleanPartial, continuation.trim());
      setMessages((prev) =>
        prev.map((x) =>
          x.id === msg.id
            ? {
                ...x,
                text: `${fallbackMerged}\n\n⚠️ *La réponse a été interrompue en cours de route.*`,
                partialText: fallbackMerged,
                retryPrompt: "Poursuis exactement là où tu t'es arrêté.",
              }
            : x
        )
      );
    } finally {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      clearTimeout(maxStreamTimer);
      setLoading(false);
      abortControllerRef.current = null;
      abortReasonRef.current = null;
    }
  };

  const left = usageState ? usageState.remainingQuestions : FREE_LIMIT;
  const limit = usageState?.questionsLimit || FREE_LIMIT;
  const isBlocked = Boolean(usageState && !usageState.isUnlimited && usageState.remainingQuestions <= 0);

  return (
    <div className="vn-app">
      <style>{CSS}</style>

      <header className="vn-header">
        <div className="vn-logo" aria-hidden="true">
          V
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="vn-title">Veenem Express</div>
          <div className="vn-sub">BlocMonde TV 26 · information vérifiée</div>
        </div>
        {onToggleFullMode && (
          <button
            onClick={onToggleFullMode}
            className="vn-chip"
            style={{ fontSize: "12px", padding: "6px 10px", whiteSpace: "nowrap" }}
            title="Basculer vers le mode complet Studio / Multimodal"
          >
            Mode Studio
          </button>
        )}
      </header>

      <main ref={feedRef} onScroll={handleFeedScroll} className="vn-feed">
        {messages.length === 0 && (
          <div className="vn-empty">
            <p className="vn-empty-title">
              Posez votre question sur le Burkina Faso, l'AES ou l'actualité.
            </p>
            <div className="vn-chips">
              {SUGGESTIONS.map((s) => (
                <button key={s} className="vn-chip" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <PureChatMessageRow
            key={m.id}
            message={m}
            index={i}
            onRetry={handleRetryPrompt}
            onContinue={continueMessage}
            onListen={handleListen}
            onRegenerate={handleRegenerate}
            onCopy={handleCopy}
            onShareWhatsApp={handleShareWhatsApp}
          />
        ))}

        {loading && (
          <div className="vn-row">
            <div className="vn-bubble vn-bot vn-loading">
              Veenem recherche l'information…
            </div>
          </div>
        )}
        <div ref={endRef} />
        {showScrollBottomBtn && (
          <button
            type="button"
            onClick={() => scrollFeedToBottom(true)}
            className="vn-scroll-btn"
          >
            ↓ Nouvelle réponse
          </button>
        )}
      </main>

      <footer className="vn-footer">
        <div className="vn-inputbar">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            placeholder={
              isBlocked
                ? "Quota gratuit épuisé (0/20)"
                : "Posez votre question à Veenem"
            }
            aria-label="Votre question"
            disabled={loading || isBlocked}
          />
          {loading ? (
            <button className="vn-stop" onClick={handleStop}>
              Arrêter
            </button>
          ) : (
            <button
              className="vn-send"
              onClick={() => send()}
              disabled={!input.trim() || isBlocked}
            >
              Envoyer
            </button>
          )}
        </div>
        <div className="vn-quota">
          {usageState?.isUnlimited
            ? "Accès Illimité Actif"
            : `Questions gratuites restantes : ${left}/${limit}`}
        </div>
      </footer>
    </div>
  );
};

export default VeenemPureChat;

const CSS = `
.vn-app{--rouge:#d6282b;--vert:#0b8a45;--or:#f5c518;--encre:#1b1a17;--fond:#f6f5f1;--carte:#fff;--trait:#e2dfd6;
  font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--encre);background:var(--fond);
  flex:1;min-height:0;height:100%;display:flex;flex-direction:column;max-width:960px;margin:0 auto;width:100%;overflow:hidden;position:relative}
.vn-header{display:flex;gap:10px;align-items:center;padding:8px 14px;background:var(--carte);border-bottom:2px solid var(--vert);flex-shrink:0}
.vn-logo{width:32px;height:32px;border-radius:8px;background:var(--rouge);color:var(--or);display:grid;place-items:center;font-weight:800;font-size:18px;flex-shrink:0}
.vn-title{font-weight:700;font-size:15px}
.vn-sub{font-size:11px;color:#6b685f;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vn-feed{flex:1;min-height:0;overflow-y:auto;overscroll-behavior-y:contain;-webkit-overflow-scrolling:touch;touch-action:pan-y;padding:14px;display:flex;flex-direction:column;gap:14px}
.vn-scroll-btn{position:sticky;bottom:8px;align-self:center;background:#1b1a17;color:#fff;border:1px solid rgba(255,255,255,.2);border-radius:999px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;box-shadow:0 4px 12px rgba(0,0,0,.22);z-index:10}
.vn-empty{margin:auto 0;text-align:center}
.vn-empty-title{font-size:17px;margin:0 0 16px;line-height:1.4}
.vn-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
.vn-chip{border:1px solid var(--trait);background:var(--carte);border-radius:999px;padding:8px 13px;font-size:13px;cursor:pointer;color:var(--encre);transition:all 0.15s ease}
.vn-chip:hover{border-color:var(--vert);background:#f9fdfa}
.vn-row{display:flex}
.vn-row-user{justify-content:flex-end}
.vn-bubble{max-width:92%;padding:12px 14px;border-radius:14px;line-height:1.6;font-size:15px}
.vn-user{background:var(--encre);color:#fff;border-bottom-right-radius:4px}
.vn-bot{background:var(--carte);border:1px solid var(--trait);border-bottom-left-radius:4px}
.vn-err{border-color:var(--rouge);background:#fdf1f1}
.vn-meta{font-size:11px;opacity:.6;margin-bottom:4px}
.vn-text{white-space:pre-wrap}
.vn-loading{color:#6b685f;font-style:italic}
.vn-sources{margin-top:10px;padding-top:8px;border-top:1px solid var(--trait);font-size:12px;display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center}
.vn-sources span{color:#6b685f}
.vn-sources a{color:var(--vert);text-decoration:underline;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.vn-actions{margin-top:10px;display:flex;flex-wrap:wrap;gap:6px}
.vn-actions button{border:1px solid var(--trait);background:var(--fond);border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer;color:var(--encre);transition:all 0.15s ease}
.vn-actions button:hover{border-color:var(--vert);background:#fff}
.vn-footer{padding:8px 14px calc(8px + env(safe-area-inset-bottom));background:var(--carte);border-top:1px solid var(--trait)}
.vn-inputbar{display:flex;gap:8px}
.vn-inputbar input{flex:1;border:1px solid var(--trait);border-radius:12px;padding:10px 12px;font-size:16px;outline:none;background:var(--fond)}
.vn-inputbar input:focus{border-color:var(--vert)}
.vn-send{background:var(--vert);color:#fff;border:0;border-radius:12px;padding:0 16px;font-weight:600;cursor:pointer;transition:opacity 0.15s ease}
.vn-send:disabled{opacity:.45;cursor:not-allowed}
.vn-stop{background:var(--rouge);color:#fff;border:0;border-radius:12px;padding:0 14px;font-weight:600;cursor:pointer}
.vn-quota{font-size:11px;color:#6b685f;margin-top:5px}
button:focus-visible,input:focus-visible,a:focus-visible{outline:2px solid var(--or);outline-offset:2px}
`;

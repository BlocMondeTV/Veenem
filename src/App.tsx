import React, { useState, useEffect, useRef, Suspense, lazy } from "react";
import { Header } from "./components/Header";
import { VerticalMenu } from "./components/VerticalMenu";
import { HomeView } from "./components/HomeView";
import type { AttachedFilePayload, AttachedImageItem } from "./components/ChatView";
import { FloatingNotificationBanner } from "./components/FloatingNotificationBanner";
import { PWAInstallBanner } from "./components/PWAInstallBanner";
import { OfflineBanner } from "./components/OfflineBanner";
import { Footer } from "./components/Footer";
import { ChatMessage, InteractionMode, InternationalTopic } from "./types";
import type { BdiModuleId } from "./types/bdi";
import { SupportedLanguage } from "./i18n";
import { AuthProvider, useAuth } from "./firebase/AuthContext";
import { OfflineCache } from "./utils/offlineCache";
import { cachedFetchJson, invalidateApiCache } from "./utils/apiCache";
import { getQuotaExhaustedOfficialMessage } from "./utils/quotaMessage";
import { mergeContinuationText } from "./utils/contentSanitizer";
import { VeenemMigrationNotice } from "./components/VeenemMigrationNotice";
import { UpdateNotificationBanner } from "./components/UpdateNotificationBanner";

// Chargement différé (Lazy Loading) des espaces et modales secondaires pour optimiser le bundle initial
const ChatView = lazy(() => import("./components/ChatView").then(m => ({ default: m.ChatView })));
const FactCheckView = lazy(() => import("./components/FactCheckView").then(m => ({ default: m.FactCheckView })));
const CitizenReportView = lazy(() => import("./components/CitizenReportView").then(m => ({ default: m.CitizenReportView })));
const NewsSummaryView = lazy(() => import("./components/NewsSummaryView").then(m => ({ default: m.NewsSummaryView })));
const VideosView = lazy(() => import("./components/VideosView").then(m => ({ default: m.VideosView })));
const LiveDirectView = lazy(() => import("./components/LiveDirectView").then(m => ({ default: m.LiveDirectView })));
const CallsView = lazy(() => import("./components/CallsView").then(m => ({ default: m.CallsView })));
const VeilleAesView = lazy(() => import("./components/VeilleAesView").then(m => ({ default: m.VeilleAesView })));
const DashboardView = lazy(() => import("./components/DashboardView").then(m => ({ default: m.DashboardView })));
const SettingsView = lazy(() => import("./components/SettingsView").then(m => ({ default: m.SettingsView })));
const AboutView = lazy(() => import("./components/AboutView").then(m => ({ default: m.AboutView })));
const RedactionView = lazy(() => import("./components/RedactionView").then(m => ({ default: m.RedactionView })));
const SupervisionView = lazy(() => import("./components/SupervisionView").then(m => ({ default: m.SupervisionView })));
const CodeUniversalView = lazy(() => import("./components/CodeUniversalView").then(m => ({ default: m.CodeUniversalView })));
const BmtMultiplatformView = lazy(() => import("./components/BmtMultiplatformView").then(m => ({ default: m.BmtMultiplatformView })));
const AdminDashboardView = lazy(() => import("./components/AdminDashboardView").then(m => ({ default: m.AdminDashboardView })));
const DerniereMinuteView = lazy(() => import("./components/DerniereMinuteView").then(m => ({ default: m.DerniereMinuteView })));
const UserAlertsView = lazy(() => import("./components/UserAlertsView").then(m => ({ default: m.UserAlertsView })));
const DownloadView = lazy(() => import("./components/DownloadView").then(m => ({ default: m.DownloadView })));
const GuestJoinView = lazy(() => import("./components/GuestJoinView").then(m => ({ default: m.GuestJoinView })));
const WelcomeOnboardingModal = lazy(() => import("./components/WelcomeOnboardingModal").then(m => ({ default: m.WelcomeOnboardingModal })));
const AuthModal = lazy(() => import("./components/AuthModal").then(m => ({ default: m.AuthModal })));
const ChatArchivesModal = lazy(() => import("./components/ChatArchivesModal").then(m => ({ default: m.ChatArchivesModal })));
const SuggestionModal = lazy(() => import("./components/SuggestionModal").then(m => ({ default: m.SuggestionModal })));
const RatingModal = lazy(() => import("./components/RatingModal").then(m => ({ default: m.RatingModal })));
const SubscriptionModal = lazy(() => import("./components/SubscriptionModal").then(m => ({ default: m.SubscriptionModal })));
const ShareModal = lazy(() => import("./components/ShareModal").then(m => ({ default: m.ShareModal })));
const CommunityEngageModal = lazy(() => import("./components/CommunityEngageModal").then(m => ({ default: m.CommunityEngageModal })));
const PhotoStudioView = lazy(() => import("./components/PhotoStudioView").then(m => ({ default: m.PhotoStudioView })));
const VeenemImageAiView = lazy(() => import("./components/VeenemImageAiView").then(m => ({ default: m.VeenemImageAiView })));
const VeenemPureChat = lazy(() => import("./components/VeenemPureChat").then(m => ({ default: m.VeenemPureChat })));
const VeenemRechercheAlertesView = lazy(() => import("./components/VeenemRechercheAlertesView").then(m => ({ default: m.VeenemRechercheAlertesView })));
const AesMediaWatchView = lazy(() => import("./components/AesMediaWatchView").then(m => ({ default: m.AesMediaWatchView })));
const UpdatesCenterView = lazy(() => import("./components/UpdatesCenterView").then(m => ({ default: m.UpdatesCenterView })));
const PodcastsReplaysView = lazy(() => import("./components/PodcastsReplaysView").then(m => ({ default: m.PodcastsReplaysView })));
const MultilingualTranslationView = lazy(() => import("./components/MultilingualTranslationView").then(m => ({ default: m.MultilingualTranslationView })));
const BdiWorkspaceView = lazy(() => import("./components/BdiWorkspaceView").then(m => ({ default: m.BdiWorkspaceView })));

const ViewFallback = () => (
  <div className="flex-1 flex flex-col items-center justify-center p-8 text-stone-500 min-h-[40vh]">
    <div className="w-6 h-6 border-2 border-stone-300 border-t-[#009E49] rounded-full animate-spin mb-2" />
    <span className="text-xs font-medium">Chargement de l'espace...</span>
  </div>
);

export type UserRoleMode = "public" | "journalist";

const buildInitialMessage = (_lang: SupportedLanguage): ChatMessage => {
  return {
    id: "msg-welcome",
    role: "assistant",
    content: `Bienvenue sur **VEENEM**, l'intelligence au service de l'information.\nComment puis-je vous aider aujourd'hui ?\n\n*BlocMonde TV 26 — BMT26*`,
    timestamp: "En direct",
    createdAtMs: Date.now(),
    source: "Rédaction Centrale BlocMonde TV 26",
    categoryType: "SOURCE_OFFICIELLE_BMT26",
  };
};

const getInitialTab = (): string => {
  if (typeof window !== "undefined") {
    if (window.location.pathname.startsWith("/download")) {
      return "download";
    }
    if (window.location.pathname.startsWith("/dashboard")) {
      return "dashboard";
    }
    if (
      window.location.pathname.startsWith("/live/guest-join") ||
      window.location.pathname.startsWith("/guest-join")
    ) {
      return "guest_join";
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("token")) {
      return "guest_join";
    }
    if (params.get("invitation")) {
      return "guest_join";
    }
    const tabParam = params.get("tab");
    if (tabParam) return tabParam;

    try {
      const savedTab = sessionStorage.getItem("bmt26_active_tab");
      if (savedTab) return savedTab;
    } catch {}
  }
  return "home";
};

function AppContent() {
  const { user, profile, role, setUserRoleState, setAuthModalOpen } = useAuth();
  const [activeTab, setActiveTab] = useState<string>(getInitialTab);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [userRole, setUserRole] = useState<UserRoleMode>("public");
  const [language, setLanguage] = useState<SupportedLanguage>("fr");
  const [selectedMode, setSelectedMode] = useState<InteractionMode>("chat");
  const [suggestionModalOpen, setSuggestionModalOpen] = useState<boolean>(false);
  const [ratingModalOpen, setRatingModalOpen] = useState<boolean>(false);
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState<boolean>(false);
  const [platformShareModalOpen, setPlatformShareModalOpen] = useState<boolean>(false);
  const [communityModalOpen, setCommunityModalOpen] = useState<boolean>(false);
  const [communityModalTab, setCommunityModalTab] = useState<"follow" | "collaborator">("follow");
  const [isHeaderRetracted, setIsHeaderRetracted] = useState<boolean>(false);
  const [imageAiPrefillPrompt, setImageAiPrefillPrompt] = useState<string>("");
  const [imageAiArticleContext, setImageAiArticleContext] = useState<{ title?: string; category?: string } | undefined>(undefined);
  const [hasUpdateAvailable, setHasUpdateAvailable] = useState<boolean>(false);
  const [draftRestoreSignal, setDraftRestoreSignal] = useState<{ text: string; key: number } | null>(null);
  const authRedirectDone = useRef<boolean>(false);

  const handleOpenImageAi = (promptText: string, context?: { title?: string; category?: string }) => {
    setImageAiPrefillPrompt(promptText);
    setImageAiArticleContext(context);
    handleSelectTab("image_ai");
  };

  const handleAppendMessage = (msg: ChatMessage) => {
    setMessages((prev) => {
      const updated = [...prev, msg];
      OfflineCache.saveChatMessages(updated);
      return updated;
    });
  };
  
  // Track user session telemetry & preload ChatView on idle without blocking initial paint
  useEffect(() => {
    const idleTimer = setTimeout(() => {
      import("./components/ChatView").catch(() => {});
    }, 1500);
    const timer = setTimeout(() => {
      fetch("/api/stats/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isGuest: !user }),
      }).catch(() => {});
      if (user && !user.isAnonymous) {
        fetch("/api/community/users/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ uid: user.uid }),
        }).catch(() => {});
      }
    }, 4000);
    const perfTimer = setTimeout(() => {
      try {
        if (typeof performance !== "undefined" && performance.getEntriesByType) {
          const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
          const paintEntries = performance.getEntriesByType("paint") || [];
          const fcpEntry = paintEntries.find((p) => p.name === "first-contentful-paint");
          if (nav) {
            const loadTimeMs = Math.round(
              nav.loadEventEnd > 0 ? nav.loadEventEnd - nav.startTime : nav.domContentLoadedEventEnd - nav.startTime
            );
            const ttfbMs = Math.round(nav.responseStart - nav.requestStart);
            const fcpMs = fcpEntry ? Math.round(fcpEntry.startTime) : 0;
            if (loadTimeMs > 0 && loadTimeMs < 120000) {
              const payload = JSON.stringify({ loadTimeMs, ttfbMs: Math.max(0, ttfbMs), fcpMs });
              if (navigator.sendBeacon) {
                navigator.sendBeacon("/api/telemetry/client-perf", new Blob([payload], { type: "application/json" }));
              } else {
                fetch("/api/telemetry/client-perf", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: payload,
                  keepalive: true,
                }).catch(() => {});
              }
            }
          }
        }
      } catch {}
    }, 2500);
    return () => {
      clearTimeout(idleTimer);
      clearTimeout(timer);
      clearTimeout(perfTimer);
    };
  }, [user]);

  // Support navigation retour Android physique / gestuelle (popstate)
  useEffect(() => {
    if (typeof window === "undefined") return;

    // Enregistrer l'état initial dans l'historique
    const params = new URLSearchParams(window.location.search);
    const initialTab = params.get("tab") || "home";
    window.history.replaceState({ tab: initialTab }, "", window.location.href);

    const handlePopState = (e: PopStateEvent) => {
      if (e.state && typeof e.state.tab === "string") {
        setActiveTab(e.state.tab);
        try {
          sessionStorage.setItem("bmt26_active_tab", e.state.tab);
        } catch {}
      } else {
        const currentParams = new URLSearchParams(window.location.search);
        const urlTab = currentParams.get("tab") || "home";
        setActiveTab(urlTab);
      }
      window.scrollTo({ top: 0, behavior: "auto" });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    window.addEventListener("popstate", handlePopState);

    if (typeof window !== "undefined") {
      try {
        const utm = new URLSearchParams(window.location.search).get("utm_campaign");
        if (utm && !sessionStorage.getItem(`veenem_utm_${utm}`)) {
          sessionStorage.setItem(`veenem_utm_${utm}`, "1");
          fetch("/api/public/analytics/conversion", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ utmCampaign: utm, event: "visit" }),
          }).catch(() => {});
        }
      } catch {}
    }

    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Sync active tab with browser URL history without unexpected page reloads
  const handleSelectTab = (tab: string, pushHistory = true) => {
    setActiveTab(tab);
    if (typeof window !== "undefined") {
      try {
        sessionStorage.setItem("bmt26_active_tab", tab);
      } catch {}
      const url = new URL(window.location.href);
      if (tab === "home") {
        url.pathname = "/";
        url.searchParams.delete("tab");
      } else if (tab === "download") {
        url.pathname = "/download";
        url.searchParams.delete("tab");
      } else if (tab === "dashboard") {
        url.pathname = "/dashboard";
        url.searchParams.delete("tab");
      } else {
        url.pathname = "/";
        url.searchParams.set("tab", tab);
      }
      if (pushHistory) {
        window.history.pushState({ tab }, "", url.toString());
      } else {
        window.history.replaceState({ tab }, "", url.toString());
      }
      window.scrollTo({ top: 0, behavior: "auto" });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  };

  // Orientation automatique de l'utilisateur authentifié vers son tableau de bord principal
  useEffect(() => {
    if (user && !authRedirectDone.current) {
      authRedirectDone.current = true;
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const hasExplicitTab = params.has("tab");
        const isSpecialPath =
          window.location.pathname.startsWith("/download") ||
          window.location.pathname.includes("guest-join");
        const savedTab = sessionStorage.getItem("bmt26_active_tab");

        // Si l'utilisateur arrive sans tab spécifique ou vient de se connecter, le diriger vers le tableau de bord
        if (!hasExplicitTab && !isSpecialPath && (!savedTab || savedTab === "home")) {
          handleSelectTab("dashboard", false);
        }
      }
    }
  }, [user]);

  // Initialize messages from offline cache
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      if (typeof window !== "undefined") {
        localStorage.removeItem("bmt26_offline_chat");
      }
    } catch {}
    const cached = OfflineCache.loadChatMessages();
    if (cached && cached.length > 0) {
      const sanitized = cached
        .filter((m) => (m.content && m.content.trim().length > 0) || m.role === "user")
        .map((m) => {
          if (m.id === "msg-welcome" || m.id.startsWith("msg-welcome")) {
            return buildInitialMessage("fr");
          }
          return {
            ...m,
            isStreaming: false,
            thinkingStatus: undefined,
          };
        });
      if (sanitized.length > 0) return sanitized;
    }
    const welcome = buildInitialMessage("fr");
    OfflineCache.saveChatMessages([welcome]);
    return [welcome];
  });

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const abortReasonRef = useRef<"user" | "timeout" | null>(null);
  const [factCheckQuery, setFactCheckQuery] = useState<string>("");
  const [conversationId, setConversationId] = useState<string>(() => `conv-${Date.now()}`);
  const [lastVerificationResult, setLastVerificationResult] = useState<{
    claim: string;
    analysis: string;
  } | null>(null);

  // Sync role from Firebase Auth Profile
  useEffect(() => {
    if (role === "journalist" || role === "supervisor") {
      setUserRole("journalist");
    } else {
      setUserRole("public");
    }
  }, [role]);

  // Synchronize news into offline cache in the background after initial render
  useEffect(() => {
    let timer: any = null;
    const syncCacheBackground = async (forceRefresh = false) => {
      try {
        const isLow =
          typeof navigator !== "undefined" &&
          Boolean(
            (navigator as any).connection?.saveData ||
              ["slow-2g", "2g", "3g"].includes(String((navigator as any).connection?.effectiveType || "").toLowerCase())
          );
        const url = isLow ? "/api/bmt/contents?compact=1&limit=40" : "/api/bmt/contents?limit=80";
        const data = await cachedFetchJson<{ success: boolean; contents: any[] }>(
          url,
          { ttlMs: 60000, forceRefresh }
        );
        if (data?.success && Array.isArray(data.contents)) {
          OfflineCache.saveNews(data.contents);
        }
      } catch (e) {
        // Quiet fallback to existing local cache
      }
    };

    if (typeof navigator !== "undefined" && navigator.onLine) {
      timer = setTimeout(() => syncCacheBackground(false), 3000);
    }

    const onNewsUpdated = () => {
      if (typeof navigator !== "undefined" && navigator.onLine) {
        void syncCacheBackground(true);
      }
    };
    window.addEventListener("veenem-news-updated", onNewsUpdated);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener("veenem-news-updated", onNewsUpdated);
    };
  }, []);

  const handleLanguageChange = (newLang: SupportedLanguage) => {
    setLanguage(newLang);
    if (messages.length === 1 && messages[0].id.startsWith("msg-welcome")) {
      setMessages([buildInitialMessage(newLang)]);
    }
  };

  const handleSendMessage = async (
    text: string,
    modeOverride?: InteractionMode,
    topic?: InternationalTopic,
    attachedFile?: AttachedFilePayload,
    attachedImages?: AttachedImageItem[]
  ) => {
    const hasImages = Array.isArray(attachedImages) && attachedImages.length > 0;
    if ((!text.trim() && !attachedFile && !hasImages) || isLoading) return;

    const currentMode = modeOverride || selectedMode || "chat";
    const isFactCheck = currentMode === "verify";

    const userMessageId = `user-${Date.now()}`;
    const userMsg: ChatMessage = {
      id: userMessageId,
      role: "user",
      content:
        text ||
        (attachedFile
          ? `[Document joint : ${attachedFile.name}]`
          : hasImages
          ? `[${attachedImages.length} image${attachedImages.length > 1 ? "s" : ""} jointe${attachedImages.length > 1 ? "s" : ""} pour analyse]`
          : ""),
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      createdAtMs: Date.now(),
      isFactCheck,
      fileAttachment: attachedFile
        ? {
            name: attachedFile.name,
            type: attachedFile.type,
            size: attachedFile.size,
          }
        : undefined,
      images: hasImages
        ? attachedImages.map((img) => ({
            name: img.name,
            url: img.dataUrl,
            size: img.size,
            type: img.mimeType,
          }))
        : undefined,
    };

    const updatedMessages = [...messages, userMsg];
    const historyPayload = messages
      .filter((m) => m.id !== "msg-welcome" && !m.id.startsWith("msg-welcome") && !m.isError && !m.isQuotaMessage)
      .slice(-6)
      .map((m) => ({
        role: m.role,
        content: (m.partialContent || m.content || "")
          .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
          .trim()
          .slice(0, 1400),
      }))
      .filter((m) => m.content.length > 0);

    const assistantMsgId = `veenem-${Date.now()}`;
    const initialAssistantMsg: ChatMessage = {
      id: assistantMsgId,
      role: "assistant",
      content: "",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      createdAtMs: Date.now(),
      source: "Rédaction Centrale BlocMonde TV 26",
      isStreaming: true,
      originalPrompt: text,
    };

    setMessages([...updatedMessages, initialAssistantMsg]);
    setIsLoading(true);

    let accumulatedContent = "";
    let receivedSources: any[] = [];
    let receivedMedia: any = null;
    let streamErrorMessage: string | null = null;
    let streamInterruptedByServer = false;

    if (abortControllerRef.current) {
      abortReasonRef.current = "user";
      abortControllerRef.current.abort();
    }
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

    try {
      const response = await fetch("/api/veenem/stream", {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: text,
          userMessage: text,
          mode: currentMode,
          topic,
          language,
          history: historyPayload,
          conversationId,
          userId: user?.uid || "anonymous_user",
          userEmail: user?.email || undefined,
          file: attachedFile,
          imageBase64: hasImages ? attachedImages[0].base64 : attachedFile?.inlineData?.data,
          mimeType: hasImages ? attachedImages[0].mimeType : attachedFile?.inlineData?.mimeType,
          images: hasImages
            ? attachedImages.map((img) => ({
                name: img.name,
                mimeType: img.mimeType,
                data: img.base64,
                size: img.size,
              }))
            : undefined,
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          let errJson: any = null;
          try {
            errJson = await response.json();
          } catch {}
          if (errJson?.usage) {
            invalidateApiCache("/api/usage/status");
            window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: errJson.usage }));
          }
          if (
            errJson?.userQuotaExhausted ||
            errJson?.type === "quota_exceeded" ||
            errJson?.error === "QUOTA_EXCEEDED" ||
            errJson?.error === "QUOTA_EXHAUSTED"
          ) {
            throw new Error("QUOTA_EXCEEDED");
          }
        }
        throw new Error(`SERVER_ERROR_${response.status}`);
      }

      if (response.body) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let sseBuffer = "";
        let streamEnded = false;
        let rafId: number | null = null;
        let throttleTimer: ReturnType<typeof setTimeout> | null = null;
        let lastRenderTime = 0;
        let pendingStatus: string | undefined = undefined;

        const commitStreamFrame = () => {
          lastRenderTime = performance.now();
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: accumulatedContent,
                    isStreaming: true,
                    sources: receivedSources.length > 0 ? receivedSources : m.sources,
                    media: receivedMedia || m.media,
                    thinkingStatus: pendingStatus,
                  }
                : m
            )
          );
        };

        const scheduleBatchRender = () => {
          if (rafId !== null || throttleTimer !== null) return;
          const elapsed = performance.now() - lastRenderTime;
          const delay = Math.max(0, 36 - elapsed);
          if (delay <= 4) {
            rafId = requestAnimationFrame(() => {
              rafId = null;
              commitStreamFrame();
            });
          } else {
            throttleTimer = setTimeout(() => {
              throttleTimer = null;
              rafId = requestAnimationFrame(() => {
                rafId = null;
                commitStreamFrame();
              });
            }, delay);
          }
        };

        const processSseLine = (rawLine: string) => {
          const trimmed = rawLine.trim();
          if (!trimmed || !trimmed.startsWith("data:")) return;

          const dataPart = trimmed.slice(5).trim();
          if (!dataPart) return;
          if (dataPart === "[TERMINÉ]" || dataPart === "[DONE]") {
            streamEnded = true;
            return;
          }

          let parsed: any = null;
          try {
            parsed = JSON.parse(dataPart);
          } catch {
            // Ignorer les fragments non-JSON isolés sans casser le flux
            if (!dataPart.startsWith("{")) {
              accumulatedContent += dataPart;
              scheduleBatchRender();
            }
            return;
          }

          if (parsed.error === "QUOTA_EXCEEDED" || parsed.type === "quota_exceeded") {
            if (parsed.usage) {
              invalidateApiCache("/api/usage/status");
              window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: parsed.usage }));
            }
            throw new Error("QUOTA_EXCEEDED");
          }
          if (parsed.type === "interrupted") {
            streamInterruptedByServer = true;
            pendingStatus = undefined;
            scheduleBatchRender();
            return;
          }
          if (parsed.type === "provider_error") {
            const errMsg = String(parsed.error || "Les moteurs d'intelligence connaissent une saturation momentanée.");
            streamErrorMessage = errMsg;
            throw new Error(errMsg);
          }
          if (parsed.error || parsed.erreur) {
            const errMsg = String(parsed.error || parsed.erreur);
            streamErrorMessage = errMsg;
            throw new Error(errMsg);
          }

          // Synchronisation immédiate du compteur réel de questions
          if (parsed.type === "usage" && parsed.usage) {
            invalidateApiCache("/api/usage/status");
            window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: parsed.usage }));
          }

          // Traitement des statuts de réflexion/recherche en direct
          if (parsed.type === "status" && parsed.message) {
            pendingStatus = parsed.message;
            scheduleBatchRender();
          }

          // Traitement des sources vérifiées en direct
          if (parsed.type === "sources" && Array.isArray(parsed.sources)) {
            receivedSources = parsed.sources;
            scheduleBatchRender();
          }

          // Traitement de média image généré en direct
          if (parsed.type === "image" && parsed.media) {
            receivedMedia = parsed.media;
            scheduleBatchRender();
          }

          // Normalisation lexicale de fin de flux si une expression était coupée entre 2 chunks
          if (parsed.type === "replace" && (parsed.text || parsed.texte)) {
            accumulatedContent = parsed.text || parsed.texte;
            pendingStatus = undefined;
            scheduleBatchRender();
            return;
          }

          // Traitement des tokens textuels
          const chunk = parsed.texte || parsed.text || (parsed.type === "token" ? parsed.text : "");
          if (chunk) {
            accumulatedContent += chunk;
            pendingStatus = undefined;
            scheduleBatchRender();
          }
        };

        try {
          while (!streamEnded) {
            const { value, done } = await reader.read();
            if (done) break;

            resetInactivityTimer();
            sseBuffer += decoder.decode(value, { stream: true });
            const lines = sseBuffer.split("\n");
            sseBuffer = lines.pop() ?? "";

            for (const line of lines) {
              processSseLine(line);
              if (streamEnded) break;
            }
          }

          // Vider le décodeur et traiter toute dernière ligne complète en attente
          sseBuffer += decoder.decode();
          if (!streamEnded && sseBuffer.trim()) {
            for (const line of sseBuffer.split("\n")) {
              processSseLine(line);
              if (streamEnded) break;
            }
          }
        } finally {
          if (rafId !== null) {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          if (throttleTimer !== null) {
            clearTimeout(throttleTimer);
            throttleTimer = null;
          }
        }
      }

      const cleanAccumulated = accumulatedContent.trim();
      if (streamInterruptedByServer && cleanAccumulated.length > 0) {
        const partialMsg: ChatMessage = {
          id: assistantMsgId,
          role: "assistant",
          content: `${cleanAccumulated}\n\n⚠️ *La réponse a été interrompue en cours de route.*`,
          partialContent: cleanAccumulated,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          createdAtMs: Date.now(),
          source: "Rédaction Centrale BlocMonde TV 26",
          isStreaming: false,
          isInterrupted: true,
          sources: receivedSources.length > 0 ? receivedSources : undefined,
          media: receivedMedia || undefined,
          originalPrompt: text,
        };
        const partialMessages = [...updatedMessages, partialMsg];
        setMessages(partialMessages);
        OfflineCache.saveChatMessages(partialMessages);
        return;
      }

      const replyContent =
        cleanAccumulated ||
        "Je vérifie avec la rédaction de BlocMonde TV 26.\n\n🌐Veenem, l'intelligence au service de l'information. — BlocMonde TV 26";

      const finalAssistantMsg: ChatMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: replyContent,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        createdAtMs: Date.now(),
        source: "Rédaction Centrale BlocMonde TV 26",
        isStreaming: false,
        isInterrupted: false,
        sources: receivedSources.length > 0 ? receivedSources : undefined,
        media: receivedMedia || undefined,
        originalPrompt: text,
      };

      const finalMessages = [...updatedMessages, finalAssistantMsg];
      setMessages(finalMessages);
      OfflineCache.saveChatMessages(finalMessages);

      // Cloud Firestore Persistence (non-blocking, lazy-loaded)
      if (user) {
        import("./firebase/index")
          .then(({ saveConversationToFirestore }) =>
            saveConversationToFirestore(
              user.uid,
              conversationId,
              text.slice(0, 50) || "Discussion Veenem",
              [
                {
                  id: userMsg.id,
                  role: "user",
                  content: userMsg.content,
                  timestamp: userMsg.timestamp,
                },
                {
                  id: finalAssistantMsg.id,
                  role: "assistant",
                  content: finalAssistantMsg.content,
                  timestamp: finalAssistantMsg.timestamp,
                  source: finalAssistantMsg.source,
                },
              ]
            )
          )
          .catch(() => {});
      }

      if (isFactCheck) {
        setLastVerificationResult({
          claim: text,
          analysis: replyContent,
        });
      }
    } catch (err: any) {
      console.warn("Erreur streaming Veenem:", err);
      const isQuota = err?.message === "QUOTA_EXCEEDED";
      const isUserAborted = abortReasonRef.current === "user";
      const isTimeoutAborted = abortReasonRef.current === "timeout";

      // Si l'utilisateur a appuyé sur "Arrêter" et du contenu existe, le conserver proprement sans mention d'erreur
      if (isUserAborted && accumulatedContent.trim().length > 0) {
        const finalAssistantMsg: ChatMessage = {
          id: assistantMsgId,
          role: "assistant",
          content: `${accumulatedContent}\n\n*(Génération arrêtée par l'utilisateur)*`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          createdAtMs: Date.now(),
          source: "Rédaction Centrale BlocMonde TV 26",
          isStreaming: false,
          isInterrupted: false,
          sources: receivedSources.length > 0 ? receivedSources : undefined,
          media: receivedMedia || undefined,
          originalPrompt: text,
        };
        const finalMessages = [...updatedMessages, finalAssistantMsg];
        setMessages(finalMessages);
        OfflineCache.saveChatMessages(finalMessages);
        return;
      }

      const isNetworkFail =
        isTimeoutAborted ||
        err?.message?.includes("Failed to fetch") ||
        err?.message?.includes("NetworkError") ||
        (typeof navigator !== "undefined" && !navigator.onLine);

      // Si une portion de réponse a déjà été reçue : la CONSERVER scrupuleusement !
      if (accumulatedContent.trim().length > 0) {
        const cleanPartial = accumulatedContent.trim();
        const partialWithNotice = `${cleanPartial}\n\n⚠️ *La réponse a été interrompue en cours de route.*`;
        const partialMsg: ChatMessage = {
          id: assistantMsgId,
          role: "assistant",
          content: partialWithNotice,
          partialContent: cleanPartial,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          createdAtMs: Date.now(),
          source: "Rédaction Centrale BlocMonde TV 26",
          isStreaming: false,
          isInterrupted: true,
          sources: receivedSources.length > 0 ? receivedSources : undefined,
          media: receivedMedia || undefined,
          originalPrompt: text,
        };
        const finalMessages = [...updatedMessages, partialMsg];
        setMessages(finalMessages);
        OfflineCache.saveChatMessages(finalMessages);
      } else {
        // Conserver le brouillon de l'utilisateur en cas d'indisponibilité/saturation (hors quota personnel épuisé)
        if (!isQuota && text.trim()) {
          setDraftRestoreSignal({ text, key: Date.now() });
        }

        let errorExplanation = "";
        if (isQuota) {
          errorExplanation = getQuotaExhaustedOfficialMessage(user, profile);
        } else if (streamErrorMessage) {
          errorExplanation = `⏳ **Saturation momentanée des moteurs IA.** ${streamErrorMessage}`;
        } else if (isNetworkFail) {
          const offlineResult = OfflineCache.findOfflineAnswer(text || attachedFile?.name || "");
          if (offlineResult.found) {
            errorExplanation = `📡 **[CONSULTATION HORS-LIGNE — BASE LOCALE CERTIFIÉE]**\n\n${offlineResult.answer}\n\n*Note : Réseau inaccessible. Données de secours issues de la mémoire locale.*`;
          } else {
            errorExplanation = `⏳ **Transmission interrompue.** La connexion réseau semble ralentie. Votre message a été conservé — cliquez sur **Réessayer** dès que la connexion est stable.`;
          }
        } else {
          errorExplanation = `⏳ **Saturation momentanée.** Les moteurs d'intelligence connaissent un pic de charge. Aucune question n'a été décomptée et votre message a été conservé — cliquez sur **Réessayer** dans un instant.`;
        }

        const assistantMsg: ChatMessage = {
          id: assistantMsgId,
          role: "assistant",
          content: errorExplanation,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          createdAtMs: Date.now(),
          source: isQuota ? "VEENEM Pro • BlocMonde TV 26" : "Système Central BlocMonde TV 26",
          isError: !isQuota,
          isQuotaMessage: isQuota,
          isStreaming: false,
          isInterrupted: !isQuota,
          originalPrompt: text,
        };
        const finalMessages = [...updatedMessages, assistantMsg];
        setMessages(finalMessages);
        OfflineCache.saveChatMessages(finalMessages);
      }
    } finally {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      clearTimeout(maxStreamTimer);
      setIsLoading(false);
      abortControllerRef.current = null;
      abortReasonRef.current = null;
    }
  };

  // Poursuivre une réponse interrompue exactement là où elle s'est arrêtée, sans répéter le début
  const handleContinueInterruptedMessage = async (msg: ChatMessage) => {
    if (isLoading) return;
    const msgIdx = messages.findIndex((m) => m.id === msg.id);
    if (msgIdx < 0) return;

    const cleanPartial = (
      msg.partialContent ||
      msg.content.replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
    ).trim();

    if (!cleanPartial) {
      await handleRegenerateMessage(msg.id);
      return;
    }

    const priorHistory = messages
      .slice(0, msgIdx)
      .filter((m) => m.id !== "msg-welcome" && !m.id.startsWith("msg-welcome") && !m.isError && !m.isQuotaMessage)
      .slice(-4)
      .map((m) => ({
        role: m.role,
        content: (m.partialContent || m.content || "")
          .replace(/\n\n⚠️ \*La réponse a été interrompue[^*]*\*/g, "")
          .trim()
          .slice(0, 1200),
      }))
      .filter((m) => m.content.length > 0);

    const historyWithPartial = [
      ...priorHistory,
      { role: "assistant", content: cleanPartial.slice(-3500) },
    ];

    setIsLoading(true);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? { ...m, content: cleanPartial, isStreaming: true, isInterrupted: false, thinkingStatus: "Reprise là où la réponse s'est arrêtée..." }
          : m
      )
    );

    if (abortControllerRef.current) {
      abortReasonRef.current = "user";
      abortControllerRef.current.abort();
    }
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

    let continuationText = "";
    let mergedInterrupted = false;

    try {
      const response = await fetch("/api/veenem/stream", {
        signal: controller.signal,
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: "La réponse précédente a été interrompue. Poursuis exactement là où tu t'es arrêté, sans répéter le début déjà rédigé.",
          userMessage: "Continue exactement là où la réponse s'est arrêtée.",
          isResume: true,
          language,
          mode: msg.mode || selectedMode || "chat",
          history: historyWithPartial,
          conversationId,
          userId: user?.uid || "anonymous_user",
          userEmail: user?.email || undefined,
        }),
      });

      if (!response.ok) {
        if (response.status === 429) {
          let errJson: any = null;
          try {
            errJson = await response.json();
          } catch {}
          if (errJson?.usage) {
            invalidateApiCache("/api/usage/status");
            window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: errJson.usage }));
          }
          if (
            errJson?.userQuotaExhausted ||
            errJson?.type === "quota_exceeded" ||
            errJson?.error === "QUOTA_EXCEEDED" ||
            errJson?.error === "QUOTA_EXHAUSTED"
          ) {
            throw new Error("QUOTA_EXCEEDED");
          }
        }
        throw new Error(`SERVER_ERROR_${response.status}`);
      }

      if (!response.body) {
        throw new Error("STREAM_BODY_UNAVAILABLE");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = "";
      let streamEnded = false;

      const processResumeLine = (rawLine: string) => {
        const trimmed = rawLine.trim();
        if (!trimmed || !trimmed.startsWith("data:")) return;
        const dataPart = trimmed.slice(5).trim();
        if (!dataPart) return;
        if (dataPart === "[DONE]" || dataPart === "[TERMINÉ]") {
          streamEnded = true;
          return;
        }
        let parsed: any = null;
        try {
          parsed = JSON.parse(dataPart);
        } catch {
          return;
        }
        if (parsed.error === "QUOTA_EXCEEDED" || parsed.type === "quota_exceeded") {
          if (parsed.usage) {
            invalidateApiCache("/api/usage/status");
            window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: parsed.usage }));
          }
          throw new Error("QUOTA_EXCEEDED");
        }
        if (parsed.type === "interrupted") {
          mergedInterrupted = true;
          return;
        }
        if (parsed.type === "provider_error" || parsed.error || parsed.erreur) {
          throw new Error(String(parsed.error || parsed.erreur || "Interruption lors de la reprise."));
        }
        if (parsed.type === "usage" && parsed.usage) {
          invalidateApiCache("/api/usage/status");
          window.dispatchEvent(new CustomEvent("veenem-usage-updated", { detail: parsed.usage }));
        }
        if (parsed.type === "replace" && (parsed.text || parsed.texte)) {
          continuationText = parsed.text || parsed.texte;
        } else {
          const chunk = parsed.texte || parsed.text || (parsed.type === "token" ? parsed.text : "");
          if (chunk) continuationText += chunk;
        }
        if (continuationText) {
          const liveCombined = mergeContinuationText(cleanPartial, continuationText);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === msg.id ? { ...m, content: liveCombined, isStreaming: true, thinkingStatus: undefined } : m
            )
          );
        }
      };

      while (!streamEnded) {
        const { value, done } = await reader.read();
        if (done) break;
        resetInactivityTimer();
        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() ?? "";

        for (const rawLine of lines) {
          processResumeLine(rawLine);
          if (streamEnded) break;
        }
      }

      sseBuffer += decoder.decode();
      if (!streamEnded && sseBuffer.trim()) {
        for (const rawLine of sseBuffer.split("\n")) {
          processResumeLine(rawLine);
          if (streamEnded) break;
        }
      }

      const finalMerged = mergeContinuationText(cleanPartial, continuationText.trim());
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                content: mergedInterrupted ? `${finalMerged}\n\n⚠️ *La réponse a été interrompue en cours de route.*` : finalMerged,
                partialContent: mergedInterrupted ? finalMerged : undefined,
                isStreaming: false,
                isInterrupted: mergedInterrupted,
                thinkingStatus: undefined,
              }
            : m
        );
        OfflineCache.saveChatMessages(next);
        return next;
      });
    } catch {
      const fallbackCombined = mergeContinuationText(cleanPartial, continuationText.trim());
      setMessages((prev) => {
        const next = prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                content: `${fallbackCombined}\n\n⚠️ *La réponse a été interrompue en cours de route.*`,
                partialContent: fallbackCombined,
                isStreaming: false,
                isInterrupted: true,
                thinkingStatus: undefined,
              }
            : m
        );
        OfflineCache.saveChatMessages(next);
        return next;
      });
    } finally {
      if (inactivityTimer) clearTimeout(inactivityTimer);
      clearTimeout(maxStreamTimer);
      setIsLoading(false);
      abortControllerRef.current = null;
      abortReasonRef.current = null;
    }
  };

  // Arrêter immédiatement la génération en cours
  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortReasonRef.current = "user";
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(false);
  };

  // Régénérer une réponse d'assistant
  const handleRegenerateMessage = async (assistantMsgId: string) => {
    const idx = messages.findIndex((m) => m.id === assistantMsgId);
    if (idx <= 0) return;
    const prevUserMsg = [...messages.slice(0, idx)].reverse().find((m) => m.role === "user");
    if (!prevUserMsg) return;
    const userIdx = messages.findIndex((m) => m.id === prevUserMsg.id);
    const truncated = messages.slice(0, userIdx);
    setMessages(truncated);
    await handleSendMessage(prevUserMsg.content, selectedMode);
  };

  // Modification réelle d'un message utilisateur avec persistance backend & Firestore
  const handleEditUserMessage = async (
    messageId: string,
    newContent: string,
    shouldRegenerate: boolean
  ) => {
    const timeFormatted = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const updatedMessages = messages.map((m) => {
      if (m.id === messageId) {
        return {
          ...m,
          content: newContent,
          isEdited: true,
          editedAt: timeFormatted,
        };
      }
      return m;
    });

    setMessages(updatedMessages);
    OfflineCache.saveChatMessages(updatedMessages);

    // 1. Sauvegarde dans la base backend (lowdb)
    try {
      const currentUserId = user?.uid || "anonymous_user";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (user) {
        try {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        } catch {}
      }
      await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          newContent,
          userId: currentUserId,
        }),
      });
    } catch (e) {
      console.warn("Backend update message notice:", e);
    }

    // 2. Sauvegarde dans Firestore si l'utilisateur est authentifié (lazy-loaded)
    if (user?.uid) {
      import("./firebase/index")
        .then(({ updateMessageInFirestore }) =>
          updateMessageInFirestore(user.uid, conversationId, messageId, newContent)
        )
        .catch(() => {});
    }

    // 3. Si demandé, relancer le traitement IA à partir de cette nouvelle version
    if (shouldRegenerate) {
      const targetIndex = updatedMessages.findIndex((m) => m.id === messageId);
      if (targetIndex !== -1) {
        // Conserver les messages jusqu'au message modifié, puis envoyer la requête
        const truncated = updatedMessages.slice(0, targetIndex);
        setMessages(truncated);
        await handleSendMessage(newContent, selectedMode);
      }
    }
  };

  // Revenir immédiatement à l'accueil officiel VEENEM
  const handleReturnToWelcome = () => {
    const welcome = buildInitialMessage(language);
    setMessages([welcome]);
    OfflineCache.saveChatMessages([welcome]);
    setConversationId(`conv-${Date.now()}`);
  };

  // Chargement d'une conversation sauvegardée en préservant le message d'accueil permanent à l'index 0
  const handleLoadConversationMessages = (loaded: ChatMessage[]) => {
    const welcome = buildInitialMessage(language);
    const rest = loaded.filter((m) => m.id !== "msg-welcome" && !m.id.startsWith("msg-welcome"));
    const merged = [welcome, ...rest];
    setMessages(merged);
    OfflineCache.saveChatMessages(merged);
  };

  const handleVerifyClaim = async (claim: string) => {
    handleSelectTab("chat");
    setSelectedMode("verify");
    await handleSendMessage(claim, "verify");
  };

  const handleClearChat = () => {
    const initial = [
      {
        ...buildInitialMessage(language),
        id: `welcome-${Date.now()}`,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      },
    ];
    setMessages(initial);
    OfflineCache.saveChatMessages(initial);
    setConversationId(`conv-${Date.now()}`);
  };

  const handleSwitchToFactCheck = (query?: string) => {
    if (query) {
      setFactCheckQuery(query);
    }
    handleSelectTab("factcheck");
  };

  const handleSendToRedaction = (_text: string) => {
    setUserRole("journalist");
    handleSelectTab("redaction");
  };

  const isViewportChatTab = activeTab === "chat" || activeTab === "pure" || activeTab === "archives";

  return (
    <div
      className={`w-full max-w-full bg-stone-100/70 text-stone-900 flex flex-col font-sans selection:bg-[#EF2B2D] selection:text-white ${
        isViewportChatTab ? "h-dvh max-h-dvh overflow-hidden" : "min-h-dvh overflow-x-clip"
      }`}
    >
      {/* Universal Top Header with Official Logo, Dual Bold Names, Notifications & Auth */}
      <Header
        language={language}
        setLanguage={handleLanguageChange}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        onOpenAuth={() => setAuthModalOpen(true)}
        onOpenSuggestion={() => setSuggestionModalOpen(true)}
        onOpenRating={() => setRatingModalOpen(true)}
        onOpenSubscription={() => setSubscriptionModalOpen(true)}
        onOpenShare={() => setPlatformShareModalOpen(true)}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        isRetracted={isViewportChatTab && isHeaderRetracted}
        onToggleRetract={isViewportChatTab ? () => setIsHeaderRetracted((prev) => !prev) : undefined}
      />

      {/* Prominent PWA Download & Installation Banner (hidden inside viewport-pinned chat so conversation maximizes height) */}
      {!isViewportChatTab && <PWAInstallBanner />}

      {/* Migration Guard & Reassurance Notice */}
      <VeenemMigrationNotice silent={isViewportChatTab} />

      {/* Persistent Offline Notice & Cache Status Banner */}
      <OfflineBanner onOpenNewsCache={() => handleSelectTab("articles")} />

      {/* Real-time Floating Notification Banner (Push-Pull System) */}
      <FloatingNotificationBanner
        onNavigateTab={(tab) => handleSelectTab(tab)}
        hideFloatingBell={isViewportChatTab}
      />

      {/* Notification visible de nouvelle version VEENEM avec action Actualiser en 1 clic */}
      <UpdateNotificationBanner
        compact={isViewportChatTab}
        onOpenUpdatesCenter={() => handleSelectTab("updates")}
        onUpdateAvailabilityChange={(avail) => setHasUpdateAvailable(avail)}
      />

      {/* Main Layout: Vertical Dashboard Sidebar + Content Area */}
      <div
        className={`flex-1 flex max-w-[1440px] w-full mx-auto relative min-h-0 ${
          isViewportChatTab ? "overflow-hidden" : ""
        }`}
      >
        {/* Vertical Navigation Menu (Permanent on desktop, Drawer on mobile/tablet) */}
        <VerticalMenu
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onOpenSuggestion={() => setSuggestionModalOpen(true)}
          onOpenRating={() => setRatingModalOpen(true)}
          onOpenSubscription={() => setSubscriptionModalOpen(true)}
          onOpenCommunity={(tab = "follow") => {
            setCommunityModalTab(tab);
            setCommunityModalOpen(true);
          }}
          hasUpdateAvailable={hasUpdateAvailable}
        />

        {/* Dynamic Content by Active Tab */}
        <main
          className={`flex-1 flex flex-col min-w-0 w-full max-w-full ${
            isViewportChatTab ? "min-h-0 overflow-hidden" : ""
          }`}
        >
          {/* 1. 🏠 Accueil (Direct default landing page) */}
          {activeTab === "home" && (
            <HomeView
              onNavigate={handleSelectTab}
              onOpenAuth={() => setAuthModalOpen(true)}
              onOpenShare={() => setPlatformShareModalOpen(true)}
            />
          )}

          {/* Secondary & Lazy-loaded Views wrapped in Suspense for Fast First Paint */}
          <Suspense fallback={<ViewFallback />}>
            {/* 2. 🤖 VEENEM */}
            {activeTab === "chat" && (
              <ChatView
                messages={messages}
                isLoading={isLoading}
                onSendMessage={handleSendMessage}
                onStopGeneration={handleStopGeneration}
                onRegenerateMessage={handleRegenerateMessage}
                onContinueInterruptedMessage={handleContinueInterruptedMessage}
                draftRestoreSignal={draftRestoreSignal}
                onNewConversation={handleClearChat}
                onClearChat={handleClearChat}
                onReturnToWelcome={handleReturnToWelcome}
                onSwitchToFactCheck={handleSwitchToFactCheck}
                onLoadConversationMessages={handleLoadConversationMessages}
                onEditUserMessage={handleEditUserMessage}
                onAppendMessage={handleAppendMessage}
                selectedMode={selectedMode}
                onSelectMode={setSelectedMode}
                language={language}
                userRole={userRole}
                onOpenAuthModal={() => setAuthModalOpen(true)}
                onNavigateToStudio={() => handleSelectTab("studio")}
                onNavigateToDashboard={() => handleSelectTab("dashboard")}
                onNavigateToTranslation={() => handleSelectTab("translation")}
                onToggleExpressMode={() => handleSelectTab("pure")}
                isHeaderRetracted={isHeaderRetracted}
                onToggleHeaderRetract={() => setIsHeaderRetracted((prev) => !prev)}
              />
            )}

            {/* 2.b ⚡ VEENEM EXPRESS / PUR (Interface épurée BMT26) */}
            {activeTab === "pure" && (
              <VeenemPureChat onToggleFullMode={() => handleSelectTab("chat")} />
            )}

            {/* 📂 Archives IA (Règle des 20 minutes) */}
            {activeTab === "archives" && (
              <>
                <ChatView
                  messages={messages}
                  isLoading={isLoading}
                  onSendMessage={handleSendMessage}
                  onStopGeneration={handleStopGeneration}
                  onRegenerateMessage={handleRegenerateMessage}
                  onContinueInterruptedMessage={handleContinueInterruptedMessage}
                  draftRestoreSignal={draftRestoreSignal}
                  onNewConversation={handleClearChat}
                  onClearChat={handleClearChat}
                  onReturnToWelcome={handleReturnToWelcome}
                  onSwitchToFactCheck={handleSwitchToFactCheck}
                  onLoadConversationMessages={handleLoadConversationMessages}
                  onEditUserMessage={handleEditUserMessage}
                  onAppendMessage={handleAppendMessage}
                  selectedMode={selectedMode}
                  onSelectMode={setSelectedMode}
                  language={language}
                  userRole={userRole}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                  onNavigateToStudio={() => handleSelectTab("studio")}
                  onNavigateToDashboard={() => handleSelectTab("dashboard")}
                  onNavigateToTranslation={() => handleSelectTab("translation")}
                  isHeaderRetracted={isHeaderRetracted}
                  onToggleHeaderRetract={() => setIsHeaderRetracted((prev) => !prev)}
                />
                <ChatArchivesModal
                  isOpen={true}
                  onClose={() => handleSelectTab("chat")}
                  onRestoreConversation={(loaded) => {
                    handleLoadConversationMessages(loaded);
                    handleSelectTab("chat");
                  }}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                />
              </>
            )}

            {/* 🔴 Dernière Minute */}
            {activeTab === "derniere_minute" && (
              <DerniereMinuteView
                onOpenAlert={(alert) => {
                  handleSelectTab("chat");
                  handleSendMessage(`Que pouvez-vous m'apprendre sur cette information vérifiée : ${alert.title} ?`);
                }}
              />
            )}

            {/* 🔔 Alertes & Mes Alertes */}
            {activeTab === "alerts" && (
              <UserAlertsView
                onOpenArticle={(alertId) => {
                  handleSelectTab("chat");
                  handleSendMessage(`Expliquez-moi en détail les faits vérifiés concernant l'alerte ${alertId}.`);
                }}
              />
            )}

            {/* 🔍 VEENEM Recherche, Géolocalisation & Alertes Intelligentes */}
            {activeTab === "recherche_alertes" && (
              <VeenemRechercheAlertesView />
            )}

            {/* 🌐 TRADUCTION MULTILINGUE */}
            {activeTab === "translation" && (
              <MultilingualTranslationView />
            )}

            {/* 🎨 Générateur d'images VEENEM & Retouche d'Art IA */}
            {(activeTab === "image_ai" || activeTab === "studio") && (
              <VeenemImageAiView
                initialPrompt={imageAiPrefillPrompt}
                articleContext={imageAiArticleContext}
                onNavigateToTab={(tab) => handleSelectTab(tab)}
              />
            )}

            {/* 🌍 Actualités (Fil d'actualité certifié) */}
            {activeTab === "actualites" && (
              <NewsSummaryView
                language={language}
                onAskBlocMindFast={(prompt) => {
                  handleSelectTab("chat");
                  handleSendMessage(prompt);
                }}
              />
            )}

            {/* 📡 Veille Médiatique AES – Informations en direct */}
            {activeTab === "aes_media" && (
              <AesMediaWatchView
                onAskVeenem={(prompt) => {
                  handleSelectTab("chat");
                  handleSendMessage(prompt);
                }}
              />
            )}

            {/* 📲 Télécharger Veenem / Page /download */}
            {activeTab === "download" && (
              <DownloadView onNavigateHome={() => handleSelectTab("home")} />
            )}

            {/* Fact-checking dedicated sub-view */}
            {activeTab === "factcheck" && (
              <FactCheckView
                initialQuery={factCheckQuery}
                onVerifyClaim={handleVerifyClaim}
                isLoading={isLoading}
                lastVerificationResult={lastVerificationResult}
                onSendToRedaction={handleSendToRedaction}
                language={language}
              />
            )}

            {/* 3. 💬 Messagerie */}
            {activeTab === "messaging" && (
              <div className="max-w-6xl mx-auto px-4 py-6 w-full">
                <BmtMultiplatformView
                  onQuickQuery={(query, mode) => {
                    handleSelectTab(mode === "factcheck" ? "factcheck" : "chat");
                    if (mode) setSelectedMode(mode);
                    handleSendMessage(query, mode);
                  }}
                />
              </div>
            )}

            {/* 4. 📞 Appels */}
            {activeTab === "calls" && (
              <CallsView language={language} />
            )}

            {/* 5. 📰 Articles */}
            {activeTab === "articles" && (
              <NewsSummaryView
                language={language}
                onAskBlocMindFast={(prompt) => {
                  handleSelectTab("chat");
                  handleSendMessage(prompt);
                }}
              />
            )}

            {/* 6. 🎬 Vidéos */}
            {activeTab === "videos" && (
              <VideosView />
            )}

            {/* 7. 📺 BlocMonde TV 26 (Citizen reporting & BMT Channel) */}
            {activeTab === "tv" && (
              <div className="max-w-4xl mx-auto px-4 py-6 w-full">
                <CitizenReportView
                  language={language}
                  onVerifyInFactCheck={(claim) => {
                    setFactCheckQuery(claim);
                    handleSelectTab("factcheck");
                  }}
                />
              </div>
            )}

            {/* 8. 🔴 Direct / Live */}
            {activeTab === "live" && (
              <LiveDirectView onOpenPodcasts={() => handleSelectTab("podcasts")} />
            )}

            {/* 8.b 🎧 Les Émissions de BMT26 – Podcasts et Replays */}
            {activeTab === "podcasts" && (
              <PodcastsReplaysView onOpenLive={() => handleSelectTab("live")} />
            )}

            {/* 🎙️ Duplex Invité Sécurisé (Page /live/guest-join) */}
            {activeTab === "guest_join" && (
              <GuestJoinView onNavigateHome={() => handleSelectTab("live")} />
            )}

            {/* 9. 📚 Publications */}
            {activeTab === "publications" && (
              <VeilleAesView
                userRole={userRole}
                onAskBlocMindFast={(prompt) => {
                  handleSelectTab("chat");
                  handleSendMessage(prompt);
                }}
              />
            )}

            {/* 10. 📊 Tableau de bord (Console & Supervision Principale) */}
            {activeTab === "dashboard" && (
              <DashboardView
                onNavigate={handleSelectTab}
                onOpenAdmin={() => handleSelectTab("admin")}
                onOpenAuth={() => setAuthModalOpen(true)}
                onOpenSubscription={() => setSubscriptionModalOpen(true)}
              />
            )}

            {/* 11. ⚙️ Paramètres */}
            {activeTab === "settings" && (
              <SettingsView
                language={language}
                onLanguageChange={handleLanguageChange}
              />
            )}

            {/* 11.b 🚀 Centre de Mise à Jour VEENEM */}
            {activeTab === "updates" && <UpdatesCenterView />}

            {/* 12. ❓ Aide */}
            {activeTab === "help" && (
              <AboutView />
            )}

            {/* 13. 🔒 Espace Admin BlocMonde TV 26 */}
            {activeTab === "admin" && (
              <AdminDashboardView />
            )}

            {/* 14. 🛡️ BMT26 DEFENSE INTELLIGENCE (BDI) */}
            {(activeTab === "bdi" || activeTab.startsWith("bdi_")) && (
              <BdiWorkspaceView
                initialModule={
                  (["command", "watch", "sat", "shield", "alert", "intelligence", "connect"].includes(
                    activeTab.replace(/^bdi_/, "")
                  )
                    ? (activeTab.replace(/^bdi_/, "") as BdiModuleId)
                    : "command")
                }
                onSelectModuleTab={(mod) => handleSelectTab(`bdi_${mod}`)}
                onOpenAuth={() => setAuthModalOpen(true)}
              />
            )}

            {/* Additional Operational Views for Journalists / Redaction */}
            {activeTab === "redaction" && (
              <RedactionView onOpenImageAi={handleOpenImageAi} />
            )}
            {activeTab === "supervision" && <SupervisionView />}
            {activeTab === "code" && <CodeUniversalView />}
            {activeTab === "about" && <AboutView />}
          </Suspense>

          {/* Official BlocMonde TV 26 Footer (hidden in viewport-pinned chat modes so input bar never overflows) */}
          {!isViewportChatTab && (
            <Footer
              onOpenSuggestion={() => setSuggestionModalOpen(true)}
              onOpenRating={() => setRatingModalOpen(true)}
              onOpenSubscription={() => setSubscriptionModalOpen(true)}
              onOpenCommunity={(tab = "follow") => {
                setCommunityModalTab(tab);
                setCommunityModalOpen(true);
              }}
            />
          )}
        </main>
      </div>

      {/* Global Firebase Auth, Suggestions, Rating & Subscription Modals wrapped in Suspense */}
      <Suspense fallback={null}>
        <AuthModal onLoginSuccess={() => handleSelectTab("dashboard")} />
        {!isViewportChatTab && <WelcomeOnboardingModal onOpenAuth={() => setAuthModalOpen(true)} />}
        <SuggestionModal isOpen={suggestionModalOpen} onClose={() => setSuggestionModalOpen(false)} />
        <RatingModal isOpen={ratingModalOpen} onClose={() => setRatingModalOpen(false)} />
        <SubscriptionModal isOpen={subscriptionModalOpen} onClose={() => setSubscriptionModalOpen(false)} />
        <ShareModal
          isOpen={platformShareModalOpen}
          onClose={() => setPlatformShareModalOpen(false)}
          isPlatformShare={true}
        />
        <CommunityEngageModal
          isOpen={communityModalOpen}
          onClose={() => setCommunityModalOpen(false)}
          initialTab={communityModalTab}
        />
      </Suspense>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

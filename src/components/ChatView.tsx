import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  Send,
  Sparkles,
  Volume2,
  Copy,
  Check,
  Trash2,
  ArrowUpRight,
  ShieldCheck,
  Flame,
  Globe,
  Download,
  TrendingUp,
  Zap,
  Filter,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Clock,
  Share2,
  FileText,
  Briefcase,
  Play,
  Pause,
  Square,
  Database,
  WifiOff,
  PlusCircle,
  FolderOpen,
  X,
  FileDown,
  ChevronRight,
  Smartphone,
  RefreshCw,
  Archive,
  Paperclip,
  Mic,
  MicOff,
  Pencil,
  RotateCcw,
  Star,
  Camera,
  BarChart3,
  ChevronDown,
  MoreHorizontal,
  Languages,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { ChatMessage, InteractionMode, InternationalTopic, UserUsageState } from "../types";
import { MEDO_CONFIG, PRESET_PROMPTS } from "../constants";
import { SupportedLanguage, TRANSLATIONS } from "../i18n";
import { exportToPdf } from "../utils/pdfExport";
import { copyToClipboard, formatWithOfficialSignature, getAppPublicUrl } from "../utils/shareUtils";
import { useAuth } from "../firebase/AuthContext";
import { getQuotaExhaustedOfficialMessage, isQuotaExhaustedMessage } from "../utils/quotaMessage";
import { cachedFetchJson } from "../utils/apiCache";
import { SpeechDictationController, mapSpeechRecognitionLang } from "../utils/speechDictation";

const ShareModal = React.lazy(() => import("./ShareModal").then(m => ({ default: m.ShareModal })));
const ChatArchivesModal = React.lazy(() => import("./ChatArchivesModal").then(m => ({ default: m.ChatArchivesModal })));
const SubscriptionModal = React.lazy(() => import("./SubscriptionModal").then(m => ({ default: m.SubscriptionModal })));
const RatingModal = React.lazy(() => import("./RatingModal").then(m => ({ default: m.RatingModal })));

export interface AttachedFilePayload {
  name: string;
  type: string;
  size: number;
  textContent?: string;
  inlineData?: {
    mimeType: string;
    data: string;
  };
}

export interface AttachedImageItem {
  id: string;
  name: string;
  type: string;
  size: number;
  dataUrl: string;
  base64: string;
  mimeType: string;
}

function renderMessageStatusBadge(msg: ChatMessage) {
  let statusText = msg.status as string | undefined;
  if (!statusText) {
    const match = msg.content.match(/\*\*Statut(?:\s+de\s+l'information)?\s*:\*\*\s*([^\n\r]+)/i);
    if (match) {
      statusText = match[1].trim();
    }
  }
  if (!statusText) return null;
  const normalized = statusText.toUpperCase();

  if (
    normalized.includes("VÉRIFIÉ") ||
    normalized.includes("VERIFIE") ||
    normalized.includes("CONFIRMÉE") ||
    normalized.includes("CONFIRMEE") ||
    normalized.includes("VRAI") ||
    normalized.includes("AVÉRÉ")
  ) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#009E49]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>Vérifié</span>
      </span>
    );
  }

  if (
    normalized.includes("À CONFIRMER") ||
    normalized.includes("A CONFIRMER") ||
    normalized.includes("NON CONFIRM") ||
    normalized.includes("PROBABLE") ||
    normalized.includes("VRAISEMBLABLE") ||
    normalized.includes("EN COURS")
  ) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>À confirmer</span>
      </span>
    );
  }

  if (
    normalized.includes("NON VÉRIFIÉ") ||
    normalized.includes("NON VERIFIE") ||
    normalized.includes("INSUFFISANT") ||
    normalized.includes("FAUSS") ||
    normalized.includes("INFOX") ||
    normalized.includes("DÉMENTI") ||
    normalized.includes("DEMENTI") ||
    normalized.includes("FAKE") ||
    normalized.includes("CONTEST")
  ) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#EF2B2D]">
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>Non vérifié</span>
      </span>
    );
  }

  return <span className="text-[11px] font-medium text-stone-500">{statusText}</span>;
}

interface ChatMessageItemProps {
  msg: ChatMessage;
  isLastVisible: boolean;
  isLatestAssistant: boolean;
  newAnswerRef?: React.RefObject<HTMLDivElement | null>;
  isEditing: boolean;
  editingText: string;
  isSavingEdit: boolean;
  isCopied: boolean;
  isSpeaking: boolean;
  isSpeechPaused: boolean;
  isShareOpen: boolean;
  canEditUserMessage: boolean;
  canRegenerate: boolean;
  onReloadPrompt: (content: string) => void;
  onStartEdit: (id: string, content: string) => void;
  onChangeEditText: (text: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (id: string, regenerate: boolean) => void;
  onZoomImage: (img: { url: string; name: string }) => void;
  onOpenSubscription: () => void;
  onRetryMessage: (msg: ChatMessage) => void;
  onContinueInterruptedMessage?: (msg: ChatMessage) => void;
  onSpeakWelcome: () => void;
  onSpeak: (id: string, content: string) => void;
  onPauseSpeaking: () => void;
  onResumeSpeaking: () => void;
  onStopSpeaking: () => void;
  onRegenerateMessage?: (id: string) => void;
  onCopy: (id: string, content: string) => void;
  onToggleShareMenu: (id: string) => void;
  onShareWhatsApp: (content: string) => void;
  onShareFacebook: () => void;
  onOpenShareModal: (msg: ChatMessage) => void;
  onDownloadPdf: (msg: ChatMessage) => void;
}

const ChatMessageItem = React.memo<ChatMessageItemProps>(
  ({
    msg,
    isLastVisible,
    isLatestAssistant,
    newAnswerRef,
    isEditing,
    editingText,
    isSavingEdit,
    isCopied,
    isSpeaking,
    isSpeechPaused,
    isShareOpen,
    canEditUserMessage,
    canRegenerate,
    onReloadPrompt,
    onStartEdit,
    onChangeEditText,
    onCancelEdit,
    onSaveEdit,
    onZoomImage,
    onOpenSubscription,
    onRetryMessage,
    onContinueInterruptedMessage,
    onSpeakWelcome,
    onSpeak,
    onPauseSpeaking,
    onResumeSpeaking,
    onStopSpeaking,
    onRegenerateMessage,
    onCopy,
    onToggleShareMenu,
    onShareWhatsApp,
    onShareFacebook,
    onOpenShareModal,
    onDownloadPdf,
  }) => {
    const isAssistant = msg.role === "assistant";
    const isWelcomeMsg = msg.id === "msg-welcome" || msg.id.startsWith("msg-welcome");
    const statusBadge = isAssistant && !isWelcomeMsg ? renderMessageStatusBadge(msg) : null;

    return (
      <div
        ref={isLatestAssistant ? newAnswerRef : undefined}
        className={`flex gap-2.5 sm:gap-3.5 ${isAssistant ? "justify-start items-start" : "justify-end"}`}
      >
        {isAssistant && (
          <img
            src="/logo-bmt26.png"
            alt="VEENEM"
            className="flex-shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-stone-950 border border-stone-800 object-contain p-0.5 mt-0.5"
            width="32"
            height="32"
            loading="lazy"
            decoding="async"
          />
        )}

        <div
          className={
            isWelcomeMsg
              ? "flex-1 min-w-0 max-w-3xl rounded-2xl bg-white border border-stone-200 p-4 sm:p-5 relative overflow-hidden"
              : isAssistant
              ? "flex-1 min-w-0 max-w-none rounded-2xl bg-white border border-stone-200/80 px-4 py-3.5 sm:px-5 sm:py-4"
              : "max-w-[88%] sm:max-w-[72%] rounded-2xl rounded-br-sm bg-stone-900 text-white px-4 py-2.5 sm:px-4.5 sm:py-3"
          }
        >
          {isWelcomeMsg && (
            <div className="absolute top-0 left-0 right-0 h-0.5 flex">
              <div className="h-full w-1/2 bg-[#EF2B2D]" />
              <div className="h-full w-1/2 bg-[#009E49]" />
            </div>
          )}

          {/* Clean quiet metadata line */}
          <div className="flex items-center justify-between gap-2 mb-1.5 text-xs">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className={`font-bold text-xs ${isAssistant ? "text-stone-900" : "text-stone-300"}`}>
                {isAssistant ? MEDO_CONFIG.name : "Vous"}
              </span>
              <span aria-hidden="true" className={isAssistant ? "text-stone-300" : "text-stone-600"}>·</span>
              <span className="text-[11px] tabular-nums text-stone-400">
                {msg.timestamp}
              </span>
              {msg.isEdited && (
                <span className="text-[10px] text-stone-400 italic">
                  (modifié{msg.editedAt ? ` à ${msg.editedAt}` : ""})
                </span>
              )}
              {statusBadge && (
                <>
                  <span aria-hidden="true" className="text-stone-300">·</span>
                  {statusBadge}
                </>
              )}
              {isAssistant && (msg.source?.includes("Cache") || msg.id?.includes("offline")) && (
                <>
                  <span aria-hidden="true" className="text-stone-300">·</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                    <Database className="w-3 h-3" />
                    <span>Cache local</span>
                  </span>
                </>
              )}
            </div>

            {!isAssistant && !isEditing && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onReloadPrompt(msg.content)}
                  className="p-1 rounded-md text-stone-400 hover:text-white hover:bg-stone-800 transition cursor-pointer"
                  title="Recharger cette question dans le champ de saisie"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                {canEditUserMessage && (
                  <button
                    type="button"
                    onClick={() => onStartEdit(msg.id, msg.content)}
                    className="p-1 rounded-md text-stone-400 hover:text-white hover:bg-stone-800 transition cursor-pointer"
                    title="Modifier ce message"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#FCD116]" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Attached File Indicator */}
          {msg.fileAttachment && (
            <div
              className={`mb-2.5 p-2.5 rounded-xl flex items-center gap-2 text-xs border ${
                isAssistant
                  ? "bg-stone-50 border-stone-200 text-stone-800"
                  : "bg-white/10 border-white/20 text-white"
              }`}
            >
              <FileText className="w-4 h-4 text-[#FCD116] flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="font-semibold truncate">{msg.fileAttachment.name}</div>
                <div className="text-[10px] opacity-75 font-mono tabular-nums">
                  {(msg.fileAttachment.size / 1024).toFixed(1)} Ko · {msg.fileAttachment.type || "Document"}
                </div>
              </div>
            </div>
          )}

          {/* Multimodal Images Gallery */}
          {msg.images && msg.images.length > 0 && (
            <div className="mb-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium opacity-85">
                <Camera className="w-3.5 h-3.5 text-[#FCD116] flex-shrink-0" />
                <span>
                  {msg.images.length} image{msg.images.length > 1 ? "s" : ""} jointe{msg.images.length > 1 ? "s" : ""}
                </span>
              </div>
              <div
                className={`grid gap-2 ${
                  msg.images.length === 1
                    ? "grid-cols-1 max-w-xs"
                    : msg.images.length === 2
                    ? "grid-cols-2 max-w-md"
                    : "grid-cols-3 max-w-lg"
                }`}
              >
                {msg.images.map((img, idx) => (
                  <div
                    key={idx}
                    onClick={() => onZoomImage({ url: img.url, name: img.name || `Image ${idx + 1}` })}
                    className="group relative rounded-xl overflow-hidden border border-white/20 bg-stone-900/60 aspect-square flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-[#FCD116] transition"
                    title="Cliquer pour agrandir"
                  >
                    <img
                      src={img.url}
                      alt={img.name || `Image ${idx + 1}`}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Message Body or Inline Edit */}
          {isEditing ? (
            <div className="space-y-2 mt-1">
              <textarea
                value={editingText}
                onChange={(e) => onChangeEditText(e.target.value)}
                className="w-full p-2.5 rounded-xl bg-stone-800 border border-stone-600 text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#009E49] resize-y min-h-[80px]"
                rows={3}
                autoFocus
              />
              <div className="flex items-center justify-end gap-2 flex-wrap text-xs">
                <button
                  type="button"
                  onClick={onCancelEdit}
                  disabled={isSavingEdit}
                  className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 transition cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={() => onSaveEdit(msg.id, false)}
                  disabled={isSavingEdit || !editingText.trim()}
                  className="px-3 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-white font-semibold transition cursor-pointer"
                >
                  Enregistrer
                </button>
                <button
                  type="button"
                  onClick={() => onSaveEdit(msg.id, true)}
                  disabled={isSavingEdit || !editingText.trim()}
                  className="px-3 py-1.5 rounded-lg bg-[#EF2B2D] hover:bg-red-700 text-white font-bold transition cursor-pointer"
                >
                  Enregistrer & Réanalyser
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`max-w-none break-words text-[15px] leading-[1.68] ${
                isAssistant
                  ? "text-stone-800 [&_h1]:text-lg [&_h1]:font-bold [&_h1]:text-stone-900 [&_h1]:mt-4 [&_h1]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-stone-900 [&_h2]:mt-3.5 [&_h2]:mb-1.5 [&_h3]:text-[15px] [&_h3]:font-semibold [&_h3]:text-stone-900 [&_h3]:mt-3 [&_h3]:mb-1 [&_p]:mb-2.5 [&_p:last-child]:mb-0 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:mb-2.5 [&_ul]:space-y-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:mb-2.5 [&_ol]:space-y-1 [&_a]:text-[#009E49] [&_a]:underline [&_blockquote]:bg-stone-50 [&_blockquote]:rounded-xl [&_blockquote]:px-3.5 [&_blockquote]:py-2.5 [&_blockquote]:my-2.5 [&_blockquote]:border [&_blockquote]:border-stone-200 [&_pre]:bg-stone-900 [&_pre]:text-stone-100 [&_pre]:rounded-xl [&_pre]:p-3 [&_pre]:my-2.5 [&_pre]:overflow-x-auto [&_pre]:text-xs [&_code]:font-mono [&_code]:text-[13px] [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_table]:text-xs [&_table]:sm:text-sm [&_th]:bg-stone-100 [&_th]:font-semibold [&_th]:text-left [&_th]:p-2 [&_th]:border [&_th]:border-stone-200 [&_td]:p-2 [&_td]:border [&_td]:border-stone-200"
                  : "text-stone-100 [&_p]:mb-1.5 [&_p:last-child]:mb-0"
              }`}
            >
              {isAssistant && msg.isStreaming && !msg.content && isLastVisible ? (
                <div className="flex items-center gap-2 py-1 text-stone-600 text-xs font-medium">
                  <span className="w-2 h-2 rounded-full bg-[#009E49] animate-pulse" />
                  <span>{msg.thinkingStatus || "VEENEM rédige sa réponse…"}</span>
                </div>
              ) : (
                <>
                  {isAssistant && msg.thinkingStatus && msg.isStreaming && isLastVisible && (
                    <div className="mb-2 text-[11px] font-semibold text-[#009E49]">
                      {msg.thinkingStatus}
                    </div>
                  )}
                  <ReactMarkdown>{msg.content}</ReactMarkdown>
                  {isAssistant && msg.isStreaming && (
                    <span className="inline-block w-1.5 h-4 ml-1 bg-[#009E49] animate-pulse align-middle" />
                  )}

                  {/* Sources vérifiées en direct */}
                  {isAssistant && msg.sources && msg.sources.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-stone-100 text-xs">
                      <div className="flex items-center gap-1.5 font-semibold text-stone-600 mb-1.5 text-[11px]">
                        <Globe className="w-3.5 h-3.5 text-[#009E49]" />
                        <span>Sources ({msg.sources.length})</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.sources.map((src, sIdx) => {
                          const hasUrl = src.url && src.url.startsWith("http");
                          const Comp = hasUrl ? "a" : "span";
                          return (
                            <Comp
                              key={sIdx}
                              {...(hasUrl ? { href: src.url, target: "_blank", rel: "noopener noreferrer" } : {})}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border transition ${
                                hasUrl
                                  ? "bg-stone-50 hover:bg-emerald-50 text-stone-800 hover:text-[#009E49] border-stone-200"
                                  : "bg-stone-50 text-stone-600 border-stone-200"
                              }`}
                            >
                              <span className="truncate max-w-[220px]">{src.name}</span>
                              {src.date && <span className="text-[10px] text-stone-400">({src.date})</span>}
                              {hasUrl && <ArrowUpRight className="w-3 h-3 text-stone-400 shrink-0" />}
                            </Comp>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Image Media générée */}
          {msg.media && msg.media.url && (
            <div className="mt-3 overflow-hidden rounded-xl border border-stone-200 bg-stone-900 text-white">
              <div className="max-h-[420px] overflow-hidden flex items-center justify-center bg-black">
                <img
                  src={msg.media.url}
                  alt={msg.media.alt || "Image VEENEM"}
                  className="w-full h-auto max-h-[420px] object-contain"
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="p-2.5 bg-stone-950 flex items-center justify-between gap-2 text-xs">
                <p className="text-stone-300 truncate">{msg.media.caption || "Illustration VEENEM"}</p>
                <a
                  href={msg.media.url}
                  download={`veenem_${Date.now()}.png`}
                  className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-[#EF2B2D] text-white font-semibold transition flex items-center gap-1 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger</span>
                </a>
              </div>
            </div>
          )}

          {/* Bouton VEENEM Pro (uniquement sur réel quota épuisé) */}
          {isAssistant && (msg.isQuotaMessage || isQuotaExhaustedMessage(msg.content)) && (
            <div className="mt-3 pt-3 border-t border-amber-200/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-amber-50/70 p-3 rounded-xl border border-amber-200">
              <div>
                <strong className="text-xs text-amber-950 block font-bold">
                  Recharge VEENEM Pro
                </strong>
                <span className="text-[11px] text-stone-600">
                  Débloquez les questions illimitées et la radio sans restriction
                </span>
              </div>
              <button
                type="button"
                onClick={onOpenSubscription}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FCD116]" />
                <span>Découvrir VEENEM Pro</span>
              </button>
            </div>
          )}

          {/* Bouton Poursuivre (si texte partiel préservé) ou Réessayer (si coupure/saturation) */}
          {isAssistant && (msg.isInterrupted || msg.isError) && !isWelcomeMsg && (
            <div className="mt-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-amber-900 font-medium">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span>
                  {msg.partialContent
                    ? "Réponse interrompue — le texte reçu est conservé."
                    : "Réponse non aboutie (aucune question décomptée)."}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {msg.partialContent && onContinueInterruptedMessage ? (
                  <button
                    type="button"
                    onClick={() => onContinueInterruptedMessage(msg)}
                    className="px-3 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00853e] text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Poursuivre</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onRetryMessage(msg)}
                    className="px-3 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00853e] text-white font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Réessayer</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Bouton compact d'accueil vocal pour le message d'accueil */}
          {isWelcomeMsg && (
            <div className="mt-3 pt-2.5 border-t border-stone-100 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-stone-500">
                Présentation vocale officielle · BlocMonde TV 26
              </span>
              <button
                type="button"
                onClick={onSpeakWelcome}
                className="px-3 py-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                {isSpeaking ? (
                  <>
                    <Square className="w-3 h-3 fill-current text-[#EF2B2D]" />
                    <span>Arrêter</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Écouter l'accueil</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Barre d'actions épurée et compacte sur les réponses */}
          {isAssistant && !isWelcomeMsg && !msg.isStreaming && (
            <div className="mt-2.5 pt-2 border-t border-stone-100 flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-1 flex-wrap">
                {isSpeaking ? (
                  <div className="flex items-center gap-1">
                    {isSpeechPaused ? (
                      <button
                        type="button"
                        onClick={onResumeSpeaking}
                        className="px-2 py-1 rounded-md bg-emerald-50 text-[#009E49] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Reprendre</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={onPauseSpeaking}
                        className="px-2 py-1 rounded-md bg-amber-50 text-amber-700 font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onStopSpeaking}
                      className="px-2 py-1 rounded-md bg-red-50 text-red-600 font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Arrêter</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => onSpeak(msg.id, msg.content)}
                    className="px-2 py-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition flex items-center gap-1 cursor-pointer"
                    title="Écouter la réponse"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Écouter</span>
                  </button>
                )}

                {canRegenerate && onRegenerateMessage && (
                  <button
                    type="button"
                    onClick={() => onRegenerateMessage(msg.id)}
                    className="px-2 py-1 rounded-md text-stone-500 hover:text-[#009E49] hover:bg-stone-100 transition flex items-center gap-1 cursor-pointer"
                    title="Régénérer cette réponse"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Régénérer</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onCopy(msg.id, msg.content)}
                  className="px-2 py-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition flex items-center gap-1 cursor-pointer"
                  title="Copier la réponse"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#009E49]" />
                      <span className="text-[#009E49] font-semibold">Copié</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copier</span>
                    </>
                  )}
                </button>
              </div>

              {/* Menu compact Partager / PDF */}
              <div className="relative" data-share-menu>
                <button
                  type="button"
                  onClick={() => onToggleShareMenu(msg.id)}
                  className="px-2 py-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition flex items-center gap-1 cursor-pointer"
                  title="Partager ou exporter en PDF"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Partager / PDF</span>
                </button>

                {isShareOpen && (
                  <div className="absolute right-0 bottom-full mb-1 w-48 rounded-xl bg-white border border-stone-200 shadow-xl py-1 z-30 text-xs">
                    <button
                      type="button"
                      onClick={() => onShareWhatsApp(msg.content)}
                      className="w-full px-3 py-1.5 text-left text-stone-700 hover:bg-stone-50 flex items-center justify-between cursor-pointer"
                    >
                      <span>Partager sur WhatsApp</span>
                      <span className="font-mono text-[10px] text-emerald-700">WA</span>
                    </button>
                    <button
                      type="button"
                      onClick={onShareFacebook}
                      className="w-full px-3 py-1.5 text-left text-stone-700 hover:bg-stone-50 flex items-center justify-between cursor-pointer"
                    >
                      <span>Partager sur Facebook</span>
                      <span className="font-mono text-[10px] text-blue-700">FB</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenShareModal(msg)}
                      className="w-full px-3 py-1.5 text-left text-stone-700 hover:bg-stone-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Plus d'options</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDownloadPdf(msg)}
                      className="w-full px-3 py-1.5 text-left text-[#EF2B2D] font-semibold hover:bg-red-50 flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Exporter en PDF</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  },
  (prev, next) =>
    prev.msg === next.msg &&
    prev.isLastVisible === next.isLastVisible &&
    prev.isLatestAssistant === next.isLatestAssistant &&
    prev.isEditing === next.isEditing &&
    (!prev.isEditing || prev.editingText === next.editingText) &&
    prev.isSavingEdit === next.isSavingEdit &&
    prev.isCopied === next.isCopied &&
    prev.isSpeaking === next.isSpeaking &&
    prev.isSpeechPaused === next.isSpeechPaused &&
    prev.isShareOpen === next.isShareOpen
);

interface ChatViewProps {
  messages: ChatMessage[];
  isLoading: boolean;
  onSendMessage: (
    text: string,
    mode?: InteractionMode,
    topic?: InternationalTopic,
    attachedFile?: AttachedFilePayload,
    attachedImages?: AttachedImageItem[]
  ) => void;
  onStopGeneration?: () => void;
  onRegenerateMessage?: (assistantMsgId: string) => void;
  onContinueInterruptedMessage?: (msg: ChatMessage) => void;
  draftRestoreSignal?: { text: string; key: number } | null;
  onClearChat: () => void;
  onNewConversation?: () => void;
  onLoadConversationMessages?: (messages: ChatMessage[]) => void;
  onEditUserMessage?: (messageId: string, newContent: string, shouldRegenerate: boolean) => Promise<void>;
  onAppendMessage?: (msg: ChatMessage) => void;
  onReturnToWelcome?: () => void;
  onSwitchToFactCheck: (query?: string) => void;
  selectedMode: InteractionMode;
  onSelectMode: (mode: InteractionMode) => void;
  language: SupportedLanguage;
  userRole: "public" | "journalist";
  onOpenAuthModal?: () => void;
  onNavigateToStudio?: () => void;
  onNavigateToDashboard?: () => void;
  onNavigateToTranslation?: () => void;
  onToggleExpressMode?: () => void;
  isHeaderRetracted?: boolean;
  onToggleHeaderRetract?: () => void;
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  isLoading,
  onSendMessage,
  onStopGeneration,
  onRegenerateMessage,
  onContinueInterruptedMessage,
  draftRestoreSignal,
  onClearChat,
  onNewConversation,
  onLoadConversationMessages,
  onEditUserMessage,
  onAppendMessage,
  onReturnToWelcome,
  onSwitchToFactCheck,
  selectedMode,
  onSelectMode,
  language,
  onOpenAuthModal,
  onNavigateToStudio,
  onNavigateToDashboard,
  onNavigateToTranslation,
  onToggleExpressMode,
  isHeaderRetracted = false,
  onToggleHeaderRetract,
}) => {
  const { user, profile } = useAuth();
  const t = TRANSLATIONS[language] || TRANSLATIONS.fr;

  const [inputText, setInputText] = useState("");
  useEffect(() => {
    if (draftRestoreSignal?.text) {
      setInputText((prev) => {
        const nextVal = prev.trim() ? prev : draftRestoreSignal.text;
        dictationControllerRef.current?.syncManualInput(nextVal);
        return nextVal;
      });
    }
  }, [draftRestoreSignal]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [activeTopicFilter, setActiveTopicFilter] = useState<InternationalTopic>("all");
  const speakingIdRef = useRef<string | null>(null);
  const isPausedRef = useRef(false);
  const activeTopicFilterRef = useRef<InternationalTopic>("all");
  const languageRef = useRef<SupportedLanguage>(language);
  speakingIdRef.current = speakingId;
  isPausedRef.current = isPaused;
  activeTopicFilterRef.current = activeTopicFilter;
  languageRef.current = language;
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareData, setShareData] = useState<{ title: string; content: string } | null>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [showArchivesModal, setShowArchivesModal] = useState(false);
  const [savedConversations, setSavedConversations] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState<string>("");
  const [isSavingEdit, setIsSavingEdit] = useState<boolean>(false);

  // Compact popovers in toolbar, message action menus, and suggestions toggle
  const [showToolsMenu, setShowToolsMenu] = useState(false);
  const [showFiltersMenu, setShowFiltersMenu] = useState(false);
  const [openShareMenuId, setOpenShareMenuId] = useState<string | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const filtersMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      const target = event.target as Node;
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(target)) {
        setShowToolsMenu(false);
      }
      if (filtersMenuRef.current && !filtersMenuRef.current.contains(target)) {
        setShowFiltersMenu(false);
      }
      if (openShareMenuId) {
        const el = event.target as HTMLElement;
        if (!el.closest("[data-share-menu]")) {
          setOpenShareMenuId(null);
        }
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [openShareMenuId]);

  // Reconnaissance vocale déterministe (Android Chrome, 4G/5G & Desktop — zéro répétition)
  const [isListening, setIsListening] = useState(false);
  const [dictationInterim, setDictationInterim] = useState("");
  const dictationControllerRef = useRef<SpeechDictationController | null>(null);

  useEffect(() => {
    const controller = new SpeechDictationController(
      {
        onTextChange: (fullText, parts) => {
          setInputText(fullText);
          setDictationInterim(parts.interimText);
        },
        onListeningChange: (listening) => {
          setIsListening(listening);
          if (!listening) {
            setDictationInterim("");
          }
        },
        onError: (msg) => {
          if (msg) setImageLimitAlert(msg);
        },
      },
      {
        lang: mapSpeechRecognitionLang(language),
        continuous: true,
        autoRestart: true,
      }
    );
    dictationControllerRef.current = controller;
    return () => {
      controller.destroy();
      dictationControllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    dictationControllerRef.current?.setLang(mapSpeechRecognitionLang(language));
  }, [language]);

  const handleToggleListening = () => {
    const controller = dictationControllerRef.current;
    if (!controller) return;

    if (controller.getIsListening() || isListening) {
      controller.stop();
      setTimeout(() => inputRef.current?.focus(), 60);
      return;
    }

    setImageLimitAlert(null);
    controller.setLang(mapSpeechRecognitionLang(language));
    controller.start(inputText);
  };

  // Quotas 20 questions / 21h & Modales Souscription / Avis
  const [subscriptionModalOpen, setSubscriptionModalOpen] = useState(false);
  const [ratingModalOpen, setRatingModalOpen] = useState(false);
  const [usageState, setUsageState] = useState<UserUsageState | null>(null);
  const [countdownFormatted, setCountdownFormatted] = useState<string>("");

  // Detect prefilled prompt from HomeView action buttons
  useEffect(() => {
    try {
      const prefill = sessionStorage.getItem("bmt26_chat_prefill");
      if (prefill) {
        setInputText(prefill);
        sessionStorage.removeItem("bmt26_chat_prefill");
      }
    } catch {}
  }, []);

  const refreshUsage = useCallback(async (force = false) => {
    try {
      const uid = user?.uid || "anonymous_user";
      const emailQ = user?.email ? `&userEmail=${encodeURIComponent(user.email)}` : "";
      const data = await cachedFetchJson<{ success: boolean; usage: UserUsageState }>(
        `/api/usage/status?userId=${encodeURIComponent(uid)}${emailQ}`,
        { ttlMs: 15000, forceRefresh: force }
      );
      if (data?.success && data.usage) {
        setUsageState(data.usage);
      }
    } catch (e) {
      console.warn("Usage fetch notice:", e);
    }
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

    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      refreshUsage(false);
    }, 30000);
    return () => {
      window.removeEventListener("veenem-usage-updated", onUsageUpdated);
      clearInterval(interval);
    };
  }, [refreshUsage]);

  useEffect(() => {
    if (!usageState?.cycleResetAt) return;
    const calc = () => {
      const now = Date.now();
      const diff = Math.max(0, usageState.cycleResetAt - now);
      const h = Math.floor(diff / (1000 * 60 * 60));
      const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      setCountdownFormatted(`${String(h).padStart(2, "0")} h ${String(m).padStart(2, "0")} min`);
    };
    calc();
    const timer = setInterval(calc, 30000);
    return () => clearInterval(timer);
  }, [usageState]);

  // Auto-updating timer for 20-minute session masking rule (uniquement si messages actifs)
  const [currentTime, setCurrentTime] = useState<number>(() => Date.now());
  useEffect(() => {
    if (messages.length <= 1) return;
    const timer = setInterval(() => {
      if (typeof document === "undefined" || document.visibilityState === "visible") {
        setCurrentTime(Date.now());
      }
    }, 20000);
    return () => clearInterval(timer);
  }, [messages.length]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const newAnswerRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const replaceImageInputRef = useRef<HTMLInputElement>(null);
  const replacingImageIdRef = useRef<string | null>(null);

  // Immediate input focus on mount
  useEffect(() => {
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 150);
    return () => clearTimeout(timer);
  }, []);

  // Auto-expand textarea gracefully up to 136px via rAF (sans forced reflow synchrone par touche)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const rafId = requestAnimationFrame(() => {
      el.style.height = "auto";
      const nextHeight = inputText ? Math.min(Math.max(el.scrollHeight, 38), 136) : 38;
      el.style.height = `${nextHeight}px`;
    });
    return () => cancelAnimationFrame(rafId);
  }, [inputText]);

  // Distribution Veenem helpers
  const [distributionCopied, setDistributionCopied] = useState(false);
  const [canWebShare, setCanWebShare] = useState(false);
  const [pwaPromptEvent, setPwaPromptEvent] = useState<any>(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setCanWebShare(!!navigator.share);
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches || (window.navigator as any).standalone === true;
      setIsPwaInstalled(isStandalone);

      const handler = (e: any) => {
        e.preventDefault();
        setPwaPromptEvent(e);
      };
      window.addEventListener("beforeinstallprompt", handler);
      return () => window.removeEventListener("beforeinstallprompt", handler);
    }
  }, []);

  const getPublicVeenemUrl = () => getAppPublicUrl();

  const handleShareVeenem = async () => {
    const pubUrl = getPublicVeenemUrl();
    const sharePayload = {
      title: "VEENEM — BlocMonde TV 26",
      text: "VEENEM — BlocMonde TV 26\n\nDécouvrez Veenem, l'intelligence artificielle de BlocMonde TV 26.\n" + pubUrl,
      url: pubUrl,
    };
    if (navigator.share) {
      try {
        await navigator.share(sharePayload);
        return;
      } catch {}
    }
    handleCopyVeenemLink();
  };

  const handleCopyVeenemLink = async () => {
    try {
      const pubUrl = getPublicVeenemUrl();
      await navigator.clipboard.writeText(pubUrl);
      setDistributionCopied(true);
      setTimeout(() => setDistributionCopied(false), 2500);
    } catch {}
  };

  const handleInstallVeenemPwa = async () => {
    if (pwaPromptEvent) {
      await pwaPromptEvent.prompt();
      const choice = await pwaPromptEvent.userChoice;
      if (choice.outcome === "accepted") {
        setIsPwaInstalled(true);
        setPwaPromptEvent(null);
      }
    } else {
      window.location.href = "/download";
    }
  };

  const fetchConversations = async () => {
    setLoadingHistory(true);
    try {
      const userId = user ? user.uid : "anonymous_user";
      const headers: Record<string, string> = {};
      if (user) {
        try {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        } catch {}
      }
      const res = await fetch(`/api/conversations?userId=${encodeURIComponent(userId)}`, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.conversations)) {
          setSavedConversations(data.conversations);
        }
      }
    } catch (e) {
      console.warn("Could not load conversations", e);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleOpenHistory = () => {
    setShowHistoryModal(true);
    fetchConversations();
  };

  const handleSelectSavedConv = async (convId: string) => {
    try {
      const userId = user ? user.uid : "anonymous_user";
      const headers: Record<string, string> = {};
      if (user) {
        try {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        } catch {}
      }
      const res = await fetch(`/api/conversations/${encodeURIComponent(convId)}?userId=${encodeURIComponent(userId)}`, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.conversation?.messages) {
          const loadedMsgs: ChatMessage[] = data.conversation.messages.map((m: any) => ({
            id: m.id || `msg-${Date.now()}`,
            role: m.role,
            content: m.content,
            timestamp: m.timestamp || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            source: m.source || "Rédaction BlocMonde TV 26",
            status: m.status,
            confidence: m.confidence,
          }));
          if (onLoadConversationMessages) {
            onLoadConversationMessages(loadedMsgs);
          }
          setShowHistoryModal(false);
        }
      }
    } catch (e) {
      console.warn("Failed to load conversation", e);
    }
  };

  const handleDeleteSavedConv = async (convId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      const userId = user ? user.uid : "anonymous_user";
      const headers: Record<string, string> = {};
      if (user) {
        try {
          headers.Authorization = `Bearer ${await user.getIdToken()}`;
        } catch {}
      }
      await fetch(`/api/conversations/${encodeURIComponent(convId)}?userId=${encodeURIComponent(userId)}`, { method: "DELETE", headers });
      setSavedConversations((prev) => prev.filter((c) => c.id !== convId));
    } catch (err) {
      console.warn("Failed to delete", err);
    }
  };

  const handleExportFullChat = () => {
    const textContent = messages
      .map((m) => `[${m.timestamp}] ${m.role === "user" ? "UTILISATEUR" : "VEENEM (BLOCMONDE TV 26)"} :\n${m.content}\n`)
      .join("\n----------------------------------------\n\n");

    const blob = new Blob([textContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Veenem_Conversation_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 20-Minutes session masking rule
  const TWENTY_MINUTES_MS = 20 * 60 * 1000;

  const { visibleMessages, archivedMessages } = useMemo(() => {
    const filtered = messages.filter((m) => {
      if (m.id === "msg-welcome" || m.id.startsWith("msg-welcome")) return true;
      if (m.createdAtMs && currentTime - m.createdAtMs > TWENTY_MINUTES_MS) {
        return false;
      }
      return true;
    });

    const welcomeMsg = messages.find((m) => m.id === "msg-welcome" || m.id.startsWith("msg-welcome")) || {
      id: "msg-welcome",
      role: "assistant" as const,
      content: `Bienvenue sur **VEENEM**, l'intelligence au service de l'information.\nComment puis-je vous aider aujourd'hui ?\n\n*BlocMonde TV 26 — BMT26*`,
      timestamp: "En direct",
      createdAtMs: Date.now(),
      source: "Rédaction Centrale BlocMonde TV 26",
      categoryType: "SOURCE_OFFICIELLE_BMT26" as const,
    };

    const otherVisible = filtered.filter((m) => m.id !== "msg-welcome" && !m.id.startsWith("msg-welcome"));
    const visible: ChatMessage[] = [welcomeMsg, ...otherVisible];

    const archived = messages.filter((m) => {
      if (m.id === "msg-welcome" || m.id.startsWith("msg-welcome")) return false;
      return m.createdAtMs ? currentTime - m.createdAtMs > TWENTY_MINUTES_MS : false;
    });

    return { visibleMessages: visible, archivedMessages: archived };
  }, [messages, currentTime]);

  // Automatically persist masked messages to the user's private archives
  useEffect(() => {
    if (archivedMessages.length > 0 && user?.uid) {
      user
        .getIdToken()
        .then((token) =>
          fetch("/api/chat/archives", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              userId: user.uid,
              conversationId: `conv-autoarch-${messages[0]?.id || Date.now()}`,
              title: messages.find((m) => m.role === "user")?.content?.slice(0, 60) || "Échange Veenem",
              messages: archivedMessages,
              mode: selectedMode,
            }),
          })
        )
        .catch(() => {});
    }
  }, [archivedMessages.length, user, selectedMode]);

  const handleSpeakWelcome = useCallback(() => {
    const welcome = `Bienvenue sur VEENEM, l'intelligence au service de l'information. Comment puis-je vous aider aujourd'hui ? BlocMonde TV 26 — BMT26.`;
    handleSpeak("msg-welcome", welcome);
  }, []);

  const [attachedFile, setAttachedFile] = useState<AttachedFilePayload | null>(null);
  const [attachedImages, setAttachedImages] = useState<AttachedImageItem[]>([]);
  const [imageLimitAlert, setImageLimitAlert] = useState<string | null>(null);
  const [isReadingImages, setIsReadingImages] = useState(false);
  const [previewZoomModal, setPreviewZoomModal] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && previewZoomModal) {
        setPreviewZoomModal(null);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [previewZoomModal]);

  const [queuedPrompts, setQueuedPrompts] = useState<{
    text: string;
    mode?: InteractionMode;
    topic?: InternationalTopic;
    attachedFile?: AttachedFilePayload;
    attachedImages?: AttachedImageItem[];
  }[]>([]);

  const [userIsScrolledUp, setUserIsScrolledUp] = useState(false);

  const [dynamicSuggestions, setDynamicSuggestions] = useState<any[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);

  const fetchDynamicSuggestions = useCallback(async (force = false) => {
    setLoadingSuggestions(true);
    try {
      const data = await cachedFetchJson<{ success: boolean; suggestions: any[] }>(
        "/api/ai/dynamic-suggestions",
        { ttlMs: 120000, forceRefresh: force }
      );
      if (data?.success && Array.isArray(data.suggestions) && data.suggestions.length > 0) {
        setDynamicSuggestions(data.suggestions);
      }
    } catch (e) {
      console.warn("Dynamic suggestions notice:", e);
    } finally {
      setLoadingSuggestions(false);
    }
  }, []);

  useEffect(() => {
    fetchDynamicSuggestions(false);
  }, [fetchDynamicSuggestions]);

  useEffect(() => {
    if (!isLoading && queuedPrompts.length > 0) {
      const nextPrompt = queuedPrompts[0];
      setQueuedPrompts((prev) => prev.slice(1));
      onSendMessage(
        nextPrompt.text,
        nextPrompt.mode,
        nextPrompt.topic,
        nextPrompt.attachedFile,
        nextPrompt.attachedImages
      );
    }
  }, [isLoading, queuedPrompts, onSendMessage]);

  const handleRemoveImage = (id: string) => {
    setAttachedImages((prev) => prev.filter((img) => img.id !== id));
    setImageLimitAlert(null);
  };

  const handleStartReplaceImage = (id: string) => {
    replacingImageIdRef.current = id;
    replaceImageInputRef.current?.click();
  };

  const handleReplaceImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetId = replacingImageIdRef.current;
    if (!file || !targetId) return;

    if (!file.type.startsWith("image/")) {
      setImageLimitAlert("Veuillez sélectionner un fichier image valide (JPG, PNG, WEBP, GIF).");
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setImageLimitAlert("L'image est trop volumineuse (maximum 15 Mo).");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64Data = dataUrl.split(",")[1];
      setAttachedImages((prev) =>
        prev.map((img) =>
          img.id === targetId
            ? {
                id: `img-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
                name: file.name,
                type: file.type || "image/jpeg",
                size: file.size,
                dataUrl,
                base64: base64Data,
                mimeType: file.type || "image/jpeg",
              }
            : img
        )
      );
      replacingImageIdRef.current = null;
      if (replaceImageInputRef.current) replaceImageInputRef.current.value = "";
    };
    reader.readAsDataURL(file);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;

    setImageLimitAlert(null);

    const imageFiles: File[] = [];
    const docFiles: File[] = [];

    for (const f of files) {
      if (f.type.startsWith("image/")) {
        imageFiles.push(f);
      } else {
        docFiles.push(f);
      }
    }

    if (docFiles.length > 0) {
      const file = docFiles[0];
      if (file.size > 15 * 1024 * 1024) {
        setImageLimitAlert("Le fichier est trop volumineux (maximum 15 Mo).");
      } else {
        const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
        if (isPdf) {
          const reader = new FileReader();
          reader.onload = () => {
            const result = reader.result as string;
            const base64Data = result.split(",")[1];
            setAttachedFile({
              name: file.name,
              type: file.type || "application/pdf",
              size: file.size,
              inlineData: {
                mimeType: file.type || "application/pdf",
                data: base64Data,
              },
            });
          };
          reader.readAsDataURL(file);
        } else {
          const reader = new FileReader();
          reader.onload = () => {
            const text = reader.result as string;
            setAttachedFile({
              name: file.name,
              type: file.type || "text/plain",
              size: file.size,
              textContent: text,
            });
          };
          reader.readAsText(file);
        }
      }
    }

    if (imageFiles.length > 0) {
      const currentCount = attachedImages.length;
      const incomingCount = imageFiles.length;
      const totalCount = currentCount + incomingCount;

      if (totalCount > 3) {
        setImageLimitAlert("Vous pouvez joindre 3 images maximum par question.");
        if (e.target) e.target.value = "";
        return;
      }

      const validFilesToProcess: File[] = [];
      for (const f of imageFiles) {
        if (f.size > 15 * 1024 * 1024) {
          setImageLimitAlert(`L'image "${f.name}" est trop volumineuse (maximum 15 Mo).`);
          continue;
        }
        const isDuplicate = attachedImages.some(
          (existing) => existing.name === f.name && existing.size === f.size
        );
        if (isDuplicate) continue;
        validFilesToProcess.push(f);
      }

      if (validFilesToProcess.length === 0) {
        if (e.target) e.target.value = "";
        return;
      }

      setIsReadingImages(true);
      const readPromises = validFilesToProcess.map((file) => {
        return new Promise<AttachedImageItem>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result as string;
            const base64 = dataUrl.split(",")[1] || "";
            resolve({
              id: `img-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
              name: file.name,
              type: file.type || "image/jpeg",
              size: file.size,
              dataUrl,
              base64,
              mimeType: file.type || "image/jpeg",
            });
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      });

      Promise.all(readPromises)
        .then((newImages) => {
          setAttachedImages((prev) => [...prev, ...newImages].slice(0, 3));
        })
        .catch((err) => {
          console.warn("Erreur lecture image:", err);
        })
        .finally(() => {
          setIsReadingImages(false);
          if (e.target) e.target.value = "";
        });
    }
  };

  const userIsScrolledUpRef = useRef(false);

  // Positionner au début de la nouvelle réponse puis suivre doucement le flux sans gêner la lecture
  useEffect(() => {
    if (isLoading && !userIsScrolledUpRef.current) {
      const timer = setTimeout(() => {
        const container = scrollContainerRef.current;
        const target = newAnswerRef.current;
        if (container && target && !userIsScrolledUpRef.current) {
          const offsetTop = target.offsetTop - container.offsetTop;
          container.scrollTo({ top: Math.max(0, offsetTop - 12), behavior: "smooth" });
        }
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [isLoading]);

  // Suivi fluide du texte généré via rAF tant que l'utilisateur n'est pas remonté lire plus haut
  const lastStreamingContentLen = isLoading ? (messages[messages.length - 1]?.content?.length || 0) : 0;
  useEffect(() => {
    if (!isLoading || userIsScrolledUpRef.current) return;
    const rafId = requestAnimationFrame(() => {
      const container = scrollContainerRef.current;
      if (!container || userIsScrolledUpRef.current) return;
      const distanceToBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
      if (distanceToBottom > 8 && distanceToBottom < 260) {
        container.scrollTop = container.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(rafId);
  }, [isLoading, lastStreamingContentLen]);

  const handleContainerScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const scrolledUp = distanceToBottom > 110;
    userIsScrolledUpRef.current = scrolledUp;
    setUserIsScrolledUp(scrolledUp);
  };

  const handleScrollToBottom = () => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
    userIsScrolledUpRef.current = false;
    setUserIsScrolledUp(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() && !attachedFile && attachedImages.length === 0) return;

    if (usageState && !usageState.isUnlimited && usageState.remainingQuestions <= 0) {
      const quotaText = getQuotaExhaustedOfficialMessage(user, profile);
      const lastMsg = messages[messages.length - 1];
      const isAlreadyLast = lastMsg && isQuotaExhaustedMessage(lastMsg.content);

      if (!isAlreadyLast) {
        if (inputText.trim()) {
          const userMsg: ChatMessage = {
            id: `user-${Date.now()}`,
            role: "user",
            content: inputText.trim(),
            timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            createdAtMs: Date.now(),
          };
          onAppendMessage?.(userMsg);
        }

        const quotaAssistantMsg: ChatMessage = {
          id: `veenem-quota-${Date.now()}`,
          role: "assistant",
          content: quotaText,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          createdAtMs: Date.now(),
          source: "VEENEM Pro • BlocMonde TV 26",
          isQuotaMessage: true,
          status: "CONFIRMÉE",
        };
        onAppendMessage?.(quotaAssistantMsg);
      }

      dictationControllerRef.current?.reset();
      setDictationInterim("");
      setInputText("");
      setAttachedFile(null);
      setAttachedImages([]);
      setImageLimitAlert(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setTimeout(() => handleScrollToBottom(), 80);
      return;
    }

    if (isLoading) {
      setQueuedPrompts((prev) => [
        ...prev,
        {
          text: inputText.trim(),
          mode: selectedMode,
          topic: activeTopicFilter !== "all" ? activeTopicFilter : undefined,
          attachedFile: attachedFile || undefined,
          attachedImages: attachedImages.length > 0 ? [...attachedImages] : undefined,
        },
      ]);
      dictationControllerRef.current?.reset();
      setDictationInterim("");
      setInputText("");
      setAttachedFile(null);
      setAttachedImages([]);
      setImageLimitAlert(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    userIsScrolledUpRef.current = false;
    setUserIsScrolledUp(false);
    setShowSuggestions(false);
    const outgoingText = inputText.trim();
    dictationControllerRef.current?.reset();
    setDictationInterim("");
    onSendMessage(
      outgoingText,
      selectedMode,
      activeTopicFilter !== "all" ? activeTopicFilter : undefined,
      attachedFile || undefined,
      attachedImages.length > 0 ? attachedImages : undefined
    );
    setInputText("");
    setAttachedFile(null);
    setAttachedImages([]);
    setImageLimitAlert(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const handleCopy = useCallback(async (id: string, text: string) => {
    const formatted = formatWithOfficialSignature(text);
    const success = await copyToClipboard(formatted);
    if (success) {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    }
  }, []);

  const handleDownloadPdf = useCallback((msg: ChatMessage) => {
    const curFilter = activeTopicFilterRef.current;
    exportToPdf({
      title: "RAPPORT D'ANALYSE GÉOPOLITIQUE — VEENEM",
      topic: curFilter !== "all" ? curFilter : undefined,
      response: msg.content,
      status: msg.status as string | undefined,
      sources: msg.sources?.map((s) => (typeof s === "string" ? s : s.name)),
      date: msg.timestamp,
    }).catch((err) => {
      try {
        const payload = JSON.stringify({ kind: "pdf_export", reason: err?.message || "Erreur export PDF" });
        if (navigator.sendBeacon) {
          navigator.sendBeacon("/api/telemetry/download-error", new Blob([payload], { type: "application/json" }));
        }
      } catch {}
    });
  }, []);

  const handleOpenShare = useCallback((msg: ChatMessage) => {
    setShareData({
      title: "ANALYSE VEENEM — BLOCMONDE TV 26",
      content: msg.content,
    });
    setShareModalOpen(true);
  }, []);

  const handleShareWhatsAppMsg = useCallback((text: string) => {
    const pubUrl = getAppPublicUrl();
    const cleanSnippet = text.replace(/[*#_`]/g, "").slice(0, 300) + (text.length > 300 ? "..." : "");
    const shareText = encodeURIComponent(`*ANALYSE VEENEM — BLOCMONDE TV 26*\n\n${cleanSnippet}\n\nConsulter la suite : ${pubUrl}`);
    if (typeof window !== "undefined") {
      window.open(`https://api.whatsapp.com/send?text=${shareText}`, "_blank");
    }
  }, []);

  const handleShareFacebookMsg = useCallback(() => {
    const pubUrl = getAppPublicUrl();
    if (typeof window !== "undefined") {
      window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(pubUrl)}`, "_blank");
    }
  }, []);

  const handlePauseSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
        window.speechSynthesis.pause();
        setIsPaused(true);
      }
    }
  }, []);

  const handleResumeSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setIsPaused(false);
      }
    }
  }, []);

  const handleSpeak = useCallback((id: string, text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      console.warn("La synthèse vocale n'est pas prise en charge.");
      return;
    }

    if (speakingIdRef.current === id) {
      if (window.speechSynthesis.speaking) {
        if (isPausedRef.current) {
          window.speechSynthesis.resume();
          setIsPaused(false);
        } else {
          window.speechSynthesis.pause();
          setIsPaused(true);
        }
      }
      return;
    }

    window.speechSynthesis.cancel();
    setIsPaused(false);

    const cleanText = text.replace(/[*#_`]/g, "");
    const utterance = new SpeechSynthesisUtterance(cleanText);

    const speechLangMap: Record<SupportedLanguage, string> = {
      fr: "fr-FR",
      en: "en-US",
      mo: "fr-FR",
      es: "es-ES",
      ar: "ar-SA",
    };
    utterance.lang = speechLangMap[languageRef.current] || "fr-FR";
    utterance.rate = 1.0;

    utterance.onend = () => {
      setSpeakingId(null);
      setIsPaused(false);
    };
    utterance.onerror = () => {
      setSpeakingId(null);
      setIsPaused(false);
    };

    setSpeakingId(id);
    window.speechSynthesis.speak(utterance);
  }, []);

  const handleStopSpeaking = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeakingId(null);
      setIsPaused(false);
    }
  }, []);

  const handleReloadPrompt = useCallback((content: string) => {
    dictationControllerRef.current?.syncManualInput(content);
    setDictationInterim("");
    setInputText(content);
    inputRef.current?.focus();
  }, []);

  const handleStartEdit = useCallback((id: string, content: string) => {
    setEditingMessageId(id);
    setEditingText(content);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMessageId(null);
    setEditingText("");
  }, []);

  const handleSaveEdit = useCallback(
    async (id: string, regenerate: boolean) => {
      const trimmed = editingText.trim();
      if (!trimmed) return;
      setIsSavingEdit(true);
      try {
        await onEditUserMessage?.(id, trimmed, regenerate);
        setEditingMessageId(null);
        setEditingText("");
      } finally {
        setIsSavingEdit(false);
      }
    },
    [editingText, onEditUserMessage]
  );

  const handleToggleShareMenu = useCallback((id: string) => {
    setOpenShareMenuId((prev) => (prev === id ? null : id));
  }, []);

  const handleOpenSubscription = useCallback(() => {
    setSubscriptionModalOpen(true);
  }, []);

  const handleShareWhatsAppRow = useCallback((content: string) => {
    setOpenShareMenuId(null);
    handleShareWhatsAppMsg(content);
  }, []);

  const handleShareFacebookRow = useCallback(() => {
    setOpenShareMenuId(null);
    handleShareFacebookMsg();
  }, []);

  const handleOpenShareRow = useCallback((msg: ChatMessage) => {
    setOpenShareMenuId(null);
    handleOpenShare(msg);
  }, []);

  const handleDownloadPdfRow = useCallback(
    (msg: ChatMessage) => {
      setOpenShareMenuId(null);
      handleDownloadPdf(msg);
    },
    [handleDownloadPdf]
  );

  const handleRetryMessageRow = useCallback(
    (msg: ChatMessage) => {
      userIsScrolledUpRef.current = false;
      setUserIsScrolledUp(false);
      if (onRegenerateMessage) {
        onRegenerateMessage(msg.id);
        return;
      }
      const retryPrompt =
        msg.originalPrompt ||
        visibleMessages
          .slice(0, visibleMessages.findIndex((m) => m.id === msg.id))
          .reverse()
          .find((m) => m.role === "user")?.content;
      if (retryPrompt) {
        onSendMessage(retryPrompt, msg.mode || selectedMode);
      }
    },
    [onRegenerateMessage, onSendMessage, selectedMode, visibleMessages]
  );

  const filteredPrompts = useMemo(
    () =>
      PRESET_PROMPTS.filter((p) => {
        if (activeTopicFilter === "all") return true;
        return p.topic === activeTopicFilter || p.category === activeTopicFilter;
      }),
    [activeTopicFilter]
  );

  const activeFilterLabelMap: Record<InternationalTopic, string> = {
    all: t.filters.all,
    geopolitics: t.filters.geopolitics,
    economy: t.filters.economy,
    innovation: t.filters.innovation,
    aes: t.filters.aes,
    factcheck: t.filters.factcheck,
  };

  const suggestionsVisible = showSuggestions;
  const isQuotaBlocked = Boolean(usageState && !usageState.isUnlimited && usageState.remainingQuestions <= 0);

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 w-full max-w-full bg-stone-50/70 overflow-hidden">
      {/* 1. Barre de contrôle unique et compacte (1 seule ligne, sans empilement ni collision mobile) */}
      <div className="h-9 sm:h-10 bg-white/95 backdrop-blur-xs border-b border-stone-200/80 px-2 sm:px-5 flex-shrink-0 w-full z-20">
        <div className="max-w-5xl mx-auto h-full flex items-center justify-between gap-1.5 sm:gap-2">
          {/* Gauche : Mode + Filtres compacts */}
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <div className="flex items-center gap-0.5 bg-stone-100 p-0.5 rounded-lg border border-stone-200/80 shrink-0">
              <button
                type="button"
                onClick={() => onSelectMode("chat")}
                className={`flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  selectedMode === "chat"
                    ? "bg-white text-stone-900 shadow-2xs font-bold"
                    : "text-stone-500 hover:text-stone-900"
                }`}
                title="Mode conversationnel direct"
              >
                <Sparkles className="w-3 h-3 text-[#009E49] hidden sm:inline" />
                <span>Standard</span>
              </button>

              <button
                type="button"
                onClick={() => onSelectMode("expert")}
                className={`flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  selectedMode === "expert"
                    ? "bg-stone-900 text-white shadow-2xs font-bold"
                    : "text-stone-500 hover:text-stone-900"
                }`}
                title="Mode Décisionnaire & Stratégique pour experts et dirigeants"
              >
                <Briefcase className="w-3 h-3 text-[#FCD116] hidden sm:inline" />
                <span>Décisionnaire</span>
              </button>
            </div>

            {/* Popover Filtres thématiques */}
            <div className="relative shrink-0" ref={filtersMenuRef}>
              <button
                type="button"
                onClick={() => setShowFiltersMenu((prev) => !prev)}
                className={`flex items-center gap-1 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                  activeTopicFilter !== "all"
                    ? "bg-stone-900 text-white border-stone-900"
                    : "bg-white hover:bg-stone-100 text-stone-700 border-stone-200"
                }`}
                title="Filtrer les thématiques"
              >
                <Filter className="w-3 h-3 text-[#EF2B2D]" />
                <span className="hidden md:inline">
                  {activeTopicFilter === "all" ? "Filtres" : activeFilterLabelMap[activeTopicFilter]}
                </span>
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>

              {showFiltersMenu && (
                <div className="absolute left-0 mt-1.5 w-52 rounded-xl bg-white border border-stone-200 shadow-xl py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Cadrage thématique
                  </div>
                  {(
                    [
                      { id: "all", label: t.filters.all, icon: <Globe className="w-3.5 h-3.5 text-stone-500" /> },
                      { id: "geopolitics", label: t.filters.geopolitics, icon: <span>🌍</span> },
                      { id: "economy", label: t.filters.economy, icon: <TrendingUp className="w-3.5 h-3.5 text-[#EF2B2D]" /> },
                      { id: "innovation", label: t.filters.innovation, icon: <Zap className="w-3.5 h-3.5 text-purple-600" /> },
                      { id: "aes", label: t.filters.aes, icon: <span>🇧🇫</span> },
                      { id: "factcheck", label: t.filters.factcheck, icon: <ShieldCheck className="w-3.5 h-3.5 text-[#EF2B2D]" /> },
                    ] as const
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTopicFilter(item.id);
                        setShowFiltersMenu(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 text-left hover:bg-stone-50 transition cursor-pointer ${
                        activeTopicFilter === item.id ? "font-bold text-[#009E49] bg-emerald-50/50" : "text-stone-700"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        {item.icon}
                        <span>{item.label}</span>
                      </span>
                      {activeTopicFilter === item.id && <Check className="w-3.5 h-3.5 text-[#009E49]" />}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Droite : Restaurer l'en-tête + Nouvelle discussion + Menu Outils compact */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {isHeaderRetracted && onToggleHeaderRetract && (
              <button
                type="button"
                onClick={onToggleHeaderRetract}
                className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                title="Réafficher l'en-tête principal"
              >
                <ChevronDown className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">En-tête</span>
              </button>
            )}

            {onNewConversation && (
              <button
                type="button"
                onClick={onNewConversation}
                className="flex items-center gap-1 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-[#009E49] hover:bg-[#00853e] text-white text-[11px] font-bold transition cursor-pointer whitespace-nowrap shadow-2xs"
                title="Démarrer une nouvelle discussion vierge"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Nouvelle</span>
              </button>
            )}

            {/* Menu Outils & Distribution */}
            <div className="relative" ref={toolsMenuRef}>
              <button
                type="button"
                onClick={() => setShowToolsMenu((prev) => !prev)}
                aria-expanded={showToolsMenu}
                aria-label="Outils de conversation"
                className="flex items-center gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-200/80 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                title="Historique, Archives, Tableau de bord, Export & Partage"
              >
                <MoreHorizontal className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Outils</span>
                {archivedMessages.length > 0 && (
                  <span className="ml-0.5 text-[10px] font-bold text-amber-700 tabular-nums">
                    ({archivedMessages.length})
                  </span>
                )}
              </button>

              {showToolsMenu && (
                <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-stone-200 shadow-xl py-1.5 z-50 text-xs animate-in fade-in zoom-in-95 duration-100">
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Navigation & Espace
                  </div>
                  {onNavigateToDashboard && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        onNavigateToDashboard();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-800 hover:bg-stone-50 font-semibold transition cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5 text-amber-600" />
                      <span>Tableau de bord BMT26</span>
                    </button>
                  )}
                  {onNavigateToTranslation && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        onNavigateToTranslation();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-800 hover:bg-stone-50 font-semibold transition cursor-pointer"
                    >
                      <Languages className="w-3.5 h-3.5 text-[#009E49]" />
                      <span>TRADUCTION MULTILINGUE</span>
                    </button>
                  )}
                  {onToggleExpressMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        onToggleExpressMode();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5 text-[#009E49]" />
                      <span>Mode Express</span>
                    </button>
                  )}
                  {onReturnToWelcome && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        onReturnToWelcome();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-[#009E49]" />
                      <span>Accueil VEENEM</span>
                    </button>
                  )}

                  <div className="my-1 border-t border-stone-100" />
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Conversations
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowToolsMenu(false);
                      handleOpenHistory();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-[#009E49]" />
                    <span>Historique sauvegardé</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowToolsMenu(false);
                      setShowArchivesModal(true);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Archive className="w-3.5 h-3.5 text-amber-600" />
                      <span>Archives (20 min)</span>
                    </span>
                    {archivedMessages.length > 0 && (
                      <span className="text-[11px] font-bold text-amber-700 tabular-nums">
                        {archivedMessages.length}
                      </span>
                    )}
                  </button>

                  {messages.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setShowToolsMenu(false);
                          handleExportFullChat();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5 text-stone-500" />
                        <span>Exporter (.txt)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setShowToolsMenu(false);
                          onClearChat();
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50 font-medium transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Effacer la conversation</span>
                      </button>
                    </>
                  )}

                  <div className="my-1 border-t border-stone-100" />
                  <div className="px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-stone-400">
                    Distribution VEENEM
                  </div>

                  {canWebShare && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        handleShareVeenem();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-[#EF2B2D]" />
                      <span>Partager VEENEM</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCopyVeenemLink}
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    {distributionCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#009E49]" />
                        <span className="text-[#009E49] font-bold">Lien copié !</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-stone-500" />
                        <span>Copier le lien</span>
                      </>
                    )}
                  </button>

                  {!isPwaInstalled && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowToolsMenu(false);
                        handleInstallVeenemPwa();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5 text-[#009E49]" />
                      <span>Installer l'application</span>
                    </button>
                  )}

                  <a
                    href="/download"
                    className="w-full flex items-center gap-2 px-3 py-2 text-left text-stone-700 hover:bg-stone-50 font-medium transition cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5 text-[#EF2B2D]" />
                    <span>Télécharger (Android / PWA)</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Zone principale de conversation (80%+ d'espace utile, défilement fluide bidirectionnel) */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollContainerRef}
          onScroll={handleContainerScroll}
          className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] px-3 sm:px-6 lg:px-10 py-3 sm:py-5"
        >
          <div className="max-w-4xl lg:max-w-5xl mx-auto space-y-5 pb-2">
            {/* Session Masking Notification Banner (20 Minutes Rule) */}
            {archivedMessages.length > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-amber-600 flex-shrink-0" />
                  <span>
                    <strong>Archives (20 min) :</strong> {archivedMessages.length} échange(s) archivé(s) automatiquement.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowArchivesModal(true)}
                  className="px-3 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>Consulter</span>
                </button>
              </div>
            )}

            {visibleMessages.map((msg, msgIdx) => {
              const isAssistant = msg.role === "assistant";
              const isLastVisible = msgIdx === visibleMessages.length - 1;
              const isLatestAssistant = isAssistant && (Boolean(msg.isStreaming) || isLastVisible);

              return (
                <ChatMessageItem
                  key={msg.id}
                  msg={msg}
                  isLastVisible={isLastVisible}
                  isLatestAssistant={isLatestAssistant}
                  newAnswerRef={isLatestAssistant ? newAnswerRef : undefined}
                  isEditing={editingMessageId === msg.id}
                  editingText={editingMessageId === msg.id ? editingText : ""}
                  isSavingEdit={isSavingEdit}
                  isCopied={copiedId === msg.id}
                  isSpeaking={speakingId === msg.id}
                  isSpeechPaused={speakingId === msg.id ? isPaused : false}
                  isShareOpen={openShareMenuId === msg.id}
                  canEditUserMessage={Boolean(onEditUserMessage)}
                  canRegenerate={Boolean(onRegenerateMessage)}
                  onReloadPrompt={handleReloadPrompt}
                  onStartEdit={handleStartEdit}
                  onChangeEditText={setEditingText}
                  onCancelEdit={handleCancelEdit}
                  onSaveEdit={handleSaveEdit}
                  onZoomImage={setPreviewZoomModal}
                  onOpenSubscription={handleOpenSubscription}
                  onRetryMessage={handleRetryMessageRow}
                  onContinueInterruptedMessage={onContinueInterruptedMessage}
                  onSpeakWelcome={handleSpeakWelcome}
                  onSpeak={handleSpeak}
                  onPauseSpeaking={handlePauseSpeaking}
                  onResumeSpeaking={handleResumeSpeaking}
                  onStopSpeaking={handleStopSpeaking}
                  onRegenerateMessage={onRegenerateMessage}
                  onCopy={handleCopy}
                  onToggleShareMenu={handleToggleShareMenu}
                  onShareWhatsApp={handleShareWhatsAppRow}
                  onShareFacebook={handleShareFacebookRow}
                  onOpenShareModal={handleOpenShareRow}
                  onDownloadPdf={handleDownloadPdfRow}
                />
              );
            })}

            {/* Suggestions rapides directement intégrées à l'écran d'accueil sans réduire la hauteur de discussion */}
            {visibleMessages.length <= 1 && (
              <div className="pl-9 sm:pl-11 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fetchDynamicSuggestions(true)}
                  disabled={loadingSuggestions}
                  title="Actualiser les suggestions"
                  className="p-1.5 rounded-full text-stone-400 hover:text-stone-800 hover:bg-stone-200/60 transition cursor-pointer flex-shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingSuggestions ? "animate-spin" : ""}`} />
                </button>
                {(dynamicSuggestions.length > 0 ? dynamicSuggestions : filteredPrompts).map((p: any) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setShowSuggestions(false);
                      onSendMessage(p.prompt, (p.mode as InteractionMode) || "chat", p.topic);
                    }}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-white hover:bg-stone-100 text-stone-700 hover:text-stone-950 border border-stone-200 text-xs font-medium transition cursor-pointer shadow-2xs"
                  >
                    <span>{p.label}</span>
                    <ArrowUpRight className="w-3 h-3 text-stone-400" />
                  </button>
                ))}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Bouton centré dans le flux pour revenir en bas sans jamais masquer le bouton Envoyer */}
        {userIsScrolledUp && (
          <button
            type="button"
            onClick={handleScrollToBottom}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full bg-stone-900/95 text-white border border-stone-700 shadow-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer hover:bg-stone-800 transition whitespace-nowrap"
          >
            <ChevronDown className="w-3.5 h-3.5 text-[#FCD116]" />
            <span>Nouvelle réponse</span>
          </button>
        )}
      </div>

      {/* 3. Zone de saisie compacte et professionnelle en bas de l'écran */}
      <div className="bg-white/95 backdrop-blur-md border-t border-stone-200/80 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] px-2.5 sm:px-6 flex-shrink-0 w-full">
        <div className="max-w-4xl lg:max-w-5xl mx-auto space-y-1">
          {/* Offline Notice Hint */}
          {typeof navigator !== "undefined" && !navigator.onLine && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 truncate">
                <WifiOff className="w-3.5 h-3.5 text-amber-700 flex-shrink-0" />
                <span className="truncate">Mode hors-ligne actif · Mémoire locale disponible.</span>
              </div>
            </div>
          )}

          {/* Suggestions rapides (affichées à l'accueil ou sur demande via le bouton Idées) */}
          {suggestionsVisible && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs pb-0.5">
              <button
                type="button"
                onClick={() => fetchDynamicSuggestions(true)}
                disabled={loadingSuggestions}
                title="Actualiser les suggestions"
                className="p-1 text-stone-400 hover:text-stone-800 transition cursor-pointer flex-shrink-0"
              >
                <RefreshCw className={`w-3 h-3 ${loadingSuggestions ? "animate-spin" : ""}`} />
              </button>
              {(dynamicSuggestions.length > 0 ? dynamicSuggestions : filteredPrompts).map((p: any) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setShowSuggestions(false);
                    onSendMessage(p.prompt, (p.mode as InteractionMode) || "chat", p.topic);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200 text-stone-700 hover:text-stone-950 border border-stone-200/80 text-[11px] font-medium whitespace-nowrap transition cursor-pointer"
                >
                  <span>{p.label}</span>
                  <ArrowUpRight className="w-3 h-3 text-stone-400" />
                </button>
              ))}
            </div>
          )}

          {/* Alerte Limite de 3 Images */}
          {imageLimitAlert && (
            <div className="px-3 py-1.5 bg-amber-50 border border-amber-300 rounded-xl flex items-center justify-between gap-2 text-xs text-amber-900">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
                <span className="font-semibold truncate">{imageLimitAlert}</span>
              </div>
              <button
                type="button"
                onClick={() => setImageLimitAlert(null)}
                className="p-1 hover:bg-amber-100 rounded-full text-amber-700 transition cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Aperçu des images jointes (1 à 3) */}
          {attachedImages.length > 0 && (
            <div className="p-2 bg-stone-100 rounded-xl border border-stone-200 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-stone-700">
                  {attachedImages.length}/3 image{attachedImages.length > 1 ? "s" : ""} prête{attachedImages.length > 1 ? "s" : ""}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedImages([]);
                    setImageLimitAlert(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="text-stone-500 hover:text-red-600 underline cursor-pointer"
                >
                  Tout retirer
                </button>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto">
                {attachedImages.map((img) => (
                  <div
                    key={img.id}
                    className="group relative flex-shrink-0 w-16 h-16 rounded-lg overflow-hidden border border-stone-300 bg-stone-900"
                  >
                    <img src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(img.id)}
                      className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-red-600 text-white cursor-pointer"
                      title="Supprimer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartReplaceImage(img.id)}
                      className="absolute bottom-0.5 right-0.5 p-0.5 rounded-full bg-black/75 text-white cursor-pointer"
                      title="Remplacer"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                    </button>
                  </div>
                ))}
                {attachedImages.length < 3 && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-shrink-0 w-16 h-16 rounded-lg border-2 border-dashed border-stone-300 hover:border-[#009E49] bg-white flex flex-col items-center justify-center text-stone-500 text-[10px] font-semibold cursor-pointer"
                  >
                    <PlusCircle className="w-4 h-4" />
                    <span>+ Image</span>
                  </button>
                )}
              </div>
              {isReadingImages && (
                <div className="text-[11px] text-[#009E49]">Chargement des images…</div>
              )}
            </div>
          )}

          {/* Document joint */}
          {attachedFile && (
            <div className="px-3 py-1.5 bg-stone-100 rounded-xl border border-stone-200 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <FileText className="w-4 h-4 text-[#EF2B2D] flex-shrink-0" />
                <span className="font-semibold text-stone-900 truncate">{attachedFile.name}</span>
                <span className="text-[10px] text-stone-500 font-mono shrink-0">
                  ({(attachedFile.size / 1024).toFixed(1)} Ko)
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {attachedFile.type?.startsWith("image/") && onNavigateToStudio && (
                  <button
                    type="button"
                    onClick={onNavigateToStudio}
                    className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-semibold cursor-pointer"
                  >
                    Studio
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAttachedFile(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="p-0.5 hover:bg-stone-200 rounded-full text-stone-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* File d'attente non-bloquante */}
          {queuedPrompts.length > 0 && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-2">
              <span className="truncate">
                <strong>{queuedPrompts.length} en attente :</strong> « {queuedPrompts[0].text} »
              </span>
              <button
                type="button"
                onClick={() => setQueuedPrompts([])}
                className="text-[11px] font-bold text-red-600 underline shrink-0 cursor-pointer"
              >
                Annuler
              </button>
            </div>
          )}

          {/* Bannière Quota réellement épuisé */}
          {isQuotaBlocked && (
            <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-xl flex items-center justify-between gap-2 text-xs">
              <div className="min-w-0">
                <strong className="text-stone-900">Quota gratuit atteint (0/20)</strong>
                <span className="text-stone-600 ml-1.5">
                  · Renouvellement dans {countdownFormatted || "quelques heures"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubscriptionModalOpen(true)}
                className="px-3 py-1.5 bg-[#009E49] hover:bg-[#00853e] text-white text-xs font-bold rounded-lg transition cursor-pointer shrink-0"
              >
                VEENEM Pro
              </button>
            </div>
          )}

          {isListening && (
            <div className="px-3 py-1.5 bg-red-50 border border-red-200 rounded-xl flex items-center justify-between gap-2 text-xs text-red-900">
              <div className="flex items-center gap-2 min-w-0">
                <Mic className="w-3.5 h-3.5 text-[#EF2B2D] shrink-0" />
                <span className="font-semibold truncate">
                  {dictationInterim
                    ? `En cours : « ${dictationInterim} »`
                    : "Dictée vocale active — parlez normalement, puis corrigez ou envoyez."}
                </span>
              </div>
              <button
                type="button"
                onClick={handleToggleListening}
                className="px-2 py-0.5 rounded-lg bg-[#EF2B2D] text-white text-[11px] font-bold shrink-0 cursor-pointer"
              >
                Arrêter
              </button>
            </div>
          )}

          {/* Zone de saisie pleine largeur avec barre d'outils compacte intégrée */}
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl bg-stone-100/90 focus-within:bg-white border border-stone-300/80 focus-within:border-stone-800 focus-within:ring-2 focus-within:ring-stone-900/10 px-2.5 sm:px-3 pt-1.5 pb-1 transition-all"
          >
            <textarea
              ref={inputRef}
              id="bmf-chat-input"
              value={inputText}
              onChange={(e) => {
                const nextValue = e.target.value;
                dictationControllerRef.current?.syncManualInput(nextValue);
                setDictationInterim("");
                setInputText(nextValue);
              }}
              onKeyDown={handleKeyDown}
              placeholder={
                isQuotaBlocked
                  ? `Quota gratuit épuisé (0/20) · Renouvellement dans ${countdownFormatted || "quelques heures"}`
                  : isLoading
                  ? "Veenem rédige… Vous pouvez déjà préparer votre prochaine question"
                  : attachedImages.length > 0
                  ? `Question sur les ${attachedImages.length} image(s) jointe(s)…`
                  : attachedFile
                  ? `Question sur « ${attachedFile.name} »…`
                  : t.chat.inputPlaceholder
              }
              rows={1}
              className="w-full resize-none bg-transparent px-1 text-[15px] leading-snug text-stone-900 placeholder:text-stone-400 focus:outline-hidden max-h-[136px] min-h-[32px]"
              disabled={isQuotaBlocked}
            />

            <div className="flex items-center justify-between gap-2 pt-0.5 mt-0.5 border-t border-stone-200/70">
              {/* Contrôles multimédias & outils à gauche */}
              <div className="flex items-center gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={() => onSwitchToFactCheck(inputText)}
                  className="p-1.5 rounded-lg text-stone-500 hover:text-[#EF2B2D] hover:bg-stone-200/60 transition cursor-pointer min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center"
                  title={t.actions.openFactCheck}
                >
                  <ShieldCheck className="w-4 h-4 text-[#EF2B2D]" />
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-1.5 rounded-lg transition cursor-pointer relative min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center ${
                    attachedFile || attachedImages.length > 0
                      ? "bg-[#009E49]/15 text-[#009E49]"
                      : "text-stone-500 hover:text-stone-900 hover:bg-stone-200/60"
                  }`}
                  title="Joindre jusqu'à 3 images ou un document"
                >
                  <Paperclip className="w-4 h-4" />
                  {attachedImages.length > 0 && (
                    <span className="absolute top-0 right-0 w-3.5 h-3.5 rounded-full bg-[#009E49] text-white text-[9px] font-bold flex items-center justify-center font-mono">
                      {attachedImages.length}
                    </span>
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileSelect}
                  accept="image/*,.pdf,.doc,.docx,.txt,.csv,.xlsx,.tsv,.json,.md"
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="p-1.5 rounded-lg text-stone-500 hover:text-amber-600 hover:bg-stone-200/60 transition cursor-pointer min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center"
                  title="Prendre une photo avec l'appareil photo"
                >
                  <Camera className="w-4 h-4" />
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileSelect}
                  className="hidden"
                />
                <input
                  ref={replaceImageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleReplaceImageFile}
                  className="hidden"
                />

                <button
                  type="button"
                  onClick={handleToggleListening}
                  className={`p-1.5 rounded-lg transition cursor-pointer min-h-[38px] min-w-[38px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center ${
                    isListening
                      ? "bg-red-600 text-white"
                      : "text-stone-500 hover:text-stone-900 hover:bg-stone-200/60"
                  }`}
                  title={isListening ? "Arrêter la dictée vocale" : "Dicter votre question au micro"}
                >
                  {isListening ? <MicOff className="w-4 h-4 text-white" /> : <Mic className="w-4 h-4" />}
                </button>

                {visibleMessages.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setShowSuggestions((prev) => !prev)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer flex items-center gap-1 min-h-[38px] sm:min-h-[34px] ${
                      showSuggestions
                        ? "bg-red-50 text-[#EF2B2D]"
                        : "text-stone-500 hover:text-stone-900 hover:bg-stone-200/60"
                    }`}
                    title="Afficher ou masquer les suggestions"
                  >
                    <Flame className="w-3.5 h-3.5 text-[#EF2B2D]" />
                    <span className="hidden sm:inline">Idées</span>
                  </button>
                )}
              </div>

              {/* Boutons Arrêter + Envoyer à droite */}
              <div className="flex items-center gap-1.5">
                {isLoading && onStopGeneration && (
                  <button
                    type="button"
                    onClick={onStopGeneration}
                    className="px-2.5 py-1 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer min-h-[38px] sm:min-h-[34px]"
                    title="Arrêter la génération immédiatement"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    <span>Arrêter</span>
                  </button>
                )}

                <button
                  id="bmf-chat-send"
                  type="submit"
                  disabled={Boolean(
                    (!inputText.trim() && !attachedFile && attachedImages.length === 0) ||
                    isQuotaBlocked
                  )}
                  className="px-3.5 py-1.5 rounded-xl bg-[#009E49] hover:bg-[#00873e] text-white text-xs font-bold transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 cursor-pointer min-h-[38px] sm:min-h-[34px]"
                  title={isLoading ? "Ajouter à la file d'attente" : t.actions.send}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden min-[360px]:inline">Envoyer</span>
                </button>
              </div>
            </div>
          </form>

          {/* Barre de quota épurée sur 1 ligne */}
          <div className="flex items-center justify-between text-[10.5px] leading-tight text-stone-500 px-1 gap-2">
            <div className="flex items-center gap-1.5 truncate">
              {usageState?.isUnlimited ? (
                <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>Accès Illimité Actif</span>
                </span>
              ) : (
                <span className="truncate">
                  Questions gratuites restantes :{" "}
                  <strong
                    className={`font-mono tabular-nums ${
                      usageState && usageState.remainingQuestions === 0 ? "text-[#EF2B2D]" : "text-[#009E49]"
                    }`}
                  >
                    {usageState ? `${usageState.remainingQuestions}/${usageState.questionsLimit || 20}` : "20/20"}
                  </strong>
                  {countdownFormatted && (
                    <span className="text-stone-400 hidden sm:inline"> · Renouvellement dans {countdownFormatted}</span>
                  )}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setRatingModalOpen(true)}
                className="text-stone-500 hover:text-amber-600 transition flex items-center gap-1 cursor-pointer font-medium"
              >
                <Star className="w-3 h-3 text-amber-500" />
                <span>Noter</span>
              </button>
              <span aria-hidden="true" className="text-stone-300">·</span>
              <button
                type="button"
                onClick={() => setSubscriptionModalOpen(true)}
                className="text-[#009E49] hover:underline transition font-semibold cursor-pointer"
              >
                VEENEM Pro
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modales conservées intégralement */}
      <React.Suspense fallback={null}>
        <ShareModal
          isOpen={shareModalOpen}
          onClose={() => setShareModalOpen(false)}
          title={shareData?.title}
          content={shareData?.content}
        />
      </React.Suspense>

      {showHistoryModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-2xs overflow-y-auto animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 border border-stone-200 shadow-2xl flex flex-col max-h-[85dvh] my-auto">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <img
                  src="/logo-bmt26.png"
                  alt="VEENEM"
                  className="w-8 h-8 rounded-xl bg-stone-900 border border-stone-800 object-contain p-0.5"
                  width="32"
                  height="32"
                  loading="lazy"
                  decoding="async"
                />
                <div>
                  <h3 className="font-black text-stone-900 text-sm">
                    Mes Conversations — Veenem
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Historique sauvegardé sur le serveur et synchronisé
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowHistoryModal(false)}
                className="w-7 h-7 flex items-center justify-center text-stone-400 hover:text-stone-700 rounded-full hover:bg-stone-100 text-sm font-bold cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] py-3 space-y-2">
              {loadingHistory ? (
                <div className="text-center py-8 text-xs text-stone-500">
                  Chargement de l'historique...
                </div>
              ) : savedConversations.length === 0 ? (
                <div className="text-center py-8 text-xs text-stone-500 space-y-1">
                  <p>Aucune conversation enregistrée pour le moment.</p>
                  <p className="text-[11px] text-stone-400">Vos échanges futurs s'afficheront ici automatiquement.</p>
                </div>
              ) : (
                savedConversations.map((conv) => (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectSavedConv(conv.id)}
                    className="p-3 rounded-2xl border border-stone-200 hover:border-[#EF2B2D] hover:bg-stone-50 transition cursor-pointer flex items-center justify-between group"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <h4 className="font-bold text-xs text-stone-900 truncate">
                        {conv.title || "Discussion Veenem"}
                      </h4>
                      <div className="flex items-center gap-2 text-[10px] text-stone-400 mt-0.5">
                        <span>{conv.messageCount || 0} messages</span>
                        <span>•</span>
                        <span>{new Date(conv.updatedAt || conv.createdAt).toLocaleDateString()}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        onClick={(e) => handleDeleteSavedConv(conv.id, e)}
                        className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition cursor-pointer"
                        title="Supprimer cette discussion"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-[#EF2B2D] group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-xs">
              <span className="text-[11px] text-stone-400">
                {user ? `Compte : ${user.displayName || user.email}` : "Mode Invité"}
              </span>
              <button
                onClick={() => setShowHistoryModal(false)}
                className="px-4 py-2 bg-stone-900 text-white rounded-xl font-bold hover:bg-stone-800 transition cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      <React.Suspense fallback={null}>
        <ChatArchivesModal
          isOpen={showArchivesModal}
          onClose={() => setShowArchivesModal(false)}
          onRestoreConversation={(restoredMsgs) => {
            if (onLoadConversationMessages) {
              onLoadConversationMessages(restoredMsgs);
            }
          }}
          onOpenAuthModal={onOpenAuthModal}
        />
      </React.Suspense>

      <React.Suspense fallback={null}>
        <SubscriptionModal
          isOpen={subscriptionModalOpen}
          onClose={() => setSubscriptionModalOpen(false)}
          usageState={usageState}
          onSubscriptionActivated={refreshUsage}
        />
      </React.Suspense>

      <React.Suspense fallback={null}>
        <RatingModal
          isOpen={ratingModalOpen}
          onClose={() => setRatingModalOpen(false)}
          onRatingSubmitted={refreshUsage}
        />
      </React.Suspense>

      {previewZoomModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex flex-col items-center justify-between p-3 sm:p-6 animate-in fade-in"
          onClick={() => setPreviewZoomModal(null)}
        >
          <div
            className="w-full max-w-5xl flex items-center justify-between text-white pb-3 border-b border-stone-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Camera className="w-5 h-5 text-[#FCD116] flex-shrink-0" />
              <span className="font-bold text-sm sm:text-base truncate">
                {previewZoomModal.name}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <a
                href={previewZoomModal.url}
                download={previewZoomModal.name || "image_veenem.jpg"}
                className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
                onClick={(e) => e.stopPropagation()}
              >
                <Download className="w-4 h-4 text-[#009E49]" />
                <span className="hidden sm:inline">Télécharger</span>
              </a>

              <button
                type="button"
                onClick={() => setPreviewZoomModal(null)}
                className="p-2 rounded-xl bg-stone-800 hover:bg-red-600 text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 w-full max-w-5xl flex items-center justify-center p-2 sm:p-4 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewZoomModal.url}
              alt={previewZoomModal.name}
              className="max-w-full max-h-[82vh] object-contain rounded-xl shadow-2xl border border-stone-800 select-none"
            />
          </div>

          <div
            className="w-full max-w-5xl pt-2 text-center text-xs text-stone-400 border-t border-stone-800 flex items-center justify-between flex-wrap gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-[11px] text-stone-500">
              VEENEM — BlocMonde TV 26 · Patriotisme à vie 🇧🇫
            </span>
            <span className="text-[11px] text-stone-400">
              Appuyez sur <kbd className="px-1.5 py-0.5 rounded bg-stone-800 text-stone-200 font-mono text-[10px]">Échap</kbd> pour fermer
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

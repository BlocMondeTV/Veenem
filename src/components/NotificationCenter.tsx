import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Bell,
  Check,
  CheckCheck,
  Clock,
  ExternalLink,
  Flame,
  ShieldAlert,
  X,
  Bot,
  RefreshCw,
  Archive,
  ArchiveRestore,
  Trash2,
} from "lucide-react";
import { sanitizeText } from "../utils/contentSanitizer";
import { invalidateApiCache } from "../utils/apiCache";

export interface UserNotification {
  id: string;
  userId: string;
  type: "alert" | "veenem_reply" | "event" | "system";
  title: string;
  message: string;
  createdAt: string;
  isRead: boolean;
  readAt?: string;
  isArchived?: boolean;
  archivedAt?: string;
  priority: "haute" | "normale" | "urgente";
  targetView: "alerts" | "chat" | "dashboard" | "veille" | "derniere_minute" | "actualites" | "aes_media" | "updates" | "live" | "podcasts";
  targetId?: string;
  sourceName?: string;
  sourceUrl?: string;
  verificationBadge?: string;
}

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  userId?: string;
  unreadCount: number;
  onUnreadCountChange: (count: number) => void;
  onNavigateTab: (tab: string, targetId?: string) => void;
}

function formatDateAndRelative(isoString: string): { exact: string; relative: string } {
  try {
    const timestamp = new Date(isoString).getTime();
    if (isNaN(timestamp)) return { exact: "Date certifiée", relative: "Récemment" };

    const exact = new Date(isoString).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });

    const diffMs = Date.now() - timestamp;
    const diffMinutes = Math.floor(diffMs / (60 * 1000));
    const diffHours = Math.floor(diffMs / (3600 * 1000));
    const diffDays = Math.floor(diffMs / (24 * 3600 * 1000));

    let relative = exact;
    if (diffMinutes < 1) relative = "À l'instant";
    else if (diffMinutes < 60) relative = `Il y a ${diffMinutes} min`;
    else if (diffHours < 24) relative = `Il y a ${diffHours} h`;
    else if (diffDays === 1) relative = "Hier";

    return { exact, relative };
  } catch {
    return { exact: "Date certifiée", relative: "Récemment" };
  }
}

function notifyCounterSync(unreadCount: number) {
  invalidateApiCache("/api/user/notifications");
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("veenem-notifications-updated", { detail: { unreadCount } })
    );
  }
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  isOpen,
  onClose,
  userId = "anonymous_user",
  unreadCount,
  onUnreadCountChange,
  onNavigateTab,
}) => {
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [archivedNotifications, setArchivedNotifications] = useState<UserNotification[]>([]);
  const [archivedCount, setArchivedCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread" | "priority" | "archived">("all");
  const panelRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = useCallback(async () => {
    try {
      setIsLoading(true);
      const res = await fetch(
        `/api/user/notifications?userId=${encodeURIComponent(userId)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.notifications)) {
          setNotifications(data.notifications);
          setArchivedNotifications(
            Array.isArray(data.archivedNotifications) ? data.archivedNotifications : []
          );
          setArchivedCount(typeof data.archivedCount === "number" ? data.archivedCount : 0);
          onUnreadCountChange(data.unreadCount ?? 0);
        }
      }
    } catch (err) {
      console.warn("Erreur chargement notifications:", err);
    } finally {
      setIsLoading(false);
    }
  }, [userId, onUnreadCountChange]);

  useEffect(() => {
    if (isOpen) {
      fetchNotifications();
    }
  }, [isOpen, fetchNotifications]);

  // Listen for live stream/mutation updates while panel is open
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const onLiveUpdate = () => {
      fetchNotifications();
    };
    window.addEventListener("veenem-notifications-stream-ping", onLiveUpdate);
    return () => window.removeEventListener("veenem-notifications-stream-ping", onLiveUpdate);
  }, [isOpen, fetchNotifications]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleMarkAsRead = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = notifications.find((n) => n.id === id);
    const optimisticUnread =
      target && !target.isRead ? Math.max(0, unreadCount - 1) : unreadCount;

    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n))
    );
    onUnreadCountChange(optimisticUnread);

    try {
      const res = await fetch(`/api/user/notifications/${encodeURIComponent(id)}/read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        const data = await res.json();
        const serverUnread = typeof data.unreadCount === "number" ? data.unreadCount : optimisticUnread;
        onUnreadCountChange(serverUnread);
        notifyCounterSync(serverUnread);
      }
    } catch (err) {
      console.warn("Erreur marquage notification lue:", err);
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
    );
    onUnreadCountChange(0);

    try {
      const res = await fetch(`/api/user/notifications/mark-all-read`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        const data = await res.json();
        const serverUnread = typeof data.unreadCount === "number" ? data.unreadCount : 0;
        onUnreadCountChange(serverUnread);
        notifyCounterSync(serverUnread);
      }
    } catch (err) {
      console.warn("Erreur tout marquer lu:", err);
    }
  };

  const handleArchiveToggle = async (
    notif: UserNotification,
    restore: boolean,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    try {
      const res = await fetch(
        `/api/user/notifications/${encodeURIComponent(notif.id)}/archive`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, restore }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) setNotifications(data.notifications);
        if (Array.isArray(data.archivedNotifications)) {
          setArchivedNotifications(data.archivedNotifications);
        }
        if (typeof data.archivedCount === "number") setArchivedCount(data.archivedCount);
        const nextUnread = typeof data.unreadCount === "number" ? data.unreadCount : unreadCount;
        onUnreadCountChange(nextUnread);
        notifyCounterSync(nextUnread);
      }
    } catch (err) {
      console.warn("Erreur archivage notification:", err);
    }
  };

  const handleDeleteNotification = async (notif: UserNotification, e: React.MouseEvent) => {
    e.stopPropagation();
    const wasUnread = !notif.isRead && !notif.isArchived;
    const optimisticUnread = wasUnread ? Math.max(0, unreadCount - 1) : unreadCount;

    setNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    setArchivedNotifications((prev) => prev.filter((n) => n.id !== notif.id));
    onUnreadCountChange(optimisticUnread);

    try {
      const res = await fetch(
        `/api/user/notifications/${encodeURIComponent(notif.id)}?userId=${encodeURIComponent(userId)}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId }),
        }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.notifications)) setNotifications(data.notifications);
        if (Array.isArray(data.archivedNotifications)) {
          setArchivedNotifications(data.archivedNotifications);
        }
        if (typeof data.archivedCount === "number") setArchivedCount(data.archivedCount);
        const nextUnread = typeof data.unreadCount === "number" ? data.unreadCount : optimisticUnread;
        onUnreadCountChange(nextUnread);
        notifyCounterSync(nextUnread);
      }
    } catch (err) {
      console.warn("Erreur suppression notification:", err);
    }
  };

  const handleOpenNotification = (notif: UserNotification) => {
    if (!notif.isRead && !notif.isArchived) {
      handleMarkAsRead(notif.id);
    }
    onClose();
    if (
      notif.sourceUrl &&
      notif.targetView !== "alerts" &&
      notif.targetView !== "derniere_minute" &&
      notif.targetView !== "aes_media" &&
      notif.targetView !== "updates" &&
      notif.targetView !== "live" &&
      notif.targetView !== "podcasts"
    ) {
      onNavigateTab("actualites", notif.targetId);
      return;
    }
    onNavigateTab(notif.targetView || "alerts", notif.targetId);
  };

  if (!isOpen) return null;

  const priorityCount = notifications.filter(
    (n) => n.priority === "urgente" || n.priority === "haute"
  ).length;

  const filteredNotifications =
    filter === "archived"
      ? archivedNotifications
      : notifications.filter((n) => {
          if (filter === "unread") return !n.isRead;
          if (filter === "priority") return n.priority === "urgente" || n.priority === "haute";
          return true;
        });

  return (
    <>
      <div
        className="fixed inset-0 bg-black/45 backdrop-blur-2xs z-50 md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-label="Centre de notifications"
        className="fixed md:absolute z-50 top-13 md:top-full left-2 right-2 md:left-auto md:right-0 mt-1 md:mt-2 md:w-[420px] max-w-full bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[84dvh] md:max-h-[600px] animate-in fade-in zoom-in-95 duration-150"
      >
        <div className="h-1 w-full flex shrink-0">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        {/* Header */}
        <div className="px-3.5 py-3 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-red-100 text-[#EF2B2D] flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-stone-900 tracking-tight truncate">
                  Notifications
                </h3>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-[#EF2B2D] text-white text-[10px] font-black font-mono tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-stone-500 font-medium truncate">
                Alertes réelles, priorités & dépêches
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={fetchNotifications}
              disabled={isLoading}
              title="Actualiser les notifications"
              aria-label="Actualiser les notifications"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-stone-600 hover:text-stone-900 hover:bg-stone-200/70 rounded-xl transition cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-[#009E49]" : ""}`} />
            </button>
            <button
              onClick={onClose}
              title="Fermer"
              aria-label="Fermer les notifications"
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 rounded-xl transition cursor-pointer"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>

        {/* Filter bar & Mark all read */}
        <div className="px-3 py-2 bg-white border-b border-stone-100 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0 flex-1">
            {[
              { key: "all", label: "Toutes" },
              { key: "unread", label: `Non lues (${unreadCount})` },
              { key: "priority", label: `Prioritaires (${priorityCount})` },
              { key: "archived", label: `Archivées (${archivedCount})` },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key as any)}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg font-bold text-[11px] whitespace-nowrap transition cursor-pointer shrink-0 ${
                  filter === tab.key
                    ? "bg-stone-900 text-white"
                    : "text-stone-600 hover:bg-stone-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {unreadCount > 0 && filter !== "archived" && (
            <button
              onClick={handleMarkAllRead}
              className="min-h-[34px] px-2 flex items-center gap-1 text-[11px] text-[#009E49] hover:text-emerald-700 font-bold transition cursor-pointer hover:underline whitespace-nowrap shrink-0"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span className="hidden xs:inline sm:inline">Tout lu</span>
            </button>
          )}
        </div>

        {/* Notification list */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y [-webkit-overflow-scrolling:touch] p-2 space-y-1.5">
          {isLoading && notifications.length === 0 && archivedNotifications.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <RefreshCw className="w-6 h-6 text-[#009E49] animate-spin mx-auto" />
              <p className="text-xs text-stone-500 font-medium">Chargement des notifications...</p>
            </div>
          ) : filteredNotifications.length === 0 ? (
            <div className="py-10 text-center space-y-2 px-4">
              <div className="w-10 h-10 rounded-full bg-stone-100 flex items-center justify-center mx-auto text-stone-400">
                {filter === "archived" ? <Archive className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
              </div>
              <p className="text-xs font-bold text-stone-700">
                {filter === "archived" ? "Aucune notification archivée" : "Aucune notification"}
              </p>
              <p className="text-[11px] text-stone-400 max-w-xs mx-auto">
                {filter === "unread"
                  ? "Toutes vos notifications actives ont été lues."
                  : filter === "priority"
                  ? "Aucune alerte urgente ou haute priorité pour le moment."
                  : filter === "archived"
                  ? "Les notifications archivées apparaîtront ici."
                  : "Les nouvelles alertes officielles apparaîtront ici en temps réel."}
              </p>
            </div>
          ) : (
            filteredNotifications.map((notif) => {
              const cleanTitle = sanitizeText(notif.title);
              const cleanMessage = sanitizeText(notif.message);
              const { exact } = formatDateAndRelative(notif.createdAt);
              const isPriority = notif.priority === "urgente" || notif.priority === "haute";

              return (
                <div
                  key={notif.id}
                  onClick={() => handleOpenNotification(notif)}
                  className={`p-3 rounded-xl transition cursor-pointer flex items-start gap-2.5 relative group border ${
                    notif.isArchived
                      ? "bg-stone-50 border-stone-200/80 opacity-85"
                      : notif.isRead
                      ? "bg-white hover:bg-stone-50 border-stone-200/70"
                      : notif.priority === "urgente"
                      ? "bg-red-50/70 hover:bg-red-50 border-red-300"
                      : notif.priority === "haute"
                      ? "bg-amber-50/50 hover:bg-amber-50 border-amber-200"
                      : "bg-stone-50 hover:bg-stone-100 border-stone-300"
                  }`}
                >
                  {/* Icon */}
                  <div className="flex-shrink-0 mt-0.5">
                    {notif.type === "alert" ? (
                      <div
                        className={`p-1.5 rounded-lg ${
                          notif.priority === "urgente"
                            ? "bg-[#EF2B2D] text-white"
                            : notif.priority === "haute"
                            ? "bg-amber-500 text-stone-950"
                            : "bg-[#009E49] text-white"
                        }`}
                      >
                        <Flame className="w-3.5 h-3.5" />
                      </div>
                    ) : notif.type === "veenem_reply" ? (
                      <div className="p-1.5 rounded-lg bg-stone-900 text-white">
                        <Bot className="w-3.5 h-3.5" />
                      </div>
                    ) : (
                      <div className="p-1.5 rounded-lg bg-blue-600 text-white">
                        <ShieldAlert className="w-3.5 h-3.5" />
                      </div>
                    )}
                  </div>

                  {/* Body */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono min-w-0">
                        {isPriority && (
                          <span
                            className={`font-black uppercase ${
                              notif.priority === "urgente" ? "text-[#EF2B2D]" : "text-amber-700"
                            }`}
                          >
                            {notif.priority === "urgente" ? "URGENT" : "PRIORITAIRE"}
                          </span>
                        )}
                        {isPriority && <span className="text-stone-300">·</span>}
                        <span className="text-stone-500 flex items-center gap-1">
                          <Clock className="w-2.5 h-2.5 shrink-0" />
                          <span>{exact}</span>
                        </span>
                      </div>
                      {!notif.isRead && !notif.isArchived && (
                        <span className="w-2 h-2 rounded-full bg-[#EF2B2D] shrink-0" title="Non lu" />
                      )}
                    </div>

                    <h4
                      className={`text-xs leading-snug break-words line-clamp-2 ${
                        notif.isRead ? "font-bold text-stone-800" : "font-black text-stone-950"
                      }`}
                    >
                      {cleanTitle}
                    </h4>

                    {cleanMessage && cleanMessage !== "Résumé non disponible." && (
                      <p className="text-[11px] text-stone-600 line-clamp-2 leading-relaxed break-words">
                        {cleanMessage}
                      </p>
                    )}

                    {/* Source & Actions row */}
                    <div className="pt-1.5 flex items-center justify-between gap-2 text-[10px] flex-wrap">
                      <span className="text-stone-500 truncate font-medium max-w-[160px] sm:max-w-[200px]">
                        {notif.sourceName ? notif.sourceName : "VEENEM Info"}
                        {notif.verificationBadge ? ` · ${notif.verificationBadge}` : ""}
                      </span>

                      <div className="flex items-center gap-1 shrink-0">
                        {!notif.isRead && !notif.isArchived && (
                          <button
                            type="button"
                            onClick={(e) => handleMarkAsRead(notif.id, e)}
                            title="Marquer comme lu"
                            aria-label="Marquer comme lu"
                            className="min-h-[32px] px-2 rounded-lg text-stone-700 hover:bg-stone-200/70 font-bold transition flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3 text-[#009E49]" />
                            <span>Lu</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => handleArchiveToggle(notif, Boolean(notif.isArchived), e)}
                          title={notif.isArchived ? "Restaurer" : "Archiver"}
                          aria-label={notif.isArchived ? "Restaurer" : "Archiver"}
                          className="min-h-[32px] min-w-[32px] px-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 transition flex items-center justify-center cursor-pointer"
                        >
                          {notif.isArchived ? (
                            <ArchiveRestore className="w-3.5 h-3.5 text-[#009E49]" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteNotification(notif, e)}
                          title="Supprimer"
                          aria-label="Supprimer cette notification"
                          className="min-h-[32px] min-w-[32px] px-1.5 rounded-lg text-stone-400 hover:text-[#EF2B2D] hover:bg-red-50 transition flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-3.5 py-2.5 bg-stone-50 border-t border-stone-200 flex items-center justify-between text-xs shrink-0 gap-2">
          <button
            onClick={() => {
              onClose();
              onNavigateTab("alerts");
            }}
            className="min-h-[36px] text-[11px] font-bold text-[#EF2B2D] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Consulter toutes les alertes</span>
            <ExternalLink className="w-3 h-3" />
          </button>
          <span className="text-[10px] text-stone-400 font-mono">BMT26</span>
        </div>
      </div>
    </>
  );
};

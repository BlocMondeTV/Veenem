import React, { useState, useEffect } from "react";
import {
  Archive,
  Clock,
  Search,
  Trash2,
  ExternalLink,
  Lock,
  UserCheck,
  ChevronRight,
  FileText,
  Copy,
  Check,
  ShieldCheck,
  RefreshCw,
  X,
  Calendar,
  MessageSquare,
} from "lucide-react";
import { ChatMessage, ChatArchiveSession } from "../types";
import { useAuth } from "../firebase/AuthContext";
import { exportToPdf } from "../utils/pdfExport";

interface ChatArchivesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestoreConversation?: (messages: ChatMessage[]) => void;
  onReturnToHome?: () => void;
  onOpenAuthModal?: () => void;
}

export const ChatArchivesModal: React.FC<ChatArchivesModalProps> = ({
  isOpen,
  onClose,
  onRestoreConversation,
  onReturnToHome,
  onOpenAuthModal,
}) => {
  const { user } = useAuth();
  const [archives, setArchives] = useState<ChatArchiveSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedArchive, setSelectedArchive] = useState<ChatArchiveSession | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && user?.uid) {
      fetchArchives();
    }
  }, [isOpen, user?.uid]);

  const fetchArchives = async () => {
    if (!user?.uid) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/chat/archives?userId=${encodeURIComponent(user.uid)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.archives)) {
        setArchives(data.archives);
      } else {
        // Fallback local archives
        loadLocalArchives();
      }
    } catch {
      loadLocalArchives();
    } finally {
      setLoading(false);
    }
  };

  const loadLocalArchives = () => {
    try {
      const stored = localStorage.getItem(`bmt26_chat_archives_${user?.uid || "guest"}`);
      if (stored) {
        setArchives(JSON.parse(stored));
      }
    } catch {}
  };

  const handleDelete = async (archiveId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!user?.uid) return;
    try {
      const token = await user.getIdToken();
      await fetch(`/api/chat/archives/${encodeURIComponent(archiveId)}?userId=${encodeURIComponent(user.uid)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      setArchives((prev) => prev.filter((a) => a.id !== archiveId));
      if (selectedArchive?.id === archiveId) {
        setSelectedArchive(null);
      }
      setFeedbackMsg("Archive supprimée avec succès.");
      setTimeout(() => setFeedbackMsg(null), 2500);
    } catch {}
  };

  const handleCopyTranscript = async (archive: ChatArchiveSession) => {
    const text = archive.messages
      .map((m) => `[${m.role === "assistant" ? "VEENEM" : "AUTEUR"}] (${m.timestamp || ""}) :\n${m.content}`)
      .join("\n\n--------------------\n\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(archive.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  const handleExportPdf = (archive: ChatArchiveSession) => {
    exportToPdf({
      title: archive.title,
      messages: archive.messages,
      userName: user?.displayName || "Auteur Connecté",
      date: new Date(archive.archivedAt).toLocaleDateString("fr-FR"),
    });
  };

  const filteredArchives = archives.filter((a) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      a.title.toLowerCase().includes(q) ||
      a.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  });

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-stone-900 rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col border border-stone-200 dark:border-stone-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-stone-200 dark:border-stone-800 flex items-center justify-between bg-stone-50/80 dark:bg-stone-950/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#EF2B2D] to-[#009E49] flex items-center justify-center text-white shadow-md">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-stone-900 dark:text-white text-base">
                  Archives Privées des Échanges Veenem
                </h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/20">
                  Règle 20 min
                </span>
              </div>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Espace sécurisé réservé à l'auteur pour relecture et consultation
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {feedbackMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-semibold flex items-center gap-2">
              <Check className="w-4 h-4" />
              {feedbackMsg}
            </div>
          )}

          {/* If user is not authenticated: strict access guard */}
          {!user ? (
            <div className="text-center py-10 px-4 space-y-5 bg-stone-50 dark:bg-stone-950/50 rounded-2xl border border-stone-200 dark:border-stone-800">
              <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7" />
              </div>
              <div className="max-w-md mx-auto space-y-2">
                <h4 className="font-bold text-stone-900 dark:text-white text-base">
                  Espace Réservé à l'Auteur Connecté
                </h4>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  Conformément aux exigences de souveraineté et de confidentialité des données de BlocMonde TV 26, les échanges de plus de 20 minutes masqués du fil public sont conservés dans un coffre-fort d'archives accessible uniquement lorsque vous êtes authentifié.
                </p>
              </div>
              <button
                onClick={() => {
                  onClose();
                  onOpenAuthModal?.();
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#EF2B2D] to-[#b81d1f] text-white font-bold text-xs shadow-md hover:from-[#d82224] transition cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
                Se connecter / Déverrouiller mes archives
              </button>
            </div>
          ) : (
            <>
              {/* Authenticated User View */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Rechercher dans mes archives d'échanges..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl text-xs bg-stone-100 dark:bg-stone-800 border border-stone-200 dark:border-stone-700 text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#009E49]"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    {filteredArchives.length} session(s)
                  </span>
                  <button
                    onClick={fetchArchives}
                    disabled={loading}
                    className="p-2 rounded-lg bg-stone-100 dark:bg-stone-800 hover:bg-stone-200 dark:hover:bg-stone-700 text-stone-600 dark:text-stone-300 transition cursor-pointer"
                    title="Actualiser les archives"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                  </button>
                </div>
              </div>

              {/* Selected Archive Inspector */}
              {selectedArchive ? (
                <div className="space-y-4 bg-stone-50 dark:bg-stone-950 p-4 rounded-2xl border border-stone-200 dark:border-stone-800 animate-in fade-in">
                  <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-stone-800">
                    <button
                      onClick={() => setSelectedArchive(null)}
                      className="text-xs text-[#009E49] hover:underline font-bold flex items-center gap-1 cursor-pointer"
                    >
                      ← Revenir à la liste
                    </button>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCopyTranscript(selectedArchive)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-300 transition flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === selectedArchive.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" /> Copié
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" /> Copier
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => handleExportPdf(selectedArchive)}
                        className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-300 hover:bg-stone-300 transition flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" /> PDF
                      </button>
                      {onRestoreConversation && (
                        <button
                          onClick={() => {
                            onRestoreConversation(selectedArchive.messages);
                            onClose();
                          }}
                          className="px-3 py-1 text-xs font-bold rounded-lg bg-[#009E49] text-white hover:bg-[#00853e] transition flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Recharger
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-bold text-stone-900 dark:text-white text-sm">
                      {selectedArchive.title}
                    </h4>
                    <p className="text-[11px] text-stone-500">
                      Archivé le {new Date(selectedArchive.archivedAt).toLocaleString("fr-FR")} • {selectedArchive.messages.length} message(s)
                    </p>
                  </div>

                  <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                    {selectedArchive.messages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl text-xs space-y-1 ${
                          m.role === "user"
                            ? "bg-stone-200 dark:bg-stone-800/80 text-stone-900 dark:text-stone-100 ml-6"
                            : "bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 text-stone-800 dark:text-stone-200 mr-6"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-stone-500 font-mono">
                          <span>{m.role === "user" ? "Auteur" : "VEENEM"}</span>
                          <span>{m.timestamp || ""}</span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed">{m.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                /* Archive List */
                <div className="space-y-2">
                  {filteredArchives.length === 0 ? (
                    <div className="text-center py-12 text-stone-500 dark:text-stone-400 space-y-2">
                      <MessageSquare className="w-8 h-8 mx-auto text-stone-300 dark:text-stone-600" />
                      <p className="text-xs">Aucun échange archivé trouvé pour le moment.</p>
                      <p className="text-[11px] text-stone-400">
                        Dès qu'un échange dépasse 20 minutes sur le fil actif, il est automatiquement versé dans vos archives.
                      </p>
                    </div>
                  ) : (
                    filteredArchives.map((archive) => (
                      <div
                        key={archive.id}
                        onClick={() => setSelectedArchive(archive)}
                        className="p-3.5 rounded-2xl bg-stone-50 dark:bg-stone-950/60 border border-stone-200/80 dark:border-stone-800 hover:border-[#009E49] dark:hover:border-[#009E49] transition cursor-pointer flex items-center justify-between gap-3 group"
                      >
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-xs text-stone-900 dark:text-white truncate">
                              {archive.title}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300 font-mono">
                              {archive.messageCount} msg
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[11px] text-stone-500 dark:text-stone-400">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3 text-stone-400" />
                              {new Date(archive.archivedAt).toLocaleDateString("fr-FR")}
                            </span>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 text-stone-400" />
                              {new Date(archive.archivedAt).toLocaleTimeString("fr-FR", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-shrink-0">
                          <button
                            onClick={(e) => handleDelete(archive.id, e)}
                            className="p-1.5 rounded-lg text-stone-400 hover:text-red-500 hover:bg-stone-200 dark:hover:bg-stone-800 transition"
                            title="Supprimer cette archive"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <ChevronRight className="w-4 h-4 text-stone-400 group-hover:text-[#009E49] transition" />
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-950/60 flex items-center justify-between text-xs text-stone-500 gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-[#009E49]" />
            <span>Cryptage local & conformité déontologique BMT26</span>
          </div>
          <div className="flex items-center gap-2">
            {onReturnToHome && (
              <button
                onClick={() => {
                  onReturnToHome();
                  onClose();
                }}
                className="px-3.5 py-1.5 rounded-xl bg-stone-200 dark:bg-stone-800 hover:bg-stone-300 text-stone-800 dark:text-stone-200 font-semibold text-xs transition cursor-pointer"
              >
                ← Revenir à l'accueil VEENEM
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 font-bold text-xs hover:bg-stone-800 transition cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

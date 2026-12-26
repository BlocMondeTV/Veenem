import React, { useState, useMemo } from "react";
import { jsPDF } from "jspdf";
import {
  Users,
  UserPlus,
  UserCheck,
  UserX,
  UserMinus,
  Handshake,
  Bell,
  Search,
  RefreshCw,
  Download,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  TrendingUp,
  Calendar,
  MapPin,
  Mail,
  Phone,
  Building2,
  Lock,
  Check,
  Ban,
  Trash2,
  RotateCcw,
} from "lucide-react";

export interface CommunityUserRecord {
  id: string;
  matricule: string;
  firstName: string;
  lastName: string;
  displayName: string;
  email: string | null;
  country: string | null;
  city: string | null;
  role: string;
  status: "active" | "suspended" | "deleted";
  createdAt: string;
  lastActivityAt: string;
  lastLoginAt: string | null;
  loginCount: number;
  authProvider?: string;
  isPrincipalAdmin?: boolean;
}

export interface CommunityFollowerRecord {
  id: string;
  userId?: string;
  name: string;
  email?: string;
  country?: string;
  city?: string;
  source?: string;
  channels?: string[];
  status: "active" | "unsubscribed";
  subscribedAt: string;
  unsubscribedAt?: string;
}

export interface CollaboratorApplicationRecord {
  id: string;
  userId?: string;
  firstName: string;
  lastName: string;
  fullName: string;
  country: string;
  skillDomain: string;
  desiredRole: string;
  email?: string;
  phone?: string;
  organization?: string;
  motivation?: string;
  status: "pending" | "accepted" | "rejected";
  appliedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNotes?: string;
}

export interface CommunityNotificationRecord {
  id: string;
  type: "new_user" | "new_follower" | "unsubscribed" | "new_collaborator";
  title: string;
  message: string;
  actorName: string;
  actorEmail?: string;
  country?: string;
  relatedId?: string;
  createdAt: string;
  isRead: boolean;
  readAt?: string;
}

export interface CommunityEvolutionPoint {
  label: string;
  users: number;
  followers: number;
  collaborators: number;
}

export interface CommunityOverviewData {
  stats: {
    totalUsers: number;
    newToday: number;
    newThisWeek: number;
    newThisMonth: number;
    activeUsers: number;
    suspendedUsers: number;
    deletedUsers: number;
    followersActive: number;
    followersTotalAll: number;
    followersNewToday: number;
    followersNewThisWeek: number;
    followersUnsubscribed: number;
    pushSubscribersCount: number;
    collaboratorsTotal: number;
    collaboratorsPending: number;
    collaboratorsAccepted: number;
    collaboratorsRejected: number;
    unreadNotificationsCount: number;
    dailyEvolution: CommunityEvolutionPoint[];
    monthlyEvolution: CommunityEvolutionPoint[];
    generatedAt: string;
  };
  users: CommunityUserRecord[];
  followers: CommunityFollowerRecord[];
  pushSubscribersCount: number;
  collaborators: CollaboratorApplicationRecord[];
  notifications: CommunityNotificationRecord[];
}

interface VeenemCommunityTabProps {
  data: CommunityOverviewData | null;
  loading: boolean;
  error: string | null;
  sseConnected: boolean;
  onRefresh: () => void;
  onUpdateUserStatus: (userId: string, status: "active" | "suspended" | "deleted") => Promise<void>;
  onReviewCollaborator: (id: string, status: "accepted" | "rejected" | "pending") => Promise<void>;
  onMarkNotificationsRead: (id?: string) => Promise<void>;
}

function formatDateTimeFr(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

function downloadExcelCsv(filename: string, headers: string[], rows: unknown[][]) {
  const csvLines = [headers.map(escapeCsvCell).join(";"), ...rows.map((r) => r.map(escapeCsvCell).join(";"))];
  const bom = "\uFEFF";
  const blob = new Blob([bom + csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const VeenemCommunityTab: React.FC<VeenemCommunityTabProps> = ({
  data,
  loading,
  error,
  sseConnected,
  onRefresh,
  onUpdateUserStatus,
  onReviewCollaborator,
  onMarkNotificationsRead,
}) => {
  const [subSection, setSubSection] = useState<"overview" | "users" | "followers" | "collaborators" | "notifications">(
    "overview"
  );
  const [evolutionMode, setEvolutionMode] = useState<"daily" | "monthly">("daily");
  const [userSearch, setUserSearch] = useState("");
  const [userStatusFilter, setUserStatusFilter] = useState<"ALL" | "active" | "suspended" | "deleted">("ALL");
  const [followerFilter, setFollowerFilter] = useState<"ALL" | "active" | "unsubscribed">("ALL");
  const [collabFilter, setCollabFilter] = useState<"ALL" | "pending" | "accepted" | "rejected">("ALL");
  const [busyId, setBusyId] = useState<string | null>(null);

  const filteredUsers = useMemo(() => {
    const list = data?.users || [];
    const q = userSearch.trim().toLowerCase();
    return list.filter((u) => {
      if (userStatusFilter !== "ALL" && u.status !== userStatusFilter) return false;
      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.firstName.toLowerCase().includes(q) ||
        u.lastName.toLowerCase().includes(q) ||
        u.matricule.toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.country || "").toLowerCase().includes(q) ||
        (u.city || "").toLowerCase().includes(q)
      );
    });
  }, [data?.users, userSearch, userStatusFilter]);

  const filteredFollowers = useMemo(() => {
    const list = data?.followers || [];
    return list.filter((f) => followerFilter === "ALL" || f.status === followerFilter);
  }, [data?.followers, followerFilter]);

  const filteredCollaborators = useMemo(() => {
    const list = data?.collaborators || [];
    return list.filter((c) => collabFilter === "ALL" || c.status === collabFilter);
  }, [data?.collaborators, collabFilter]);

  const handleExportExcel = (scope: "users" | "followers" | "collaborators" | "stats") => {
    if (!data) return;
    const stamp = new Date().toISOString().split("T")[0];
    if (scope === "users") {
      downloadExcelCsv(
        `veenem-utilisateurs-inscrits-${stamp}.csv`,
        [
          "Matricule",
          "Prénom",
          "Nom",
          "Nom complet",
          "E-mail",
          "Pays",
          "Ville",
          "Statut",
          "Date inscription",
          "Dernière activité",
          "Nombre de connexions",
        ],
        filteredUsers.map((u) => [
          u.matricule,
          u.firstName,
          u.lastName,
          u.displayName,
          u.email || "Non renseigné",
          u.country || "Non renseigné",
          u.city || "Non renseignée",
          u.status,
          formatDateTimeFr(u.createdAt),
          formatDateTimeFr(u.lastActivityAt),
          u.loginCount,
        ])
      );
    } else if (scope === "followers") {
      downloadExcelCsv(
        `veenem-abonnes-${stamp}.csv`,
        ["Identifiant", "Nom", "E-mail", "Pays", "Ville", "Source", "Statut", "Date abonnement", "Date désabonnement"],
        filteredFollowers.map((f) => [
          f.id,
          f.name,
          f.email || "Non renseigné",
          f.country || "Non renseigné",
          f.city || "Non renseignée",
          f.source || "web",
          f.status === "active" ? "Abonné actif" : "Désabonné",
          formatDateTimeFr(f.subscribedAt),
          f.unsubscribedAt ? formatDateTimeFr(f.unsubscribedAt) : "—",
        ])
      );
    } else if (scope === "collaborators") {
      downloadExcelCsv(
        `veenem-collaborateurs-${stamp}.csv`,
        [
          "Identifiant",
          "Prénom",
          "Nom",
          "Pays",
          "Domaine de compétence",
          "Fonction souhaitée",
          "E-mail",
          "Téléphone",
          "Organisation",
          "Statut",
          "Date candidature",
        ],
        filteredCollaborators.map((c) => [
          c.id,
          c.firstName,
          c.lastName,
          c.country,
          c.skillDomain,
          c.desiredRole,
          c.email || "Non renseigné",
          c.phone || "Non renseigné",
          c.organization || "Indépendant",
          c.status === "accepted" ? "Accepté" : c.status === "rejected" ? "Refusé" : "En attente",
          formatDateTimeFr(c.appliedAt),
        ])
      );
    } else {
      const s = data.stats;
      downloadExcelCsv(
        `veenem-statistiques-communaute-${stamp}.csv`,
        ["Indicateur réel", "Valeur mesurée"],
        [
          ["Total utilisateurs inscrits", s.totalUsers],
          ["Nouveaux utilisateurs aujourd'hui", s.newToday],
          ["Inscriptions cette semaine", s.newThisWeek],
          ["Inscriptions ce mois", s.newThisMonth],
          ["Utilisateurs actifs", s.activeUsers],
          ["Utilisateurs suspendus", s.suspendedUsers],
          ["Utilisateurs supprimés", s.deletedUsers],
          ["Abonnés actifs (Suivi VEENEM)", s.followersActive],
          ["Désabonnements enregistrés", s.followersUnsubscribed],
          ["Abonnements Web Push actifs", s.pushSubscribersCount],
          ["Total candidatures collaborateurs", s.collaboratorsTotal],
          ["Collaborateurs acceptés", s.collaboratorsAccepted],
          ["Candidatures en attente", s.collaboratorsPending],
          ["Date de génération", formatDateTimeFr(s.generatedAt)],
        ]
      );
    }
  };

  const handleExportPdf = () => {
    if (!data) return;
    const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
    const s = data.stats;

    pdf.setFillColor(18, 18, 18);
    pdf.rect(0, 0, 210, 28, "F");
    pdf.setTextColor(252, 209, 22);
    pdf.setFontSize(14);
    pdf.text("VEENEM — BlocMonde TV 26", 14, 12);
    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(10);
    pdf.text("Rapport Officiel de Supervision de la Communaute (Donnees Reelles)", 14, 19);
    pdf.setFontSize(8);
    pdf.text(`Genere le : ${formatDateTimeFr(s.generatedAt)}`, 14, 24);

    let y = 38;
    pdf.setTextColor(20, 20, 20);
    pdf.setFontSize(11);
    pdf.text("1. Statistiques en temps reel (Base de donnees reelle)", 14, y);
    y += 7;
    pdf.setFontSize(9);
    const statLines = [
      `Total utilisateurs inscrits : ${s.totalUsers} (Actifs: ${s.activeUsers}, Suspendus: ${s.suspendedUsers}, Supprimes: ${s.deletedUsers})`,
      `Nouvelles inscriptions -> Aujourd'hui: ${s.newToday} | Cette semaine: ${s.newThisWeek} | Ce mois: ${s.newThisMonth}`,
      `Abonnes VEENEM actifs : ${s.followersActive} | Desabonnements: ${s.followersUnsubscribed} | Push Web: ${s.pushSubscribersCount}`,
      `Collaborateurs & Partenaires : ${s.collaboratorsTotal} total (En attente: ${s.collaboratorsPending}, Acceptes: ${s.collaboratorsAccepted})`,
    ];
    for (const line of statLines) {
      pdf.text(line, 16, y);
      y += 6;
    }

    y += 4;
    pdf.setFontSize(11);
    pdf.text(`2. Utilisateurs inscrits (${data.users.length})`, 14, y);
    y += 6;
    pdf.setFontSize(8);
    for (const u of data.users.slice(0, 18)) {
      if (y > 275) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(
        `${u.matricule} | ${u.displayName} | ${u.email || "Sans email"} | ${u.country || "-"} | ${u.status} | Connexions: ${u.loginCount}`,
        16,
        y
      );
      y += 5;
    }

    y += 5;
    if (y > 260) {
      pdf.addPage();
      y = 18;
    }
    pdf.setFontSize(11);
    pdf.text(`3. Candidatures Collaborateurs & Partenaires (${data.collaborators.length})`, 14, y);
    y += 6;
    pdf.setFontSize(8);
    for (const c of data.collaborators.slice(0, 15)) {
      if (y > 275) {
        pdf.addPage();
        y = 18;
      }
      pdf.text(
        `${c.fullName} (${c.country}) | ${c.desiredRole} - ${c.skillDomain} | Statut: ${c.status}`,
        16,
        y
      );
      y += 5;
    }

    pdf.save(`veenem-supervision-communaute-${new Date().toISOString().split("T")[0]}.pdf`);
  };

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-3xl p-6 sm:p-8 text-center space-y-3">
        <Lock className="w-10 h-10 text-[#EF2B2D] mx-auto" />
        <h3 className="text-base font-black text-stone-900">Accès restreint — Supervision Communauté VEENEM</h3>
        <p className="text-xs sm:text-sm text-red-700 max-w-lg mx-auto">{error}</p>
        <button
          onClick={onRefresh}
          className="px-4 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold hover:bg-stone-800 cursor-pointer"
        >
          Réessayer la vérification
        </button>
      </div>
    );
  }

  const s = data?.stats;
  const evolutionSeries = evolutionMode === "daily" ? s?.dailyEvolution || [] : s?.monthlyEvolution || [];
  const maxEvolutionVal = Math.max(
    1,
    ...evolutionSeries.map((pt) => Math.max(pt.users, pt.followers, pt.collaborators))
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Bannière principale Communauté VEENEM */}
      <div className="bg-stone-950 text-white rounded-3xl p-5 sm:p-7 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-white/10 text-[#FCD116] border border-[#FCD116]/30 font-mono">
              <ShieldCheck className="w-3.5 h-3.5 text-[#009E49]" />
              <span>COMMUNAUTÉ VEENEM — ACCÈS PRINCIPAL ADMIN EXCLUSIF</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              Espace de Supervision de la Communauté VEENEM
            </h2>
            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
              Données 100 % réelles issues de la base VEENEM : utilisateurs inscrits, abonnés, candidatures de collaborateurs et évolution en temps réel.
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-stone-400">
              <span className={`inline-flex items-center gap-1.5 ${sseConnected ? "text-emerald-400" : "text-amber-400"}`}>
                <span className={`w-2 h-2 rounded-full ${sseConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
                {sseConnected ? "Flux temps réel actif (SSE)" : "Synchronisation périodique"}
              </span>
              <span>•</span>
              <span>Dernière mesure : {s ? formatDateTimeFr(s.generatedAt) : "Chargement..."}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start lg:self-center">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Actualiser</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportExcel("stats")}
              disabled={!data}
              className="px-3.5 py-2 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Excel Stats</span>
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!data}
              className="px-3.5 py-2 rounded-xl bg-[#EF2B2D] hover:bg-[#d32224] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* Sous-navigation interne de la rubrique COMMUNAUTÉ VEENEM */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: "overview", label: "Statistiques temps réel", icon: TrendingUp, badge: null },
          { id: "users", label: "Utilisateurs inscrits", icon: Users, badge: s?.totalUsers ?? 0 },
          { id: "followers", label: "Abonnés & Suivi VEENEM", icon: UserCheck, badge: s?.followersActive ?? 0 },
          {
            id: "collaborators",
            label: "Collaborateurs & Partenaires",
            icon: Handshake,
            badge: s?.collaboratorsPending ? `${s.collaboratorsPending} en attente` : s?.collaboratorsTotal ?? 0,
          },
          {
            id: "notifications",
            label: "Notifications",
            icon: Bell,
            badge: s?.unreadNotificationsCount ?? 0,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = subSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubSection(item.id as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-2 cursor-pointer ${
                active
                  ? "bg-stone-900 text-white border-stone-900 shadow-xs"
                  : "bg-white text-stone-700 border-stone-200 hover:bg-stone-50"
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? "text-[#FCD116]" : "text-stone-500"}`} />
              <span>{item.label}</span>
              {item.badge !== null && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                    active ? "bg-white/15 text-white" : "bg-stone-100 text-stone-700"
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ======================================================= */}
      {/* 1. STATISTIQUES EN TEMPS RÉEL (100 % BASE RÉELLE)       */}
      {/* ======================================================= */}
      {subSection === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
                <span>Total utilisateurs inscrits</span>
                <Users className="w-4 h-4 text-[#009E49]" />
              </div>
              <div className="text-2xl font-black text-stone-900 mt-1">{s?.totalUsers ?? 0}</div>
              <div className="text-[11px] text-stone-500 mt-1">
                Actifs : <strong className="text-emerald-700">{s?.activeUsers ?? 0}</strong> • Suspendus :{" "}
                <strong>{s?.suspendedUsers ?? 0}</strong>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
                <span>Nouveaux inscrits</span>
                <UserPlus className="w-4 h-4 text-[#EF2B2D]" />
              </div>
              <div className="text-2xl font-black text-stone-900 mt-1">{s?.newToday ?? 0}</div>
              <div className="text-[11px] text-stone-500 mt-1">
                Semaine : <strong>{s?.newThisWeek ?? 0}</strong> • Mois : <strong>{s?.newThisMonth ?? 0}</strong>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
                <span>Abonnés VEENEM</span>
                <UserCheck className="w-4 h-4 text-sky-600" />
              </div>
              <div className="text-2xl font-black text-stone-900 mt-1">{s?.followersActive ?? 0}</div>
              <div className="text-[11px] text-stone-500 mt-1">
                Désabonnements : <strong>{s?.followersUnsubscribed ?? 0}</strong> • Push :{" "}
                <strong>{s?.pushSubscribersCount ?? 0}</strong>
              </div>
            </div>

            <div className="bg-white p-4 rounded-2xl border border-stone-200 shadow-2xs">
              <div className="flex items-center justify-between text-xs text-stone-500 font-semibold">
                <span>Collaborateurs</span>
                <Handshake className="w-4 h-4 text-amber-500" />
              </div>
              <div className="text-2xl font-black text-stone-900 mt-1">{s?.collaboratorsTotal ?? 0}</div>
              <div className="text-[11px] text-stone-500 mt-1">
                En attente : <strong className="text-amber-600">{s?.collaboratorsPending ?? 0}</strong> • Acceptés :{" "}
                <strong className="text-emerald-700">{s?.collaboratorsAccepted ?? 0}</strong>
              </div>
            </div>
          </div>

          {/* Évolution quotidienne et mensuelle */}
          <div className="bg-white rounded-3xl p-5 sm:p-6 border border-stone-200 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-stone-900 flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#009E49]" />
                  <span>Évolution réelle de la communauté VEENEM</span>
                </h3>
                <p className="text-xs text-stone-500">
                  Comparatif réel des inscriptions, nouveaux abonnés et candidatures collaborateurs.
                </p>
              </div>
              <div className="inline-flex rounded-xl border border-stone-200 bg-stone-50 p-1">
                <button
                  type="button"
                  onClick={() => setEvolutionMode("daily")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    evolutionMode === "daily" ? "bg-stone-900 text-white" : "text-stone-600"
                  }`}
                >
                  Quotidienne (14j)
                </button>
                <button
                  type="button"
                  onClick={() => setEvolutionMode("monthly")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    evolutionMode === "monthly" ? "bg-stone-900 text-white" : "text-stone-600"
                  }`}
                >
                  Mensuelle (6 mois)
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-stone-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#009E49]" /> Utilisateurs
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-600" /> Abonnés
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#EF2B2D]" /> Collaborateurs
              </span>
            </div>

            <div className="overflow-x-auto pb-2">
              <div className="min-w-[520px] grid grid-flow-col auto-cols-fr gap-2 items-end h-40 pt-4 px-2 border-b border-stone-200">
                {evolutionSeries.map((pt, idx) => (
                  <div key={idx} className="flex flex-col items-center gap-1.5 h-full justify-end">
                    <div className="flex items-end gap-0.5 h-28 w-full justify-center">
                      <div
                        title={`Utilisateurs : ${pt.users}`}
                        className="w-2.5 sm:w-3 rounded-t bg-[#009E49] transition-all"
                        style={{ height: `${Math.max(pt.users > 0 ? 12 : 3, Math.round((pt.users / maxEvolutionVal) * 100))}%` }}
                      />
                      <div
                        title={`Abonnés : ${pt.followers}`}
                        className="w-2.5 sm:w-3 rounded-t bg-sky-600 transition-all"
                        style={{ height: `${Math.max(pt.followers > 0 ? 12 : 3, Math.round((pt.followers / maxEvolutionVal) * 100))}%` }}
                      />
                      <div
                        title={`Collaborateurs : ${pt.collaborators}`}
                        className="w-2.5 sm:w-3 rounded-t bg-[#EF2B2D] transition-all"
                        style={{
                          height: `${Math.max(pt.collaborators > 0 ? 12 : 3, Math.round((pt.collaborators / maxEvolutionVal) * 100))}%`,
                        }}
                      />
                    </div>
                    <span className="text-[10px] font-mono text-stone-500">{pt.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================= */}
      {/* 2. UTILISATEURS INSCRITS                                */}
      {/* ======================================================= */}
      {subSection === "users" && (
        <div className="bg-white rounded-3xl p-4 sm:p-6 border border-stone-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-stone-900">Utilisateurs inscrits ({filteredUsers.length})</h3>
              <p className="text-xs text-stone-500">
                Liste authentique des comptes créés sur VEENEM (aucun mot de passe exposé).
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleExportExcel("users")}
              className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5 self-start cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Exporter Excel (.csv)</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Rechercher par nom, matricule, e-mail, pays ou ville..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-stone-300 outline-none focus:border-[#009E49]"
              />
            </div>
            <select
              value={userStatusFilter}
              onChange={(e) => setUserStatusFilter(e.target.value as any)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-stone-300 bg-white outline-none"
            >
              <option value="ALL">Tous les statuts</option>
              <option value="active">Actifs</option>
              <option value="suspended">Suspendus</option>
              <option value="deleted">Supprimés</option>
            </select>
          </div>

          {filteredUsers.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-200 rounded-2xl">
              Aucun compte utilisateur trouvé pour ces critères.
            </div>
          ) : (
            <>
              {/* Mobile cards */}
              <div className="space-y-3 md:hidden">
                {filteredUsers.map((u) => (
                  <div key={u.id} className="p-4 rounded-2xl border border-stone-200 bg-stone-50/60 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-black text-stone-900">{u.displayName}</div>
                        <div className="font-mono text-[11px] text-stone-500">{u.matricule}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          u.status === "active"
                            ? "bg-emerald-100 text-emerald-800"
                            : u.status === "suspended"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {u.status === "active" ? "Actif" : u.status === "suspended" ? "Suspendu" : "Supprimé"}
                      </span>
                    </div>
                    {u.email && (
                      <div className="text-stone-600 flex items-center gap-1.5">
                        <Mail className="w-3.5 h-3.5 text-stone-400" />
                        <span className="truncate">{u.email}</span>
                      </div>
                    )}
                    <div className="text-stone-600 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-stone-400" />
                      <span>{[u.city, u.country].filter(Boolean).join(", ") || "Localisation non renseignée"}</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-1 text-[11px] text-stone-500">
                      <div>Inscrit : {formatDateTimeFr(u.createdAt)}</div>
                      <div>Activité : {formatDateTimeFr(u.lastActivityAt)}</div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-stone-200">
                      <span className="text-[11px] font-bold text-stone-700">Connexions : {u.loginCount}</span>
                      {!u.isPrincipalAdmin && (
                        <div className="flex items-center gap-1.5">
                          {u.status !== "active" && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={async () => {
                                setBusyId(u.id);
                                await onUpdateUserStatus(u.id, "active");
                                setBusyId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Activer
                            </button>
                          )}
                          {u.status === "active" && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={async () => {
                                setBusyId(u.id);
                                await onUpdateUserStatus(u.id, "suspended");
                                setBusyId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Suspendre
                            </button>
                          )}
                          {u.status !== "deleted" && (
                            <button
                              type="button"
                              disabled={busyId === u.id}
                              onClick={async () => {
                                setBusyId(u.id);
                                await onUpdateUserStatus(u.id, "deleted");
                                setBusyId(null);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Supprimer
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 uppercase text-[10px] font-bold">
                      <th className="py-2.5 pr-3">Nom & Prénom</th>
                      <th className="py-2.5 pr-3">Matricule</th>
                      <th className="py-2.5 pr-3">E-mail</th>
                      <th className="py-2.5 pr-3">Pays / Ville</th>
                      <th className="py-2.5 pr-3">Inscription</th>
                      <th className="py-2.5 pr-3">Dernière activité</th>
                      <th className="py-2.5 pr-3 text-center">Connexions</th>
                      <th className="py-2.5 pr-3">Statut</th>
                      <th className="py-2.5 text-right">Supervision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-stone-50/80">
                        <td className="py-3 pr-3 font-bold text-stone-900">
                          {u.displayName}
                          {u.isPrincipalAdmin && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black">
                              PRINCIPAL
                            </span>
                          )}
                        </td>
                        <td className="py-3 pr-3 font-mono text-[11px] text-stone-600">{u.matricule}</td>
                        <td className="py-3 pr-3 text-stone-600">{u.email || "—"}</td>
                        <td className="py-3 pr-3 text-stone-600">
                          {[u.city, u.country].filter(Boolean).join(", ") || "—"}
                        </td>
                        <td className="py-3 pr-3 text-stone-500 whitespace-nowrap">{formatDateTimeFr(u.createdAt)}</td>
                        <td className="py-3 pr-3 text-stone-500 whitespace-nowrap">
                          {formatDateTimeFr(u.lastActivityAt)}
                        </td>
                        <td className="py-3 pr-3 text-center font-mono font-bold text-stone-800">{u.loginCount}</td>
                        <td className="py-3 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              u.status === "active"
                                ? "bg-emerald-100 text-emerald-800"
                                : u.status === "suspended"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {u.status === "active" ? "Actif" : u.status === "suspended" ? "Suspendu" : "Supprimé"}
                          </span>
                        </td>
                        <td className="py-3 text-right whitespace-nowrap">
                          {u.isPrincipalAdmin ? (
                            <span className="text-[11px] text-stone-400 font-mono">Protégé</span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              {u.status !== "active" && (
                                <button
                                  type="button"
                                  disabled={busyId === u.id}
                                  onClick={async () => {
                                    setBusyId(u.id);
                                    await onUpdateUserStatus(u.id, "active");
                                    setBusyId(null);
                                  }}
                                  title="Réactiver le compte"
                                  className="p-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {u.status === "active" && (
                                <button
                                  type="button"
                                  disabled={busyId === u.id}
                                  onClick={async () => {
                                    setBusyId(u.id);
                                    await onUpdateUserStatus(u.id, "suspended");
                                    setBusyId(null);
                                  }}
                                  title="Suspendre le compte"
                                  className="p-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 cursor-pointer"
                                >
                                  <Ban className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {u.status !== "deleted" && (
                                <button
                                  type="button"
                                  disabled={busyId === u.id}
                                  onClick={async () => {
                                    setBusyId(u.id);
                                    await onUpdateUserStatus(u.id, "deleted");
                                    setBusyId(null);
                                  }}
                                  title="Marquer comme supprimé"
                                  className="p-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* 3. ABONNÉS & PERSONNES QUI SUIVENT VEENEM               */}
      {/* ======================================================= */}
      {subSection === "followers" && (
        <div className="bg-white rounded-3xl p-4 sm:p-6 border border-stone-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-stone-900">
                Abonnés et suivi VEENEM ({s?.followersActive ?? 0} actifs)
              </h3>
              <p className="text-xs text-stone-500">
                Nouveaux aujourd'hui : <strong>{s?.followersNewToday ?? 0}</strong> • Cette semaine :{" "}
                <strong>{s?.followersNewThisWeek ?? 0}</strong> • Désabonnements :{" "}
                <strong>{s?.followersUnsubscribed ?? 0}</strong>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={followerFilter}
                onChange={(e) => setFollowerFilter(e.target.value as any)}
                className="px-3 py-2 text-xs font-bold rounded-xl border border-stone-300 bg-white"
              >
                <option value="ALL">Tous ({data?.followers.length ?? 0})</option>
                <option value="active">Abonnés actifs ({s?.followersActive ?? 0})</option>
                <option value="unsubscribed">Désabonnements ({s?.followersUnsubscribed ?? 0})</option>
              </select>
              <button
                type="button"
                onClick={() => handleExportExcel("followers")}
                className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter Excel</span>
              </button>
            </div>
          </div>

          {filteredFollowers.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-200 rounded-2xl">
              Aucun abonné enregistré pour le moment dans cette catégorie.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredFollowers.map((f) => (
                <div
                  key={f.id}
                  className="p-4 rounded-2xl border border-stone-200 bg-stone-50/60 flex flex-col justify-between gap-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-black text-stone-900">{f.name}</div>
                      <div className="text-[11px] text-stone-500">{f.email || "Suivi sans e-mail public"}</div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        f.status === "active" ? "bg-emerald-100 text-emerald-800" : "bg-stone-200 text-stone-700"
                      }`}
                    >
                      {f.status === "active" ? "Abonné actif" : "Désabonné"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-600">
                    <span>Pays : {[f.city, f.country].filter(Boolean).join(", ") || "—"}</span>
                    <span>•</span>
                    <span>Inscrit le : {formatDateTimeFr(f.subscribedAt)}</span>
                  </div>
                  {f.unsubscribedAt && (
                    <div className="text-[11px] text-red-600 flex items-center gap-1">
                      <UserMinus className="w-3.5 h-3.5" />
                      <span>Désabonné le : {formatDateTimeFr(f.unsubscribedAt)}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* 4. COLLABORATEURS & PARTENAIRES                         */}
      {/* ======================================================= */}
      {subSection === "collaborators" && (
        <div className="bg-white rounded-3xl p-4 sm:p-6 border border-stone-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-stone-900">
                Collaborateurs & Partenaires ({filteredCollaborators.length})
              </h3>
              <p className="text-xs text-stone-500">
                Examinez les demandes reçues et validez (Accepter / Refuser) chaque profil souhaitant collaborer avec VEENEM.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={collabFilter}
                onChange={(e) => setCollabFilter(e.target.value as any)}
                className="px-3 py-2 text-xs font-bold rounded-xl border border-stone-300 bg-white"
              >
                <option value="ALL">Toutes ({data?.collaborators.length ?? 0})</option>
                <option value="pending">En attente ({s?.collaboratorsPending ?? 0})</option>
                <option value="accepted">Acceptées ({s?.collaboratorsAccepted ?? 0})</option>
                <option value="rejected">Refusées ({s?.collaboratorsRejected ?? 0})</option>
              </select>
              <button
                type="button"
                onClick={() => handleExportExcel("collaborators")}
                className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter Excel</span>
              </button>
            </div>
          </div>

          {filteredCollaborators.length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-200 rounded-2xl">
              Aucune candidature de collaborateur ou partenaire enregistrée pour ce filtre.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredCollaborators.map((c) => (
                <div
                  key={c.id}
                  className="p-4 rounded-2xl border border-stone-200 bg-stone-50/70 space-y-2.5 text-xs"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-black text-stone-900">{c.fullName}</span>
                        <span className="px-2 py-0.5 rounded-md bg-stone-200/80 text-stone-700 text-[10px] font-bold">
                          {c.country}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            c.status === "accepted"
                              ? "bg-emerald-100 text-emerald-800"
                              : c.status === "rejected"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {c.status === "accepted" ? "Accepté" : c.status === "rejected" ? "Refusé" : "En attente"}
                        </span>
                      </div>
                      <div className="text-stone-700 font-semibold mt-1">
                        Fonction souhaitée : <strong>{c.desiredRole}</strong> • Compétence :{" "}
                        <strong>{c.skillDomain}</strong>
                      </div>
                    </div>
                    <div className="text-[11px] text-stone-500 whitespace-nowrap">
                      Candidature du {formatDateTimeFr(c.appliedAt)}
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-[11px] text-stone-600">
                    {c.email && (
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5 text-stone-400" /> {c.email}
                      </span>
                    )}
                    {c.phone && (
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-stone-400" /> {c.phone}
                      </span>
                    )}
                    {c.organization && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-stone-400" /> {c.organization}
                      </span>
                    )}
                  </div>

                  {c.motivation && (
                    <p className="text-[11px] text-stone-700 bg-white p-2.5 rounded-xl border border-stone-200/80">
                      {c.motivation}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {c.status !== "accepted" && (
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={async () => {
                          setBusyId(c.id);
                          await onReviewCollaborator(c.id, "accepted");
                          setBusyId(null);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#009E49] hover:bg-[#00853d] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Accepter</span>
                      </button>
                    )}
                    {c.status !== "rejected" && (
                      <button
                        type="button"
                        disabled={busyId === c.id}
                        onClick={async () => {
                          setBusyId(c.id);
                          await onReviewCollaborator(c.id, "rejected");
                          setBusyId(null);
                        }}
                        className="px-3.5 py-1.5 rounded-xl bg-[#EF2B2D] hover:bg-[#d32224] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Refuser</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================================= */}
      {/* 5. NOTIFICATIONS TEMPS RÉEL PRINCIPAL ADMIN             */}
      {/* ======================================================= */}
      {subSection === "notifications" && (
        <div className="bg-white rounded-3xl p-4 sm:p-6 border border-stone-200 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-black text-stone-900">
                Notifications Communauté ({s?.unreadNotificationsCount ?? 0} non lues)
              </h3>
              <p className="text-xs text-stone-500">
                Alertes immédiates lors des créations de comptes, nouveaux abonnements, désabonnements et candidatures collaborateurs.
              </p>
            </div>
            {(s?.unreadNotificationsCount ?? 0) > 0 && (
              <button
                type="button"
                onClick={() => onMarkNotificationsRead()}
                className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold inline-flex items-center gap-1.5 self-start cursor-pointer"
              >
                <Check className="w-3.5 h-3.5 text-[#009E49]" />
                <span>Tout marquer comme lu</span>
              </button>
            )}
          </div>

          {(data?.notifications || []).length === 0 ? (
            <div className="p-8 text-center text-xs text-stone-500 border border-dashed border-stone-200 rounded-2xl">
              Aucune notification communautaire récente.
            </div>
          ) : (
            <div className="space-y-2.5">
              {(data?.notifications || []).map((n) => (
                <div
                  key={n.id}
                  className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                    n.isRead ? "bg-stone-50 border-stone-200" : "bg-amber-50/70 border-amber-300"
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      {!n.isRead && <span className="w-2 h-2 rounded-full bg-[#EF2B2D]" />}
                      <span className="font-black text-stone-900">{n.title}</span>
                      <span className="text-[10px] font-mono text-stone-500">{formatDateTimeFr(n.createdAt)}</span>
                    </div>
                    <p className="text-stone-700">{n.message}</p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => onMarkNotificationsRead(n.id)}
                      className="px-2.5 py-1 rounded-lg bg-white border border-stone-300 text-[11px] font-bold text-stone-700 hover:bg-stone-100 self-start sm:self-center cursor-pointer"
                    >
                      Marquer lu
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

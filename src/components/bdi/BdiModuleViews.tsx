import React, { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  BrainCircuit,
  Building2,
  CheckCircle2,
  CloudRain,
  Download,
  Eye,
  FileDown,
  Lock,
  Network,
  Plus,
  RefreshCw,
  Satellite,
  Send,
  Settings,
  ShieldCheck,
  Thermometer,
  Trash2,
  UserCheck,
  Users,
  WifiOff,
  Wind,
} from "lucide-react";
import type {
  BdiAlertItem,
  BdiAuthorizedUser,
  BdiBackupRecord,
  BdiCompartment,
  BdiCompartmentDashboardData,
  BdiInfrastructure,
  BdiInfrastructureStatus,
  BdiRole,
  BdiSessionActor,
  BdiShieldTelemetry,
  BdiWeatherObservation,
} from "../../types/bdi";
import { BurkinaFasoMap } from "./BurkinaFasoMap";

export interface BdiModuleCommonProps {
  actor: BdiSessionActor;
  compartment: BdiCompartment;
  data: BdiCompartmentDashboardData;
  getHeaders: () => Promise<Record<string, string>>;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
  onSuccess: (msg: string) => void;
}

// Styles sombres explicites à fort contraste (WCAG AA) — zéro texte blanc sur fond blanc
const CARD_CLS = "rounded-xl border border-stone-800 bg-stone-950 text-stone-100";
const INPUT_CLS =
  "min-h-[40px] rounded-lg border border-stone-700 bg-stone-900 px-3 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-[#FCD116]";
const SELECT_CLS =
  "min-h-[40px] rounded-lg border border-stone-700 bg-stone-900 px-3 text-xs text-white focus:outline-none focus:border-[#FCD116]";
const TEXTAREA_CLS =
  "w-full rounded-lg border border-stone-700 bg-stone-900 p-2.5 text-xs text-white placeholder-stone-400 focus:outline-none focus:border-[#FCD116]";
const BTN_SECONDARY_CLS =
  "min-h-[38px] px-3 rounded-lg border border-stone-700 bg-stone-900 hover:bg-stone-800 text-xs font-semibold text-stone-100 flex items-center gap-1.5 cursor-pointer transition disabled:opacity-50";

const COMPARTMENT_LABEL: Record<BdiCompartment, string> = {
  civil: "Espace Civil",
  military: "Espace Militaire",
};

const COMPARTMENT_WORD: Record<BdiCompartment, string> = {
  civil: "civil",
  military: "militaire",
};

const ROLE_LABEL_FR: Record<BdiRole, string> = {
  observer: "Observateur",
  analyst: "Analyste",
  operator: "Opérateur",
  auditor: "Auditeur",
  commander: "Commandant",
};

const USER_STATUS_FR: Record<string, string> = {
  active: "Actif",
  suspended: "Suspendu",
  pending: "En attente",
};

const INFRA_CATEGORY_LABEL: Record<BdiInfrastructure["category"], string> = {
  energie: "Énergie",
  eau: "Eau & Barrages",
  sante: "Santé / Hôpitaux",
  telecom: "Télécoms / Données",
  transport: "Transports / Ponts",
  administration: "Administration",
  autre: "Autre",
};

const INFRA_STATUS_LABEL: Record<BdiInfrastructureStatus, string> = {
  NOMINAL: "Opérationnel",
  DEGRADED: "Dégradé",
  INCIDENT: "Incident",
  MAINTENANCE: "Maintenance",
};

const INFRA_STATUS_STYLE: Record<BdiInfrastructureStatus, string> = {
  NOMINAL: "text-emerald-300 bg-emerald-950/60 border-emerald-800",
  DEGRADED: "text-amber-300 bg-amber-950/60 border-amber-800",
  INCIDENT: "text-red-300 bg-red-950/60 border-red-800",
  MAINTENANCE: "text-sky-300 bg-sky-950/60 border-sky-800",
};

const INCIDENT_STATUS_FR: Record<string, string> = {
  OPEN: "Ouvert",
  VERIFIED: "Vérifié",
  IN_PROGRESS: "En cours",
  CLOSED: "Clôturé",
};

const ALERT_STATUS_FR: Record<BdiAlertItem["verificationStatus"], string> = {
  UNVERIFIED: "Non vérifiée",
  VERIFIED: "Vérifiée",
  DISPATCHED: "Diffusée",
  RESOLVED: "Résolue",
};

const ALERT_CATEGORY_FR: Record<BdiAlertItem["category"], string> = {
  securite_civile: "Protection civile",
  catastrophe: "Catastrophe naturelle",
  infrastructure: "Infrastructure critique",
  cyber: "Alerte cyber",
  environnement: "Environnement",
};

const GEO_BASIS_FR: Record<BdiAlertItem["geoConsentBasis"], string> = {
  legal_mandate: "Mandat de protection civile",
  explicit_consent: "Consentement explicite",
  none: "Sans géolocalisation nominative",
};

const OBS_TYPE_FR: Record<string, string> = {
  cartographie: "Cartographie / SIG",
  inondation: "Risque inondation / crue",
  feu: "Feux de brousse",
  degradation: "Dégradation des sols",
  occupation_sols: "Occupation des sols",
};

const SOURCE_TYPE_FR: Record<string, string> = {
  terrain_geo: "Relevé GPS / terrain",
  open_meteo: "Open-Meteo",
  copernicus_manual: "Import manuel Copernicus public",
  other_public: "Autre source publique vérifiée",
};

const TASK_TYPE_FR: Record<string, string> = {
  synthese: "Synthèse",
  traduction: "Traduction",
  classification: "Classification",
  verification_sources: "Vérification de sources",
  incoherences: "Détection d'incohérences",
};

const AUDIT_RESULT_FR: Record<string, string> = {
  success: "autorisé",
  allowed: "autorisé",
  denied: "refusé",
  error: "erreur",
};

function formatUtcTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 19).replace("T", " ") + " UTC / GMT";
}

function getDefaultRegionId(data: BdiCompartmentDashboardData): string {
  if (data.regions.some((r) => r.id === "kadiogo")) return "kadiogo";
  return data.regions[0]?.id || "kadiogo";
}

// ============================================================================
// 1. Commandement — Tableau de bord, Carte, Rapports PDF, Audit, Habilitations & Gouvernance
// ============================================================================

export const BdiCommandView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const [selectedRegionId, setSelectedRegionId] = useState<string>(() => getDefaultRegionId(data));
  const [subTab, setSubTab] = useState<"overview" | "audit" | "users" | "settings">("overview");
  const [usersList, setUsersList] = useState<BdiAuthorizedUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const [newUserEmail, setNewUserEmail] = useState("");
  const [newUserName, setNewUserName] = useState("");
  const [newUserOrg, setNewUserOrg] = useState("");
  const [newUserRole, setNewUserRole] = useState<BdiRole>("analyst");
  const [newUserCivil, setNewUserCivil] = useState(true);
  const [newUserMilitary, setNewUserMilitary] = useState(false);

  const [allowWeather, setAllowWeather] = useState(data.settings.allowExternalWeatherApi);
  const [allowAi, setAllowAi] = useState(data.settings.allowAiAssistance);
  const [retentionAudit, setRetentionAudit] = useState(data.settings.retentionDaysAudit);
  const [retentionAlerts, setRetentionAlerts] = useState(data.settings.retentionDaysAlerts);

  useEffect(() => {
    setAllowWeather(data.settings.allowExternalWeatherApi);
    setAllowAi(data.settings.allowAiAssistance);
    setRetentionAudit(data.settings.retentionDaysAudit);
    setRetentionAlerts(data.settings.retentionDaysAlerts);
  }, [data.settings]);

  const loadAuthorizedUsers = async () => {
    if (actor.role !== "commander" && actor.role !== "auditor") return;
    setLoadingUsers(true);
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/users", { headers });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Impossible de charger la liste des utilisateurs BDI.");
        return;
      }
      setUsersList(json.users || []);
    } catch (e: any) {
      onError(e?.message || "Erreur réseau chargement utilisateurs BDI.");
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (subTab === "users") {
      void loadAuthorizedUsers();
    }
  }, [subTab]);

  const handleExportPdf = async () => {
    setExportingPdf(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ unit: "pt", format: "a4" });
      const titleSpace = compartment === "military" ? "ESPACE MILITAIRE ISOLÉ" : "ESPACE CIVIL";

      doc.setFont("helvetica", "bold");
      doc.setFontSize(15);
      doc.text("BMT26 DEFENSE INTELLIGENCE (BDI) — RAPPORT DE SITUATION", 40, 48);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(
        `Périmètre : ${titleSpace} | Généré par : ${actor.email} (${ROLE_LABEL_FR[actor.role] || actor.role})`,
        40,
        68
      );
      doc.text(`Date (UTC / GMT) : ${formatUtcTimestamp(new Date().toISOString())}`, 40, 84);

      doc.setDrawColor(180);
      doc.line(40, 94, 555, 94);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.text("Indicateurs réels enregistrés :", 40, 116);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text(
        `- Infrastructures suivies : ${data.stats.infrastructuresTotal} (Opérationnel : ${data.stats.infrastructuresNominal}, Dégradé/Incident : ${data.stats.infrastructuresDegradedOrIncident})`,
        48,
        134
      );
      doc.text(`- Incidents Veille ouverts : ${data.stats.incidentsOpen}`, 48, 150);
      doc.text(
        `- Alertes : ${data.stats.alertsTotal} (Vérifiées/Diffusées : ${data.stats.alertsVerified}, Urgentes/Critiques : ${data.stats.alertsCritical})`,
        48,
        166
      );
      doc.text(`- Rapports géospatiaux Carte & Satellite : ${data.stats.satReportsTotal}`, 48, 182);
      doc.text(`- Analyses IA archivées : ${data.stats.intelligenceReportsTotal}`, 48, 198);
      doc.text(`- Messages chiffrés Liaison chiffrée : ${data.stats.connectMessagesTotal}`, 48, 214);

      let y = 246;
      doc.setFont("helvetica", "bold");
      doc.text("Dernières alertes enregistrées :", 40, y);
      y += 16;
      doc.setFont("helvetica", "normal");
      if (data.alerts.length === 0) {
        doc.text("Aucune alerte enregistrée dans cet espace.", 48, y);
        y += 18;
      } else {
        for (const al of data.alerts.slice(0, 8)) {
          if (y > 760) {
            doc.addPage();
            y = 48;
          }
          doc.text(
            `[${al.priority} / ${ALERT_STATUS_FR[al.verificationStatus] || al.verificationStatus}] ${al.regionName} — ${al.title.slice(0, 72)}`,
            48,
            y
          );
          y += 16;
        }
      }

      y += 12;
      if (y > 740) {
        doc.addPage();
        y = 48;
      }
      doc.setFont("helvetica", "bold");
      doc.text("Infrastructures récentes :", 40, y);
      y += 16;
      doc.setFont("helvetica", "normal");
      if (data.infrastructures.length === 0) {
        doc.text("Aucune infrastructure enregistrée dans cet espace.", 48, y);
      } else {
        for (const inf of data.infrastructures.slice(0, 8)) {
          if (y > 760) {
            doc.addPage();
            y = 48;
          }
          doc.text(
            `[${INFRA_STATUS_LABEL[inf.status]}] ${inf.regionName} — ${inf.name.slice(0, 72)}`,
            48,
            y
          );
          y += 16;
        }
      }

      const filename = `BDI_Rapport_${compartment}_${new Date().toISOString().slice(0, 10)}.pdf`;
      doc.save(filename);

      const headers = await getHeaders();
      await fetch("/api/bdi/command/export-audit", {
        method: "POST",
        headers,
        body: JSON.stringify({ compartment }),
      });
      await onRefresh();
      onSuccess(
        `Rapport PDF généré (${filename}) pour ${COMPARTMENT_LABEL[compartment]} et consigné dans le journal d'audit.`
      );
    } catch (e: any) {
      onError(e?.message || "Erreur lors de la génération PDF.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleGrantOrUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUserEmail.trim()) return;
    const comps: BdiCompartment[] = [];
    if (newUserCivil) comps.push("civil");
    if (newUserMilitary) comps.push("military");
    if (comps.length === 0) comps.push("civil");

    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/users", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: newUserEmail.trim(),
          displayName: newUserName.trim(),
          organization: newUserOrg.trim(),
          role: newUserRole,
          compartments: comps,
          status: "active",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Échec d'habilitation.");
        return;
      }
      setNewUserEmail("");
      setNewUserName("");
      setNewUserOrg("");
      await loadAuthorizedUsers();
      await onRefresh();
      onSuccess(`Habilitation enregistrée pour ${json.user.email}.`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau habilitation.");
    }
  };

  const handleQuickUserDecision = async (
    u: BdiAuthorizedUser,
    status: "active" | "suspended",
    compartments?: BdiCompartment[]
  ) => {
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/users", {
        method: "POST",
        headers,
        body: JSON.stringify({
          email: u.email,
          displayName: u.displayName,
          organization: u.organization,
          role: u.role,
          compartments: compartments || u.compartments,
          status,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur mise à jour statut utilisateur.");
        return;
      }
      await loadAuthorizedUsers();
      onSuccess(`Statut mis à jour pour ${u.email} (${USER_STATUS_FR[status] || status}).`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/settings", {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          allowExternalWeatherApi: allowWeather,
          allowAiAssistance: allowAi,
          retentionDaysAudit: retentionAudit,
          retentionDaysAlerts: retentionAlerts,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Échec sauvegarde paramètres.");
        return;
      }
      await onRefresh();
      onSuccess("Paramètres de gouvernance BDI enregistrés.");
    } catch (err: any) {
      onError(err?.message || "Erreur réseau paramètres.");
    }
  };

  return (
    <div className="space-y-4">
      <div className={`${CARD_CLS} px-4 py-3 flex flex-wrap items-center justify-between gap-2`}>
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "overview", label: "Vue générale & Carte", icon: Activity },
            { id: "audit", label: `Journal d'audit (${data.stats.auditLogsTotal})`, icon: ShieldCheck },
            ...(actor.role === "commander" || actor.role === "auditor"
              ? [{ id: "users", label: "Utilisateurs habilités", icon: Users }]
              : []),
            ...(actor.role === "commander"
              ? [{ id: "settings", label: "Gouvernance BDI", icon: Settings }]
              : []),
          ].map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id as any)}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                  active
                    ? "bg-[#FCD116] text-stone-950"
                    : "text-stone-300 hover:bg-stone-900 hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleExportPdf}
          disabled={exportingPdf}
          className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#009E49] hover:bg-[#00853e] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FileDown className="w-4 h-4" />
          {exportingPdf ? "Génération PDF..." : "Exporter le rapport PDF"}
        </button>
      </div>

      {subTab === "overview" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className={`${CARD_CLS} p-3.5`}>
              <div className="text-[11px] text-stone-400">Infrastructures suivies</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {data.stats.infrastructuresTotal}
              </div>
              <div className="text-[11px] text-stone-400 mt-1">
                {data.stats.infrastructuresNominal} opérationnel · {data.stats.infrastructuresDegradedOrIncident} en alerte
              </div>
            </div>

            <div className={`${CARD_CLS} p-3.5`}>
              <div className="text-[11px] text-stone-400">Incidents ouverts</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {data.stats.incidentsOpen}
              </div>
              <div className="text-[11px] text-stone-400 mt-1">Suivi module Veille</div>
            </div>

            <div className={`${CARD_CLS} p-3.5`}>
              <div className="text-[11px] text-stone-400">Alertes vérifiées</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {data.stats.alertsVerified}{" "}
                <span className="text-sm font-normal text-stone-400">/ {data.stats.alertsTotal}</span>
              </div>
              <div className="text-[11px] text-stone-400 mt-1">
                {data.stats.alertsCritical} urgente(s) / critique(s)
              </div>
            </div>

            <div className={`${CARD_CLS} p-3.5`}>
              <div className="text-[11px] text-stone-400">Rapports & Canaux</div>
              <div className="text-2xl font-bold font-mono tabular-nums text-white mt-1">
                {data.stats.satReportsTotal + data.stats.intelligenceReportsTotal}
              </div>
              <div className="text-[11px] text-stone-400 mt-1">
                {data.stats.connectMessagesTotal} message(s) chiffré(s)
              </div>
            </div>
          </div>

          <BurkinaFasoMap
            regions={data.regions}
            infrastructures={data.infrastructures}
            alerts={data.alerts}
            selectedRegionId={selectedRegionId}
            onSelectRegion={setSelectedRegionId}
          />
        </>
      )}

      {subTab === "audit" && (
        <div className={`${CARD_CLS} overflow-hidden`}>
          <div className="px-4 py-3 border-b border-stone-800">
            <h3 className="text-sm font-bold text-white">
              Historique d'activité chaîné SHA-256 ({COMPARTMENT_LABEL[compartment]})
            </h3>
            <p className="text-xs text-stone-400">
              Chaque opération et tentative refusée (HTTP 403) est horodatée (UTC / GMT) et liée cryptographiquement à l'entrée précédente.
            </p>
          </div>
          {data.auditLogs.length === 0 ? (
            <div className="p-6 text-center text-xs text-stone-400">
              Aucune entrée d'audit enregistrée pour cet espace.
            </div>
          ) : (
            <div className="divide-y divide-stone-900 max-h-[460px] overflow-y-auto">
              {data.auditLogs.map((log) => (
                <div key={log.id} className="px-4 py-2.5 text-xs flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-stone-400">#{log.seq}</span>
                      <span className="font-bold text-white">{log.action}</span>
                      <span
                        className={`text-[11px] font-semibold ${
                          log.result === "denied" ? "text-red-400" : "text-emerald-400"
                        }`}
                      >
                        {AUDIT_RESULT_FR[log.result] || log.result}
                      </span>
                    </div>
                    <div className="text-stone-300">{log.details}</div>
                    <div className="text-[11px] font-mono text-stone-400 truncate">
                      {log.actorEmail} ({ROLE_LABEL_FR[log.actorRole as BdiRole] || log.actorRole}) · {log.resource} · empreinte {log.entryHash.slice(0, 14)}…
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-stone-400 shrink-0">
                    {formatUtcTimestamp(log.timestamp)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subTab === "users" && (
        <div className="space-y-4">
          {actor.role === "commander" && (
            <form onSubmit={handleGrantOrUpdateUser} className={`${CARD_CLS} p-4 space-y-3`}>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#009E49]" />
                Habiliter ou mettre à jour un utilisateur BDI
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <input
                  type="email"
                  required
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Adresse e-mail institutionnelle"
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Nom et fonction"
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  value={newUserOrg}
                  onChange={(e) => setNewUserOrg(e.target.value)}
                  placeholder="Ministère / Direction / Unité"
                  className={INPUT_CLS}
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-stone-200">
                <label className="flex items-center gap-2">
                  <span className="text-stone-300">Rôle :</span>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as BdiRole)}
                    className={SELECT_CLS}
                  >
                    <option value="observer">Observateur (lecture seule)</option>
                    <option value="analyst">Analyste (Carte / IA / Liaison)</option>
                    <option value="operator">Opérateur (Veille / Alertes / Analyse)</option>
                    <option value="auditor">Auditeur (Journaux & Sauvegardes)</option>
                    <option value="commander">Commandant / Admin (Tous droits)</option>
                  </select>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer text-stone-200">
                  <input type="checkbox" checked={newUserCivil} onChange={(e) => setNewUserCivil(e.target.checked)} />
                  <span>Espace Civil</span>
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newUserMilitary}
                    onChange={(e) => setNewUserMilitary(e.target.checked)}
                  />
                  <span className="text-[#FCD116] font-semibold">Espace Militaire</span>
                </label>

                <button
                  type="submit"
                  className="ml-auto min-h-[40px] px-4 rounded-lg bg-[#009E49] text-white font-bold text-xs cursor-pointer hover:bg-[#00853e]"
                >
                  Enregistrer l'habilitation
                </button>
              </div>
            </form>
          )}

          <div className={`${CARD_CLS} overflow-hidden`}>
            <div className="px-4 py-3 border-b border-stone-800 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">Registre des habilitations BDI</h3>
              <button type="button" onClick={loadAuthorizedUsers} className={BTN_SECONDARY_CLS}>
                <RefreshCw className={`w-3.5 h-3.5 ${loadingUsers ? "animate-spin" : ""}`} /> Actualiser
              </button>
            </div>
            {usersList.length === 0 ? (
              <div className="p-6 text-center text-xs text-stone-400">
                Aucun utilisateur secondaire enregistré dans le registre BDI (seul l'administrateur principal dispose de l'accès natif).
              </div>
            ) : (
              <div className="divide-y divide-stone-900">
                {usersList.map((u) => (
                  <div key={u.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-bold text-white">
                        {u.displayName} <span className="font-mono font-normal text-stone-400">({u.email})</span>
                      </div>
                      <div className="text-stone-400">
                        {u.organization} · Rôle :{" "}
                        <strong className="text-stone-200">{ROLE_LABEL_FR[u.role] || u.role}</strong> · Espaces :{" "}
                        <strong className="text-stone-200">
                          {u.compartments.map((c) => COMPARTMENT_WORD[c] || c).join(" + ")}
                        </strong>{" "}
                        · Statut :{" "}
                        <strong className={u.status === "active" ? "text-emerald-400" : "text-amber-400"}>
                          {USER_STATUS_FR[u.status] || u.status}
                        </strong>
                      </div>
                      {u.justification && (
                        <div className="text-[11px] text-stone-400 mt-0.5">Motif : {u.justification}</div>
                      )}
                    </div>
                    {actor.role === "commander" && (
                      <div className="flex flex-wrap gap-1.5">
                        {u.status !== "active" && (
                          <button
                            type="button"
                            onClick={() => handleQuickUserDecision(u, "active", ["civil"])}
                            className="min-h-[34px] px-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-semibold cursor-pointer"
                          >
                            Activer (Civil)
                          </button>
                        )}
                        {u.status !== "suspended" && (
                          <button
                            type="button"
                            onClick={() => handleQuickUserDecision(u, "suspended")}
                            className="min-h-[34px] px-2.5 rounded-lg border border-red-800 bg-red-950/40 text-red-300 hover:bg-red-950 font-semibold cursor-pointer"
                          >
                            Suspendre
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === "settings" && actor.role === "commander" && (
        <form onSubmit={handleSaveSettings} className={`${CARD_CLS} p-4 space-y-3`}>
          <h3 className="text-sm font-bold text-white">Paramètres de souveraineté & gouvernance BDI</h3>
          <div className="space-y-2 text-xs text-stone-200">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowWeather} onChange={(e) => setAllowWeather(e.target.checked)} />
              <span>Autoriser la lecture en direct Open-Meteo dans Carte & Satellite</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={allowAi} onChange={(e) => setAllowAi(e.target.checked)} />
              <span>Autoriser le module d'aide à la décision Analyse IA</span>
            </label>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <label className="space-y-1 block">
              <span className="text-stone-300">Rétention journaux d'audit (jours)</span>
              <input
                type="number"
                min={30}
                max={3650}
                value={retentionAudit}
                onChange={(e) => setRetentionAudit(Number(e.target.value))}
                className={`w-full ${INPUT_CLS}`}
              />
            </label>
            <label className="space-y-1 block">
              <span className="text-stone-300">Rétention alertes archivées (jours)</span>
              <input
                type="number"
                min={7}
                max={3650}
                value={retentionAlerts}
                onChange={(e) => setRetentionAlerts(Number(e.target.value))}
                className={`w-full ${INPUT_CLS}`}
              />
            </label>
          </div>
          <button
            type="submit"
            className="min-h-[42px] px-4 rounded-lg bg-[#FCD116] hover:bg-amber-400 text-stone-950 font-bold text-xs cursor-pointer"
          >
            Enregistrer les paramètres
          </button>
        </form>
      )}
    </div>
  );
};

// ============================================================================
// 2. Veille — Surveillance d'infrastructures critiques & incidents
// ============================================================================

export const BdiWatchView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const canEdit = actor.role === "operator" || actor.role === "commander";
  const canReportIncident = canEdit || actor.role === "analyst";

  const [infraName, setInfraName] = useState("");
  const [infraCategory, setInfraCategory] = useState<BdiInfrastructure["category"]>("energie");
  const [infraRegionId, setInfraRegionId] = useState(() => getDefaultRegionId(data));
  const [infraStatus, setInfraStatus] = useState<BdiInfrastructureStatus>("NOMINAL");
  const [infraNotes, setInfraNotes] = useState("");

  const [incTitle, setIncTitle] = useState("");
  const [incRegionId, setIncRegionId] = useState(() => getDefaultRegionId(data));
  const [incSeverity, setIncSeverity] = useState<"FAIBLE" | "MOYENNE" | "HAUTE" | "CRITIQUE">("MOYENNE");
  const [incInfraId, setIncInfraId] = useState("");
  const [incDesc, setIncDesc] = useState("");

  const handleCreateInfra = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/watch/infrastructures", {
        method: "POST",
        headers,
        body: JSON.stringify({
          compartment,
          name: infraName,
          category: infraCategory,
          regionId: infraRegionId,
          status: infraStatus,
          notes: infraNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur création infrastructure.");
        return;
      }
      setInfraName("");
      setInfraNotes("");
      await onRefresh();
      onSuccess(`Infrastructure enregistrée dans le module Veille (${COMPARTMENT_LABEL[compartment]}).`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleUpdateInfraStatus = async (id: string, status: BdiInfrastructureStatus) => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/watch/infrastructures/${id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ compartment, status }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Impossible de modifier le statut.");
        return;
      }
      await onRefresh();
      onSuccess(`Statut mis à jour : ${INFRA_STATUS_LABEL[status]}.`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleDeleteInfra = async (id: string) => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/watch/infrastructures/${id}?compartment=${compartment}`, {
        method: "DELETE",
        headers,
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Suppression refusée.");
        return;
      }
      await onRefresh();
      onSuccess("Infrastructure supprimée.");
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/watch/incidents", {
        method: "POST",
        headers,
        body: JSON.stringify({
          compartment,
          title: incTitle,
          regionId: incRegionId,
          severity: incSeverity,
          infrastructureId: incInfraId || undefined,
          description: incDesc,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur enregistrement incident.");
        return;
      }
      setIncTitle("");
      setIncDesc("");
      await onRefresh();
      onSuccess(`Signalement d'incident enregistré (${COMPARTMENT_LABEL[compartment]}).`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleIncidentStatus = async (id: string, status: "VERIFIED" | "IN_PROGRESS" | "CLOSED") => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/watch/incidents/${id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ compartment, status }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Mise à jour refusée.");
        return;
      }
      await onRefresh();
      onSuccess(`Incident passé au statut « ${INCIDENT_STATUS_FR[status] || status} ».`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {canEdit && (
          <form onSubmit={handleCreateInfra} className={`${CARD_CLS} p-4 space-y-3`}>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#009E49]" />
              Enregistrer une infrastructure critique
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={infraName}
                onChange={(e) => setInfraName(e.target.value)}
                placeholder="Ex. : Poste électrique Zagtouli, CHU Yalgado"
                className={INPUT_CLS}
              />
              <select
                value={infraCategory}
                onChange={(e) => setInfraCategory(e.target.value as any)}
                className={SELECT_CLS}
              >
                <option value="energie">Énergie</option>
                <option value="eau">Eau & Barrages</option>
                <option value="sante">Santé / Hôpitaux</option>
                <option value="telecom">Télécoms / Données</option>
                <option value="transport">Transports / Ponts</option>
                <option value="administration">Administration</option>
                <option value="autre">Autre</option>
              </select>
              <select
                value={infraRegionId}
                onChange={(e) => setInfraRegionId(e.target.value)}
                className={SELECT_CLS}
              >
                {data.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.capital})
                  </option>
                ))}
              </select>
              <select
                value={infraStatus}
                onChange={(e) => setInfraStatus(e.target.value as BdiInfrastructureStatus)}
                className={SELECT_CLS}
              >
                <option value="NOMINAL">Opérationnel</option>
                <option value="DEGRADED">Dégradé</option>
                <option value="INCIDENT">Incident</option>
                <option value="MAINTENANCE">Maintenance</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={infraNotes}
              onChange={(e) => setInfraNotes(e.target.value)}
              placeholder="Observations techniques ou contact astreinte..."
              className={TEXTAREA_CLS}
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-lg bg-[#009E49] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-[#00853e]"
            >
              <Plus className="w-4 h-4" /> Ajouter l'infrastructure
            </button>
          </form>
        )}

        {canReportIncident && (
          <form onSubmit={handleCreateIncident} className={`${CARD_CLS} p-4 space-y-3`}>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#FCD116]" />
              Signaler un incident / risque terrain
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                required
                value={incTitle}
                onChange={(e) => setIncTitle(e.target.value)}
                placeholder="Titre du signalement"
                className={INPUT_CLS}
              />
              <select
                value={incSeverity}
                onChange={(e) => setIncSeverity(e.target.value as any)}
                className={SELECT_CLS}
              >
                <option value="FAIBLE">Gravité : Faible</option>
                <option value="MOYENNE">Gravité : Moyenne</option>
                <option value="HAUTE">Gravité : Haute</option>
                <option value="CRITIQUE">Gravité : Critique</option>
              </select>
              <select
                value={incRegionId}
                onChange={(e) => setIncRegionId(e.target.value)}
                className={SELECT_CLS}
              >
                {data.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.capital})
                  </option>
                ))}
              </select>
              <select
                value={incInfraId}
                onChange={(e) => setIncInfraId(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="">Infrastructure associée (optionnel)</option>
                {data.infrastructures.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({i.regionName})
                  </option>
                ))}
              </select>
            </div>
            <textarea
              required
              rows={2}
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              placeholder="Description factuelle constatée sur le terrain..."
              className={TEXTAREA_CLS}
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 rounded-lg bg-[#FCD116] text-stone-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-amber-400"
            >
              <Plus className="w-4 h-4" /> Enregistrer l'incident
            </button>
          </form>
        )}
      </div>

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-800">
          <h3 className="text-sm font-bold text-white">
            Registre des infrastructures ({data.infrastructures.length})
          </h3>
        </div>
        {data.infrastructures.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-400">
            Aucune infrastructure enregistrée pour {COMPARTMENT_LABEL[compartment]}.
          </div>
        ) : (
          <div className="divide-y divide-stone-900">
            {data.infrastructures.map((inf) => (
              <div key={inf.id} className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">{inf.name}</span>
                    <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${INFRA_STATUS_STYLE[inf.status]}`}>
                      {INFRA_STATUS_LABEL[inf.status]}
                    </span>
                  </div>
                  <div className="text-stone-400">
                    {inf.regionName} ({inf.province}) · Catégorie :{" "}
                    {INFRA_CATEGORY_LABEL[inf.category] || inf.category} · MAJ :{" "}
                    {new Date(inf.updatedAt).toLocaleString("fr-FR")} par {inf.updatedBy}
                  </div>
                  {inf.notes && <div className="text-stone-300">{inf.notes}</div>}
                </div>
                {canEdit && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      value={inf.status}
                      onChange={(e) => handleUpdateInfraStatus(inf.id, e.target.value as BdiInfrastructureStatus)}
                      aria-label={`Changer le statut de ${inf.name}`}
                      className="min-h-[34px] rounded-lg border border-stone-700 bg-stone-900 px-2 text-xs text-white"
                    >
                      <option value="NOMINAL">Opérationnel</option>
                      <option value="DEGRADED">Dégradé</option>
                      <option value="INCIDENT">Incident</option>
                      <option value="MAINTENANCE">Maintenance</option>
                    </select>
                    {actor.role === "commander" && (
                      <button
                        type="button"
                        onClick={() => handleDeleteInfra(inf.id)}
                        title="Supprimer l'infrastructure"
                        className="min-w-[34px] min-h-[34px] rounded-lg border border-red-800 bg-red-950/40 text-red-300 flex items-center justify-center cursor-pointer hover:bg-red-950"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-800">
          <h3 className="text-sm font-bold text-white">
            Incidents & Risques signalés ({data.watchIncidents.length})
          </h3>
        </div>
        {data.watchIncidents.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-400">
            Aucun incident signalé pour {COMPARTMENT_LABEL[compartment]}.
          </div>
        ) : (
          <div className="divide-y divide-stone-900">
            {data.watchIncidents.map((inc) => (
              <div key={inc.id} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-bold text-white">
                    {inc.title}{" "}
                    <span className="font-mono text-[11px] text-[#FCD116]">
                      [{inc.severity} · {INCIDENT_STATUS_FR[inc.status] || inc.status}]
                    </span>
                  </div>
                  <div className="text-stone-300">{inc.description}</div>
                  <div className="text-[11px] text-stone-400">
                    {inc.regionName} {inc.infrastructureName ? `· ${inc.infrastructureName}` : ""} · Par{" "}
                    {inc.reportedBy}
                  </div>
                </div>
                {canEdit && inc.status !== "CLOSED" && (
                  <div className="flex flex-wrap gap-1.5">
                    {inc.status === "OPEN" && (
                      <button
                        type="button"
                        onClick={() => handleIncidentStatus(inc.id, "VERIFIED")}
                        className="min-h-[34px] px-2.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-semibold cursor-pointer"
                      >
                        Vérifier
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleIncidentStatus(inc.id, "CLOSED")}
                      className={BTN_SECONDARY_CLS}
                    >
                      Clôturer
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 3. Carte & Satellite — Observations géospatiales, Météo Open-Meteo & Rapports SIG
// ============================================================================

export const BdiSatView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const [selectedRegionId, setSelectedRegionId] = useState(() => getDefaultRegionId(data));
  const [weather, setWeather] = useState<BdiWeatherObservation | null>(null);
  const [loadingWeather, setLoadingWeather] = useState(false);

  const [reportTitle, setReportTitle] = useState("");
  const [obsType, setObsType] = useState<
    "occupation_sols" | "inondation" | "feu" | "degradation" | "cartographie"
  >("cartographie");
  const [sourceType, setSourceType] = useState<
    "open_meteo" | "copernicus_manual" | "terrain_geo" | "other_public"
  >("terrain_geo");
  const [areaKm2, setAreaKm2] = useState("");
  const [summary, setSummary] = useState("");

  const fetchRealWeather = async (regionId: string) => {
    setLoadingWeather(true);
    try {
      const headers = await getHeaders();
      const res = await fetch(
        `/api/bdi/sat/weather?compartment=${compartment}&regionId=${encodeURIComponent(regionId)}`,
        { headers }
      );
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Impossible de récupérer les données Open-Meteo.");
        return;
      }
      setWeather(json.observation);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau Open-Meteo.");
    } finally {
      setLoadingWeather(false);
    }
  };

  useEffect(() => {
    void fetchRealWeather(selectedRegionId);
  }, [selectedRegionId]);

  const handleCreateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/sat/reports", {
        method: "POST",
        headers,
        body: JSON.stringify({
          compartment,
          title: reportTitle,
          regionId: selectedRegionId,
          observationType: obsType,
          sourceType,
          areaKm2: areaKm2 ? Number(areaKm2) : undefined,
          summary,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur enregistrement rapport géospatial.");
        return;
      }
      setReportTitle("");
      setAreaKm2("");
      setSummary("");
      await onRefresh();
      onSuccess(`Rapport géospatial enregistré (${COMPARTMENT_LABEL[compartment]}).`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const canCreate = actor.role === "analyst" || actor.role === "operator" || actor.role === "commander";

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-800/70 bg-amber-950/35 px-4 py-3 text-xs text-amber-100">
        <strong className="text-[#FCD116]">Transparence Carte & Satellite :</strong> {data.limitations.satelliteFeed}
      </div>

      <BurkinaFasoMap
        regions={data.regions}
        infrastructures={data.infrastructures}
        alerts={data.alerts}
        selectedRegionId={selectedRegionId}
        onSelectRegion={setSelectedRegionId}
      />

      <div className={`${CARD_CLS} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Satellite className="w-4 h-4 text-sky-400" />
              Observation météo réelle en direct (Open-Meteo)
            </h3>
            <p className="text-xs text-stone-400">
              {weather ? `${weather.regionName} (${weather.capital}) · Source : ${weather.source}` : "Chargement..."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => fetchRealWeather(selectedRegionId)}
            disabled={loadingWeather}
            className={BTN_SECONDARY_CLS}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingWeather ? "animate-spin" : ""}`} /> Actualiser
          </button>
        </div>

        {weather && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
              <div className="text-stone-400 flex items-center gap-1">
                <Thermometer className="w-3.5 h-3.5 text-red-400" /> Température
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                {weather.temperatureC !== null ? `${weather.temperatureC} °C` : "N/D"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
              <div className="text-stone-400 flex items-center gap-1">
                <CloudRain className="w-3.5 h-3.5 text-sky-400" /> Précipitations du jour
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                {weather.dailyPrecipitationSumMm !== null ? `${weather.dailyPrecipitationSumMm} mm` : "N/D"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
              <div className="text-stone-400 flex items-center gap-1">
                <Wind className="w-3.5 h-3.5 text-emerald-400" /> Vent
              </div>
              <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                {weather.windSpeedKmh !== null ? `${weather.windSpeedKmh} km/h` : "N/D"}
              </div>
            </div>
            <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
              <div className="text-stone-400">Humidité relative</div>
              <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                {weather.humidityPercent !== null ? `${weather.humidityPercent} %` : "N/D"}
              </div>
            </div>
          </div>
        )}
      </div>

      {canCreate && (
        <form onSubmit={handleCreateReport} className={`${CARD_CLS} p-4 space-y-3`}>
          <h3 className="text-sm font-bold text-white">
            Consigner une observation environnementale / géospatiale
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              placeholder="Intitulé de l'observation"
              className={INPUT_CLS}
            />
            <select value={obsType} onChange={(e) => setObsType(e.target.value as any)} className={SELECT_CLS}>
              <option value="cartographie">Cartographie / SIG</option>
              <option value="inondation">Risque inondation / crue</option>
              <option value="feu">Feux de brousse</option>
              <option value="degradation">Dégradation des sols</option>
              <option value="occupation_sols">Occupation des sols</option>
            </select>
            <select value={sourceType} onChange={(e) => setSourceType(e.target.value as any)} className={SELECT_CLS}>
              <option value="terrain_geo">Relevé GPS / terrain</option>
              <option value="open_meteo">Open-Meteo</option>
              <option value="copernicus_manual">Import manuel Copernicus public</option>
              <option value="other_public">Autre source publique vérifiée</option>
            </select>
            <input
              type="number"
              step="0.1"
              min="0"
              value={areaKm2}
              onChange={(e) => setAreaKm2(e.target.value)}
              placeholder="Surface estimée (km², optionnel)"
              className={INPUT_CLS}
            />
          </div>
          <textarea
            required
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Synthèse factuelle et coordonnées relevées..."
            className={TEXTAREA_CLS}
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-lg bg-[#009E49] text-white font-bold text-xs cursor-pointer hover:bg-[#00853e]"
          >
            Enregistrer l'observation SIG
          </button>
        </form>
      )}

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-800">
          <h3 className="text-sm font-bold text-white">
            Observations géospatiales ({data.satReports.length})
          </h3>
        </div>
        {data.satReports.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-400">
            Aucun rapport géospatial enregistré pour {COMPARTMENT_LABEL[compartment]}.
          </div>
        ) : (
          <div className="divide-y divide-stone-900">
            {data.satReports.map((rep) => (
              <div key={rep.id} className="p-3.5 text-xs space-y-1">
                <div className="font-bold text-white">
                  {rep.title} ·{" "}
                  <span className="font-mono font-normal text-stone-400">
                    {rep.regionName} ({rep.coordinatesSummary})
                  </span>
                </div>
                <div className="text-stone-300">{rep.summary}</div>
                <div className="text-[11px] text-stone-400">
                  Type : {OBS_TYPE_FR[rep.observationType] || rep.observationType} · Source :{" "}
                  {SOURCE_TYPE_FR[rep.sourceType] || rep.sourceType}
                  {typeof rep.areaKm2 === "number" ? ` · Surface : ${rep.areaKm2} km²` : ""} · Par {rep.createdBy}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 4. Sécurité & Intégrité — Télémétrie serveur, Chaîne SHA-256 & Sauvegardes isolées
// ============================================================================

export const BdiShieldView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const [telemetry, setTelemetry] = useState<BdiShieldTelemetry | null>(null);
  const [backups, setBackups] = useState<BdiBackupRecord[]>([]);
  const [verifyMsg, setVerifyMsg] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  const loadShield = async () => {
    setLoading(true);
    try {
      const headers = await getHeaders();
      const [telRes, bkpRes] = await Promise.all([
        fetch(`/api/bdi/shield/telemetry?compartment=${compartment}`, { headers }),
        actor.role === "commander" || actor.role === "auditor"
          ? fetch(`/api/bdi/shield/backups?compartment=${compartment}`, { headers })
          : Promise.resolve(null),
      ]);
      const telJson = await telRes.json();
      if (telRes.ok && telJson.success) {
        setTelemetry(telJson.telemetry);
      } else {
        onError(telJson.error || "Erreur lors du chargement de la télémétrie.");
      }
      if (bkpRes) {
        const bkpJson = await bkpRes.json();
        if (bkpRes.ok && bkpJson.success) {
          const list: BdiBackupRecord[] = Array.isArray(bkpJson.backups) ? bkpJson.backups : [];
          setBackups(list.filter((b) => b.compartmentScope === compartment));
        } else {
          setBackups([]);
        }
      }
    } catch (err: any) {
      onError(err?.message || "Erreur réseau Sécurité & Intégrité.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Réinitialiser strictement l'état lors du changement d'espace Civil / Militaire
    setBackups([]);
    setVerifyMsg({});
    setTelemetry(null);
    void loadShield();
  }, [compartment]);

  const handleCreateBackup = async () => {
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/shield/backups", {
        method: "POST",
        headers,
        body: JSON.stringify({ compartmentScope: compartment }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Échec sauvegarde.");
        return;
      }
      await loadShield();
      await onRefresh();
      onSuccess(
        `Sauvegarde créée pour ${COMPARTMENT_LABEL[compartment]} (${json.backup.filename}) — SHA-256 vérifié.`
      );
    } catch (err: any) {
      onError(err?.message || "Erreur réseau sauvegarde.");
    }
  };

  const handleVerifyBackup = async (id: string) => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/shield/backups/${id}/verify`, { headers });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Échec vérification.");
        return;
      }
      setVerifyMsg((prev) => ({
        ...prev,
        [id]: json.valid
          ? `Intégrité SHA-256 confirmée (${json.actualSha256.slice(0, 14)}…)`
          : `ALERTE INTÉGRITÉ : ${json.reason || "empreinte modifiée"}`,
      }));
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleDownloadBackup = async (b: BdiBackupRecord) => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/shield/backups/${b.id}/download`, { headers });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        onError(json.error || "Téléchargement refusé.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = b.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      onError(err?.message || "Erreur téléchargement.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 px-4 py-3 text-xs text-stone-200">
        <strong className="text-[#FCD116]">Périmètre réel — Sécurité & Intégrité :</strong>{" "}
        {data.limitations.telemetryHardware}
      </div>

      <div className={`${CARD_CLS} p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#009E49]" />
            Télémétrie serveur réelle & Contrôles cryptographiques ({COMPARTMENT_LABEL[compartment]})
          </h3>
          <button type="button" onClick={loadShield} disabled={loading} className={BTN_SECONDARY_CLS}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Actualiser
          </button>
        </div>

        {telemetry && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
                <div className="text-stone-400">Disponibilité serveur ({telemetry.nodeVersion})</div>
                <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                  {telemetry.uptimeSeconds} s
                </div>
              </div>
              <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
                <div className="text-stone-400">Mémoire serveur (RSS / Tas)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                  {telemetry.memoryRssMb} / {telemetry.heapUsedMb} Mo
                </div>
              </div>
              <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
                <div className="text-stone-400">Accès refusés (403 / RBAC)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-white mt-0.5">
                  {telemetry.deniedRequestsCount}
                </div>
              </div>
              <div className="p-3 rounded-lg border border-stone-800 bg-stone-900">
                <div className="text-stone-400">Chaîne SHA-256 ({COMPARTMENT_WORD[compartment]})</div>
                <div
                  className={`text-sm font-bold mt-1 ${
                    telemetry.auditIntegrity.valid ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {telemetry.auditIntegrity.valid
                    ? `Intègre (${telemetry.auditIntegrity.checkedCount})`
                    : `Rupture #${telemetry.auditIntegrity.brokenAtSeq}`}
                </div>
              </div>
            </div>

            <div className="divide-y divide-stone-900 border-t border-stone-800 pt-2">
              {telemetry.securityChecks.map((chk) => (
                <div key={chk.id} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-semibold text-white">{chk.label}</div>
                    <div className="text-stone-400">{chk.detail}</div>
                  </div>
                  <span
                    className={`font-mono font-bold text-[11px] uppercase ${
                      chk.status === "ok" ? "text-emerald-400" : "text-amber-400"
                    }`}
                  >
                    {chk.status === "ok" ? "CONFORME" : "ATTENTION"}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {(actor.role === "commander" || actor.role === "auditor") && (
        <div className={`${CARD_CLS} overflow-hidden`}>
          <div className="px-4 py-3 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">
                Sauvegardes vérifiables — {COMPARTMENT_LABEL[compartment]} (SHA-256)
              </h3>
              <p className="text-xs text-stone-400">
                Archives JSON isolées strictement par espace dans le stockage serveur local chiffré (Supabase non raccordé).
              </p>
            </div>
            {actor.role === "commander" && (
              <button
                type="button"
                onClick={handleCreateBackup}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#009E49] text-white font-bold text-xs cursor-pointer hover:bg-[#00853e]"
              >
                Créer une sauvegarde ({COMPARTMENT_WORD[compartment]})
              </button>
            )}
          </div>

          {backups.length === 0 ? (
            <div className="p-6 text-center text-xs text-stone-400">
              Aucune sauvegarde enregistrée pour cet espace ({COMPARTMENT_LABEL[compartment]}).
            </div>
          ) : (
            <div className="divide-y divide-stone-900">
              {backups.map((b) => (
                <div key={b.id} className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-white">{b.filename}</div>
                    <div className="text-stone-400">
                      Périmètre :{" "}
                      {b.compartmentScope === "all"
                        ? "tous espaces"
                        : COMPARTMENT_WORD[b.compartmentScope] || b.compartmentScope}{" "}
                      · {b.sizeBytes} octets · SHA-256 : {b.sha256.slice(0, 18)}…
                    </div>
                    {verifyMsg[b.id] && (
                      <div
                        className={`text-[11px] font-semibold mt-0.5 ${
                          verifyMsg[b.id].startsWith("ALERTE") ? "text-red-400" : "text-emerald-400"
                        }`}
                      >
                        {verifyMsg[b.id]}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" onClick={() => handleVerifyBackup(b.id)} className={BTN_SECONDARY_CLS}>
                      Vérifier SHA-256
                    </button>
                    {actor.role === "commander" && (
                      <button
                        type="button"
                        onClick={() => handleDownloadBackup(b)}
                        className="min-h-[38px] px-3 rounded-lg bg-[#FCD116] hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" /> Télécharger
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// 5. Alertes & Incidents — Registre interne, validation humaine & file hors-ligne
// ============================================================================

interface OfflinePendingAlert {
  localId: string;
  compartment: BdiCompartment;
  title: string;
  message: string;
  regionId: string;
  category: BdiAlertItem["category"];
  priority: BdiAlertItem["priority"];
  instructions: string;
  geoConsentBasis: BdiAlertItem["geoConsentBasis"];
  createdAt: string;
}

export const BdiAlertView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const canCreate = actor.role === "operator" || actor.role === "commander";
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [regionId, setRegionId] = useState(() => getDefaultRegionId(data));
  const [category, setCategory] = useState<BdiAlertItem["category"]>("securite_civile");
  const [priority, setPriority] = useState<BdiAlertItem["priority"]>("VIGILANCE");
  const [instructions, setInstructions] = useState("");
  const [geoConsentBasis, setGeoConsentBasis] = useState<BdiAlertItem["geoConsentBasis"]>("legal_mandate");
  const [offlineQueue, setOfflineQueue] = useState<OfflinePendingAlert[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const handleSubmitAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      compartment,
      title,
      message,
      regionId,
      category,
      priority,
      instructions,
      geoConsentBasis,
    };

    if (!isOnline) {
      setOfflineQueue((prev) => [
        { localId: `off_${Date.now()}`, ...payload, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      setTitle("");
      setMessage("");
      setInstructions("");
      onSuccess("Connexion absente : alerte placée en file d'attente locale hors-ligne pour synchronisation ultérieure.");
      return;
    }

    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/alert/items", {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur création alerte.");
        return;
      }
      setTitle("");
      setMessage("");
      setInstructions("");
      await onRefresh();
      onSuccess(`Alerte enregistrée (${COMPARTMENT_LABEL[compartment]}) — en attente de validation humaine.`);
    } catch {
      setOfflineQueue((prev) => [
        { localId: `off_${Date.now()}`, ...payload, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      onError("Serveur injoignable : alerte conservée dans la file d'attente de reprise.");
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (offlineQueue.length === 0) return;
    try {
      const headers = await getHeaders();
      let sent = 0;
      const remaining: OfflinePendingAlert[] = [];
      for (const item of offlineQueue) {
        const res = await fetch("/api/bdi/alert/items", {
          method: "POST",
          headers,
          body: JSON.stringify(item),
        });
        if (res.ok) {
          sent++;
        } else {
          remaining.push(item);
        }
      }
      setOfflineQueue(remaining);
      await onRefresh();
      onSuccess(`${sent} alerte(s) hors-ligne synchronisée(s) vers le serveur.`);
    } catch (err: any) {
      onError(err?.message || "Échec synchronisation file hors-ligne.");
    }
  };

  const handleUpdateAlertStatus = async (id: string, verificationStatus: BdiAlertItem["verificationStatus"]) => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/alert/items/${id}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ compartment, verificationStatus }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Changement de statut refusé.");
        return;
      }
      await onRefresh();
      onSuccess(`Alerte passée au statut « ${ALERT_STATUS_FR[verificationStatus] || verificationStatus} ».`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleImportVeenem = async () => {
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/alert/import-veenem", {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Import Veenem impossible.");
        return;
      }
      await onRefresh();
      onSuccess(json.message);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-800/70 bg-amber-950/35 px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong className="text-[#FCD116]">Passerelles télécoms & Vérification :</strong>{" "}
          {data.limitations.smsUssdGateway}
        </div>
        {compartment === "civil" && canCreate && (
          <button
            type="button"
            onClick={handleImportVeenem}
            className="min-h-[36px] px-3 rounded-lg bg-[#FCD116] text-stone-950 font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Importer les alertes Veenem vérifiées
          </button>
        )}
      </div>

      {offlineQueue.length > 0 && (
        <div className="rounded-xl border border-red-800 bg-red-950/50 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-red-200 font-semibold">
            <WifiOff className="w-4 h-4" />
            {offlineQueue.length} alerte(s) en attente de synchronisation ({isOnline ? "Réseau revenu" : "Hors-ligne"})
          </div>
          <button
            type="button"
            onClick={handleSyncOfflineQueue}
            className="min-h-[34px] px-3 rounded-lg bg-red-700 hover:bg-red-600 text-white font-bold cursor-pointer"
          >
            Synchroniser maintenant
          </button>
        </div>
      )}

      {canCreate && (
        <form onSubmit={handleSubmitAlert} className={`${CARD_CLS} p-4 space-y-3`}>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400" />
            Émettre une alerte structurée (validation humaine avant diffusion)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre court de l'alerte"
              className={INPUT_CLS}
            />
            <select value={regionId} onChange={(e) => setRegionId(e.target.value)} className={SELECT_CLS}>
              {data.regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.capital})
                </option>
              ))}
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value as any)} className={SELECT_CLS}>
              <option value="securite_civile">Protection civile</option>
              <option value="catastrophe">Catastrophe naturelle</option>
              <option value="infrastructure">Infrastructure critique</option>
              <option value="cyber">Alerte cyber</option>
              <option value="environnement">Environnement</option>
            </select>
            <select value={priority} onChange={(e) => setPriority(e.target.value as any)} className={SELECT_CLS}>
              <option value="INFO">Niveau : Information</option>
              <option value="VIGILANCE">Niveau : Vigilance</option>
              <option value="URGENT">Niveau : Urgent</option>
              <option value="CRITIQUE">Niveau : Critique</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Faits vérifiés et périmètre géographique..."
            className={TEXTAREA_CLS}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Consignes de protection civile / mesures recommandées"
              className={INPUT_CLS}
            />
            <select
              value={geoConsentBasis}
              onChange={(e) => setGeoConsentBasis(e.target.value as any)}
              className={SELECT_CLS}
            >
              <option value="legal_mandate">Base légale : Mandat de protection civile</option>
              <option value="explicit_consent">Base légale : Consentement explicite du déclarant</option>
              <option value="none">Aucune géolocalisation nominative</option>
            </select>
          </div>
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-lg bg-[#EF2B2D] text-white font-bold text-xs cursor-pointer hover:bg-red-700"
          >
            Enregistrer l'alerte
          </button>
        </form>
      )}

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-800">
          <h3 className="text-sm font-bold text-white">Alertes enregistrées ({data.alerts.length})</h3>
        </div>
        {data.alerts.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-400">
            Aucune alerte enregistrée pour {COMPARTMENT_LABEL[compartment]}.
          </div>
        ) : (
          <div className="divide-y divide-stone-900">
            {data.alerts.map((al) => (
              <div key={al.id} className="p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">{al.title}</span>
                    <span className="font-mono text-[11px] font-bold text-red-400">{al.priority}</span>
                    <span className="font-mono text-[11px] text-stone-400">
                      · {ALERT_STATUS_FR[al.verificationStatus] || al.verificationStatus}
                    </span>
                  </div>
                  <div className="text-stone-300">{al.message}</div>
                  {al.instructions && (
                    <div className="text-emerald-300 font-medium">Consignes : {al.instructions}</div>
                  )}
                  <div className="text-[11px] text-stone-400">
                    {al.regionName} · {ALERT_CATEGORY_FR[al.category] || al.category} · Base géo :{" "}
                    {GEO_BASIS_FR[al.geoConsentBasis] || al.geoConsentBasis} · Par {al.createdBy}
                    {al.verifiedBy ? ` · Validée par ${al.verifiedBy}` : ""}
                  </div>
                </div>

                {actor.role === "commander" && (
                  <div className="flex flex-wrap gap-1.5">
                    {al.verificationStatus === "UNVERIFIED" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateAlertStatus(al.id, "VERIFIED")}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[#009E49] text-white font-semibold cursor-pointer"
                      >
                        Valider
                      </button>
                    )}
                    {al.verificationStatus === "VERIFIED" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateAlertStatus(al.id, "DISPATCHED")}
                        className="min-h-[34px] px-2.5 rounded-lg bg-sky-700 hover:bg-sky-600 text-white font-semibold cursor-pointer"
                      >
                        Diffuser (Portail BDI)
                      </button>
                    )}
                    {al.verificationStatus !== "RESOLVED" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateAlertStatus(al.id, "RESOLVED")}
                        className={BTN_SECONDARY_CLS}
                      >
                        Résoudre
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 6. Analyse IA — Routeur Veenem + Garde-fou éthique & validation humaine
// ============================================================================

export const BdiIntelligenceView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const canAnalyze = actor.role === "analyst" || actor.role === "operator" || actor.role === "commander";
  const [taskType, setTaskType] = useState<
    "synthese" | "traduction" | "classification" | "verification_sources" | "incoherences"
  >("synthese");
  const [title, setTitle] = useState("");
  const [targetLanguage, setTargetLanguage] = useState("Mooré");
  const [inputText, setInputText] = useState("");
  const [running, setRunning] = useState(false);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setRunning(true);
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/intelligence/analyze", {
        method: "POST",
        headers,
        body: JSON.stringify({
          compartment,
          taskType,
          title: title.trim() || `Analyse ${TASK_TYPE_FR[taskType] || taskType}`,
          targetLanguage,
          inputText,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Moteur IA indisponible.");
        return;
      }
      setTitle("");
      setInputText("");
      await onRefresh();
      onSuccess(`Analyse générée par ${json.report.providerUsed} (en attente de validation humaine).`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau Analyse IA.");
    } finally {
      setRunning(false);
    }
  };

  const handleValidate = async (id: string) => {
    try {
      const headers = await getHeaders();
      const res = await fetch(`/api/bdi/intelligence/${id}/validate`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ compartment }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur validation.");
        return;
      }
      await onRefresh();
      onSuccess("Analyse validée humainement et archivée.");
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 px-4 py-3 text-xs text-stone-200">
        <strong className="text-[#FCD116]">Garde-fou éthique Analyse IA :</strong> Outil d'aide à la décision
        exclusivement humain (synthèse, traduction, contrôle de cohérence, vérification de sources). Aucune décision
        militaire autonome, ciblage ou action coercitive n'est autorisé.
      </div>

      {canAnalyze && (
        <form onSubmit={handleAnalyze} className={`${CARD_CLS} p-4 space-y-3`}>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BrainCircuit className="w-4 h-4 text-[#009E49]" />
            Lancer une analyse IA réelle (Routeur Veenem)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select value={taskType} onChange={(e) => setTaskType(e.target.value as any)} className={SELECT_CLS}>
              <option value="synthese">Synthèse de document / rapport</option>
              <option value="traduction">Traduction multilingue (Mooré, Dioula, Fulfuldé…)</option>
              <option value="classification">Classification de rapport</option>
              <option value="verification_sources">Vérification d'assertions & sources</option>
              <option value="incoherences">Détection d'incohérences</option>
            </select>

            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Titre du dossier (optionnel)"
              className={INPUT_CLS}
            />

            {taskType === "traduction" && (
              <select
                value={targetLanguage}
                onChange={(e) => setTargetLanguage(e.target.value)}
                className={SELECT_CLS}
              >
                <option value="Mooré">Cible : Mooré</option>
                <option value="Dioula">Cible : Dioula</option>
                <option value="Fulfuldé">Cible : Fulfuldé</option>
                <option value="Baoulé">Cible : Baoulé</option>
                <option value="Français">Cible : Français</option>
                <option value="Anglais">Cible : Anglais</option>
                <option value="Arabe">Cible : Arabe</option>
              </select>
            )}
          </div>

          <textarea
            required
            rows={4}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Collez ici le rapport terrain, communiqué ou texte à analyser/traduire..."
            className={TEXTAREA_CLS}
          />

          <button
            type="submit"
            disabled={running}
            className="min-h-[40px] px-4 rounded-lg bg-[#009E49] text-white font-bold text-xs disabled:opacity-50 cursor-pointer hover:bg-[#00853e]"
          >
            {running ? "Traitement par le routeur IA Veenem..." : "Analyser avec Veenem IA"}
          </button>
        </form>
      )}

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-800">
          <h3 className="text-sm font-bold text-white">
            Analyses générées ({data.intelligenceReports.length})
          </h3>
        </div>
        {data.intelligenceReports.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-400">
            Aucune analyse archivée pour {COMPARTMENT_LABEL[compartment]}.
          </div>
        ) : (
          <div className="divide-y divide-stone-900">
            {data.intelligenceReports.map((rep) => (
              <div key={rep.id} className="p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-white">{rep.title}</span>{" "}
                    <span className="font-mono text-[11px] text-stone-400">
                      [{TASK_TYPE_FR[rep.taskType] || rep.taskType} · {rep.providerUsed}]
                    </span>
                  </div>
                  {rep.humanValidated ? (
                    <span className="text-emerald-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Validé par {rep.validatedBy}
                    </span>
                  ) : (
                    canAnalyze && (
                      <button
                        type="button"
                        onClick={() => handleValidate(rep.id)}
                        className="min-h-[32px] px-2.5 rounded-lg bg-[#FCD116] text-stone-950 font-bold cursor-pointer"
                      >
                        Valider humainement
                      </button>
                    )
                  )}
                </div>
                <div className="whitespace-pre-wrap rounded-lg border border-stone-800 bg-stone-900 p-3 text-stone-200 leading-relaxed">
                  {rep.output}
                </div>
                <div className="text-[11px] text-stone-400">
                  Créé par {rep.createdBy} · {new Date(rep.createdAt).toLocaleString("fr-FR")}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 7. Liaison chiffrée — Canaux chiffrés AES-256-GCM & Transfert inter-espaces audité
// ============================================================================

export const BdiConnectView: React.FC<BdiModuleCommonProps> = ({
  actor,
  compartment,
  data,
  getHeaders,
  onRefresh,
  onError,
  onSuccess,
}) => {
  const canSend = actor.role === "analyst" || actor.role === "operator" || actor.role === "commander";
  const canTransfer =
    actor.role === "commander" &&
    actor.compartments.includes("civil") &&
    actor.compartments.includes("military");

  const [channel, setChannel] = useState(
    compartment === "military" ? "commandement-militaire" : "coordination-civile"
  );
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [priority, setPriority] = useState<"NORMALE" | "PRIORITAIRE" | "URGENTE">("NORMALE");

  useEffect(() => {
    setChannel(compartment === "military" ? "commandement-militaire" : "coordination-civile");
  }, [compartment]);

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/connect/messages", {
        method: "POST",
        headers,
        body: JSON.stringify({ compartment, channel, subject, body, priority }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Erreur envoi message chiffré.");
        return;
      }
      setSubject("");
      setBody("");
      await onRefresh();
      onSuccess(`Message chiffré (AES-256-GCM) transmis sur le canal (${COMPARTMENT_LABEL[compartment]}).`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau.");
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      const headers = await getHeaders();
      await fetch(`/api/bdi/connect/messages/${id}/read`, {
        method: "POST",
        headers,
        body: JSON.stringify({ compartment }),
      });
      await onRefresh();
    } catch {
      // Ignore silent read-receipt error
    }
  };

  const handleTransferOtherCompartment = async (msgId: string) => {
    const target: BdiCompartment = compartment === "civil" ? "military" : "civil";
    try {
      const headers = await getHeaders();
      const res = await fetch("/api/bdi/connect/transfer", {
        method: "POST",
        headers,
        body: JSON.stringify({
          sourceCompartment: compartment,
          targetCompartment: target,
          messageId: msgId,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        onError(json.error || "Transfert inter-espaces refusé.");
        return;
      }
      await onRefresh();
      onSuccess(`Message transféré manuellement et audité vers ${COMPARTMENT_LABEL[target]}.`);
    } catch (err: any) {
      onError(err?.message || "Erreur réseau transfert.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-stone-800 bg-stone-900/70 px-4 py-3 text-xs text-stone-200 flex items-center gap-2">
        <Lock className="w-4 h-4 text-[#009E49] shrink-0" />
        <span>
          Tous les échanges de <strong className="text-white">Liaison chiffrée</strong> sont chiffrés au repos sur le
          serveur en <strong>AES-256-GCM</strong> et strictement isolés à{" "}
          <strong>{COMPARTMENT_LABEL[compartment]}</strong>.
        </span>
      </div>

      {canSend && (
        <form onSubmit={handleSendMessage} className={`${CARD_CLS} p-4 space-y-3`}>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Network className="w-4 h-4 text-[#009E49]" />
            Nouveau message institutionnel chiffré ({COMPARTMENT_LABEL[compartment]})
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={channel}
              onChange={(e) => setChannel(e.target.value)}
              placeholder="Nom du canal"
              className={INPUT_CLS}
            />
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Objet du message"
              className={INPUT_CLS}
            />
            <select value={priority} onChange={(e) => setPriority(e.target.value as any)} className={SELECT_CLS}>
              <option value="NORMALE">Priorité : Normale</option>
              <option value="PRIORITAIRE">Priorité : Prioritaire</option>
              <option value="URGENTE">Priorité : Urgente</option>
            </select>
          </div>
          <textarea
            required
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Contenu chiffré au repos..."
            className={TEXTAREA_CLS}
          />
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-lg bg-[#009E49] text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer hover:bg-[#00853e]"
          >
            <Send className="w-3.5 h-3.5" /> Chiffrer et envoyer
          </button>
        </form>
      )}

      <div className={`${CARD_CLS} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-800">
          <h3 className="text-sm font-bold text-white">
            Fils de communication ({data.connectMessages.length})
          </h3>
        </div>
        {data.connectMessages.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-400">
            Aucun message enregistré pour {COMPARTMENT_LABEL[compartment]}.
          </div>
        ) : (
          <div className="divide-y divide-stone-900">
            {data.connectMessages.map((msg) => {
              const hasRead = msg.readBy.includes(actor.email);
              return (
                <div key={msg.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-white">{msg.subject}</span>{" "}
                      <span className="font-mono text-[11px] text-stone-400">
                        #{msg.channel} · {msg.priority}
                      </span>
                      {msg.transferredFrom && (
                        <span className="ml-2 text-[11px] text-[#FCD116] font-semibold">
                          (Transféré depuis{" "}
                          {COMPARTMENT_WORD[msg.transferredFrom as BdiCompartment] || msg.transferredFrom})
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {!hasRead && (
                        <button type="button" onClick={() => handleMarkRead(msg.id)} className={BTN_SECONDARY_CLS}>
                          Accuser réception
                        </button>
                      )}
                      {canTransfer && (
                        <button
                          type="button"
                          onClick={() => handleTransferOtherCompartment(msg.id)}
                          className="min-h-[34px] px-2.5 rounded-lg border border-amber-800 bg-amber-950/40 text-amber-200 hover:bg-amber-950 flex items-center gap-1 cursor-pointer"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                          Transférer vers {compartment === "civil" ? "Espace Militaire" : "Espace Civil"}
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="text-stone-200 whitespace-pre-wrap">{msg.body}</div>
                  <div className="text-[11px] text-stone-400">
                    De {msg.senderName} ({msg.senderEmail}) · {new Date(msg.createdAt).toLocaleString("fr-FR")} · Lu par{" "}
                    {msg.readBy.length} membre(s)
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

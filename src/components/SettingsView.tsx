import React, { useState, useEffect } from "react";
import {
  Settings,
  Globe,
  Bell,
  Volume2,
  VolumeX,
  Database,
  Trash2,
  CheckCircle2,
  RefreshCw,
  Share2,
  Smartphone,
  Shield,
  Info,
} from "lucide-react";
import { SupportedLanguage, SUPPORTED_LANGUAGES } from "../i18n";
import { NotificationHelper } from "../utils/notifications";
import { OfflineCache } from "../utils/offlineCache";

interface SettingsViewProps {
  language: SupportedLanguage;
  onLanguageChange: (lang: SupportedLanguage) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  language,
  onLanguageChange,
}) => {
  const [pushStatus, setPushStatus] = useState<string>(() => NotificationHelper.getPermission());
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem("bmt26_alert_sound") !== "false";
  });
  const [cacheClearFeedback, setCacheClearFeedback] = useState<string | null>(null);

  const [pushPrefs, setPushPrefs] = useState<{ [key: string]: boolean }>(() => {
    try {
      const stored = localStorage.getItem("veenem_push_preferences");
      return stored
        ? JSON.parse(stored)
        : {
            important_alerts: true,
            breaking_news: true,
            news: true,
            publications: true,
            calls: true,
            messages: true,
          };
    } catch {
      return {
        important_alerts: true,
        breaking_news: true,
        news: true,
        publications: true,
        calls: true,
        messages: true,
      };
    }
  });

  const handleTogglePref = (key: string) => {
    const updated = { ...pushPrefs, [key]: !pushPrefs[key] };
    setPushPrefs(updated);
    try {
      localStorage.setItem("veenem_push_preferences", JSON.stringify(updated));
    } catch {}
    NotificationHelper.subscribeToPush("user", updated).catch(() => {});
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    localStorage.setItem("bmt26_alert_sound", String(next));
  };

  const handleRequestPush = async () => {
    const granted = await NotificationHelper.requestPermission();
    setPushStatus(NotificationHelper.getPermission());
    if (granted) {
      NotificationHelper.sendNotification(
        "Veenem • Notifications Activées 🇧🇫",
        "Vous recevrez désormais les flashes prioritaires et communiqués officiels de BlocMonde TV 26."
      );
    }
  };

  const handleTestPush = () => {
    if (NotificationHelper.isEnabled()) {
      NotificationHelper.sendNotification(
        "Test de Notification Veenem 🇧🇫",
        "Ce test confirme que les notifications Web Push fonctionnent parfaitement sur votre appareil."
      );
    } else {
      handleRequestPush();
    }
  };

  const handleClearCache = () => {
    try {
      OfflineCache.clearAll();
      setCacheClearFeedback("Mémoire cache locale réinitialisée avec succès !");
      setTimeout(() => setCacheClearFeedback(null), 3000);
    } catch {
      setCacheClearFeedback("Erreur lors de la purge du cache.");
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 sm:p-8 border border-stone-800 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-2 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="space-y-2">
          <span className="text-[10px] font-black uppercase tracking-widest text-[#FCD116] bg-white/10 px-2.5 py-0.5 rounded-full inline-block">
            Configuration Système
          </span>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            Paramètres — Veenem
          </h1>
          <p className="text-xs sm:text-sm text-stone-300 max-w-xl leading-relaxed">
            Personnalisez vos préférences de langue, de notifications, d'alertes sonores et de gestion du stockage hors-ligne.
          </p>
        </div>
      </div>

      {/* Settings Grid */}
      <div className="space-y-4">
        {/* 1. Language Setting */}
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#EF2B2D]" />
            <div>
              <h3 className="font-bold text-sm text-stone-900">Langue de l'interface & de l'IA</h3>
              <p className="text-xs text-stone-500">Choisissez la langue d'affichage et d'échange avec Veenem</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-1">
            {SUPPORTED_LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                onClick={() => onLanguageChange(lang.code)}
                className={`p-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer ${
                  language === lang.code
                    ? "bg-stone-900 text-white border-stone-900 shadow-xs"
                    : "bg-stone-50 text-stone-700 border-stone-200 hover:border-stone-400"
                }`}
              >
                <span>{lang.flag}</span>
                <span>{lang.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 2. Web Push Notifications Setting (Section 6) */}
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#009E49]" />
              <div>
                <h3 className="font-bold text-sm text-stone-900">Notifications & Alertes en Temps Réel</h3>
                <p className="text-xs text-stone-500">Service Worker & Push API conformes pour réception en arrière-plan</p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono">
              <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                pushStatus === "granted" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
              }`}>
                Permission navigateur : {pushStatus === "granted" ? "AUTORISÉE" : pushStatus === "denied" ? "REFUSÉE" : "NON DEMANDÉE"}
              </span>
              <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                pushStatus === "granted" ? "bg-emerald-100 text-[#009E49]" : "bg-stone-100 text-stone-600"
              }`}>
                Push : {pushStatus === "granted" ? "ACTIF" : "INACTIF"}
              </span>
            </div>
          </div>

          {/* 6 Category Toggles (Section 6) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-stone-100">
            {[
              { id: "important_alerts", label: "Alertes importantes", desc: "Flashes urgents et sécurité" },
              { id: "breaking_news", label: "Dernière minute", desc: "Dépêches immédiates certifiées" },
              { id: "news", label: "Actualités", desc: "Synthèses quotidiennes Burkina & AES" },
              { id: "publications", label: "Publications", desc: "Analyses de fond et décrets" },
              { id: "calls", label: "Appels", desc: "Rappels de permanences téléphoniques" },
              { id: "messages", label: "Messages", desc: "Communications rédactionnelles BMT26" },
            ].map((toggle) => {
              const isChecked = pushPrefs[toggle.id as keyof typeof pushPrefs] !== false;
              return (
                <div key={toggle.id} className="flex items-center justify-between p-3 rounded-xl bg-stone-50 border border-stone-200">
                  <div className="space-y-0.5">
                    <span className="text-xs font-bold text-stone-900 block">{toggle.label}</span>
                    <span className="text-[10px] text-stone-500">{toggle.desc}</span>
                  </div>
                  <button
                    onClick={() => handleTogglePref(toggle.id)}
                    className={`w-12 h-6 rounded-full transition-colors relative cursor-pointer ${
                      isChecked ? "bg-[#009E49]" : "bg-stone-300"
                    }`}
                  >
                    <span
                      className={`block w-4 h-4 rounded-full bg-white shadow-xs transition-transform absolute top-1 ${
                        isChecked ? "right-1" : "left-1"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-3 pt-2">
            {pushStatus !== "granted" ? (
              <button
                onClick={handleRequestPush}
                className="px-4 py-2 bg-[#009E49] hover:bg-[#00873e] text-white rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Autoriser les notifications Web Push
              </button>
            ) : (
              <button
                onClick={handleTestPush}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                Envoyer une alerte de test en direct
              </button>
            )}
          </div>
        </div>

        {/* 3. Audio Chimes Setting */}
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            {soundEnabled ? (
              <Volume2 className="w-5 h-5 text-emerald-600" />
            ) : (
              <VolumeX className="w-5 h-5 text-stone-400" />
            )}
            <div>
              <h3 className="font-bold text-sm text-stone-900">Signaux Sonores des Alertes</h3>
              <p className="text-xs text-stone-500">Carillon discret lors de la réception d'une alerte urgente</p>
            </div>
          </div>

          <button
            onClick={handleToggleSound}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              soundEnabled
                ? "bg-emerald-50 text-emerald-800 border border-emerald-300"
                : "bg-stone-100 text-stone-600 border border-stone-300"
            }`}
          >
            {soundEnabled ? "Son Activé" : "Son Coupé"}
          </button>
        </div>

        {/* 4. Local Cache & Offline Management */}
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-5 h-5 text-stone-700" />
            <div>
              <h3 className="font-bold text-sm text-stone-900">Données & Mémoire Hors-ligne</h3>
              <p className="text-xs text-stone-500">Gérez le cache des dépêches et requêtes sauvegardées localement</p>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={handleClearCache}
              className="px-4 py-2 bg-red-50 hover:bg-red-100 text-[#EF2B2D] border border-red-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Vider le cache local</span>
            </button>
          </div>

          {cacheClearFeedback && (
            <p className="text-xs font-bold text-emerald-600 pt-1">
              ✓ {cacheClearFeedback}
            </p>
          )}
        </div>

        {/* 5. Modèle de Déploiement & Transparence des Coûts */}
        <div className="bg-white p-5 rounded-2xl border border-stone-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-5 h-5 text-[#009E49]" />
            <div>
              <h3 className="font-bold text-sm text-stone-900">
                Publication Publique & Modèle Économique Veenem
              </h3>
              <p className="text-xs text-stone-500">
                Architecture souveraine, zéro frais obligatoires et sans carte bancaire requise
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3.5 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-900">1. Hébergement Web</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">0 € / Gratuit</span>
              </div>
              <p className="text-stone-600 text-[11px] leading-relaxed">
                Accessible publiquement sur le cloud sans abonnement payant ni demande de carte bancaire.
              </p>
            </div>

            <div className="p-3.5 bg-blue-50/70 border border-blue-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-blue-900">2. Intelligence Artificielle</span>
                <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">Quotas Gratuits</span>
              </div>
              <p className="text-stone-600 text-[11px] leading-relaxed">
                Utilisation prioritaire des quotas gratuits Google Gemini et des moteurs partenaires. Gestion propre des seuils 429 sans forcer de facturation.
              </p>
            </div>

            <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-900">3. Nom & Sécurité SSL</span>
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">Inclus</span>
              </div>
              <p className="text-stone-600 text-[11px] leading-relaxed">
                Certificat HTTPS sécurisé actif, compatible partage universel, PWA installable et flux audio BMT26.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 p-3 bg-stone-50 border border-stone-200 rounded-xl text-xs text-stone-600">
            <CheckCircle2 className="w-4 h-4 text-[#009E49] shrink-0" />
            <span>
              <strong>Engagement d'accessibilité :</strong> Veenem et l'antenne BMT26 ne forcent aucune redirection vers Google Cloud Billing et garantissent un accès public pérenne.
            </span>
          </div>
        </div>

        {/* 6. Version & Publisher Details */}
        <div className="p-4 bg-stone-100 rounded-2xl text-xs text-stone-600 space-y-1">
          <div className="font-bold text-stone-800">
            Veenem — BlocMonde TV 26 (Version 2.0 Officielle)
          </div>
          <div className="text-[11px] text-stone-500">
            Directeur de publication : Ouedraogo Alassane • Ouagadougou, Burkina Faso 🇧🇫
          </div>
          <div className="text-[10px] text-stone-400 font-mono">
            Plateforme conforme PWA, Web Push & Firestore Synchronized.
          </div>
        </div>
      </div>
    </div>
  );
};

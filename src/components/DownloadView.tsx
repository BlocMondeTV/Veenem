import React, { useState, useEffect } from "react";
import {
  Download,
  Share2,
  Copy,
  Check,
  Smartphone,
  Globe,
  Monitor,
  Apple,
  ExternalLink,
  ShieldCheck,
  Sparkles,
  QrCode,
  Radio,
  Tv,
} from "lucide-react";
import QRCode from "qrcode";
import { PWAInstallButton } from "./PWAInstallButton";
import { getAppPublicUrl } from "../utils/shareUtils";

interface DownloadViewProps {
  onNavigateHome: () => void;
}

export const DownloadView: React.FC<DownloadViewProps> = ({ onNavigateHome }) => {
  const [qrCodeUrl, setQrCodeUrl] = useState<string>("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [distributionData, setDistributionData] = useState<any | null>(null);
  const [storesData, setStoresData] = useState<any | null>(null);

  // Derive real public production URL (never localhost)
  const publicUrl = getAppPublicUrl();

  useEffect(() => {
    // Generate real QR code for the public production URL
    QRCode.toDataURL(publicUrl, {
      width: 260,
      margin: 2,
      color: {
        dark: "#1C1917",
        light: "#FFFFFF",
      },
    })
      .then((url) => setQrCodeUrl(url))
      .catch((err) => console.warn("QR code generation notice:", err));

    // Fetch real distribution statuses from backend
    fetch("/api/distribution/status")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          setDistributionData(d.distribution);
          if (d.stores) setStoresData(d.stores);
        }
      })
      .catch(() => {});
  }, [publicUrl]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {}
  };

  const handleShare = async () => {
    const shareData = {
      title: "VEENEM — BlocMonde TV 26",
      text: "Découvrez Veenem, l'intelligence artificielle de BlocMonde TV 26. Burkina Faso, Confédération de l'AES et International.",
      url: publicUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (e) {}
    }

    handleCopyLink();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 space-y-8 animate-in fade-in duration-200">
      {/* Brand Hero Card */}
      <div className="bg-stone-950 text-white rounded-3xl p-6 sm:p-10 border border-stone-800 shadow-2xl relative overflow-hidden">
        {/* Top Faso Accent Line */}
        <div className="h-1.5 absolute top-0 left-0 right-0 flex">
          <div className="h-full w-1/2 bg-[#EF2B2D]" />
          <div className="h-full w-1/2 bg-[#009E49]" />
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-[#009E49] animate-pulse" />
              <span className="text-[11px] font-mono uppercase tracking-widest text-[#FCD116] font-bold">
                Centre Officiel de Distribution
              </span>
            </div>

            <div className="flex items-center gap-3 sm:gap-4">
              <img
                src="/logo-bmt26.png"
                alt="Logo Officiel VEENEM BlocMonde TV 26"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-contain bg-stone-900 border border-stone-800 p-1 flex-shrink-0 shadow-md"
                width="64"
                height="64"
              />
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                <strong className="text-2xl sm:text-4xl font-black text-white uppercase tracking-tight">
                  VEENEM
                </strong>
                <span className="text-stone-500 text-xl font-bold">—</span>
                <strong className="text-xl sm:text-3xl font-black text-[#EF2B2D] tracking-tight">
                  BlocMonde TV 26
                </strong>
              </div>
            </div>

            <p className="text-stone-300 text-sm sm:text-base font-medium max-w-xl leading-relaxed">
              Votre intelligence artificielle et plateforme d'investigation patriotique. Accédez à Veenem instantanément depuis votre smartphone, tablette ou ordinateur.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                onClick={onNavigateHome}
                className="px-5 py-2.5 rounded-xl bg-[#EF2B2D] hover:bg-red-700 text-white font-bold text-xs sm:text-sm shadow-md transition cursor-pointer flex items-center gap-2"
              >
                <span>Accéder au Dashboard</span>
                <span>→</span>
              </button>

              <a
                href={publicUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-850 text-stone-200 border border-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer flex items-center gap-2"
              >
                <ExternalLink className="w-4 h-4 text-[#009E49]" />
                <span>Ouvrir l'application</span>
              </a>

              <button
                onClick={handleShare}
                className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-850 text-stone-200 border border-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer flex items-center gap-2"
              >
                <Share2 className="w-4 h-4 text-[#FCD116]" />
                <span>Partager Veenem</span>
              </button>

              <button
                onClick={handleCopyLink}
                className="px-4 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-850 text-stone-200 border border-stone-700 font-bold text-xs sm:text-sm transition cursor-pointer flex items-center gap-2"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400 font-bold">✓ Lien Veenem copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-stone-400" />
                    <span>Copier le lien</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Official QR Code Box */}
          <div className="bg-white p-4 rounded-2xl border-2 border-[#FCD116] shadow-xl flex flex-col items-center justify-center flex-shrink-0 text-stone-900 max-w-[200px] mx-auto md:mx-0">
            {qrCodeUrl ? (
              <img
                src={qrCodeUrl}
                alt="QR Code officiel Veenem BlocMonde TV 26"
                className="w-36 h-36 object-contain"
                loading="lazy"
                decoding="async"
                width="144"
                height="144"
              />
            ) : (
              <div className="w-36 h-36 bg-stone-100 flex items-center justify-center text-xs text-stone-400">
                Chargement QR Code...
              </div>
            )}
            <span className="text-[10px] font-black uppercase text-center mt-2 text-stone-800 tracking-wider">
              Scanner pour ouvrir Veenem
            </span>
            <span className="text-[9px] text-stone-400 font-mono mt-0.5">Accès direct 🇧🇫</span>
          </div>
        </div>
      </div>

      {/* Direct Platform Installation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* WEB */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-200">
              <Globe className="w-5 h-5" />
            </div>
            <h3 className="font-black text-stone-900 text-base">Web & Mobile</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Accessible instantanément sans inscription ni téléchargement lourd depuis n'importe quel navigateur.
            </p>
          </div>

          <div className="pt-2 border-t border-stone-100 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-stone-400">Statut :</span>
              <span className="font-bold text-emerald-600">Disponible</span>
            </div>
            <button
              onClick={onNavigateHome}
              className="w-full py-2 bg-stone-900 hover:bg-stone-850 text-white rounded-xl text-xs font-bold transition cursor-pointer"
            >
              Ouvrir Veenem
            </button>
          </div>
        </div>

        {/* ANDROID PWA */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-red-50 text-[#EF2B2D] flex items-center justify-center border border-red-200">
              <Smartphone className="w-5 h-5" />
            </div>
            <h3 className="font-black text-stone-900 text-base">Android</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Installation PWA directe en plein écran avec icône officielle, notifications Web Push et mode hors-ligne.
            </p>
          </div>

          <div className="pt-2 border-t border-stone-100 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-stone-400">Statut :</span>
              <span className="font-bold text-emerald-600">Disponible</span>
            </div>
            <PWAInstallButton language="fr" />
          </div>
        </div>

        {/* IPHONE / IPAD */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-stone-100 text-stone-800 flex items-center justify-center border border-stone-200">
              <Apple className="w-5 h-5" />
            </div>
            <h3 className="font-black text-stone-900 text-base">iPhone & iPad</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Ouvrez dans Safari, appuyez sur <strong>Partager</strong> puis <strong>« Sur l'écran d'accueil »</strong>.
            </p>
          </div>

          <div className="pt-2 border-t border-stone-100 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-stone-400">Statut :</span>
              <span className="font-bold text-emerald-600">Disponible</span>
            </div>
            <button
              onClick={handleShare}
              className="w-full py-2 bg-stone-100 hover:bg-stone-200 text-stone-900 rounded-xl text-xs font-bold transition cursor-pointer border border-stone-300"
            >
              Ajouter à l'écran d'accueil
            </button>
          </div>
        </div>

        {/* ORDINATEUR / GOOGLE PLAY */}
        <div className="bg-white rounded-2xl p-5 border border-stone-200 shadow-2xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center border border-blue-200">
              <Monitor className="w-5 h-5" />
            </div>
            <h3 className="font-black text-stone-900 text-base">Ordinateur & Desktop</h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Installez l'application autonome sur Chrome, Edge ou Safari pour un accès direct depuis la barre des tâches.
            </p>
          </div>

          <div className="pt-2 border-t border-stone-100 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-stone-400">Google Play :</span>
              <span className="font-bold text-amber-600">Non publié</span>
            </div>
            <button
              onClick={onNavigateHome}
              className="w-full py-2 bg-stone-900 hover:bg-stone-850 text-white rounded-xl text-xs font-bold transition cursor-pointer"
            >
              Utiliser Veenem
            </button>
          </div>
        </div>
      </div>

      {/* Official Distribution Audit Table */}
      <div className="bg-white rounded-2xl p-6 border border-stone-200 shadow-xs space-y-4">
        <h3 className="font-black text-stone-900 text-sm sm:text-base flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-[#009E49]" />
          <span>État Réel des Canaux de Distribution Officiels</span>
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-stone-50 text-stone-600 font-bold uppercase text-[10px] border-b border-stone-200">
              <tr>
                <th className="py-2.5 px-3">Plateforme</th>
                <th className="py-2.5 px-3">Statut Réel</th>
                <th className="py-2.5 px-3">Version</th>
                <th className="py-2.5 px-3">Lien de Production Certifié</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              <tr>
                <td className="py-3 px-3 font-bold text-stone-900">Application Web Universelle</td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    Disponible
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-stone-500">2.6.0</td>
                <td className="py-3 px-3 font-mono text-stone-600 truncate max-w-[200px]">
                  {publicUrl}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-3 font-bold text-stone-900">Progressive Web App (PWA)</td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    Disponible
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-stone-500">2.6.0</td>
                <td className="py-3 px-3 text-stone-600">Service Worker + Manifest actif</td>
              </tr>
              <tr>
                <td className="py-3 px-3 font-bold text-stone-900">Application Android</td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    Disponible via PWA
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-stone-500">2.6.0</td>
                <td className="py-3 px-3 font-mono text-stone-600">com.blocmondetv26.veenem</td>
              </tr>
              <tr>
                <td className="py-3 px-3 font-bold text-stone-900">Google Play Store</td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      storesData?.google_play?.status === "published"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {storesData?.google_play?.status === "published" ? "Publié" : "En préparation"}
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-stone-400">
                  {storesData?.google_play?.status === "published" ? "2.6.0" : "—"}
                </td>
                <td className="py-3 px-3 text-stone-500">
                  {storesData?.google_play?.storeUrl ? (
                    <a
                      href={storesData.google_play.storeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 font-bold underline"
                    >
                      Ouvrir sur Google Play
                    </a>
                  ) : (
                    <span className="italic">Distribution directe PWA certifiée</span>
                  )}
                </td>
              </tr>
              <tr>
                <td className="py-3 px-3 font-bold text-stone-900">Apple App Store / iOS</td>
                <td className="py-3 px-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      storesData?.apple_app_store?.status === "published"
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {storesData?.apple_app_store?.status === "published" ? "Publié" : "En préparation (PWA Safari active)"}
                  </span>
                </td>
                <td className="py-3 px-3 font-mono text-stone-400">
                  {storesData?.apple_app_store?.status === "published" ? "2.6.0" : "—"}
                </td>
                <td className="py-3 px-3 text-stone-500">
                  {storesData?.apple_app_store?.storeUrl ? (
                    <a
                      href={storesData.apple_app_store.storeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 font-bold underline"
                    >
                      Ouvrir sur App Store
                    </a>
                  ) : (
                    <span className="italic">Installation directe Safari « Sur l'écran d'accueil »</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

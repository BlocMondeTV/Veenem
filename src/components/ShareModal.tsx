import React, { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  X,
  Copy,
  Check,
  Share2,
  Download,
  ExternalLink,
  MessageCircle,
  Send,
  Mail,
  QrCode as QrCodeIcon,
} from "lucide-react";
import {
  getAppPublicUrl,
  copyToClipboard,
  shareContent,
  getSocialShareUrl,
  ShareOptions,
} from "../utils/shareUtils";
import { MEDO_CONFIG } from "../constants";

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  // If sharing a specific answer/analysis, provide these. Otherwise shares Veenem general platform.
  title?: string;
  content?: string;
  isPlatformShare?: boolean;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  title = "Veenem",
  content,
  isPlatformShare = false,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [showQrCode, setShowQrCode] = useState(false);

  const publicUrl = getAppPublicUrl();

  // Official platform invitation text
  const platformShareText = `🇧🇫 Découvrez Veenem — BlocMonde TV 26\n\nVotre assistant virtuel d'information et d'analyse géopolitique.\n\nSpécialisé dans l'actualité du Burkina Faso, de la Confédération de l'AES et des enjeux géopolitiques mondiaux.\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26\n\n${publicUrl}`;

  const shareTextToUse = isPlatformShare
    ? platformShareText
    : content
    ? `${title}\n\n${content.slice(0, 400)}${content.length > 400 ? "..." : ""}\n\nVeenem, l'intelligence au service de l'information. — Veenem, BlocMonde TV 26\n\n${publicUrl}`
    : platformShareText;

  // Generate real QR code for the actual public URL
  useEffect(() => {
    if (isOpen) {
      QRCode.toDataURL(publicUrl, {
        width: 280,
        margin: 2,
        color: {
          dark: "#1C1917", // dark stone
          light: "#FFFFFF",
        },
      })
        .then((url) => setQrCodeDataUrl(url))
        .catch((err) => console.error("Error generating QR code:", err));
    }
  }, [isOpen, publicUrl]);

  if (!isOpen) return null;

  const handleCopyLink = async () => {
    const success = await copyToClipboard(publicUrl);
    if (success) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleCopyFullMessage = async () => {
    const success = await copyToClipboard(shareTextToUse);
    if (success) {
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    }
  };

  const handleNativeShare = async () => {
    await shareContent({
      title: isPlatformShare ? "Veenem — Plateforme d'Information" : title,
      text: shareTextToUse,
      url: publicUrl,
    });
  };

  const handleOpenPlatform = (
    platform: "whatsapp" | "facebook" | "messenger" | "telegram" | "x" | "email"
  ) => {
    const shareUrl = getSocialShareUrl(platform, {
      title: isPlatformShare ? "Veenem" : title,
      text: shareTextToUse,
      url: publicUrl,
    });
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  const handleDownloadQrCode = () => {
    if (!qrCodeDataUrl) return;
    const a = document.createElement("a");
    a.href = qrCodeDataUrl;
    a.download = `Veenem-QRCode.png`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-stone-900 text-white border-b border-stone-800">
          <div className="flex items-center gap-2">
            <Share2 className="w-5 h-5 text-[#FCD116]" />
            <div>
              <h3 className="font-bold text-base">
                {isPlatformShare ? "Partager Veenem — BlocMonde TV 26" : "Partager cette analyse"}
              </h3>
              <p className="text-[11px] text-stone-400">
                Partage universel • Parrainage citoyen • Vérification
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition cursor-pointer"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Public Link Copy Bar */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-stone-700">
                URL Publique Directe :
              </label>
              <span className="text-[10px] text-stone-500">Accessible mondialement</span>
            </div>
            <div className="flex items-center gap-2 bg-stone-50 border border-stone-300 rounded-xl p-2">
              <span className="text-xs font-mono text-stone-700 truncate flex-1 px-1">
                {publicUrl}
              </span>
              <button
                onClick={handleCopyLink}
                className="flex items-center gap-1 px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition flex-shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#009E49]" />
                    <span>Copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Referral / Parrainage Patriotique Card */}
          <div className="bg-amber-50/70 border border-amber-200/90 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                <span>★</span>
                <span>Lien de Parrainage & Invitation Patriotique</span>
              </div>
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-amber-200 text-amber-900 font-semibold font-mono">
                Code: VEENEM-BMT26
              </span>
            </div>
            <p className="text-[11px] text-stone-600 leading-relaxed">
              Invitez des citoyens et confrères avec votre lien de parrainage personnalisé pour faire rayonner l'information certifiée :
            </p>
            <div className="flex items-center gap-2 bg-white border border-amber-300 rounded-lg p-1.5">
              <span className="text-[11px] font-mono text-amber-900 truncate flex-1 px-1">
                {`${publicUrl}?ref=VEENEM-BMT26`}
              </span>
              <button
                onClick={async () => {
                  const refLink = `${publicUrl}?ref=VEENEM-BMT26`;
                  const ok = await copyToClipboard(refLink);
                  if (ok) {
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 2000);
                  }
                }}
                className="px-2.5 py-1 bg-[#EF2B2D] hover:bg-[#d62426] text-white text-[11px] font-bold rounded flex items-center gap-1 transition cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copier Parrainage</span>
              </button>
            </div>
          </div>

          {/* Native Share button */}
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              onClick={handleNativeShare}
              className="w-full py-2.5 px-4 bg-[#EF2B2D] hover:bg-[#d62426] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Partager via le menu système (Android / Mobile)</span>
            </button>
          )}

          {/* Platform Channels Grid */}
          <div>
            <label className="text-xs font-bold text-stone-700 block mb-2">
              Partager directement sur :
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {/* WhatsApp */}
              <button
                onClick={() => handleOpenPlatform("whatsapp")}
                className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-stone-200 hover:border-emerald-400 hover:bg-emerald-50/50 transition cursor-pointer group"
                title="WhatsApp"
              >
                <div className="w-9 h-9 rounded-full bg-[#25D366] text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold text-stone-700">WhatsApp</span>
              </button>

              {/* Facebook */}
              <button
                onClick={() => handleOpenPlatform("facebook")}
                className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-stone-200 hover:border-blue-400 hover:bg-blue-50/50 transition cursor-pointer group"
                title="Facebook"
              >
                <div className="w-9 h-9 rounded-full bg-[#1877F2] text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform">
                  <span className="font-bold text-sm">f</span>
                </div>
                <span className="text-[11px] font-semibold text-stone-700">Facebook</span>
              </button>

              {/* Messenger */}
              <button
                onClick={() => handleOpenPlatform("messenger")}
                className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-stone-200 hover:border-blue-400 hover:bg-blue-50/50 transition cursor-pointer group"
                title="Messenger"
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#00C6FF] to-[#0078FF] text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform">
                  <Send className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-semibold text-stone-700">Messenger</span>
              </button>

              {/* Telegram */}
              <button
                onClick={() => handleOpenPlatform("telegram")}
                className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-stone-200 hover:border-sky-400 hover:bg-sky-50/50 transition cursor-pointer group"
                title="Telegram"
              >
                <div className="w-9 h-9 rounded-full bg-[#229ED9] text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform">
                  <Send className="w-4 h-4 -rotate-45" />
                </div>
                <span className="text-[11px] font-semibold text-stone-700">Telegram</span>
              </button>

              {/* X */}
              <button
                onClick={() => handleOpenPlatform("x")}
                className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-stone-200 hover:border-stone-400 hover:bg-stone-50 transition cursor-pointer group"
                title="X (Twitter)"
              >
                <div className="w-9 h-9 rounded-full bg-black text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform">
                  <span className="font-black text-xs">𝕏</span>
                </div>
                <span className="text-[11px] font-semibold text-stone-700">X</span>
              </button>

              {/* E-mail */}
              <button
                onClick={() => handleOpenPlatform("email")}
                className="flex flex-col items-center justify-center p-2.5 rounded-xl border border-stone-200 hover:border-amber-400 hover:bg-amber-50/50 transition cursor-pointer group"
                title="E-mail"
              >
                <div className="w-9 h-9 rounded-full bg-amber-600 text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform">
                  <Mail className="w-4 h-4" />
                </div>
                <span className="text-[11px] font-semibold text-stone-700">E-mail</span>
              </button>
            </div>
          </div>

          {/* Share Message Preview & Copy */}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-700">Message complet :</span>
              <button
                onClick={handleCopyFullMessage}
                className="text-xs text-[#009E49] hover:underline font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedText ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copié dans le presse-papier !</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier le message complet</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-xs text-stone-600 whitespace-pre-wrap max-h-28 overflow-y-auto font-sans leading-relaxed bg-white p-2.5 rounded border border-stone-200">
              {shareTextToUse}
            </p>
          </div>

          {/* QR Code Section */}
          <div className="border-t border-stone-200 pt-3">
            <button
              onClick={() => setShowQrCode(!showQrCode)}
              className="flex items-center gap-2 text-xs font-bold text-stone-800 hover:text-[#EF2B2D] transition cursor-pointer"
            >
              <QrCodeIcon className="w-4 h-4 text-[#009E49]" />
              <span>{showQrCode ? "Masquer le QR Code" : "▣ Afficher & Télécharger le QR Code"}</span>
            </button>

            {showQrCode && qrCodeDataUrl && (
              <div className="mt-3 flex flex-col items-center p-4 bg-stone-50 border border-stone-200 rounded-xl space-y-3 animate-in fade-in duration-200">
                <div className="p-2 bg-white rounded-xl shadow-xs border border-stone-200">
                  <img
                    src={qrCodeDataUrl}
                    alt="QR Code Veenem"
                    className="w-48 h-48"
                    loading="lazy"
                    decoding="async"
                    width="192"
                    height="192"
                  />
                </div>
                <p className="text-[11px] text-stone-500 text-center max-w-xs">
                  Scannez ce QR Code avec un smartphone (Android ou iPhone) pour ouvrir immédiatement Veenem.
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={handleDownloadQrCode}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Télécharger le QR Code (.png)</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-bold text-stone-600 hover:text-stone-900 hover:bg-stone-200 rounded-lg transition cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

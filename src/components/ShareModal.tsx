import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  X,
  Copy,
  Check,
  Share2,
  Download,
  MessageCircle,
  MessageSquare,
  Send,
  Mail,
  QrCode as QrCodeIcon,
} from "lucide-react";
import {
  getAppPublicUrl,
  copyToClipboard,
  shareContent,
  getSocialShareUrl,
  OFFICIAL_SHARE_TITLE,
  OFFICIAL_SHARE_DESCRIPTION,
  OG_IMAGE_VERSION,
  SharePlatform,
} from "../utils/shareUtils";

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  content?: string;
  isPlatformShare?: boolean;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  title = OFFICIAL_SHARE_TITLE,
  content,
  isPlatformShare = false,
}) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [showQrCode, setShowQrCode] = useState(true);

  const publicUrl = getAppPublicUrl();
  const displayHost = (() => {
    try {
      return new URL(publicUrl).host;
    } catch {
      return "veenem.blocmondetv26";
    }
  })();

  const platformShareText = `${OFFICIAL_SHARE_TITLE}\n\n${OFFICIAL_SHARE_DESCRIPTION}\n\n${publicUrl}`;

  const shareTextToUse = isPlatformShare
    ? platformShareText
    : content
    ? `${title}\n\n${content.slice(0, 400)}${content.length > 400 ? "..." : ""}\n\n${OFFICIAL_SHARE_TITLE}\n\n${publicUrl}`
    : platformShareText;

  const shareTitle = isPlatformShare ? OFFICIAL_SHARE_TITLE : title;

  useEffect(() => {
    if (isOpen) {
      setShowQrCode(isPlatformShare);
      QRCode.toDataURL(publicUrl, {
        width: 360,
        margin: 2,
        errorCorrectionLevel: "M",
        color: {
          dark: "#0C0A09",
          light: "#FFFFFF",
        },
      })
        .then((url) => setQrCodeDataUrl(url))
        .catch((err) => console.error("Error generating QR code:", err));
    }
  }, [isOpen, publicUrl, isPlatformShare]);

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
      title: shareTitle,
      text: shareTextToUse,
      url: publicUrl,
    });
  };

  const handleDownloadQrCode = () => {
    if (!qrCodeDataUrl) return;
    const a = document.createElement("a");
    a.href = qrCodeDataUrl;
    a.download = "VEENEM-BlocMonde-TV26-QRCode.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const channels: Array<{
    id: SharePlatform;
    label: string;
    bg: string;
    hover: string;
    icon: React.ReactNode;
    sameTab?: boolean;
  }> = [
    {
      id: "facebook",
      label: "Facebook",
      bg: "bg-[#1877F2]",
      hover: "hover:border-blue-400 hover:bg-blue-50/70",
      icon: <span className="font-black text-base leading-none">f</span>,
    },
    {
      id: "whatsapp",
      label: "WhatsApp",
      bg: "bg-[#25D366]",
      hover: "hover:border-emerald-400 hover:bg-emerald-50/70",
      icon: <MessageCircle className="w-4.5 h-4.5" />,
    },
    {
      id: "messenger",
      label: "Messenger",
      bg: "bg-gradient-to-tr from-[#00C6FF] to-[#0078FF]",
      hover: "hover:border-blue-400 hover:bg-sky-50/70",
      icon: <Send className="w-4 h-4" />,
    },
    {
      id: "telegram",
      label: "Telegram",
      bg: "bg-[#229ED9]",
      hover: "hover:border-sky-400 hover:bg-sky-50/70",
      icon: <Send className="w-4 h-4 -rotate-45" />,
    },
    {
      id: "sms",
      label: "SMS",
      bg: "bg-[#009E49]",
      hover: "hover:border-emerald-500 hover:bg-emerald-50/70",
      icon: <MessageSquare className="w-4 h-4" />,
      sameTab: true,
    },
    {
      id: "x",
      label: "X",
      bg: "bg-stone-950",
      hover: "hover:border-stone-500 hover:bg-stone-100",
      icon: <span className="font-black text-xs leading-none">𝕏</span>,
    },
    {
      id: "email",
      label: "E-mail",
      bg: "bg-amber-600",
      hover: "hover:border-amber-400 hover:bg-amber-50/70",
      icon: <Mail className="w-4 h-4" />,
      sameTab: true,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="veenem-share-modal-title"
      >
        {/* Tricolor broadcast accent bar */}
        <div className="h-1 w-full flex shrink-0">
          <div className="h-full flex-1 bg-[#EF2B2D]" />
          <div className="h-full w-12 bg-[#FCD116]" />
          <div className="h-full flex-1 bg-[#009E49]" />
        </div>

        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 bg-stone-950 text-white border-b border-stone-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo-bmt26.png"
              alt="BlocMonde TV 26"
              className="w-8 h-8 rounded-lg object-contain shrink-0"
              width="32"
              height="32"
            />
            <div className="min-w-0">
              <h3 id="veenem-share-modal-title" className="font-black text-sm sm:text-base tracking-tight truncate">
                {isPlatformShare ? "PARTAGER VEENEM" : "Partager cette analyse"}
              </h3>
              <p className="text-[11px] text-[#FCD116] truncate">
                BlocMonde TV 26 · L&apos;intelligence au service de l&apos;information.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-stone-400 hover:text-white hover:bg-stone-800 transition cursor-pointer shrink-0"
            aria-label="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          {/* Official Social Preview Card */}
          <div className="rounded-xl border border-stone-200 overflow-hidden bg-stone-50">
            <div className="bg-stone-950">
              <img
                src={`/veenem-og-banner.png?v=${OG_IMAGE_VERSION}`}
                alt="Carte de partage officielle VEENEM — BlocMonde TV 26"
                width="1200"
                height="630"
                className="w-full h-auto block"
              />
            </div>
            <div className="p-3 space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-wide text-stone-500 truncate">
                {displayHost}
              </p>
              <p className="text-xs sm:text-sm font-black text-stone-900 leading-snug">
                {OFFICIAL_SHARE_TITLE}
              </p>
              <p className="text-[11px] text-stone-600 leading-relaxed line-clamp-2">
                {OFFICIAL_SHARE_DESCRIPTION}
              </p>
            </div>
          </div>

          {/* Copy Official Link Bar */}
          <div>
            <label className="text-xs font-bold text-stone-700 block mb-1.5">
              Lien officiel de partage
            </label>
            <div className="flex items-center gap-2 bg-stone-50 border border-stone-300 rounded-xl p-1.5">
              <span className="text-xs font-mono text-stone-700 truncate flex-1 px-2">
                {publicUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex items-center gap-1.5 px-3.5 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition shrink-0 cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#4ADE80]" />
                    <span>Copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier le lien</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Native System Share Button (Mobile / Android / iOS) */}
          {typeof navigator !== "undefined" && typeof navigator.share === "function" && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="w-full py-2.5 px-4 bg-[#EF2B2D] hover:bg-[#d62426] text-white rounded-xl font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition cursor-pointer"
            >
              <Share2 className="w-4 h-4" />
              <span>Partager via le menu système</span>
            </button>
          )}

          {/* Direct Channels: Facebook, WhatsApp, Messenger, Telegram, SMS, X, E-mail */}
          <div>
            <label className="text-xs font-bold text-stone-700 block mb-2">
              Choisir un réseau ou une messagerie
            </label>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {channels.map((ch) => {
                const href = getSocialShareUrl(ch.id, {
                  title: shareTitle,
                  text: shareTextToUse,
                  url: publicUrl,
                });
                return (
                  <a
                    key={ch.id}
                    href={href}
                    target={ch.sameTab ? undefined : "_blank"}
                    rel={ch.sameTab ? undefined : "noopener noreferrer"}
                    className={`flex flex-col items-center justify-center p-2 rounded-xl border border-stone-200 ${ch.hover} transition group text-center`}
                    title={`Partager sur ${ch.label}`}
                  >
                    <div
                      className={`w-9 h-9 rounded-full ${ch.bg} text-white flex items-center justify-center mb-1 shadow-xs group-hover:scale-105 transition-transform`}
                    >
                      {ch.icon}
                    </div>
                    <span className="text-[10px] font-bold text-stone-800 leading-tight">
                      {ch.label}
                    </span>
                  </a>
                );
              })}
            </div>
          </div>

          {/* QR Code Téléchargeable */}
          <div className="border border-stone-200 rounded-xl bg-stone-50 p-3">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowQrCode((prev) => !prev)}
                className="flex items-center gap-2 text-xs font-bold text-stone-800 hover:text-[#009E49] transition cursor-pointer"
              >
                <QrCodeIcon className="w-4 h-4 text-[#009E49]" />
                <span>{showQrCode ? "QR Code officiel VEENEM" : "Afficher le QR Code"}</span>
              </button>
              {qrCodeDataUrl && (
                <button
                  type="button"
                  onClick={handleDownloadQrCode}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-[#009E49] hover:bg-[#00853e] text-white rounded-lg text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger</span>
                </button>
              )}
            </div>

            {showQrCode && qrCodeDataUrl && (
              <div className="mt-3 flex flex-col sm:flex-row items-center gap-4 pt-3 border-t border-stone-200">
                <div className="p-2 bg-white rounded-xl shadow-xs border border-stone-200 shrink-0">
                  <img
                    src={qrCodeDataUrl}
                    alt="QR Code officiel VEENEM — BlocMonde TV 26"
                    className="w-32 h-32 block"
                    width="128"
                    height="128"
                  />
                </div>
                <div className="text-center sm:text-left space-y-1.5">
                  <p className="text-xs font-bold text-stone-900">
                    Scannez pour ouvrir VEENEM
                  </p>
                  <p className="text-[11px] text-stone-600 leading-relaxed">
                    Compatible Android et iPhone. Téléchargez ce QR Code au format PNG pour vos affiches, reportages et réseaux sociaux.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownloadQrCode}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-[11px] font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#FCD116]" />
                    <span>Télécharger le QR Code (.png)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Share Message Preview & Copy */}
          <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-stone-700">Message prêt à partager</span>
              <button
                type="button"
                onClick={handleCopyFullMessage}
                className="text-xs text-[#009E49] hover:underline font-bold flex items-center gap-1 cursor-pointer shrink-0"
              >
                {copiedText ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Message copié !</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copier le message</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-stone-600 whitespace-pre-wrap max-h-24 overflow-y-auto font-sans leading-relaxed bg-white p-2.5 rounded-lg border border-stone-200">
              {shareTextToUse}
            </p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 bg-stone-50 border-t border-stone-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-xs font-bold text-stone-700 hover:text-stone-950 hover:bg-stone-200 rounded-lg transition cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};

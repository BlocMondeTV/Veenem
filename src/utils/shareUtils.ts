import { MEDO_CONFIG } from "../constants";

export const OG_IMAGE_VERSION = "bmt26_20261226";
export const OFFICIAL_SHARE_TITLE = "VEENEM — L'intelligence au service de l'information.";
export const OFFICIAL_SHARE_DESCRIPTION =
  "VEENEM, assistant intelligent d'information, de recherche et d'analyse géopolitique de BlocMonde TV 26. Une plateforme internationale au service de l'information, du Burkina Faso, de la Confédération de l'AES et du monde.";
export const OFFICIAL_SHARE_SLOGAN = "L'intelligence au service de l'information.";

export interface ShareOptions {
  title: string;
  text: string;
  url?: string;
}

/**
 * Returns the actual live public URL of VEENEM — BlocMonde TV 26
 * Crucial fix: Transforms private AI Studio dev preview URLs (ais-dev-) into public shared URLs (ais-pre-)
 * to avoid 403 Forbidden errors when sharing with external users.
 */
export function getAppPublicUrl(): string {
  // Always return the verified public production URL that anyone in the world can access
  // without needing any Google account or AI Studio access.
  if (typeof window !== "undefined" && window.location && window.location.origin) {
    const origin = window.location.origin;
    if (
      !origin.includes("localhost") &&
      !origin.includes("127.0.0.1") &&
      !origin.includes("0.0.0.0")
    ) {
      if (origin.includes("ais-dev-")) {
        return origin.replace("ais-dev-", "ais-pre-");
      }
      return origin;
    }
  }
  // Public shared URL
  return "https://ais-pre-wybs2rhcvv3t2k7himw26h-148251399741.europe-west2.run.app";
}

/**
 * Robust copy to clipboard with fallback for non-secure contexts or mobile browsers
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      console.warn("navigator.clipboard failed, attempting fallback:", err);
    }
  }

  // Fallback textarea method
  try {
    const textArea = document.createElement("textarea");
    textArea.value = text;
    textArea.style.position = "fixed";
    textArea.style.left = "-999999px";
    textArea.style.top = "-999999px";
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    const successful = document.execCommand("copy");
    textArea.remove();
    return successful;
  } catch (err) {
    console.error("Fallback copy failed:", err);
    return false;
  }
}

/**
 * Formats a message or answer with the official required Veenem signature
 */
export function formatWithOfficialSignature(content: string): string {
  const signature = `\n\n${OFFICIAL_SHARE_TITLE} — BlocMonde TV 26\n${getAppPublicUrl()}`;
  if (content.includes("Veenem") && content.includes("BlocMonde TV 26")) {
    return content;
  }
  return `${content.trim()}${signature}`;
}

/**
 * Shares via native navigator.share if available, else returns false so caller opens modal
 */
export async function shareContent(options: ShareOptions): Promise<boolean> {
  const url = options.url || getAppPublicUrl();
  const fullText = options.text.includes(url) ? options.text : `${options.text}\n\n${url}`;

  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({
        title: options.title,
        text: fullText,
        url: url,
      });
      return true;
    } catch (err: any) {
      // User cancelled share or abort error
      if (err.name === "AbortError") return false;
      console.warn("navigator.share failed, fallback to manual modal:", err);
    }
  }
  return false;
}

export type SharePlatform =
  | "facebook"
  | "whatsapp"
  | "messenger"
  | "telegram"
  | "sms"
  | "x"
  | "email";

/**
 * Helper to generate direct platform sharing URLs
 */
export function getSocialShareUrl(platform: SharePlatform, options: ShareOptions): string {
  const url = options.url || getAppPublicUrl();
  const textWithUrl = options.text.includes(url) ? options.text : `${options.text}\n\n${url}`;
  const text = encodeURIComponent(options.text);
  const encodedUrl = encodeURIComponent(url);

  switch (platform) {
    case "whatsapp":
      return `https://api.whatsapp.com/send?text=${encodeURIComponent(textWithUrl)}`;
    case "facebook":
      return `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`;
    case "messenger":
      return `https://www.facebook.com/dialog/send?link=${encodedUrl}&app_id=291494419107518&redirect_uri=${encodedUrl}`;
    case "telegram":
      return `https://t.me/share/url?url=${encodedUrl}&text=${text}`;
    case "sms":
      return `sms:?&body=${encodeURIComponent(textWithUrl)}`;
    case "x":
      return `https://twitter.com/intent/tweet?text=${text}&url=${encodedUrl}`;
    case "email":
      return `mailto:?subject=${encodeURIComponent(options.title)}&body=${encodeURIComponent(textWithUrl)}`;
    default:
      return url;
  }
}

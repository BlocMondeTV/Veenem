/**
 * Résout l'URL WebSocket du backend VEENEM pour le studio radio en direct.
 * - En hébergement unifié (local, AI Studio, Render direct) : utilise window.location.host.
 * - Sur Cloudflare Pages (frontend séparé du backend) : utilise VITE_BACKEND_WS_ORIGIN
 *   (ex. "wss://veenem-bmt26-api.onrender.com" — uniquement l'hôte public, jamais de secret).
 */
export function getBackendWsUrl(pathWithQuery: string): string {
  const cleanPath = pathWithQuery.startsWith("/") ? pathWithQuery : `/${pathWithQuery}`;
  const configured =
    typeof import.meta !== "undefined" &&
    import.meta.env &&
    typeof import.meta.env.VITE_BACKEND_WS_ORIGIN === "string"
      ? import.meta.env.VITE_BACKEND_WS_ORIGIN.trim().replace(/\/+$/, "")
      : "";

  if (configured) {
    // Convertir https:// -> wss:// ou http:// -> ws:// si l'utilisateur a saisi l'URL HTTP(S)
    const normalizedWs = configured
      .replace(/^https:\/\//i, "wss://")
      .replace(/^http:\/\//i, "ws://");
    return `${normalizedWs}${cleanPath}`;
  }

  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${cleanPath}`;
}

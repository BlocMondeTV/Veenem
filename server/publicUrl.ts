import type { Request } from "express";

export const DEFAULT_CANONICAL_APP_URL =
  "https://ais-pre-wybs2rhcvv3t2k7himw26h-148251399741.europe-west2.run.app";

export const PRIMARY_ANDROID_PACKAGE_ID = "com.blocmondetv26.veenem";

export const OFFICIAL_CONTACT_EMAIL = "alasslcrking@gmail.com";

function normalizeOriginHost(urlOrHost: string): string {
  return urlOrHost.replace(/\bais-dev-/gi, "ais-pre-");
}

export function getCanonicalAppUrl(): string {
  const configured = (process.env.PUBLIC_APP_URL || process.env.APP_URL || "").trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return normalizeOriginHost(configured).replace(/\/+$/, "");
  }
  return DEFAULT_CANONICAL_APP_URL;
}

export function getRequestAppOrigin(req?: Request): string {
  const explicitPublic = (process.env.PUBLIC_APP_URL || "").trim();
  if (explicitPublic && /^https?:\/\//i.test(explicitPublic)) {
    return normalizeOriginHost(explicitPublic).replace(/\/+$/, "");
  }
  if (!req) return getCanonicalAppUrl();
  const forwardedProto = (req.headers["x-forwarded-proto"] as string | undefined)?.split(",")[0]?.trim();
  const forwardedHost = (req.headers["x-forwarded-host"] as string | undefined)?.split(",")[0]?.trim();
  const rawHost = forwardedHost || req.get("host");
  if (rawHost) {
    const cleanHost = normalizeOriginHost(rawHost).replace(/[^a-zA-Z0-9.:-]/g, "");
    const isLocal =
      cleanHost.startsWith("localhost") ||
      cleanHost.startsWith("127.0.0.1") ||
      cleanHost.startsWith("0.0.0.0") ||
      cleanHost.startsWith("[::1]");
    const proto = isLocal ? (forwardedProto || req.protocol || "http") : "https";
    return `${proto}://${cleanHost}`.replace(/\/+$/, "");
  }
  return getCanonicalAppUrl();
}

export function normalizeLegacyVeenemUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== "string") return url ?? undefined;
  const canonical = getCanonicalAppUrl();
  return url
    .replace(/https?:\/\/blocmondetv26\.base44\.app/gi, canonical)
    .replace(/https?:\/\/medo\.dev\/projects\/app-d18f1dp9q6f5/gi, canonical)
    .replace(/https?:\/\/medo\.dev/gi, canonical);
}
